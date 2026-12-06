import type { ParseContext } from "./types";

const MAX_CENTS = 10_000_000_00;

export function centsFromNormalized(normalized: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  if (whole.length > 9) return null;
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_CENTS) return null;
  return cents;
}

export function parseMoneyToken(raw: string, style: ParseContext["decimalStyle"]): number | null {
  const trimmed = raw.trim().replace(/\s+/g, "").replace(/[$€£]/g, "").replace(/^(?:usd|eur|gbp)/i, "");
  if (!/^\d[\d.,]*$/.test(trimmed)) return null;

  const hasDot = trimmed.includes(".");
  const hasComma = trimmed.includes(",");
  let normalized: string | null = null;

  if (hasDot && hasComma) {
    const lastDot = trimmed.lastIndexOf(".");
    const lastComma = trimmed.lastIndexOf(",");
    const decimalSep = lastDot > lastComma ? "." : ",";
    const thousandsSep = decimalSep === "." ? "," : ".";
    const [whole, fraction, extra] = trimmed.split(decimalSep);
    if (extra !== undefined || !fraction || fraction.length > 2) return null;
    const intPart = whole.split(thousandsSep).join("");
    if (!/^\d+$/.test(intPart) || !/^\d{1,2}$/.test(fraction)) return null;
    normalized = `${intPart}.${fraction}`;
  } else if (hasDot || hasComma) {
    const sep = hasDot ? "." : ",";
    const pieces = trimmed.split(sep);
    if (pieces.some((piece) => !/^\d+$/.test(piece))) return null;
    if (pieces.length === 2 && pieces[1].length > 0 && pieces[1].length <= 2) {
      normalized = `${pieces[0]}.${pieces[1]}`;
    } else if (pieces.length === 2 && pieces[1].length === 3) {
      const thousandsSep = style === "dot" ? "," : ".";
      if (sep !== thousandsSep) return null;
      normalized = `${pieces[0]}${pieces[1]}`;
    } else if (
      pieces.length > 2 &&
      pieces.every((piece, index) => (index === 0 ? piece.length >= 1 && piece.length <= 3 : piece.length === 3))
    ) {
      normalized = pieces.join("");
    } else {
      return null;
    }
  } else {
    normalized = trimmed;
  }

  return normalized ? centsFromNormalized(normalized) : null;
}

export function moneyTokens(line: string): string[] {
  const matches = line.match(/[$€£]?\s*\d[\d.,]*/g) ?? [];
  return matches.map((match) => match.trim()).filter(Boolean);
}

export function parseMileageToken(raw: string): number | null {
  let token = raw.trim().replace(/\s+/g, "");
  if (!/^[\d.,]+$/.test(token)) return null;
  token = token.replace(/[.,]0{1,2}$/, "");
  if (/[.,]\d/.test(token) && !/^[\d]{1,3}(?:[.,]\d{3})+$/.test(token)) return null;
  if (/[.,]/.test(token) && !/^\d{1,3}(?:[.,]\d{3})+$/.test(token)) return null;
  const digits = token.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_999_999) return null;
  return value;
}
