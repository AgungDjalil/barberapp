/**
 * Display formatting. Prices in IDR, every date and time in Asia/Jakarta,
 * whatever the viewer's own timezone is.
 */
import { SHOP_CURRENCY, SHOP_TIMEZONE, type ISODateTime } from "@barberbot/shared";

const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: SHOP_CURRENCY,
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/** 150000 -> "Rp 150.000" (with a non-breaking space). */
export function formatIdr(amount: number): string {
  return idr.format(amount);
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: SHOP_TIMEZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: SHOP_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "Thu, 12 Nov 2026" in shop time. */
export function formatDate(iso: ISODateTime | Date): string {
  return dateFmt.format(new Date(iso));
}

/** "14:30" in shop time. */
export function formatTime(iso: ISODateTime | Date): string {
  return timeFmt.format(new Date(iso));
}

/** "Thu, 12 Nov 2026, 14:30" in shop time. */
export function formatDateTime(iso: ISODateTime | Date): string {
  return `${formatDate(iso)}, ${formatTime(iso)}`;
}

/** "14:30-15:15". */
export function formatTimeRange(start: ISODateTime, end: ISODateTime): string {
  return `${formatTime(start)}–${formatTime(end)}`;
}

/** "45 min", "1 h", "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
