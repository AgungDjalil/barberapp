import { describe, expect, it, vi } from "vitest";
import { fetchRouteGeometry } from "./osrm";

describe("fetchRouteGeometry", () => {
  it("maps OSRM GeoJSON coordinates to GeoPoints", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ routes: [{ geometry: { coordinates: [[106.81, -6.26], [106.82, -6.27]] } }] }), { status: 200 }),
    );
    await expect(fetchRouteGeometry([{ lat: -6.26, lng: 106.81 }, { lat: -6.27, lng: 106.82 }])).resolves.toEqual([
      { lat: -6.26, lng: 106.81 },
      { lat: -6.27, lng: 106.82 },
    ]);
  });

  it("returns null when the service fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    await expect(fetchRouteGeometry([{ lat: -6.26, lng: 106.81 }, { lat: -6.27, lng: 106.82 }])).resolves.toBeNull();
  });

  it("returns null on a malformed body", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ routes: [] }), { status: 200 }));
    await expect(fetchRouteGeometry([{ lat: -6.26, lng: 106.81 }, { lat: -6.27, lng: 106.82 }])).resolves.toBeNull();
  });
});
