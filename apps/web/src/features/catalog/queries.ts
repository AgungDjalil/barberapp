import type { BarberInput, ClosureInput, FaqInput, ID, OpeningHoursInput, ServiceInput } from "@barberbot/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { createCrudHooks } from "@/api/crud";
import { queryKeys } from "@/api/query-keys";

export const servicesApi = createCrudHooks<Awaited<ReturnType<typeof api.services.create>>, ServiceInput>(
  queryKeys.services,
  api.services,
);
export const barbersApi = createCrudHooks<Awaited<ReturnType<typeof api.barbers.create>>, BarberInput>(
  queryKeys.barbers,
  api.barbers,
);
export const faqApi = createCrudHooks<Awaited<ReturnType<typeof api.faq.create>>, FaqInput>(queryKeys.faq, api.faq);

export function useOpeningHours() {
  return useQuery({ queryKey: queryKeys.openingHours, queryFn: api.openingHours.get });
}

export function useUpdateOpeningHours() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: OpeningHoursInput) => api.openingHours.update(input),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.openingHours, data);
    },
  });
}

export function useClosures() {
  return useQuery({ queryKey: queryKeys.closures, queryFn: api.closures.list });
}

export function useCreateClosure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClosureInput) => api.closures.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.closures }),
  });
}

export function useDeleteClosure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: ID) => api.closures.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.closures }),
  });
}
