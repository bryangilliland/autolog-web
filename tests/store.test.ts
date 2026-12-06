import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { parseBackup } from "../lib/backup";
import {
  deleteDatabaseForTests,
  deleteRecord,
  deleteVehicle,
  importBackup,
  loadLog,
  putReceipt,
  saveMaintenance,
  saveVehicle,
  setBeforeWriteForTests,
  unsafePutForTests,
} from "../lib/db";
import type { MaintenanceRecord, Receipt, Vehicle } from "../lib/types";

const now = Date.parse("2026-11-07T12:00:00.000Z");

afterEach(async () => {
  setBeforeWriteForTests(null);
  await deleteDatabaseForTests();
});

function vehicle(overrides: Partial<Vehicle> = {}): Vehicle {
  return {
    id: "v1",
    nickname: "Daily",
    year: 2016,
    make: "Mazda",
    model: "3",
    odometer: 45000,
    unit: "mi",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

function record(overrides: Partial<MaintenanceRecord> = {}): MaintenanceRecord {
  return {
    id: "r1",
    vehicleId: "v1",
    date: "2024-03-15",
    services: ["Oil change"],
    mileage: 45210,
    costCents: 8640,
    shop: "Main Street",
    notes: "",
    lineItems: "",
    receiptIds: [],
    createdAt: "2026-11-02T00:00:00.000Z",
    updatedAt: "2026-11-02T00:00:00.000Z",
    ...overrides,
  };
}

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: "p1",
    recordId: null,
    pendingSessionId: "session",
    blob: new Blob(["receipt-bytes"], { type: "image/png" }),
    mimeType: "image/png",
    fileName: "receipt.png",
    createdAt: new Date(now).toISOString(),
    width: 10,
    height: 10,
    ...overrides,
  };
}

test("saves and reloads a vehicle", async () => {
  await saveVehicle(vehicle());
  const loaded = await loadLog(now);
  assert.equal(loaded.vehicles.length, 1);
  assert.equal(loaded.vehicles[0].nickname, "Daily");
  assert.equal(loaded.warning, null);
});

test("a failed write leaves the previous vehicle in place", async () => {
  await saveVehicle(vehicle());
  setBeforeWriteForTests(() => {
    throw new DOMException("quota", "QuotaExceededError");
  });
  await assert.rejects(() => saveVehicle(vehicle({ id: "v2", nickname: "Other" })));
  setBeforeWriteForTests(null);
  const loaded = await loadLog(now);
  assert.deepEqual(loaded.vehicles.map((item) => item.id), ["v1"]);
});

test("attaches a pending receipt only after the record save succeeds", async () => {
  await saveVehicle(vehicle());
  await putReceipt(receipt());
  setBeforeWriteForTests(() => {
    throw new DOMException("quota", "QuotaExceededError");
  });
  await assert.rejects(() =>
    saveMaintenance({
      record: record({ receiptIds: ["p1"] }),
      vehicle: vehicle({ odometer: 45210 }),
      deleteReceiptIds: [],
    }),
  );
  setBeforeWriteForTests(null);
  let loaded = await loadLog(now);
  assert.equal(loaded.records.length, 0);
  assert.equal(loaded.receipts[0].recordId, null);
  assert.equal(loaded.vehicles[0].odometer, 45000);

  await saveMaintenance({
    record: record({ receiptIds: ["p1"] }),
    vehicle: vehicle({ odometer: 45210 }),
    deleteReceiptIds: [],
  });
  loaded = await loadLog(now);
  assert.equal(loaded.records[0].receiptIds[0], "p1");
  assert.equal(loaded.receipts[0].recordId, "r1");
  assert.equal(loaded.receipts[0].pendingSessionId, null);
  assert.equal(loaded.vehicles[0].odometer, 45210);
  assert.equal(await loaded.receipts[0].blob.text(), "receipt-bytes");
});

test("replacing a receipt deletes the old image only when the save commits", async () => {
  await saveVehicle(vehicle());
  await putReceipt(receipt({ id: "old", recordId: "r1", pendingSessionId: null }));
  await saveMaintenance({ record: record({ receiptIds: ["old"] }), vehicle: null, deleteReceiptIds: [] });
  await putReceipt(receipt({ id: "new" }));
  setBeforeWriteForTests(() => {
    throw new Error("disk full");
  });
  await assert.rejects(() =>
    saveMaintenance({
      record: record({ receiptIds: ["new"] }),
      vehicle: null,
      deleteReceiptIds: ["old"],
    }),
  );
  setBeforeWriteForTests(null);
  let loaded = await loadLog(now);
  assert.deepEqual(loaded.records[0].receiptIds, ["old"]);
  assert.equal(loaded.receipts.some((item) => item.id === "old"), true);
  assert.equal(loaded.receipts.some((item) => item.id === "new"), true);

  await saveMaintenance({
    record: record({ receiptIds: ["new"] }),
    vehicle: null,
    deleteReceiptIds: ["old"],
  });
  loaded = await loadLog(now);
  assert.deepEqual(loaded.records[0].receiptIds, ["new"]);
  assert.equal(loaded.receipts.some((item) => item.id === "old"), false);
  assert.equal(loaded.receipts[0].recordId, "r1");
});

