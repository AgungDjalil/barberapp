import type { RevenueStats } from "@barberbot/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { useState } from "react";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { barbersApi, servicesApi } from "@/features/catalog/queries";
import { downloadCsv } from "@/lib/csv";
import { formatIdr, formatPercent } from "@/lib/format";
import { addDays, endOfShopMonth, shopToday, startOfShopMonth, startOfShopWeek } from "@/lib/time";
import { cn } from "@/lib/utils";

type Mode = "week" | "month";

function rangeFor(mode: Mode, anchor: string): { from: string; to: string } {
  if (mode === "week") {
    const from = startOfShopWeek(anchor);
    return { from, to: addDays(from, 6) };
  }
  return { from: startOfShopMonth(anchor), to: endOfShopMonth(anchor) };
}

function shift(mode: Mode, anchor: string, direction: 1 | -1): string {
  const { from, to } = rangeFor(mode, anchor);
  return direction === 1 ? addDays(to, 1) : addDays(from, -1);
}

function StatCard({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader className="pb-0">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="text-2xl font-semibold tabular-nums">{value}</CardContent>
    </Card>
  );
}

function RevenueBars({
  title,
  slices,
  nameOf,
}: {
  title: string;
  slices: { id: string; revenueIdr: number; count: number }[];
  nameOf: (id: string) => string;
}) {
  const max = Math.max(...slices.map((s) => s.revenueIdr), 1);
  return (
    <section className="rounded-lg border bg-surface p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {slices.map((s) => (
          <li key={s.id} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{nameOf(s.id)}</span>
              <span className="tabular-nums text-muted-foreground">{formatIdr(s.revenueIdr)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-muted">
              <div
                data-testid={`bar-${s.id}`}
                className={cn("h-2.5 rounded-full bg-primary")}
                style={{ width: `${Math.round((s.revenueIdr / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReportsPage() {
  const [mode, setMode] = useState<Mode>("week");
  const [anchor, setAnchor] = useState(shopToday());
  const barbers = barbersApi.useList();
  const services = servicesApi.useList();
  const range = rangeFor(mode, anchor);
  const query = useQuery({
    queryKey: queryKeys.revenue(range),
    queryFn: () => api.stats.revenue(range),
    placeholderData: (prev) => prev,
  });
  const stats: RevenueStats | undefined = query.data;

  const exportCsv = () => {
    if (!stats) return;
    const barberName = (id: string) => barbers.data?.find((b) => b.id === id)?.name ?? id;
    const serviceName = (id: string) => services.data?.find((x) => x.id === id)?.name ?? id;
    downloadCsv(`revenue-${range.from}_${range.to}.csv`, [
      ["Group", "Name", "Completed bookings", "Revenue (IDR)"],
      ...stats.byBarber.map((x) => ["Barber", barberName(x.id), x.count, x.revenueIdr]),
      ...stats.byService.map((x) => ["Service", serviceName(x.id), x.count, x.revenueIdr]),
      ["Total", "", stats.bookingsCompleted, stats.totalRevenueIdr],
    ]);
  };

  return (
    <>
      <PageHeader title="Reports" description="Revenue for a week or month, from completed bookings." />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Report range" className="inline-flex rounded-lg border bg-surface p-0.5">
          {(["week", "month"] as Mode[]).map((m) => (
            <Button
              key={m}
              size="sm"
              variant={mode === m ? "default" : "ghost"}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setAnchor(shopToday());
              }}
            >
              {m === "week" ? "This week" : "This month"}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous" onClick={() => setAnchor(shift(mode, anchor, -1))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="icon" aria-label="Next" onClick={() => setAnchor(shift(mode, anchor, 1))}>
            <ChevronRight />
          </Button>
        </div>
        <Button variant="outline" className="sm:ml-auto" disabled={!stats} onClick={exportCsv}>
          <Download aria-hidden /> Export CSV
        </Button>
      </div>

      {query.isPending ? (
        <LoadingState label="Loading reports" rows={5} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !stats || (stats.bookingsCompleted === 0 && stats.bookingsCancelled === 0) ? (
        <EmptyState
          title="No completed bookings in this range."
          description="Revenue counts completed bookings only."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            <StatCard className="col-span-2 sm:col-span-1" label="Total revenue" value={formatIdr(stats.totalRevenueIdr)} />
            <StatCard label="Completed bookings" value={String(stats.bookingsCompleted)} />
            <StatCard label="Cancel rate" value={formatPercent(stats.cancelRate)} />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-2">
          <RevenueBars
            title="Revenue by barber"
            slices={stats.byBarber}
            nameOf={(id) => barbers.data?.find((b) => b.id === id)?.name ?? id}
          />
          <RevenueBars
            title="Revenue by service"
            slices={stats.byService}
            nameOf={(id) => services.data?.find((s) => s.id === id)?.name ?? id}
          />
          </div>
        </div>
      )}
    </>
  );
}
