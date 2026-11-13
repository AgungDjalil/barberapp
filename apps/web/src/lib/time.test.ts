import { describe, expect, it } from "vitest";
import { endOfShopMonth, startOfShopMonth } from "./time";

describe("shop month", () => {
  it("gives the first and last calendar day of the month", () => {
    expect(startOfShopMonth("2026-11-13")).toBe("2026-11-01");
    expect(endOfShopMonth("2026-11-13")).toBe("2026-11-30");
    expect(endOfShopMonth("2026-12-05")).toBe("2026-12-31");
    expect(endOfShopMonth("2028-02-09")).toBe("2028-02-29"); // leap year
    expect(endOfShopMonth("2027-02-09")).toBe("2027-02-28");
  });
});
