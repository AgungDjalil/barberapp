/**
 * Smoke test of the mock API through MSW's request pipeline, without a browser.
 */
import type { Barber, Booking, LoginResponse, RevenueStats, StatsOverview } from "@barberbot/shared";
import { getResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { shopDateTimeToIso, shopToday, addDays, toShopParts, weekdayOf } from "@/lib/time";
import { createSeed } from "../seed";
import { setDb } from "../store";
import { handlers } from "./index";

const ORIGIN = window.location.origin;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const request = new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? null : JSON.stringify(body),
  });
  const response = await getResponse(handlers, request);
  if (!response) throw new Error(`No handler for ${method} ${path}`);
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as unknown) : null };
}

async function login(email: string, password: string): Promise<string> {
  const res = await call("POST", "/api/auth/login", { email, password });
  return (res.body as LoginResponse).token;
}

describe("mock API", () => {
  beforeEach(() => {
    setDb(createSeed(new Date()));
  });

  it("rejects requests without a token", async () => {
    const res = await call("GET", "/api/services");
    expect(res.status).toBe(401);
  });

  it("rejects a wrong password", async () => {
    const res = await call("POST", "/api/auth/login", { email: "admin@barberbot.demo", password: "nope" });
    expect(res.status).toBe(401);
  });

  it("seeds the expected amounts of data", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const services = await call("GET", "/api/services", undefined, token);
    const barbers = await call("GET", "/api/barbers", undefined, token);
    const faq = await call("GET", "/api/faq", undefined, token);
    const conversations = await call("GET", "/api/conversations", undefined, token);
    const waiting = await call("GET", "/api/conversations?status=human", undefined, token);
    expect(services.body).toHaveLength(5);
    expect(barbers.body).toHaveLength(3);
    expect(faq.body).toHaveLength(8);
    expect(conversations.body).toHaveLength(10);
    expect(waiting.body).toHaveLength(2);
    const bookings = (await call("GET", "/api/bookings", undefined, token)).body as Booking[];
    expect(bookings.length).toBeGreaterThanOrEqual(26);
    expect(bookings.length).toBeLessThanOrEqual(34);
    const customers = await call("GET", "/api/customers", undefined, token);
    expect(customers.body).toHaveLength(13); // 12 seeded + the Simulator's customer
    const stats = (await call("GET", "/api/stats/overview", undefined, token)).body as StatsOverview;
    expect(stats.waitingForHuman).toHaveLength(2);
  });

  it("seeds home service bookings near the shop", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const all = (await call("GET", "/api/bookings", undefined, token)).body as Booking[];
    const homes = all.filter((b) => b.visitType === "home");
    expect(homes.length).toBeGreaterThanOrEqual(3);
    expect(homes.every((b) => b.address && b.location && b.location.lat < -6 && b.location.lng > 106)).toBe(true);
  });

  it("books a home visit through the simulator", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const send = async (text: string) => {
      const res = await call("POST", "/api/simulator/messages", { text }, token);
      return (res.body as { replies: { text: string }[] }).replies.map((r) => r.text).join(" ");
    };
    await send("Book a haircut at my place tomorrow");
    const offerText = await send("Jl. Cempaka Putih No. 4, Bangka");
    const offered = /(\d{1,2}:\d{2})/.exec(offerText)?.[1];
    if (!offered) throw new Error(`No offered time in the bot reply: ${offerText}`);
    const before = ((await call("GET", "/api/bookings?status=pending", undefined, token)).body as Booking[]).length;

    const confirmText = await send(offered);
    expect(confirmText).toMatch(/confirm|Konfirmasi/);
    await send("yes");

    const bookings = (await call("GET", "/api/bookings?status=pending", undefined, token)).body as Booking[];
    expect(bookings.length).toBe(before + 1);
    const home = bookings.find((b) => b.address === "Jl. Cempaka Putih No. 4, Bangka");
    expect(home?.visitType).toBe("home");
    expect(home?.location).toBeTruthy();
  });

  it("returns revenue stats for a date range", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const today = shopToday();
    const services = (await call("GET", "/api/services", undefined, token)).body as { id: string; priceIdr: number }[];
    const priceOf = (id: string): number => services.find((s) => s.id === id)?.priceIdr ?? 0;
    const bookings = ((await call("GET", "/api/bookings", undefined, token)).body as Booking[]).filter((b) => {
      const d = toShopParts(b.startAt).date;
      return d >= today && d <= addDays(today, 6);
    });
    const res = await call("GET", `/api/stats/revenue?from=${today}&to=${addDays(today, 6)}`, undefined, token);
    expect(res.status).toBe(200);
    const stats = res.body as RevenueStats;
    const completed = bookings.filter((b) => b.status === "completed");
    const cancelled = bookings.filter((b) => b.status === "cancelled");
    expect(stats.bookingsCompleted).toBe(completed.length);
    expect(stats.totalRevenueIdr).toBe(completed.reduce((sum, b) => sum + priceOf(b.serviceId), 0));
    expect(stats.byBarber.reduce((sum, s) => sum + s.revenueIdr, 0)).toBe(stats.totalRevenueIdr);
    expect(stats.byService.reduce((sum, s) => sum + s.count, 0)).toBe(completed.length);
    expect(stats.cancelRate).toBe(completed.length + cancelled.length === 0 ? 0 : cancelled.length / (completed.length + cancelled.length));
  });

  it("validates the revenue range", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    expect((await call("GET", "/api/stats/revenue", undefined, token)).status).toBe(400);
    expect((await call("GET", `/api/stats/revenue?from=${addDays(shopToday(), 6)}&to=${shopToday()}`, undefined, token)).status).toBe(400);
  });

  it("seeds one demo closure next week", () => {
    const db = createSeed(new Date());
    expect(db.closures).toHaveLength(1);
    expect(db.closures[0]?.reason).toBe("Shop renovation");
    expect(db.closures[0]?.barberId).toBeUndefined(); // whole shop
  });

  it("does not seed bookings on a closure day", () => {
    const db = createSeed(new Date());
    const closed = new Set(db.closures.flatMap((c) => {
      const days: string[] = [];
      for (let d = c.fromDate; d <= c.toDate; d = addDays(d, 1)) days.push(d);
      return days;
    }));
    const bad = db.bookings.filter((b) => closed.has(toShopParts(b.startAt).date));
    expect(bad).toEqual([]);
  });

  it("manages closures", async () => {
    const admin = await login("admin@barberbot.demo", "admin123");
    const staff = await login("staff@barberbot.demo", "staff123");
    const created = await call("POST", "/api/closures", { fromDate: "2030-06-01", toDate: "2030-06-02", reason: "Holiday" }, admin);
    expect(created.status).toBe(201);
    const createdId = (created.body as { id: string }).id;
    expect(createdId).toMatch(/^cls_/);
    expect((await call("POST", "/api/closures", { fromDate: "2030-06-01", toDate: "2030-06-02" }, staff)).status).toBe(403);
    expect((await call("POST", "/api/closures", { fromDate: "2030-06-02", toDate: "2030-06-01" }, admin)).status).toBe(400);
    const list = (await call("GET", "/api/closures", undefined, admin)).body as { id: string }[];
    expect(list.some((c) => c.id === createdId)).toBe(true);
    expect((await call("DELETE", `/api/closures/${createdId}`, undefined, admin)).status).toBe(204);
    expect((await call("DELETE", "/api/closures/cls_none", undefined, admin)).status).toBe(404);
  });

  it("forbids staff from managing services, but allows FAQ edits", async () => {
    const token = await login("staff@barberbot.demo", "staff123");
    const service = await call(
      "POST",
      "/api/services",
      { name: "Colour", durationMinutes: 90, priceIdr: 250_000, active: true },
      token,
    );
    expect(service.status).toBe(403);
    const faq = await call(
      "POST",
      "/api/faq",
      { question: "Do you have wifi?", answer: "Yes, ask at the counter.", keywords: ["wifi"] },
      token,
    );
    expect(faq.status).toBe(201);
  });

  it("returns field errors for invalid input", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const res = await call("POST", "/api/services", { name: "", durationMinutes: 7, priceIdr: -1, active: true }, token);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "VALIDATION", fieldErrors: { name: expect.any(String), priceIdr: expect.any(String) } });
  });

  it("refuses a double booking with 409", async () => {
    const token = await login("staff@barberbot.demo", "staff123");
    const barbers = (await call("GET", "/api/barbers", undefined, token)).body as Barber[];
    // Find a day next week when the first barber works.
    const barber = barbers[0] as Barber;
    let date = addDays(shopToday(), 7);
    while (!barber.hours[weekdayOf(date)]?.open) date = addDays(date, 1);
    const day = barber.hours[weekdayOf(date)];
    const startAt = shopDateTimeToIso(date, day?.start ?? "10:00");

    // Clear that barber's day first so the test does not depend on random seed bookings.
    const existing = (await call("GET", `/api/bookings?from=${date}&to=${date}&barberId=${barber.id}`, undefined, token))
      .body as Booking[];
    for (const b of existing) {
      if (b.status === "pending" || b.status === "confirmed") {
        await call("POST", `/api/bookings/${b.id}/status`, { status: "cancelled" }, token);
      }
    }

    const input = { customerId: "cus_01", serviceId: "svc_haircut", barberId: barber.id, startAt };
    const first = await call("POST", "/api/bookings", input, token);
    expect(first.status).toBe(201);
    const second = await call("POST", "/api/bookings", { ...input, customerId: "cus_02" }, token);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ code: "CONFLICT" });
  });

  it("blocks staff replies when the customer wrote more than 24 hours ago", async () => {
    const token = await login("staff@barberbot.demo", "staff123");
    // cnv_05 is the seeded conversation whose last customer message is 30 hours old.
    await call("POST", "/api/conversations/cnv_05/takeover", undefined, token);
    const res = await call("POST", "/api/conversations/cnv_05/messages", { text: "Halo Kak!" }, token);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: "WINDOW_EXPIRED" });
  });

  it("creates a walk-in customer without a phone", async () => {
    const token = await login("staff@barberbot.demo", "staff123");
    const res = await call("POST", "/api/customers", { name: "Budi Santoso" }, token);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Budi Santoso", phone: "" });
    expect((res.body as { id: string }).id).toMatch(/^cus_/);
  });

  it("rejects POST /customers without a token", async () => {
    const res = await call("POST", "/api/customers", { name: "Budi Santoso" });
    expect(res.status).toBe(401);
  });

  it("validates POST /customers", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const res = await call("POST", "/api/customers", { name: "" }, token);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "VALIDATION", fieldErrors: { name: expect.any(String) } });
  });

  it("filters bookings by customerId, returning [] for an unknown id", async () => {
    const token = await login("admin@barberbot.demo", "admin123");
    const customers = (await call("GET", "/api/customers", undefined, token)).body as { id: string }[];
    const all = (await call("GET", "/api/bookings", undefined, token)).body as Booking[];
    const customerId = customers.find((c) => all.some((b) => b.customerId === c.id))?.id ?? "";
    expect(customerId).not.toBe("");
    const bookings = (await call("GET", `/api/bookings?customerId=${customerId}`, undefined, token)).body as Booking[];
    expect(bookings.length).toBeGreaterThan(0);
    expect(bookings.every((b) => b.customerId === customerId)).toBe(true);
    const none = await call("GET", "/api/bookings?customerId=cus_none", undefined, token);
    expect(none.body).toEqual([]);
  });
});
