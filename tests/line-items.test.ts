import assert from "node:assert/strict";
import { test } from "node:test";
import { lineItemsToText, mergeLineText, parseLineItems } from "../lib/line-items";
import { parseReceipt } from "../lib/parser";
import type { ParseContext } from "../lib/types";

const us: ParseContext = { dateOrder: "mdy", decimalStyle: "dot", today: "2026-12-06" };
const de: ParseContext = { dateOrder: "dmy", decimalStyle: "comma", today: "2026-12-06" };

const AUTO_PARTS = `ROADRUNNER AUTO PARTS #482
1200 Main St  Tulsa OK
Date: 11/14/2026

QTY DESCRIPTION           AMT
1  Oil Filter PH3614      8.49
5  Mobil1 5W-30 Quart    34.95
1  Engine Air Filter     18.99
2  Wiper Blade 22in      27.98
1  Brake Pads Front      64.99

SUBTOTAL               155.40
TAX 8.5%                13.21
TOTAL                  168.61`;

const OIL_CHANGE = `QUICK LUBE EXPRESS
INVOICE 20931
11/20/2026
ODOMETER IN: 84,512

Oil Change Synthetic     79.95
Tire Rotation            24.00
Cabin Air Filter         29.50
Shop Supplies             4.25

Parts                    90.20
Labor                    47.50
Tax                       0.00
TOTAL DUE               137.70
NEXT SERVICE AT 89,512`;

test("auto parts receipt: quantity, description, amount; totals excluded", () => {
  const items = parseLineItems(AUTO_PARTS, us);
  assert.deepEqual(
    items.map((i) => [i.qty, i.description, i.amountCents]),
    [
      [1, "Oil Filter PH3614", 849],
      [5, "Mobil1 5W-30 Quart", 3495],
      [1, "Engine Air Filter", 1899],
      [2, "Wiper Blade 22in", 2798],
      [1, "Brake Pads Front", 6499],
    ],
  );
});

test("oil change invoice: services without quantity; parts/labor summaries and next-service excluded", () => {
  const items = parseLineItems(OIL_CHANGE, us);
  assert.deepEqual(
    items.map((i) => [i.qty, i.description, i.amountCents]),
    [
      [null, "Oil Change Synthetic", 7995],
      [null, "Tire Rotation", 2400],
      [null, "Cabin Air Filter", 2950],
      [null, "Shop Supplies", 425],
    ],
  );
});

test("unit price and extended price on one row, @ form, discounts", () => {
  const items = parseLineItems(
    "Wiper Blade 13.99 27.98\n2 @ 6.50 13.00 Spark Plug\n2 @ 6.50 Spark Plug 13.00\nCoupon -5.00\nBrake Cleaner -3.00\nAir Filter (4.00)",
    us,
  );
  assert.equal(items[0].description, "Wiper Blade");
  assert.equal(items[0].qty, 2);
  assert.equal(items[0].amountCents, 2798);
  // Both "2 @ 6.50 Spark Plug 13.00" and "2 @ 6.50 13.00 Spark Plug" keep the name; the discount and credit rows are dropped.
  assert.deepEqual(items.map((i) => [i.qty, i.description, i.amountCents]), [
    [2, "Wiper Blade", 2798],
    [2, "Spark Plug", 1300],
    [2, "Spark Plug", 1300],
  ]);
});

test("comma-decimal receipts and the text format round-trip", () => {
  const items = parseLineItems("2 Scheibenwischer   27,98\nÖlfilter 8,49\nGesamt 36,47", de);
  assert.equal(lineItemsToText(items, "comma"), "2 x Scheibenwischer - 27,98\nÖlfilter - 8,49");
});

test("noise, phone numbers, dates, odometer, and tiny fragments are not line items", () => {
  const items = parseLineItems("Tel 918-555-0142\n11/20/2026\nODOMETER 84,512\n# 1.00\nxx 3.00\nVISA ****1234 137.70", us);
  assert.deepEqual(items, []);
});

test("parseReceipt returns line items and counts them as a usable suggestion", () => {
  const parsed = parseReceipt(AUTO_PARTS, us);
  assert.equal(parsed.lineItems.length, 5);
  assert.equal(parsed.totalCents?.value, 16861);
});

test("mergeLineText appends only new lines", () => {
  assert.equal(mergeLineText("A - 1.00", "A - 1.00\nB - 2.00"), "A - 1.00\nB - 2.00");
  assert.equal(mergeLineText("", "B - 2.00"), "B - 2.00");
  assert.equal(mergeLineText("a  - 1.00", "A - 1.00"), "a  - 1.00");
});
