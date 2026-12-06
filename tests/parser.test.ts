import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReceipt } from "../lib/parser";
import type { ParseContext } from "../lib/types";

const us: ParseContext = { dateOrder: "mdy", decimalStyle: "dot", today: "2026-11-07" };
const uk: ParseContext = { dateOrder: "dmy", decimalStyle: "dot", today: "2026-11-07" };
const de: ParseContext = { dateOrder: "dmy", decimalStyle: "comma", today: "2026-11-07" };

test("reads a US date, total, mileage, and oil change", () => {
  const parsed = parseReceipt("Quick Lube\n03/15/2024\nOil change\nOdometer: 45,210\nTotal\n$86.40\n", us);
  assert.equal(parsed.date?.value, "2024-03-15");
  assert.equal(parsed.totalCents?.value, 8640);
  assert.equal(parsed.mileage?.value, 45210);
  assert.deepEqual(parsed.services.map((service) => service.value), ["Oil change"]);
  assert.match(parsed.date?.line ?? "", /03\/15\/2024/);
});

test("uses day-first order only when both numbers are 12 or less", () => {
  assert.equal(parseReceipt("04/05/2024", us).date?.value, "2024-04-05");
  assert.equal(parseReceipt("04/05/2024", uk).date?.value, "2024-05-04");
  assert.equal(parseReceipt("15/03/2024", us).date?.value, "2024-03-15");
  assert.equal(parseReceipt("15.03.2024", de).date?.value, "2024-03-15");
});

test("reads month names and ISO dates", () => {
  assert.equal(parseReceipt("January 5, 2024", us).date?.value, "2024-01-05");
  assert.equal(parseReceipt("5 March 2024", uk).date?.value, "2024-03-05");
  assert.equal(parseReceipt("2024-03-15", us).date?.value, "2024-03-15");
});

test("skips future dates and next-service lines", () => {
  const context: ParseContext = { ...us, today: "2024-06-01" };
  const parsed = parseReceipt("03/15/2024\nNext service due 06/15/2025\n12/01/2026", context);
  assert.equal(parsed.date?.value, "2024-03-15");
});

test("rejects impossible dates and empty text", () => {
  assert.equal(parseReceipt("02/31/2024", us).date, null);
  const empty = parseReceipt("", us);
  assert.equal(empty.date, null);
  assert.equal(empty.totalCents, null);
  assert.equal(empty.mileage, null);
  assert.deepEqual(empty.services, []);
  assert.equal(parseReceipt("Thank you for your business", us).date, null);
});

test("ignores subtotal, tax, parts, and labor, including a split total", () => {
  const parsed = parseReceipt("Subtotal 40.00\nTax 3.20\nLabor 20.00\nParts 17.50\nTotal\n$86.40\n", us);
  assert.equal(parsed.totalCents?.value, 8640);
});

test("prefers amount due and the last equal-rank total", () => {
  assert.equal(parseReceipt("Total 10.00\nAmount due 12.50", us).totalCents?.value, 1250);
  assert.equal(parseReceipt("Total 10.00\nTotal 12.00", us).totalCents?.value, 1200);
});

test("reads German grouped totals", () => {
  assert.equal(parseReceipt("Gesamt 1.234,56", de).totalCents?.value, 123456);
  assert.equal(parseReceipt("Total $1,234.56", us).totalCents?.value, 123456);
});

test("skips next-due mileage", () => {
  const parsed = parseReceipt("Odometer: 45,210\nNext service due at 50,000 miles", us);
  assert.equal(parsed.mileage?.value, 45210);
});

test("does not treat multi-point inspection as a service", () => {
  const parsed = parseReceipt("Multi-point inspection\nOil change", us);
  assert.deepEqual(parsed.services.map((service) => service.value), ["Oil change"]);
});

test("keeps confusable services apart", () => {
  assert.deepEqual(parseReceipt("Replaced oil filter", us).services.map((service) => service.value), ["Oil filter"]);
  assert.deepEqual(parseReceipt("Oil & filter", us).services.map((service) => service.value), ["Oil change"]);
  assert.deepEqual(parseReceipt("Front brake pads", us).services.map((service) => service.value), ["Brake pads"]);
  assert.deepEqual(parseReceipt("Brake fluid flush", us).services.map((service) => service.value), ["Brake fluid"]);
  assert.deepEqual(parseReceipt("Cabin air filter", us).services.map((service) => service.value), ["Cabin air filter"]);
  assert.deepEqual(parseReceipt("Engine air filter", us).services.map((service) => service.value), ["Engine air filter"]);
  assert.deepEqual(parseReceipt("Tire rotation", us).services.map((service) => service.value), ["Tire rotation"]);
  assert.deepEqual(parseReceipt("4 new tires", us).services.map((service) => service.value), ["Tire replacement"]);
});
