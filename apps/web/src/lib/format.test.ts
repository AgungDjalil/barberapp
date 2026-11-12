import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatDuration, formatIdr, formatTime, formatTimeRange } from "./format";
import { addDays, shopDateTimeToIso, startOfShopWeek, toShopParts } from "./time";

// Normalise the non-breaking spaces Intl puts in currency strings.
const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("formatIdr", () => {
  it("formats whole rupiah with dot thousands separators and no decimals", () => {
    expect(plain(formatIdr(75_000))).toBe("Rp 75.000");
    expect(plain(formatIdr(1_250_000))).toBe("Rp 1.250.000");
    expect(plain(formatIdr(0))).toBe("Rp 0");
  });
});

describe("date and time formatting in Asia/Jakarta", () => {
  // 03:30 UTC is 10:30 in Jakarta (UTC+7).
  const iso = "2026-11-12T03:30:00.000Z";

  it("shows Jakarta wall-clock time regardless of the viewer's timezone", () => {
    expect(formatTime(iso)).toBe("10:30");
  });

  it("rolls the date over at Jakarta midnight, not UTC midnight", () => {
    // 18:00 UTC on the 11th is 01:00 on the 12th in Jakarta.
    expect(formatDate("2026-11-11T18:00:00.000Z")).toBe("Thu, 12 Nov 2026");
  });

  it("combines date and time", () => {
    expect(formatDateTime(iso)).toBe("Thu, 12 Nov 2026, 10:30");
  });

  it("formats a range", () => {
    expect(formatTimeRange(iso, "2026-11-12T04:15:00.000Z")).toBe("10:30–11:15");
  });

  it("formats durations", () => {
    expect(formatDuration(30)).toBe("30 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(90)).toBe("1 h 30 min");
  });
});

describe("shop time helpers", () => {
  it("converts shop-local date and time to UTC", () => {
    expect(shopDateTimeToIso("2026-11-12", "10:30")).toBe("2026-11-12T03:30:00.000Z");
    expect(shopDateTimeToIso("2026-11-12", "00:30")).toBe("2026-11-11T17:30:00.000Z");
  });

  it("reads shop-local parts from a UTC instant", () => {
    expect(toShopParts("2026-11-11T17:30:00.000Z")).toEqual({ date: "2026-11-12", weekday: 3, minutes: 30 });
  });

  it("finds Monday of the shop week", () => {
    expect(startOfShopWeek("2026-11-12")).toBe("2026-11-09");
    expect(startOfShopWeek("2026-11-15")).toBe("2026-11-09");
    expect(startOfShopWeek("2026-11-16")).toBe("2026-11-16");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });
});
