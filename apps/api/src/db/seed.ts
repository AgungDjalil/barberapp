import { count } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { hashPassword } from "../auth/password.js";
import { openingHours, users } from "./schema.js";
import type * as schema from "./schema.js";
import { newId } from "./ids.js";

const DEFAULT_OPENING_HOURS: {
  weekday: number;
  open: boolean;
  start: string;
  end: string;
}[] = [
  { weekday: 0, open: true, start: "09:00", end: "21:00" },
  { weekday: 1, open: true, start: "09:00", end: "21:00" },
  { weekday: 2, open: true, start: "09:00", end: "21:00" },
  { weekday: 3, open: true, start: "09:00", end: "21:00" },
  { weekday: 4, open: true, start: "09:00", end: "21:00" },
  { weekday: 5, open: true, start: "09:00", end: "21:00" },
  { weekday: 6, open: false, start: "09:00", end: "17:00" },
];

async function seedUsers(db: BetterSQLite3Database<typeof schema>) {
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

async function seedOpeningHours(db: BetterSQLite3Database<typeof schema>) {
  const existing = db.select({ count: count() }).from(openingHours).get();
  if (existing !== undefined && existing.count > 0) {
    return;
  }

  await db.insert(openingHours).values(DEFAULT_OPENING_HOURS);
}

export async function seed(db: BetterSQLite3Database<typeof schema>) {
  await seedUsers(db);
  await seedOpeningHours(db);
}
