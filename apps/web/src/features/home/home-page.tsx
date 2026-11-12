import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock } from "lucide-react";
import { Link } from "react-router";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/use-auth";
import { formatDate, formatDateTime, formatPercent, formatTime } from "@/lib/format";
import { shopToday, toShopParts } from "@/lib/time";

function StatTile({ label, value, detail, href }: { label: string; value: string; detail: string; href?: string }) {
  const body = (
    <>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </>
  );
  return href ? (
    <Link to={href} className="rounded-lg border bg-surface p-6 transition-colors hover:border-primary/40">
      {body}
    </Link>
  ) : (
    <div className="rounded-lg border bg-surface p-6">{body}</div>
  );
}

function waitingSince(iso: string | null): string {
  if (!iso) return "No messages yet";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `Waiting ${minutes} min`;
  const sameDay = toShopParts(iso).date === shopToday();
  return sameDay ? `Waiting since ${formatTime(iso)}` : `Waiting since ${formatDateTime(iso)}`;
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
          <section aria-label="Key numbers" className="grid gap-4 sm:grid-cols-3">
            {stats.isPending ? (
              Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-32 w-full" />)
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
                  label="Handoff rate"
                  value={formatPercent(stats.data.handoffRate)}
                  detail="Chats in the last 7 days that needed staff"
                />
              </>
            )}
          </section>

          <section aria-labelledby="waiting-heading">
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
      )}
    </>
  );
}
