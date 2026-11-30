import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import {
  Heart, MessageCircle, CornerDownRight, UserPlus, Users,
  AtSign, UserCheck, BarChart2, Building2, Bell as BellIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import {
  fetchWebNotifications,
  markWebNotificationRead,
  markAllWebNotificationsRead,
  acceptWebConnectionRequest,
  rejectWebConnectionRequest,
  WebNotification,
} from "@/services/api";
import { fetchMyCorporateInvitations } from "@/services/corporateContracts";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

function timeAgo(iso: string, t: (key: string, options?: any) => string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t("notifs_time_now", { defaultValue: "agora" });
  if (mins < 60) return t("notifs_time_minutes", { count: mins, defaultValue: `${mins}m` });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t("notifs_time_hours", { count: hrs, defaultValue: `${hrs}h` });
  return t("notifs_time_days", { count: Math.floor(hrs / 24), defaultValue: `${Math.floor(hrs / 24)}d` });
}

const TYPE_META_ICONS: Record<string, { Icon: React.ElementType; color: string }> = {
  like:           { Icon: Heart,           color: "#e74c3c" },
  comment:        { Icon: MessageCircle,   color: "#3498db" },
  comment_reply:  { Icon: CornerDownRight, color: "#8b5cf6" },
  comment_like:   { Icon: Heart,           color: "#e74c3c" },
  follow:         { Icon: UserPlus,        color: "#2ecc71" },
  company_follow: { Icon: UserPlus,        color: "#2ecc71" },
  connection:     { Icon: Users,           color: GOLD      },
  mention:        { Icon: AtSign,          color: "#9b59b6" },
  group_request:  { Icon: UserCheck,       color: "#7c3aed" },
  group_approved: { Icon: UserCheck,       color: "#16a34a" },
  poll_vote:      { Icon: BarChart2,       color: "#0ea5e9" },
  corporate_invitation: { Icon: Building2, color: GOLD },
};

function Avatar({ src, name, size = 46 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.split(" ").slice(0, 2).map(w => w[0]).join("").toUpperCase();
  if (src) return <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />;
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.38, fontWeight: 700, flexShrink: 0 }}>
      {initials || "?"}
    </div>
  );
}

