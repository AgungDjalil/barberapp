/**
 * In-memory mock database, seeded on first load and saved to localStorage
 * after every change. The seed is rebuilt when a new shop week starts, so the
 * demo always shows bookings for this week and next.
 */
import { shopToday, startOfShopWeek } from "@/lib/time";
import type { MockDb } from "./db";
import { createSeed } from "./seed";

const STORAGE_KEY = "barberbot.mockdb.v1";

let db: MockDb | null = null;

function readStored(): MockDb | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockDb>;
    return parsed.version === 2 ? (parsed as MockDb) : null;
  } catch {
    return null;
  }
}

export function saveDb(): void {
  if (!db) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage full or blocked: keep working in memory for this tab.
  }
}

export function getDb(now: Date = new Date()): MockDb {
  if (db) return db;
  const stored = typeof window === "undefined" ? null : readStored();
  const currentWeek = startOfShopWeek(shopToday(now));
  if (stored && stored.seededForWeek === currentWeek) {
    db = stored;
  } else {
    db = createSeed(now);
    saveDb();
  }
  return db;
}

/** Replaces the database. Tests use this for a known state. */
export function setDb(next: MockDb): void {
  db = next;
}

/** Runs a change against the database, then persists it. */
export function mutate<T>(change: (state: MockDb) => T): T {
  const result = change(getDb());
  saveDb();
  return result;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}
