import type { Booking, BookingStatus } from "@barberbot/shared";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { errorMessage } from "@/lib/errors";
import { BOOKING_STATUS_LABELS } from "@/lib/labels";
import { useSetBookingStatus } from "./queries";

export const STATUS_ACTION_LABELS: Record<BookingStatus, string> = {
  pending: "Mark pending",
  confirmed: "Confirm",
  completed: "Mark completed",
  cancelled: "Cancel booking",
};

/**
 * Changes a booking's status with a toast. Cancelling asks first, so render
 * `dialog` somewhere in the tree.
 */
export function useStatusChange(describe: (booking: Booking) => string, onDone?: () => void) {
  const setStatus = useSetBookingStatus();
  const [cancelling, setCancelling] = useState<Booking | null>(null);

  const apply = (booking: Booking, status: BookingStatus) => {
    setStatus.mutate(
      { id: booking.id, status },
      {
        onSuccess: () => {
          toast.success(`Booking ${BOOKING_STATUS_LABELS[status].toLowerCase()}`);
          setCancelling(null);
          onDone?.();
        },
        onError: (error) => {
          toast.error(errorMessage(error));
          setCancelling(null);
        },
      },
    );
  };

  const request = (booking: Booking, status: BookingStatus) => {
    if (status === "cancelled") setCancelling(booking);
    else apply(booking, status);
  };

  const dialog: ReactNode = (
    <ConfirmDialog
      open={cancelling !== null}
      onOpenChange={(open) => !open && setCancelling(null)}
      title="Cancel this booking?"
      description={cancelling ? `${describe(cancelling)}. The slot becomes free again. This can't be undone.` : ""}
      confirmLabel="Cancel booking"
      pending={setStatus.isPending}
      onConfirm={() => cancelling && apply(cancelling, "cancelled")}
    />
  );

  return { request, dialog, pending: setStatus.isPending };
}
