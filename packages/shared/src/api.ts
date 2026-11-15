/**
 * Response shapes, query parameters and errors for the REST API.
 * Base path: /api. Authenticated requests send `Authorization: Bearer <token>`.
 * Success responses are the plain JSON body below. Error responses use
 * `ApiErrorBody` with a matching HTTP status. See docs/api-contract.md.
 */
import type {
  Booking,
  BookingStatus,
  Conversation,
  ConversationStatus,
  Customer,
  ID,
  ISODate,
  ISODateTime,
  Message,
  User,
} from "./domain.js";

export const API_ERROR_CODES = [
  "VALIDATION", // 400
  "UNAUTHORIZED", // 401
  "FORBIDDEN", // 403
  "NOT_FOUND", // 404
  "CONFLICT", // 409: slot taken, or item still in use
  "INVALID_STATE", // 409: action not allowed in the current status
  "OUTSIDE_HOURS", // 422: outside opening or barber hours
  "IN_PAST", // 422: booking starts in the past
  "WINDOW_EXPIRED", // 422: customer's last message is older than 24 hours
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  /** Field-level messages for VALIDATION errors, keyed by dotted path. */
  fieldErrors?: Record<string, string>;
}

// ---- auth ----
export interface LoginResponse {
  token: string;
  user: User;
}

// ---- customers ----
export interface CustomerQuery {
  search?: string;
}

// ---- bookings ----
export interface BookingQuery {
  /** Inclusive start date in shop time. */
  from?: ISODate;
  /** Inclusive end date in shop time. */
  to?: ISODate;
  barberId?: ID;
  status?: BookingStatus;
  /** Only bookings for this customer. */
  customerId?: ID;
}

// ---- availability ----
export interface AvailabilityQuery {
  serviceId: ID;
  date: ISODate;
  /** Omit to get slots for every barber. */
  barberId?: ID;
  /** Booking being edited: its own slot counts as free. */
  excludeBookingId?: ID;
}

export interface AvailabilitySlot {
  barberId: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
}

export interface AvailabilityResponse {
  date: ISODate;
  serviceId: ID;
  slots: AvailabilitySlot[];
}

// ---- conversations ----
export interface ConversationQuery {
  status?: ConversationStatus;
  /** Matches customer name, phone or message text. */
  search?: string;
}

export interface ConversationListItem extends Conversation {
  customer: Customer;
}

/** Events pushed on /conversations/:id/events (SSE later, timers in mock mode). */
export type ConversationEvent =
  | { type: "message"; message: Message }
  | { type: "status"; conversationId: ID; status: ConversationStatus };

// ---- simulator ----
export interface SimulatorSendResponse {
  conversationId: ID;
  /** The customer's message as stored. */
  message: Message;
  /** Bot replies. Empty when the conversation is with a human. */
  replies: Message[];
  /** Set when the bot created a booking in this turn. */
  booking: Booking | null;
}

export interface SimulatorSession {
  customer: Customer;
  conversation: Conversation;
  messages: Message[];
}

// ---- stats ----
export interface StatsOverview {
  bookingsToday: number;
  bookingsThisWeek: number;
  /** 0..1. Conversations started in the last 7 days that reached a human. */
  handoffRate: number;
  waitingForHuman: ConversationListItem[];
}

// ---- revenue stats ----
export interface RevenueQuery {
  /** Inclusive start date in shop time. */
  from: ISODate;
  /** Inclusive end date in shop time. */
  to: ISODate;
}

/** One barber's or service's share of the revenue. */
export interface RevenueSlice {
  id: ID;
  revenueIdr: number;
  count: number;
}

export interface RevenueStats {
  from: ISODate;
  to: ISODate;
  /** Completed bookings only, priced at the service's current priceIdr. */
  totalRevenueIdr: number;
  bookingsCompleted: number;
  bookingsCancelled: number;
  /** cancelled / (completed + cancelled) among bookings starting in the range; 0 when there are neither. */
  cancelRate: number;
  byBarber: RevenueSlice[];
  byService: RevenueSlice[];
}
