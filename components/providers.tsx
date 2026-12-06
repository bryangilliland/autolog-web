"use client";

import { useRouter } from "next/navigation";
import { withBasePath } from "@/lib/base-path";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { parseBackup } from "@/lib/backup";
import {
  buildBackup,
  deleteReceipts,
  deleteRecord,
  deleteVehicle,
  importBackup,
  loadLog,
  putReceipt,
  saveMaintenance,
  saveVehicle as persistVehicle,
} from "@/lib/db";
import { storageErrorMessage, unavailableDatabaseMessage } from "@/lib/errors";
import { prepareReceiptImage } from "@/lib/images";
import { browserLocale, decimalStyleForLocale } from "@/lib/locale";
import type { FieldErrors, MaintenanceRecord, Receipt, RecordDraft, Vehicle, VehicleDraft } from "@/lib/types";
import { validateRecord, validateVehicle } from "@/lib/validation";

export interface ReceiptView {
  id: string;
  recordId: string | null;
  pendingSessionId: string | null;
  mimeType: string;
  fileName: string;
  createdAt: string;
  width: number | null;
  height: number | null;
  url: string;
}

interface GarageValue {
  status: "loading" | "ready" | "error";
  error: string | null;
  warning: string | null;
  dismissWarning: () => void;
  vehicles: Vehicle[];
  records: MaintenanceRecord[];
  receipts: ReceiptView[];
  saveVehicle: (
    draft: VehicleDraft,
    existing?: Vehicle,
  ) => Promise<{ ok: true; vehicle: Vehicle } | { ok: false; error: string; errors?: FieldErrors }>;
  removeVehicle: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  saveRecord: (input: {
    existing: MaintenanceRecord | null;
    vehicle: Vehicle;
    draft: RecordDraft;
    receiptIds: string[];
    deleteReceiptIds: string[];
  }) => Promise<{ ok: true; record: MaintenanceRecord } | { ok: false; error: string }>;
  removeRecord: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  addPendingReceipt: (
    sessionId: string,
    file: File,
  ) => Promise<{ ok: true; receiptId: string; resized: boolean; blob: Blob } | { ok: false; error: string }>;
  discardPending: (ids: string[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  exportBackup: () => Promise<{ ok: true; blob: Blob; filename: string } | { ok: false; error: string }>;
  readBackup: (file: File) => Promise<{ ok: true; summary: string; text: string } | { ok: false; error: string }>;
  importBackupText: (text: string, mode: "replace" | "merge") => Promise<{ ok: true } | { ok: false; error: string }>;
  registerBlocker: (blocker: (() => Promise<boolean>) | null) => void;
  navigate: (href: string) => Promise<void>;
}

const GarageContext = createContext<GarageValue | null>(null);

export function useGarage(): GarageValue {
  const value = useContext(GarageContext);
  if (!value) throw new Error("AutoLog storage is not ready.");
  return value;
}

export function GarageProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const blocker = useRef<(() => Promise<boolean>) | null>(null);
  const urls = useRef<Map<string, { url: string; size: number; createdAt: string }>>(new Map());
  const [status, setStatus] = useState<GarageValue["status"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [receipts, setReceipts] = useState<ReceiptView[]>([]);

  const viewsFor = useCallback((nextReceipts: Receipt[]): ReceiptView[] => {
    const next = new Map<string, { url: string; size: number; createdAt: string }>();
    const views = nextReceipts.map((receipt) => {
      const existing = urls.current.get(receipt.id);
      const same = existing && existing.size === receipt.blob.size && existing.createdAt === receipt.createdAt;
      const url = same ? existing.url : URL.createObjectURL(receipt.blob);
      if (existing && !same) URL.revokeObjectURL(existing.url);
      next.set(receipt.id, { url, size: receipt.blob.size, createdAt: receipt.createdAt });
      return {
        id: receipt.id,
        recordId: receipt.recordId,
        pendingSessionId: receipt.pendingSessionId,
        mimeType: receipt.mimeType,
        fileName: receipt.fileName,
        createdAt: receipt.createdAt,
        width: receipt.width,
        height: receipt.height,
        url,
      };
    });
    urls.current.forEach((value, id) => {
      if (!next.has(id)) URL.revokeObjectURL(value.url);
    });
    urls.current = next;
    return views;
  }, []);

  const applyLoad = useCallback(async () => {
    const loaded = await loadLog();
    setVehicles(loaded.vehicles);
    setRecords(loaded.records);
    setReceipts(viewsFor(loaded.receipts));
    setWarning(loaded.warning);
    setStatus("ready");
    setError(null);
  }, [viewsFor]);

  useEffect(() => {
    let cancelled = false;
    if (typeof indexedDB === "undefined") {
      setStatus("error");
      setError(unavailableDatabaseMessage());
      return;
    }
    loadLog()
      .then((loaded) => {
        if (cancelled) return;
        setVehicles(loaded.vehicles);
        setRecords(loaded.records);
        setReceipts(viewsFor(loaded.receipts));
        setWarning(loaded.warning);
        setStatus("ready");
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setStatus("error");
        setError(storageErrorMessage(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [viewsFor]);

  useEffect(() => {
    const current = urls.current;
    return () => {
      current.forEach((value) => URL.revokeObjectURL(value.url));
    };
  }, []);

  const registerBlocker = useCallback((next: (() => Promise<boolean>) | null) => {
    blocker.current = next;
  }, []);

  const navigate = useCallback(
    async (href: string) => {
      if (blocker.current) {
        const allowed = await blocker.current();
        if (!allowed) return;
      }
      // Static export only pre-renders a few paths. Deep links such as
      // /vehicles/<id> are served as 404.html on GitHub Pages, so use a
      // full load for those and keep client navigation for the rest.
      const known = href === "/" || href === "/vehicles/new" || href.startsWith("/vehicles/new/");
      if (known) router.push(href);
      else window.location.assign(withBasePath(href.startsWith("/") ? href : `/${href}`));
    },
    [router],
  );

  const value = useMemo<GarageValue>(
    () => ({
      status,
      error,
      warning,
      dismissWarning: () => setWarning(null),
      vehicles,
      records,
      receipts,
      registerBlocker,
      navigate,
      async saveVehicle(draft, existing) {
        const parsed = validateVehicle(draft);
        if (!parsed.ok) return { ok: false, error: "Check the highlighted fields.", errors: parsed.errors };
        const now = new Date().toISOString();
        const vehicle: Vehicle = {
          id: existing?.id ?? crypto.randomUUID(),
          ...parsed.value,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        try {
          await persistVehicle(vehicle);
          await applyLoad();
          return { ok: true, vehicle };
        } catch (saveError) {
          return { ok: false, error: storageErrorMessage(saveError) };
        }
      },
      async removeVehicle(id) {
        try {
          await deleteVehicle(id);
          await applyLoad();
          return { ok: true };
        } catch (removeError) {
          return { ok: false, error: storageErrorMessage(removeError) };
        }
      },
      async saveRecord(input) {
        const style = decimalStyleForLocale(browserLocale());
        const parsed = validateRecord(input.draft, style);
        if (!parsed.ok) return { ok: false, error: "Check the highlighted fields." };
        const now = new Date().toISOString();
        const record: MaintenanceRecord = {
          id: input.existing?.id ?? crypto.randomUUID(),
          vehicleId: input.vehicle.id,
          ...parsed.value,
          receiptIds: input.receiptIds,
          createdAt: input.existing?.createdAt ?? now,
          updatedAt: now,
        };
        const vehicle =
          parsed.value.mileage !== null &&
          (input.vehicle.odometer === null || parsed.value.mileage > input.vehicle.odometer)
            ? { ...input.vehicle, odometer: parsed.value.mileage, updatedAt: now }
            : null;
        try {
          await saveMaintenance({ record, vehicle, deleteReceiptIds: input.deleteReceiptIds });
          await applyLoad();
          return { ok: true, record };
        } catch (saveError) {
          return { ok: false, error: storageErrorMessage(saveError) };
        }
      },
      async removeRecord(id) {
        try {
          await deleteRecord(id);
          await applyLoad();
          return { ok: true };
        } catch (removeError) {
          return { ok: false, error: storageErrorMessage(removeError) };
        }
      },
      async addPendingReceipt(sessionId, file) {
        try {
          const prepared = await prepareReceiptImage(file);
          const receipt: Receipt = {
            id: crypto.randomUUID(),
            recordId: null,
            pendingSessionId: sessionId,
            blob: prepared.blob,
            mimeType: prepared.mimeType,
            fileName: prepared.fileName,
            createdAt: new Date().toISOString(),
            width: prepared.width,
            height: prepared.height,
          };
          await putReceipt(receipt);
          await applyLoad();
          return { ok: true, receiptId: receipt.id, resized: prepared.resized, blob: prepared.blob };
        } catch (addError) {
          const message = addError instanceof Error && addError.message.startsWith("Choose")
            ? addError.message
            : addError instanceof Error && addError.message.startsWith("This browser")
              ? addError.message
              : storageErrorMessage(addError);
          return { ok: false, error: message };
        }
      },
      async discardPending(ids) {
        try {
          await deleteReceipts(ids);
          await applyLoad();
          return { ok: true };
        } catch (discardError) {
          return { ok: false, error: storageErrorMessage(discardError) };
        }
      },
      async exportBackup() {
        try {
          const backup = await buildBackup();
          const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
          const day = backup.exportedAt.slice(0, 10);
          return { ok: true, blob, filename: `autolog-backup-${day}.json` };
        } catch (exportError) {
          return { ok: false, error: storageErrorMessage(exportError) };
        }
      },
      async readBackup(file) {
        try {
          const text = await file.text();
          const parsed = parseBackup(JSON.parse(text) as unknown);
          if (!parsed.ok) return { ok: false, error: parsed.errors.join(" ") };
          const summary = `${parsed.backup.vehicles.length} vehicles, ${parsed.backup.records.length} service records, and ${parsed.backup.receipts.length} receipt images.`;
          return { ok: true, summary, text };
        } catch {
          return { ok: false, error: "That file could not be read as an AutoLog backup. Nothing was changed." };
        }
      },
      async importBackupText(text, mode) {
        try {
          const parsed = parseBackup(JSON.parse(text) as unknown);
          if (!parsed.ok) return { ok: false, error: parsed.errors.join(" ") };
          await importBackup(parsed.backup, mode);
          await applyLoad();
          return { ok: true };
        } catch (importError) {
          return { ok: false, error: storageErrorMessage(importError) };
        }
      },
    }),
    [applyLoad, error, navigate, receipts, records, registerBlocker, status, vehicles, warning],
  );

  return <GarageContext.Provider value={value}>{children}</GarageContext.Provider>;
}
