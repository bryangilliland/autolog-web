import { copyFile, access } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const candidates = [
  path.join(root, "out", "404", "index.html"),
  path.join(root, "out", "404.html"),
];
const dest = path.join(root, "out", "404.html");

let source = null;
for (const file of candidates) {
  try {
    await access(file);
    source = file;
    break;
  } catch {
    /* try the next candidate */
  }
}
if (!source) {
  throw new Error("No Next.js 404 page was exported. Deep links on GitHub Pages would not work.");
}
if (path.resolve(source) !== path.resolve(dest)) {
  await copyFile(source, dest);
}
console.log(`Wrote out/404.html from ${path.relative(root, source)} so GitHub Pages can serve client-side routes.`);
