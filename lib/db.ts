import { base64ToBlob, receiptsToBackup, recordFromUnknown, vehicleFromUnknown } from "./backup";
import type { BackupFile, MaintenanceRecord, Receipt, Vehicle } from "./types";

const DB_NAME = "autolog";
const DB_VERSION = 1;
const HOUR_MS = 60 * 60 * 1000;

let databasePromise: Promise<IDBDatabase> | null = null;
let factoryOverride: IDBFactory | null = null;
let beforeWrite: (() => void) | null = null;

export function setIndexedDBFactoryForTests(factory: IDBFactory | null): void {
  factoryOverride = factory;
  databasePromise = null;
}

export function setBeforeWriteForTests(hook: (() => void) | null): void {
  beforeWrite = hook;
}

function factory(): IDBFactory {
  const current = factoryOverride ?? globalThis.indexedDB;
  if (!current) {
    const error = new Error("indexedDB is not available");
    error.name = "SecurityError";
    throw error;
  }
  return current;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("The browser storage request failed."));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new DOMException("The save was aborted.", "AbortError"));
    transaction.onerror = () => reject(transaction.error ?? new Error("The browser storage transaction failed."));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const openRequest = factory().open(DB_NAME, DB_VERSION);
      openRequest.onupgradeneeded = () => {
        const db = openRequest.result;
        if (!db.objectStoreNames.contains("vehicles")) db.createObjectStore("vehicles", { keyPath: "id" });
        if (!db.objectStoreNames.contains("records")) {
          const records = db.createObjectStore("records", { keyPath: "id" });
          records.createIndex("vehicleId", "vehicleId", { unique: false });
        }
        if (!db.objectStoreNames.contains("receipts")) {
          const receipts = db.createObjectStore("receipts", { keyPath: "id" });
          receipts.createIndex("recordId", "recordId", { unique: false });
        }
        if (!db.objectStoreNames.contains("quarantine")) db.createObjectStore("quarantine", { keyPath: "id" });
      };
      openRequest.onsuccess = () => resolve(openRequest.result);
      openRequest.onerror = () => {
        databasePromise = null;
        reject(openRequest.error ?? new Error("Could not open the AutoLog database."));
      };
    });
  }
  return databasePromise;
}

async function write(storeNames: string[], work: (transaction: IDBTransaction) => void): Promise<void> {
  const db = await openDatabase();
  const transaction = db.transaction(storeNames, "readwrite");
  const done = transactionDone(transaction);
  try {
    beforeWrite?.();
    work(transaction);
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      /* aborting an already-finished transaction throws */
    }
    try {
      await done;
    } catch {
      /* the abort is the expected outcome */
    }
    throw error;
  }
  await done;
}

function isReceipt(value: unknown): value is Receipt {
  if (typeof value !== "object" || value === null) return false;
  const receipt = value as Receipt;
  return (
    typeof receipt.id === "string" &&
    receipt.id.length > 0 &&
    (receipt.recordId === null || typeof receipt.recordId === "string") &&
    (receipt.pendingSessionId === null || typeof receipt.pendingSessionId === "string") &&
    typeof Blob !== "undefined" &&
    receipt.blob instanceof Blob &&
    typeof receipt.mimeType === "string" &&
    receipt.mimeType.startsWith("image/") &&
    typeof receipt.fileName === "string" &&
    typeof receipt.createdAt === "string"
  );
}

export interface LoadedLog {
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  receipts: Receipt[];
  warning: string | null;
  quarantined: number;
}

function olderThanHour(iso: string, now: number): boolean {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return false;
  return now - time > HOUR_MS;
}

