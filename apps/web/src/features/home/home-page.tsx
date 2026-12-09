import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock } from "lucide-react";
import { Link } from "react-router";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { BookingStatusBadge } from "@/components/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useBookings } from "@/features/bookings/queries";
import { useBookingRefs } from "@/features/bookings/use-booking-refs";
import { useCurrentUser } from "@/features/auth/use-auth";
import { formatDate, formatDateTime, formatPercent, formatTime, formatTimeRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { addDays, shopToday, startOfShopWeek, toShopParts } from "@/lib/time";

function StatTile({
  label,
  value,
  detail,
  href,
  className,
}: {
  label: string;
  value: string;
  detail: string;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{detail}</p>
    </>
  );
  return href ? (
    <Link to={href} className="rounded-lg border bg-surface p-6 transition-colors hover:border-primary/40">
      {body}
    </Link>
  ) : (
    <div className={cn("min-w-0 rounded-lg border bg-surface p-4 sm:p-5", className)}>{body}</div>
  );
}

function waitingSince(iso: string | null): string {
  if (!iso) return "No messages yet";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `Waiting ${minutes} min`;
  const sameDay = toShopParts(iso).date === shopToday();
  return sameDay ? `Waiting since ${formatTime(iso)}` : `Waiting since ${formatDateTime(iso)}`;
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function WeekChart() {
  const today = shopToday();
  const monday = startOfShopWeek(today);
  const bookings = useBookings({ from: monday, to: addDays(monday, 6) });
  const counts = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i);
    return (bookings.data ?? []).filter((b) => b.status !== "cancelled" && toShopParts(b.startAt).date === day).length;
  });
  const max = Math.max(1, ...counts);

  return (
    <section aria-labelledby="week-heading" className="min-w-0">
      <h2 id="week-heading" className="mb-3 text-xl font-semibold">
        Bookings this week
      </h2>
      <div className="rounded-lg border bg-surface p-4">
        {bookings.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : bookings.isError ? (
          <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />
        ) : (
          <ol className="grid h-40 grid-cols-7 items-end gap-2 sm:gap-4" aria-label="Bookings per day, Monday to Sunday">
            {counts.map((n, i) => {
              const isToday = addDays(monday, i) === today;
              return (
                <li key={DAY_LABELS[i]} className="flex h-full min-w-0 flex-col items-center justify-end gap-1">
                  <span className="text-xs font-medium tabular-nums">{n}</span>
                  <div
                    className={cn("w-full max-w-12 rounded-t-md", isToday ? "bg-primary" : "bg-primary/35")}
                    style={{ height: `${Math.max(4, (n / max) * 100)}%` }}
                    aria-hidden
                  />
                  <span className={cn("text-xs", isToday ? "font-semibold" : "text-muted-foreground")}>{DAY_LABELS[i]}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

function TodaySchedule() {
  const today = shopToday();
  const bookings = useBookings({ from: today, to: today });
  const refs = useBookingRefs();

  return (
    <section aria-labelledby="today-heading" className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="today-heading" className="text-xl font-semibold">
          Today&apos;s schedule
        </h2>
        <Link to="/bookings?range=today" className="text-sm font-medium text-primary hover:underline">
          Open calendar
        </Link>
      </div>
      {bookings.isPending ? (
        <div className="flex flex-col gap-2" role="status">
          <span className="sr-only">Loading today&apos;s bookings…</span>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : bookings.isError ? (
        <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />
      ) : bookings.data.length === 0 ? (
        <EmptyState title="No bookings today" description="New bookings from the bot show up here." />
      ) : (
        <ul className="divide-y rounded-lg border bg-surface">
          {[...bookings.data]
            .sort((a, b) => a.startAt.localeCompare(b.startAt))
            .map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <span className="w-24 shrink-0 text-sm font-medium tabular-nums sm:w-28">
                  {formatTimeRange(b.startAt, b.endAt)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{refs.customer(b.customerId)?.name ?? "Customer"}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {refs.service(b.serviceId)?.name ?? "Service"} · {refs.barber(b.barberId)?.name ?? "Barber"}
                  </p>
                </div>
                <BookingStatusBadge status={b.status} />
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}

export function HomePage() {
  const user = useCurrentUser();
  const stats = useQuery({ queryKey: queryKeys.stats, queryFn: api.stats.overview, refetchInterval: 10_000 });

  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(" ")[0] ?? user.name}`} description={`${formatDate(new Date())} · Asia/Jakarta (WIB)`} />

      {stats.isError ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : (
        <div className="flex flex-col gap-8">
          <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {stats.isPending ? (
              Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-24 w-full sm:h-28" />)
            ) : (
              <>
                <StatTile
                  label="Bookings today"
                  value={String(stats.data.bookingsToday)}
                  detail="Not counting cancelled"
                  href="/bookings?range=today"
                />
                <StatTile
                  label="Bookings this week"
                  value={String(stats.data.bookingsThisWeek)}
                  detail="Monday to Sunday"
                  href="/bookings?range=this-week"
                />
                <StatTile
                  className="col-span-2 lg:col-span-1"
                  label="Handoff rate"
                  value={formatPercent(stats.data.handoffRate)}
                  detail="Chats in the last 7 days that needed staff"
                />
              </>
            )}
          </section>

          <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
          <TodaySchedule />
          <section aria-labelledby="waiting-heading" className="min-w-0">
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 id="waiting-heading" className="text-xl font-semibold">
                Waiting for a human
              </h2>
              <Link to="/conversations?status=human" className="text-sm font-medium text-primary hover:underline">
                All handed-off chats
              </Link>
            </div>
            {stats.isPending ? (
              <div className="flex flex-col gap-2" role="status">
                <span className="sr-only">Loading waiting conversations…</span>
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : stats.data.waitingForHuman.length === 0 ? (
              <EmptyState title="No one is waiting" description="The bot is handling every chat right now." />
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.data.waitingForHuman.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/conversations/${c.id}`}
                      className="flex items-center gap-4 rounded-lg border bg-surface px-4 py-3 transition-colors hover:border-primary/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{c.customer.name}</p>
                        <p className="truncate text-sm text-muted-foreground">{c.lastMessagePreview}</p>
                      </div>
                      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning sm:inline-flex">
                        <Clock className="size-3.5" aria-hidden />
                        {waitingSince(c.lastCustomerMessageAt)}
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </div>
          <WeekChart />
        </div>
      )}
    </>
  );
}
