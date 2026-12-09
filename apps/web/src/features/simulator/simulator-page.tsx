import type { Message, SimulatorSession } from "@barberbot/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, SendHorizontal } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mergeMessages, useLiveConversation } from "@/features/conversations/queries";
import { MessageList } from "@/features/conversations/message-list";
import { errorMessage } from "@/lib/errors";
import { formatTime } from "@/lib/format";

const SESSION_KEY = ["simulator", "session"] as const;

const EXAMPLES = [
  "Halo, daftar harga dong",
  "Jam buka hari Minggu?",
  "Mau potong rambut besok sore",
  "Book a beard trim on Saturday with Dimas",
  "I'd like a home visit on Friday",
  "Mau potong di rumah besok sore",
  "I want to talk to a human",
];

export function SimulatorPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const session = useQuery({ queryKey: SESSION_KEY, queryFn: api.simulator.session });
  const conversationId = session.data?.conversation.id;

  // Staff replies from the Conversations page arrive through the live subscription.
  useLiveConversation(conversationId);
  const liveMessages = useQuery({
    queryKey: queryKeys.messages(conversationId ?? ""),
    queryFn: () => api.conversations.messages(conversationId ?? ""),
    enabled: Boolean(conversationId),
  });
  const conversation = useQuery({
    queryKey: queryKeys.conversation(conversationId ?? ""),
    queryFn: () => api.conversations.get(conversationId ?? ""),
    enabled: Boolean(conversationId),
  });

  const send = useMutation({
    mutationFn: (message: string) => api.simulator.send(message),
    onSuccess: (result) => {
      queryClient.setQueryData<Message[]>(queryKeys.messages(result.conversationId), (current) =>
        mergeMessages(current, [result.message, ...result.replies]),
      );
      queryClient.setQueryData<SimulatorSession>(SESSION_KEY, (current) =>
        current ? { ...current, messages: mergeMessages(current.messages, [result.message, ...result.replies]) } : current,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(result.conversationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
      if (result.booking) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.bookingsAll });
        toast.success(`Booking created for ${formatTime(result.booking.startAt)}. It's pending in Bookings.`, {
          action: { label: "View", onClick: () => void navigate("/bookings?range=all&status=pending") },
        });
      }
    },
  });

  const messages = liveMessages.data ?? session.data?.messages ?? [];
  const pendingText = send.isPending ? send.variables : undefined;
  const shown: Message[] = pendingText
    ? [
        ...messages,
        {
          id: "pending",
          conversationId: conversationId ?? "",
          sender: "customer",
          text: pendingText,
          sentAt: new Date().toISOString(),
        },
      ]
    : messages;
  const status = conversation.data?.status ?? session.data?.conversation.status ?? "bot";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || send.isPending) return;
    setText("");
    send.mutate(value, {
      onError: (error) => {
        setText(value);
        toast.error(errorMessage(error));
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Simulator"
        description="Chat as a customer. In demo mode a scripted bot answers from the shop's data."
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,24rem)_1fr]">
        <div className="mx-auto flex h-[min(44rem,calc(100dvh-12rem))] w-full max-w-sm flex-col overflow-hidden rounded-[2rem] border-8 border-foreground/90 bg-surface shadow-lg">
          <div className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex size-9 items-center justify-center rounded-full bg-primary-foreground/15 text-sm font-semibold" aria-hidden>
              BB
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">BarberBot Kemang</p>
              <p className="text-xs text-primary-foreground/85" role="status">
                {status === "human" ? "Chatting with our team" : send.isPending ? "typing…" : "Online"}
              </p>
            </div>
          </div>
          {session.isPending ? (
            <div className="flex flex-1 items-center justify-center bg-chat-bg" role="status">
              <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
              <span className="sr-only">Loading chat…</span>
            </div>
          ) : session.isError ? (
            <div className="flex-1 bg-chat-bg p-4">
              <ErrorState error={session.error} onRetry={() => void session.refetch()} />
            </div>
          ) : shown.length === 0 ? (
            <div className="flex flex-1 items-center justify-center bg-chat-bg p-6 text-center text-sm text-muted-foreground">
              Say hello to start. Try one of the examples.
            </div>
          ) : (
            <MessageList
              messages={shown}
              perspective="customer"
              customerName="You"
              typing={send.isPending && status !== "human"}
            />
          )}
          <form onSubmit={onSubmit} className="flex items-center gap-2 border-t bg-surface p-2">
            <label htmlFor="simulator-input" className="sr-only">
              Message as the customer
            </label>
            <Input
              id="simulator-input"
              autoComplete="off"
              placeholder="Type a message"
              value={text}
              maxLength={1000}
              onChange={(e) => setText(e.target.value)}
              disabled={session.isPending || session.isError}
              className="rounded-full"
            />
            <Button type="submit" size="icon-lg" className="rounded-full" disabled={!text.trim() || send.isPending} aria-label="Send">
              {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <SendHorizontal aria-hidden />}
            </Button>
          </form>
        </div>

        <aside className="grid content-start gap-4 text-sm xl:grid-cols-2">
          <section className="rounded-lg border bg-surface p-4">
            <h2 className="text-base font-semibold">Things to try</h2>
            <p className="mt-1 text-muted-foreground">Click one to send it as the customer.</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => (
                <li key={e}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto whitespace-normal py-1.5 text-left font-normal"
                    disabled={session.isPending || session.isError || send.isPending}
                    onClick={() => send.mutate(e)}
                  >
                    “{e}”
                  </Button>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-lg border bg-surface p-4">
            <h2 className="text-base font-semibold">What happens</h2>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
              <li>The bot checks free times against real bookings, opening hours and barber hours.</li>
              <li>After you reply “yes”, it creates a pending booking you can see in Bookings.</li>
              <li>Ask for a home service and the bot takes the address; the visit appears on the Routes page.</li>
              <li>
                Typing “human” or “admin” hands the chat to staff. Reply from Conversations and the answer shows up
                here. Use “Return to bot” there to give the chat back to the bot.
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
