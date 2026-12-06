import { withBasePath } from "./base-path";
import { parseReceipt, receiptHasSuggestion } from "./parser";
import type { ParseContext, ParsedReceipt } from "./types";

export interface OcrAssetManifest {
  workerPath: string;
  corePath: string;
  langPath: string;
  gzip: boolean;
  oem: number;
  cacheMethod: string;
  workerBlobURL: boolean;
  lang: string;
  tesseractVersion?: string;
  coreVersion?: string;
}

export function assertLocalOcrPaths(
  manifest: Pick<OcrAssetManifest, "workerPath" | "corePath" | "langPath">,
  pageHref: string,
): void {
  const page = new URL(pageHref);
  const entries = [
    ["workerPath", manifest.workerPath],
    ["corePath", manifest.corePath],
    ["langPath", manifest.langPath],
  ] as const;
  for (const [key, value] of entries) {
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`OCR ${key} is missing. Receipt reading stays off until the local files are available.`);
    }
    const asset = new URL(value, page);
    if (asset.origin !== page.origin) {
      throw new Error(`OCR ${key} must be served by this site. AutoLog will not load it from ${asset.origin}.`);
    }
    // On GitHub Pages the site lives under /autolog-web, so the worker is
    // at /autolog-web/ocr/.... Locally it is at /ocr/.... Either is fine as
    // long as the file stays on this origin and under an /ocr/ folder.
    if (!asset.pathname.includes("/ocr/")) {
      throw new Error(`OCR ${key} must stay under /ocr/ on this site.`);
    }
  }
}

export function manifestFromUnknown(value: unknown): OcrAssetManifest {
  if (typeof value !== "object" || value === null) throw new Error("OCR manifest is missing.");
  const manifest = value as Partial<OcrAssetManifest>;
  const parsed: OcrAssetManifest = {
    workerPath: String(manifest.workerPath ?? ""),
    corePath: String(manifest.corePath ?? ""),
    langPath: String(manifest.langPath ?? ""),
    gzip: manifest.gzip === true,
    oem: manifest.oem === 1 ? 1 : 1,
    cacheMethod: manifest.cacheMethod === "none" ? "none" : "none",
    workerBlobURL: false,
    lang: manifest.lang === "eng" ? "eng" : "eng",
    tesseractVersion: manifest.tesseractVersion,
    coreVersion: manifest.coreVersion,
  };
  if (manifest.gzip !== true) throw new Error("OCR manifest must use the bundled gzip English model.");
  if (manifest.workerBlobURL !== false) throw new Error("OCR manifest must keep the worker on this site.");
  if (manifest.cacheMethod !== "none") throw new Error("OCR manifest must not enable a separate model cache.");
  return parsed;
}

export async function loadOcrManifest(href: string, fetchImpl: typeof fetch = fetch): Promise<OcrAssetManifest> {
  const response = await fetchImpl(new URL(withBasePath("/ocr/manifest.json"), href));
  if (!response.ok) {
    throw new Error("The local OCR files are missing from this copy of AutoLog. You can still type the service record.");
  }
  const manifest = manifestFromUnknown(await response.json());
  assertLocalOcrPaths(manifest, href);
  return manifest;
}

export type OcrSuccess = {
  ok: true;
  text: string;
  parsed: ParsedReceipt;
  useful: boolean;
};

export type OcrFailure = {
  ok: false;
  reason: "cancelled" | "failed";
  message: string;
};

interface RecognizeWorker {
  recognize: (image: Blob) => Promise<{ data: { text?: string | null } }>;
  terminate: () => Promise<unknown>;
}

export async function recognizeReceipt(
  blob: Blob,
  options: {
    signal: AbortSignal;
    context: ParseContext;
    href: string;
    onProgress?: (progress: number, status: string) => void;
    fetchImpl?: typeof fetch;
    createWorkerImpl?: (manifest: OcrAssetManifest) => Promise<RecognizeWorker>;
  },
): Promise<OcrSuccess | OcrFailure> {
  if (options.signal.aborted) {
    return { ok: false, reason: "cancelled", message: "Reading cancelled. The photo is still attached." };
  }

  let worker: RecognizeWorker | null = null;
  const stop = async () => {
    if (!worker) return;
    const current = worker;
    worker = null;
    try {
      await current.terminate();
    } catch {
      /* the worker may already be gone */
    }
  };
  const onAbort = () => {
    void stop();
  };
  options.signal.addEventListener("abort", onAbort, { once: true });

  try {
    const manifest = await loadOcrManifest(options.href, options.fetchImpl);
    if (options.signal.aborted) return { ok: false, reason: "cancelled", message: "Reading cancelled. The photo is still attached." };

    worker = options.createWorkerImpl
      ? await options.createWorkerImpl(manifest)
      : await createBundledWorker(manifest, options.onProgress);
    if (options.signal.aborted) {
      await stop();
      return { ok: false, reason: "cancelled", message: "Reading cancelled. The photo is still attached." };
    }

    const result = await worker.recognize(blob);
    if (options.signal.aborted) {
      await stop();
      return { ok: false, reason: "cancelled", message: "Reading cancelled. The photo is still attached." };
    }
    const text = (result.data.text ?? "").trim();
    const parsed = parseReceipt(text, options.context);
    await stop();
    return { ok: true, text, parsed, useful: text.length > 0 && receiptHasSuggestion(parsed) };
  } catch (error) {
    await stop();
    if (options.signal.aborted) {
      return { ok: false, reason: "cancelled", message: "Reading cancelled. The photo is still attached." };
    }
    const detail = error instanceof Error ? error.message : "The receipt could not be read.";
    return {
      ok: false,
      reason: "failed",
      message: `${detail} You can enter the service by hand. The photo is still attached.`,
    };
  } finally {
    options.signal.removeEventListener("abort", onAbort);
  }
}

async function createBundledWorker(
  manifest: OcrAssetManifest,
  onProgress?: (progress: number, status: string) => void,
): Promise<RecognizeWorker> {
  const imported = (await import("tesseract.js")) as {
    createWorker: (
      lang: string,
      oem: number,
      options: Record<string, unknown>,
    ) => Promise<RecognizeWorker>;
  };
  return imported.createWorker(manifest.lang, manifest.oem, {
    workerPath: manifest.workerPath,
    corePath: manifest.corePath,
    langPath: manifest.langPath,
    workerBlobURL: false,
    gzip: true,
    cacheMethod: "none",
    logger: (message: { progress?: number; status?: string }) => {
      onProgress?.(message.progress ?? 0, message.status ?? "Reading receipt");
    },
  });
}
