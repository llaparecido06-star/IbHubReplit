export interface NoticeMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  created_at: string;
}

/** One gate for realtime and polling: no historical/self/open-chat alerts. */
export function incomingMessage(
  messages: NoticeMessage[], ownIds: string[], since: string,
  seen: Set<string>, openConversation?: string,
) {
  let latest: NoticeMessage | undefined;
  for (const message of messages) {
    if (seen.has(message.id) || message.created_at <= since || ownIds.includes(message.sender_id)) continue;
    seen.add(message.id);
    if (message.conversation_id === openConversation) continue;
    if (!latest || message.created_at > latest.created_at) latest = message;
  }
  // Keep IDs for this session: evicting them while unread rows remain in the
  // query would repeatedly announce old messages. Logout clears the set.
  return latest;
}

export const incomingNoticeText: Record<string, string> = {
  "pt-BR": "Você recebeu uma nova mensagem. Toque para abrir.",
  en: "You received a new message. Tap to open.",
  es: "Recibiste un nuevo mensaje. Toca para abrir.",
  fr: "Vous avez reçu un nouveau message. Appuyez pour ouvrir.",
  it: "Hai ricevuto un nuovo messaggio. Tocca per aprire.",
};
