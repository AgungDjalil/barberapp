/** The Simulator: chat as the demo customer; the scripted agent answers. */
import {
  simulatorMessageInputSchema,
  type Conversation,
  type Message,
  type SimulatorSendResponse,
  type SimulatorSession,
} from "@barberbot/shared";
import { http } from "msw/http";
import { delay } from "msw/utils/delay";
import { runAgent } from "../agent";
import type { MockDb } from "../db";
import { API, authenticate, fail, json, latency, readBody } from "../http";
import { getDb, mutate, newId } from "../store";

function ensureConversation(db: MockDb, now: Date): Conversation {
  const existing = db.conversations.find((c) => c.customerId === db.simulatorCustomerId);
  if (existing) return existing;
  const conversation: Conversation = {
    id: newId("cnv"),
    customerId: db.simulatorCustomerId,
    status: "bot",
    lastCustomerMessageAt: null,
    lastMessagePreview: "",
    handedOffAt: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  mutate((state) => state.conversations.push(conversation));
  return conversation;
}

export const simulatorHandlers = [
  http.get(`${API}/simulator/session`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const db = getDb();
    const customer = db.customers.find((c) => c.id === db.simulatorCustomerId);
    if (!customer) return fail("NOT_FOUND", "The Simulator customer is missing. Clear site data to reseed.");
    const conversation = ensureConversation(db, new Date());
    const session: SimulatorSession = {
      customer,
      conversation,
      messages: db.messages.filter((m) => m.conversationId === conversation.id).sort((a, b) => a.sentAt.localeCompare(b.sentAt)),
    };
    return json(session);
  }),

  http.post(`${API}/simulator/messages`, async ({ request }) => {
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, simulatorMessageInputSchema);
    if (!body.ok) return body.response;
    // A short pause so the typing indicator shows.
    await delay(600 + Math.floor(Math.random() * 500));

    const db = getDb();
    const now = new Date();
    const conversation = ensureConversation(db, now);
    const customerMessage: Message = {
      id: newId("msg"),
      conversationId: conversation.id,
      sender: "customer",
      text: body.data.text,
      sentAt: now.toISOString(),
    };

    const result = mutate((state) => {
      state.messages.push(customerMessage);
      // A customer writing again reopens a closed conversation with the bot.
      const status = conversation.status === "closed" ? "bot" : conversation.status;
      Object.assign(conversation, {
        status,
        lastCustomerMessageAt: customerMessage.sentAt,
        lastMessagePreview: customerMessage.text,
        updatedAt: customerMessage.sentAt,
      });
      if (status === "human") return { replies: [] as Message[], booking: null };

      const agent = runAgent(state, conversation, body.data.text, now);
      const replies: Message[] = agent.replies.map((text, i) => ({
        id: newId("msg"),
        conversationId: conversation.id,
        sender: "bot",
        text,
        sentAt: new Date(now.getTime() + (i + 1) * 1000).toISOString(),
      }));
      state.messages.push(...replies);
      const last = replies[replies.length - 1];
      if (last) Object.assign(conversation, { lastMessagePreview: last.text, updatedAt: last.sentAt });
      if (agent.handoff) Object.assign(conversation, { status: "human", handedOffAt: now.toISOString() });
      return { replies, booking: agent.booking };
    });

    const response: SimulatorSendResponse = {
      conversationId: conversation.id,
      message: customerMessage,
      replies: result.replies,
      booking: result.booking,
    };
    return json(response, 201);
  }),
];
