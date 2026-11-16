import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../server.js";
import { services, bookings, customers, barbers } from "../db/schema.js";
import { newId } from "../db/ids.js";
import type { ServiceInput } from "@barberbot/shared";

describe("services routes", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-services-test-${Date.now()}.db`);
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

  it("POST /api/services rejects staff with 403 FORBIDDEN", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Premium Cut",
        durationMinutes: 30,
        priceIdr: 100_000,
        active: true,
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: "FORBIDDEN" });
  });

  it("POST /api/services creates a service as admin and echoes the row", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const payload: ServiceInput = {
      name: "Premium Cut",
      durationMinutes: 30,
      priceIdr: 100_000,
      active: true,
    };

    const res = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject(payload);
    expect(body.id).toEqual(expect.stringMatching(/^svc_/));
    expect(Object.keys(body)).toEqual([
      "id",
      "name",
      "durationMinutes",
      "priceIdr",
      "active",
    ]);
  });

  it("POST /api/services validates durationMinutes step", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Bad Cut",
        durationMinutes: 10,
        priceIdr: 50_000,
        active: true,
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(Object.keys(body.fieldErrors)).toEqual(["durationMinutes"]);
  });

  it("GET /api/services includes inactive services sorted by name", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Zebra Cut",
        durationMinutes: 30,
        priceIdr: 75_000,
        active: true,
      },
    });
    expect(created.statusCode).toBe(201);

    await app.db.insert(services).values({
      id: newId("svc"),
      name: "Alpha Cut",
      durationMinutes: 45,
      priceIdr: 120_000,
      active: false,
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      id: string;
      name: string;
      durationMinutes: number;
      priceIdr: number;
      active: boolean;
    }[];
    expect(body.length).toBeGreaterThanOrEqual(2);
    expect(body.some((s) => s.name === "Zebra Cut")).toBe(true);
    expect(body.some((s) => s.name === "Alpha Cut" && s.active === false)).toBe(
      true,
    );

    const names = body.map((s) => s.name);
    const sortedNames = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sortedNames);
  });

  it("PATCH /api/services/:id updates one field only", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Original Cut",
        durationMinutes: 30,
        priceIdr: 90_000,
        active: true,
      },
    });
    const serviceId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "PATCH",
      url: `/api/services/${serviceId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { priceIdr: 95_000 },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: serviceId,
      name: "Original Cut",
      durationMinutes: 30,
      priceIdr: 95_000,
      active: true,
    });

    const row = app.db
      .select()
      .from(services)
      .where(eq(services.id, serviceId))
      .get();
    expect(row).toBeDefined();
    expect(row?.priceIdr).toBe(95_000);
    expect(row?.name).toBe("Original Cut");
  });

  it("DELETE /api/services/:id removes an unused service", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Temporary Cut",
        durationMinutes: 30,
        priceIdr: 80_000,
        active: true,
      },
    });
    const serviceId = (created.json() as { id: string }).id;

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/services/${serviceId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(204);

    const remaining = app.db
      .select()
      .from(services)
      .where(eq(services.id, serviceId))
      .get();
    expect(remaining).toBeUndefined();

    const list = await app.inject({
      method: "GET",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(
      (list.json() as { id: string }[]).some((s) => s.id === serviceId),
    ).toBe(false);
  });

  it("DELETE /api/services/:id returns 404 for missing service", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/services/svc_does-not-exist",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: "NOT_FOUND" });
  });

  it("DELETE /api/services/:id returns 409 when service is referenced by bookings", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const created = await app.inject({
      method: "POST",
      url: "/api/services",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Booked Cut",
        durationMinutes: 30,
        priceIdr: 85_000,
        active: true,
      },
    });
    const serviceId = (created.json() as { id: string }).id;

    const customerId = newId("cust");
    await app.db.insert(customers).values({
      id: customerId,
      name: "Test Customer",
      phone: "+6281234567890",
      createdAt: new Date().toISOString(),
    });

    const barberId = newId("barber");
    await app.db.insert(barbers).values({ id: barberId, name: "Test Barber" });

    await app.db.insert(bookings).values({
      id: newId("book"),
      customerId,
      serviceId,
      barberId,
      startAt: new Date().toISOString(),
      endAt: new Date().toISOString(),
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/api/services/${serviceId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({
      code: "CONFLICT",
      message: "This service is still used by bookings. Turn it off instead.",
    });
  });
});
