/**
 * The calendar grid shared by day and week views: a time gutter on the left,
 * one column per barber (day) or per date (week), bookings as blocks.
 * Click an empty bookable slot to add a booking; click a block for details;
 * drag a pending or confirmed block to move it (see use-block-drag).
 */
import type { Booking } from "@barberbot/shared";
import { House } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { formatTime, formatTimeRange } from "@/lib/format";
import { BOOKING_STATUS_LABELS } from "@/lib/labels";
import { minutesToHHmm } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { BookingRefs } from "../use-booking-refs";
import {
  isInWork,
  layoutColumn,
  minuteToY,
  PX_PER_MINUTE,
  yToMinute,
  type CalendarColumn,
  type MinuteRange,
} from "./layout";
import { useBlockDrag } from "./use-block-drag";

const BLOCK_STYLES: Record<Booking["status"], string> = {
  pending: "bg-warning-soft border-warning",
  confirmed: "bg-primary-soft border-primary",
  completed: "bg-success-soft border-success",
  cancelled: "bg-muted border-muted-foreground/40 text-muted-foreground line-through",
};

function shadedSegments(column: CalendarColumn, range: MinuteRange): MinuteRange[] {
  const out: MinuteRange[] = [];
  let cursor = range.start;
  for (const w of [...column.work].sort((a, b) => a.start - b.start)) {
    if (w.start > cursor) out.push({ start: cursor, end: w.start });
    cursor = Math.max(cursor, w.end);
  }
  if (cursor < range.end) out.push({ start: cursor, end: range.end });
  return out;
}

