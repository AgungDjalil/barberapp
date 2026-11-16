import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../server.js";
import type { OpeningHoursInput, WeeklyHours } from "@barberbot/shared";

describe("opening hours routes", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-opening-hours-test-${Date.now()}.db`);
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

  const defaultHours: WeeklyHours = [
    { weekday: 0, open: true, start: "09:00", end: "21:00" },
    { weekday: 1, open: true, start: "09:00", end: "21:00" },
    { weekday: 2, open: true, start: "09:00", end: "21:00" },
    { weekday: 3, open: true, start: "09:00", end: "21:00" },
    { weekday: 4, open: true, start: "09:00", end: "21:00" },
    { weekday: 5, open: true, start: "09:00", end: "21:00" },
    { weekday: 6, open: false, start: "09:00", end: "17:00" },
  ];

  const customHours: OpeningHoursInput = [
    { weekday: 0, open: true, start: "08:00", end: "20:00" },
    { weekday: 1, open: true, start: "08:00", end: "20:00" },
    { weekday: 2, open: true, start: "08:00", end: "20:00" },
    { weekday: 3, open: true, start: "08:00", end: "20:00" },
    { weekday: 4, open: true, start: "08:00", end: "20:00" },
    { weekday: 5, open: true, start: "10:00", end: "18:00" },
    { weekday: 6, open: false, start: "09:00", end: "17:00" },
  ];

  it("GET /api/opening-hours returns 7 seeded rows for any authenticated role", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "GET",
      url: "/api/opening-hours",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as WeeklyHours;
    expect(body).toHaveLength(7);
    expect(body).toEqual(defaultHours);
  });

  it("PUT /api/opening-hours rejects staff with 403 FORBIDDEN", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "PUT",
      url: "/api/opening-hours",
      headers: { authorization: `Bearer ${token}` },
      payload: customHours,
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: "FORBIDDEN" });
  });

  it("PUT /api/opening-hours replaces hours as admin and echoes the new rows", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const res = await app.inject({
      method: "PUT",
      url: "/api/opening-hours",
      headers: { authorization: `Bearer ${token}` },
      payload: customHours,
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as WeeklyHours;
    expect(body).toHaveLength(7);
    expect(body).toEqual(customHours);

    const getRes = await app.inject({
      method: "GET",
      url: "/api/opening-hours",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(getRes.statusCode).toBe(200);
    expect(getRes.json()).toEqual(customHours);
  });

  it("PUT /api/opening-hours rejects start after end with fieldErrors['2.end']", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    const badHours: OpeningHoursInput = customHours.map((d, i) =>
      i === 2 ? { ...d, start: "18:00", end: "08:00" } : d,
    );

    const res = await app.inject({
      method: "PUT",
      url: "/api/opening-hours",
      headers: { authorization: `Bearer ${token}` },
      payload: badHours,
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(Object.keys(body.fieldErrors)).toContain("2.end");
  });
});
