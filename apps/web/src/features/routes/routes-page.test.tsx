import type { Barber, Booking } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { shopDateTimeToIso } from "@/lib/time";
import { RoutesPage } from "./routes-page";

const { createRouteMap, fakeMap, fetchRouteGeometry } = vi.hoisted(() => {
  const fakeMap = {
    addMarker: vi.fn(),
    addStraightSegments: vi.fn(),
    addPolyline: vi.fn(),
    fit: vi.fn(),
    destroy: vi.fn(),
  };
  return {
    fakeMap,
    createRouteMap: vi.fn(async () => fakeMap),
    fetchRouteGeometry: vi.fn(),
  };
});

vi.mock("@/lib/map", () => ({ createRouteMap }));
vi.mock("@/lib/osrm", () => ({ fetchRouteGeometry }));

const DATE = "2030-01-07"; // a Monday
const barbers: Barber[] = [{ id: "brb_raka", name: "Raka Pratama", hours: [] }];
const base = {
  id: "bkg_1",
  customerId: "cus_1",
  serviceId: "svc_cut",
  barberId: "brb_raka",
  status: "confirmed" as const,
  createdAt: "2029-12-01T00:00:00.000Z",
};
const homeAt10: Booking = { ...base, id: "bkg_2", startAt: shopDateTimeToIso(DATE, "10:00"), endAt: shopDateTimeToIso(DATE, "10:45"), visitType: "home", address: "Jl. Melati XII No. 8", location: { lat: -6.27, lng: 106.82 } };
const homeAt11: Booking = { ...base, id: "bkg_3", startAt: shopDateTimeToIso(DATE, "11:00"), endAt: shopDateTimeToIso(DATE, "11:45"), visitType: "home", address: "Jl. Kenanga Raya No. 21", location: { lat: -6.28, lng: 106.83 } };
const shopAt9: Booking = { ...base, startAt: shopDateTimeToIso(DATE, "09:00"), endAt: shopDateTimeToIso(DATE, "09:45") };

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RoutesPage />
    </QueryClientProvider>,
  );
}

describe("RoutesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchRouteGeometry.mockResolvedValue([{ lat: -6.27, lng: 106.82 }]);
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    vi.spyOn(api.services, "list").mockResolvedValue([{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }]);
    vi.spyOn(api.customers, "list").mockResolvedValue([{ id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2029-01-01T00:00:00.000Z" }]);
  });

  it("renders the visit list in visiting order and pins markers", async () => {
    vi.spyOn(api.bookings, "list").mockResolvedValue([homeAt11, shopAt9, homeAt10]);
    renderPage();
    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("10:00");
    expect(items[1]).toHaveTextContent("11:00");
    expect(await screen.findByText("Jl. Melati XII No. 8")).toBeInTheDocument();
    await waitFor(() => expect(createRouteMap).toHaveBeenCalled());
    await waitFor(() => expect(fakeMap.addMarker).toHaveBeenCalledTimes(2));
    expect(fakeMap.addPolyline).toHaveBeenCalled();
    expect(fakeMap.fit).toHaveBeenCalled();
  });

  it("falls back to straight segments when OSRM fails", async () => {
    fetchRouteGeometry.mockRejectedValue(new Error("offline"));
    vi.spyOn(api.bookings, "list").mockResolvedValue([homeAt10, homeAt11]);
    renderPage();
    await waitFor(() => expect(fakeMap.addMarker).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(fakeMap.addStraightSegments).toHaveBeenCalledTimes(1));
    expect(fakeMap.addPolyline).not.toHaveBeenCalled();
  });

  it("shows the empty state when the day has no home visits", async () => {
    vi.spyOn(api.bookings, "list").mockResolvedValue([shopAt9]);
    renderPage();
    expect(await screen.findByText("No home visits on this day.")).toBeInTheDocument();
    expect(createRouteMap).not.toHaveBeenCalled();
  });

  it("lets the user pick another barber and date", async () => {
    vi.spyOn(api.bookings, "list").mockResolvedValue([homeAt10]);
    renderPage();
    await screen.findByText("Jl. Melati XII No. 8");
    // jsdom rejects partial values on a date input, so set it in one change.
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2030-01-08" } });
    await waitFor(() => expect(api.bookings.list).toHaveBeenLastCalledWith({ from: "2030-01-08", to: "2030-01-08" }));
  });
});
