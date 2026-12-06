# AutoLog

AutoLog is a car maintenance log that runs entirely in your browser. Vehicles, service records, and receipt photos stay on this device. There is no account and no sync.

The live site is at [https://bryangilliland.github.io/autolog-web/](https://bryangilliland.github.io/autolog-web/).

This is the web companion to the AutoLog iPhone app. A receipt photo can be read in the browser, and the parsed line items fill an editable box for you to review before you save.

## Privacy

- Records and receipt images are stored in IndexedDB in this browser only.
- Receipt reading uses [Tesseract.js](https://github.com/naptha/tesseract.js) in the browser. The photo and the recognized text are not uploaded.
- Clearing site data, or using another browser, removes the log.
- There is no login and no server-side database.

## Receipt reading

Recognition uses Tesseract.js with `tesseract.js-core` and `@tesseract.js-data/eng` (`4.0.0_best_int`). `scripts/copy-ocr.mjs` copies the worker, WebAssembly engine, and English model into `public/ocr/` and writes a `manifest.json`. The app loads those files from this site and will not fall back to a CDN.

After a scan, AutoLog suggests a date, total, mileage, and known services, and it fills the **Line items** box with quantity, description, and amount when it can parse them. The lines stay editable. Nothing is saved until you save the record. The text pass can miss handwritten or unusual receipts; you can always type the record.

## Run it locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:43123. `npm run dev` copies the OCR files before the server starts.

```bash
npm test
npm run build
```

`npm run build` writes a static site to `out/`. For a production preview of that folder:

```bash
npx serve out
```

To build the same way GitHub Pages does, with the `/autolog-web` prefix:

```bash
NEXT_PUBLIC_BASE_PATH=/autolog-web npm run build
```

## What you can do

- Add vehicles with a nickname. Year, make, model, odometer, and miles or kilometers are optional.
- Keep a per-vehicle timeline, newest first, and search service, shop, notes, or line items.
- Add, edit, and delete service records. Date and at least one service are required. Mileage, cost, shop, notes, and line items are optional.
- Attach receipt photos from the camera or the photo library. Reading happens in this browser.
- Export a JSON backup that includes receipt images, import that backup, or export a vehicle’s rows as CSV. CSV does not include photos.

The log starts empty.

## License

MIT. See [LICENSE](LICENSE).
