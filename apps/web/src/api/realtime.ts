/**
 * Live conversation updates. This is the only file that changes when the
 * backend ships Server-Sent Events.
 *
 * - Mock mode: timers poll the mock API and emit only what changed.
 * - Real mode: an EventSource on GET /conversations/:id/events. EventSource
 *   cannot send headers, so the token goes in `access_token`.
 */
import type { ConversationEvent, ConversationStatus, ID, Message } from "@barberbot/shared";
import { api } from "./client";
import { API_BASE_URL, USE_MOCKS } from "./config";
import { getToken } from "./token";

export type Unsubscribe = () => void;

const MOCK_POLL_MS = 2000;

export function subscribeToConversation(id: ID, onEvent: (event: ConversationEvent) => void): Unsubscribe {
  return USE_MOCKS ? subscribeWithTimers(id, onEvent) : subscribeWithSse(id, onEvent);
}

function subscribeWithTimers(id: ID, onEvent: (event: ConversationEvent) => void): Unsubscribe {
  let stopped = false;
  let seen: Set<ID> | null = null;
  let lastStatus: ConversationStatus | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const tick = async () => {
    try {
      const [conversation, messages] = await Promise.all([api.conversations.get(id), api.conversations.messages(id)]);
      if (stopped) return;
      // First tick sets the baseline; the page already loaded that state.
      if (seen === null) {
        seen = new Set(messages.map((m) => m.id));
      } else {
        for (const message of messages) {
          if (seen.has(message.id)) continue;
          seen.add(message.id);
          onEvent({ type: "message", message });
        }
      }
      if (lastStatus !== null && lastStatus !== conversation.status) {
        onEvent({ type: "status", conversationId: id, status: conversation.status });
      }
      lastStatus = conversation.status;
    } catch {
      // Keep polling; the page shows its own error state for failed loads.
    }
    if (!stopped) timer = setTimeout(() => void tick(), MOCK_POLL_MS);
  };

  void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

function subscribeWithSse(id: ID, onEvent: (event: ConversationEvent) => void): Unsubscribe {
  const params = new URLSearchParams();
  const token = getToken();
  if (token) params.set("access_token", token);
  const source = new EventSource(`${API_BASE_URL}/conversations/${encodeURIComponent(id)}/events?${params.toString()}`);

  source.addEventListener("message", (e: MessageEvent<string>) => {
    try {
      const message = JSON.parse(e.data) as Message;
      onEvent({ type: "message", message });
    } catch {
      // Ignore malformed frames.
    }
  });
  source.addEventListener("status", (e: MessageEvent<string>) => {
    try {
      const data = JSON.parse(e.data) as { status: ConversationStatus };
      onEvent({ type: "status", conversationId: id, status: data.status });
    } catch {
      // Ignore malformed frames.
    }
  });

  return () => source.close();
}
