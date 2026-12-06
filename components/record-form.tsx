"use client";

import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { describedBy, Field } from "@/components/field";
import { useGarage, type ReceiptView } from "@/components/providers";
import { ReceiptViewer } from "@/components/receipt-viewer";
import { SuggestionPanel } from "@/components/suggestions";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { browserLocale, browserParseContext, decimalStyleForLocale } from "@/lib/locale";
import { lineItemsToText, mergeLineText } from "@/lib/line-items";
import { recognizeReceipt } from "@/lib/ocr";
import { COMMON_SERVICES } from "@/lib/services";
import type { FieldErrors, MaintenanceRecord, ParsedReceipt, RecordDraft } from "@/lib/types";
import { validateRecord, validateServiceName } from "@/lib/validation";

const MAX_RECEIPTS = 8;

type OcrState =
  | { status: "idle" }
  | { status: "reading"; receiptId: string; progress: number; message: string }
  | { status: "done"; receiptId: string; text: string; parsed: ParsedReceipt; useful: boolean }
  | { status: "failed"; receiptId: string; message: string }
  | { status: "cancelled"; receiptId: string };

function draftFrom(record: MaintenanceRecord | undefined): RecordDraft {
  return {
    date: record?.date ?? "",
    services: record?.services ?? [],
    mileage: record?.mileage === null || record?.mileage === undefined ? "" : String(record.mileage),
    cost: record?.costCents === null || record?.costCents === undefined ? "" : (record.costCents / 100).toFixed(2),
    shop: record?.shop ?? "",
    notes: record?.notes ?? "",
    lineItems: record?.lineItems ?? "",
  };
}

