import type { DistanceUnit, ParseContext } from "./types";

const MILE_REGIONS = new Set(["US", "GB", "LR", "MM"]);

export function regionOf(locale: string): string | null {
  const part = locale.split("-")[1];
  return part ? part.toUpperCase() : null;
}

export function unitForLocale(locale: string): DistanceUnit {
  const region = regionOf(locale);
  if (region) return MILE_REGIONS.has(region) ? "mi" : "km";
  return locale.toLowerCase().startsWith("en") ? "mi" : "km";
}

export function dateOrderForLocale(locale: string): "mdy" | "dmy" {
  const parts = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date(Date.UTC(2024, 0, 15)));
  const day = parts.findIndex((part) => part.type === "day");
  const month = parts.findIndex((part) => part.type === "month");
  return day !== -1 && month !== -1 && day < month ? "dmy" : "mdy";
}

export function decimalStyleForLocale(locale: string): "dot" | "comma" {
  const decimal = new Intl.NumberFormat(locale)
    .formatToParts(1234.5)
    .find((part) => part.type === "decimal")?.value;
  return decimal === "," ? "comma" : "dot";
}

export function localISODate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function browserParseContext(today = localISODate()): ParseContext {
  const locale = typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";
  return {
    dateOrder: dateOrderForLocale(locale),
    decimalStyle: decimalStyleForLocale(locale),
    today,
  };
}

export function browserLocale(): string {
  return typeof navigator === "undefined" ? "en-US" : navigator.language || "en-US";
}
