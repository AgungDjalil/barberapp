import type { Barber, Booking, Customer, Service } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/api/client";
import { shopDateTimeToIso } from "@/lib/time";
import { CustomerDetailPage } from "./customer-detail-page";

const customer: Customer = { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" };
const services: Service[] = [{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }];
const barbers: Barber[] = [{ id: "brb_raka", name: "Raka Pratama", hours: [] }];
const booking: Booking = {
  id: "bkg_1", customerId: "cus_1", serviceId: "svc_cut", barberId: "brb_raka",
  startAt: shopDateTimeToIso("2030-01-07", "11:00"), endAt: shopDateTimeToIso("2030-01-07", "11:45"),
  status: "confirmed", createdAt: "2029-12-01T00:00:00.000Z",
};

function renderPage(props: { id: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/customers/${props.id}`]}>
        <Routes>
          <Route path="/customers/:id" element={<CustomerDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CustomerDetailPage", () => {
  it("shows the customer and their bookings", async () => {
    vi.spyOn(api.customers, "get").mockResolvedValue(customer);
    vi.spyOn(api.bookings, "list").mockResolvedValue([booking]);
    vi.spyOn(api.services, "list").mockResolvedValue(services);
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    renderPage({ id: "cus_1" });
    expect(await screen.findByRole("heading", { name: "Andi Wijaya" })).toBeInTheDocument();
    expect(screen.getByText("+6281234567801")).toBeInTheDocument();
    expect(screen.getByText(/Haircut/)).toBeInTheDocument();
    expect(screen.getByText("Raka Pratama")).toBeInTheDocument();
  });

  it("shows 'No phone on record' for a walk-in customer", async () => {
    vi.spyOn(api.customers, "get").mockResolvedValue({ id: "cus_2", name: "Walk-in · Mon, 14 Nov 2026", phone: "", createdAt: "2026-11-14T03:00:00.000Z" });
    vi.spyOn(api.bookings, "list").mockResolvedValue([]);
    renderPage({ id: "cus_2" });
    expect(await screen.findByText("No phone on record")).toBeInTheDocument();
    expect(await screen.findByText("No bookings yet.")).toBeInTheDocument();
  });

  it("shows the API error when the customer is unknown", async () => {
    vi.spyOn(api.customers, "get").mockRejectedValue(new ApiError(404, "NOT_FOUND", "This customer no longer exists."));
    renderPage({ id: "cus_x" });
    expect(await screen.findByText(/no longer exists/)).toBeInTheDocument();
  });
});
