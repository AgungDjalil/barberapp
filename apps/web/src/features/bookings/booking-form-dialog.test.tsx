import type { Barber, Booking, Customer, Service, WeeklyHours } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { ApiError, api } from "@/api/client";
import { shopDateTimeToIso } from "@/lib/time";
import { BookingFormDialog } from "./booking-form-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const week: WeeklyHours = ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({
  weekday,
  open: true,
  start: "10:00",
  end: "18:00",
}));
const services: Service[] = [{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }];
const barbers: Barber[] = [{ id: "brb_raka", name: "Raka Pratama", hours: week }];
const customers: Customer[] = [{ id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" }];
const DATE = "2030-01-07";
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

function renderDialog(props: { booking: Booking | null; onClose?: () => void }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const onClose = props.onClose ?? vi.fn();
  render(
    <QueryClientProvider client={client}>
      <BookingFormDialog booking={props.booking} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe("BookingFormDialog", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api.services, "list").mockResolvedValue(services);
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    vi.spyOn(api.customers, "list").mockResolvedValue(customers);
    vi.spyOn(api.openingHours, "get").mockResolvedValue(week);
    vi.spyOn(api.availability, "get").mockResolvedValue({
      date: DATE,
      serviceId: "svc_cut",
      slots: [{ barberId: "brb_raka", startAt: shopDateTimeToIso(DATE, "11:00"), endAt: shopDateTimeToIso(DATE, "11:45") }],
    });
  });

  it("shows validation messages when required fields are empty", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(api.bookings, "create");
    renderDialog({ booking: null });

    await screen.findByLabelText("Customer");
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(4));
    const messages = screen.getAllByRole("alert").map((el) => el.textContent);
    expect(messages).toEqual(expect.arrayContaining(["Pick a customer", "Pick a service", "Pick a barber", "Pick a time"]));
    expect(create).not.toHaveBeenCalled();
  });

  it("creates a booking from the picked values in shop time", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(api.bookings, "create").mockResolvedValue({ ...booking, id: "bkg_new" });
    const { onClose } = renderDialog({ booking: null });

    await user.click(await screen.findByRole("combobox", { name: "Customer" }));
    await user.click(await screen.findByRole("option", { name: /Andi Wijaya/ }));
    await user.click(screen.getByRole("combobox", { name: "Service" }));
    await user.click(await screen.findByRole("option", { name: /Haircut/ }));
    await user.click(screen.getByRole("combobox", { name: "Barber" }));
    await user.click(await screen.findByRole("option", { name: "Raka Pratama" }));
    await user.clear(screen.getByLabelText("Date"));
    await user.type(screen.getByLabelText("Date"), DATE);
    await waitFor(() => expect(screen.getByText(/1 free time/)).toBeInTheDocument());
    await user.click(screen.getByRole("combobox", { name: "Time" }));
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: /^10:00.*busy/ })).toBeInTheDocument();
    await user.click(within(listbox).getByRole("option", { name: /^11:00$/ }));
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        customerId: "cus_1",
        serviceId: "svc_cut",
        barberId: "brb_raka",
        startAt: "2030-01-07T04:00:00.000Z",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("creates a walk-in customer then the booking", async () => {
    const user = userEvent.setup();
    const createCustomer = vi
      .spyOn(api.customers, "create")
      .mockResolvedValue({ id: "cus_walkin", name: "Walk-in · Mon, 7 Jan 2030", phone: "", createdAt: "" });
    const create = vi.spyOn(api.bookings, "create").mockResolvedValue({ ...booking, id: "bkg_new", customerId: "cus_walkin" });
    const { onClose } = renderDialog({ booking: null });

    await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
    await user.click(screen.getByRole("combobox", { name: "Service" }));
    await user.click(await screen.findByRole("option", { name: /Haircut/ }));
    await user.click(screen.getByRole("combobox", { name: "Barber" }));
    await user.click(await screen.findByRole("option", { name: "Raka Pratama" }));
    await user.clear(screen.getByLabelText("Date"));
    await user.type(screen.getByLabelText("Date"), DATE);
    await waitFor(() => expect(screen.getByText(/1 free time/)).toBeInTheDocument());
    await user.click(screen.getByRole("combobox", { name: "Time" }));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: /^11:00$/ }));
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    // formatDate(shopDateTimeToIso(DATE, 12:00)) is "Mon, 7 Jan 2030" (en-GB, Asia/Jakarta).
    await waitFor(() => expect(createCustomer).toHaveBeenCalledWith({ name: "Walk-in · Mon, 7 Jan 2030" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ customerId: "cus_walkin" })));
    expect(onClose).toHaveBeenCalled();
  });

  it("uses a typed walk-in name when given", async () => {
    const user = userEvent.setup();
    const createCustomer = vi
      .spyOn(api.customers, "create")
      .mockResolvedValue({ id: "cus_walkin", name: "Bu Sari", phone: "", createdAt: "" });
    vi.spyOn(api.bookings, "create").mockResolvedValue({ ...booking, id: "bkg_new", customerId: "cus_walkin" });
    renderDialog({ booking: null });

    await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
    await user.type(screen.getByLabelText("Walk-in name"), "Bu Sari");
    await user.click(screen.getByRole("combobox", { name: "Service" }));
    await user.click(await screen.findByRole("option", { name: /Haircut/ }));
    await user.click(screen.getByRole("combobox", { name: "Barber" }));
    await user.click(await screen.findByRole("option", { name: "Raka Pratama" }));
    await user.clear(screen.getByLabelText("Date"));
    await user.type(screen.getByLabelText("Date"), DATE);
    await waitFor(() => expect(screen.getByText(/1 free time/)).toBeInTheDocument());
    await user.click(screen.getByRole("combobox", { name: "Time" }));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: /^11:00$/ }));
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    await waitFor(() => expect(createCustomer).toHaveBeenCalledWith({ name: "Bu Sari" }));
  });

  it("rejects a walk-in name longer than 60 characters", async () => {
    const user = userEvent.setup();
    const createCustomer = vi.spyOn(api.customers, "create");
    const create = vi.spyOn(api.bookings, "create");
    renderDialog({ booking: null });

    await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
    await user.type(screen.getByLabelText("Walk-in name"), "a".repeat(61));
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    expect(await screen.findByText("At most 60 characters")).toBeInTheDocument();
    expect(screen.getByLabelText("Walk-in name").closest('[data-slot="field"]')).toHaveAttribute("data-invalid", "true");
    expect(createCustomer).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a walk-in name shorter than 2 characters", async () => {
    const user = userEvent.setup();
    const createCustomer = vi.spyOn(api.customers, "create");
    const create = vi.spyOn(api.bookings, "create");
    renderDialog({ booking: null });

    await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
    await user.type(screen.getByLabelText("Walk-in name"), "A");
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    expect(await screen.findByText("At least 2 characters")).toBeInTheDocument();
    expect(createCustomer).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("shows a toast when a server field error is not a form field", async () => {
    const user = userEvent.setup();
    vi.spyOn(api.customers, "create").mockRejectedValue(
      new ApiError(400, "VALIDATION", "Some fields need attention.", {
        phone: "Use E.164 form, e.g. +6281234567890",
      }),
    );
    vi.mocked(toast.error).mockClear();
    const { onClose } = renderDialog({ booking: null });

    await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
    await user.type(screen.getByLabelText("Walk-in name"), "Bu Sari");
    await user.click(screen.getByRole("combobox", { name: "Service" }));
    await user.click(await screen.findByRole("option", { name: /Haircut/ }));
    await user.click(screen.getByRole("combobox", { name: "Barber" }));
    await user.click(await screen.findByRole("option", { name: "Raka Pratama" }));
    await user.clear(screen.getByLabelText("Date"));
    await user.type(screen.getByLabelText("Date"), DATE);
    await waitFor(() => expect(screen.getByText(/1 free time/)).toBeInTheDocument());
    await user.click(screen.getByRole("combobox", { name: "Time" }));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: /^11:00$/ }));
    await user.click(screen.getByRole("button", { name: "Create booking" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Some fields need attention."));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a clear error under the time when the slot conflicts", async () => {
    const user = userEvent.setup();
    const message = "Raka Pratama already has a booking from 11:00–11:45. Pick another time or barber.";
    vi.spyOn(api.bookings, "update").mockRejectedValue(new ApiError(409, "CONFLICT", message));
    const { onClose } = renderDialog({ booking });

    await screen.findByLabelText("Customer");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Time" })).toHaveAttribute("aria-invalid", "true");
    expect(onClose).not.toHaveBeenCalled();
  });
});
