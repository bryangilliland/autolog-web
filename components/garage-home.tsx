"use client";

import { Plus } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { useGarage } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { formatDate, formatOdometer, latestServiceDate, vehicleSubtitle } from "@/lib/format";
import { browserLocale, unitForLocale } from "@/lib/locale";

export function GarageHome() {
  const { vehicles, records } = useGarage();
  const locale = browserLocale();
  const unit = unitForLocale(locale);

  if (vehicles.length === 0) {
    return (
      <section className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="rounded-lg border border-line bg-card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Garage</p>
          <h1 className="mt-2 font-display text-5xl uppercase leading-none tracking-wide text-ink sm:text-6xl">No vehicles yet</h1>
          <p className="mt-4 max-w-xl text-lg leading-7">
            Add a car, then keep its oil changes, brakes, and receipts in a timeline you can search. Start with a nickname. Year, make, model, and odometer can wait.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild variant="accent">
              <Link href="/vehicles/new">
                <Plus className="h-4 w-4" aria-hidden />
                Add a vehicle
              </Link>
            </Button>
          </div>
        </div>
        <aside className="rounded-lg border border-line bg-forest p-6 text-[var(--paper)]">
          <h2 className="font-display text-3xl uppercase tracking-wide">Before the first receipt</h2>
          <ul className="mt-4 grid gap-3 text-sm leading-6 text-[#e7e1d4]">
            <li>Nothing here is uploaded, and there is no login.</li>
            <li>The log belongs to this browser. It will not appear on your phone unless you export a backup and import it there.</li>
            <li>Export includes the receipt photos. A CSV file does not.</li>
            <li>Distance defaults to {unit === "mi" ? "miles" : "kilometers"} from this browser’s region. You can change it per vehicle.</li>
          </ul>
        </aside>
      </section>
    );
  }

  return (
    <section>
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Garage</p>
          <h1 className="font-display text-5xl uppercase leading-none tracking-wide">Vehicles</h1>
        </div>
        <Button asChild variant="accent">
          <Link href="/vehicles/new">
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Link>
        </Button>
      </div>
      <ul className="grid gap-3">
        {vehicles
          .slice()
          .sort((a, b) => a.nickname.localeCompare(b.nickname))
          .map((vehicle) => {
            const vehicleRecords = records.filter((record) => record.vehicleId === vehicle.id);
            const last = latestServiceDate(vehicleRecords);
            const subtitle = vehicleSubtitle(vehicle);
            return (
              <li key={vehicle.id}>
                <Link
                  href={`/vehicles/${vehicle.id}`}
                  className="block rounded-lg border border-line bg-card px-4 py-4 transition-colors hover:border-copper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--copper)]"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-display text-3xl uppercase tracking-wide">{vehicle.nickname}</span>
                    <span className="font-display text-2xl text-copper">{formatOdometer(vehicle.odometer, vehicle.unit, locale)}</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">
                    {subtitle || "No year, make, or model yet"}
                    {" · "}
                    {vehicleRecords.length} {vehicleRecords.length === 1 ? "record" : "records"}
                    {last ? ` · last ${formatDate(last, locale)}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
