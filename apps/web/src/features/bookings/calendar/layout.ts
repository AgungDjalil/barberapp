/**
 * Calendar geometry. Pure functions: minutes are shop-local minutes since
 * midnight (Asia/Jakarta), pixels are relative to the top of the grid.
 */
import {
  SLOT_STEP_MINUTES,
  WEEKDAY_LABELS,
  type Barber,
  type Booking,
  type Closure,
  type DayHours,
  type ID,
  type ISODate,
  type WeeklyHours,
} from "@barberbot/shared";
import { addDays, hhmmToMinutes, shopDateTimeToIso, toShopParts, weekdayOf } from "@/lib/time";

/** 1 hour = 64px. */
export const PX_PER_MINUTE = 64 / 60;

export interface MinuteRange {
  start: number;
  end: number;
}

export interface CalendarColumn {
  key: string;
  label: string;
  sublabel: string;
  date: ISODate;
  /** Set in day view, where each column is a barber. */
  barberId?: ID;
  /** Bookable stretches. Everything else in the column is shaded. */
  work: MinuteRange[];
  isToday: boolean;
}

export interface PlacedBooking {
  booking: Booking;
  startMinutes: number;
  durationMinutes: number;
  top: number;
  height: number;
  /** Side-by-side position when bookings overlap in one column. */
  lane: number;
  lanes: number;
}

const toRange = (day: Pick<DayHours, "start" | "end">): MinuteRange => ({
  start: hhmmToMinutes(day.start),
  end: hhmmToMinutes(day.end),
});

function intersect(a: MinuteRange, b: MinuteRange): MinuteRange | null {
  const start = Math.max(a.start, b.start);
  const end = Math.min(a.end, b.end);
  return end > start ? { start, end } : null;
}

/** Whole hours covering every range, or null when there is nothing open. */
export function gridRange(ranges: (MinuteRange | null)[]): MinuteRange | null {
  const open = ranges.filter((r): r is MinuteRange => r !== null);
  if (open.length === 0) return null;
  const start = Math.min(...open.map((r) => r.start));
  const end = Math.max(...open.map((r) => r.end));
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

export function minuteToY(minute: number, range: MinuteRange): number {
  return (minute - range.start) * PX_PER_MINUTE;
}

/** Pixel offset to a start minute, snapped down to the slot step and kept inside the grid. */
export function yToMinute(y: number, range: MinuteRange, durationMinutes = SLOT_STEP_MINUTES): number {
  const raw = range.start + y / PX_PER_MINUTE;
  const snapped = Math.floor(raw / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
  const latest = range.end - Math.max(durationMinutes, SLOT_STEP_MINUTES);
  return Math.min(Math.max(snapped, range.start), Math.max(range.start, latest));
}

export function isInWork(column: CalendarColumn, minute: number, durationMinutes = SLOT_STEP_MINUTES): boolean {
  return column.work.some((r) => minute >= r.start && minute + durationMinutes <= r.end);
}

/** Positions bookings in one column, putting overlapping ones side by side. */
export function layoutColumn(bookings: Booking[], range: MinuteRange): PlacedBooking[] {
  const items = bookings
    .map((booking) => {
      const startMinutes = toShopParts(booking.startAt).minutes;
      const durationMinutes = Math.round((Date.parse(booking.endAt) - Date.parse(booking.startAt)) / 60_000);
      return { booking, startMinutes, durationMinutes, end: startMinutes + durationMinutes };
    })
    .sort((a, b) => a.startMinutes - b.startMinutes || b.end - a.end);

  const placed: PlacedBooking[] = [];
  let cluster: PlacedBooking[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const closeCluster = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };

  for (const item of items) {
    if (item.startMinutes >= clusterEnd) closeCluster();
    let lane = laneEnds.findIndex((end) => end <= item.startMinutes);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.end);
    } else {
      laneEnds[lane] = item.end;
    }
    clusterEnd = Math.max(clusterEnd, item.end);
    const p: PlacedBooking = {
      booking: item.booking,
      startMinutes: item.startMinutes,
      durationMinutes: item.durationMinutes,
      top: minuteToY(item.startMinutes, range),
      height: item.durationMinutes * PX_PER_MINUTE,
      lane,
      lanes: 1,
    };
    cluster.push(p);
    placed.push(p);
  }
  closeCluster();
  return placed;
}