export async function loadLog(now = Date.now()): Promise<LoadedLog> {
  const db = await openDatabase();
  const transaction = db.transaction(["vehicles", "records", "receipts"], "readonly");
  const done = transactionDone(transaction);
  const [vehicleRows, recordRows, receiptRows] = await Promise.all([
    request(transaction.objectStore("vehicles").getAll()),
    request(transaction.objectStore("records").getAll()),
    request(transaction.objectStore("receipts").getAll()),
  ]);
  await done;

  const vehicles: Vehicle[] = [];
  const invalidVehicles: unknown[] = [];
  for (const row of vehicleRows) {
    const vehicle = vehicleFromUnknown(row);
    if (vehicle) vehicles.push(vehicle);
    else invalidVehicles.push(row);
  }

  const records: MaintenanceRecord[] = [];
  const invalidRecords: unknown[] = [];
  for (const row of recordRows) {
    const record = recordFromUnknown(row);
    if (record) records.push(record);
    else invalidRecords.push(row);
  }

  const receipts: Receipt[] = [];
  const invalidReceipts: unknown[] = [];
  for (const row of receiptRows) {
    if (isReceipt(row)) receipts.push(row);
    else invalidReceipts.push(row);
  }

  const quarantined = invalidVehicles.length + invalidRecords.length + invalidReceipts.length;
  if (quarantined > 0) {
    await write(["vehicles", "records", "receipts", "quarantine"], (tx) => {
      const quarantine = tx.objectStore("quarantine");
      const stamp = new Date(now).toISOString();
      invalidVehicles.forEach((raw) => {
        const id = crypto.randomUUID();
        quarantine.put({ id, store: "vehicles", reason: "Vehicle entry could not be read", at: stamp, raw });
        const key = raw && typeof raw === "object" && "id" in raw ? (raw as { id: unknown }).id : null;
        if (typeof key === "string") tx.objectStore("vehicles").delete(key);
      });
      invalidRecords.forEach((raw) => {
        const id = crypto.randomUUID();
        quarantine.put({ id, store: "records", reason: "Service entry could not be read", at: stamp, raw });
        const key = raw && typeof raw === "object" && "id" in raw ? (raw as { id: unknown }).id : null;
        if (typeof key === "string") tx.objectStore("records").delete(key);
      });
      invalidReceipts.forEach((raw) => {
        const id = crypto.randomUUID();
        quarantine.put({ id, store: "receipts", reason: "Receipt entry could not be read", at: stamp, raw });
        const key = raw && typeof raw === "object" && "id" in raw ? (raw as { id: unknown }).id : null;
        if (typeof key === "string") tx.objectStore("receipts").delete(key);
      });
    });
    return {
      vehicles,
      records,
      receipts,
      quarantined,
      warning: `AutoLog set aside ${quarantined} unreadable entr${quarantined === 1 ? "y" : "ies"} and left the rest of the log in place. Receipt images were not deleted.`,
    };
  }

  const recordIds = new Set(records.map((record) => record.id));
  const staleIds = receipts
    .filter((receipt) => {
      const attached = receipt.recordId !== null && recordIds.has(receipt.recordId);
      return !attached && olderThanHour(receipt.createdAt, now);
    })
    .map((receipt) => receipt.id);

  if (staleIds.length) {
    await write(["receipts"], (tx) => {
      const store = tx.objectStore("receipts");
      staleIds.forEach((id) => store.delete(id));
    });
  }

  return {
    vehicles,
    records,
    receipts: receipts.filter((receipt) => !staleIds.includes(receipt.id)),
    quarantined: 0,
    warning: null,
  };
}

export async function saveVehicle(vehicle: Vehicle): Promise<void> {
  await write(["vehicles"], (tx) => {
    tx.objectStore("vehicles").put(vehicle);
  });
}

export async function deleteVehicle(vehicleId: string): Promise<void> {
  const current = await loadLog();
  const recordIds = current.records.filter((record) => record.vehicleId === vehicleId).map((record) => record.id);
  const receiptIds = current.receipts
    .filter((receipt) => receipt.recordId !== null && recordIds.includes(receipt.recordId))
    .map((receipt) => receipt.id);
  await write(["vehicles", "records", "receipts"], (tx) => {
    tx.objectStore("vehicles").delete(vehicleId);
    recordIds.forEach((id) => tx.objectStore("records").delete(id));
    receiptIds.forEach((id) => tx.objectStore("receipts").delete(id));
  });
}

