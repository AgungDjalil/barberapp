import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import { buildApp } from "../server.js";
import { sessions, users } from "../db/schema.js";

describe("auth routes", () => {
  let dbPath: string;

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-auth-test-${Date.now()}.db`);
  });

  afterEach(() => {
    fs.rmSync(dbPath, { force: true });
  });

  it("POST /api/auth/login returns a token and user without passwordHash", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "admin@barberbot.demo", password: "admin123" },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.token).toEqual(expect.any(String));
    expect(body.user).toEqual({
      id: expect.any(String),
      email: "admin@barberbot.demo",
      name: "Admin Demo",
      role: "admin",
    });
    expect(Object.keys(body.user)).toEqual(["id", "email", "name", "role"]);
  });

  it("POST /api/auth/login rejects wrong password with 401", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "admin@barberbot.demo", password: "wrong" },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("POST /api/auth/login rejects invalid JSON with 400 and contract body", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toStrictEqual({
      code: "VALIDATION",
      message: "The request body is not valid JSON",
    });
  });

  it("POST /api/auth/login rejects malformed body with 400 and fieldErrors", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "not-an-email", password: "" },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(body.fieldErrors).toBeDefined();
    expect(body.fieldErrors.email).toBeDefined();
    expect(body.fieldErrors.password).toBeDefined();
  });

  it("GET /api/auth/me requires authentication", async () => {
    const app = await buildApp({ dbPath });

    const noToken = await app.inject({
      method: "GET",
      url: "/api/auth/me",
    });
    expect(noToken.statusCode).toBe(401);
    expect(noToken.json()).toMatchObject({ code: "UNAUTHORIZED" });

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "admin@barberbot.demo", password: "admin123" },
    });
    const { token } = login.json() as { token: string };

    const withToken = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(withToken.statusCode).toBe(200);
    expect(withToken.json()).toMatchObject({ role: "admin" });
  });

  it("POST /api/auth/logout revokes the token", async () => {
    const app = await buildApp({ dbPath });

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "admin@barberbot.demo", password: "admin123" },
    });
    const { token } = login.json() as { token: string };

    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(logout.statusCode).toBe(204);

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(401);
  });

  it("rejects expired tokens", async () => {
    const app = await buildApp({ dbPath });

    const user = app.db
      .select()
      .from(users)
      .where(eq(users.email, "admin@barberbot.demo"))
      .get();
    if (user === undefined) {
      throw new Error("seeded admin user missing");
    }

    const expiredToken = "expired-token-123";
    app.db.insert(sessions).values({
      token: expiredToken,
      userId: user.id,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it("POST /api/auth/logout without token returns 401", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
    });
    expect(res.statusCode).toBe(401);
  });

  it("email comparison is case-insensitive", async () => {
    const app = await buildApp({ dbPath });

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "ADMIN@BARBERBOT.DEMO", password: "admin123" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe("admin@barberbot.demo");
  });
});
