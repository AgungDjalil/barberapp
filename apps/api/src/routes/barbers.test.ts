import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../server.js";
import { barbers, barberHours, bookings, customers, services } from "../db/schema.js";
import { newId } from "../db/ids.js";
import type { BarberInput } from "@barberbot/shared";

describe("barbers routes", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-barbers-test-${Date.now()}.db`);
  });

  afterEach(async () => {
    for (const app of apps) {
      await app.close();
    }
    apps.length = 0;
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(dbPath + suffix, { force: true });
    }
  });

  async function makeApp(): Promise<FastifyInstance> {
    const app = await buildApp({ dbPath });
    apps.push(app);
    return app;
  }

  async function login(
    app: FastifyInstance,
    email: string,
    password: string,
  ): Promise<string> {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, password },
    });
    expect(res.statusCode).toBe(200);
    return (res.json() as { token: string }).token;
  }

  const validHours: BarberInput["hours"] = [
    { weekday: 0, open: true, start: "09:00", end: "17:00" },
    { weekday: 1, open: true, start: "09:00", end: "17:00" },
    { weekday: 2, open: true, start: "09:00", end: "17:00" },
    { weekday: 3, open: true, start: "09:00", end: "17:00" },
    { weekday: 4, open: true, start: "09:00", end: "17:00" },
    { weekday: 5, open: true, start: "10:00", end: "15:00" },
    { weekday: 6, open: false, start: "09:00", end: "17:00" },
  ];

  it("POST /api/barbers rejects staff with 403 FORBIDDEN", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: validHours },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: "FORBIDDEN" });
  });

  it("POST /api/barbers creates a barber as admin and echoes the row with 7-day hours", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const payload: BarberInput = { name: "Tony", hours: validHours };

    const res = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      id: string;
      name: string;
      hours: { weekday: number; open: boolean; start: string; end: string }[];
    };
    expect(body.name).toBe("Tony");
    expect(body.id).toEqual(expect.stringMatching(/^brb_/));
    expect(body.hours).toHaveLength(7);
    expect(body.hours[0]?.weekday).toBe(0);
    expect(body.hours).toEqual(validHours);
    expect(Object.keys(body)).toEqual(["id", "name", "hours"]);
  });

  it("POST /api/barbers rejects 6-entry hours with fieldErrors keyed hours", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Tony",
        hours: validHours.slice(0, 6),
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(Object.keys(body.fieldErrors)).toContain("hours");
  });

  it("POST /api/barbers rejects bad time value on day 0 with fieldErrors hours.0.start", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const badHours: BarberInput["hours"] = validHours.map((d) =>
      d.weekday === 0 ? { ...d, start: "25:00" } : d,
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: badHours },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(Object.keys(body.fieldErrors)).toContain("hours.0.start");
  });

  it("POST /api/barbers rejects all-closed hours", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const closedHours: BarberInput["hours"] = validHours.map((d) => ({
      ...d,
      open: false,
    }));

    const res = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: closedHours },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(Object.keys(body.fieldErrors)).toContain("hours");
  });

  it("GET /api/barbers lists barbers sorted by name with hours for any authenticated role", async () => {
    const app = await makeApp();
    const adminToken = await login(app, "admin@barberbot.demo", "admin123");
    const staffToken = await login(app, "staff@barberbot.demo", "staff123");

    const zara = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: "Zara", hours: validHours },
    });
    expect(zara.statusCode).toBe(201);

    const alan = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { name: "Alan", hours: validHours },
    });
    expect(alan.statusCode).toBe(201);

    const res = await app.inject({
      method: "GET",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${staffToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { id: string; name: string; hours: unknown[] }[];
    expect(body.length).toBeGreaterThanOrEqual(2);
    expect(body.some((b) => b.name === "Zara")).toBe(true);
    expect(body.some((b) => b.name === "Alan")).toBe(true);

    const names = body.map((b) => b.name);
    const sortedNames = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sortedNames);

    for (const b of body) {
      expect(b.hours).toHaveLength(7);
    }
  });

  it("GET /api/barbers returns 7 default closed days for a barber with no hours rows", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const id = newId("brb");
    await app.db.insert(barbers).values({ id, name: "NoHours" });

    const res = await app.inject({
      method: "GET",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      name: string;
      hours: { weekday: number; open: boolean; start: string; end: string }[];
    }[];
    const found = body.find((b) => b.name === "NoHours");
    expect(found).toBeDefined();
    expect(found?.hours).toHaveLength(7);
    expect(
      found?.hours.every(
        (d) => !d.open && d.start === "09:00" && d.end === "17:00",
      ),
    ).toBe(true);
  });

  it("PATCH /api/barbers/:id name only keeps hours intact", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "PATCH",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Anthony" },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      name: string;
      hours: { weekday: number; open: boolean; start: string; end: string }[];
    };
    expect(body.name).toBe("Anthony");
    expect(body.hours).toEqual(validHours);

    const hourRows = app.db
      .select()
      .from(barberHours)
      .where(eq(barberHours.barberId, barberId))
      .all();
    expect(hourRows).toHaveLength(7);
  });

  it("PATCH /api/barbers/:id replaces hours when provided", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const newHours: BarberInput["hours"] = validHours.map((d) =>
      d.weekday === 1 ? { ...d, start: "10:00", end: "16:00" } : d,
    );

    const res = await app.inject({
      method: "PATCH",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { hours: newHours },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      name: string;
      hours: { weekday: number; open: boolean; start: string; end: string }[];
    };
    expect(body.name).toBe("Tony");
    expect(body.hours).toEqual(newHours);
  });

  it("PATCH /api/barbers/:id returns unchanged resource on empty body", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Tony", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "PATCH",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      name: string;
      hours: { weekday: number; open: boolean; start: string; end: string }[];
    };
    expect(body.name).toBe("Tony");
    expect(body.hours).toEqual(validHours);
  });

  it("DELETE /api/barbers/:id returns 404 for missing barber", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/barbers/brb_does-not-exist",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: "NOT_FOUND" });
  });

  it("DELETE /api/barbers/:id returns 409 when barber has upcoming pending booking", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Booked Barber", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const customerId = newId("cust");
    await app.db.insert(customers).values({
      id: customerId,
      name: "Test Customer",
      phone: "+6281234567890",
      createdAt: new Date().toISOString(),
    });

    const serviceId = newId("svc");
    await app.db.insert(services).values({
      id: serviceId,
      name: "Test Cut",
      durationMinutes: 30,
      priceIdr: 50_000,
      active: true,
    });

    const future = new Date();
    future.setDate(future.getDate() + 1);
    const futureEnd = new Date(future);
    futureEnd.setMinutes(future.getMinutes() + 30);

    await app.db.insert(bookings).values({
      id: newId("book"),
      customerId,
      serviceId,
      barberId,
      startAt: future.toISOString(),
      endAt: futureEnd.toISOString(),
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      code: "CONFLICT",
      message: "This barber still has upcoming bookings.",
    });
  });

  it("DELETE /api/barbers/:id returns 409 when barber has an ongoing confirmed booking", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Busy Barber", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const customerId = newId("cust");
    await app.db.insert(customers).values({
      id: customerId,
      name: "Test Customer",
      phone: "+6281234567890",
      createdAt: new Date().toISOString(),
    });

    const serviceId = newId("svc");
    await app.db.insert(services).values({
      id: serviceId,
      name: "Test Cut",
      durationMinutes: 30,
      priceIdr: 50_000,
      active: true,
    });

    const now = new Date();
    const start = new Date(now.getTime() - 15 * 60 * 1000);
    const end = new Date(now.getTime() + 15 * 60 * 1000);

    await app.db.insert(bookings).values({
      id: newId("book"),
      customerId,
      serviceId,
      barberId,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      status: "confirmed",
      createdAt: start.toISOString(),
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      code: "CONFLICT",
      message: "This barber still has upcoming bookings.",
    });

    const remaining = app.db
      .select()
      .from(barbers)
      .where(eq(barbers.id, barberId))
      .get();
    expect(remaining).toBeDefined();
  });

  it("DELETE /api/barbers/:id succeeds when barber only has past completed booking", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Retired Barber", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const customerId = newId("cust");
    await app.db.insert(customers).values({
      id: customerId,
      name: "Test Customer",
      phone: "+6281234567890",
      createdAt: new Date().toISOString(),
    });

    const serviceId = newId("svc");
    await app.db.insert(services).values({
      id: serviceId,
      name: "Test Cut",
      durationMinutes: 30,
      priceIdr: 50_000,
      active: true,
    });

    const past = new Date();
    past.setDate(past.getDate() - 1);
    const pastEnd = new Date(past);
    pastEnd.setMinutes(past.getMinutes() + 30);

    await app.db.insert(bookings).values({
      id: newId("book"),
      customerId,
      serviceId,
      barberId,
      startAt: past.toISOString(),
      endAt: pastEnd.toISOString(),
      status: "completed",
      createdAt: past.toISOString(),
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(204);

    const remaining = app.db
      .select()
      .from(barbers)
      .where(eq(barbers.id, barberId))
      .get();
    expect(remaining).toBeUndefined();

    const bookingRows = app.db
      .select()
      .from(bookings)
      .where(eq(bookings.barberId, barberId))
      .all();
    expect(bookingRows).toHaveLength(1);
    expect(bookingRows[0]?.status).toBe("completed");
  });

  it("DELETE /api/barbers/:id removes a barber with no bookings", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/barbers",
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Temp Barber", hours: validHours },
    });
    const barberId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "DELETE",
      url: `/api/barbers/${barberId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(204);

    const remaining = app.db
      .select()
      .from(barbers)
      .where(eq(barbers.id, barberId))
      .get();
    expect(remaining).toBeUndefined();
  });
});
