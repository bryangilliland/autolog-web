import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { test } from "node:test";
import { withBasePath } from "../lib/base-path";
import { assertLocalOcrPaths, loadOcrManifest, manifestFromUnknown, recognizeReceipt } from "../lib/ocr";
import type { ParseContext } from "../lib/types";

const context: ParseContext = { dateOrder: "mdy", decimalStyle: "dot", today: "2026-11-07" };
const href = "http://127.0.0.1:43123/";

test("bundled OCR manifest stays on this origin", async () => {
  const manifest = JSON.parse(await readFile("public/ocr/manifest.json", "utf8")) as {
    workerPath: string;
    corePath: string;
    langPath: string;
    gzip: boolean;
    cacheMethod: string;
    workerBlobURL: boolean;
    files: { worker: { bytes: number }; lang: { bytes: number }; core: { file: string; bytes: number }[] };
  };
  assert.equal(manifest.gzip, true);
  assert.equal(manifest.cacheMethod, "none");
  assert.equal(manifest.workerBlobURL, false);
  assertLocalOcrPaths(manifest, href);
  assert.ok((await stat(`public/ocr/${manifest.files.worker ? "worker.min.js" : ""}`)).size > 10_000);
  assert.ok((await stat("public/ocr/lang/eng.traineddata.gz")).size > 500_000);
  for (const core of manifest.files.core) {
    assert.ok((await stat(`public/ocr/core/${core.file}`)).size > 1_000_000);
  }
  assert.throws(() => assertLocalOcrPaths({ ...manifest, workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js/dist/worker.min.js" }, href));
});

test("recognition uses the local manifest and can be cancelled or fail closed", async () => {
  const manifest = manifestFromUnknown(JSON.parse(await readFile("public/ocr/manifest.json", "utf8")));
  const fetchImpl: typeof fetch = async () => Response.json(manifest);
  const success = await recognizeReceipt(new Blob(["x"], { type: "image/png" }), {
    signal: new AbortController().signal,
    context,
    href,
    fetchImpl,
    createWorkerImpl: async (loaded) => {
      assert.equal(loaded.workerPath, "/ocr/worker.min.js");
      assert.equal(loaded.corePath, "/ocr/core");
      assert.equal(loaded.langPath, "/ocr/lang");
      assert.equal(loaded.cacheMethod, "none");
      assert.equal(loaded.workerBlobURL, false);
      return {
        recognize: async () => ({ data: { text: "03/15/2024\nOil change\nOdometer: 45210\nTotal $86.40" } }),
        terminate: async () => undefined,
      };
    },
  });
  assert.equal(success.ok, true);
  if (success.ok) {
    assert.equal(success.parsed.date?.value, "2024-03-15");
    assert.equal(success.parsed.totalCents?.value, 8640);
    assert.equal(success.useful, true);
  }

  const aborted = new AbortController();
  aborted.abort();
  const cancelled = await recognizeReceipt(new Blob(["x"]), {
    signal: aborted.signal,
    context,
    href,
    fetchImpl: async () => {
      throw new Error("should not fetch");
    },
  });
  assert.equal(cancelled.ok, false);
  if (!cancelled.ok) assert.equal(cancelled.reason, "cancelled");

  const failed = await recognizeReceipt(new Blob(["x"]), {
    signal: new AbortController().signal,
    context,
    href,
    fetchImpl,
    createWorkerImpl: async () => {
      throw new Error("engine failed");
    },
  });
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.reason, "failed");
    assert.match(failed.message, /engine failed/);
    assert.match(failed.message, /by hand/);
  }

  const blocked = await recognizeReceipt(new Blob(["x"]), {
    signal: new AbortController().signal,
    context,
    href,
    fetchImpl: async () => Response.json({ ...manifest, workerPath: "https://cdn.jsdelivr.net/worker.min.js" }),
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.match(blocked.message, /this site|will not load|\/ocr\//);
});

test("a missing manifest does not pretend the receipt was read", async () => {
  await assert.rejects(() => loadOcrManifest(href, async () => new Response("missing", { status: 404 })));
});

test("OCR paths may live under the GitHub Pages base path", () => {
  const href = "https://bryangilliland.github.io/autolog-web/";
  const prefixed = {
    workerPath: "/autolog-web/ocr/worker.min.js",
    corePath: "/autolog-web/ocr/core",
    langPath: "/autolog-web/ocr/lang",
  };
  assertLocalOcrPaths(prefixed, href);
  // A path still under /ocr/ on this origin is accepted, even without the base prefix,
  // because resolution uses the page URL. A CDN URL is not.
  assertLocalOcrPaths({ ...prefixed, workerPath: "/ocr/worker.min.js" }, href);
  assert.throws(() =>
    assertLocalOcrPaths({ ...prefixed, workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js/dist/worker.min.js" }, href),
  );
  assert.equal(withBasePath("/ocr/manifest.json"), "/ocr/manifest.json");
});
