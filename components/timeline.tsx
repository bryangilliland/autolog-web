"use client";

import { Plus, Search } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { useMemo, useState } from "react";
import { useGarage } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordsToCsv } from "@/lib/csv";
import { fileSlug, formatCost, formatDate, formatOdometer, knownSpend, latestServiceDate, recordMatches, sortRecords } from "@/lib/format";
import { browserLocale } from "@/lib/locale";

export function Timeline({ vehicleId }: { vehicleId: string }) {
  const garage = useGarage();
  const vehicle = garage.vehicles.find((item) => item.id === vehicleId);
  const [query, setQuery] = useState("");
  const locale = browserLocale();

  const records = useMemo(
    () => sortRecords(garage.records.filter((record) => record.vehicleId === vehicleId)),
    [garage.records, vehicleId],
  );
  const visible = records.filter((record) => recordMatches(record, query));
  const spend = knownSpend(records);
  const last = latestServiceDate(records);

  if (!vehicle) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <h1 className="font-display text-4xl uppercase">Vehicle not in this log</h1>
        <Button className="mt-4" onClick={() => void garage.navigate("/")}>
          Back to garage
        </Button>
      </section>
    );
  }

  function exportCsv() {
    const csv = recordsToCsv(records, vehicle!.unit);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `autolog-${fileSlug(vehicle!.nickname)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section>
      <button type="button" className="text-sm font-semibold text-copper underline" onClick={() => void garage.navigate("/")}>
        Garage
      </button>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-5xl uppercase leading-none tracking-wide">{vehicle.nickname}</h1>
          <p className="mt-2 text-muted">{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Nickname only"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void garage.navigate(`/vehicles/${vehicle.id}/edit`)}>
            Edit vehicle
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            Export CSV
          </Button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">CSV lists the service rows. Receipt images are only in Export backup.</p>
      <dl className="mt-5 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-card sm:grid-cols-4">
        {[
          ["Odometer", formatOdometer(vehicle.odometer, vehicle.unit, locale)],
          ["Records", String(records.length)],
          ["Spent", spend === null ? "No costs" : formatCost(spend, locale)],
          ["Last service", last ? formatDate(last, locale) : "None yet"],
        ].map(([label, value]) => (
          <div key={label} className="border-b border-line px-4 py-3 sm:border-b-0 sm:border-r sm:last:border-r-0">
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">{label}</dt>
            <dd className="font-display text-3xl uppercase tracking-wide">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
          <Input
            id="record-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search service, shop, or notes"
            aria-label="Search service, shop, or notes"
            className="pl-9"
          />
        </div>
        <Button asChild variant="accent">
          <Link href={`/vehicles/${vehicle.id}/records/new`}>
            <Plus className="h-4 w-4" aria-hidden />
            Add service
          </Link>
        </Button>
      </div>
      <p className="mt-3 text-sm text-muted" aria-live="polite">
        {query.trim() ? `${visible.length} matching ${visible.length === 1 ? "record" : "records"}` : `${records.length} ${records.length === 1 ? "record" : "records"}, newest first`}
      </p>
      {records.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-line bg-card p-6">
          <h2 className="font-display text-3xl uppercase">No service records yet</h2>
          <p className="mt-2 max-w-lg text-sm leading-6">Add an oil change, a repair, or a receipt photo. Date and at least one service are required. Mileage, cost, shop, and notes can stay blank.</p>
        </div>
      ) : visible.length === 0 ? (
        <p className="mt-4 rounded-lg border border-line bg-card p-4" role="status">
          No records match “{query.trim()}”.
        </p>
      ) : (
        <ol className="mt-4 grid gap-3">
          {visible.map((record) => (
            <li key={record.id}>
              <Link
                href={`/vehicles/${vehicle.id}/records/${record.id}`}
                className="grid gap-1 rounded-lg border border-line bg-card px-4 py-3 hover:border-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--copper)] sm:grid-cols-[9rem_1fr_auto]"
              >
                <span className="font-display text-2xl uppercase tracking-wide text-copper">{formatDate(record.date, locale)}</span>
                <span>
                  <span className="block font-semibold">{record.services.join(", ")}</span>
                  <span className="mt-1 block text-sm text-muted">
                    {[
                      record.mileage !== null ? formatOdometer(record.mileage, vehicle.unit, locale) : null,
                      record.shop || null,
                      record.receiptIds.length ? `${record.receiptIds.length} receipt ${record.receiptIds.length === 1 ? "image" : "images"}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No mileage or shop"}
                  </span>
                </span>
                <span className="font-display text-2xl">{record.costCents === null ? "—" : formatCost(record.costCents, locale)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
