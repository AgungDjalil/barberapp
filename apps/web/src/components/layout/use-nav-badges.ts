import { useQuery } from "@tanstack/react-query";
import type { BookingQuery } from "@barberbot/shared";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";

export interface NavBadges {
  pendingBookings: number;
  waitingHuman: number;
}

const REFETCH_INTERVAL = 15_000;
const PENDING_BOOKINGS: BookingQuery = { status: "pending" };

/** Live counts for the sidebar: work that is waiting on a human. */
export function useNavBadges(): NavBadges {
  const stats = useQuery({
    queryKey: queryKeys.stats,
    queryFn: api.stats.overview,
    refetchInterval: REFETCH_INTERVAL,
  });
  const bookings = useQuery({
    queryKey: queryKeys.bookings(PENDING_BOOKINGS),
    queryFn: () => api.bookings.list(PENDING_BOOKINGS),
    refetchInterval: REFETCH_INTERVAL,
  });

  return {
    pendingBookings: bookings.data?.length ?? 0,
    waitingHuman: stats.data?.waitingForHuman.length ?? 0,
  };
}
