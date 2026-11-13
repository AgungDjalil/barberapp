import type { Customer } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { CustomersPage } from "./customers-page";

const customers: Customer[] = [
  { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" },
  { id: "cus_2", name: "Walk-in · 14 Nov 10:00", phone: "", createdAt: "2026-11-14T03:00:00.000Z" },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/customers"]}>
        <Routes>
          <Route path="/customers" element={<CustomersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CustomersPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders every customer, showing — for a missing phone", async () => {
    vi.spyOn(api.customers, "list").mockResolvedValue(customers);
    renderPage();
    expect(await screen.findByText("Andi Wijaya")).toBeInTheDocument();
    expect(screen.getByText("Walk-in · 14 Nov 10:00")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument(); // walk-in has no phone
  });

  it("shows the empty state when nothing matches the search", async () => {
    const user = userEvent.setup();
    const list = vi.spyOn(api.customers, "list").mockResolvedValue([]);
    renderPage();
    await screen.findByText("No customers found");
    await user.type(screen.getByLabelText("Search name or phone"), "andi");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ search: "andi" }));
  });
});
