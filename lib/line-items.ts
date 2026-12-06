import { parseMoneyToken } from "./money";
import type { ParseContext, ParsedLineItem } from "./types";

// Lines that carry an amount but are not a purchased item.
const NOT_AN_ITEM =
  /\b(sub[\s-]*total|grand\s+total|total|balance|amount\s+(?:due|paid|tendered)|change\s+due|cash\s+change|cash|tender(?:ed)?|visa|master\s*card|amex|american\s+express|discover|debit|credit|payment|paid|auth(?:orization)?|approval|ref(?:erence)?\s*#?|tips?|gratuity|you\s+saved|savings|discount|coupon|rewards?|points|sales\s+tax|tax|vat|gst|hst|pst|gesamt(?:summe)?|summe|mwst|ust|steuer)\b/i;

// Summary rows such as "Parts 90.20" or "Labor total 47.50" repeat the lines above them.
const SUMMARY_ONLY = /^(?:total\s+)?(?:parts?|labou?r|services?|materials?)(?:\s+total)?\s*[:.\-]*$/i;

const HEADER_ONLY = /^(?:qty|quantity|description|desc|item|amt|amount|price|ext|unit)(?:\s+(?:qty|description|desc|item|amt|amount|price|ext|unit))*$/i;

// A decimal amount: 8.49, $1,234.50, 12,50. Needs exactly two decimals and no digit after them.
const AMOUNT = /(?<![\d.,])[$€£]?\s?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}(?![\d])|(?<![\d.,])[$€£]?\s?\d+[.,]\d{2}(?![\d])/g;

export const MAX_LINE_ITEMS = 60;

function cleanDescription(raw: string): string {
  return raw
    .replace(/\b0(?=[a-z]{2})/g, "O") // OCR reads the O in "Oil" as a zero
    .replace(/[.\u2026_\-=*·|:]{2,}/g, " ")
    .replace(/\s[xX@]$/, "")
    .replace(/^[\s.:;,\-*#|_]+|[\s.:;,\-*#|_=~$@]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function toCents(raw: string, style: ParseContext["decimalStyle"]): number | null {
  return parseMoneyToken(raw.replace(/\s/g, ""), style);
}

export function parseLineItems(text: string, context: Pick<ParseContext, "decimalStyle">): ParsedLineItem[] {
  const items: ParsedLineItem[] = [];
  const rows = text.replace(/\r\n?/g, "\n").split("\n");
  for (let index = 0; index < rows.length && items.length < MAX_LINE_ITEMS; index += 1) {
    const row = rows[index].trim();
    if (!row || NOT_AN_ITEM.test(row) || HEADER_ONLY.test(row)) continue;

    const amounts = [...row.matchAll(AMOUNT)];
    if (!amounts.length) continue;
    const first = amounts[0];
    const last = amounts[amounts.length - 1];
    // "-5.00" or "(5.00)" is a credit or discount, not a purchased item.
    const before = row.slice(0, last.index);
    if (/(?:^|\s)-\s?$/.test(before) || /\(\s*$/.test(before)) continue;

    const amountCents = toCents(last[0], context.decimalStyle);
    if (amountCents === null || amountCents === 0) continue;

    let description = row.slice(0, first.index ?? 0);
    let qty: number | null = null;

    // "2 @ 13.99 27.98" or "2 x 13.99 27.98": the number sits right before the unit price.
    const atUnit = description.match(/(\d{1,3})\s*(?:[@xX×])\s*$/);
    if (atUnit) {
      qty = Number(atUnit[1]);
      description = description.slice(0, atUnit.index);
    }
    // "1  Oil Filter ..." or "2 x Wiper Blade ...": a leading count before a word.
    const lead = description.match(/^\s*(?:qty\.?\s*)?(\d{1,3})\s*(?:[xX×]\s*|\s+)(?=[A-Za-z(]|0[a-z])/i);
    if (lead) {
      qty = qty ?? Number(lead[1]);
      description = description.slice(lead[0].length);
    }
    // "Wiper Blade x2" at the end of the description.
    const trail = description.match(/\s[xX×]\s?(\d{1,3})\s*$/);
    if (trail) {
      qty = qty ?? Number(trail[1]);
      description = description.slice(0, trail.index);
    }
    // Two amounts on one row: unit price then extended price. Derive a whole-number quantity.
    if (qty === null && amounts.length >= 2) {
      const unit = toCents(first[0], context.decimalStyle);
      if (unit && amountCents % unit === 0 && amountCents / unit > 1 && amountCents / unit <= 99) {
        qty = amountCents / unit;
      }
    }

    description = cleanDescription(description);
    if ((description.match(/[A-Za-z]/g) ?? []).length < 3) {
      // "2 @ 6.50 Spark Plug 13.00" or "2 @ 6.50 13.00 Spark Plug": the name sits after the unit price.
      const lastStart = last.index ?? 0;
      const between = amounts.length >= 2 ? cleanDescription(row.slice((first.index ?? 0) + first[0].length, lastStart)) : "";
      const after = cleanDescription(row.slice(lastStart + last[0].length));
      description = (between.match(/[A-Za-z]/g) ?? []).length >= 3 ? between : after;
    }
    if ((description.match(/[A-Za-z]/g) ?? []).length < 3 || description.length > 90) continue;
    if (SUMMARY_ONLY.test(description)) continue;
    if (qty !== null && (qty < 1 || qty > 99)) qty = null;

    items.push({ description, qty, amountCents, line: row, lineNumber: index + 1 });
  }
  return items;
}

export function formatLineItem(
  item: Pick<ParsedLineItem, "description" | "qty" | "amountCents">,
  decimalStyle: ParseContext["decimalStyle"] = "dot",
): string {
  const amount = (item.amountCents / 100).toFixed(2);
  const shown = decimalStyle === "comma" ? amount.replace(".", ",") : amount;
  return `${item.qty ? `${item.qty} x ` : ""}${item.description} - ${shown}`;
}

export function lineItemsToText(items: ParsedLineItem[], decimalStyle: ParseContext["decimalStyle"] = "dot"): string {
  return items.map((item) => formatLineItem(item, decimalStyle)).join("\n");
}

/** Append lines that are not already in the box (case-insensitive, whitespace-insensitive). */
export function mergeLineText(current: string, incoming: string): string {
  const norm = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
  const have = new Set(current.split("\n").map(norm).filter(Boolean));
  const add = incoming.split("\n").filter((line) => line.trim() && !have.has(norm(line)));
  if (!add.length) return current;
  return [current.replace(/\s+$/, ""), ...add].filter((part) => part.length).join("\n");
}
