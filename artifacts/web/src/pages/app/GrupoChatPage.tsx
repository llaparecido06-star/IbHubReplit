import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { linkifyText } from "@/utils/linkify";
import { useRoute, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { supabase } from "@/lib/supabase";
import {
  fetchWebMessages,
  sendWebMessage,
  sendWebAudioMessage,
  uploadChatAttachment,
  fetchWebGroupInfo,
  fetchGroupByIdPublic,
  joinGroup,
  requestGroupJoinWeb,
  deleteGroupMessage,
  WebMessage,
  WebGroupInfo,
  Group,
} from "@/services/api";
import { validateChatFile, MAX_CHAT_FILE_SIZE, formatFileSize } from "@/constants/chatUploads";
import { AudioRecorder } from "@/components/chat/AudioRecorder";
import { Icon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

function timeStr(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function msgDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function Avatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
  if (src) return <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />;
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.max(10, size * 0.4), fontWeight: 700, flexShrink: 0 }}>
      {initials || "?"}
    </div>
  );
}

function BackIcon() {
  return <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>;
}
function SendIcon() {
  return <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>;
}
function UsersIcon() {
  return <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
}
function LinkIcon() {
  return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>;
}
function CheckIcon() {
  return <svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>;
}
function ClipIcon({ size = 18, color = MUTED }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} fill="none" viewBox="0 0 24 24" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
    </svg>
  );
}
function XIcon({ size = 14, color = MUTED }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} fill="none" viewBox="0 0 24 24" stroke={color} strokeWidth="2.5" strokeLinecap="round">
      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  );
}

