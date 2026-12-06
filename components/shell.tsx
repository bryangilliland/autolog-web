"use client";

import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useGarage } from "@/components/providers";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const garage = useGarage();
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [backupText, setBackupText] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  async function onExport() {
    setNotice(null);
    const result = await garage.exportBackup();
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    download(result.blob, result.filename);
    setNotice("Backup downloaded. It includes receipt images and stays on this computer until you move the file.");
  }

  async function onFile(file: File | undefined) {
    setNotice(null);
    setImportError(null);
    if (!file) return;
    const result = await garage.readBackup(file);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setBackupText(result.text);
    setSummary(result.summary);
  }

  async function runImport(mode: "replace" | "merge") {
    if (!backupText) return;
    setImporting(true);
    const result = await garage.importBackupText(backupText, mode);
    setImporting(false);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    setBackupText(null);
    setNotice(mode === "replace" ? "Backup replaced the log on this browser." : "Backup merged into the log on this browser.");
  }

  return (
    <div className="min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="bg-forest text-[var(--paper)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <button type="button" className="flex items-center gap-3 rounded-md text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber" onClick={() => void garage.navigate("/")}>
            <span className="grid h-10 w-10 place-items-center rounded-md bg-amber font-display text-xl text-ink" aria-hidden>
              A
            </span>
            <span>
              <span className="block font-display text-2xl uppercase leading-none tracking-[0.14em]">AutoLog</span>
              <span className="mt-1 block text-xs uppercase tracking-[0.16em] text-[#d9d1c3]">Service log on this browser</span>
            </span>
          </button>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button variant="ghost" size="sm" className="text-[var(--paper)] hover:bg-white/10" onClick={() => void onExport()}>
              <Download className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Export</span>
            </Button>
            <Button variant="ghost" size="sm" className="text-[var(--paper)] hover:bg-white/10" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Import</span>
            </Button>
            <input
              ref={fileRef}
              className="sr-only"
              type="file"
              accept="application/json,.json"
              aria-label="Import AutoLog backup"
              onChange={(event) => {
                void onFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
        </div>
      </header>
      {garage.warning ? (
        <div className="border-b border-[#e7c27a] bg-[#fff4d6] text-ink" role="status">
          <div className="mx-auto flex max-w-5xl items-start justify-between gap-3 px-4 py-3 text-sm">
            <p>{garage.warning}</p>
            <button type="button" className="font-semibold underline" onClick={garage.dismissWarning}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      {notice ? (
        <div className="border-b border-line bg-card" role="status">
          <div className="mx-auto flex max-w-5xl items-start justify-between gap-3 px-4 py-3 text-sm">
            <p>{notice}</p>
            <button type="button" className="font-semibold underline" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        </div>
      ) : null}
      <main id="content" className="mx-auto max-w-5xl px-4 py-6 pb-24">
        {garage.status === "loading" ? <p className="text-muted">Opening the log stored in this browser…</p> : null}
        {garage.status === "error" ? (
          <section className="rounded-lg border border-line bg-card p-6">
            <h1 className="font-display text-4xl uppercase tracking-wide">Log unavailable</h1>
            <p className="mt-3 max-w-xl text-base">{garage.error}</p>
          </section>
        ) : null}
        {garage.status === "ready" ? children : null}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-4 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>Stored in this browser only. No account and no sync. Clearing site data deletes the log.</p>
          <button type="button" className="w-fit font-semibold text-ink underline" onClick={() => setAboutOpen(true)}>
            How storage and receipt reading work
          </button>
        </div>
      </footer>
      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent title="On this browser" description="AutoLog does not upload the log.">
          <div className="grid gap-3 text-sm leading-6">
            <p>Vehicles, service records, and receipt photos live in this browser’s IndexedDB. Another computer, another browser, or a cleared site-data setting will not have them.</p>
            <p>Export writes a JSON backup that includes the receipt images. Import can replace this browser’s log or merge entries that share the same ids. CSV export from a vehicle is a spreadsheet of the service rows only, without photos.</p>
            <p>Receipt reading uses Tesseract.js in the page. The worker, the recognition engine, and the English model are files shipped with this app under /ocr. AutoLog passes those local paths in and does not fall back to a third-party download. The first read loads those files in this browser; the browser’s normal file cache may keep them. The model is not copied into a second database. The photo and the text recognized from it stay here.</p>
            <p>The reader looks for a date, a total, a mileage, and known services. It skips future dates, subtotals, tax, parts and labor lines, next-due mileage, and multi-point inspection. It does not invent a value, and it does not read the shop name. You review every suggestion before it fills an empty field. If reading fails or you cancel it, type the record yourself. The photo remains attached either way.</p>
            <p>English receipts work best. Handwritten, faded, or unusual invoices may produce nothing useful.</p>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={backupText !== null}
        onOpenChange={(open) => {
          if (!open && !importing) {
            setBackupText(null);
            setImportError(null);
          }
        }}
      >
        <DialogContent title="Import backup" description="Nothing is written until you choose replace or merge.">
          <p className="text-sm leading-6">{importError ?? `${summary} Replace removes the vehicles, records, and receipt images already stored here. Merge keeps them and overwrites entries that share an id.`}</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" disabled={importing} onClick={() => { setBackupText(null); setImportError(null); }}>
              Cancel
            </Button>
            <Button variant="outline" disabled={importing || Boolean(importError)} onClick={() => void runImport("merge")}>
              Merge by id
            </Button>
            <Button variant="danger" disabled={importing || Boolean(importError)} onClick={() => void runImport("replace")}>
              {importing ? "Importing…" : "Replace this log"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