function NotifRow({ notif, onRead, onAccept, onReject }: {
  notif: WebNotification;
  onRead: (id: string) => void;
  onAccept: (notif: WebNotification) => void;
  onReject: (notif: WebNotification) => void;
}) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();

  const typeLabels: Record<string, string> = {
    like:           t("notifs_type_like",           { defaultValue: "curtiu sua publicação" }),
    comment:        t("notifs_type_comment",        { defaultValue: "comentou na sua publicação" }),
    comment_reply:  t("notifs_type_comment_reply",  { defaultValue: "respondeu seu comentário" }),
    comment_like:   t("notifs_type_comment_like",   { defaultValue: "curtiu seu comentário" }),
    follow:         t("notifs_type_follow",         { defaultValue: "começou a seguir você" }),
    company_follow: t("notifs_type_company_follow", { defaultValue: "começou a seguir sua empresa" }),
    connection:     notif.connection_event === "accepted"
      ? t("notifs_type_connection_accepted", { defaultValue: "aceitou seu pedido de conexão" })
      : t("notifs_type_connection", { defaultValue: "enviou pedido de conexão" }),
    mention:        t("notifs_type_mention",        { defaultValue: "mencionou você" }),
    group_request:  t("notifs_type_group_request",  { defaultValue: "solicitou entrar no seu grupo" }),
    group_approved: t("notifs_type_group_approved", { defaultValue: "aprovou sua entrada no grupo" }),
    poll_vote:      t("notifs_type_poll_vote",      { defaultValue: "votou na sua enquete" }),
    corporate_invitation: t("notifs_type_corporate_invitation"),
  };

  const iconMeta = TYPE_META_ICONS[notif.type] ?? { Icon: BellIcon, color: GOLD };
  const { Icon: NotifIcon, color: iconColor } = iconMeta;
  const typeLabel = typeLabels[notif.type] ?? t("notifs_type_default", { defaultValue: "nova notificação" });

  const isPending  = notif.type === "connection" && notif.connection_event !== "accepted" && notif.connection_status === "pending" && notif.connection_id;
  const isAccepted = notif.type === "connection" && notif.connection_event !== "accepted" && notif.connection_status === "accepted";
  const isRejected = notif.type === "connection" && notif.connection_status === "rejected";
  const isCorp = notif.type === "corporate_invitation";
  const actorName  = notif.actor?.full_name ?? t("notifs_someone");

  function buildMessage(): string {
    const wine = notif.wine_name?.trim();
    if (wine) {
      const isCompany = !!notif.target_company_id;
      if (notif.type === "like")
        return isCompany
          ? t("notifs_like_wine_company", { wine, defaultValue: `curtiu a avaliação do ${wine}` })
          : t("notifs_like_wine", { wine, defaultValue: `curtiu sua avaliação do ${wine}` });
      if (notif.type === "comment")
        return isCompany
          ? t("notifs_comment_wine_company", { wine, defaultValue: `comentou a avaliação do ${wine}` })
          : t("notifs_comment_wine", { wine, defaultValue: `comentou sua avaliação do ${wine}` });
    }
    // Known notification types are generated markers, so render their
    // translated label rather than a legacy Portuguese server string.
    if (typeLabels[notif.type]) return typeLabel;
    // Unknown notification types may contain user-authored/stored text.
    return notif.message?.trim() || typeLabel;
  }

  const handleClick = () => {
    if (!notif.read) onRead(notif.id);
    if (notif.metadata?.customer_comms === true && typeof notif.metadata.web_path === "string"
      && /^\/(?![\\/])/.test(notif.metadata.web_path)
      && !/%(?:2f|5c|0[ad])/i.test(notif.metadata.web_path)) { setLocation(notif.metadata.web_path); return; }
    if (notif.type === "corporate_invitation") { setLocation("/convites-corporativos"); return; }
    if (notif.post_id) {
      const commentParam = notif.comment_id ? `?commentId=${notif.comment_id}` : "";
      setLocation(`/app/posts/${notif.post_id}${commentParam}`);
    } else if (notif.type === "connection" && notif.actor?.id) setLocation(`/app/usuario/${notif.actor.id}`);
  };

  return (
    <div
      onClick={handleClick}
      style={{
        display: "flex", alignItems: "flex-start", gap: 14, padding: "14px 20px",
        background: notif.read ? WHITE : GOLD + "0e",
        borderBottom: `1px solid ${BORDER}`,
        cursor: "pointer",
        transition: "background 0.15s",
      }}
      onMouseEnter={e => (e.currentTarget.style.background = BG)}
      onMouseLeave={e => (e.currentTarget.style.background = notif.read ? WHITE : GOLD + "0e")}
    >
      {/* Avatar + icon badge */}
      <div style={{ position: "relative", flexShrink: 0 }}>
        {isCorp
          ? <div style={{ width: 46, height: 46, borderRadius: "50%", background: NAVY, display: "flex", alignItems: "center", justifyContent: "center" }}><Building2 size={22} color={WHITE} /></div>
          : <Avatar src={notif.actor?.avatar_url} name={actorName} size={46} />}
        <span style={{
          position: "absolute", bottom: -2, right: -2,
          background: iconColor, borderRadius: "50%",
          width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center",
          border: `1.5px solid ${WHITE}`,
        }}>
          <NotifIcon size={11} color="#fff" strokeWidth={2.5} />
        </span>
      </div>

      {/* Content */}
      <div style={{ flex: 1 }}>
        <p style={{ margin: 0, fontSize: 15, color: NAVY, lineHeight: 1.5 }}>
          {!isCorp && <><strong>{actorName}</strong>{" "}</>}
          {buildMessage()}
        </p>
        <p style={{ margin: "5px 0 0", fontSize: 12, color: MUTED }}>{timeAgo(notif.created_at, t)}</p>

        {/* Connection actions */}
        {isPending && (
          <div style={{ display: "flex", gap: 8, marginTop: 10 }} onClick={e => e.stopPropagation()}>
            <button
              onClick={() => onAccept(notif)}
              style={{ padding: "6px 18px", background: GOLD, color: WHITE, border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              {t("conn_accept_btn")}
            </button>
            <button
              onClick={() => onReject(notif)}
              style={{ padding: "6px 18px", background: "transparent", color: MUTED, border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              {t("conn_decline_btn")}
            </button>
          </div>
        )}
        {isAccepted && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 8, fontSize: 12, color: "#16a34a", fontWeight: 700 }}>✓ {t("notifs_connection_accepted", { defaultValue: "Conexão aceita" })}</span>
        )}
        {isRejected && (
          <span style={{ display: "inline-block", marginTop: 8, fontSize: 12, color: MUTED }}>{t("notifs_connection_rejected", { defaultValue: "Recusado" })}</span>
        )}
      </div>

      {/* Unread dot */}
      {!notif.read && (
        <div style={{ width: 9, height: 9, borderRadius: "50%", background: GOLD, marginTop: 5, flexShrink: 0 }} />
      )}
    </div>
  );
}

