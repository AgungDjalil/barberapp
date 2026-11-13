import { SHOP_GEO } from "@barberbot/shared";
import { describe, expect, it } from "vitest";
import { geocode } from "./geocode";

describe("geocode", () => {
  it("is deterministic and stays near the shop", () => {
    const a = geocode("Jl. Melati XII No. 8, Bangka");
    expect(a).toEqual(geocode("Jl. Melati XII No. 8, Bangka"));
    expect(Math.abs(a.lat - SHOP_GEO.lat)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(a.lng - SHOP_GEO.lng)).toBeLessThanOrEqual(0.03);
  });

  it("maps different addresses to different points", () => {
    expect(geocode("Jl. Melati XII No. 8")).not.toEqual(geocode("Jl. Kenanga Raya No. 21"));
  });
});
