/**
 * Store operations used by more than one handler (the bookings API and, later,
 * the Simulator bot). They validate against the domain rules and never touch HTTP.
 */
import type { Booking, BookingInput, BookingStatus, GeoPoint, ID } from "@barberbot/shared";
import { addMinutes } from "@/lib/time";
import type { MockDb } from "./db";
import { checkSlot, type SlotError } from "./rules";
import { mutate, newId } from "./store";

export type OpError =
  | SlotError
  | { code: "NOT_FOUND" | "INVALID_STATE"; message: string }
  | { code: "VALIDATION"; message: string; field: keyof BookingInput };

export type OpResult<T> = { ok: true; value: T } | { ok: false; error: OpError };

function resolveRefs(db: MockDb, input: BookingInput) {
  const customer = db.customers.find((c) => c.id === input.customerId);
  if (!customer) return { ok: false as const, error: { code: "VALIDATION" as const, field: "customerId" as const, message: "Pick a customer." } };
  const service = db.services.find((s) => s.id === input.serviceId);
  if (!service) return { ok: false as const, error: { code: "VALIDATION" as const, field: "serviceId" as const, message: "Pick a service." } };
  const barber = db.barbers.find((b) => b.id === input.barberId);
  if (!barber) return { ok: false as const, error: { code: "VALIDATION" as const, field: "barberId" as const, message: "Pick a barber." } };
  return { ok: true as const, customer, service, barber };
}

export function createBooking(
  db: MockDb,
  input: BookingInput,
  options: { status: BookingStatus; now: Date; visit?: { address: string; location: GeoPoint | null } | undefined },
): OpResult<Booking> {
  const refs = resolveRefs(db, input);
  if (!refs.ok) return refs;
  if (!refs.service.active) {
    return { ok: false, error: { code: "VALIDATION", field: "serviceId", message: `${refs.service.name} is not offered right now.` } };
  }
  const startAt = new Date(input.startAt).toISOString();
  const error = checkSlot(startAt, {
    service: refs.service,
    barber: refs.barber,
    openingHours: db.openingHours,
    bookings: db.bookings,
    closures: db.closures,
    now: options.now,
  });
  if (error) return { ok: false, error };

  const booking: Booking = {
    id: newId("bkg"),
    customerId: refs.customer.id,
    serviceId: refs.service.id,
    barberId: refs.barber.id,
    startAt,
    endAt: addMinutes(startAt, refs.service.durationMinutes),
    status: options.status,
    createdAt: options.now.toISOString(),
    ...(options.visit ? { visitType: "home" as const, address: options.visit.address, location: options.visit.location } : {}),
  };
  mutate((state) => state.bookings.push(booking));
  return { ok: true, value: booking };
}

export function updateBooking(db: MockDb, id: ID, patch: Partial<BookingInput>, now: Date): OpResult<Booking> {
  const existing = db.bookings.find((b) => b.id === id);
  if (!existing) return { ok: false, error: { code: "NOT_FOUND", message: "This booking no longer exists." } };
  if (existing.status !== "pending" && existing.status !== "confirmed") {
    return { ok: false, error: { code: "INVALID_STATE", message: `A ${existing.status} booking can't be edited.` } };
  }
  const merged: BookingInput = {
    customerId: patch.customerId ?? existing.customerId,
    serviceId: patch.serviceId ?? existing.serviceId,
    barberId: patch.barberId ?? existing.barberId,
    startAt: patch.startAt ? new Date(patch.startAt).toISOString() : existing.startAt,
  };
  const refs = resolveRefs(db, merged);
  if (!refs.ok) return refs;
  if (!refs.service.active && merged.serviceId !== existing.serviceId) {
    return { ok: false, error: { code: "VALIDATION", field: "serviceId", message: `${refs.service.name} is not offered right now.` } };
  }
  const error = checkSlot(merged.startAt, {
    service: refs.service,
    barber: refs.barber,
    openingHours: db.openingHours,
    bookings: db.bookings,
    closures: db.closures,
    now,
    excludeBookingId: existing.id,
    // An unchanged start time may already be in the past (e.g. editing the customer).
    allowPast: merged.startAt === existing.startAt,
  });
  if (error) return { ok: false, error };

  const updated = mutate(() =>
    Object.assign(existing, {
      ...merged,
      endAt: addMinutes(merged.startAt, refs.service.durationMinutes),
    }),
  );
  return { ok: true, value: updated };
}
