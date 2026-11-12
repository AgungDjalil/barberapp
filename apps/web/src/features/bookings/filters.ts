import { BOOKING_STATUSES, type BookingQuery, type BookingStatus, type ISODate } from "@barberbot/shared";
import { addDays, shopToday, startOfShopWeek } from "@/lib/time";

export const RANGES = ["today", "tomorrow", "this-week", "next-week", "day", "all"] as const;
export type Range = (typeof RANGES)[number];

export const RANGE_LABELS: Record<Range, string> = {
  today: "Today",
  tomorrow: "Tomorrow",
  "this-week": "This week",
  "next-week": "Next week",
  day: "Pick a day",
  all: "All dates",
};

export interface BookingFilters {
  range: Range;
  /** Only used when range is "day". */
  date: ISODate;
  barberId: string;
  status: BookingStatus | "";
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilters(params: URLSearchParams, now: Date = new Date()): BookingFilters {
  const range = params.get("range");
  const date = params.get("date");
  const status = params.get("status");
  return {
    range: RANGES.includes(range as Range) ? (range as Range) : "this-week",
    date: date && DATE.test(date) ? date : shopToday(now),
    barberId: params.get("barber") ?? "",
    status: (BOOKING_STATUSES as readonly string[]).includes(status ?? "") ? (status as BookingStatus) : "",
  };
}

export function filtersToParams(filters: BookingFilters): Record<string, string> {
  const out: Record<string, string> = { range: filters.range };
  if (filters.range === "day") out.date = filters.date;
  if (filters.barberId) out.barber = filters.barberId;
  if (filters.status) out.status = filters.status;
  return out;
}

export function filtersToQuery(filters: BookingFilters, now: Date = new Date()): BookingQuery {
  const today = shopToday(now);
  const monday = startOfShopWeek(today);
  const base: BookingQuery = {};
  if (filters.barberId) base.barberId = filters.barberId;
  if (filters.status) base.status = filters.status;
  switch (filters.range) {
    case "today":
      return { ...base, from: today, to: today };
    case "tomorrow":
      return { ...base, from: addDays(today, 1), to: addDays(today, 1) };
    case "this-week":
      return { ...base, from: monday, to: addDays(monday, 6) };
    case "next-week":
      return { ...base, from: addDays(monday, 7), to: addDays(monday, 13) };
    case "day":
      return { ...base, from: filters.date, to: filters.date };
    case "all":
      return base;
  }
}
