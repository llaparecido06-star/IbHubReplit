import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { fetchBlockedUsers, unblockUser, BlockedUser } from "@/services/api";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e8e8e3";
const MUTED = "#7a8494";

export default function UsuariosBloqueadosPage() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [, setLocation] = useLocation();
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [unblocking, setUnblocking] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!profile?.id) return;
    fetchBlockedUsers(profile.id).then(setBlocked).finally(() => setLoading(false));
  }, [profile?.id]);

  const handleUnblock = async (user: BlockedUser) => {
    if (!profile?.id) return;
    setUnblocking(prev => new Set(prev).add(user.id));
    const ok = await unblockUser(profile.id, user.id);
    if (ok) {
      setBlocked(prev => prev.filter(u => u.id !== user.id));
    }
    setUnblocking(prev => { const s = new Set(prev); s.delete(user.id); return s; });
  };

  return (
    <AppShell>
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "24px 16px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: NAVY, marginBottom: 6 }}><Icon name="ban" size={16} style={{ marginRight: 6 }} />{t("blocked_title")}</h1>
        <p style={{ color: MUTED, fontSize: 14, marginBottom: 24 }}>
          {t("blocked_desc")}
        </p>

        <div style={{ backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, overflow: "hidden" }}>
          <div style={{ padding: "14px 20px", borderBottom: `1px solid ${BORDER}`, backgroundColor: "#fafaf8" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>
              {blocked.length !== 1
                ? t("blocked_count_plural", { count: blocked.length })
                : t("blocked_count", { count: blocked.length })}
            </span>
          </div>

          {loading ? (
            <div style={{ textAlign: "center", padding: 48, color: MUTED }}>{t("blocked_loading")}</div>
          ) : blocked.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}><Icon name="check" size={40} /></div>
              <p style={{ color: MUTED, fontWeight: 600 }}>{t("blocked_empty")}</p>
              <p style={{ color: MUTED, fontSize: 13 }}>{t("blocked_empty_sub")}</p>
            </div>
          ) : (
            <div>
              {blocked.map((user, idx) => (
                <div
                  key={user.id}
                  style={{
                    display: "flex", alignItems: "center", gap: 14, padding: "14px 20px",
                    borderBottom: idx < blocked.length - 1 ? `1px solid ${BORDER}` : "none",
                  }}
                >
                  <div
                    onClick={() => setLocation(`/app/usuario/${user.id}`)}
                    style={{ width: 46, height: 46, borderRadius: "50%", overflow: "hidden", backgroundColor: BORDER, flexShrink: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  >
                    {user.avatar_url
                      ? <img src={user.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : <span style={{ fontSize: 20 }}>🍷</span>
                    }
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: NAVY, fontSize: 14 }}>
                      {user.full_name ?? t("blocked_user_fallback")}
                    </div>
                    {user.username && <div style={{ color: MUTED, fontSize: 12 }}>@{user.username}</div>}
                  </div>
                  <button
                    onClick={() => handleUnblock(user)}
                    disabled={unblocking.has(user.id)}
                    style={{
                      padding: "8px 16px", borderRadius: 8, border: `1.5px solid ${BORDER}`,
                      backgroundColor: "#fff", color: NAVY, fontWeight: 700, cursor: "pointer", fontSize: 13,
                      opacity: unblocking.has(user.id) ? 0.6 : 1,
                    }}
                  >
                    {unblocking.has(user.id) ? t("blocked_unblocking_btn") : t("blocked_unblock_btn")}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ marginTop: 20, padding: 16, backgroundColor: "#fff8e7", borderRadius: 12, border: "1px solid #f0d080" }}>
          <p style={{ fontSize: 13, color: "#7a5c00", margin: 0 }}>
            <strong>ℹ️ {t("blocked_tip_title")}</strong>, {t("blocked_tip")}
          </p>
        </div>
      </div>
    </AppShell>
  );
}
