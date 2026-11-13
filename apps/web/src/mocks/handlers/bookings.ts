/** Bookings, availability and customers. */
import {
  BOOKING_STATUSES,
  bookingInputSchema,
  bookingStatusInputSchema,
  customerInputSchema,
  type AvailabilityResponse,
  type BookingStatus,
  type Customer,
} from "@barberbot/shared";
import { http } from "msw/http";
import { toShopParts } from "@/lib/time";
import { API, authenticate, fail, json, latency, param, readBody, slotFail } from "../http";
import { createBooking, updateBooking, type OpError } from "../ops";
import { availableSlots, canTransition } from "../rules";
import { getDb, mutate, newId } from "../store";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function opFail(error: OpError): Response {
  if ("field" in error) return fail("VALIDATION", error.message, { [error.field]: error.message });
  switch (error.code) {
    case "NOT_FOUND":
    case "INVALID_STATE":
      return fail(error.code, error.message);
    default:
      return slotFail({ code: error.code, message: error.message });
  }
}

const isStatus = (value: string): value is BookingStatus => (BOOKING_STATUSES as readonly string[]).includes(value);

export const bookingHandlers = [
  http.get(`${API}/customers`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const search = (new URL(request.url).searchParams.get("search") ?? "").trim().toLowerCase();
    const digits = search.replace(/\D/g, "");
    const customers = getDb()
      .customers.filter(
        (c) => !search || c.name.toLowerCase().includes(search) || (digits.length > 2 && c.phone.includes(digits)),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    return json(customers);
  }),

  http.get(`${API}/customers/:id`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const customer = getDb().customers.find((c) => c.id === param(params.id));
    return customer ? json(customer) : fail("NOT_FOUND", "This customer no longer exists.");
  }),

  http.post(`${API}/customers`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, customerInputSchema);
    if (!body.ok) return body.response;
    const customer: Customer = {
      id: newId("cus"),
      name: body.data.name,
      phone: body.data.phone ?? "",
      createdAt: new Date().toISOString(),
    };
    mutate((db) => db.customers.push(customer));
    return json(customer, 201);
  }),

  http.get(`${API}/bookings`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const q = new URL(request.url).searchParams;
    const from = q.get("from");
    const to = q.get("to");
    const barberId = q.get("barberId");
    const status = q.get("status");
    const customerId = q.get("customerId");
    if ((from && !DATE.test(from)) || (to && !DATE.test(to))) {
      return fail("VALIDATION", "Dates must look like 2026-11-12.");
    }
    if (status && !isStatus(status)) return fail("VALIDATION", `Unknown status "${status}".`);
    const bookings = getDb()
      .bookings.filter((b) => {
        const date = toShopParts(b.startAt).date;
        return (
          (!from || date >= from) &&
          (!to || date <= to) &&
          (!barberId || b.barberId === barberId) &&
          (!status || b.status === status) &&
          (!customerId || b.customerId === customerId)
        );
      })
      .sort((a, b) => a.startAt.localeCompare(b.startAt));
    return json(bookings);
  }),

  http.post(`${API}/bookings`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, bookingInputSchema);
    if (!body.ok) return body.response;
    // Staff create bookings with the customer on the line, so they start confirmed.
    const result = createBooking(getDb(), body.data, { status: "confirmed", now: new Date() });
    return result.ok ? json(result.value, 201) : opFail(result.error);
  }),

  http.patch(`${API}/bookings/:id`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, bookingInputSchema.partial());
    if (!body.ok) return body.response;
    const result = updateBooking(getDb(), param(params.id), body.data, new Date());
    return result.ok ? json(result.value) : opFail(result.error);
  }),

  http.post(`${API}/bookings/:id/status`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, bookingStatusInputSchema);
    if (!body.ok) return body.response;
    const booking = getDb().bookings.find((b) => b.id === param(params.id));
    if (!booking) return fail("NOT_FOUND", "This booking no longer exists.");
    if (booking.status === body.data.status) return json(booking);
    if (!canTransition(booking.status, body.data.status)) {
      return fail("INVALID_STATE", `A ${booking.status} booking can't be marked ${body.data.status}.`);
    }
    const updated = mutate(() => Object.assign(booking, { status: body.data.status }));
    return json(updated);
  }),

  http.get(`${API}/availability`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const q = new URL(request.url).searchParams;
    const serviceId = q.get("serviceId") ?? "";
    const date = q.get("date") ?? "";
    const barberId = q.get("barberId");
    const excludeBookingId = q.get("excludeBookingId") ?? undefined;
    if (!DATE.test(date)) return fail("VALIDATION", "Pick a date.", { date: "Pick a date." });
    const db = getDb();
    const service = db.services.find((s) => s.id === serviceId);
    if (!service) return fail("VALIDATION", "Pick a service.", { serviceId: "Pick a service." });
    const barbers = barberId ? db.barbers.filter((b) => b.id === barberId) : db.barbers;
    if (barberId && barbers.length === 0) return fail("VALIDATION", "Pick a barber.", { barberId: "Pick a barber." });
    const response: AvailabilityResponse = {
      date,
      serviceId,
      slots: availableSlots(date, {
        service,
        barbers,
        openingHours: db.openingHours,
        bookings: db.bookings,
        closures: db.closures,
        now: new Date(),
        excludeBookingId,
      }),
    };
    return json(response);
  }),
];
