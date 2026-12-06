import { moneyTokens, parseMileageToken, parseMoneyToken } from "./money";
import { parseLineItems } from "./line-items";
import { SERVICE_RULES, stripIgnoredServicePhrases } from "./services";
import type { ParseContext, ParsedReceipt, Suggestion } from "./types";

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const DATE_SKIP =
  /\b(next\s+(service|oil|due)|due\s+(date|by)|warranty|expires?|expiration|valid\s+(thru|through|until)|good\s+until|return\s+by)\b/i;

const MILEAGE_SKIP = /\b(next|due|every|interval|recommend(?:ed)?)\b/i;

const AMOUNT_SKIP =
  /\b(sub[\s-]*total|sales\s+tax|\btax\b|\bvat\b|\bgst\b|\bhst\b|\bpst\b|labor|labour|\bparts\b|shop\s+supply|supplies|environmental|disposal|discount|coupon|deposit|\btip\b|gratuity)\b/i;

interface DateHit {
  iso: string;
  line: string;
  lineNumber: number;
}

interface AmountHit {
  cents: number;
  rank: number;
  line: string;
  lineNumber: number;
}

function linesOf(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function calendarISO(year: number, month: number, day: number): string | null {
  let fullYear = year;
  if (fullYear < 100) fullYear += fullYear >= 70 ? 1900 : 2000;
  if (fullYear < 1950 || fullYear > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (date.getUTCFullYear() !== fullYear || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${fullYear}-${pad(month)}-${pad(day)}`;
}

function numericDate(left: number, right: number, year: number, order: ParseContext["dateOrder"]): string | null {
  let month = left;
  let day = right;
  if (left > 12 && right <= 12) {
    day = left;
    month = right;
  } else if (right > 12 && left <= 12) {
    month = left;
    day = right;
  } else if (left <= 12 && right <= 12) {
    if (order === "dmy") {
      day = left;
      month = right;
    } else {
      month = left;
      day = right;
    }
  } else {
    return null;
  }
  return calendarISO(year, month, day);
}

function datesOnLine(line: string, context: ParseContext, lineNumber: number): DateHit[] {
  if (DATE_SKIP.test(line)) return [];
  const found: DateHit[] = [];
  const push = (iso: string | null) => {
    if (!iso || iso > context.today) return;
    found.push({ iso, line: line.trim(), lineNumber });
  };

  const iso = /\b(19|20)\d{2}[-/.](\d{1,2})[-/.](\d{1,2})\b/g;
  for (const match of line.matchAll(iso)) {
    push(calendarISO(Number(match[0].slice(0, 4)), Number(match[2]), Number(match[3])));
  }

  const monthFirst =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+((?:19|20)?\d{2})\b/gi;
  for (const match of line.matchAll(monthFirst)) {
    const month = MONTHS[match[1].toLowerCase().replace(".", "")];
    push(calendarISO(Number(match[3]), month, Number(match[2])));
  }

  const dayFirst =
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+((?:19|20)?\d{2})\b/gi;
  for (const match of line.matchAll(dayFirst)) {
    const month = MONTHS[match[2].toLowerCase().replace(".", "")];
    push(calendarISO(Number(match[3]), month, Number(match[1])));
  }

  const numeric = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})\b/g;
  for (const match of line.matchAll(numeric)) {
    push(numericDate(Number(match[1]), Number(match[2]), Number(match[3]), context.dateOrder));
  }

  return found;
}

function totalRank(line: string): number {
  if (AMOUNT_SKIP.test(line)) return 0;
  if (/\bgrand\s+total\b/i.test(line)) return 4;
  if (/\b(amount\s+due|balance\s+due|total\s+due|summe|gesamt(?:summe)?|rechnungssumme)\b/i.test(line)) return 3;
  if (/\btotal\b/i.test(line)) return 2;
  return 0;
}

function amountOnLine(line: string, style: ParseContext["decimalStyle"]): number | null {
  const tokens = moneyTokens(line);
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const cents = parseMoneyToken(tokens[index], style);
    if (cents !== null) return cents;
  }
  return null;
}

function totalsFrom(lines: string[], style: ParseContext["decimalStyle"]): AmountHit | null {
  const hits: AmountHit[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const rank = totalRank(line);
    if (!rank) continue;
    let cents = amountOnLine(line, style);
    let source = line;
    let lineNumber = index + 1;
    if (cents === null) {
      for (let look = index + 1; look < Math.min(lines.length, index + 3); look += 1) {
        const next = lines[look].trim();
        if (!next) continue;
        if (totalRank(next) || AMOUNT_SKIP.test(next)) break;
        const nextCents = amountOnLine(next, style);
        if (nextCents !== null && moneyTokens(next).length === 1) {
          cents = nextCents;
          source = `${line.trim()} / ${next}`;
          lineNumber = look + 1;
        }
        break;
      }
    }
    if (cents !== null) {
      hits.push({ cents, rank, line: source.trim(), lineNumber });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.rank - b.rank || a.lineNumber - b.lineNumber);
  return hits[hits.length - 1];
}

function mileageFrom(lines: string[]): Suggestion<number> | null {
  const labeled = /(?:odometer|mileage|\bodo\b)\s*[:#-]?\s*(\d[\d.,\s]{0,14})/i;
  const withUnit = /(\d[\d.,\s]{0,14})\s*(?:miles|mi|km|kilometers|kilometres)\b/i;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (MILEAGE_SKIP.test(line)) continue;
    const labeledMatch = line.match(labeled);
    const unitMatch = line.match(withUnit);
    const raw = labeledMatch?.[1] ?? unitMatch?.[1];
    if (!raw) continue;
    const value = parseMileageToken(raw);
    if (value === null) continue;
    return { value, line: line.trim(), lineNumber: index + 1 };
  }
  return null;
}

interface ServiceHit {
  label: string;
  start: number;
  end: number;
  line: string;
  lineNumber: number;
}

function servicesFrom(lines: string[]): Suggestion<string>[] {
  const accepted: ServiceHit[] = [];
  lines.forEach((raw, index) => {
    const line = stripIgnoredServicePhrases(raw);
    const hits: ServiceHit[] = [];
    for (const rule of SERVICE_RULES) {
      const pattern = new RegExp(rule.pattern.source, rule.pattern.flags);
      for (const match of line.matchAll(pattern)) {
        const text = match[0];
        if (!text) continue;
        hits.push({
          label: rule.label,
          start: match.index ?? 0,
          end: (match.index ?? 0) + text.length,
          line: raw.trim(),
          lineNumber: index + 1,
        });
      }
    }
    hits.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
    const used: ServiceHit[] = [];
    for (const hit of hits) {
      const overlaps = used.some((other) => hit.start < other.end && other.start < hit.end);
      if (!overlaps) used.push(hit);
    }
    accepted.push(...used);
  });

  const seen = new Set<string>();
  const suggestions: Suggestion<string>[] = [];
  for (const hit of accepted) {
    const key = hit.label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({ value: hit.label, line: hit.line, lineNumber: hit.lineNumber });
  }
  return suggestions;
}

export function parseReceipt(text: string, context: ParseContext): ParsedReceipt {
  const lines = linesOf(text);
  const dates: DateHit[] = [];
  lines.forEach((line, index) => {
    dates.push(...datesOnLine(line, context, index + 1));
  });
  const date = dates[0]
    ? { value: dates[0].iso, line: dates[0].line, lineNumber: dates[0].lineNumber }
    : null;
  const total = totalsFrom(lines, context.decimalStyle);
  return {
    date,
    totalCents: total
      ? { value: total.cents, line: total.line, lineNumber: total.lineNumber }
      : null,
    mileage: mileageFrom(lines),
    services: servicesFrom(lines),
    lineItems: parseLineItems(text, context),
  };
}

export function receiptHasSuggestion(parsed: ParsedReceipt): boolean {
  return Boolean(parsed.date || parsed.totalCents || parsed.mileage || parsed.services.length || parsed.lineItems.length);
}