export function TimeGrid({
  columns,
  range,
  bookingsByColumn,
  refs,
  mode,
  nowMinute,
  movingIds,
  onSlotClick,
  onBookingClick,
  onMove,
}: {
  columns: CalendarColumn[];
  range: MinuteRange;
  bookingsByColumn: Map<string, Booking[]>;
  refs: BookingRefs;
  mode: "day" | "week";
  nowMinute: number;
  movingIds: Set<string>;
  onSlotClick: (column: CalendarColumn, minute: number) => void;
  onBookingClick: (booking: Booking) => void;
  onMove: (booking: Booking, column: CalendarColumn, minute: number) => void;
}) {
  const height = (range.end - range.start) * PX_PER_MINUTE;
  const hours = Array.from({ length: (range.end - range.start) / 60 + 1 }, (_, i) => range.start + i * 60);
  const minColumn = mode === "day" ? 160 : 128;

  const { scrollRef, cornerRef, ghost, isDragging, blockHandlers } = useBlockDrag({ columns, range, onMove });
  const [hover, setHover] = useState<{ columnKey: string; minute: number } | null>(null);

  const onColumnClick = (e: MouseEvent<HTMLDivElement>, column: CalendarColumn) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const minute = yToMinute(e.clientY - e.currentTarget.getBoundingClientRect().top, range);
    if (isInWork(column, minute)) onSlotClick(column, minute);
  };

  const onColumnMove = (e: MouseEvent<HTMLDivElement>, column: CalendarColumn) => {
    if (isDragging() || (e.target as HTMLElement).closest("button")) {
      setHover(null);
      return;
    }
    const minute = yToMinute(e.clientY - e.currentTarget.getBoundingClientRect().top, range);
    setHover(isInWork(column, minute) ? { columnKey: column.key, minute } : null);
  };

  return (
    <div ref={scrollRef} className="max-h-[calc(100dvh-17rem)] min-h-96 overflow-auto rounded-lg border bg-surface">
      <div
        className="grid"
        style={{
          gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(${minColumn}px, 1fr))`,
          width: `max(100%, calc(3.5rem + ${columns.length * minColumn}px))`,
        }}
      >
        {/* Header row */}
        <div ref={cornerRef} className="sticky top-0 left-0 z-30 border-r border-b bg-surface" />
        {columns.map((c) => (
          <div
            key={c.key}
            className={cn("sticky top-0 z-20 border-r border-b bg-surface px-2 py-2 last:border-r-0", c.isToday && mode === "week" && "bg-primary-soft")}
          >
            <p className={cn("truncate text-sm font-semibold", c.isToday && mode === "week" && "text-accent-foreground")}>{c.label}</p>
            <p className="truncate text-xs text-muted-foreground">{c.sublabel || " "}</p>
          </div>
        ))}

        {/* Time gutter */}
        <div className="sticky left-0 z-10 border-r bg-surface" style={{ height }} aria-hidden>
          <div className="relative h-full">
            {hours.map((m) => (
              <span
                key={m}
                className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums first:translate-y-0"
                style={{ top: minuteToY(m, range) }}
              >
                {m < range.end ? minutesToHHmm(m) : ""}
              </span>
            ))}
          </div>
        </div>

        {/* Columns */}
        {columns.map((column) => {
          const placed = layoutColumn(bookingsByColumn.get(column.key) ?? [], range);
          return (
            <div
              key={column.key}
              data-column-key={column.key}
              role="group"
              aria-label={`${column.label}${column.sublabel ? `, ${column.sublabel}` : ""}`}
              className="relative border-r last:border-r-0"
              style={{
                height,
                backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${60 * PX_PER_MINUTE}px)`,
              }}
              onClick={(e) => onColumnClick(e, column)}
              onMouseMove={(e) => onColumnMove(e, column)}
              onMouseLeave={() => setHover(null)}
            >
              {shadedSegments(column, range).map((s) => (
                <div
                  key={s.start}
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,var(--muted)_0_6px,transparent_6px_12px)]"
                  style={{ top: minuteToY(s.start, range), height: (s.end - s.start) * PX_PER_MINUTE }}
                />
              ))}

              {hover?.columnKey === column.key && !ghost ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-1 flex items-start rounded-md border border-dashed border-primary/50 bg-primary-soft/60 px-1.5 text-xs font-medium text-accent-foreground"
                  style={{ top: minuteToY(hover.minute, range), height: 15 * PX_PER_MINUTE }}
                >
                  + {minutesToHHmm(hover.minute)}
                </div>
              ) : null}

              {column.isToday && nowMinute >= range.start && nowMinute <= range.end ? (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10" style={{ top: minuteToY(nowMinute, range) }}>
                  <div className="h-0.5 bg-primary" />
                  <div className="absolute -top-1 -left-1 size-2.5 rounded-full bg-primary" />
                </div>
              ) : null}

              {placed.map((p) => {
                const b = p.booking;
                const customer = refs.customer(b.customerId)?.name ?? "Unknown customer";
                const service = refs.service(b.serviceId)?.name ?? "Deleted service";
                const barber = refs.barber(b.barberId)?.name.split(" ")[0] ?? "";
                const draggable = b.status === "pending" || b.status === "confirmed";
                const moving = movingIds.has(b.id);
                const tall = p.height >= 44;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={cn(
                      "absolute z-[5] overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs leading-tight text-foreground shadow-xs transition-shadow hover:shadow-md focus-visible:z-20",
                      BLOCK_STYLES[b.status],
                      draggable && "cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing",
                      moving && "animate-pulse opacity-70",
                      ghost?.bookingId === b.id && "opacity-40",
                    )}
                    style={{
                      top: p.top + 1,
                      height: Math.max(p.height - 2, 18),
                      left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`,
                      width: `calc(${100 / p.lanes}% - 4px)`,
                    }}
                    aria-label={`${formatTimeRange(b.startAt, b.endAt)}, ${customer}, ${service} with ${barber}, ${BOOKING_STATUS_LABELS[b.status]}${b.visitType === "home" ? `, home visit at ${b.address}` : ""}.${draggable ? " Drag to move, or open for details." : ""}`}
                    {...blockHandlers(p, () => onBookingClick(b))}
                  >
                    <span className="block truncate">
                      <span className="font-semibold tabular-nums">{formatTime(b.startAt)}</span>{" "}
                      {b.visitType === "home" ? <House className="inline size-3 align-[-1px]" aria-hidden /> : null} {customer}
                    </span>
                    {tall ? (
                      <span className="block truncate text-muted-foreground">{mode === "day" ? service : `${barber} · ${service}`}</span>
                    ) : null}
                  </button>
                );
              })}

              {ghost?.columnKey === column.key ? (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-1 z-20 rounded-md border-2 border-dashed border-primary bg-primary-soft/80 px-1.5 py-0.5 text-xs font-semibold text-accent-foreground"
                  style={{ top: minuteToY(ghost.minute, range) + 1, height: ghost.duration * PX_PER_MINUTE - 2 }}
                >
                  {minutesToHHmm(ghost.minute)}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
