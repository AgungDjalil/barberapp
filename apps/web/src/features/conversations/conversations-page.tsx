import { CONVERSATION_STATUSES, type ConversationListItem, type ConversationStatus } from "@barberbot/shared";
import { ArrowLeft, Bot, Search, UserRoundCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ConversationStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { formatDate, formatTime } from "@/lib/format";
import { CONVERSATION_STATUS_LABELS } from "@/lib/labels";
import { shopToday, toShopParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { MessageList } from "./message-list";
import {
  useConversation,
  useConversations,
  useLiveConversation,
  useMessages,
  useReturnToBot,
  useSendReply,
  useTakeOver,
} from "./queries";
import { ReplyBox } from "./reply-box";

function shortWhen(iso: string): string {
  return toShopParts(iso).date === shopToday() ? formatTime(iso) : formatDate(iso).replace(/, \d{4}$/, "");
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function ConversationList({ activeId }: { activeId: string | undefined }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const statusParam = params.get("status");
  const status = (CONVERSATION_STATUSES as readonly string[]).includes(statusParam ?? "")
    ? (statusParam as ConversationStatus)
    : undefined;
  const [search, setSearch] = useState(params.get("q") ?? "");
  const debounced = useDebounced(search.trim(), 300);
  const query = useConversations({ status, search: debounced || undefined });

  useEffect(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (debounced) next.set("q", debounced);
        else next.delete("q");
        return next;
      },
      { replace: true },
    );
  }, [debounced, setParams]);

  const setStatus = (value: ConversationStatus | undefined) => {
    const next = new URLSearchParams(params);
    if (value) next.set("status", value);
    else next.delete("status");
    setParams(next, { replace: true });
  };

  const filters: { value: ConversationStatus | undefined; label: string }[] = [
    { value: undefined, label: "All" },
    ...CONVERSATION_STATUSES.map((s) => ({ value: s, label: CONVERSATION_STATUS_LABELS[s] })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 border-b p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <label htmlFor="conversation-search" className="sr-only">
            Search conversations
          </label>
          <Input
            id="conversation-search"
            type="search"
            placeholder="Search name, phone or message"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <Button
              key={f.label}
              size="sm"
              variant={status === f.value ? "default" : "outline"}
              aria-pressed={status === f.value}
              onClick={() => setStatus(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {query.isPending ? (
          <LoadingState label="Loading conversations" rows={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.length === 0 ? (
          <EmptyState
            title="No conversations"
            description={debounced || status ? "Nothing matches this search or filter." : "Chats appear here when customers message the shop."}
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {query.data.map((c) => (
              <li key={c.id}>
                <ConversationRow conversation={c} active={c.id === activeId} search={location.search} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ConversationRow({
  conversation: c,
  active,
  search,
}: {
  conversation: ConversationListItem;
  active: boolean;
  search: string;
}) {
  return (
    <NavLink
      to={`/conversations/${c.id}${search}`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-col gap-1 rounded-md px-3 py-2.5 transition-colors",
        active ? "bg-primary-soft" : "hover:bg-muted",
        c.status === "human" && !active && "bg-warning-soft/60",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{c.customer.name}</span>
        <time dateTime={c.updatedAt} className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {shortWhen(c.updatedAt)}
        </time>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm text-muted-foreground">{c.lastMessagePreview || "No messages yet"}</span>
        <ConversationStatusBadge status={c.status} />
      </div>
    </NavLink>
  );
}

function Thread({ id }: { id: string }) {
  const location = useLocation();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const takeOver = useTakeOver();
  const returnToBot = useReturnToBot();
  const reply = useSendReply(id);
  useLiveConversation(id);

  if (conversation.isPending || messages.isPending) {
    return (
      <div className="p-4">
        <LoadingState label="Loading conversation" rows={5} />
      </div>
    );
  }
  if (conversation.isError || messages.isError) {
    return (
      <div className="p-4">
        <ErrorState
          error={conversation.error ?? messages.error}
          onRetry={() => {
            void conversation.refetch();
            void messages.refetch();
          }}
        />
      </div>
    );
  }

  const c = conversation.data;
  const act = (mutation: typeof takeOver, success: string) =>
    mutation.mutate(c.id, {
      onSuccess: () => toast.success(success),
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b bg-surface px-3 py-2.5">
        <Button asChild variant="ghost" size="icon" className="lg:hidden">
          <Link to={`/conversations${location.search}`} aria-label="Back to conversations">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{c.customer.name}</h2>
          <p className="text-xs text-muted-foreground">{c.customer.phone}</p>
        </div>
        <ConversationStatusBadge status={c.status} />
        {c.status === "bot" ? (
          <Button size="sm" disabled={takeOver.isPending} onClick={() => act(takeOver, "You're now handling this chat")}>
            <UserRoundCheck aria-hidden /> Take over
          </Button>
        ) : null}
        {c.status === "human" ? (
          <Button
            size="sm"
            variant="outline"
            disabled={returnToBot.isPending}
            onClick={() => act(returnToBot, "The bot is handling this chat again")}
          >
            <Bot aria-hidden /> Return to bot
          </Button>
        ) : null}
      </header>
      <MessageList messages={messages.data} perspective="staff" customerName={c.customer.name} />
      <ReplyBox
        conversation={c}
        onSend={(text) =>
          reply.mutateAsync(text).catch((error: unknown) => {
            toast.error(errorMessage(error));
            throw error;
          })
        }
      />
    </div>
  );
}

export function ConversationsPage() {
  const { id } = useParams();
  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] overflow-hidden border-y bg-surface sm:-mx-6 lg:mx-0 lg:my-0 lg:h-[calc(100dvh-4rem)] lg:rounded-lg lg:border">
      <h1 className="sr-only">Conversations</h1>
      <aside
        aria-label="Conversation list"
        className={cn("flex w-full flex-col border-r lg:flex lg:w-80 lg:shrink-0", id ? "hidden" : "flex")}
      >
        <ConversationList activeId={id} />
      </aside>
      <section aria-label="Conversation" className={cn("min-w-0 flex-1 flex-col", id ? "flex" : "hidden lg:flex")}>
        {id ? (
          <Thread key={id} id={id} />
        ) : (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState title="Pick a conversation" description="Chats waiting for staff are highlighted." />
          </div>
        )}
      </section>
    </div>
  );
}
