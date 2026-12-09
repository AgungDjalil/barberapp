import type { Customer } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { CommandPalette } from "./command-palette";

const customers: Customer[] = [
  { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" },
];

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPalette(onOpenChange = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CommandPalette open onOpenChange={onOpenChange} />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onOpenChange;
}

describe("CommandPalette", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.customers, "list").mockResolvedValue(customers);
  });

  it("filters pages as you type and opens the highlighted one with Enter", async () => {
    const user = userEvent.setup();
    const onOpenChange = renderPalette();
    await user.type(screen.getByRole("combobox"), "book");
    expect(screen.getAllByRole("option")[0]).toHaveTextContent("Bookings");
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/bookings");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("finds customers after two characters and opens their page", async () => {
    const user = userEvent.setup();
    renderPalette();
    await user.type(screen.getByRole("combobox"), "an");
    await user.click(await screen.findByRole("option", { name: /Andi Wijaya/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/customers/cus_1");
  });

  it("says so when nothing matches", async () => {
    const user = userEvent.setup();
    vi.spyOn(api.customers, "list").mockResolvedValue([]);
    renderPalette();
    await user.type(screen.getByRole("combobox"), "zzzz");
    expect(await screen.findByText("Nothing found.")).toBeInTheDocument();
  });
});
