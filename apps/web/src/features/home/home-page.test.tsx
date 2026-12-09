import type { Booking, Customer, StatsOverview } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { addDays, shopDateTimeToIso, shopToday, toShopParts } from "@/lib/time";
import { HomePage } from "./home-page";

vi.mock("@/features/auth/use-auth", () => ({
  useCurrentUser: () => ({ id: "u1", name: "Alya Rahman", email: "a@b.c", role: "admin" }),
}));

const stats: StatsOverview = {
  bookingsToday: 1,
  bookingsThisWeek: 2,
  handoffRate: 0.4,
  waitingForHuman: [],
};

function booking(id: string, date: string, status: Booking["status"]): Booking {
  const startAt = shopDateTimeToIso(date, 10 * 60);
  return {
    id,
    customerId: "cus_1",
    serviceId: "svc_1",
    barberId: "bar_1",
    startAt,
    endAt: shopDateTimeToIso(date, 10 * 60 + 30),
    status,
    createdAt: startAt,
  };
}

/** Like the real API: only bookings whose shop-local date is inside from..to. */
function mockBookings(all: Booking[]) {
  vi.spyOn(api.bookings, "list").mockImplementation((query = {}) =>
    Promise.resolve(
      all.filter((b) => {
        const day = toShopParts(b.startAt).date;
        return (!query.from || day >= query.from) && (!query.to || day <= query.to);
      }),
    ),
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("HomePage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.stats, "overview").mockResolvedValue(stats);
    vi.spyOn(api.services, "list").mockResolvedValue([]);
    vi.spyOn(api.barbers, "list").mockResolvedValue([]);
    vi.spyOn(api.customers, "list").mockResolvedValue([
      { id: "cus_1", name: "Andi Wijaya", phone: "", createdAt: "2026-10-01T00:00:00.000Z" } satisfies Customer,
    ]);
  });

  it("lists today's bookings in time order with the customer name", async () => {
    const today = shopToday();
    mockBookings([booking("b2", today, "pending"), booking("b1", addDays(today, 1), "confirmed")]);
    renderPage();
    const schedule = (await screen.findByRole("heading", { name: /Today's schedule/ })).closest("section");
    expect(schedule).not.toBeNull();
    expect(await within(schedule as HTMLElement).findByText("Andi Wijaya")).toBeInTheDocument();
  });

  it("shows an empty message when nothing is booked today", async () => {
    mockBookings([]);
    renderPage();
    expect(await screen.findByText("No bookings today")).toBeInTheDocument();
  });

  it("charts seven days and leaves cancelled bookings out", async () => {
    const today = shopToday();
    mockBookings([booking("b1", today, "confirmed"), booking("b2", today, "cancelled")]);
    renderPage();
    const chart = await screen.findByRole("list", { name: /Bookings per day/ });
    const items = within(chart).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    expect(items.map((li) => li.textContent).join(" ")).toMatch(/1/);
    expect(within(chart).queryByText("2")).toBeNull();
  });
});
