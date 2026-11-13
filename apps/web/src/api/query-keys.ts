/** One place for every TanStack Query key, so invalidation stays consistent. */
import type { BookingQuery, ConversationQuery, CustomerQuery, ID, RevenueQuery } from "@barberbot/shared";

export const queryKeys = {
  services: ["services"] as const,
  barbers: ["barbers"] as const,
  faq: ["faq"] as const,
  openingHours: ["opening-hours"] as const,
  closures: ["closures"] as const,
  customers: (query: CustomerQuery = {}) => ["customers", query] as const,
  customersAll: ["customers"] as const,
  customer: (id: ID) => ["customer", id] as const,
  bookings: (query: BookingQuery = {}) => ["bookings", query] as const,
  bookingsAll: ["bookings"] as const,
  conversations: (query: ConversationQuery = {}) => ["conversations", query] as const,
  conversationsAll: ["conversations"] as const,
  conversation: (id: ID) => ["conversation", id] as const,
  messages: (id: ID) => ["messages", id] as const,
  stats: ["stats"] as const,
  revenue: (query: RevenueQuery) => ["revenue", query] as const,
};
