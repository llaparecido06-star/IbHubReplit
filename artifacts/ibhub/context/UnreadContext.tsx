import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useAuth, supabase } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { incomingMessage, incomingNoticeText, type NoticeMessage } from "@/lib/incomingMessageNotice";
import { loadPrefs } from "@/utils/notificationPrefs";

interface UnreadContextType {
  unreadCount: number;
  setUnreadCount: (n: number) => void;
  refreshUnread: (userId: string) => Promise<void>;
}
const UnreadContext = createContext<UnreadContextType>({
  unreadCount: 0, setUnreadCount: () => {}, refreshUnread: async () => {},
});

export function UnreadProvider({ children }: { children: React.ReactNode }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const [notice, setNotice] = useState<{ conversation: string; userId: string; group: boolean } | null>(null);
  const { user, profile } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const sessionRef = useRef<{
    id: string; ownIds: string[]; since: string; seen: Set<string>;
    busy: boolean; enabled: boolean | null; controller?: AbortController;
  } | null>(null);

  const refreshUnread = useCallback(async (userId: string) => {
    const state = sessionRef.current;
    if (!state || state.id !== userId || state.busy || AppState.currentState !== "active") return;
    state.busy = true;
    const controller = new AbortController();
    state.controller = controller;
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const { data: participations, error: membershipError } = await supabase
        .from("conversation_participants").select("conversation_id, last_read_at")
        .in("user_id", state.ownIds).abortSignal(controller.signal);
      if (membershipError) throw membershipError;
      const membership = new Map<string, string | null>();
      for (const p of participations ?? []) {
        // Legacy auth/profile aliases can have two rows. Use the latest read.
        const previous = membership.get(p.conversation_id);
        if (!membership.has(p.conversation_id) || (p.last_read_at && (!previous || p.last_read_at > previous))) {
          membership.set(p.conversation_id, p.last_read_at);
        }
      }
      if (sessionRef.current !== state) return;
      if (!membership.size) { setUnreadCount(0); return; }
      const { data: messages, error: messageError } = await supabase.from("messages")
        .select("id, conversation_id, sender_id, created_at, conversations(is_group)")
        .in("conversation_id", [...membership.keys()])
        .is("read_at", null)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .abortSignal(controller.signal);
      if (messageError) throw messageError;
      if (sessionRef.current !== state) return;
      const unread = (messages ?? []).filter(m => !state.ownIds.includes(m.sender_id) &&
        (!membership.get(m.conversation_id) || m.created_at > membership.get(m.conversation_id)!));
      setUnreadCount(new Set(unread.map(m => m.conversation_id)).size);
      const openConversation = pathRef.current.match(/\/(?:chat|group-chat|mensagens)\/([^/]+)/)?.[1];
      const message = state.enabled === null ? undefined :
        incomingMessage(unread as NoticeMessage[], state.ownIds, state.since, state.seen, openConversation);
      if (message && state.enabled) {
        const row = unread.find(m => m.id === message.id);
        const conversation = row?.conversations as unknown as { is_group?: boolean } | null;
        setNotice({ conversation: message.conversation_id, userId, group: !!conversation?.is_group });
      }
    } catch {
      // Keep the last known count on network/RLS errors; don't fake an empty inbox.
      console.warn("[Messages] Unread refresh unavailable; will retry while active");
    } finally {
      clearTimeout(timer);
      state.busy = false;
    }
  }, []);

  useEffect(() => {
    setUnreadCount(0);
    setNotice(null);
    if (!user?.id) { sessionRef.current = null; return; }
    const state = {
      id: user.id, ownIds: [...new Set([user.id, profile?.id].filter((id): id is string => !!id))],
      since: new Date().toISOString(), seen: new Set<string>(), busy: false, enabled: null as boolean | null,
      controller: undefined as AbortController | undefined,
    };
    sessionRef.current = state;
    const refreshPrefs = () => void loadPrefs().then(prefs => {
      if (sessionRef.current === state) {
        state.enabled = prefs.messages;
        void refreshUnread(state.id);
      }
    });
    refreshPrefs();
    void refreshUnread(user.id);
    // Realtime is an accelerator, not the only delivery path. Publication/RLS or
    // a disconnected socket must not force the user to open the messages tab.
    const channel = supabase.channel(`global-unread:${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => void refreshUnread(state.id))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversation_participants" }, () => void refreshUnread(state.id))
      .subscribe(status => {
        if (status === "SUBSCRIBED") void refreshUnread(state.id);
      });
    const poll = setInterval(() => void refreshUnread(state.id), 12_000);
    const listener = AppState.addEventListener("change", next => {
      if (next === "active") { refreshPrefs(); void refreshUnread(state.id); }
      else setNotice(null);
    });
    return () => {
      sessionRef.current = null;
      state.controller?.abort();
      clearInterval(poll);
      listener.remove();
      void supabase.removeChannel(channel);
    };
  }, [user?.id, profile?.id, refreshUnread]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7_000);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <UnreadContext.Provider value={{ unreadCount, setUnreadCount, refreshUnread }}>
      {children}
      {notice && notice.userId === user?.id &&
        pathname.match(/\/(?:chat|group-chat|mensagens)\/([^/]+)/)?.[1] !== notice.conversation && (
        <View style={[styles.banner, { top: insets.top + 8, backgroundColor: colors.card, borderColor: colors.primary }]}>
          <Pressable accessibilityRole="button" style={styles.open} onPress={() => {
            const { conversation: id, group } = notice;
            setNotice(null);
            router.push(group ? `/group-chat/${id}` : `/chat/${id}`);
          }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{t("nav.chat")}</Text>
            <Text style={{ color: colors.text }}>{incomingNoticeText[i18n.language] ?? incomingNoticeText["pt-BR"]}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} hitSlop={12} onPress={() => setNotice(null)}>
            <Text style={{ color: colors.text, fontSize: 24 }}>×</Text>
          </Pressable>
        </View>
      )}
    </UnreadContext.Provider>
  );
}
export function useUnread() { return useContext(UnreadContext); }
const styles = StyleSheet.create({
  banner: { position: "absolute", left: 12, right: 12, zIndex: 10000, elevation: 10,
    borderWidth: 1, borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center" },
  open: { flex: 1, gap: 4, paddingRight: 12 },
});
