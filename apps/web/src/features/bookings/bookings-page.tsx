import { BOOKING_STATUSES, BOOKING_TRANSITIONS, type Booking, type BookingStatus } from "@barberbot/shared";
import { ChevronLeft, ChevronRight, MoreHorizontal, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { BookingStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { barbersApi, servicesApi } from "@/features/catalog/queries";
import { errorMessage } from "@/lib/errors";
import { BOOKING_STATUS_LABELS } from "@/lib/labels";
import { formatDate, formatIdr, formatTimeRange } from "@/lib/format";
import { addDays, shopDateTimeToIso } from "@/lib/time";
import { BookingFormDialog } from "./booking-form-dialog";
import { filtersToParams, filtersToQuery, parseFilters, RANGE_LABELS, RANGES, type BookingFilters } from "./filters";
import { useBookings, useCustomers, useSetBookingStatus } from "./queries";

const ALL = "__all__";
const ACTION_LABELS: Record<BookingStatus, string> = {
  pending: "Mark pending",
  confirmed: "Confirm",
  completed: "Mark completed",
  cancelled: "Cancel booking",
};

function Filters({ filters, onChange }: { filters: BookingFilters; onChange: (next: BookingFilters) => void }) {
  const barbers = barbersApi.useList();
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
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

function RowActions({
  booking,
  label,
  onEdit,
  onStatus,
}: {
  booking: Booking;
  label: string;
  onEdit: () => void;
  onStatus: (status: BookingStatus) => void;
}) {
  const transitions = BOOKING_TRANSITIONS[booking.status];
  const editable = booking.status === "pending" || booking.status === "confirmed";
  if (!editable && transitions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${label}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {editable ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden /> Edit
          </DropdownMenuItem>
        ) : null}
        {transitions.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Change status</DropdownMenuLabel>
            {transitions.map((status) => (
              <DropdownMenuItem
                key={status}
                variant={status === "cancelled" ? "destructive" : "default"}
                onSelect={() => onStatus(status)}
              >
                {ACTION_LABELS[status]}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const filters = parseFilters(params);
  const query = useBookings(filtersToQuery(filters));
  const services = servicesApi.useList();
  const barbers = barbersApi.useList();
  const customers = useCustomers();
  const setStatus = useSetBookingStatus();
  const [editing, setEditing] = useState<Booking | "new" | null>(null);
  const [cancelling, setCancelling] = useState<Booking | null>(null);

  const names = useMemo(
    () => ({
      service: new Map((services.data ?? []).map((s) => [s.id, s])),
      barber: new Map((barbers.data ?? []).map((b) => [b.id, b.name])),
      customer: new Map((customers.data ?? []).map((c) => [c.id, c])),
    }),
    [services.data, barbers.data, customers.data],
  );

  const describe = (b: Booking) => {
    const customer = names.customer.get(b.customerId)?.name ?? "Unknown customer";
    return `${customer}, ${formatDate(b.startAt)} ${formatTimeRange(b.startAt, b.endAt)}`;
  };

  const changeStatus = (booking: Booking, status: BookingStatus) => {
    setStatus.mutate(
      { id: booking.id, status },
      {
        onSuccess: () => {
          toast.success(`Booking ${BOOKING_STATUS_LABELS[status].toLowerCase()}`);
          setCancelling(null);
        },
        onError: (error) => {
          toast.error(errorMessage(error));
          setCancelling(null);
        },
      },
    );
  };

  const onStatus = (booking: Booking, status: BookingStatus) => {
    if (status === "cancelled") setCancelling(booking);
    else changeStatus(booking, status);
  };

  const rangeLabel =
    filters.range === "day" ? formatDate(shopDateTimeToIso(filters.date, 12 * 60)) : RANGE_LABELS[filters.range].toLowerCase();

  const body = (() => {
    if (query.isPending) return <LoadingState label="Loading bookings" rows={6} />;
    if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
    if (query.data.length === 0) {
      return (
        <EmptyState
          title="No bookings match"
          description={`Nothing for ${rangeLabel} with these filters.`}
          action={<Button onClick={() => setEditing("new")}>New booking</Button>}
        />
      );
    }
    const rows = query.data.map((b) => {
      const service = names.service.get(b.serviceId);
      const customer = names.customer.get(b.customerId);
      return {
        booking: b,
        when: formatDate(b.startAt),
        time: formatTimeRange(b.startAt, b.endAt),
        customer: customer?.name ?? "Unknown customer",
        phone: customer?.phone ?? "",
        service: service?.name ?? "Deleted service",
        price: service ? formatIdr(service.priceIdr) : "",
        barber: names.barber.get(b.barberId) ?? "Removed barber",
      };
    });
    return (
      <>
        {/* Laptop: table */}
        <div className="hidden overflow-hidden rounded-lg border bg-surface md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">When</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Service</TableHead>
                <TableHead>Barber</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.booking.id}>
                  <TableCell className="pl-4">
                    <div className="font-medium tabular-nums">{r.time}</div>
                    <div className="text-xs text-muted-foreground">{r.when}</div>
                  </TableCell>
                  <TableCell>
                    <div>{r.customer}</div>
                    <div className="text-xs text-muted-foreground">{r.phone}</div>
                  </TableCell>
                  <TableCell>
                    <div>{r.service}</div>
                    <div className="text-xs text-muted-foreground">{r.price}</div>
                  </TableCell>
                  <TableCell>{r.barber}</TableCell>
                  <TableCell>
                    <BookingStatusBadge status={r.booking.status} />
                  </TableCell>
                  <TableCell>
                    <RowActions
                      booking={r.booking}
                      label={describe(r.booking)}
                      onEdit={() => setEditing(r.booking)}
                      onStatus={(s) => onStatus(r.booking, s)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Phone: cards */}
        <ul className="flex flex-col gap-2 md:hidden">
          {rows.map((r) => (
            <li key={r.booking.id} className="rounded-lg border bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium tabular-nums">{r.time}</p>
                  <p className="text-xs text-muted-foreground">{r.when}</p>
                </div>
                <div className="flex items-center gap-1">
                  <BookingStatusBadge status={r.booking.status} />
                  <RowActions
                    booking={r.booking}
                    label={describe(r.booking)}
                    onEdit={() => setEditing(r.booking)}
                    onStatus={(s) => onStatus(r.booking, s)}
                  />
                </div>
              </div>
              <p className="mt-2 text-sm">
                {r.customer} <span className="text-muted-foreground">{r.phone}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {r.service} with {r.barber} · {r.price}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {rows.length} {rows.length === 1 ? "booking" : "bookings"}
        </p>
      </>
    );
  })();

  return (
    <>
      <PageHeader
        title="Bookings"
        description="All times are in Asia/Jakarta (WIB)."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New booking
          </Button>
        }
      />
      <Filters filters={filters} onChange={(next) => setParams(filtersToParams(next), { replace: true })} />
      {body}

      {editing ? (
        <BookingFormDialog
          key={editing === "new" ? "new" : editing.id}
          booking={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && setCancelling(null)}
        title="Cancel this booking?"
        description={cancelling ? `${describe(cancelling)}. The slot becomes free again. This can't be undone.` : ""}
        confirmLabel="Cancel booking"
        pending={setStatus.isPending}
        onConfirm={() => cancelling && changeStatus(cancelling, "cancelled")}
      />
    </>
  );
}
