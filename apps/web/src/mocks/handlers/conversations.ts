/** Conversations, messages and dashboard stats. */
import {
  CONVERSATION_STATUSES,
  REPLY_WINDOW_HOURS,
  staffReplyInputSchema,
  type Conversation,
  type ConversationListItem,
  type ConversationStatus,
  type Message,
  type RevenueStats,
  type StatsOverview,
} from "@barberbot/shared";
import { http } from "msw/http";
import { addDays, shopToday, startOfShopWeek, toShopParts } from "@/lib/time";
import type { MockDb } from "../db";
import { API, authenticate, fail, json, latency, param, readBody } from "../http";
import { getDb, mutate, newId } from "../store";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isStatus = (value: string): value is ConversationStatus =>
  (CONVERSATION_STATUSES as readonly string[]).includes(value);

export function toListItem(db: MockDb, conversation: Conversation): ConversationListItem | null {
  const customer = db.customers.find((c) => c.id === conversation.customerId);
  return customer ? { ...conversation, customer } : null;
}

export function replyWindowOpen(conversation: Conversation, now: Date): boolean {
  if (!conversation.lastCustomerMessageAt) return false;
  return now.getTime() - Date.parse(conversation.lastCustomerMessageAt) < REPLY_WINDOW_HOURS * 3_600_000;
}

const CUSTOMER_REPLIES = {
  en: ["Great, thank you!", "Okay, got it. Thanks!", "Perfect, see you then."],
  id: ["Oke kak, terima kasih!", "Siap, makasih ya kak.", "Baik kak, sampai ketemu."],
};

/**
 * Demo realism: a seeded customer answers a staff reply a few seconds later,
 * so the live thread visibly updates. The Simulator's customer is the user.
 */
function scheduleCustomerReply(conversationId: string): void {
  setTimeout(() => {
    const db = getDb();
    const conversation = db.conversations.find((c) => c.id === conversationId);
    if (!conversation || conversation.status !== "human" || conversation.customerId === db.simulatorCustomerId) return;
    const history = db.messages.filter((m) => m.conversationId === conversationId && m.sender === "customer");
    const indonesian = history.some((m) => /\b(kak|mau|bisa|ya|saya|terima|makasih|tolong)\b/i.test(m.text));
    const options = indonesian ? CUSTOMER_REPLIES.id : CUSTOMER_REPLIES.en;
    const message: Message = {
      id: newId("msg"),
      conversationId,
      sender: "customer",
      text: options[history.length % options.length] ?? options[0] ?? "",
      sentAt: new Date().toISOString(),
    };
    mutate((state) => {
      state.messages.push(message);
      Object.assign(conversation, {
        lastCustomerMessageAt: message.sentAt,
        lastMessagePreview: message.text,
        updatedAt: message.sentAt,
      });
    });
  }, 4000 + Math.floor(Math.random() * 2000));
}

