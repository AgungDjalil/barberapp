import type { Barber, Booking, WeeklyHours } from "@barberbot/shared";
import { describe, expect, it } from "vitest";
import { shopDateTimeToIso } from "@/lib/time";
import { dayColumns, edgeScrollDelta, gridRange, layoutColumn, planMove, PX_PER_MINUTE, weekColumns, yToMinute } from "./layout";

const MONDAY = "2026-11-16";
const week = (closed: number[] = []): WeeklyHours =>
  ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: !closed.includes(weekday), start: "10:00", end: "21:00" }));

const booking = (id: string, start: string, end: string, barberId = "brb_a"): Booking => ({
  id,
  customerId: "cus_1",
  serviceId: "svc_1",
  barberId,
  startAt: shopDateTimeToIso(MONDAY, start),
  endAt: shopDateTimeToIso(MONDAY, end),
  status: "confirmed",
  createdAt: "2026-11-01T00:00:00.000Z",
});

const raka: Barber = {
  id: "brb_a",
  name: "Raka",
  hours: ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: weekday !== 6, start: "12:00", end: "19:00" })),
};

describe("gridRange", () => {
  it("rounds out to whole hours and skips closed days", () => {
    expect(gridRange([{ start: 9 * 60 + 30, end: 17 * 60 + 15 }, null, { start: 10 * 60, end: 21 * 60 }])).toEqual({
      start: 9 * 60,
      end: 21 * 60,
    });
    expect(gridRange([null, null])).toBeNull();
  });
});

describe("yToMinute", () => {
  const range = { start: 10 * 60, end: 21 * 60 };
  it("snaps down to 15 minutes", () => {
    expect(yToMinute(29 * PX_PER_MINUTE, range)).toBe(10 * 60 + 15);
    expect(yToMinute(60 * PX_PER_MINUTE, range)).toBe(11 * 60);
  });
  it("keeps the whole booking inside the grid", () => {
    expect(yToMinute(-50, range)).toBe(10 * 60);
    expect(yToMinute(100_000, range, 45)).toBe(21 * 60 - 45);
  });
});

describe("layoutColumn", () => {
  const range = { start: 10 * 60, end: 21 * 60 };
  it("places a booking by its start and duration", () => {
    const [placed] = layoutColumn([booking("a", "11:00", "11:45")], range);
    expect(placed?.top).toBeCloseTo(64);
    expect(placed?.height).toBeCloseTo(48);
    expect(placed?.lanes).toBe(1);
  });

  it("puts overlapping bookings side by side and reuses free lanes", () => {
    const placed = layoutColumn(
      [booking("a", "11:00", "12:00"), booking("b", "11:30", "12:15", "brb_b"), booking("c", "12:00", "12:30", "brb_c"), booking("d", "14:00", "14:30")],
      range,
    );
    const byId = Object.fromEntries(placed.map((p) => [p.booking.id, p]));
    expect(byId.a).toMatchObject({ lane: 0, lanes: 2 });
    expect(byId.b).toMatchObject({ lane: 1, lanes: 2 });
    expect(byId.c).toMatchObject({ lane: 0, lanes: 2 });
    expect(byId.d).toMatchObject({ lane: 0, lanes: 1 });
  });
});

describe("columns", () => {
  it("day view: one column per barber, bookable only inside both shop and barber hours", () => {
    const { columns, range } = dayColumns(MONDAY, [raka], week(), MONDAY);
    expect(range).toEqual({ start: 600, end: 1260 });
    expect(columns[0]).toMatchObject({ barberId: "brb_a", work: [{ start: 720, end: 1140 }], isToday: true });
  });

  it("day view: a barber's day off has no bookable time", () => {
    const { columns } = dayColumns("2026-11-22", [raka], week(), MONDAY);
    expect(columns[0]).toMatchObject({ sublabel: "Day off", work: [] });
  });

  it("week view: closed days are shaded and labelled", () => {
    const { columns, range } = weekColumns(MONDAY, week([6]), undefined, MONDAY);
    expect(columns).toHaveLength(7);
    expect(columns[0]?.label).toBe("Mon 16");
    expect(columns[6]).toMatchObject({ sublabel: "Closed", work: [] });
    expect(range).toEqual({ start: 600, end: 1260 });
  });
});

describe("planMove", () => {
  const b = booking("a", "11:00", "11:45");
  const [col] = dayColumns(MONDAY, [raka, { ...raka, id: "brb_b", name: "Budi" }], week(), MONDAY).columns;
  const budi = dayColumns(MONDAY, [{ ...raka, id: "brb_b", name: "Budi" }], week(), MONDAY).columns[0];

  it("returns null when nothing changes", () => {
    expect(col && planMove(b, col, 11 * 60)).toBeNull();
  });
  it("moves the time", () => {
    expect(col && planMove(b, col, 13 * 60)).toEqual({ startAt: shopDateTimeToIso(MONDAY, "13:00") });
  });
  it("moves to another barber in day view", () => {
    expect(budi && planMove(b, budi, 11 * 60)).toEqual({ startAt: b.startAt, barberId: "brb_b" });
  });
});

describe("dayColumns / weekColumns: closures", () => {
  const barbers = [raka];
  const shopClosure = { id: "cls_1", fromDate: MONDAY, toDate: MONDAY, reason: "Renovation", createdAt: "" };
  const rakaClosure = { id: "cls_2", fromDate: MONDAY, toDate: MONDAY, barberId: raka.id, createdAt: "" };
  const tuesday = "2026-11-17";

  it("empties the work ranges of a shop-wide closure day", () => {
    const { columns } = dayColumns(MONDAY, barbers, week(), MONDAY, [shopClosure]);
    expect(columns[0]?.work).toEqual([]);
  });

  it("empties only the closed barber's column in week view", () => {
    const { columns } = weekColumns(MONDAY, week(), raka, MONDAY, [rakaClosure]);
    const monday = columns.find((c) => c.date === MONDAY);
    const tuesdayColumn = columns.find((c) => c.date === tuesday);
    expect(monday?.work).toEqual([]);
    expect(tuesdayColumn?.work.length).toBeGreaterThan(0);
  });

  it("keeps work when the closure is for another barber", () => {
    const dimas: Barber = {
      id: "brb_b",
      name: "Dimas",
      hours: ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: true, start: "12:00", end: "19:00" })),
    };
    const { columns } = dayColumns(MONDAY, [dimas], week(), MONDAY, [rakaClosure]);
    expect(columns[0]?.work.length).toBeGreaterThan(0);
  });
});

describe("edgeScrollDelta", () => {
  const area = { left: 56, top: 50, right: 400, bottom: 600 };

  it("doesn't scroll away from the edges", () => {
    expect(edgeScrollDelta({ x: 200, y: 300 }, area)).toEqual({ dx: 0, dy: 0 });
  });

  it("scrolls back near the top and left, forward near the bottom and right", () => {
    expect(edgeScrollDelta({ x: 60, y: 60 }, area)).toEqual({ dx: -15, dy: -13 });
    expect(edgeScrollDelta({ x: 390, y: 590 }, area)).toEqual({ dx: 13, dy: 13 });
  });

  it("caps the speed at the edge and beyond it", () => {
    expect(edgeScrollDelta({ x: 0, y: 700 }, area)).toEqual({ dx: -16, dy: 16 });
  });
});
