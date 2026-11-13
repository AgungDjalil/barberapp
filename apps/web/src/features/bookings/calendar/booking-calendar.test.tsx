import type { Barber, Booking, Customer, Service, WeeklyHours } from "@barberbot/shared";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/api/client";
import { shopDateTimeToIso } from "@/lib/time";
import type { BookingFilters } from "../filters";
import { useBookingRefs } from "../use-booking-refs";
import { BookingCalendar, type NewBookingDraft } from "./booking-calendar";
import { PX_PER_MINUTE } from "./layout";
import { useMoveBooking } from "./use-move-booking";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const DATE = "2030-01-07"; // a Monday
const week: WeeklyHours = ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({ weekday, open: true, start: "10:00", end: "18:00" }));
const barbers: Barber[] = [
  { id: "brb_raka", name: "Raka Pratama", hours: week },
  { id: "brb_dimas", name: "Dimas Saputra", hours: week.map((d) => ({ ...d, start: "12:00" })) },
];
const services: Service[] = [{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }];
const customers: Customer[] = [{ id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2029-01-01T00:00:00.000Z" }];
const booking: Booking = {
  id: "bkg_1",
  customerId: "cus_1",
  serviceId: "svc_cut",
  barberId: "brb_raka",
  startAt: shopDateTimeToIso(DATE, "11:00"),
  endAt: shopDateTimeToIso(DATE, "11:45"),
  status: "confirmed",
  createdAt: "2029-12-01T00:00:00.000Z",
};
const filters: BookingFilters = { view: "calendar", cal: "day", range: "this-week", date: DATE, barberId: "", status: "" };

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function Harness({ onNew, onSelect }: { onNew: (d: NewBookingDraft) => void; onSelect: (b: Booking) => void }) {
  const query = useQuery({ queryKey: ["bookings"], queryFn: () => api.bookings.list() });
  const refs = useBookingRefs();
  return <BookingCalendar filters={filters} query={query} refs={refs} onChange={vi.fn()} onNew={onNew} onSelect={onSelect} />;
}

describe("BookingCalendar (day view)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    vi.spyOn(api.services, "list").mockResolvedValue(services);
    vi.spyOn(api.customers, "list").mockResolvedValue(customers);
    vi.spyOn(api.openingHours, "get").mockResolvedValue(week);
    vi.spyOn(api.closures, "list").mockResolvedValue([]);
    vi.spyOn(api.bookings, "list").mockResolvedValue([booking]);
  });

  it("shows one column per barber and the booking as a block", async () => {
    render(<Harness onNew={vi.fn()} onSelect={vi.fn()} />, { wrapper });
    expect(await screen.findByRole("group", { name: /^Raka Pratama/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /^Dimas Saputra/ })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /11:00–11:45, Andi Wijaya, Haircut with Raka/ })).toBeInTheDocument();
  });

  it("opens details when a booking is clicked", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<Harness onNew={vi.fn()} onSelect={onSelect} />, { wrapper });
    await user.click(await screen.findByRole("button", { name: /Andi Wijaya/ }));
    expect(onSelect).toHaveBeenCalledWith(booking);
  });

  it("opens details on a quick tap with a finger", async () => {
    const onSelect = vi.fn();
    render(<Harness onNew={vi.fn()} onSelect={onSelect} />, { wrapper });
    const block = await screen.findByRole("button", { name: /Andi Wijaya/ });
    fireEvent.pointerDown(block, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(block, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.click(block);
    expect(onSelect).toHaveBeenCalledWith(booking);
  });

  it("lets a finger swipe over a booking scroll instead of dragging it", async () => {
    render(<Harness onNew={vi.fn()} onSelect={vi.fn()} />, { wrapper });
    const block = await screen.findByRole("button", { name: /Andi Wijaya/ });
    expect(block).not.toHaveClass("touch-none");
    const capture = vi.spyOn(block, "setPointerCapture");
    vi.useFakeTimers();
    try {
      fireEvent.pointerDown(block, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(block, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 60 });
      vi.advanceTimersByTime(1000);
      expect(block).not.toHaveClass("opacity-40");
      expect(capture).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts a new booking from an empty slot with date, time and barber filled in", async () => {
    const onNew = vi.fn();
    render(<Harness onNew={onNew} onSelect={vi.fn()} />, { wrapper });
    const dimas = await screen.findByRole("group", { name: /^Dimas Saputra/ });
    // jsdom puts every element at 0,0, so clientY is the offset from the grid top (10:00).
    fireEvent.click(dimas, { clientY: 4 * 60 * PX_PER_MINUTE + 5 });
    expect(onNew).toHaveBeenCalledWith({ date: DATE, time: "14:00", barberId: "brb_dimas" });
  });

  it("ignores clicks on time the barber doesn't work", async () => {
    const onNew = vi.fn();
    render(<Harness onNew={onNew} onSelect={vi.fn()} />, { wrapper });
    const dimas = await screen.findByRole("group", { name: /^Dimas Saputra/ });
    fireEvent.click(dimas, { clientY: 30 * PX_PER_MINUTE }); // 10:30, Dimas starts at 12:00
    expect(onNew).not.toHaveBeenCalled();
  });

  it("marks home visits with the address and leaves shop visits unmarked", async () => {
    const home: Booking = {
      ...booking,
      id: "bkg_2",
      startAt: shopDateTimeToIso(DATE, "13:00"),
      endAt: shopDateTimeToIso(DATE, "13:45"),
      visitType: "home",
      address: "Jl. Melati XII No. 8",
      location: { lat: -6.27, lng: 106.82 },
    };
    vi.spyOn(api.bookings, "list").mockResolvedValue([booking, home]);
    render(<Harness onNew={vi.fn()} onSelect={vi.fn()} />, { wrapper });
    expect(await screen.findByRole("button", { name: /13:00–13:45, Andi Wijaya.*home visit at Jl\. Melati XII No\. 8/ })).toBeInTheDocument();
    const shopBlock = screen.getByRole("button", { name: /11:00–11:45, Andi Wijaya/ });
    expect(shopBlock.getAttribute("aria-label")).not.toMatch(/home visit/);
  });
});

describe("useMoveBooking", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("shows the move at once and puts the booking back when the API refuses", async () => {
    let reject: (e: unknown) => void = () => undefined;
    const update = vi.spyOn(api.bookings, "update").mockImplementation(
      () =>
        new Promise((_resolve, rej) => {
          reject = rej;
        }),
    );
    const { result } = renderHook(() => useMoveBooking(), { wrapper });
    const newStart = shopDateTimeToIso(DATE, "13:00");

    act(() => result.current.move(booking, { startAt: newStart, barberId: "brb_dimas" }));
    expect(result.current.apply([booking])[0]).toMatchObject({ startAt: newStart, barberId: "brb_dimas" });
    expect(result.current.movingIds.has("bkg_1")).toBe(true);

    await waitFor(() => expect(update).toHaveBeenCalledWith("bkg_1", { startAt: newStart, barberId: "brb_dimas" }));
    const message = "Dimas Saputra already has a booking from 13:00–13:30. Pick another time or barber.";
    await act(async () => reject(new ApiError(409, "CONFLICT", message)));

    await waitFor(() => expect(result.current.movingIds.has("bkg_1")).toBe(false));
    expect(result.current.apply([booking])[0]).toEqual(booking);
    expect(toast.error).toHaveBeenCalledWith(message);
  });
});
