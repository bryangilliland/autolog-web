"use client";

import { useEffect, useMemo, useState } from "react";
import { describedBy, Field } from "@/components/field";
import { useGarage } from "@/components/providers";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { browserLocale, unitForLocale } from "@/lib/locale";
import type { FieldErrors, Vehicle, VehicleDraft } from "@/lib/types";
import { validateVehicle } from "@/lib/validation";

function draftFrom(vehicle: Vehicle | undefined, fallbackUnit: VehicleDraft["unit"]): VehicleDraft {
  return {
    nickname: vehicle?.nickname ?? "",
    year: vehicle?.year ? String(vehicle.year) : "",
    make: vehicle?.make ?? "",
    model: vehicle?.model ?? "",
    odometer: vehicle?.odometer === null || vehicle?.odometer === undefined ? "" : String(vehicle.odometer),
    unit: vehicle?.unit ?? fallbackUnit,
  };
}

export function VehicleForm({ vehicleId }: { vehicleId?: string }) {
  const garage = useGarage();
  const existing = garage.vehicles.find((vehicle) => vehicle.id === vehicleId);
  const fallbackUnit = unitForLocale(browserLocale());
  const initial = useMemo(() => draftFrom(existing, fallbackUnit), [existing, fallbackUnit]);
  const [draft, setDraft] = useState<VehicleDraft>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const resolver = useState<{ current: ((value: boolean) => void) | null }>(() => ({ current: null }))[0];

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const missing = Boolean(vehicleId && !existing);

  useEffect(() => {
    if (!dirty) {
      garage.registerBlocker(null);
      return;
    }
    garage.registerBlocker(
      () =>
        new Promise((resolve) => {
          resolver.current = resolve;
          setLeaveOpen(true);
        }),
    );
    return () => garage.registerBlocker(null);
  }, [dirty, garage, resolver]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (missing) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <h1 className="font-display text-4xl uppercase">Vehicle not in this log</h1>
        <p className="mt-2">It may have been deleted in this browser.</p>
        <Button className="mt-4" onClick={() => void garage.navigate("/")}>
          Back to garage
        </Button>
      </section>
    );
  }

  function update<K extends keyof VehicleDraft>(key: K, value: VehicleDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = validateVehicle(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError("The vehicle was not saved.");
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    const result = await garage.saveVehicle(draft, existing);
    setSaving(false);
    if (!result.ok) {
      if ("errors" in result && result.errors) setErrors(result.errors);
      setFormError(result.error);
      return;
    }
    garage.registerBlocker(null);
    await garage.navigate(`/vehicles/${result.vehicle.id}`);
  }

  async function onDelete() {
    if (!existing) return;
    setDeleting(true);
    const result = await garage.removeVehicle(existing.id);
    setDeleting(false);
    if (!result.ok) {
      setConfirmDelete(false);
      setFormError(result.error);
      return;
    }
    garage.registerBlocker(null);
    await garage.navigate("/");
  }

  const recordCount = existing ? garage.records.filter((record) => record.vehicleId === existing.id).length : 0;

  return (
    <form onSubmit={onSubmit} className="mx-auto grid max-w-xl gap-5" noValidate>
      <div>
        <button type="button" className="text-sm font-semibold text-copper underline" onClick={() => void garage.navigate(existing ? `/vehicles/${existing.id}` : "/")}>
          Back
        </button>
        <h1 className="mt-2 font-display text-5xl uppercase tracking-wide">{existing ? "Edit vehicle" : "Add a vehicle"}</h1>
      </div>
      {formError ? (
        <p className="rounded-md border border-danger bg-[#fff1f2] px-3 py-2 text-sm text-danger" role="alert">
          {formError}
        </p>
      ) : null}
      <Field label="Nickname" htmlFor="nickname" error={errors.nickname} hint="What you call it. This is the only required field.">
        <Input
          id="nickname"
          value={draft.nickname}
          onChange={(event) => update("nickname", event.target.value)}
          aria-invalid={Boolean(errors.nickname)}
          aria-describedby={describedBy("nickname", errors.nickname, "What you call it. This is the only required field.")}
          required
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Year" htmlFor="year" error={errors.year} hint="Optional">
          <Input id="year" inputMode="numeric" value={draft.year} onChange={(event) => update("year", event.target.value)} aria-invalid={Boolean(errors.year)} aria-describedby={describedBy("year", errors.year, "Optional")} />
        </Field>
        <Field label="Make" htmlFor="make" error={errors.make} hint="Optional">
          <Input id="make" value={draft.make} onChange={(event) => update("make", event.target.value)} aria-invalid={Boolean(errors.make)} aria-describedby={describedBy("make", errors.make, "Optional")} />
        </Field>
        <Field label="Model" htmlFor="model" error={errors.model} hint="Optional">
          <Input id="model" value={draft.model} onChange={(event) => update("model", event.target.value)} aria-invalid={Boolean(errors.model)} aria-describedby={describedBy("model", errors.model, "Optional")} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field label="Odometer" htmlFor="odometer" error={errors.odometer} hint="Optional. A later service with a higher mileage updates it.">
          <Input id="odometer" inputMode="numeric" value={draft.odometer} onChange={(event) => update("odometer", event.target.value)} aria-invalid={Boolean(errors.odometer)} aria-describedby={describedBy("odometer", errors.odometer, "Optional. A later service with a higher mileage updates it.")} />
        </Field>
        <Field label="Unit" htmlFor="unit" error={errors.unit}>
          <select
            id="unit"
            value={draft.unit}
            onChange={(event) => update("unit", event.target.value as VehicleDraft["unit"])}
            className="h-11 w-full rounded-md border border-line bg-card px-3 text-base"
          >
            <option value="mi">Miles</option>
            <option value="km">Kilometers</option>
          </select>
        </Field>
      </div>
      {existing && draft.unit !== existing.unit ? (
        <p className="text-sm text-muted">Changing the unit does not convert numbers already saved.</p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="accent" disabled={saving}>
          {saving ? "Saving…" : "Save vehicle"}
        </Button>
        <Button type="button" variant="outline" onClick={() => void garage.navigate(existing ? `/vehicles/${existing.id}` : "/")}>
          Cancel
        </Button>
      </div>
      {existing ? (
        <div className="border-t border-line pt-4">
          <Button type="button" variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete vehicle
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${existing?.nickname ?? "this vehicle"}?`}
        description={`This removes the vehicle, ${recordCount} service ${recordCount === 1 ? "record" : "records"}, and the receipt images attached to them from this browser.`}
        confirmLabel="Delete vehicle"
        cancelLabel="Keep vehicle"
        danger
        pending={deleting}
        onConfirm={() => void onDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmDialog
        open={leaveOpen}
        title="Discard unsaved changes?"
        description="The vehicle edits on this page will be dropped."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        danger
        onConfirm={() => {
          setLeaveOpen(false);
          resolver.current?.(true);
          resolver.current = null;
        }}
        onCancel={() => {
          setLeaveOpen(false);
          resolver.current?.(false);
          resolver.current = null;
        }}
      />
    </form>
  );
}
