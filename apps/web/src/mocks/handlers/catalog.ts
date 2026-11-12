/** Services, barbers, FAQ and opening hours. */
import {
  barberInputSchema,
  faqInputSchema,
  openingHoursInputSchema,
  serviceInputSchema,
  type Barber,
  type FaqEntry,
  type Service,
} from "@barberbot/shared";
import { http } from "msw/http";
import { API, authenticate, fail, json, latency, noContent, param, readBody, requireAdmin } from "../http";
import { getDb, mutate, newId } from "../store";

const serviceHandlers = [
  http.get(`${API}/services`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    return json(getDb().services);
  }),

  http.post(`${API}/services`, async ({ request }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, serviceInputSchema);
    if (!body.ok) return body.response;
    const service: Service = { id: newId("svc"), ...body.data };
    mutate((db) => db.services.push(service));
    return json(service, 201);
  }),

  http.patch(`${API}/services/:id`, async ({ request, params }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, serviceInputSchema.partial());
    if (!body.ok) return body.response;
    const id = param(params.id);
    const existing = getDb().services.find((s) => s.id === id);
    if (!existing) return fail("NOT_FOUND", "This service no longer exists.");
    const updated = mutate(() => Object.assign(existing, body.data));
    return json(updated);
  }),

  http.delete(`${API}/services/:id`, async ({ request, params }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const id = param(params.id);
    const db = getDb();
    if (!db.services.some((s) => s.id === id)) return fail("NOT_FOUND", "This service no longer exists.");
    if (db.bookings.some((b) => b.serviceId === id)) {
      return fail("CONFLICT", "This service has bookings, so it can't be deleted. Turn it off instead.");
    }
    mutate((state) => {
      state.services = state.services.filter((s) => s.id !== id);
    });
    return noContent();
  }),
];

const barberHandlers = [
  http.get(`${API}/barbers`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    return json(getDb().barbers);
  }),

  http.post(`${API}/barbers`, async ({ request }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, barberInputSchema);
    if (!body.ok) return body.response;
    const barber: Barber = { id: newId("brb"), ...body.data };
    mutate((db) => db.barbers.push(barber));
    return json(barber, 201);
  }),

  http.patch(`${API}/barbers/:id`, async ({ request, params }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, barberInputSchema.partial());
    if (!body.ok) return body.response;
    const id = param(params.id);
    const existing = getDb().barbers.find((b) => b.id === id);
    if (!existing) return fail("NOT_FOUND", "This barber no longer exists.");
    const updated = mutate(() => Object.assign(existing, body.data));
    return json(updated);
  }),

  http.delete(`${API}/barbers/:id`, async ({ request, params }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const id = param(params.id);
    const db = getDb();
    const barber = db.barbers.find((b) => b.id === id);
    if (!barber) return fail("NOT_FOUND", "This barber no longer exists.");
    const now = Date.now();
    const upcoming = db.bookings.filter(
      (b) => b.barberId === id && Date.parse(b.endAt) > now && (b.status === "pending" || b.status === "confirmed"),
    ).length;
    if (upcoming > 0) {
      return fail(
        "CONFLICT",
        `${barber.name} has ${upcoming} upcoming ${upcoming === 1 ? "booking" : "bookings"}. Cancel or move them first.`,
      );
    }
    mutate((state) => {
      state.barbers = state.barbers.filter((b) => b.id !== id);
    });
    return noContent();
  }),
];

const faqHandlers = [
  http.get(`${API}/faq`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    return json(getDb().faq);
  }),

  http.post(`${API}/faq`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, faqInputSchema);
    if (!body.ok) return body.response;
    const entry: FaqEntry = { id: newId("faq"), ...body.data };
    mutate((db) => db.faq.push(entry));
    return json(entry, 201);
  }),

  http.patch(`${API}/faq/:id`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, faqInputSchema.partial());
    if (!body.ok) return body.response;
    const id = param(params.id);
    const existing = getDb().faq.find((f) => f.id === id);
    if (!existing) return fail("NOT_FOUND", "This FAQ entry no longer exists.");
    const updated = mutate(() => Object.assign(existing, body.data));
    return json(updated);
  }),

  http.delete(`${API}/faq/:id`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const id = param(params.id);
    if (!getDb().faq.some((f) => f.id === id)) return fail("NOT_FOUND", "This FAQ entry no longer exists.");
    mutate((state) => {
      state.faq = state.faq.filter((f) => f.id !== id);
    });
    return noContent();
  }),
];

const openingHoursHandlers = [
  http.get(`${API}/opening-hours`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    return json(getDb().openingHours);
  }),

  http.put(`${API}/opening-hours`, async ({ request }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, openingHoursInputSchema);
    if (!body.ok) return body.response;
    const hours = mutate((db) => {
      db.openingHours = body.data;
      return db.openingHours;
    });
    return json(hours);
  }),
];

export const catalogHandlers = [...serviceHandlers, ...barberHandlers, ...faqHandlers, ...openingHoursHandlers];
