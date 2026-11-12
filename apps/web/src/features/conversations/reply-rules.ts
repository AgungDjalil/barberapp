import { REPLY_WINDOW_HOURS, type Conversation } from "@barberbot/shared";
import { formatDateTime } from "@/lib/format";

export type ReplyBlock = { reason: "bot" | "closed" | "window"; message: string } | null;

/** Why staff cannot reply right now, or null when they can. Mirrors the API rules. */
export function replyBlock(
  conversation: Pick<Conversation, "status" | "lastCustomerMessageAt">,
  now: Date = new Date(),
): ReplyBlock {
  if (conversation.status === "closed") {
    return { reason: "closed", message: "This conversation is closed. It reopens when the customer writes again." };
  }
  const last = conversation.lastCustomerMessageAt;
  if (!last || now.getTime() - Date.parse(last) >= REPLY_WINDOW_HOURS * 3_600_000) {
    return {
      reason: "window",
      message: last
        ? `The customer's last message was on ${formatDateTime(last)}, more than ${REPLY_WINDOW_HOURS} hours ago. WhatsApp only allows free-form replies within ${REPLY_WINDOW_HOURS} hours of the customer's last message, so you can reply once they write again.`
        : "The customer hasn't written yet. WhatsApp only allows replies after the customer's first message.",
    };
  }
  if (conversation.status === "bot") {
    return { reason: "bot", message: "The bot is handling this chat. Take over to reply yourself." };
  }
  return null;
}
