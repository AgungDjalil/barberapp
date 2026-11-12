import type { Booking, ID } from "@barberbot/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { errorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { addMinutes } from "@/lib/time";

interface Patch {
  startAt: string;
  barberId?: ID;
}
interface Override {
  startAt: string;
  endAt: string;
  barberId: ID;
}

/**
 * Moves a booking after a drop. The block jumps to its new place at once and
 * jumps back if the API refuses (conflict, outside hours, in the past).
 */
export function useMoveBooking() {
  const queryClient = useQueryClient();
  const [overrides, setOverrides] = useState<Record<ID, Override>>({});

  const clear = useCallback((id: ID) => {
    setOverrides(({ [id]: _removed, ...rest }) => rest);
  }, []);

  const mutation = useMutation({
    mutationFn: ({ id, patch }: { id: ID; patch: Patch }) => api.bookings.update(id, patch),
  });

  const move = (booking: Booking, patch: Patch) => {
    const duration = Date.parse(booking.endAt) - Date.parse(booking.startAt);
    setOverrides((current) => ({
      ...current,
      [booking.id]: {
        startAt: patch.startAt,
        endAt: addMinutes(patch.startAt, duration / 60_000),
        barberId: patch.barberId ?? booking.barberId,
      },
    }));
    mutation.mutate(
      { id: booking.id, patch },
      {
        onSuccess: async (updated) => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.bookingsAll }),
            queryClient.invalidateQueries({ queryKey: ["availability"] }),
            queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
          ]);
          clear(booking.id);
          toast.success(`Booking moved to ${formatDateTime(updated.startAt)}`);
        },
        onError: (error) => {
          clear(booking.id);
          toast.error(errorMessage(error));
        },
      },
    );
  };

  /** Bookings with in-flight moves applied. */
  const apply = (bookings: Booking[]): Booking[] =>
    bookings.map((b) => {
      const o = overrides[b.id];
      return o ? { ...b, ...o } : b;
    });

  return { move, apply, movingIds: new Set(Object.keys(overrides)) };
}
