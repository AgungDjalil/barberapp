import type { Barber, RevenueStats, Service } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { addDays, shopToday, startOfShopWeek } from "@/lib/time";
import { ReportsPage } from "./reports-page";

const barbers: Barber[] = [
  { id: "brb_raka", name: "Raka Pratama", hours: [] },
  { id: "brb_dimas", name: "Dimas Saputra", hours: [] },
];
const services: Service[] = [{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }];
const stats: RevenueStats = {
  from: "2026-11-09",
  to: "2026-11-15",
  totalRevenueIdr: 300_000,
  bookingsCompleted: 4,
  bookingsCancelled: 1,
  cancelRate: 0.2,
  byBarber: [
    { id: "brb_raka", revenueIdr: 200_000, count: 2 },
    { id: "brb_dimas", revenueIdr: 100_000, count: 2 },
  ],
  byService: [{ id: "svc_cut", revenueIdr: 300_000, count: 4 }],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReportsPage />
    </QueryClientProvider>,
  );
}

describe("ReportsPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    vi.spyOn(api.services, "list").mockResolvedValue(services);
  });

  it("shows the totals, cancel rate and revenue bars", async () => {
    const revenue = vi.spyOn(api.stats, "revenue").mockResolvedValue(stats);
    renderPage();
    // Intl renders "Rp" with a narrow no-break space (U+202F), which \s does not match.
    expect((await screen.findAllByText(/Rp.*300\.000/u)).length).toBeGreaterThan(0);
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("Raka Pratama")).toBeInTheDocument();
    expect(screen.getByText("Haircut")).toBeInTheDocument();
    expect(screen.getByTestId("bar-brb_raka")).toHaveStyle({ width: "100%" });
    expect(screen.getByTestId("bar-brb_dimas")).toHaveStyle({ width: "50%" });
    expect(revenue).toHaveBeenCalledWith({ from: expect.any(String), to: expect.any(String) });
  });

  it("moves to the previous and next week", async () => {
    vi.spyOn(api.stats, "revenue").mockResolvedValue(stats);
    const monday = startOfShopWeek(shopToday());
    renderPage();
    await screen.findByText("4");
    const lastCall = () => {
      const calls = (api.stats.revenue as ReturnType<typeof vi.fn>).mock.calls as [Parameters<typeof api.stats.revenue>[0]][];
      return calls[calls.length - 1]?.[0];
    };
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await vi.waitFor(() => expect(lastCall()).toMatchObject({ from: addDays(monday, 7) }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    await vi.waitFor(() => expect(lastCall()).toMatchObject({ from: monday }));
  });

  it("shows the empty state when nothing completed or cancelled", async () => {
    vi.spyOn(api.stats, "revenue").mockResolvedValue({
      ...stats,
      totalRevenueIdr: 0,
      bookingsCompleted: 0,
      bookingsCancelled: 0,
      cancelRate: 0,
      byBarber: [],
      byService: [],
    });
    renderPage();
    expect(await screen.findByText("No completed bookings in this range.")).toBeInTheDocument();
  });
});
