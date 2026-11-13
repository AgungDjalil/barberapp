import type { Barber, Closure } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { ClosuresSection } from "./closures-section";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const barbers: Barber[] = [
  { id: "brb_raka", name: "Raka Pratama", hours: [] },
  { id: "brb_dimas", name: "Dimas Saputra", hours: [] },
];
const closure: Closure = {
  id: "cls_1",
  fromDate: "2030-06-01",
  toDate: "2030-06-02",
  reason: "Shop renovation",
  createdAt: "2029-05-01T00:00:00.000Z",
};

function renderSection(props: { canEdit?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ClosuresSection canEdit={props.canEdit ?? true} />
    </QueryClientProvider>,
  );
}

describe("ClosuresSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
  });

  it("lists the closure with its range, scope and reason", async () => {
    vi.spyOn(api.closures, "list").mockResolvedValue([closure]);
    renderSection();
    expect(await screen.findByText(/Shop renovation/)).toBeInTheDocument();
    expect(screen.getByText("Whole shop · Shop renovation")).toBeInTheDocument();
    expect(screen.getByText("Sat, 1 Jun 2030 – Sun, 2 Jun 2030")).toBeInTheDocument();
  });

  it("names the barber when the closure is barber-specific", async () => {
    vi.spyOn(api.closures, "list").mockResolvedValue([{ ...closure, toDate: closure.fromDate, barberId: "brb_raka" }]);
    renderSection();
    expect(await screen.findByText(/Raka Pratama/)).toBeInTheDocument();
  });

  it("deletes a closure after confirmation", async () => {
    const user = userEvent.setup();
    const remove = vi.spyOn(api.closures, "remove").mockResolvedValue(undefined);
    vi.spyOn(api.closures, "list").mockResolvedValue([closure]);
    renderSection();
    await user.click(await screen.findByRole("button", { name: "Delete closure" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("cls_1"));
  });

  it("shows a read-only note for staff", async () => {
    vi.spyOn(api.closures, "list").mockResolvedValue([]);
    renderSection({ canEdit: false });
    expect(await screen.findByText("Only admins can change special closures.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add closure" })).not.toBeInTheDocument();
  });
});
