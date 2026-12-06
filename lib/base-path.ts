/**
 * The GitHub Pages site lives under /autolog-web. Local `npm run dev`
 * and a plain `next start` use no prefix. Set NEXT_PUBLIC_BASE_PATH at
 * build time to change this (the Pages workflow does that automatically).
 */
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");

/** Prefix a site-rooted path such as /ocr/manifest.json. */
export function withBasePath(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${BASE_PATH}${normalized}`;
}
