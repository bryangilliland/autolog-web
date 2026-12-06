"use client";

import { useState } from "react";
import { useGarage, type ReceiptView } from "@/components/providers";
import { ReceiptViewer } from "@/components/receipt-viewer";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatCost, formatDate, formatOdometer } from "@/lib/format";
import { browserLocale } from "@/lib/locale";

export function RecordDetail({ vehicleId, recordId }: { vehicleId: string; recordId: string }) {
  const garage = useGarage();
  const vehicle = garage.vehicles.find((item) => item.id === vehicleId);
  const record = garage.records.find((item) => item.id === recordId && item.vehicleId === vehicleId);
  const receipts = (record?.receiptIds ?? [])
    .map((id) => garage.receipts.find((receipt) => receipt.id === id))
    .filter((receipt): receipt is ReceiptView => Boolean(receipt));
  const [viewer, setViewer] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locale = browserLocale();

  if (!vehicle || !record) {
    return (
      <section className="rounded-lg border border-line bg-card p-6">
        <h1 className="font-display text-4xl uppercase">Record not in this log</h1>
        <Button className="mt-4" onClick={() => void garage.navigate(vehicle ? `/vehicles/${vehicle.id}` : "/")}>
          Back
        </Button>
      </section>
    );
  }

  async function onDelete() {
    setDeleting(true);
    const result = await garage.removeRecord(record!.id);
    setDeleting(false);
    if (!result.ok) {
      setConfirmDelete(false);
      setError(result.error);
      return;
    }
    await garage.navigate(`/vehicles/${vehicle!.id}`);
  }

  return (
    <article>
      <button type="button" className="text-sm font-semibold text-copper underline" onClick={() => void garage.navigate(`/vehicles/${vehicle.id}`)}>
        {vehicle.nickname}
      </button>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-display text-2xl uppercase tracking-wide text-copper">{formatDate(record.date, locale)}</p>
          <h1 className="font-display text-5xl uppercase leading-none tracking-wide">{record.services.join(", ")}</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void garage.navigate(`/vehicles/${vehicle.id}/records/${record.id}/edit`)}>
            Edit
          </Button>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      </div>
      {error ? (
        <p className="mt-3 text-sm font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <dl className="mt-5 grid gap-3 rounded-lg border border-line bg-card p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Mileage</dt>
          <dd>{record.mileage === null ? "Not recorded" : formatOdometer(record.mileage, vehicle.unit, locale)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Cost</dt>
          <dd>{record.costCents === null ? "Not recorded" : formatCost(record.costCents, locale)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Shop</dt>
          <dd>{record.shop || "Not recorded"}</dd>
        </div>
        {record.lineItems ? (
          <div>
            <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Line items</dt>
            <dd className="whitespace-pre-wrap">{record.lineItems}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Notes</dt>
          <dd className="whitespace-pre-wrap">{record.notes || "None"}</dd>
        </div>
      </dl>
      <h2 className="mt-6 font-display text-3xl uppercase tracking-wide">Receipts</h2>
      {receipts.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No receipt image is attached.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {receipts.map((receipt, index) => (
            <li key={receipt.id}>
              <button type="button" className="w-full overflow-hidden rounded-lg border border-line bg-card text-left" onClick={() => setViewer(index)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={receipt.url} alt={`Open receipt ${receipt.fileName || index + 1}`} className="h-64 w-full bg-[#f7f4ee] object-contain" />
                <span className="block px-2 py-2 text-xs text-muted">{receipt.fileName || `Receipt ${index + 1}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {viewer !== null ? <ReceiptViewer receipts={receipts} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} /> : null}
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this service record?"
        description={`The ${formatDate(record.date, locale)} record and ${receipts.length} receipt ${receipts.length === 1 ? "image" : "images"} will be removed from this browser.`}
        confirmLabel="Delete record"
        cancelLabel="Keep record"
        danger
        pending={deleting}
        onConfirm={() => void onDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </article>
  );
}
