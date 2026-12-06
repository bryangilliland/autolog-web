import type { DistanceUnit, MaintenanceRecord, Vehicle } from "./types";

export function formatDate(iso: string, locale: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatCost(cents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatOdometer(value: number | null, unit: DistanceUnit, locale: string): string {
  if (value === null) return "Not set";
  return `${formatCount(value, locale)} ${unit}`;
}

export function vehicleSubtitle(vehicle: Vehicle): string {
  return [vehicle.year, vehicle.make, vehicle.model].filter((part) => part !== null && part !== "").join(" ");
}

export function fileSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "vehicle";
}

export function sortRecords(records: MaintenanceRecord[]): MaintenanceRecord[] {
  return [...records].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

export function recordMatches(record: MaintenanceRecord, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [record.services.join(" "), record.shop, record.notes, record.lineItems ?? ""].join("\n").toLowerCase().includes(needle);
}

export function knownSpend(records: MaintenanceRecord[]): number | null {
  if (!records.some((record) => record.costCents !== null)) return null;
  return records.reduce((sum, record) => sum + (record.costCents ?? 0), 0);
}

export function latestServiceDate(records: MaintenanceRecord[]): string | null {
  return records.reduce<string | null>((latest, record) => {
    if (latest === null || record.date > latest) return record.date;
    return latest;
  }, null);
}