export const conversationHandlers = [
  http.get(`${API}/conversations`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const q = new URL(request.url).searchParams;
    const status = q.get("status");
    const search = (q.get("search") ?? "").trim().toLowerCase();
    if (status && !isStatus(status)) return fail("VALIDATION", `Unknown status "${status}".`);
    const db = getDb();
    const items = db.conversations
      .filter((c) => !status || c.status === status)
      .map((c) => toListItem(db, c))
      .filter((c): c is ConversationListItem => c !== null)
      .filter((c) => {
        if (!search) return true;
        if (c.customer.name.toLowerCase().includes(search) || c.customer.phone.includes(search)) return true;
        return db.messages.some((m) => m.conversationId === c.id && m.text.toLowerCase().includes(search));
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return json(items);
  }),

  http.get(`${API}/conversations/:id`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const db = getDb();
    const conversation = db.conversations.find((c) => c.id === param(params.id));
    const item = conversation ? toListItem(db, conversation) : null;
    return item ? json(item) : fail("NOT_FOUND", "This conversation no longer exists.");
  }),

  http.post(`${API}/conversations/:id/takeover`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const conversation = getDb().conversations.find((c) => c.id === param(params.id));
    if (!conversation) return fail("NOT_FOUND", "This conversation no longer exists.");
    if (conversation.status === "closed") return fail("INVALID_STATE", "This conversation is closed.");
    if (conversation.status === "human") return json(conversation);
    const now = new Date().toISOString();
    const updated = mutate(() => Object.assign(conversation, { status: "human", handedOffAt: now, updatedAt: now }));
    return json(updated);
  }),

  http.post(`${API}/conversations/:id/return-to-bot`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const conversation = getDb().conversations.find((c) => c.id === param(params.id));
    if (!conversation) return fail("NOT_FOUND", "This conversation no longer exists.");
    if (conversation.status === "bot") return json(conversation);
    if (conversation.status === "closed") return fail("INVALID_STATE", "This conversation is closed.");
    const updated = mutate(() =>
      Object.assign(conversation, { status: "bot", updatedAt: new Date().toISOString() }),
    );
    return json(updated);
  }),

  http.get(`${API}/conversations/:id/messages`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const id = param(params.id);
    const db = getDb();
    if (!db.conversations.some((c) => c.id === id)) return fail("NOT_FOUND", "This conversation no longer exists.");
    const messages = db.messages.filter((m) => m.conversationId === id).sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    return json(messages);
  }),

  http.post(`${API}/conversations/:id/messages`, async ({ request, params }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, staffReplyInputSchema);
    if (!body.ok) return body.response;
    const conversation = getDb().conversations.find((c) => c.id === param(params.id));
    if (!conversation) return fail("NOT_FOUND", "This conversation no longer exists.");
    if (conversation.status !== "human") {
      return fail("INVALID_STATE", "Take over the conversation before replying.");
    }
    const now = new Date();
    if (!replyWindowOpen(conversation, now)) {
      return fail(
        "WINDOW_EXPIRED",
        `WhatsApp only allows replies within ${REPLY_WINDOW_HOURS} hours of the customer's last message.`,
      );
    }
    const message: Message = {
      id: newId("msg"),
      conversationId: conversation.id,
      sender: "staff",
      text: body.data.text,
      sentAt: now.toISOString(),
    };
    mutate((db) => {
      db.messages.push(message);
      Object.assign(conversation, { lastMessagePreview: message.text, updatedAt: message.sentAt });
    });
    scheduleCustomerReply(conversation.id);
    return json(message, 201);
  }),

  http.get(`${API}/stats/overview`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const db = getDb();
    const now = new Date();
    const today = shopToday(now);
    const weekStart = startOfShopWeek(today);
    const weekEnd = addDays(weekStart, 6);
    const active = db.bookings.filter((b) => b.status !== "cancelled");
    const dates = active.map((b) => toShopParts(b.startAt).date);
    const sevenDaysAgo = now.getTime() - 7 * 24 * 3_600_000;
    const recent = db.conversations.filter((c) => Date.parse(c.createdAt) >= sevenDaysAgo);
    const stats: StatsOverview = {
      bookingsToday: dates.filter((d) => d === today).length,
      bookingsThisWeek: dates.filter((d) => d >= weekStart && d <= weekEnd).length,
      handoffRate: recent.length === 0 ? 0 : recent.filter((c) => c.handedOffAt !== null).length / recent.length,
      waitingForHuman: db.conversations
        .filter((c) => c.status === "human")
        .map((c) => toListItem(db, c))
        .filter((c): c is ConversationListItem => c !== null)
        .sort((a, b) => (a.lastCustomerMessageAt ?? "").localeCompare(b.lastCustomerMessageAt ?? "")),
    };
    return json(stats);
  }),

  http.get(`${API}/stats/revenue`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const q = new URL(request.url).searchParams;
    const from = q.get("from") ?? "";
    const to = q.get("to") ?? "";
    if (!DATE.test(from) || !DATE.test(to)) {
      return fail("VALIDATION", "Pick a date range.", {
        ...(DATE.test(from) ? {} : { from: "Pick a start date." }),
        ...(DATE.test(to) ? {} : { to: "Pick an end date." }),
      });
    }
    if (from > to) return fail("VALIDATION", "The start date must be on or before the end date.");
    const db = getDb();
    const priceOf = (serviceId: string): number => db.services.find((s) => s.id === serviceId)?.priceIdr ?? 0;
    const inRange = db.bookings.filter((b) => {
      const d = toShopParts(b.startAt).date;
      return d >= from && d <= to;
    });
    const completed = inRange.filter((b) => b.status === "completed");
    const cancelled = inRange.filter((b) => b.status === "cancelled");
    const slice = (key: "barberId" | "serviceId"): { id: string; revenueIdr: number; count: number }[] => {
      const byId = new Map<string, { id: string; revenueIdr: number; count: number }>();
      for (const b of completed) {
        const id = b[key];
        const entry = byId.get(id) ?? { id, revenueIdr: 0, count: 0 };
        entry.revenueIdr += priceOf(b.serviceId);
        entry.count += 1;
        byId.set(id, entry);
      }
      return [...byId.values()].sort((a, b) => b.revenueIdr - a.revenueIdr || a.id.localeCompare(b.id));
    };
    const stats: RevenueStats = {
      from,
      to,
      totalRevenueIdr: completed.reduce((sum, b) => sum + priceOf(b.serviceId), 0),
      bookingsCompleted: completed.length,
      bookingsCancelled: cancelled.length,
      cancelRate: completed.length + cancelled.length === 0 ? 0 : cancelled.length / (completed.length + cancelled.length),
      byBarber: slice("barberId"),
      byService: slice("serviceId"),
    };
    return json(stats);
  }),
];
