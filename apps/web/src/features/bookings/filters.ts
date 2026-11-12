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

export type BookingsView = "calendar" | "list";
export type CalendarMode = "day" | "week";

export interface BookingFilters {
  view: BookingsView;
  /** Calendar granularity. */
  cal: CalendarMode;
  /** List date range. */
  range: Range;
  /** The calendar's day (or a day in its week), and the list's day when range is "day". */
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
    view: params.get("view") === "list" ? "list" : "calendar",
    cal: params.get("cal") === "day" ? "day" : "week",
    range: RANGES.includes(range as Range) ? (range as Range) : "this-week",
    date: date && DATE.test(date) ? date : shopToday(now),
    barberId: params.get("barber") ?? "",
    status: (BOOKING_STATUSES as readonly string[]).includes(status ?? "") ? (status as BookingStatus) : "",
  };
}

export function filtersToParams(filters: BookingFilters, now: Date = new Date()): Record<string, string> {
  const out: Record<string, string> = { view: filters.view };
  if (filters.view === "calendar") out.cal = filters.cal;
  else out.range = filters.range;
  const needsDate = filters.view === "calendar" || filters.range === "day";
  if (needsDate && filters.date !== shopToday(now)) out.date = filters.date;
  if (filters.barberId) out.barber = filters.barberId;
  if (filters.status) out.status = filters.status;
  return out;
}

/** The date span the current view shows, in shop dates. */
export function visibleSpan(filters: BookingFilters, now: Date = new Date()): { from?: ISODate; to?: ISODate } {
  if (filters.view === "calendar") {
    if (filters.cal === "day") return { from: filters.date, to: filters.date };
    const monday = startOfShopWeek(filters.date);
    return { from: monday, to: addDays(monday, 6) };
  }
  const today = shopToday(now);
  const monday = startOfShopWeek(today);
  switch (filters.range) {
    case "today":
      return { from: today, to: today };
    case "tomorrow":
      return { from: addDays(today, 1), to: addDays(today, 1) };
    case "this-week":
      return { from: monday, to: addDays(monday, 6) };
    case "next-week":
      return { from: addDays(monday, 7), to: addDays(monday, 13) };
    case "day":
      return { from: filters.date, to: filters.date };
    case "all":
      return {};
  }
}

export function filtersToQuery(filters: BookingFilters, now: Date = new Date()): BookingQuery {
  const query: BookingQuery = { ...visibleSpan(filters, now) };
  if (filters.barberId) query.barberId = filters.barberId;
  if (filters.status) query.status = filters.status;
  return query;
}
