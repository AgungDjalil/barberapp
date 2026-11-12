import type { BookingStatus, ConversationStatus } from "@barberbot/shared";

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const CONVERSATION_STATUS_LABELS: Record<ConversationStatus, string> = {
  bot: "Bot",
  human: "Needs staff",
  closed: "Closed",
};