/** Whether a closure covers this date for this barber (whole shop when barberId is absent). */
function isClosed(date: ISODate, barberId: ID | undefined, closures: readonly Closure[] | undefined): boolean {
  return (closures ?? []).some(
    (c) => date >= c.fromDate && date <= c.toDate && (!c.barberId || c.barberId === barberId),
  );
}

/** Day view: one column per barber. */
export function dayColumns(
  date: ISODate,
  barbers: Barber[],
  openingHours: WeeklyHours,
  today: ISODate,
  closures: readonly Closure[] = [],
): { columns: CalendarColumn[]; range: MinuteRange | null } {
  const weekday = weekdayOf(date);
  const shop = openingHours[weekday];
  const shopRange = shop?.open ? toRange(shop) : null;
  const columns = barbers.map((barber): CalendarColumn => {
    const day = barber.hours[weekday];
    const closed = isClosed(date, barber.id, closures);
    const work = !closed && shopRange && day?.open ? intersect(shopRange, toRange(day)) : null;
    return {
      key: barber.id,
      label: barber.name,
      sublabel: closed ? "Closed" : day?.open ? `${day.start}–${day.end}` : "Day off",
      date,
      barberId: barber.id,
      work: work ? [work] : [],
      isToday: date === today,
    };
  });
  return { columns, range: gridRange([shopRange]) };
}

/** Week view: Monday to Sunday. With a barber picked, only their hours are bookable. */
export function weekColumns(
  monday: ISODate,
  openingHours: WeeklyHours,
  barber: Barber | undefined,
  today: ISODate,
  closures: readonly Closure[] = [],
): { columns: CalendarColumn[]; range: MinuteRange | null } {
  const shopRanges: (MinuteRange | null)[] = [];
  const columns = Array.from({ length: 7 }, (_, i): CalendarColumn => {
    const date = addDays(monday, i);
    const weekday = weekdayOf(date);
    const shop = openingHours[weekday];
    const shopRange = shop?.open ? toRange(shop) : null;
    shopRanges.push(shopRange);
    const closed = isClosed(date, barber?.id, closures);
    const barberDay = barber?.hours[weekday];
    let work: MinuteRange | null = shopRange;
    if (barber) work = !closed && shopRange && barberDay?.open ? intersect(shopRange, toRange(barberDay)) : null;
    if (closed && !barber) work = null;
    const dayNumber = Number(date.slice(8, 10));
    return {
      key: date,
      label: `${WEEKDAY_LABELS[weekday].slice(0, 3)} ${dayNumber}`,
      sublabel: closed ? "Closed" : !shopRange ? "Closed" : barber && !work ? "Day off" : "",
      date,
      work: work ? [work] : [],
      isToday: date === today,
    };
  });
  return { columns, range: gridRange(shopRanges) };
}

/** The change a drop makes, or null when the booking would not move. */
export function planMove(
  booking: Booking,
  column: CalendarColumn,
  minute: number,
): { startAt: string; barberId?: ID } | null {
  const startAt = shopDateTimeToIso(column.date, minute);
  const barberId = column.barberId;
  const sameTime = startAt === booking.startAt;
  const sameBarber = barberId === undefined || barberId === booking.barberId;
  if (sameTime && sameBarber) return null;
  return barberId && barberId !== booking.barberId ? { startAt, barberId } : { startAt };
}

export interface EdgeArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * How far to scroll the grid this frame while a booking is dragged near its
 * edge: 0 outside the edge zone, ramping up to `maxSpeed` px at the edge.
 */
export function edgeScrollDelta(
  pointer: { x: number; y: number },
  area: EdgeArea,
  zone = 48,
  maxSpeed = 16,
): { dx: number; dy: number } {
  const axis = (pos: number, start: number, end: number) => {
    const fromStart = pos - start;
    const fromEnd = end - pos;
    if (fromStart < zone) return -Math.round(maxSpeed * Math.min(1, (zone - fromStart) / zone));
    if (fromEnd < zone) return Math.round(maxSpeed * Math.min(1, (zone - fromEnd) / zone));
    return 0;
  };
  return { dx: axis(pointer.x, area.left, area.right), dy: axis(pointer.y, area.top, area.bottom) };
}
