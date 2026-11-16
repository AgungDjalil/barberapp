import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../server.js";
import { faqEntries } from "../db/schema.js";
import { newId } from "../db/ids.js";
import type { FaqEntry, FaqInput } from "@barberbot/shared";

describe("faq routes", () => {
  let dbPath: string;
  const apps: FastifyInstance[] = [];

  beforeEach(() => {
    dbPath = path.join(tmpdir(), `barberbot-faq-test-${Date.now()}.db`);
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

  const validFaq: FaqInput = {
    question: "How much is a haircut?",
    answer: "A basic haircut costs Rp50.000.",
    keywords: ["price", "harga", "cut"],
  };

  it("POST /api/faq creates an entry as staff and preserves the keywords array", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "POST",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
      payload: validFaq,
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as FaqEntry;
    expect(body).toMatchObject(validFaq);
    expect(body.id).toEqual(expect.stringMatching(/^faq_/));
    expect(Object.keys(body)).toEqual(["id", "question", "answer", "keywords"]);
    expect(body.keywords).toEqual(["price", "harga", "cut"]);

    const row = app.db
      .select()
      .from(faqEntries)
      .where(eq(faqEntries.id, body.id))
      .get();
    expect(row).toBeDefined();
    expect(JSON.parse(row?.keywords ?? "")).toEqual([
      "price",
      "harga",
      "cut",
    ]);
  });

  it("GET /api/faq lists entries sorted by question with parsed keywords", async () => {
    const app = await makeApp();
    const token = await login(app, "admin@barberbot.demo", "admin123");

    await app.db.insert(faqEntries).values({
      id: newId("faq"),
      question: "Zebra question",
      answer: "Zebra answer",
      keywords: JSON.stringify(["zebra"]),
    });
    await app.db.insert(faqEntries).values({
      id: newId("faq"),
      question: "Alpha question",
      answer: "Alpha answer",
      keywords: JSON.stringify(["alpha", "first"]),
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as FaqEntry[];
    expect(body.map((e) => e.question)).toEqual([
      "Alpha question",
      "Zebra question",
    ]);
    expect(body[0]?.keywords).toEqual(["alpha", "first"]);
    expect(body[1]?.keywords).toEqual(["zebra"]);
  });

  it("PATCH /api/faq/:id updates one field only as staff", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const created = await app.inject({
      method: "POST",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
      payload: validFaq,
    });
    const faqId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "PATCH",
      url: `/api/faq/${faqId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { answer: "Now it costs Rp60.000." },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: faqId,
      question: "How much is a haircut?",
      answer: "Now it costs Rp60.000.",
      keywords: ["price", "harga", "cut"],
    });

    const row = app.db
      .select()
      .from(faqEntries)
      .where(eq(faqEntries.id, faqId))
      .get();
    expect(row?.answer).toBe("Now it costs Rp60.000.");
    expect(row?.question).toBe("How much is a haircut?");
  });

  it("PATCH /api/faq/:id with an empty body returns the unchanged entry", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const created = await app.inject({
      method: "POST",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
      payload: validFaq,
    });
    const faqId = (created.json() as { id: string }).id;

    const res = await app.inject({
      method: "PATCH",
      url: `/api/faq/${faqId}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: faqId,
      question: "How much is a haircut?",
      answer: "A basic haircut costs Rp50.000.",
      keywords: ["price", "harga", "cut"],
    });
  });

  it("PATCH /api/faq/:id returns 404 for a missing entry", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "PATCH",
      url: "/api/faq/faq_does-not-exist",
      headers: { authorization: `Bearer ${token}` },
      payload: { answer: "Updated answer." },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      code: "NOT_FOUND",
      message: "FAQ entry not found.",
    });
  });

  it("DELETE /api/faq/:id removes an entry as staff", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const created = await app.inject({
      method: "POST",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
      payload: validFaq,
    });
    const faqId = (created.json() as { id: string }).id;

    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/faq/${faqId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(deleted.statusCode).toBe(204);

    const remaining = app.db
      .select()
      .from(faqEntries)
      .where(eq(faqEntries.id, faqId))
      .get();
    expect(remaining).toBeUndefined();

    const list = await app.inject({
      method: "GET",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
    });
    expect((list.json() as { id: string }[]).some((e) => e.id === faqId)).toBe(
      false,
    );
  });

  it("DELETE /api/faq/:id returns 404 for a missing entry", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "DELETE",
      url: "/api/faq/faq_does-not-exist",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      code: "NOT_FOUND",
      message: "FAQ entry not found.",
    });
  });

  it("POST /api/faq rejects a too-short keyword with dotted fieldErrors", async () => {
    const app = await makeApp();
    const token = await login(app, "staff@barberbot.demo", "staff123");

    const res = await app.inject({
      method: "POST",
      url: "/api/faq",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        question: "How much is a haircut?",
        answer: "A basic haircut costs Rp50.000.",
        keywords: ["a", "price"],
      },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.code).toBe("VALIDATION");
    expect(Object.keys(body.fieldErrors)).toEqual(["keywords.0"]);
  });
});
