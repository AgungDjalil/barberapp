import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  passwordHash: text("password_hash").notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    token: text("token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: text("expires_at").notNull(),
  },
  (table) => ({
    userIdIdx: index("sessions_user_id_idx").on(table.userId),
  }),
);

export const services = sqliteTable("services", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  priceIdr: integer("price_idr").notNull(),
  active: integer("active", { mode: "boolean" }).notNull(),
});

export const barbers = sqliteTable("barbers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const barberHours = sqliteTable(
  "barber_hours",
  {
    barberId: text("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(),
    open: integer("open", { mode: "boolean" }).notNull(),
    start: text("start"),
    end: text("end"),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.barberId, table.weekday] }),
  }),
);

export const faqEntries = sqliteTable("faq_entries", {
  id: text("id").primaryKey(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  keywords: text("keywords").notNull(),
});

export const openingHours = sqliteTable("opening_hours", {
  weekday: integer("weekday").primaryKey(),
  open: integer("open", { mode: "boolean" }).notNull(),
  start: text("start"),
  end: text("end"),
});

export const customers = sqliteTable("customers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  createdAt: text("created_at").notNull(),
});

export const bookings = sqliteTable("bookings", {
  id: text("id").primaryKey(),
  customerId: text("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  serviceId: text("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "restrict" }),
  barberId: text("barber_id")
    .notNull()
    .references(() => barbers.id, { onDelete: "restrict" }),
  startAt: text("start_at").notNull(),
  endAt: text("end_at").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  visitType: text("visit_type"),
  address: text("address"),
  locationLat: real("location_lat"),
  locationLng: real("location_lng"),
});

export const closures = sqliteTable("closures", {
  id: text("id").primaryKey(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  barberId: text("barber_id").references(() => barbers.id, {
    onDelete: "cascade",
  }),
  reason: text("reason"),
  createdAt: text("created_at").notNull(),
});

export const conversations = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  customerId: text("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  lastCustomerMessageAt: text("last_customer_message_at"),
  lastMessagePreview: text("last_message_preview").notNull(),
  handedOffAt: text("handed_off_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    sender: text("sender").notNull(),
    text: text("text").notNull(),
    sentAt: text("sent_at").notNull(),
  },
  (table) => ({
    conversationIdIdx: index("messages_conversation_id_idx").on(
      table.conversationId,
    ),
  }),
);
