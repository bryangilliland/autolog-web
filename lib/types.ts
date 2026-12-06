export type DistanceUnit = "mi" | "km";

export interface Vehicle {
  id: string;
  nickname: string;
  year: number | null;
  make: string;
  model: string;
  odometer: number | null;
  unit: DistanceUnit;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  date: string;
  services: string[];
  mileage: number | null;
  costCents: number | null;
  shop: string;
  notes: string;
  lineItems: string;
  receiptIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Receipt {
  id: string;
  recordId: string | null;
  pendingSessionId: string | null;
  blob: Blob;
  mimeType: string;
  fileName: string;
  createdAt: string;
  width: number | null;
  height: number | null;
}

export interface QuarantineItem {
  id: string;
  store: "vehicles" | "records" | "receipts";
  reason: string;
  at: string;
}

export interface Suggestion<T> {
  value: T;
  line: string;
  lineNumber: number;
}

export interface ParsedLineItem {
  description: string;
  qty: number | null;
  amountCents: number;
  line: string;
  lineNumber: number;
}

export interface ParsedReceipt {
  date: Suggestion<string> | null;
  totalCents: Suggestion<number> | null;
  mileage: Suggestion<number> | null;
  services: Suggestion<string>[];
  lineItems: ParsedLineItem[];
}

export interface ParseContext {
  dateOrder: "mdy" | "dmy";
  decimalStyle: "dot" | "comma";
  today: string;
}

export interface FieldErrors {
  nickname?: string;
  year?: string;
  make?: string;
  model?: string;
  odometer?: string;
  unit?: string;
  date?: string;
  services?: string;
  mileage?: string;
  cost?: string;
  shop?: string;
  notes?: string;
  lineItems?: string;
  form?: string;
}

export interface VehicleDraft {
  nickname: string;
  year: string;
  make: string;
  model: string;
  odometer: string;
  unit: DistanceUnit;
}

export interface RecordDraft {
  date: string;
  services: string[];
  mileage: string;
  cost: string;
  shop: string;
  notes: string;
  lineItems: string;
}

export interface BackupReceipt {
  id: string;
  recordId: string;
  mimeType: string;
  fileName: string;
  createdAt: string;
  width: number | null;
  height: number | null;
  dataBase64: string;
}

export interface BackupFile {
  format: "autolog-backup";
  version: 1;
  exportedAt: string;
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  receipts: BackupReceipt[];
}
