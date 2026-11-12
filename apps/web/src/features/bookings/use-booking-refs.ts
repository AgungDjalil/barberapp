import type { Barber, Booking, Customer, Service } from "@barberbot/shared";
import { useMemo } from "react";
import { barbersApi, servicesApi } from "@/features/catalog/queries";
import { formatDate, formatTimeRange } from "@/lib/format";
import { useCustomers } from "./queries";

export interface BookingRefs {
  service: (id: string) => Service | undefined;
  barber: (id: string) => Barber | undefined;
  customer: (id: string) => Customer | undefined;
  /** "Andi Wijaya, Thu, 12 Nov 2026 10:00–10:45" for labels and confirmations. */
  describe: (booking: Booking) => string;
}

/** Lookups for the ids on a booking. */
export function useBookingRefs(): BookingRefs {
  const services = servicesApi.useList();
  const barbers = barbersApi.useList();
  const customers = useCustomers();
  return useMemo(() => {
    const s = new Map((services.data ?? []).map((x) => [x.id, x]));
    const b = new Map((barbers.data ?? []).map((x) => [x.id, x]));
    const c = new Map((customers.data ?? []).map((x) => [x.id, x]));
    return {
      service: (id) => s.get(id),
      barber: (id) => b.get(id),
      customer: (id) => c.get(id),
      describe: (booking) =>
        `${c.get(booking.customerId)?.name ?? "Unknown customer"}, ${formatDate(booking.startAt)} ${formatTimeRange(booking.startAt, booking.endAt)}`,
    };
  }, [services.data, barbers.data, customers.data]);
}
