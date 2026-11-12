import type { ConversationQuery, ID, Message } from "@barberbot/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/api/client";
import { queryKeys } from "@/api/query-keys";
import { subscribeToConversation } from "@/api/realtime";

/** Appends messages to a cached thread, skipping ones already there. */
export function mergeMessages(current: Message[] | undefined, incoming: Message[]): Message[] {
  const list = current ? [...current] : [];
  const ids = new Set(list.map((m) => m.id));
  for (const m of incoming) if (!ids.has(m.id)) list.push(m);
  return list.sort((a, b) => a.sentAt.localeCompare(b.sentAt));
}

export function useConversations(query: ConversationQuery) {
  return useQuery({
    queryKey: queryKeys.conversations(query),
    queryFn: () => api.conversations.list(query),
    // New chats and hand-offs show up without a reload.
    refetchInterval: 5000,
  });
}

export function useConversation(id: ID) {
  return useQuery({ queryKey: queryKeys.conversation(id), queryFn: () => api.conversations.get(id) });
}

export function useMessages(id: ID) {
  return useQuery({ queryKey: queryKeys.messages(id), queryFn: () => api.conversations.messages(id) });
}

/** Keeps a thread's cache live through subscribeToConversation. */
export function useLiveConversation(id: ID | undefined) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!id) return;
    return subscribeToConversation(id, (event) => {
      if (event.type === "message") {
        queryClient.setQueryData<Message[]>(queryKeys.messages(id), (current) => mergeMessages(current, [event.message]));
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
      } else {
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll });
        void queryClient.invalidateQueries({ queryKey: queryKeys.stats });
      }
    });
  }, [id, queryClient]);
}

function useInvalidateConversation() {
  const queryClient = useQueryClient();
  return (id: ID) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.conversation(id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.conversationsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.stats }),
    ]);
}

export function useTakeOver() {
  const invalidate = useInvalidateConversation();
  return useMutation({ mutationFn: (id: ID) => api.conversations.takeOver(id), onSuccess: (c) => invalidate(c.id) });
}

export function useReturnToBot() {
  const invalidate = useInvalidateConversation();
  return useMutation({ mutationFn: (id: ID) => api.conversations.returnToBot(id), onSuccess: (c) => invalidate(c.id) });
}

export function useSendReply(id: ID) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateConversation();
  return useMutation({
    mutationFn: (text: string) => api.conversations.reply(id, text),
    onSuccess: (message) => {
      queryClient.setQueryData<Message[]>(queryKeys.messages(id), (current) => mergeMessages(current, [message]));
      return invalidate(id);
    },
  });
}
