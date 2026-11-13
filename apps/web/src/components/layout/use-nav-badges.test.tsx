import type { Booking, ConversationListItem, StatsOverview } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { useNavBadges } from "./use-nav-badges";

const listItem = (id: string): ConversationListItem => ({
  id,
  customerId: "cus_1",
  status: "human",
  lastCustomerMessageAt: "2026-11-13T01:00:00.000Z",
  lastMessagePreview: "hello",
  handedOffAt: "2026-11-13T01:30:00.000Z",
  createdAt: "2026-11-13T00:00:00.000Z",
  updatedAt: "2026-11-13T01:30:00.000Z",
  customer: { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" },
});
const pending: Booking = {
  id: "bkg_1",
  customerId: "cus_1",
  serviceId: "svc_cut",
  barberId: "brb_raka",
  startAt: "2030-01-07T04:00:00.000Z",
  endAt: "2030-01-07T04:45:00.000Z",
  status: "pending",
  createdAt: "2029-12-01T00:00:00.000Z",
};
const stats: StatsOverview = {
  bookingsToday: 1,
  bookingsThisWeek: 2,
  handoffRate: 0.1,
  waitingForHuman: [listItem("cv_1"), listItem("cv_2")],
};

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useNavBadges", () => {
  it("counts pending bookings and human chats", async () => {
    vi.spyOn(api.stats, "overview").mockResolvedValue(stats);
    vi.spyOn(api.bookings, "list").mockResolvedValue([pending]);
    const { result } = renderHook(() => useNavBadges(), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ pendingBookings: 1, waitingHuman: 2 }));
  });

  it("stays at zero when the queries fail", async () => {
    vi.spyOn(api.stats, "overview").mockRejectedValue(new Error("boom"));
    vi.spyOn(api.bookings, "list").mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useNavBadges(), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ pendingBookings: 0, waitingHuman: 0 }));
  });
});
