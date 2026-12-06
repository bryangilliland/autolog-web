import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const outDir = path.join(root, "public", "ocr");
const coreDir = path.join(outDir, "core");
const langDir = path.join(outDir, "lang");

const tesseractPkg = require("tesseract.js/package.json");
const corePkg = require("tesseract.js-core/package.json");
const langPkg = require("@tesseract.js-data/eng/package.json");

const coreFiles = [
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js",
];

const workerSource = path.join(
  path.dirname(require.resolve("tesseract.js/package.json")),
  "dist",
  "worker.min.js",
);
const coreRoot = path.dirname(require.resolve("tesseract.js-core/package.json"));
const langSource = path.join(
  path.dirname(require.resolve("@tesseract.js-data/eng/package.json")),
  "4.0.0_best_int",
  "eng.traineddata.gz",
);

async function sha256(file) {
  const data = await readFile(file);
  return createHash("sha256").update(data).digest("hex");
}

await mkdir(coreDir, { recursive: true });
await mkdir(langDir, { recursive: true });

const workerDest = path.join(outDir, "worker.min.js");
await copyFile(workerSource, workerDest);

const copiedCore = [];
for (const name of coreFiles) {
  const source = path.join(coreRoot, name);
  const dest = path.join(coreDir, name);
  await copyFile(source, dest);
  const info = await stat(dest);
  if (info.size < 1_000_000) {
    throw new Error(`OCR core file looks too small: ${name}`);
  }
  copiedCore.push({ file: name, bytes: info.size, sha256: await sha256(dest) });
}

const langDest = path.join(langDir, "eng.traineddata.gz");
await copyFile(langSource, langDest);
const langInfo = await stat(langDest);
if (langInfo.size < 500_000) {
  throw new Error("English traineddata looks too small");
}

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
const ocrRoot = `${basePath}/ocr`;

const manifest = {
  generator: "scripts/copy-ocr.mjs",
  tesseractVersion: tesseractPkg.version,
  coreVersion: corePkg.version,
  langPackageVersion: langPkg.version,
  lang: "eng",
  langModel: "4.0.0_best_int",
  gzip: true,
  oem: 1,
  cacheMethod: "none",
  workerBlobURL: false,
  workerPath: `${ocrRoot}/worker.min.js`,
  corePath: `${ocrRoot}/core`,
  langPath: `${ocrRoot}/lang`,
  files: {
    worker: { file: "worker.min.js", bytes: (await stat(workerDest)).size, sha256: await sha256(workerDest) },
    core: copiedCore,
    lang: { file: "eng.traineddata.gz", bytes: langInfo.size, sha256: await sha256(langDest) },
  },
  runtime: "The app must pass workerPath, corePath, and langPath to tesseract.js. Those paths are on this origin. There is no CDN fallback.",
};

await writeFile(path.join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `OCR assets copied from tesseract.js@${tesseractPkg.version}, tesseract.js-core@${corePkg.version}, @tesseract.js-data/eng@${langPkg.version}`,
);
