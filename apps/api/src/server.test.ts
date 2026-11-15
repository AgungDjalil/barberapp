import { describe, expect, it } from "vitest";
import { buildApp } from "./server.js";
import { ApiError } from "./errors.js";

describe("buildApp", () => {
  it("serves GET /api/health", async () => {
    const app = await buildApp();
    const res = await app.inject({ method: "GET", url: "/api/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("maps ApiError to contract error body and status", async () => {
    const app = await buildApp();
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
});
