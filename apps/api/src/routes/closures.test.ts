import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../server.js";
import { barbers, closures } from "../db/schema.js";
import { newId } from "../db/ids.js";
import type { Closure, ClosureInput } from "@barberbot/shared";

describe("closures routes", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-closures-test-${Date.now()}.db`);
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

  it("POST /api/closures creates a whole-shop closure without a barberId key", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const payload: ClosureInput = {
      fromDate: "2026-12-24",
      toDate: "2026-12-25",
    };

    const res = await app.inject({
      method: "POST",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as Closure;
    expect(body.id).toEqual(expect.stringMatching(/^cls_/));
    expect(body.fromDate).toBe("2026-12-24");
    expect(body.toDate).toBe("2026-12-25");
    expect(Object.keys(body)).toEqual(["id", "fromDate", "toDate", "createdAt"]);

    const row = app.db
      .select()
      .from(closures)
      .where(eq(closures.id, body.id))
      .get();
    expect(row).toBeDefined();
    expect(row?.barberId).toBeNull();
  });

  it("POST /api/closures creates a per-barber closure with barberId set", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const barberId = newId("barber");
    await app.db.insert(barbers).values({ id: barberId, name: "Test Barber" });

    const payload: ClosureInput = {
      fromDate: "2026-12-24",
      toDate: "2026-12-24",
      barberId,
      reason: "Family matters",
    };

    const res = await app.inject({
      method: "POST",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
      payload,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as Closure;
    expect(body.barberId).toBe(barberId);
    expect(body.reason).toBe("Family matters");
    expect(Object.keys(body)).toEqual([
      "id",
      "fromDate",
      "toDate",
      "barberId",
      "reason",
      "createdAt",
    ]);
  });

  it("POST /api/closures rejects an unknown barberId with 400 VALIDATION", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "POST",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fromDate: "2026-12-24",
        toDate: "2026-12-24",
        barberId: newId("barber"),
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.message).toContain("barber");
  });

  it("POST /api/closures validates toDate >= fromDate with a toDate fieldError", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "POST",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fromDate: "2026-12-25",
        toDate: "2026-12-24",
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(Object.keys(body.fieldErrors)).toEqual(["toDate"]);
  });

  it("POST /api/closures rejects staff with 403 FORBIDDEN", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "POST",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fromDate: "2026-12-24",
        toDate: "2026-12-24",
      },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: "FORBIDDEN" });
  });

  it("GET /api/closures lists closures sorted by fromDate", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    await app.db.insert(closures).values({
      id: newId("cls"),
      fromDate: "2026-12-25",
      toDate: "2026-12-25",
      createdAt: new Date().toISOString(),
    });
    await app.db.insert(closures).values({
      id: newId("cls"),
      fromDate: "2026-12-24",
      toDate: "2026-12-24",
      createdAt: new Date().toISOString(),
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/closures",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as Closure[];
    const fromDates = body.map((c) => c.fromDate);
    expect(fromDates).toEqual([...fromDates].sort());
  });

  it("DELETE /api/closures/:id removes a closure", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const closureId = newId("cls");
    await app.db.insert(closures).values({
      id: closureId,
      fromDate: "2026-12-24",
      toDate: "2026-12-24",
      createdAt: new Date().toISOString(),
    });

    const res = await app.inject({
      method: "DELETE",
      url: `/api/closures/${closureId}`,
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(204);
    expect(
      app.db.select().from(closures).where(eq(closures.id, closureId)).get(),
    ).toBeUndefined();
  });

  it("DELETE /api/closures/:id returns 404 for a missing closure", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/closures/cls_does-not-exist",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: "NOT_FOUND" });
  });
});