test("cancel removes only the new pending image", async () => {
  await saveVehicle(vehicle());
  await putReceipt(receipt({ id: "old", recordId: "r1", pendingSessionId: null }));
  await saveMaintenance({ record: record({ receiptIds: ["old"] }), vehicle: null, deleteReceiptIds: [] });
  await putReceipt(receipt({ id: "new", pendingSessionId: "edit" }));
  const { deleteReceipts } = await import("../lib/db");
  await deleteReceipts(["new"]);
  const loaded = await loadLog(now);
  assert.deepEqual(loaded.receipts.map((item) => item.id), ["old"]);
});

test("deleting a vehicle removes its records and receipt images", async () => {
  await saveVehicle(vehicle());
  await saveVehicle(vehicle({ id: "v2", nickname: "Truck" }));
  await putReceipt(receipt({ id: "img", recordId: "r1", pendingSessionId: null }));
  await saveMaintenance({ record: record({ receiptIds: ["img"] }), vehicle: null, deleteReceiptIds: [] });
  await deleteVehicle("v1");
  const loaded = await loadLog(now);
  assert.deepEqual(loaded.vehicles.map((item) => item.id), ["v2"]);
  assert.equal(loaded.records.length, 0);
  assert.equal(loaded.receipts.length, 0);
});

test("deleting a record removes its receipts and leaves the vehicle", async () => {
  await saveVehicle(vehicle());
  await putReceipt(receipt({ id: "img", recordId: "r1", pendingSessionId: null }));
  await saveMaintenance({ record: record({ receiptIds: ["img"] }), vehicle: null, deleteReceiptIds: [] });
  await deleteRecord("r1");
  const loaded = await loadLog(now);
  assert.equal(loaded.vehicles.length, 1);
  assert.equal(loaded.records.length, 0);
  assert.equal(loaded.receipts.length, 0);
});

test("cleans leftover images only when the log loaded cleanly", async () => {
  await saveVehicle(vehicle());
  await putReceipt(receipt({ id: "fresh", createdAt: new Date(now - 60_000).toISOString() }));
  await putReceipt(receipt({ id: "stale", recordId: "missing", pendingSessionId: null, createdAt: new Date(now - 2 * 60 * 60 * 1000).toISOString() }));
  let loaded = await loadLog(now);
  assert.deepEqual(loaded.receipts.map((item) => item.id), ["fresh"]);

  await unsafePutForTests("vehicles", { id: "bad", nickname: 12 });
  await putReceipt(receipt({ id: "kept", recordId: null, createdAt: new Date(now - 3 * 60 * 60 * 1000).toISOString() }));
  loaded = await loadLog(now);
  assert.equal(loaded.quarantined, 1);
  assert.match(loaded.warning ?? "", /unreadable/);
  assert.equal(loaded.receipts.some((item) => item.id === "kept"), true);
  assert.equal(loaded.vehicles.some((item) => item.id === "bad"), false);
});

test("import round-trips receipt bytes and rolls back when the write fails", async () => {
  await saveVehicle(vehicle({ id: "keep", nickname: "Keep" }));
  const image = new Blob([Uint8Array.from([1, 2, 3, 4])], { type: "image/png" });
  const bytes = Buffer.from(await image.arrayBuffer()).toString("base64");
  const parsed = parseBackup({
    format: "autolog-backup",
    version: 1,
    exportedAt: "2026-11-07T00:00:00.000Z",
    vehicles: [vehicle({ id: "imported", nickname: "Imported" })],
    records: [record({ id: "ir", vehicleId: "imported", receiptIds: ["shot"] })],
    receipts: [
      {
        id: "shot",
        recordId: "ir",
        mimeType: "image/png",
        fileName: "shot.png",
        createdAt: "2026-11-07T00:00:00.000Z",
        width: 2,
        height: 2,
        dataBase64: bytes,
      },
    ],
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  setBeforeWriteForTests(() => {
    throw new DOMException("quota", "QuotaExceededError");
  });
  await assert.rejects(() => importBackup(parsed.backup, "replace"));
  setBeforeWriteForTests(null);
  let loaded = await loadLog(now);
  assert.deepEqual(loaded.vehicles.map((item) => item.nickname), ["Keep"]);

  await importBackup(parsed.backup, "replace");
  loaded = await loadLog(now);
  assert.equal(loaded.vehicles.some((item) => item.nickname === "Keep"), false);
  assert.equal(loaded.receipts.length, 1);
  const stored = new Uint8Array(await loaded.receipts[0].blob.arrayBuffer());
  assert.deepEqual(Array.from(stored), [1, 2, 3, 4]);
});
