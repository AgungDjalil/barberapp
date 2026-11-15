import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { Role, User } from "@barberbot/shared";
import type * as schema from "../db/schema.js";
import { sessions, users } from "../db/schema.js";

export type AuthDb = BetterSQLite3Database<typeof schema>;

export async function issueToken(
  db: AuthDb,
  userId: string,
  ttlDays: number,
): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Date.now() + ttlDays * 24 * 60 * 60 * 1000,
  ).toISOString();

  db.insert(sessions).values({ token, userId, expiresAt }).run();

  return token;
}

export async function resolveUser(
  db: AuthDb,
  token: string | undefined,
): Promise<User | null> {
  if (token === undefined) {
    return null;
  }

  const row = db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.token, token))
    .get();

  if (row === undefined) {
    return null;
  }

  if (row.expiresAt <= new Date().toISOString()) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as Role,
  };
}

export async function revokeToken(
  db: AuthDb,
  token: string,
): Promise<void> {
  db.delete(sessions).where(eq(sessions.token, token)).run();
}
