# Local OCR files

`npm run dev` and `npm run build` copy these files from the installed packages before the app starts:

- `tesseract.js` worker
- `tesseract.js-core` LSTM builds (plain, SIMD, and relaxed SIMD)
- `@tesseract.js-data/eng` English model `4.0.0_best_int/eng.traineddata.gz`

AutoLog only recognizes a receipt when `manifest.json` points at an `/ocr/...` path on the same site (under `/autolog-web/ocr/...` when the app is served from GitHub Pages). It does not download a worker or model from a CDN.
