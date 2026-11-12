import type { BookingStatus, ConversationStatus } from "@barberbot/shared";
import { BOOKING_STATUS_LABELS as B, CONVERSATION_STATUS_LABELS as C } from "@/lib/labels";
import { cn } from "@/lib/utils";

const BOOKING: Record<BookingStatus, { label: string; className: string }> = {
  pending: { label: B.pending, className: "bg-warning-soft text-warning" },
  confirmed: { label: B.confirmed, className: "bg-primary-soft text-accent-foreground" },
  completed: { label: B.completed, className: "bg-success-soft text-success" },
  cancelled: { label: B.cancelled, className: "bg-muted text-muted-foreground line-through decoration-1" },
};

const CONVERSATION: Record<ConversationStatus, { label: string; className: string }> = {
  bot: { label: C.bot, className: "bg-primary-soft text-accent-foreground" },
  human: { label: C.human, className: "bg-warning-soft text-warning" },
  closed: { label: C.closed, className: "bg-muted text-muted-foreground" },
};

function Pill({ label, className }: { label: string; className: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", className)}>
      {label}
    </span>
  );
}

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <Pill {...BOOKING[status]} />;
}

export function ConversationStatusBadge({ status }: { status: ConversationStatus }) {
  return <Pill {...CONVERSATION[status]} />;
}