export interface SaveMaintenanceInput {
  record: MaintenanceRecord;
  vehicle: Vehicle | null;
  deleteReceiptIds: string[];
}

export async function saveMaintenance(input: SaveMaintenanceInput): Promise<void> {
  const current = await loadLog();
  const byId = new Map(current.receipts.map((receipt) => [receipt.id, receipt]));
  const deleteIds = input.deleteReceiptIds.filter((id) => !input.record.receiptIds.includes(id));
  await write(["records", "receipts", "vehicles"], (tx) => {
    tx.objectStore("records").put(input.record);
    if (input.vehicle) tx.objectStore("vehicles").put(input.vehicle);
    const receipts = tx.objectStore("receipts");
    input.record.receiptIds.forEach((id) => {
      const existing = byId.get(id);
      if (!existing) return;
      receipts.put({ ...existing, recordId: input.record.id, pendingSessionId: null });
    });
    deleteIds.forEach((id) => receipts.delete(id));
  });
}

export async function deleteRecord(recordId: string): Promise<void> {
  const current = await loadLog();
  const receiptIds = current.receipts.filter((receipt) => receipt.recordId === recordId).map((receipt) => receipt.id);
  await write(["records", "receipts"], (tx) => {
    tx.objectStore("records").delete(recordId);
    receiptIds.forEach((id) => tx.objectStore("receipts").delete(id));
  });
}

export async function putReceipt(receipt: Receipt): Promise<void> {
  await write(["receipts"], (tx) => {
    tx.objectStore("receipts").put(receipt);
  });
}

export async function deleteReceipts(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await write(["receipts"], (tx) => {
    const store = tx.objectStore("receipts");
    ids.forEach((id) => store.delete(id));
  });
}

export async function buildBackup(exportedAt = new Date().toISOString()): Promise<BackupFile> {
  const current = await loadLog();
  return {
    format: "autolog-backup",
    version: 1,
    exportedAt,
    vehicles: current.vehicles,
    records: current.records,
    receipts: await receiptsToBackup(current.receipts),
  };
}

export async function importBackup(backup: BackupFile, mode: "replace" | "merge"): Promise<void> {
  const receipts: Receipt[] = backup.receipts.map((receipt) => ({
    id: receipt.id,
    recordId: receipt.recordId,
    pendingSessionId: null,
    blob: base64ToBlob(receipt.dataBase64, receipt.mimeType),
    mimeType: receipt.mimeType,
    fileName: receipt.fileName,
    createdAt: receipt.createdAt,
    width: receipt.width,
    height: receipt.height,
  }));
  await write(["vehicles", "records", "receipts"], (tx) => {
    if (mode === "replace") {
      tx.objectStore("vehicles").clear();
      tx.objectStore("records").clear();
      tx.objectStore("receipts").clear();
    }
    backup.vehicles.forEach((vehicle) => tx.objectStore("vehicles").put(vehicle));
    backup.records.forEach((record) => tx.objectStore("records").put(record));
    receipts.forEach((receipt) => tx.objectStore("receipts").put(receipt));
  });
}

export async function unsafePutForTests(storeName: "vehicles" | "records" | "receipts", value: unknown): Promise<void> {
  await write([storeName], (tx) => {
    tx.objectStore(storeName).put(value as never);
  });
}

export async function deleteDatabaseForTests(): Promise<void> {
  if (databasePromise) {
    try {
      const db = await databasePromise;
      db.close();
    } catch {
      /* ignore a database that failed to open */
    }
    databasePromise = null;
  }
  await new Promise<void>((resolve, reject) => {
    const req = factory().deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error("Could not delete the test database."));
    req.onblocked = () => resolve();
  });
}
