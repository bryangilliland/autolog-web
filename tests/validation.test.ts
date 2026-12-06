import { recordFromUnknown } from "../lib/backup";
import assert from "node:assert/strict";
import { test } from "node:test";
import { recordsToCsv } from "../lib/csv";
import { parseBackup } from "../lib/backup";
import { storageErrorMessage } from "../lib/errors";
import { dateOrderForLocale, decimalStyleForLocale, unitForLocale } from "../lib/locale";
import { parseMileageToken, parseMoneyToken } from "../lib/money";
import type { BackupFile, MaintenanceRecord } from "../lib/types";
import { validateRecord, validateVehicle } from "../lib/validation";

test("locale defaults follow region", () => {
  assert.equal(unitForLocale("en-US"), "mi");
  assert.equal(unitForLocale("en-GB"), "mi");
  assert.equal(unitForLocale("en-AU"), "km");
  assert.equal(unitForLocale("de-DE"), "km");
  assert.equal(dateOrderForLocale("en-US"), "mdy");
  assert.equal(dateOrderForLocale("en-GB"), "dmy");
  assert.equal(decimalStyleForLocale("de-DE"), "comma");
  assert.equal(decimalStyleForLocale("en-US"), "dot");
});

test("money and mileage reject bad values", () => {
  assert.equal(parseMoneyToken("86.40", "dot"), 8640);
  assert.equal(parseMoneyToken("86,40", "comma"), 8640);
  assert.equal(parseMoneyToken("1,234.56", "dot"), 123456);
  assert.equal(parseMoneyToken("-5", "dot"), null);
  assert.equal(parseMoneyToken("12.345", "dot"), null);
  assert.equal(parseMoneyToken("abc", "dot"), null);
  assert.equal(parseMileageToken("45,210"), 45210);
  assert.equal(parseMileageToken("12.5"), null);
  assert.equal(parseMileageToken("-1"), null);
});

test("vehicle and record validation", () => {
  const vehicle = validateVehicle({ nickname: "  ", year: "1890", make: "", model: "", odometer: "", unit: "mi" });
  assert.equal(vehicle.ok, false);
  const good = validateVehicle({ nickname: "Daily", year: "2016", make: "Mazda", model: "3", odometer: "45,000", unit: "mi" });
  assert.equal(good.ok, true);
  if (good.ok) assert.equal(good.value.odometer, 45000);

  const missing = validateRecord({ date: "", services: [], mileage: "", cost: "", shop: "", notes: "", lineItems: "" }, "dot");
  assert.equal(missing.ok, false);
  const badDate = validateRecord({ date: "2024-02-31", services: ["Oil change"], mileage: "", cost: "", shop: "", notes: "", lineItems: "" }, "dot");
  assert.equal(badDate.ok, false);
  const badCost = validateRecord({ date: "2024-03-15", services: ["Oil change"], mileage: "-4", cost: "12.345", shop: "", notes: "", lineItems: "" }, "dot");
  assert.equal(badCost.ok, false);
  const saved = validateRecord({ date: "2024-03-15", services: ["Oil change"], mileage: "45210", cost: "86.40", shop: "Main Street", notes: "", lineItems: "" }, "dot");
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.value.costCents, 8640);
    assert.equal(saved.value.mileage, 45210);
  }
});

test("csv quotes commas, quotes, and formula text", () => {
  const record: MaintenanceRecord = {
    id: "r",
    vehicleId: "v",
    date: "2024-03-15",
    services: ["Oil change", "Tire rotation"],
    mileage: 100,
    costCents: 8640,
    shop: 'Main, "Street"',
    notes: "=cmd",
    lineItems: "",
    receiptIds: ["a"],
    createdAt: "2024-03-15T00:00:00.000Z",
    updatedAt: "2024-03-15T00:00:00.000Z",
  };
  const csv = recordsToCsv([record], "mi");
  assert.match(csv, /Oil change; Tire rotation/);
  assert.match(csv, /"Main, ""Street"""/);
  assert.match(csv, /'=cmd/);
  assert.match(csv, /86\.40/);
});

test("backup parser rejects a partial file and accepts a complete one", () => {
  assert.equal(parseBackup({ hello: true }).ok, false);
  const backup: BackupFile = {
    format: "autolog-backup",
    version: 1,
    exportedAt: "2026-11-07T00:00:00.000Z",
    vehicles: [
      {
        id: "v",
        nickname: "Daily",
        year: 2016,
        make: "Mazda",
        model: "3",
        odometer: 10,
        unit: "mi",
        createdAt: "2026-11-07T00:00:00.000Z",
        updatedAt: "2026-11-07T00:00:00.000Z",
      },
    ],
    records: [
      {
        id: "r",
        vehicleId: "v",
        date: "2024-03-15",
        services: ["Oil change"],
        mileage: 10,
        costCents: 100,
        shop: "",
        notes: "",
        lineItems: "",
        receiptIds: [],
        createdAt: "2026-11-07T00:00:00.000Z",
        updatedAt: "2026-11-07T00:00:00.000Z",
      },
    ],
    receipts: [],
  };
  assert.equal(parseBackup(backup).ok, true);
  const broken = parseBackup({ ...backup, records: [{ ...backup.records[0], vehicleId: "missing" }] });
  assert.equal(broken.ok, false);
});

test("quota failures are described as not saved", () => {
  const message = storageErrorMessage(new DOMException("quota", "QuotaExceededError"));
  assert.match(message, /not|Nothing from this save was kept/);
  assert.doesNotMatch(message, /saved successfully/i);
});

test("an older backup record without line items loads with an empty box", () => {
  const { lineItems: _omit, ...old } = {
    id: "r",
    vehicleId: "v",
    date: "2024-03-15",
    services: ["Oil change"],
    mileage: 10,
    costCents: 100,
    shop: "",
    notes: "",
    lineItems: "",
    receiptIds: [],
    createdAt: "2026-11-07T00:00:00.000Z",
    updatedAt: "2026-11-07T00:00:00.000Z",
  };
  assert.equal(recordFromUnknown(old)?.lineItems, "");
  assert.equal(recordFromUnknown({ ...old, lineItems: 5 }), null);
});
