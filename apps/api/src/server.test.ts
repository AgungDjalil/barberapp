import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./server.js";
import { ApiError } from "./errors.js";

describe("buildApp", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-server-test-${Date.now()}.db`);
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

  async function makeApp(options?: {
    bodyLimit?: number;
  }): Promise<FastifyInstance> {
    const app = await buildApp({ dbPath, bodyLimit: options?.bodyLimit });
    apps.push(app);
    return app;
  }

  it("serves GET /api/health", async () => {
    const app = await makeApp();
    const res = await app.inject({ method: "GET", url: "/api/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("maps ApiError to contract error body and status", async () => {
    const app = await makeApp();
    app.get("/test-error", async () => {
      throw new ApiError("OUTSIDE_HOURS", "The shop is closed that day");
    });

    const res = await app.inject({ method: "GET", url: "/test-error" });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toEqual({
      code: "OUTSIDE_HOURS",
      message: "The shop is closed that day",
    });
  });

  it("returns a contract 404 for unknown routes", async () => {
    const app = await makeApp();
    const res = await app.inject({ method: "GET", url: "/api/nope" });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toStrictEqual({
      code: "NOT_FOUND",
      message: "Route not found",
    });
  });

  it("maps unsupported media type to 400 VALIDATION with contract body", async () => {
    const app = await makeApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "text/plain" },
      payload: "email=admin@barberbot.demo&password=admin123",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({
      code: "VALIDATION",
      message: "Use application/json",
    });
  });

  it("maps payload too large to 400 VALIDATION with contract body", async () => {
    const app = await makeApp({ bodyLimit: 16 });
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "admin@barberbot.demo", password: "x".repeat(256) },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({
      code: "VALIDATION",
      message: "The request body is too large",
    });
  });
});
