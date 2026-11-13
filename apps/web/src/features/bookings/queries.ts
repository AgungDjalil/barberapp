import type {
  AvailabilityQuery,
  BookingInput,
  BookingQuery,
  BookingStatus,
  CustomerInput,
  ID,
} from "@barberbot/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";

export function useBookings(query: BookingQuery) {
  return useQuery({ queryKey: queryKeys.bookings(query), queryFn: () => api.bookings.list(query) });
}

export function useCustomers() {
  return useQuery({ queryKey: queryKeys.customers(), queryFn: () => api.customers.list() });
}

export function useAvailability(query: Partial<AvailabilityQuery>) {
  const { serviceId, date } = query;
  return useQuery({
    queryKey: ["availability", query] as const,
    queryFn: () => api.availability.get({ ...query, serviceId: serviceId ?? "", date: date ?? "" }),
    enabled: Boolean(serviceId && date),
    staleTime: 0,
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) => api.customers.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.customersAll }),
  });
}

function useInvalidateBookings() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.bookingsAll }),
      queryClient.invalidateQueries({ queryKey: ["availability"] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
    ]);
}

export function useSaveBooking() {
  const invalidate = useInvalidateBookings();
  return useMutation({
    mutationFn: ({ id, input }: { id: ID | null; input: BookingInput }) =>
      id ? api.bookings.update(id, input) : api.bookings.create(input),
    onSuccess: invalidate,
  });
}

export function useSetBookingStatus() {
  const invalidate = useInvalidateBookings();
  return useMutation({
    mutationFn: ({ id, status }: { id: ID; status: BookingStatus }) => api.bookings.setStatus(id, status),
    onSuccess: invalidate,
  });
}
