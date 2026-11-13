import { BOOKING_TRANSITIONS, type Booking, type BookingStatus } from "@barberbot/shared";
import type { UseQueryResult } from "@tanstack/react-query";
import { House, MoreHorizontal, Pencil } from "lucide-react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatIdr, formatTimeRange } from "@/lib/format";
import type { BookingRefs } from "./use-booking-refs";
import { STATUS_ACTION_LABELS } from "./use-status-change";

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
                {STATUS_ACTION_LABELS[status]}
              </DropdownMenuItem>
            ))}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BookingList({
  query,
  refs,
  emptyDescription,
  onNew,
  onEdit,
  onStatus,
}: {
  query: UseQueryResult<Booking[]>;
  refs: BookingRefs;
  emptyDescription: string;
  onNew: () => void;
  onEdit: (booking: Booking) => void;
  onStatus: (booking: Booking, status: BookingStatus) => void;
}) {
  if (query.isPending) return <LoadingState label="Loading bookings" rows={6} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0) {
    return (
      <EmptyState title="No bookings match" description={emptyDescription} action={<Button onClick={onNew}>New booking</Button>} />
    );
  }
  const rows = query.data.map((b) => {
    const service = refs.service(b.serviceId);
    const customer = refs.customer(b.customerId);
    return {
      booking: b,
      when: formatDate(b.startAt),
      time: formatTimeRange(b.startAt, b.endAt),
      customer: customer?.name ?? "Unknown customer",
      phone: customer?.phone ?? "",
      service: service?.name ?? "Deleted service",
      price: service ? formatIdr(service.priceIdr) : "",
      barber: refs.barber(b.barberId)?.name ?? "Removed barber",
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
                  {r.booking.visitType === "home" ? (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <House className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{r.booking.address}</span>
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">{r.phone}</div>
                  )}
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
                    label={refs.describe(r.booking)}
                    onEdit={() => onEdit(r.booking)}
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
                  label={refs.describe(r.booking)}
                  onEdit={() => onEdit(r.booking)}
                  onStatus={(s) => onStatus(r.booking, s)}
                />
              </div>
            </div>
            <p className="mt-2 text-sm">
              {r.customer}
              {r.booking.visitType === "home" ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <House className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{r.booking.address}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">{r.phone}</span>
              )}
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
}