export default function NotificacoesPage() {
  const { t } = useTranslation();
  const { user, activeCompany } = useAuth();
  const [notifs, setNotifs] = useState<WebNotification[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    // Materialize new invitations server-side first; failure must not hide notifications.
    if (!activeCompany?.id) { try { await fetchMyCorporateInvitations(); } catch { /* ignore */ } }
    const data = await fetchWebNotifications(user.id, activeCompany?.id ?? null);
    setNotifs(data);
    setLoading(false);
  }, [user?.id, activeCompany?.id]);

  useEffect(() => { load(); }, [load]);

  const handleRead = async (id: string) => {
    setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    await markWebNotificationRead(id);
  };

  const handleMarkAll = async () => {
    if (!user?.id) return;
    setNotifs(prev => prev.map(n => ({ ...n, read: true })));
    await markAllWebNotificationsRead(user.id, activeCompany?.id ?? null);
  };

  const handleAccept = async (notif: WebNotification) => {
    if (!notif.connection_id) return;
    const ok = await acceptWebConnectionRequest(notif.connection_id);
    if (ok) {
      setNotifs(prev => prev.map(n => n.id === notif.id ? { ...n, connection_status: "accepted", read: true } : n));
    }
  };

  const handleReject = async (notif: WebNotification) => {
    if (!notif.connection_id) return;
    const ok = await rejectWebConnectionRequest(notif.connection_id);
    if (ok) {
      setNotifs(prev => prev.map(n => n.id === notif.id ? { ...n, connection_status: "rejected", read: true } : n));
    }
  };

  const unreadCount = notifs.filter(n => !n.read).length;

  return (
    <AppShell>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "0 0 60px" }}>
        {/* Header */}
        <div style={{ padding: "24px 20px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${BORDER}`, background: WHITE, position: "sticky", top: 0, zIndex: 10 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: NAVY }}>
              {t("notifs_title")}
              {unreadCount > 0 && (
                <span style={{ marginLeft: 10, background: GOLD, color: WHITE, borderRadius: 12, fontSize: 12, fontWeight: 700, padding: "2px 8px" }}>
                  {unreadCount}
                </span>
              )}
            </h1>
          </div>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAll}
              style={{ background: "none", border: "none", cursor: "pointer", color: GOLD, fontSize: 13, fontWeight: 700, fontFamily: "inherit" }}
            >
              {t("notifs_mark_all_read")}
            </button>
          )}
        </div>

        {/* List */}
        <div style={{ background: WHITE }}>
          {loading ? (
            <div style={{ textAlign: "center", padding: 60, color: MUTED }}>{t("notifs_loading")}</div>
          ) : notifs.length === 0 ? (
            <div style={{ textAlign: "center", padding: 80 }}>
              <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
                <div style={{ width: 72, height: 72, borderRadius: "50%", background: GOLD + "20", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <BellIcon size={36} color={GOLD} />
                </div>
              </div>
              <p style={{ fontSize: 16, fontWeight: 800, color: NAVY, margin: "0 0 6px" }}>{t("notifs_calm_title")}</p>
              <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{t("notifs_calm_sub")}</p>
            </div>
          ) : notifs.map(n => (
            <NotifRow key={n.id} notif={n} onRead={handleRead} onAccept={handleAccept} onReject={handleReject} />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
