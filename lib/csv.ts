import type { DistanceUnit, MaintenanceRecord } from "./types";

function csvCell(value: string): string {
  let cell = value;
  if (/^[=+\-@]/.test(cell)) cell = `'${cell}`;
  if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

export function recordsToCsv(records: MaintenanceRecord[], unit: DistanceUnit): string {
  const header = ["date", "services", "mileage", "mileage_unit", "cost", "shop", "notes", "line_items", "receipt_count"];
  const rows = [header.join(",")];
  const sorted = [...records].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.createdAt < b.createdAt ? 1 : -1));
  for (const record of sorted) {
    const cost = record.costCents === null ? "" : (record.costCents / 100).toFixed(2);
    const mileage = record.mileage === null ? "" : String(record.mileage);
    rows.push(
      [
        csvCell(record.date),
        csvCell(record.services.join("; ")),
        csvCell(mileage),
        csvCell(record.mileage === null ? "" : unit),
        csvCell(cost),
        csvCell(record.shop),
        csvCell(record.notes),
        csvCell((record.lineItems ?? "").split("\n").filter(Boolean).join("; ")),
        csvCell(String(record.receiptIds.length)),
      ].join(","),
    );
  }
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}
