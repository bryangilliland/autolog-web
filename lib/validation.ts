import { parseMileageToken, parseMoneyToken } from "./money";
import { calendarISO } from "./parser";
import type { DistanceUnit, FieldErrors, ParseContext, RecordDraft, Vehicle, VehicleDraft } from "./types";

const NICKNAME_MAX = 80;
const TEXT_MAX = 40;
const SHOP_MAX = 80;
const NOTES_MAX = 2000;
const LINE_ITEMS_MAX = 4000;
const SERVICE_MAX = 60;
const SERVICE_COUNT = 12;

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function validateVehicle(
  draft: VehicleDraft,
): { ok: true; value: Omit<Vehicle, "id" | "createdAt" | "updatedAt"> } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const nickname = clean(draft.nickname);
  if (!nickname) errors.nickname = "Enter a nickname.";
  else if (nickname.length > NICKNAME_MAX) errors.nickname = `Use ${NICKNAME_MAX} characters or fewer.`;

  const make = clean(draft.make);
  const model = clean(draft.model);
  if (make.length > TEXT_MAX) errors.make = `Use ${TEXT_MAX} characters or fewer.`;
  if (model.length > TEXT_MAX) errors.model = `Use ${TEXT_MAX} characters or fewer.`;

  let year: number | null = null;
  const yearText = draft.year.trim();
  if (yearText) {
    if (!/^\d{4}$/.test(yearText)) errors.year = "Enter a four-digit year, or leave it blank.";
    else {
      year = Number(yearText);
      if (year < 1886 || year > 2100) errors.year = "Enter a year from 1886 through 2100.";
    }
  }

  let odometer: number | null = null;
  const odometerText = draft.odometer.trim();
  if (odometerText) {
    odometer = parseMileageToken(odometerText);
    if (odometer === null) errors.odometer = "Enter a whole number from 0 to 1,999,999, or leave it blank.";
  }

  if (draft.unit !== "mi" && draft.unit !== "km") errors.unit = "Choose miles or kilometers.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      nickname,
      year,
      make,
      model,
      odometer,
      unit: draft.unit as DistanceUnit,
    },
  };
}

export function validateServiceName(raw: string): string | null {
  const name = clean(raw);
  if (!name || name.length > SERVICE_MAX) return null;
  return name;
}

export function validateRecord(
  draft: RecordDraft,
  style: ParseContext["decimalStyle"],
):
  | {
      ok: true;
      value: {
        date: string;
        services: string[];
        mileage: number | null;
        costCents: number | null;
        shop: string;
        notes: string;
        lineItems: string;
      };
    }
  | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const dateText = draft.date.trim();
  let date = "";
  if (!dateText) errors.date = "Enter a service date.";
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) errors.date = "Enter a valid date.";
  else {
    const [year, month, day] = dateText.split("-").map(Number);
    const iso = calendarISO(year, month, day);
    if (!iso || iso !== dateText) errors.date = "That date is not a real calendar day.";
    else date = iso;
  }

  const services: string[] = [];
  const seen = new Set<string>();
  for (const service of draft.services) {
    const name = validateServiceName(service);
    if (!name) {
      errors.services = `Each service needs 1 to ${SERVICE_MAX} characters.`;
      break;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    services.push(name);
  }
  if (!errors.services && services.length === 0) errors.services = "Add at least one service.";
  if (services.length > SERVICE_COUNT) errors.services = `Keep the list to ${SERVICE_COUNT} services.`;

  let mileage: number | null = null;
  const mileageText = draft.mileage.trim();
  if (mileageText) {
    mileage = parseMileageToken(mileageText);
    if (mileage === null) errors.mileage = "Enter a whole number from 0 to 1,999,999, or leave it blank.";
  }

  let costCents: number | null = null;
  const costText = draft.cost.trim();
  if (costText) {
    if (/^-/.test(costText)) errors.cost = "Cost cannot be negative.";
    else {
      costCents = parseMoneyToken(costText, style);
      if (costCents === null) {
        errors.cost = "Enter a cost with up to two decimal places, or leave it blank.";
      }
    }
  }

  const shop = clean(draft.shop);
  const notes = draft.notes.trim();
  if (shop.length > SHOP_MAX) errors.shop = `Use ${SHOP_MAX} characters or fewer.`;
  const lineItems = (draft.lineItems ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
  if (lineItems.length > LINE_ITEMS_MAX) errors.lineItems = `Use ${LINE_ITEMS_MAX} characters or fewer.`;
  if (notes.length > NOTES_MAX) errors.notes = `Use ${NOTES_MAX} characters or fewer.`;

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { date, services, mileage, costCents, shop, notes, lineItems } };
}
