import { BOOKING_TRANSITIONS, type Booking, type BookingStatus } from "@barberbot/shared";
import { House, Pencil } from "lucide-react";
import { BookingStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatDuration, formatIdr, formatTimeRange } from "@/lib/format";
import type { BookingRefs } from "./use-booking-refs";
import { STATUS_ACTION_LABELS } from "./use-status-change";

export function BookingDetailsDialog({
  booking,
  refs,
  pending,
  onClose,
  onEdit,
  onStatus,
}: {
  booking: Booking;
  refs: BookingRefs;
  pending: boolean;
  onClose: () => void;
  onEdit: () => void;
  onStatus: (status: BookingStatus) => void;
}) {
  const service = refs.service(booking.serviceId);
  const customer = refs.customer(booking.customerId);
  const barber = refs.barber(booking.barberId);
  const editable = booking.status === "pending" || booking.status === "confirmed";
  const transitions = BOOKING_TRANSITIONS[booking.status];

  const rows: [string, string][] = [
    ["When", `${formatDate(booking.startAt)}, ${formatTimeRange(booking.startAt, booking.endAt)}`],
    ["Customer", customer ? `${customer.name} · ${customer.phone}` : "Unknown customer"],
    [
      "Service",
      service ? `${service.name} · ${formatDuration(service.durationMinutes)} · ${formatIdr(service.priceIdr)}` : "Deleted service",
    ],
    ["Barber", barber?.name ?? "Removed barber"],
    ...(booking.visitType === "home" ? ([["Address", booking.address ?? "—"]] as [string, string][]) : []),
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            Booking <BookingStatusBadge status={booking.status} />
            {booking.visitType === "home" ? (
              <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                <House className="size-3" aria-hidden /> Home visit
              </span>
            ) : null}
          </DialogTitle>
          <DialogDescription>Times are in Asia/Jakarta (WIB).</DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col gap-3 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[5.5rem_1fr] gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {editable || transitions.length > 0 ? (
          <DialogFooter className="flex-wrap gap-2 sm:justify-start">
            {editable ? (
              <Button variant="outline" onClick={onEdit}>
                <Pencil aria-hidden /> Edit
              </Button>
            ) : null}
            {transitions.map((status) => (
              <Button
                key={status}
                variant={status === "cancelled" ? "destructive" : status === "confirmed" ? "default" : "outline"}
                disabled={pending}
                onClick={() => onStatus(status)}
              >
                {STATUS_ACTION_LABELS[status]}
              </Button>
            ))}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
