/**
 * Domain entities shared by the web app, the mock API and (later) the NestJS
 * backend. All timestamps are ISO 8601 strings in UTC ("2026-11-12T03:00:00.000Z").
 * The shop runs in Asia/Jakarta (UTC+7, no daylight saving). Prices are whole
 * Indonesian rupiah.
 */

export const SHOP_TIMEZONE = "Asia/Jakarta";
export const SHOP_UTC_OFFSET_MINUTES = 7 * 60;
export const SHOP_CURRENCY = "IDR";
/** Bookings start on multiples of this many minutes. */
export const SLOT_STEP_MINUTES = 15;
/** Staff can only reply within this window after the customer's last message. */
export const REPLY_WINDOW_HOURS = 24;

export type ID = string;
/** ISO 8601 date-time in UTC. */
export type ISODateTime = string;
/** Calendar date in the shop's timezone, "YYYY-MM-DD". */
export type ISODate = string;
/** Wall-clock time in the shop's timezone, "HH:mm" (24h). */
export type HHmm = string;

/** 0 = Monday ... 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const satisfies readonly Weekday[];
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: "Monday",
  1: "Tuesday",
  2: "Wednesday",
  3: "Thursday",
  4: "Friday",
  5: "Saturday",
  6: "Sunday",
};

export const ROLES = ["admin", "staff"] as const;
export type Role = (typeof ROLES)[number];

/** Where a service happens: at the shop, or the barber travels to the customer. */
export const VISIT_TYPES = ["shop", "home"] as const;
export type VisitType = (typeof VISIT_TYPES)[number];

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Jl. Kemang Raya No. 18, South Jakarta. */
export const SHOP_GEO: GeoPoint = { lat: -6.2607, lng: 106.815 };

export const BOOKING_STATUSES = ["pending", "confirmed", "cancelled", "completed"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Allowed booking status changes. Cancelled and completed are final. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["completed", "cancelled"],
  cancelled: [],
  completed: [],
};

export const CONVERSATION_STATUSES = ["bot", "human", "closed"] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const MESSAGE_SENDERS = ["customer", "bot", "staff"] as const;
export type MessageSender = (typeof MESSAGE_SENDERS)[number];

/** Hours for one weekday. When `open` is false, start and end are ignored. */
export interface DayHours {
  weekday: Weekday;
  open: boolean;
  start: HHmm;
  end: HHmm;
}

/** Always 7 entries, one per weekday, ordered Monday to Sunday. */
export type WeeklyHours = DayHours[];

export interface User {
  id: ID;
  email: string;
  name: string;
  role: Role;
}

export interface Service {
  id: ID;
  name: string;
  durationMinutes: number;
  priceIdr: number;
  active: boolean;
}

export interface Barber {
  id: ID;
  name: string;
  /** Working days and hours. A closed day means the barber does not work. */
  hours: WeeklyHours;
}

export interface FaqEntry {
  id: ID;
  question: string;
  answer: string;
  /** Words the bot matches against customer messages (any language). */
  keywords: string[];
}

export interface Customer {
  id: ID;
  name: string;
  /** WhatsApp number in E.164 form, e.g. "+6281234567890". */
  phone: string;
  createdAt: ISODateTime;
}

export interface Booking {
  id: ID;
  customerId: ID;
  serviceId: ID;
  barberId: ID;
  startAt: ISODateTime;
  /** startAt + the service duration at the time of booking. */
  endAt: ISODateTime;
  status: BookingStatus;
  createdAt: ISODateTime;
  /** Absent means a shop visit. Home visits are created by the bot. */
  visitType?: VisitType;
  /** The customer's address for a home visit. */
  address?: string;
  /** Shop geocode of the address; null when geocoding failed. */
  location?: GeoPoint | null;
}

/** The shop or one barber is closed for whole calendar days, from/to inclusive. */
export interface Closure {
  id: ID;
  fromDate: ISODate;
  toDate: ISODate;
  /** Absent means the whole shop. */
  barberId?: ID;
  reason?: string;
  createdAt: ISODateTime;
}

export interface Conversation {
  id: ID;
  customerId: ID;
  status: ConversationStatus;
  /** Null when the customer has not written yet. */
  lastCustomerMessageAt: ISODateTime | null;
  lastMessagePreview: string;
  /** When the conversation last went to `human`. Null if it never did. */
  handedOffAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Message {
  id: ID;
  conversationId: ID;
  sender: MessageSender;
  text: string;
  sentAt: ISODateTime;
}
