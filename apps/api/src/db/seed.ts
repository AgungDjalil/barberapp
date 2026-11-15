import { count } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { hashPassword } from "../auth/password.js";
import { users } from "./schema.js";
import type * as schema from "./schema.js";
import { newId } from "./ids.js";

export async function seed(db: BetterSQLite3Database<typeof schema>) {
  const existing = db.select({ count: count() }).from(users).get();
  if (existing !== undefined && existing.count > 0) {
    return;
  }

  await db.insert(users).values([
    {
      id: newId("user"),
      email: "admin@barberbot.demo",
      name: "Admin Demo",
      role: "admin",
      passwordHash: await hashPassword("admin123"),
    },
    {
      id: newId("user"),
      email: "staff@barberbot.demo",
      name: "Staff Demo",
      role: "staff",
      passwordHash: await hashPassword("staff123"),
    },
  ]);
}
