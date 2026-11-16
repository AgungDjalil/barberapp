/**
 * Shop-time helpers. The shop is in Asia/Jakarta, which is UTC+7 all year
 * (no daylight saving), so a fixed offset is exact and keeps these pure.
 * Instants are ISO strings in UTC; shop dates are "YYYY-MM-DD"; shop times "HH:mm".
 *
 * Lives in `@barberbot/shared` so both the web app and the API can use the
 * same timezone logic without duplicating it.
 */
import {
  SHOP_UTC_OFFSET_MINUTES,
  type HHmm,
  type ISODate,
  type ISODateTime,
  type Weekday,
} from "./domain.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const OFFSET_MS = SHOP_UTC_OFFSET_MINUTES * MINUTE_MS;

const pad = (n: number): string => String(n).padStart(2, "0");

export interface ShopParts {
  date: ISODate;
  weekday: Weekday;
  /** Minutes since shop-local midnight. */
  minutes: number;
}

/** Breaks an instant into its shop-local date, weekday and minute of day. */
export function toShopParts(iso: ISODateTime | Date): ShopParts {
  const shifted = new Date(new Date(iso).getTime() + OFFSET_MS);
  const date = `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
  // getUTCDay: 0 = Sunday. Shift so 0 = Monday.
  const weekday = ((shifted.getUTCDay() + 6) % 7) as Weekday;
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return { date, weekday, minutes };
}

export function hhmmToMinutes(hhmm: HHmm): number {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
}

export function minutesToHHmm(minutes: number): HHmm {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Shop-local date + time to a UTC ISO instant. */
export function shopDateTimeToIso(date: ISODate, time: HHmm | number): ISODateTime {
  const minutes = typeof time === "number" ? time : hhmmToMinutes(time);
  const [y = 0, mo = 1, d = 1] = date.split("-").map(Number);
  const utc = Date.UTC(y, mo - 1, d) + minutes * MINUTE_MS - OFFSET_MS;
  return new Date(utc).toISOString();
}

export function shopToday(now: Date = new Date()): ISODate {
  return toShopParts(now).date;
}

export function addDays(date: ISODate, days: number): ISODate {
  const [y = 0, mo = 1, d = 1] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, mo - 1, d) + days * DAY_MS);
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function weekdayOf(date: ISODate): Weekday {
  return toShopParts(shopDateTimeToIso(date, 12 * 60)).weekday;
}

/** Monday of the shop week that contains `date`. */
export function startOfShopWeek(date: ISODate): ISODate {
  return addDays(date, -weekdayOf(date));
}

/** First day of the calendar month containing `date` (shop time). */
export function startOfShopMonth(date: ISODate): ISODate {
  const [y = "1970", m = "01"] = date.split("-");
  return `${y}-${m}-01`;
}

/** Last day of the calendar month containing `date` (shop time). */
export function endOfShopMonth(date: ISODate): ISODate {
  const [y = "1970", m = "01"] = date.split("-");
  const last = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
  return `${y}-${m}-${pad(last)}`;
}

export function addMinutes(iso: ISODateTime, minutes: number): ISODateTime {
  return new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();
}

/** True when [aStart, aEnd) and [bStart, bEnd) overlap. */
export function overlaps(
  aStart: ISODateTime,
  aEnd: ISODateTime,
  bStart: ISODateTime,
  bEnd: ISODateTime,
): boolean {
  return Date.parse(aStart) < Date.parse(bEnd) && Date.parse(bStart) < Date.parse(aEnd);
}
