import type { Message, MessageSender } from "@barberbot/shared";
import { Bot, UserRound } from "lucide-react";
import { useEffect, useRef } from "react";
import { formatDate, formatTime } from "@/lib/format";
import { toShopParts } from "@/lib/time";
import { cn } from "@/lib/utils";

/**
 * WhatsApp-style thread. `perspective` decides which side is "mine":
 * the dashboard shows the customer on the left, the Simulator on the right.
 */
export function MessageList({
  messages,
  perspective,
  customerName,
  typing = false,
}: {
  messages: Message[];
  perspective: "staff" | "customer";
  customerName: string;
  typing?: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, typing]);

  const items: ({ kind: "day"; label: string; key: string } | { kind: "message"; message: Message })[] = [];
  let lastDay = "";
  for (const message of messages) {
    const day = toShopParts(message.sentAt).date;
    if (day !== lastDay) {
      items.push({ kind: "day", label: formatDate(message.sentAt), key: `day-${day}` });
      lastDay = day;
    }
    items.push({ kind: "message", message });
  }

  const senderLabel: Record<MessageSender, string> = {
    customer: perspective === "customer" ? "You" : customerName,
    bot: "Bot",
    staff: "Staff",
  };

  return (
    <div className="flex-1 overflow-y-auto bg-chat-bg px-3 py-4 sm:px-4">
      <ol className="flex flex-col gap-2" role="log" aria-live="polite" aria-label="Messages">
        {items.map((item) => {
          if (item.kind === "day") {
            return (
              <li key={item.key} className="my-2 self-center rounded-md bg-surface/90 px-2.5 py-1 text-xs text-muted-foreground shadow-xs">
                {item.label}
              </li>
            );
          }
          const { message } = item;
          const mine = perspective === "staff" ? message.sender !== "customer" : message.sender === "customer";
          return (
            <li key={message.id} className={cn("flex max-w-[85%] flex-col sm:max-w-[75%]", mine ? "self-end items-end" : "self-start items-start")}>
              <div
                className={cn(
                  "rounded-xl px-3 py-2 text-sm shadow-xs",
                  message.sender === "customer" && "bg-surface text-foreground",
                  message.sender === "bot" && "bg-primary-soft text-foreground ring-1 ring-primary/15",
                  message.sender === "staff" && "bg-primary text-primary-foreground",
                  mine ? "rounded-tr-sm" : "rounded-tl-sm",
                )}
              >
                <p
                  className={cn(
                    "mb-0.5 flex items-center gap-1 text-xs font-semibold",
                    message.sender === "staff" ? "text-primary-foreground/90" : "text-accent-foreground",
                    message.sender === "customer" && "text-muted-foreground",
                  )}
                >
                  {message.sender === "bot" ? <Bot className="size-3.5" aria-hidden /> : null}
                  {message.sender === "staff" ? <UserRound className="size-3.5" aria-hidden /> : null}
                  {senderLabel[message.sender]}
                </p>
                <p className="break-words whitespace-pre-line">{message.text}</p>
                <p
                  className={cn(
                    "mt-1 text-right text-xs tabular-nums",
                    message.sender === "staff" ? "text-primary-foreground/80" : "text-muted-foreground",
                  )}
                >
                  <time dateTime={message.sentAt}>{formatTime(message.sentAt)}</time>
                </p>
              </div>
            </li>
          );
        })}
        {typing ? (
          <li className="self-start rounded-xl rounded-tl-sm bg-primary-soft px-3 py-2 text-sm text-muted-foreground shadow-xs">
            <span className="sr-only">The bot is typing</span>
            <span aria-hidden className="inline-flex gap-1">
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
            </span>
          </li>
        ) : null}
      </ol>
      <div ref={endRef} />
    </div>
  );
}
