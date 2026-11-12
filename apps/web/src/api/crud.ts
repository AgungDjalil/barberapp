/** Query and mutation hooks for list-style resources (services, barbers, FAQ). */
import type { ID } from "@barberbot/shared";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";

interface CrudEndpoints<T, I> {
  list: () => Promise<T[]>;
  create: (input: I) => Promise<T>;
  update: (id: ID, input: Partial<I>) => Promise<T>;
  remove: (id: ID) => Promise<undefined>;
}

export function createCrudHooks<T, I>(key: QueryKey, endpoints: CrudEndpoints<T, I>) {
  const useInvalidate = () => {
    const queryClient = useQueryClient();
    return () => queryClient.invalidateQueries({ queryKey: key });
  };

  return {
    useList: () => useQuery({ queryKey: key, queryFn: endpoints.list }),
    useCreate: () => {
      const invalidate = useInvalidate();
      return useMutation({ mutationFn: endpoints.create, onSuccess: invalidate });
    },
    useUpdate: () => {
      const invalidate = useInvalidate();
      return useMutation({
        mutationFn: ({ id, input }: { id: ID; input: Partial<I> }) => endpoints.update(id, input),
        onSuccess: invalidate,
      });
    },
    useRemove: () => {
      const invalidate = useInvalidate();
      return useMutation({ mutationFn: endpoints.remove, onSuccess: invalidate });
    },
  };
}
