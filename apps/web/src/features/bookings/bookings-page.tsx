import { BOOKING_STATUSES, type Booking, type BookingStatus } from "@barberbot/shared";
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { barbersApi } from "@/features/catalog/queries";
import { formatDate } from "@/lib/format";
import { BOOKING_STATUS_LABELS } from "@/lib/labels";
import { addDays, shopDateTimeToIso } from "@/lib/time";
import { BookingDetailsDialog } from "./booking-details-dialog";
import { BookingFormDialog } from "./booking-form-dialog";
import { BookingList } from "./booking-list";
import { BookingCalendar, type NewBookingDraft } from "./calendar/booking-calendar";
import { filtersToParams, filtersToQuery, parseFilters, RANGE_LABELS, RANGES, type BookingFilters } from "./filters";
import { useBookings } from "./queries";
import { useBookingRefs } from "./use-booking-refs";
import { useStatusChange } from "./use-status-change";

const ALL = "__all__";

function Filters({ filters, onChange }: { filters: BookingFilters; onChange: (next: BookingFilters) => void }) {
  const barbers = barbersApi.useList();
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      {filters.view === "list" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="filter-range">Date</Label>
            <Select value={filters.range} onValueChange={(range) => onChange({ ...filters, range: range as BookingFilters["range"] })}>
              <SelectTrigger id="filter-range" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RANGES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {RANGE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {filters.range === "day" ? (
            <div className="flex items-center gap-1" role="group" aria-label="Day">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous day"
                onClick={() => onChange({ ...filters, date: addDays(filters.date, -1) })}
              >
                <ChevronLeft />
              </Button>
              <input
                type="date"
                aria-label="Day"
                value={filters.date}
                onChange={(e) => e.target.value && onChange({ ...filters, date: e.target.value })}
                className="h-9 rounded-lg border border-input bg-surface px-2.5 text-sm"
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Next day"
                onClick={() => onChange({ ...filters, date: addDays(filters.date, 1) })}
              >
                <ChevronRight />
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-barber">Barber</Label>
        <Select value={filters.barberId || ALL} onValueChange={(v) => onChange({ ...filters, barberId: v === ALL ? "" : v })}>
          <SelectTrigger id="filter-barber" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All barbers</SelectItem>
            {(barbers.data ?? []).map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-status">Status</Label>
        <Select
          value={filters.status || ALL}
          onValueChange={(v) => onChange({ ...filters, status: v === ALL ? "" : (v as BookingStatus) })}
        >
          <SelectTrigger id="filter-status" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {BOOKING_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {BOOKING_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

type Editing = { booking: Booking } | { draft: NewBookingDraft | null } | null;

export function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const filters = parseFilters(params);
  const query = useBookings(filtersToQuery(filters));
  const refs = useBookingRefs();
  const [editing, setEditing] = useState<Editing>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const status = useStatusChange(refs.describe, () => setSelectedId(null));

  const setFilters = (next: BookingFilters) => setParams(filtersToParams(next), { replace: true });
  // Read the selected booking from the latest data so status changes show at once.
  const selected = selectedId ? query.data?.find((b) => b.id === selectedId) : undefined;

  const rangeLabel =
    filters.range === "day" ? formatDate(shopDateTimeToIso(filters.date, 12 * 60)) : RANGE_LABELS[filters.range].toLowerCase();

  return (
    <>
      <PageHeader
        title="Bookings"
        description="All times are in Asia/Jakarta (WIB)."
        actions={
          <>
            <div role="group" aria-label="View" className="inline-flex rounded-lg border bg-surface p-0.5">
              <Button
                size="sm"
                variant={filters.view === "calendar" ? "secondary" : "ghost"}
                aria-pressed={filters.view === "calendar"}
                onClick={() => setFilters({ ...filters, view: "calendar" })}
              >
                <CalendarDays aria-hidden /> Calendar
              </Button>
              <Button
                size="sm"
                variant={filters.view === "list" ? "secondary" : "ghost"}
                aria-pressed={filters.view === "list"}
                onClick={() => setFilters({ ...filters, view: "list" })}
              >
                <List aria-hidden /> List
              </Button>
            </div>
            <Button onClick={() => setEditing({ draft: null })}>
              <Plus aria-hidden /> New booking
            </Button>
          </>
        }
      />
      <Filters filters={filters} onChange={setFilters} />

      {filters.view === "calendar" ? (
        <BookingCalendar
          filters={filters}
          query={query}
          refs={refs}
          onChange={setFilters}
          onNew={(draft) => setEditing({ draft })}
          onSelect={(b) => setSelectedId(b.id)}
        />
      ) : (
        <BookingList
          query={query}
          refs={refs}
          emptyDescription={`Nothing for ${rangeLabel} with these filters.`}
          onNew={() => setEditing({ draft: null })}
          onEdit={(booking) => setEditing({ booking })}
          onStatus={status.request}
        />
      )}

      {selected ? (
        <BookingDetailsDialog
          booking={selected}
          refs={refs}
          pending={status.pending}
          onClose={() => setSelectedId(null)}
          onEdit={() => {
            setSelectedId(null);
            setEditing({ booking: selected });
          }}
          onStatus={(s) => status.request(selected, s)}
        />
      ) : null}

      {editing ? (
        "booking" in editing ? (
          <BookingFormDialog key={editing.booking.id} booking={editing.booking} onClose={() => setEditing(null)} />
        ) : (
          <BookingFormDialog
            key={editing.draft ? `${editing.draft.date}-${editing.draft.time}-${editing.draft.barberId ?? ""}` : "new"}
            booking={null}
            initial={editing.draft ?? undefined}
            onClose={() => setEditing(null)}
          />
        )
      ) : null}

      {status.dialog}
    </>
  );
}
