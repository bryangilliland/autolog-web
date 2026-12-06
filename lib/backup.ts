import type { BackupFile, BackupReceipt, MaintenanceRecord, Receipt, Vehicle } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnit(value: unknown): value is Vehicle["unit"] {
  return value === "mi" || value === "km";
}

function isIsoStamp(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isDateOnly(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function vehicleFromUnknown(value: unknown): Vehicle | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !value.id) return null;
  if (typeof value.nickname !== "string" || !value.nickname.trim()) return null;
  if (!(value.year === null || (typeof value.year === "number" && Number.isInteger(value.year)))) return null;
  if (typeof value.make !== "string" || typeof value.model !== "string") return null;
  if (!(value.odometer === null || (typeof value.odometer === "number" && Number.isInteger(value.odometer) && value.odometer >= 0))) {
    return null;
  }
  if (!isUnit(value.unit) || !isIsoStamp(value.createdAt) || !isIsoStamp(value.updatedAt)) return null;
  return {
    id: value.id,
    nickname: value.nickname.trim(),
    year: value.year,
    make: value.make,
    model: value.model,
    odometer: value.odometer,
    unit: value.unit,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export function recordFromUnknown(value: unknown): MaintenanceRecord | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !value.id) return null;
  if (typeof value.vehicleId !== "string" || !value.vehicleId) return null;
  if (!isDateOnly(value.date)) return null;
  if (!Array.isArray(value.services) || value.services.length === 0 || value.services.some((item) => typeof item !== "string" || !item.trim())) {
    return null;
  }
  if (!(value.mileage === null || (typeof value.mileage === "number" && Number.isInteger(value.mileage) && value.mileage >= 0))) {
    return null;
  }
  if (!(value.costCents === null || (typeof value.costCents === "number" && Number.isInteger(value.costCents) && value.costCents >= 0))) {
    return null;
  }
  if (typeof value.shop !== "string" || typeof value.notes !== "string") return null;
  if (!(value.lineItems === undefined || typeof value.lineItems === "string")) return null;
  if (!Array.isArray(value.receiptIds) || value.receiptIds.some((item) => typeof item !== "string")) return null;
  if (!isIsoStamp(value.createdAt) || !isIsoStamp(value.updatedAt)) return null;
  return {
    id: value.id,
    vehicleId: value.vehicleId,
    date: value.date,
    services: value.services.map((item) => item.trim()),
    mileage: value.mileage,
    costCents: value.costCents,
    shop: value.shop,
    notes: value.notes,
    lineItems: typeof value.lineItems === "string" ? value.lineItems : "",
    receiptIds: value.receiptIds,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

export function base64ToBlob(data: string, mimeType: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}

export function parseBackup(value: unknown): { ok: true; backup: BackupFile } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ["The file is not an AutoLog backup."] };
  if (value.format !== "autolog-backup") errors.push("This file is not an AutoLog backup.");
  if (value.version !== 1) errors.push("This backup version is not supported.");
  if (!Array.isArray(value.vehicles) || !Array.isArray(value.records) || !Array.isArray(value.receipts)) {
    errors.push("The backup is missing vehicles, records, or receipts.");
    return { ok: false, errors };
  }
  if (errors.length) return { ok: false, errors };

  const vehicles: Vehicle[] = [];
  const vehicleIds = new Set<string>();
  value.vehicles.forEach((item, index) => {
    const vehicle = vehicleFromUnknown(item);
    if (!vehicle) errors.push(`Vehicle ${index + 1} is not valid.`);
    else if (vehicleIds.has(vehicle.id)) errors.push(`Vehicle id ${vehicle.id} is duplicated.`);
    else {
      vehicleIds.add(vehicle.id);
      vehicles.push(vehicle);
    }
  });

  const records: MaintenanceRecord[] = [];
  const recordIds = new Set<string>();
  value.records.forEach((item, index) => {
    const record = recordFromUnknown(item);
    if (!record) errors.push(`Service record ${index + 1} is not valid.`);
    else if (!vehicleIds.has(record.vehicleId)) errors.push(`Service record ${record.id} points at a missing vehicle.`);
    else if (recordIds.has(record.id)) errors.push(`Service record id ${record.id} is duplicated.`);
    else {
      recordIds.add(record.id);
      records.push(record);
    }
  });

  const receipts: BackupReceipt[] = [];
  const receiptIds = new Set<string>();
  value.receipts.forEach((item, index) => {
    if (!isRecord(item)) {
      errors.push(`Receipt ${index + 1} is not valid.`);
      return;
    }
    if (typeof item.id !== "string" || !item.id) {
      errors.push(`Receipt ${index + 1} is missing an id.`);
      return;
    }
    if (typeof item.recordId !== "string" || !recordIds.has(item.recordId)) {
      errors.push(`Receipt ${item.id} points at a missing service record.`);
      return;
    }
    if (typeof item.mimeType !== "string" || !item.mimeType.startsWith("image/")) {
      errors.push(`Receipt ${item.id} is not an image.`);
      return;
    }
    if (typeof item.fileName !== "string" || typeof item.dataBase64 !== "string" || !isIsoStamp(item.createdAt)) {
      errors.push(`Receipt ${item.id} is missing its image data.`);
      return;
    }
    if (!(item.width === null || typeof item.width === "number") || !(item.height === null || typeof item.height === "number")) {
      errors.push(`Receipt ${item.id} has a bad size.`);
      return;
    }
    try {
      base64ToBlob(item.dataBase64, item.mimeType);
    } catch {
      errors.push(`Receipt ${item.id} image data could not be read.`);
      return;
    }
    if (receiptIds.has(item.id)) {
      errors.push(`Receipt id ${item.id} is duplicated.`);
      return;
    }
    receiptIds.add(item.id);
    receipts.push({
      id: item.id,
      recordId: item.recordId,
      mimeType: item.mimeType,
      fileName: item.fileName,
      createdAt: item.createdAt,
      width: item.width,
      height: item.height,
      dataBase64: item.dataBase64,
    });
  });

  records.forEach((record) => {
    record.receiptIds.forEach((id) => {
      if (!receiptIds.has(id)) errors.push(`Service record ${record.id} lists a missing receipt ${id}.`);
    });
  });

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    backup: {
      format: "autolog-backup",
      version: 1,
      exportedAt: typeof value.exportedAt === "string" ? value.exportedAt : new Date(0).toISOString(),
      vehicles,
      records,
      receipts,
    },
  };
}

export async function receiptsToBackup(receipts: Receipt[]): Promise<BackupReceipt[]> {
  const saved = receipts.filter((receipt) => receipt.recordId);
  const output: BackupReceipt[] = [];
  for (const receipt of saved) {
    output.push({
      id: receipt.id,
      recordId: receipt.recordId as string,
      mimeType: receipt.mimeType,
      fileName: receipt.fileName,
      createdAt: receipt.createdAt,
      width: receipt.width,
      height: receipt.height,
      dataBase64: await blobToBase64(receipt.blob),
    });
  }
  return output;
}
