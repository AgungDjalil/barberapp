import type { Conversation } from "@barberbot/shared";
import { Info, Loader2, SendHorizontal } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { replyBlock } from "./reply-rules";

const MAX = 1000;

/**
 * Staff reply box. Disabled with an explanation when the bot has the chat,
 * the chat is closed, or the 24-hour WhatsApp window has passed.
 */
export function ReplyBox({
  conversation,
  onSend,
  now,
}: {
  conversation: Pick<Conversation, "status" | "lastCustomerMessageAt">;
  /** Resolves when sent; rejects to keep the text. */
  onSend: (text: string) => Promise<unknown>;
  now?: Date;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const id = useId();
  const block = replyBlock(conversation, now);
  const disabled = block !== null;
  const trimmed = text.trim();

  const send = async () => {
    if (disabled || sending || !trimmed) return;
    setSending(true);
    try {
      await onSend(trimmed);
      setText("");
    } catch {
      // The caller shows the error; keep the draft.
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <form
      className="flex flex-col gap-2 border-t bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {block ? (
        <p id={`${id}-reason`} className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground" role="status">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {block.message}
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        <label htmlFor={`${id}-text`} className="sr-only">
          Reply to customer
        </label>
        <Textarea
          id={`${id}-text`}
          rows={2}
          maxLength={MAX}
          placeholder={disabled ? "Replying is turned off" : "Write a reply… (Enter to send, Shift+Enter for a new line)"}
          value={text}
          disabled={disabled || sending}
          aria-describedby={block ? `${id}-reason` : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-11 resize-none"
        />
        <Button type="submit" size="icon-lg" disabled={disabled || sending || !trimmed} aria-label="Send reply">
          {sending ? <Loader2 className="animate-spin" aria-hidden /> : <SendHorizontal aria-hidden />}
        </Button>
      </div>
    </form>
  );
}
