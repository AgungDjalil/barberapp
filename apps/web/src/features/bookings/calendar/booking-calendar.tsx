import type { Booking } from "@barberbot/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { barbersApi, useClosures, useOpeningHours } from "@/features/catalog/queries";
import { formatDate } from "@/lib/format";
import { addDays, minutesToHHmm, shopDateTimeToIso, shopToday, startOfShopWeek, toShopParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { BookingFilters, CalendarMode } from "../filters";
import type { BookingRefs } from "../use-booking-refs";
import { dayColumns, planMove, weekColumns, type CalendarColumn } from "./layout";
import { TimeGrid } from "./time-grid";
import { useMoveBooking } from "./use-move-booking";

export interface NewBookingDraft {
  date: string;
  time: string;
  barberId?: string;
}

function useNowMinute(): number {
  const [now, setNow] = useState(() => toShopParts(new Date()).minutes);
  useEffect(() => {
    const t = setInterval(() => setNow(toShopParts(new Date()).minutes), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const LEGEND: { label: string; className: string }[] = [
  { label: "Pending", className: "bg-warning-soft border-warning" },
  { label: "Confirmed", className: "bg-primary-soft border-primary" },
  { label: "Completed", className: "bg-success-soft border-success" },
];

export function BookingCalendar({
  filters,
  query,
  refs,
  onChange,
  onNew,
  onSelect,
}: {
  filters: BookingFilters;
  query: UseQueryResult<Booking[]>;
  refs: BookingRefs;
  onChange: (next: BookingFilters) => void;
  onNew: (draft: NewBookingDraft) => void;
  onSelect: (booking: Booking) => void;
}) {
  const barbers = barbersApi.useList();
  const openingHours = useOpeningHours();
  const closures = useClosures();
  const nowMinute = useNowMinute();
  const mover = useMoveBooking();
  const today = shopToday();
  const step = filters.cal === "day" ? 1 : 7;
  const monday = startOfShopWeek(filters.date);

  const label =
    filters.cal === "day"
      ? formatDate(shopDateTimeToIso(filters.date, 12 * 60))
      : `${formatDate(shopDateTimeToIso(monday, 12 * 60)).replace(/, \d{4}$/, "")} – ${formatDate(shopDateTimeToIso(addDays(monday, 6), 12 * 60))}`;

  const toolbar = (
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Calendar range" className="inline-flex rounded-lg border bg-surface p-0.5">
        {(["day", "week"] as CalendarMode[]).map((mode) => (
          <Button
            key={mode}
            size="sm"
            variant={filters.cal === mode ? "default" : "ghost"}
            aria-pressed={filters.cal === mode}
            onClick={() => onChange({ ...filters, cal: mode })}
          >
            {mode === "day" ? "Day" : "Week"}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <Button
          variant="outline"
          size="icon"
          aria-label={filters.cal === "day" ? "Previous day" : "Previous week"}
          onClick={() => onChange({ ...filters, date: addDays(filters.date, -step) })}
        >
          <ChevronLeft />
        </Button>
        <Button variant="outline" onClick={() => onChange({ ...filters, date: today })}>
          Today
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={filters.cal === "day" ? "Next day" : "Next week"}
          onClick={() => onChange({ ...filters, date: addDays(filters.date, step) })}
        >
          <ChevronRight />
        </Button>
      </div>
      <h2 className="text-base font-semibold" aria-live="polite">
        {label}
      </h2>
    </div>
  );

  if (barbers.isPending || openingHours.isPending || closures.isPending || query.isPending) {
    return (
      <>
        {toolbar}
        <LoadingState label="Loading calendar" rows={6} />
      </>
    );
  }
  if (barbers.isError || openingHours.isError || closures.isError || query.isError) {
    return (
      <>
        {toolbar}
        <ErrorState
          error={barbers.error ?? openingHours.error ?? closures.error ?? query.error}
          onRetry={() => {
            void barbers.refetch();
            void openingHours.refetch();
            void closures.refetch();
            void query.refetch();
          }}
        />
      </>
    );
  }

  const picked = filters.barberId ? barbers.data.find((b) => b.id === filters.barberId) : undefined;
  const { columns, range } =
    filters.cal === "day"
      ? dayColumns(filters.date, picked ? [picked] : barbers.data, openingHours.data, today, closures.data)
      : weekColumns(monday, openingHours.data, picked, today, closures.data);

  const visible = mover
    .apply(query.data)
    .filter((b) => filters.status === "cancelled" || b.status !== "cancelled");
  const byColumn = new Map<string, Booking[]>();
  for (const b of visible) {
    const date = toShopParts(b.startAt).date;
    const key = filters.cal === "day" ? (date === filters.date ? b.barberId : null) : date;
    if (!key) continue;
    byColumn.set(key, [...(byColumn.get(key) ?? []), b]);
  }

  const onMove = (booking: Booking, column: CalendarColumn, minute: number) => {
    const patch = planMove(booking, column, minute);
    if (patch) mover.move(booking, patch);
  };

  return (
    <>
      {toolbar}
      {!range || columns.length === 0 ? (
        <EmptyState
          title={columns.length === 0 ? "No barbers yet" : "The shop is closed"}
          description={
            columns.length === 0
              ? "Add a barber to start taking bookings."
              : filters.cal === "day"
                ? "The shop is closed on this day. Pick another day."
                : "The shop is closed all week."
          }
        />
      ) : (
        <>
          <TimeGrid
            columns={columns}
            range={range}
            bookingsByColumn={byColumn}
            refs={refs}
            mode={filters.cal}
            nowMinute={nowMinute}
            movingIds={mover.movingIds}
            onSlotClick={(column, minute) =>
              onNew({ date: column.date, time: minutesToHHmm(minute), ...(column.barberId ? { barberId: column.barberId } : {}) })
            }
            onBookingClick={onSelect}
            onMove={onMove}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <ul className="flex flex-wrap gap-3" aria-label="Status colours">
              {LEGEND.map((l) => (
                <li key={l.label} className="flex items-center gap-1.5">
                  <span className={cn("inline-block h-3 w-4 rounded-sm border-l-4", l.className)} aria-hidden />
                  {l.label}
                </li>
              ))}
            </ul>
            <p>
              Click an empty slot to add a booking. Drag a booking to move it (on a touch screen, press and hold it first). Shaded time is closed or a day off.
              {filters.status === "cancelled" ? "" : " Cancelled bookings are hidden."}
            </p>
          </div>
        </>
      )}
    </>
  );
}
