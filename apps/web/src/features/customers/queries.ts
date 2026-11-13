import type { CustomerQuery, ID } from "@barberbot/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";

export function useCustomers(query: CustomerQuery = {}) {
  return useQuery({
    queryKey: queryKeys.customers(query),
    queryFn: () => api.customers.list(query),
    // Keep the current rows visible while the next search loads.
    placeholderData: (prev) => prev,
  });
}

export function useCustomer(id: ID) {
  return useQuery({
    queryKey: queryKeys.customer(id),
    queryFn: () => api.customers.get(id),
    enabled: Boolean(id),
  });
}