export function RecordForm({ vehicleId, recordId }: { vehicleId: string; recordId?: string }) {
  const garage = useGarage();
  const vehicle = garage.vehicles.find((item) => item.id === vehicleId);
  const existing = garage.records.find((record) => record.id === recordId && record.vehicleId === vehicleId);
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const initial = useMemo(() => draftFrom(existing), [existing]);
  const [draft, setDraft] = useState<RecordDraft>(initial);
  const [keptIds, setKeptIds] = useState<string[]>(existing?.receiptIds ?? []);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [customService, setCustomService] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [resizedNote, setResizedNote] = useState(false);
  const [ocr, setOcr] = useState<OcrState>({ status: "idle" });
  const [lineNote, setLineNote] = useState<string | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const lineItemsRef = useRef(draft.lineItems);
  lineItemsRef.current = draft.lineItems;

  const missingVehicle = !vehicle;
  const missingRecord = Boolean(recordId && !existing);
  const receiptIds = [...keptIds, ...pendingIds];
  const attached = receiptIds
    .map((id) => garage.receipts.find((receipt) => receipt.id === id))
    .filter((receipt): receipt is ReceiptView => Boolean(receipt));
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(initial) ||
    pendingIds.length > 0 ||
    removedIds.length > 0 ||
    JSON.stringify(keptIds) !== JSON.stringify(existing?.receiptIds ?? []);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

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
  }, [dirty, garage]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (missingVehicle || missingRecord || !vehicle) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <h1 className="font-display text-4xl uppercase">Record not in this log</h1>
        <Button className="mt-4" onClick={() => void garage.navigate("/")}>
          Back to garage
        </Button>
      </section>
    );
  }
  const selectedVehicle = vehicle;

  function update<K extends keyof RecordDraft>(key: K, value: RecordDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function toggleService(label: string) {
    setDraft((current) => {
      const exists = current.services.some((service) => service.toLowerCase() === label.toLowerCase());
      return {
        ...current,
        services: exists
          ? current.services.filter((service) => service.toLowerCase() !== label.toLowerCase())
          : [...current.services, label],
      };
    });
  }

  function addCustom() {
    const name = validateServiceName(customService);
    if (!name) {
      setErrors((current) => ({ ...current, services: "Enter a service of 1 to 60 characters." }));
      return;
    }
    setErrors((current) => ({ ...current, services: undefined }));
    toggleService(name);
    setCustomService("");
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setFormError(null);
    let count = keptIds.length + pendingIds.length;
    for (const file of Array.from(files)) {
      if (count >= MAX_RECEIPTS) {
        setFormError(`A record can hold ${MAX_RECEIPTS} receipt images.`);
        break;
      }
      count += 1;
      const result = await garage.addPendingReceipt(sessionId, file);
      if (!result.ok) {
        setFormError(result.error);
        break;
      }
      setPendingIds((current) => [...current, result.receiptId]);
      if (result.resized) setResizedNote(true);
      void readReceipt(result.receiptId, result.blob);
    }
  }

  async function readReceipt(receiptId: string, knownBlob?: Blob) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLineNote(null);
    setOcr({ status: "reading", receiptId, progress: 0, message: "Starting the local reader" });
    const receipt = garage.receipts.find((item) => item.id === receiptId);
    const blob = knownBlob ?? (receipt ? await fetch(receipt.url).then((response) => response.blob()) : null);
    if (!blob) {
      setOcr({ status: "failed", receiptId, message: "The photo is not available to read. You can still type the record." });
      return;
    }
    const outcome = await recognizeReceipt(blob, {
      signal: controller.signal,
      context: browserParseContext(),
      href: window.location.href,
      onProgress: (progress, message) => {
        if (!controller.signal.aborted) setOcr({ status: "reading", receiptId, progress, message });
      },
    });
    if (controller.signal.aborted || !outcome.ok && outcome.reason === "cancelled") {
      setOcr({ status: "cancelled", receiptId });
      return;
    }
    if (!outcome.ok) {
      setOcr({ status: "failed", receiptId, message: outcome.message });
      return;
    }
    setOcr({ status: "done", receiptId, text: outcome.text, parsed: outcome.parsed, useful: outcome.useful });
    fillLineItems(outcome.parsed);
  }

  // The scan fills the line-items box only when it is empty, so typed lines are never overwritten.
  // The lines stay editable and nothing is saved until the record is saved.
  function fillLineItems(parsed: ParsedReceipt) {
    const style = decimalStyleForLocale(browserLocale());
    const text = lineItemsToText(parsed.lineItems, style);
    if (!text) {
      setLineNote("The scan found no line items on this receipt. Type them in, or leave this blank.");
      return;
    }
    const count = parsed.lineItems.length;
    const noun = `${count} line${count === 1 ? "" : "s"}`;
    if (lineItemsRef.current.trim()) {
      setLineNote(`The scan found ${noun}. Your own lines were kept. Use "Add scanned lines" to append them.`);
      return;
    }
    setDraft((current) => ({ ...current, lineItems: current.lineItems.trim() ? current.lineItems : text }));
    setLineNote(`Filled ${noun} from the scan. Check each one, then edit or delete before you save.`);
  }

  function appendScannedLines(parsed: ParsedReceipt) {
    const style = decimalStyleForLocale(browserLocale());
    const text = lineItemsToText(parsed.lineItems, style);
    setDraft((current) => ({ ...current, lineItems: mergeLineText(current.lineItems, text) }));
    setLineNote("Added the scanned lines that were not already in the box. Check them before you save.");
  }

  function applyEmpty(parsed: ParsedReceipt) {
    setDraft((current) => ({
      ...current,
      date: current.date.trim() || parsed.date?.value || "",
      cost: current.cost.trim() || (parsed.totalCents ? (parsed.totalCents.value / 100).toFixed(2) : ""),
      mileage: current.mileage.trim() || (parsed.mileage ? String(parsed.mileage.value) : ""),
      services: mergeServices(current.services, parsed.services.map((service) => service.value)),
    }));
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const style = decimalStyleForLocale(browserLocale());
    const parsed = validateRecord(draft, style);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError("The service record was not saved.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const result = await garage.saveRecord({
      existing: existing ?? null,
      vehicle: selectedVehicle,
      draft,
      receiptIds,
      deleteReceiptIds: removedIds,
    });
    setSaving(false);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    garage.registerBlocker(null);
    await garage.navigate(`/vehicles/${selectedVehicle.id}/records/${result.record.id}`);
  }

  async function discardAndLeave() {
    const result = await garage.discardPending(pendingIds);
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setPendingIds([]);
    setLeaveOpen(false);
    resolver.current?.(true);
    resolver.current = null;
  }

  const mileageNumber = Number(draft.mileage.replace(/[,.\s]/g, ""));
  const mileageHint =
    draft.mileage.trim() && Number.isInteger(mileageNumber) && vehicle.odometer !== null && mileageNumber > vehicle.odometer
      ? `Saving will update the odometer from ${vehicle.odometer} ${vehicle.unit} to ${mileageNumber} ${vehicle.unit}.`
      : `Optional, in ${vehicle.unit}.`;

  return (
    <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(18rem,0.85fr)]" noValidate>
      <div className="grid gap-5">
        <div>
          <button type="button" className="text-sm font-semibold text-copper underline" onClick={() => void garage.navigate(`/vehicles/${vehicle.id}`)}>
            {vehicle.nickname}
          </button>
          <h1 className="mt-2 font-display text-5xl uppercase tracking-wide">{existing ? "Edit service" : "Add service"}</h1>
        </div>
        {formError ? (
          <p className="rounded-md border border-danger bg-[#fff1f2] px-3 py-2 text-sm text-danger" role="alert">
            {formError}
          </p>
        ) : null}
        <Field label="Date" htmlFor="service-date" error={errors.date} hint="Required. Use the date on the invoice.">
          <Input id="service-date" type="date" value={draft.date} onChange={(event) => update("date", event.target.value)} aria-invalid={Boolean(errors.date)} aria-describedby={describedBy("service-date", errors.date, "Required. Use the date on the invoice.")} required />
        </Field>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">Services</legend>
          <p className="text-sm text-muted">Required. Pick one or more, or type your own.</p>
          <div className="flex flex-wrap gap-2">
            {COMMON_SERVICES.map((service) => {
              const selected = draft.services.some((item) => item.toLowerCase() === service.toLowerCase());
              return (
                <button
                  key={service}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleService(service)}
                  className={`rounded-full border px-3 py-1 text-sm ${selected ? "border-forest bg-forest text-[var(--paper)]" : "border-line bg-card text-ink"}`}
                >
                  {service}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <Input id="custom-service" value={customService} onChange={(event) => setCustomService(event.target.value)} placeholder="Other service" aria-label="Other service" />
            <Button type="button" variant="outline" onClick={addCustom}>
              Add
            </Button>
          </div>
          {draft.services.length ? (
            <ul className="flex flex-wrap gap-2">
              {draft.services.map((service) => (
                <li key={service}>
                  <button type="button" className="rounded-full bg-amber px-3 py-1 text-sm font-semibold text-ink" onClick={() => toggleService(service)}>
                    {service} <span className="sr-only">Remove</span>
                    <span aria-hidden>×</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {errors.services ? (
            <p className="text-sm font-semibold text-danger" role="alert">
              {errors.services}
            </p>
          ) : null}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Mileage (${vehicle.unit})`} htmlFor="mileage" error={errors.mileage} hint={mileageHint}>
            <Input id="mileage" inputMode="numeric" value={draft.mileage} onChange={(event) => update("mileage", event.target.value)} aria-invalid={Boolean(errors.mileage)} aria-describedby={describedBy("mileage", errors.mileage, mileageHint)} />
          </Field>
          <Field label="Cost" htmlFor="cost" error={errors.cost} hint="Optional. Up to two decimal places.">
            <Input id="cost" inputMode="decimal" value={draft.cost} onChange={(event) => update("cost", event.target.value)} aria-invalid={Boolean(errors.cost)} aria-describedby={describedBy("cost", errors.cost, "Optional. Up to two decimal places.")} />
          </Field>
        </div>
        <Field label="Shop" htmlFor="shop" error={errors.shop} hint="Optional.">
          <Input id="shop" value={draft.shop} onChange={(event) => update("shop", event.target.value)} aria-invalid={Boolean(errors.shop)} aria-describedby={describedBy("shop", errors.shop, "Optional.")} />
        </Field>
        <Field label="Notes" htmlFor="notes" error={errors.notes} hint="Optional.">
          <Textarea id="notes" value={draft.notes} onChange={(event) => update("notes", event.target.value)} aria-invalid={Boolean(errors.notes)} aria-describedby={describedBy("notes", errors.notes, "Optional.")} />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="accent" disabled={saving}>
            {saving ? "Saving…" : "Save service"}
          </Button>
          <Button type="button" variant="outline" onClick={() => void garage.navigate(`/vehicles/${vehicle.id}`)}>
            Cancel
          </Button>
        </div>
      </div>
      <aside className="grid content-start gap-3">
        <div className="rounded-lg border border-line bg-card p-4">
          <h2 className="font-display text-3xl uppercase tracking-wide">Receipt</h2>
          <p className="mt-1 text-sm text-muted">Take a photo or choose an image. Reading happens in this browser and only fills empty fields after you accept a suggestion.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => cameraRef.current?.click()}>
              <Camera className="h-4 w-4" aria-hidden />
              Take photo
            </Button>
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
              <ImagePlus className="h-4 w-4" aria-hidden />
              Choose image
            </Button>
          </div>
          <input
            ref={cameraRef}
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            aria-hidden
            tabIndex={-1}
            onChange={(event) => {
              void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <input
            ref={fileRef}
            className="sr-only"
            type="file"
            accept="image/*"
            multiple
            aria-hidden
            tabIndex={-1}
            onChange={(event) => {
              void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          {resizedNote ? <p className="mt-2 text-sm text-muted">A large photo was reduced so it can fit in this browser’s storage.</p> : null}
          {ocr.status === "reading" ? (
            <div className="mt-3" role="status">
              <p className="text-sm font-semibold">Reading receipt… {Math.round(ocr.progress * 100)}%</p>
              <p className="text-xs text-muted">{ocr.message}</p>
              <Button className="mt-2" size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
                Cancel reading
              </Button>
            </div>
          ) : null}
          {ocr.status === "failed" ? (
            <p className="mt-3 text-sm text-danger" role="alert">
              {ocr.message}
            </p>
          ) : null}
          {ocr.status === "cancelled" ? <p className="mt-3 text-sm">Reading cancelled. The photo is still attached.</p> : null}
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {attached.map((receipt, index) => (
              <li key={receipt.id} className="overflow-hidden rounded-md border border-line">
                <button type="button" className="block w-full" onClick={() => setViewer(index)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={receipt.url} alt="" className="h-28 w-full object-cover" />
                </button>
                <div className="flex gap-1 p-1">
                  <Button size="sm" variant="ghost" onClick={() => void readReceipt(receipt.id)}>
                    Read
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (pendingIds.includes(receipt.id)) {
                        setPendingIds((current) => current.filter((id) => id !== receipt.id));
                        void garage.discardPending([receipt.id]);
                      } else {
                        setKeptIds((current) => current.filter((id) => id !== receipt.id));
                        setRemovedIds((current) => [...current, receipt.id]);
                      }
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-line pt-3">
            <Field label="Line items" htmlFor="line-items" error={errors.lineItems} hint="One per line: quantity, description, amount. A receipt scan fills this for you. Edit freely.">
              <Textarea
                id="line-items"
                rows={Math.min(12, Math.max(4, draft.lineItems.split("\n").length + 1))}
                value={draft.lineItems}
                placeholder={"2 x Wiper Blade 22in - 27.98\nOil Filter PH3614 - 8.49"}
                onChange={(event) => update("lineItems", event.target.value)}
                aria-invalid={Boolean(errors.lineItems)}
                aria-describedby={describedBy("line-items", errors.lineItems, "One per line: quantity, description, amount. A receipt scan fills this for you. Edit freely.")}
              />
            </Field>
            {ocr.status === "reading" ? (
              <p className="mt-2 text-sm text-muted" role="status">
                Reading the receipt… lines will appear here when it finishes.
              </p>
            ) : lineNote ? (
              <p className="mt-2 text-sm" role="status" data-testid="line-note">
                {lineNote}
              </p>
            ) : null}
          </div>
        </div>
        {ocr.status === "done" ? (
          <SuggestionPanel
            text={ocr.text}
            parsed={ocr.parsed}
            useful={ocr.useful}
            dateFilled={Boolean(draft.date.trim())}
            costFilled={Boolean(draft.cost.trim())}
            mileageFilled={Boolean(draft.mileage.trim())}
            services={draft.services}
            onUseDate={(value) => update("date", draft.date.trim() ? draft.date : value)}
            onUseCost={(cents) => update("cost", draft.cost.trim() ? draft.cost : (cents / 100).toFixed(2))}
            onUseMileage={(value) => update("mileage", draft.mileage.trim() ? draft.mileage : String(value))}
            onUseService={(value) => setDraft((current) => ({ ...current, services: mergeServices(current.services, [value]) }))}
            onUseEmpty={() => applyEmpty(ocr.parsed)}
            lineCount={ocr.parsed.lineItems.length}
            onAddLines={() => appendScannedLines(ocr.parsed)}
          />
        ) : null}
      </aside>
      {viewer !== null ? <ReceiptViewer receipts={attached} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} /> : null}
      <ConfirmDialog
        open={leaveOpen}
        title="Discard unsaved changes?"
        description="The service draft will be dropped. Photos added on this visit are removed. Photos already saved on the record stay."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        danger
        onConfirm={() => void discardAndLeave()}
        onCancel={() => {
          setLeaveOpen(false);
          resolver.current?.(false);
          resolver.current = null;
        }}
      />
    </form>
  );
}

function mergeServices(current: string[], incoming: string[]): string[] {
  const next = [...current];
  for (const service of incoming) {
    if (!next.some((item) => item.toLowerCase() === service.toLowerCase())) next.push(service);
  }
  return next;
}
