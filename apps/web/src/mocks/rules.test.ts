import type { Barber, Booking, Service, WeeklyHours } from "@barberbot/shared";
import { describe, expect, it } from "vitest";
import { shopDateTimeToIso } from "@/lib/time";
import { availableSlots, canTransition, checkSlot, type SlotContext } from "./rules";

// 2026-11-16 is a Monday; 2026-11-22 is a Sunday.
const MONDAY = "2026-11-16";
const SUNDAY = "2026-11-22";
const NOW = new Date(shopDateTimeToIso("2026-11-12", "08:00"));

const allWeek = (start: string, end: string, closed: number[] = []): WeeklyHours =>
  ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: !closed.includes(weekday), start, end }));

const haircut: Service = { id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true };
const raka: Barber = { id: "brb_raka", name: "Raka", hours: allWeek("10:00", "18:00", [6]) };
const dimas: Barber = { id: "brb_dimas", name: "Dimas", hours: allWeek("12:00", "20:00") };
const shop = allWeek("09:00", "21:00");

const booking = (overrides: Partial<Booking>): Booking => ({
  id: "bkg_1",
  customerId: "cus_1",
  serviceId: haircut.id,
  barberId: raka.id,
  startAt: shopDateTimeToIso(MONDAY, "11:00"),
  endAt: shopDateTimeToIso(MONDAY, "11:45"),
  status: "confirmed",
  createdAt: NOW.toISOString(),
  ...overrides,
});

const ctx = (overrides: Partial<SlotContext> = {}): SlotContext => ({
  service: haircut,
  barber: raka,
  openingHours: shop,
  bookings: [booking({})],
  now: NOW,
  ...overrides,
});

describe("checkSlot: double booking", () => {
  it("rejects a slot that overlaps the same barber's booking", () => {
    const error = checkSlot(shopDateTimeToIso(MONDAY, "11:30"), ctx());
    expect(error?.code).toBe("CONFLICT");
    expect(error?.message).toContain("Raka already has a booking from 11:00–11:45");
  });

  it("rejects a slot that starts before and runs into a booking", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "10:30"), ctx())?.code).toBe("CONFLICT");
  });

  it("allows a slot that starts exactly when the previous one ends", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "11:45"), ctx())).toBeNull();
  });

  it("allows a slot that ends exactly when the next one starts", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "10:15"), ctx())).toBeNull();
  });

  it("allows the same time with a different barber", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:00"), ctx({ barber: dimas }))).toBeNull();
  });

  it("ignores cancelled bookings", () => {
    const bookings = [booking({ status: "cancelled" })];
    expect(checkSlot(shopDateTimeToIso(MONDAY, "11:00"), ctx({ bookings }))).toBeNull();
  });

  it("does not conflict with the booking being edited", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "11:15"), ctx({ excludeBookingId: "bkg_1" }))).toBeNull();
  });
});

describe("checkSlot: closures", () => {
  const shopClosure = { id: "cls_1", fromDate: MONDAY, toDate: MONDAY, reason: "Shop renovation", createdAt: NOW.toISOString() };
  const rakaClosure = { id: "cls_2", fromDate: MONDAY, toDate: MONDAY, barberId: raka.id, reason: "Leave", createdAt: NOW.toISOString() };
  const closures = [shopClosure, rakaClosure];

  it("rejects a slot on a shop-wide closure day with the reason", () => {
    const error = checkSlot(shopDateTimeToIso(MONDAY, "11:00"), ctx({ closures: [shopClosure] }));
    expect(error?.code).toBe("OUTSIDE_HOURS");
    expect(error?.message).toContain("Shop renovation");
  });

  it("rejects only the closed barber on a barber-specific closure", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "11:00"), ctx({ closures: [rakaClosure] }))?.code).toBe("OUTSIDE_HOURS");
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:00"), ctx({ barber: dimas, closures: [rakaClosure] }))).toBeNull();
  });

  it("keeps booking outside the closure range", () => {
    expect(checkSlot(shopDateTimeToIso("2026-11-17", "11:00"), ctx({ closures }))).toBeNull();
  });
});

describe("checkSlot: hours", () => {
  it("rejects a slot when the shop is closed that day", () => {
    const closedMonday = allWeek("09:00", "21:00", [0]);
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:00"), ctx({ openingHours: closedMonday }))?.code).toBe(
      "OUTSIDE_HOURS",
    );
  });

  it("rejects a slot that ends after the barber's working hours", () => {
    const error = checkSlot(shopDateTimeToIso(MONDAY, "17:30"), ctx());
    expect(error?.code).toBe("OUTSIDE_HOURS");
    expect(error?.message).toContain("Raka works 10:00–18:00");
  });

  it("accepts a slot that ends exactly at closing time", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "17:15"), ctx())).toBeNull();
  });

  it("rejects a slot before the barber starts, even if the shop is open", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "09:00"), ctx())?.code).toBe("OUTSIDE_HOURS");
  });

  it("rejects a day the barber does not work", () => {
    const error = checkSlot(shopDateTimeToIso(SUNDAY, "12:00"), ctx());
    expect(error?.message).toBe("Raka does not work on Sunday.");
  });

  it("rejects a slot outside opening hours even when the barber works", () => {
    const shortDay = allWeek("13:00", "21:00");
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:00"), ctx({ barber: dimas, openingHours: shortDay }))?.code).toBe(
      "OUTSIDE_HOURS",
    );
  });
});

describe("checkSlot: time rules", () => {
  it("rejects a start time in the past", () => {
    expect(checkSlot(shopDateTimeToIso("2026-11-11", "12:00"), ctx({ bookings: [] }))?.code).toBe("IN_PAST");
  });

  it("allows the past when told to (seed data, unchanged edits)", () => {
    expect(checkSlot(shopDateTimeToIso("2026-11-11", "12:00"), ctx({ bookings: [], allowPast: true }))).toBeNull();
  });

  it("rejects a start time off the 15-minute step", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:10"), ctx())?.code).toBe("VALIDATION");
  });
});

describe("availableSlots", () => {
  it("lists only free, in-hours slots in 15-minute steps", () => {
    const slots = availableSlots(MONDAY, {
      service: haircut,
      barbers: [raka],
      openingHours: shop,
      bookings: [booking({})],
      now: NOW,
    });
    const times = slots.map((s) => s.startAt);
    expect(times[0]).toBe(shopDateTimeToIso(MONDAY, "10:00"));
    expect(times).toContain(shopDateTimeToIso(MONDAY, "10:15"));
    expect(times).not.toContain(shopDateTimeToIso(MONDAY, "10:30"));
    expect(times).not.toContain(shopDateTimeToIso(MONDAY, "11:30"));
    expect(times).toContain(shopDateTimeToIso(MONDAY, "11:45"));
    expect(times[times.length - 1]).toBe(shopDateTimeToIso(MONDAY, "17:15"));
  });
});

describe("canTransition", () => {
  it("follows the booking lifecycle", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "completed")).toBe(true);
    expect(canTransition("pending", "completed")).toBe(false);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
    expect(canTransition("completed", "cancelled")).toBe(false);
  });
});
