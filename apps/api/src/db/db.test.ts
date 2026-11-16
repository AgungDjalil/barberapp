import { describe, expect, it, afterAll } from "vitest";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import { createDb } from "./db.js";
import { seed } from "./seed.js";
import { users } from "./schema.js";
import { verifyPassword } from "../auth/password.js";

describe("db", () => {
  const dbPath = path.join(tmpdir(), `barberbot-db-test-${Date.now()}.db`);
  const { db, sqlite } = createDb(dbPath);

  it("seeds demo users with verifiable passwords and is idempotent", async () => {
    await seed(db);

    const all = db.select().from(users).all();
    expect(all).toHaveLength(2);

    const admin = all.find((u) => u.email === "admin@barberbot.demo");
    const staff = all.find((u) => u.email === "staff@barberbot.demo");

    expect(admin).toBeDefined();
    expect(staff).toBeDefined();
    if (admin === undefined || staff === undefined) {
      throw new Error("seeded demo users missing");
    }
    expect(admin.role).toBe("admin");
    expect(staff.role).toBe("staff");

    await expect(
      verifyPassword("admin123", admin.passwordHash),
    ).resolves.toBe(true);
    await expect(
      verifyPassword("wrong", admin.passwordHash),
    ).resolves.toBe(false);

    await seed(db);
    expect(db.select().from(users).all()).toHaveLength(2);
  });

  afterAll(async () => {
    sqlite.close();
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(dbPath + suffix, { force: true });
    }
  });
});