function useIsMobile() {
  const [mobile, setMobile] = React.useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  React.useEffect(() => {
    const h = () => setMobile(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return mobile;
}

export default function GrupoChatPage() {
  const { t } = useTranslation();
  const [, params] = useRoute("/app/grupos/:id");
  const [, setLocation] = useLocation();
  const groupId = params?.id ?? "";
  const isMobile = useIsMobile();
  const { user, activeCompany, profile } = useAuth();

  const [groupInfo, setGroupInfo]     = useState<WebGroupInfo | null>(null);
  const [publicGroup, setPublicGroup] = useState<Group | null>(null);
  const [joinState, setJoinState]     = useState<"idle" | "loading" | "done" | "pending">("idle");
  const [isPending, setIsPending]     = useState(false);
  const [messages, setMessages]       = useState<WebMessage[]>([]);
  const [loading, setLoading]         = useState(true);
  const [myRole, setMyRole]           = useState<string | null>(null);
  const [msgMenu, setMsgMenu]         = useState<{ msgId: string; x: number; y: number } | null>(null);
  const [input, setInput]         = useState("");
  const [sending, setSending]     = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [linkCopied, setLinkCopied]   = useState(false);
  const [attachFile, setAttachFile]       = useState<File | null>(null);
  const [attachPreview, setAttachPreview] = useState<string | null>(null);
  const [uploading, setUploading]         = useState(false);
  const [chatToast, setChatToast]         = useState<string | null>(null);

  const typingChannelRef  = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const typingTimersRef   = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const lastTypingSentRef = useRef<number>(0);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  const groupLink = `https://ibhub.com.br/grupo/${groupId}`;
  const handleCopyLink = () => {
    navigator.clipboard.writeText(groupLink).catch(() => {});
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2200);
  };

  const listRef      = useRef<HTMLDivElement>(null);
  const seenIds      = useRef<Set<string>>(new Set());
  const channelRef   = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollBottom = useCallback(() => {
    setTimeout(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    }, 80);
  }, []);

  const load = useCallback(async () => {
    if (!groupId || !user?.id) { setLoading(false); return; }

    // Check for pending membership first — pending users must not access the chat.
    const { data: memberRow } = await supabase
      .from("group_members")
      .select("role, company_page_id")
      .eq("group_id", groupId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    setMyRole((memberRow as any)?.role ?? null);
    if ((memberRow as any)?.role === "pending") {
      const { data: gr } = await supabase
        .from("groups")
        .select("name, avatar_url")
        .eq("id", groupId)
        .maybeSingle();
      if (gr) setPublicGroup(prev => ({ ...(prev ?? {} as any), name: (gr as any).name, avatar_url: (gr as any).avatar_url }));
      setIsPending(true);
      setLoading(false);
      return;
    }

    const [info, msgs, clearRow] = await Promise.all([
      fetchWebGroupInfo(groupId),
      fetchWebMessages(groupId),
      supabase.from("group_message_clears").select("cleared_at").eq("user_id", user.id).eq("conversation_id", groupId).maybeSingle(),
    ]);
    if (!info) {
      // If the user has a valid membership but no conversation_participants row
      // (old data / invite bug), self-heal by inserting the missing row and retry.
      const isMember = memberRow && (memberRow as any).role !== "pending";
      if (isMember) {
        const cpId = (memberRow as any).company_page_id ?? null;
        await supabase.from("conversation_participants").upsert(
          { conversation_id: groupId, user_id: user.id, company_page_id: cpId },
          { onConflict: "conversation_id,user_id,company_page_id", ignoreDuplicates: true },
        );
        const retryInfo = await fetchWebGroupInfo(groupId);
        if (retryInfo) {
          setGroupInfo(retryInfo);
          const clearedAt: string | null = (clearRow.data as any)?.cleared_at ?? null;
          const filtered = clearedAt ? msgs.filter(m => m.created_at > clearedAt) : msgs;
          setMessages(filtered);
          filtered.forEach(m => seenIds.current.add(m.id));
          setLoading(false);
          scrollBottom();
          return;
        }
      }
      // User is not a member (RLS blocks conversations table). Try public group info.
      const pub = await fetchGroupByIdPublic(groupId);
      setPublicGroup(pub);
      setLoading(false);
      return;
    }
    setGroupInfo(info);
    const clearedAt: string | null = (clearRow.data as any)?.cleared_at ?? null;
    const filtered = clearedAt ? msgs.filter(m => m.created_at > clearedAt) : msgs;
    setMessages(filtered);
    filtered.forEach(m => seenIds.current.add(m.id));
    setLoading(false);
    scrollBottom();

    // Fetch unread count before zeroing so AppShell badge decrements correctly
    const { data: partRow } = await supabase
      .from("conversation_participants")
      .select("unread_count")
      .eq("conversation_id", groupId)
      .eq("user_id", user.id)
      .maybeSingle();
    const unreadCount = (partRow as any)?.unread_count ?? 0;
    await supabase.from("conversation_participants")
      .update({ last_read_at: new Date().toISOString(), unread_count: 0 })
      .eq("conversation_id", groupId)
      .eq("user_id", user.id);
    if (unreadCount > 0) {
      window.dispatchEvent(new CustomEvent("chat-conv-read", { detail: { count: unreadCount, convId: groupId } }));
    }
  }, [groupId, user?.id, scrollBottom]);

  useEffect(() => { load(); }, [load]);

  // Realtime subscription
  useEffect(() => {
    if (!groupId || !user?.id || channelRef.current) return;
    channelRef.current = supabase
      .channel(`web-group-chat:${groupId}`)
      .on("postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${groupId}` },
        async (payload) => {
          const raw = payload.new as any;
          if (seenIds.current.has(raw.id)) return;
          seenIds.current.add(raw.id);
          // Fetch sender profile
          const { data: profile } = await supabase.from("profiles").select("id, full_name, avatar_url").eq("id", raw.sender_id).maybeSingle();
          const msg: WebMessage = {
            id: raw.id,
            conversation_id: raw.conversation_id,
            sender_id: raw.sender_id,
            content: raw.content,
            message_type: raw.message_type ?? null,
            media_url: raw.media_url ?? null,
            created_at: raw.created_at,
            sender: profile ? { id: (profile as any).id, full_name: (profile as any).full_name, avatar_url: (profile as any).avatar_url } : undefined,
          };
          setMessages(prev => [...prev, msg]);
          scrollBottom();
        },
      )
      .subscribe();

    return () => {
      if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null; }
    };
  }, [groupId, user?.id, scrollBottom]);

  const broadcastGroupTyping = useCallback(() => {
    if (!groupId || !user?.id || !typingChannelRef.current) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2500) return;
    lastTypingSentRef.current = now;
    typingChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { user_id: user.id, name: profile?.full_name ?? "Alguém" },
    });
  }, [groupId, user?.id, profile?.full_name]);

  useEffect(() => {
    if (!groupId || !user?.id) return;
    setTypingUsers({});
    Object.values(typingTimersRef.current).forEach(clearTimeout);
    typingTimersRef.current = {};
    const ch = supabase
      .channel(`typing-group-${groupId}-${user.id}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const { user_id, name } = payload as { user_id: string; name: string };
        if (user_id === user.id) return;
        if (typingTimersRef.current[user_id]) clearTimeout(typingTimersRef.current[user_id]);
        setTypingUsers(prev => ({ ...prev, [user_id]: name }));
        typingTimersRef.current[user_id] = setTimeout(() => {
          setTypingUsers(prev => { const n = { ...prev }; delete n[user_id]; return n; });
          delete typingTimersRef.current[user_id];
        }, 3000);
      })
      .subscribe();
    typingChannelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      typingChannelRef.current = null;
      setTypingUsers({});
      Object.values(typingTimersRef.current).forEach(clearTimeout);
      typingTimersRef.current = {};
    };
  }, [groupId, user?.id]);

  const isAdminOrOwner = myRole === "owner" || myRole === "moderator" || myRole === "admin";

  const handleDeleteMessage = async (msgId: string) => {
    setMsgMenu(null);
    const ok = await deleteGroupMessage(groupId, msgId);
    if (ok) {
      setMessages(prev => prev.filter(m => m.id !== msgId));
    } else {
      setChatToast(t("grupo_chat_delete_msg_error"));
      setTimeout(() => setChatToast(null), 3000);
    }
  };

  const handleSend = async () => {
    if ((!input.trim() && !attachFile) || sending || uploading || !user?.id) return;
    let content = input.trim();
    let attachMsgType: string | undefined;
    let attachMediaUrl: string | undefined;

    if (attachFile) {
      setUploading(true);
      const v = validateChatFile(attachFile);
      const resolvedMime = v.ok ? v.mimeType : attachFile.type;
      if (resolvedMime.startsWith("video/")) attachMsgType = "video";
      else if (resolvedMime.startsWith("image/")) attachMsgType = "image";
      else if (resolvedMime.startsWith("audio/")) attachMsgType = "audio";
      const uploadFile = (v.ok && attachFile.type !== v.mimeType)
        ? new File([attachFile], attachFile.name, { type: v.mimeType })
        : attachFile;
      const url = await uploadChatAttachment(uploadFile, user.id);
      setUploading(false);
      if (url) {
        attachMediaUrl = url;
        if (!content) content = `[attachment]:${url}|${attachFile.name}`;
      }
      clearGroupAttach();
    }

    const isAttach = content.startsWith("[attachment]:");
    setInput("");
    setSending(true);
    await sendWebMessage(groupId, user.id, content || "", {
      companyPageId: activeCompany?.id ?? null,
      messageType: isAttach ? attachMsgType : undefined,
      mediaUrl: isAttach ? attachMediaUrl : undefined,
    });
    setSending(false);
  };

  const handleAudioSend = async (blob: Blob, mimeType: string) => {
    if (!user?.id) return;
    const result = await sendWebAudioMessage(groupId, user.id, blob, mimeType, {
      companyPageId: activeCompany?.id ?? null,
    });
    if (!result.success) throw new Error(t("group_audio_error"));
    scrollBottom();
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  useEffect(() => {
    if (!chatToast) return;
    const timer = setTimeout(() => setChatToast(null), 3500);
    return () => clearTimeout(timer);
  }, [chatToast]);

  const handleGroupFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    const validation = validateChatFile(file);
    if (!validation.ok) {
      setChatToast(validation.reason ?? t("msg_invalid_file"));
      return;
    }
    setAttachFile(file);
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = ev => setAttachPreview(ev.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      setAttachPreview(null);
    }
  };

  const clearGroupAttach = () => {
    setAttachFile(null);
    setAttachPreview(null);
  };

  const handleJoinGroup = async () => {
    if (!user?.id || !groupId || !publicGroup) return;
    setJoinState("loading");
    if (publicGroup.access === "aberto") {
      const ok = await joinGroup(groupId, user.id, activeCompany?.id ?? null);
      if (ok) { setJoinState("done"); load(); }
      else setJoinState("idle");
    } else {
      const result = await requestGroupJoinWeb(groupId, user.id, activeCompany?.id ?? null);
      if (result === "ok" || result === "already_pending") setJoinState("pending");
      else if (result === "already_member") { setJoinState("idle"); load(); }
      else setJoinState("idle");
    }
  };

  // ── Pending-approval gate ───────────────────────────────────────────────────
  if (!loading && isPending && groupId) {
    const groupName = (publicGroup as any)?.name ?? t("group_name_fallback");
    return (
      <AppShell>
        <div style={{ position: "fixed", top: 56, bottom: isMobile ? 62 : 0, left: 0, right: 0, display: "flex", overflow: "hidden", background: BG }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 800, margin: "0 auto", width: "100%", background: WHITE, borderLeft: `1px solid ${BORDER}`, borderRight: `1px solid ${BORDER}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 20px", borderBottom: `1px solid ${BORDER}`, background: WHITE }}>
              <button onClick={() => setLocation("/app/grupos")} style={{ background: "none", border: "none", cursor: "pointer", color: NAVY, display: "flex", padding: 4 }}>
                <BackIcon />
              </button>
              <span style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>{groupName}</span>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 32, gap: 16, textAlign: "center" }}>
              <div style={{ width: 72, height: 72, borderRadius: "50%", background: GOLD + "20", border: `2px solid ${GOLD}40`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32 }}><Icon name="hourglass" size={32} /></div>
              <div style={{ fontSize: 20, fontWeight: 800, color: NAVY }}>{t("grupo_chat_pending_approval")}</div>
              <div style={{ fontSize: 14, color: MUTED, maxWidth: 340, lineHeight: 1.6 }}>
                {t("grupo_chat_pending_desc", { groupName })}
              </div>
              <button onClick={() => setLocation("/app/grupos")} style={{ marginTop: 8, padding: "10px 24px", borderRadius: 10, background: "transparent", border: `1.5px solid ${GOLD}`, color: GOLD, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                {t("grupo_chat_back_groups")}
              </button>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  // ── Non-member view ─────────────────────────────────────────────────────────
  if (!loading && !groupInfo && groupId) {
    const pg = publicGroup;
    const notFound = !pg;
    const accessIcon = pg?.access === "aberto" ? "🌐" : pg?.access === "fechado" ? "🔒" : "⛔";
    const accessLabel = pg?.access === "aberto" ? t("group_public") : pg?.access === "fechado" ? t("group_closed") : t("group_restricted");
    const btnLabel = joinState === "loading" ? t("group_wait")
      : joinState === "done"    ? t("grupo_chat_join_done")
      : joinState === "pending" ? t("grupo_chat_join_pending")
      : pg?.access === "aberto" ? t("group_join_open")
      : pg?.access === "fechado" ? t("group_join_closed")
      : null;

    return (
      <AppShell>
        <div style={{ position: "fixed", top: 56, bottom: isMobile ? 62 : 0, left: 0, right: 0, display: "flex", overflow: "hidden", background: BG }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 800, margin: "0 auto", width: "100%", background: WHITE, borderLeft: `1px solid ${BORDER}`, borderRight: `1px solid ${BORDER}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 20px", borderBottom: `1px solid ${BORDER}`, background: WHITE }}>
              <button onClick={() => setLocation("/app/grupos")} style={{ background: "none", border: "none", cursor: "pointer", color: NAVY, display: "flex", padding: 4 }}>
                <BackIcon />
              </button>
              <span style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>{pg?.name ?? t("group_name_fallback")}</span>
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 32, gap: 16, textAlign: "center" }}>
              <div style={{ width: 72, height: 72, borderRadius: "50%", background: GOLD + "20", border: `2px solid ${GOLD}40`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32 }}><Icon name="users" size={32} /></div>
              {notFound ? (
                <>
                  <div style={{ fontSize: 18, fontWeight: 700, color: NAVY }}>{t("grupo_chat_not_found")}</div>
                  <div style={{ fontSize: 14, color: MUTED, maxWidth: 300 }}>{t("grupo_chat_link_expired")}</div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 20, fontWeight: 800, color: NAVY }}>{pg.name}</div>
                  {pg.description && <div style={{ fontSize: 14, color: MUTED, maxWidth: 360, lineHeight: 1.5 }}>{pg.description}</div>}
                  <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 13, color: MUTED }}>
                    <span>{accessIcon} {accessLabel}</span>
                    <span><Icon name="users" size={16} style={{ marginRight: 6 }} />{pg.member_count ?? 0} {(pg.member_count ?? 0) === 1 ? t("grupo_chat_member_count_one") : t("grupo_chat_member_count_many")}</span>
                  </div>
                  {pg.access === "restrito" ? (
                    <div style={{ marginTop: 8, padding: "12px 20px", borderRadius: 10, background: "#fee2e2", color: "#b91c1c", fontSize: 14 }}>
                      {t("grupo_chat_private_desc")}
                    </div>
                  ) : btnLabel && (
                    <button
                      disabled={joinState !== "idle"}
                      onClick={handleJoinGroup}
                      style={{ marginTop: 8, padding: "12px 28px", borderRadius: 10, background: joinState !== "idle" ? GOLD + "80" : GOLD, color: NAVY, border: "none", cursor: joinState !== "idle" ? "default" : "pointer", fontWeight: 700, fontSize: 15 }}
                    >
                      {btnLabel}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  const groupName = groupInfo?.name ?? t("group_name_fallback");
  const memberCount = groupInfo?.member_count ?? 0;
  const groupAvatarUrl = groupInfo?.avatar_url ?? null;

  // ── chatDateLabel inside component so t() is available ──────────────────────
  const chatDateLabel = (iso: string): string => {
    const d = new Date(iso);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diffDays = Math.round((today.getTime() - msgDay.getTime()) / 86400000);
    if (diffDays === 0) return t("group_chat_today");
    if (diffDays === 1) return t("group_chat_yesterday");
    if (diffDays < 7) return d.toLocaleDateString("pt-BR", { weekday: "long" });
    return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
  };

  return (
    <AppShell>
      <div style={{ position: "fixed", top: 56, bottom: isMobile ? 62 : 0, left: 0, right: 0, display: "flex", overflow: "hidden", background: BG }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", maxWidth: 800, margin: "0 auto", width: "100%", background: WHITE, borderLeft: `1px solid ${BORDER}`, borderRight: `1px solid ${BORDER}` }}>
          {/* Header */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 12px 11px 8px", borderBottom: `1px solid ${BORDER}`, background: WHITE, flexShrink: 0, boxShadow: "0 1px 8px rgba(13,27,42,0.07)" }}>
            <button onClick={() => setLocation("/app/grupos")} style={{ background: "none", border: "none", cursor: "pointer", color: NAVY, display: "flex", padding: 8, borderRadius: 8, flexShrink: 0 }}>
              <BackIcon />
            </button>
            <div
              onClick={() => setLocation(`/app/grupos/${groupId}/configuracoes`)}
              style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, cursor: "pointer", minWidth: 0 }}
            >
              {groupAvatarUrl ? (
                <img src={groupAvatarUrl} alt={groupName} style={{ width: 46, height: 46, borderRadius: "50%", objectFit: "cover", border: `2px solid ${GOLD}55`, flexShrink: 0 }} />
              ) : (
                <div style={{ width: 46, height: 46, borderRadius: "50%", background: `${GOLD}18`, border: `2px solid ${GOLD}45`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}>
                  <Icon name="users" size={20} />
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", lineHeight: 1.25 }}>{groupName}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 2 }}>
                  <UsersIcon />
                  <span style={{ fontSize: 12, color: MUTED }}>{memberCount} {memberCount === 1 ? t("grupo_chat_member_count_one") : t("grupo_chat_member_count_many")}</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 0, flexShrink: 0 }}>
              <button
                onClick={handleCopyLink}
                title={linkCopied ? t("group_link_copied") : t("group_copy_link")}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 8, borderRadius: 8, display: "flex", alignItems: "center", color: linkCopied ? "#16a34a" : MUTED }}
              >
                {linkCopied ? <CheckIcon /> : <LinkIcon />}
              </button>
              <button
                onClick={() => setLocation(`/app/grupos/${groupId}/configuracoes`)}
                title={t("grupo_chat_settings")}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 8, borderRadius: 8, display: "flex", alignItems: "center", color: MUTED, fontSize: 20, lineHeight: 1 }}
              >⚙️</button>
            </div>
          </div>

          {/* Messages */}
          <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 0, background: "#eae6df" }}>
            {loading ? (
              <div style={{ textAlign: "center", padding: 60, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />{t("grupo_chat_loading_msgs")}</div>
            ) : messages.length === 0 ? (
              <div style={{ textAlign: "center", padding: 60, color: MUTED }}>
                <div style={{ fontSize: 32, marginBottom: 12 }}>👋</div>
                <div style={{ fontSize: 14 }}>{t("grupo_chat_no_msgs")}</div>
              </div>
            ) : messages.flatMap((msg, idx) => {
              const isMe = msg.sender_id === user?.id;
              const senderName = msg.sender?.full_name ?? t("grupo_chat_member_fallback");
              const showDateSep = msgDayKey(msg.created_at) !== (idx > 0 ? msgDayKey(messages[idx - 1].created_at) : null);
              const nodes: React.ReactNode[] = [];

              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;
              const prevSameSender = !showDateSep && prevMsg?.sender_id === msg.sender_id;
              const nextSameSender = nextMsg?.sender_id === msg.sender_id && msgDayKey(nextMsg.created_at) === msgDayKey(msg.created_at);
              const isGroupStart = !prevSameSender;
              const isGroupEnd = !nextSameSender;

              const myRadius = isGroupStart && isGroupEnd ? "18px 4px 18px 18px"
                : isGroupStart ? "18px 4px 6px 18px"
                : isGroupEnd ? "6px 18px 18px 18px"
                : "6px 6px 6px 18px";
              const theirRadius = isGroupStart && isGroupEnd ? "4px 18px 18px 18px"
                : isGroupStart ? "4px 18px 6px 6px"
                : isGroupEnd ? "6px 18px 18px 6px"
                : "6px 18px 6px 6px";

              if (showDateSep) {
                nodes.push(
                  <div key={`date-${msg.id}`} style={{ display: "flex", justifyContent: "center", margin: "14px 0 10px" }}>
                    <span style={{ background: "rgba(11,20,26,0.22)", borderRadius: 16, padding: "4px 14px", fontSize: 11, color: WHITE, fontWeight: 600 }}>
                      {chatDateLabel(msg.created_at)}
                    </span>
                  </div>
                );
              }

              const canDelete = isMe || isAdminOrOwner;
              const verticalMargin = isGroupEnd ? "0 0 8px 0" : "0 0 2px 0";

              nodes.push(
                <div key={msg.id} style={{ display: "flex", flexDirection: "column", alignItems: isMe ? "flex-end" : "flex-start", margin: verticalMargin }}>
                  {!isMe && isGroupStart && (
                    <div style={{ marginLeft: 44, marginBottom: 3 }}>
                      <span
                        onClick={() => setLocation(`/app/usuario/${msg.sender_id}`)}
                        style={{ fontSize: 12, fontWeight: 700, color: GOLD, cursor: "pointer" }}
                      >{senderName}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 6, flexDirection: isMe ? "row-reverse" : "row" }}>
                    {!isMe && (
                      <div style={{ width: 34, flexShrink: 0, alignSelf: "flex-end" }}>
                        {isGroupEnd ? (
                          <div onClick={() => setLocation(`/app/usuario/${msg.sender_id}`)} style={{ cursor: "pointer" }}>
                            <Avatar src={msg.sender?.avatar_url} name={senderName} size={34} />
                          </div>
                        ) : (
                          <div style={{ width: 34, height: 34 }} />
                        )}
                      </div>
                    )}
                    <div
                      onContextMenu={canDelete ? (e) => { e.preventDefault(); setMsgMenu({ msgId: msg.id, x: e.clientX, y: e.clientY }); } : undefined}
                      style={{
                        maxWidth: "78%",
                        background: isMe ? GOLD : WHITE,
                        color: NAVY,
                        borderRadius: isMe ? myRadius : theirRadius,
                        padding: msg.media_url ? "8px 10px 8px" : "9px 13px",
                        border: isMe ? "none" : `1px solid ${BORDER}`,
                        boxShadow: "0 1px 3px rgba(0,0,0,0.09)",
                        cursor: canDelete ? "context-menu" : "default",
                        wordBreak: "break-word",
                      }}>
                      {msg.media_url && msg.message_type === "audio" && (
                        <audio controls src={msg.media_url} style={{ display: "block", width: 220, maxWidth: "100%", marginBottom: msg.content ? 6 : 0 }} />
                      )}
                      {msg.media_url && msg.message_type === "image" && (
                        <img src={msg.media_url} alt="" style={{ display: "block", maxWidth: 260, maxHeight: 260, borderRadius: 8, marginBottom: msg.content ? 6 : 0 }} />
                      )}
                      {msg.media_url && msg.message_type === "video" && (
                        <video controls src={msg.media_url} style={{ display: "block", maxWidth: 280, maxHeight: 280, borderRadius: 8, marginBottom: msg.content ? 6 : 0 }} />
                      )}
                      {msg.media_url && (msg.message_type === "file" || (msg.message_type !== "audio" && msg.message_type !== "image" && msg.message_type !== "video" && msg.message_type !== "text" && msg.message_type)) && (
                        <a
                          href={msg.media_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 8, background: isMe ? "rgba(255,255,255,0.28)" : BG, color: NAVY, textDecoration: "none", fontSize: 13, marginBottom: msg.content ? 6 : 0 }}
                        >
                          📎 <span>{t("grupo_chat_open_attach")}</span>
                        </a>
                      )}
                      {msg.content && (
                        <div style={{ fontSize: 14, lineHeight: 1.5, wordBreak: "break-word" }}>{linkifyText(msg.content)}</div>
                      )}
                      <div style={{ fontSize: 10, color: isMe ? `${NAVY}80` : MUTED, marginTop: 3, textAlign: "right" }}>{timeStr(msg.created_at)}</div>
                    </div>
                  </div>
                </div>
              );
              return nodes;
            })}
            {Object.keys(typingUsers).length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 2px 0", marginLeft: 44 }}>
                <div style={{ background: WHITE, borderRadius: "4px 18px 18px 18px", padding: "9px 14px", border: `1px solid ${BORDER}`, boxShadow: "0 1px 2px rgba(0,0,0,0.07)" }}>
                  <span style={{ fontSize: 13, letterSpacing: 3, color: MUTED }}>•••</span>
                </div>
                <span style={{ fontSize: 12, color: MUTED, fontStyle: "italic" }}>
                  {Object.values(typingUsers).join(", ")} {Object.keys(typingUsers).length === 1 ? t("grupo_chat_typing_single") : t("grupo_chat_typing_multi")}
                </span>
              </div>
            )}
          </div>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
            style={{ display: "none" }}
            onChange={handleGroupFileChange}
          />

          {/* Attachment preview strip */}
          {attachFile && (
            <div style={{ padding: "8px 16px 0", backgroundColor: WHITE, flexShrink: 0 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, backgroundColor: BG, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "8px 12px", maxWidth: "100%" }}>
                {attachPreview
                  ? <img src={attachPreview} alt="preview" style={{ width: 44, height: 44, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
                  : <span style={{ fontSize: 22, flexShrink: 0 }}><Icon name="clip" size={22} /></span>
                }
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{attachFile.name}</div>
                  <div style={{ fontSize: 11, color: MUTED }}>{(attachFile.size / 1024).toFixed(0)} KB · {formatFileSize(MAX_CHAT_FILE_SIZE)} máx.</div>
                </div>
                <button onClick={clearGroupAttach} aria-label={t("a11y_remove_attachment")} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, display: "flex", flexShrink: 0 }}>
                  <XIcon size={14} />
                </button>
              </div>
            </div>
          )}

          {/* Input bar */}
          <div style={{ padding: "10px 12px 12px", borderTop: `1px solid ${BORDER}`, background: WHITE, display: "flex", gap: 8, alignItems: "center", boxShadow: "0 -1px 6px rgba(13,27,42,0.04)" }}>
            <button
              onClick={() => fileInputRef.current?.click()}
              aria-label={t("grupo_chat_attach_file")}
              style={{ flexShrink: 0, width: 38, height: 38, border: `1px solid ${BORDER}`, borderRadius: 19, backgroundColor: WHITE, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", outline: "none" }}
            >
              <ClipIcon size={18} color={attachFile ? GOLD : MUTED} />
            </button>

            {!isRecording && (
              <textarea aria-label={t("grupo_chat_placeholder")}
                value={input}
                onChange={e => { setInput(e.target.value); broadcastGroupTyping(); }}
                onKeyDown={handleKey}
                placeholder={t("grupo_chat_placeholder")}
                rows={1}
                style={{ flex: 1, border: `1.5px solid ${BORDER}`, borderRadius: 22, padding: "10px 16px", fontSize: 14, fontFamily: "inherit", outline: "none", resize: "none", maxHeight: 120, background: "#f7f5f0", color: NAVY, lineHeight: 1.45, transition: "border-color 0.15s" }}
                onFocus={e => { e.currentTarget.style.borderColor = `${GOLD}80`; }}
                onBlur={e => { e.currentTarget.style.borderColor = BORDER; }}
              />
            )}

            <AudioRecorder
              onSend={handleAudioSend}
              disabled={sending || uploading}
              hasText={!!input.trim() || !!attachFile}
              onRecordingChange={setIsRecording}
            />

            {!isRecording && (input.trim() || attachFile) && (
              <button
                onClick={handleSend} aria-label={t("a11y_send")}
                disabled={(!input.trim() && !attachFile) || sending || uploading}
                style={{ width: 42, height: 42, borderRadius: 21, background: GOLD, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: NAVY, flexShrink: 0, boxShadow: "0 2px 8px rgba(201,168,76,0.35)" }}
              >
                {sending || uploading ? <span style={{ fontSize: 13 }}><Icon name="hourglass" size={14} /></span> : <SendIcon />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* File validation toast */}
      {chatToast && (
        <div style={{ position: "fixed", bottom: 88, left: "50%", transform: "translateX(-50%)", backgroundColor: NAVY, color: WHITE, padding: "12px 20px", borderRadius: 10, fontSize: 14, fontWeight: 500, zIndex: 9999, boxShadow: "0 4px 16px rgba(0,0,0,0.18)", maxWidth: 380, textAlign: "center", pointerEvents: "none" }}>
          <Icon name="alert" size={16} style={{ marginRight: 6 }} />{chatToast}
        </div>
      )}

      {/* Message context menu */}
      {msgMenu && (
        <div
          style={{ position: "fixed", inset: 0, zIndex: 8000 }}
          onClick={() => setMsgMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setMsgMenu(null); }}
        >
          <div
            style={{
              position: "fixed",
              top: Math.min(msgMenu.y, window.innerHeight - 80),
              left: Math.min(msgMenu.x, window.innerWidth - 200),
              background: WHITE,
              borderRadius: 10,
              boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
              border: `1px solid ${BORDER}`,
              overflow: "hidden",
              minWidth: 180,
              zIndex: 8001,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => void handleDeleteMessage(msgMenu.msgId)}
              style={{
                width: "100%", display: "flex", alignItems: "center", gap: 10,
                padding: "13px 16px", background: "none", border: "none",
                cursor: "pointer", fontSize: 14, fontWeight: 600,
                color: "#dc2626", textAlign: "left",
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "#fef2f2"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "none"; }}
            >
              <Icon name="trash" size={16} style={{ marginRight: 6 }} />{t("grupo_chat_delete_msg")}
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
