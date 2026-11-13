import { describe, expect, it } from "vitest";
import { shopDateTimeToIso } from "@/lib/time";
import type { Barber, Booking, Customer, DayHours, Service, WeeklyHours } from "@barberbot/shared";
import type { MockDb } from "./db";
import { geocode } from "./geocode";
import { createBooking } from "./ops";
import { setDb } from "./store";

// 2026-11-16 is a Monday; "now" is the Thursday before it.
const MONDAY = "2026-11-16";
const NOW = new Date(shopDateTimeToIso("2026-11-12", "08:00"));

const allWeek = (start: string, end: string): WeeklyHours =>
  ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday): DayHours => ({ weekday, open: true, start, end }));

const haircut: Service = { id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true };
const raka: Barber = { id: "brb_raka", name: "Raka", hours: allWeek("10:00", "18:00") };
const andi: Customer = { id: "cus_1", name: "Andi", phone: "+6281234567801", createdAt: NOW.toISOString() };

function db(bookings: Booking[] = []): MockDb {
  return {
    version: 2,
    seededForWeek: MONDAY,
    users: [],
    services: [haircut],
    barbers: [raka],
    faq: [],
    openingHours: allWeek("09:00", "21:00"),
    customers: [andi],
    bookings,
    closures: [],
    conversations: [],
    messages: [],
    simulatorCustomerId: "cus_simulator",
  };
}

const slot = (time: string) => shopDateTimeToIso(MONDAY, time);

describe("createBooking visits", () => {
  it("creates a shop booking without visit fields", () => {
    const db1 = db();
    setDb(db1);
    const result = createBooking(db1, { customerId: andi.id, serviceId: haircut.id, barberId: raka.id, startAt: slot("11:00") }, { status: "pending", now: NOW });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.visitType).toBeUndefined();
      expect(result.value.address).toBeUndefined();
    }
  });

  it("a home visit blocks the barber's slot like a shop booking", () => {
    const db1 = db();
    setDb(db1);
    const first = createBooking(db1, { customerId: andi.id, serviceId: haircut.id, barberId: raka.id, startAt: slot("11:00") }, { status: "confirmed", now: NOW });
    expect(first.ok).toBe(true);
    const second = createBooking(
      db1,
      { customerId: andi.id, serviceId: haircut.id, barberId: raka.id, startAt: slot("11:30") },
      { status: "pending", now: NOW, visit: { address: "Jl. Kenanga Raya No. 21", location: geocode("Jl. Kenanga Raya No. 21") } },
    );
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("CONFLICT");
  });

  it("creates a home booking with the visit fields", () => {
    const db1 = db();
    setDb(db1);
    const result = createBooking(
      db1,
      { customerId: andi.id, serviceId: haircut.id, barberId: raka.id, startAt: slot("11:00") },
      { status: "pending", now: NOW, visit: { address: "Jl. Kenanga Raya No. 21", location: geocode("Jl. Kenanga Raya No. 21") } },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.visitType).toBe("home");
      expect(result.value.address).toBe("Jl. Kenanga Raya No. 21");
      expect(result.value.location).toEqual(geocode("Jl. Kenanga Raya No. 21"));
    }
  });
});
