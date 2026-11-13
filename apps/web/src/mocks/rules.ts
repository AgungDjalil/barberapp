/**
 * Booking rules the mock API enforces. Pure functions, so they are easy to
 * test and to port to the NestJS backend.
 */
import {
  BOOKING_TRANSITIONS,
  SLOT_STEP_MINUTES,
  WEEKDAY_LABELS,
  type AvailabilitySlot,
  type Barber,
  type Booking,
  type BookingStatus,
  type Closure,
  type ID,
  type ISODate,
  type ISODateTime,
  type Service,
  type WeeklyHours,
} from "@barberbot/shared";
import { addMinutes, hhmmToMinutes, overlaps, shopDateTimeToIso, toShopParts } from "@/lib/time";
import { formatDate, formatTimeRange } from "@/lib/format";

export type SlotErrorCode = "VALIDATION" | "IN_PAST" | "OUTSIDE_HOURS" | "CONFLICT";

export interface SlotError {
  code: SlotErrorCode;
  message: string;
}

export interface SlotContext {
  service: Service;
  barber: Barber;
  openingHours: WeeklyHours;
  /** All bookings; the rules pick the relevant ones. */
  bookings: readonly Booking[];
  /** Special closed days; a slot inside one is rejected. */
  closures?: readonly Closure[] | undefined;
  now: Date;
  /** The booking being edited, so it does not conflict with itself. */
  excludeBookingId?: ID | undefined;
  /** Seed data and unchanged edits may sit in the past. */
  allowPast?: boolean;
}

/** Returns why `startAt` is not bookable, or null when it is. */
export function checkSlot(startAt: ISODateTime, ctx: SlotContext): SlotError | null {
  const startMs = Date.parse(startAt);
  if (Number.isNaN(startMs)) return { code: "VALIDATION", message: "Start time is not a valid date." };

  const start = toShopParts(startAt);
  if (start.minutes % SLOT_STEP_MINUTES !== 0 || new Date(startMs).getUTCSeconds() !== 0) {
    return { code: "VALIDATION", message: `Bookings start on a ${SLOT_STEP_MINUTES}-minute step, e.g. 10:00, 10:15.` };
  }

  if (!ctx.allowPast && startMs < ctx.now.getTime()) {
    return { code: "IN_PAST", message: "That time has already passed. Pick a time later than now." };
  }

  const endAt = addMinutes(startAt, ctx.service.durationMinutes);
  const end = toShopParts(endAt);
  // A booking must end on the same shop day (the shop never opens past midnight).
  const endMinutes = end.date === start.date ? end.minutes : Number.POSITIVE_INFINITY;
  const dayLabel = WEEKDAY_LABELS[start.weekday];

  const shopDay = ctx.openingHours[start.weekday];
  if (!shopDay?.open) {
    return { code: "OUTSIDE_HOURS", message: `The shop is closed on ${dayLabel}.` };
  }
  if (start.minutes < hhmmToMinutes(shopDay.start) || endMinutes > hhmmToMinutes(shopDay.end)) {
    return {
      code: "OUTSIDE_HOURS",
      message: `The shop is open ${shopDay.start}–${shopDay.end} on ${dayLabel}, and a ${ctx.service.name} takes ${ctx.service.durationMinutes} minutes.`,
    };
  }

  const barberDay = ctx.barber.hours[start.weekday];
  if (!barberDay?.open) {
    return { code: "OUTSIDE_HOURS", message: `${ctx.barber.name} does not work on ${dayLabel}.` };
  }
  if (start.minutes < hhmmToMinutes(barberDay.start) || endMinutes > hhmmToMinutes(barberDay.end)) {
    return {
      code: "OUTSIDE_HOURS",
      message: `${ctx.barber.name} works ${barberDay.start}–${barberDay.end} on ${dayLabel}, and a ${ctx.service.name} takes ${ctx.service.durationMinutes} minutes.`,
    };
  }

  // Special closures block whole days, for the shop or the one barber.
  const closure = (ctx.closures ?? []).find(
    (c) => start.date >= c.fromDate && start.date <= c.toDate && (!c.barberId || c.barberId === ctx.barber.id),
  );
  if (closure) {
    const day = formatDate(shopDateTimeToIso(start.date, "12:00"));
    return {
      code: "OUTSIDE_HOURS",
      message: closure.barberId
        ? `${ctx.barber.name} is off on ${day}.`
        : `The shop is closed on ${day}${closure.reason ? ` (${closure.reason})` : ""}.`,
    };
  }

  const clash = findConflict(ctx.barber.id, startAt, endAt, ctx.bookings, ctx.excludeBookingId);
  if (clash) {
    return {
      code: "CONFLICT",
      message: `${ctx.barber.name} already has a booking from ${formatTimeRange(clash.startAt, clash.endAt)}. Pick another time or barber.`,
    };
  }
  return null;
}

/** First active booking of this barber that overlaps [startAt, endAt). Cancelled bookings free their slot. */
export function findConflict(
  barberId: ID,
  startAt: ISODateTime,
  endAt: ISODateTime,
  bookings: readonly Booking[],
  excludeBookingId?: ID,
): Booking | undefined {
  return bookings.find(
    (b) =>
      b.barberId === barberId &&
      b.status !== "cancelled" &&
      b.id !== excludeBookingId &&
      overlaps(startAt, endAt, b.startAt, b.endAt),
  );
}

export interface AvailabilityContext {
  service: Service;
  barbers: readonly Barber[];
  openingHours: WeeklyHours;
  bookings: readonly Booking[];
  closures?: readonly Closure[] | undefined;
  now: Date;
  excludeBookingId?: ID | undefined;
}

/** Every bookable start time on `date` (shop time) for the given barbers, earliest first. */
export function availableSlots(date: ISODate, ctx: AvailabilityContext): AvailabilitySlot[] {
  const slots: AvailabilitySlot[] = [];
  const weekday = toShopParts(shopDateTimeToIso(date, 12 * 60)).weekday;
  const shopDay = ctx.openingHours[weekday];
  if (!shopDay?.open) return slots;

  for (const barber of ctx.barbers) {
    const day = barber.hours[weekday];
    if (!day?.open) continue;
    const from = Math.max(hhmmToMinutes(day.start), hhmmToMinutes(shopDay.start));
    const to = Math.min(hhmmToMinutes(day.end), hhmmToMinutes(shopDay.end));
    for (let m = from; m + ctx.service.durationMinutes <= to; m += SLOT_STEP_MINUTES) {
      const startAt = shopDateTimeToIso(date, m);
      const error = checkSlot(startAt, {
        service: ctx.service,
        barber,
        openingHours: ctx.openingHours,
        bookings: ctx.bookings,
        closures: ctx.closures,
        now: ctx.now,
        excludeBookingId: ctx.excludeBookingId,
      });
      if (!error) slots.push({ barberId: barber.id, startAt, endAt: addMinutes(startAt, ctx.service.durationMinutes) });
    }
  }
  return slots.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.barberId.localeCompare(b.barberId));
}

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to);
}
