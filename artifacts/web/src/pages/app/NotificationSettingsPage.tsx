import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/context/AuthContext";
import {
  DEFAULT_PREFS,
  loadPrefs,
  savePrefs,
  type PrefKey,
} from "@/utils/notificationPrefs";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

interface NotifRow {
  icon: string;
  labelKey: string;
  subKey: string;
  stateKey: PrefKey;
}

const NOTIF_ROW_DEFS: NotifRow[] = [
  { icon: "👤", labelKey: "notif_settings_row_followers_label", subKey: "notif_settings_row_followers_sub", stateKey: "followers" },
  { icon: "💬", labelKey: "notif_settings_row_messages_label",  subKey: "notif_settings_row_messages_sub",  stateKey: "messages" },
  { icon: "💼", labelKey: "notif_settings_row_jobs_label",      subKey: "notif_settings_row_jobs_sub",      stateKey: "jobs" },
  { icon: "❤️", labelKey: "notif_settings_row_likes_label",     subKey: "notif_settings_row_likes_sub",     stateKey: "likes" },
  { icon: "💭", labelKey: "notif_settings_row_comments_label",  subKey: "notif_settings_row_comments_sub",  stateKey: "comments" },
  { icon: "@",  labelKey: "notif_settings_row_mentions_label",  subKey: "notif_settings_row_mentions_sub",  stateKey: "mentions" },
];

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      style={{
        width: 46, height: 26, borderRadius: 13, border: "none",
        backgroundColor: checked ? NAVY : "#d1d5db",
        position: "relative", transition: "background 0.2s", flexShrink: 0, cursor: "pointer",
      }}
    >
      <span style={{
        position: "absolute", top: 3, left: checked ? 23 : 3,
        width: 20, height: 20, borderRadius: "50%", backgroundColor: WHITE,
        transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
      }} />
    </button>
  );
}

export default function NotificationSettingsPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const { user, profile } = useAuth();
  const userId = profile?.id ?? user?.id ?? null;
  const [prefs, setPrefs] = useState<Record<PrefKey, boolean>>(DEFAULT_PREFS);

  useEffect(() => {
    setPrefs(loadPrefs(userId));
  }, [userId]);

  const toggle = (key: PrefKey) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      savePrefs(next, userId);
      return next;
    });
  };

  return (
    <AppShell>
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "16px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 2px" }}>
          <button
            type="button"
            onClick={() => setLocation("/app/configuracoes")}
            aria-label={t("notif_settings_back_aria")}
            style={{ background: "none", border: "none", cursor: "pointer", color: NAVY, fontSize: 22, padding: 4 }}
          >‹</button>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: NAVY, margin: 0 }}>{t("notif_settings_title")}</h1>
        </div>

        <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, padding: 16 }}>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <div style={{
              width: 48, height: 48, borderRadius: 12, backgroundColor: `${GOLD}18`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 22,
            }} aria-hidden><Icon name="phone" size={22} /></div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: NAVY }}>{t("notif_settings_push_title")}</div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 4, lineHeight: 1.5 }}>
                {t("notif_settings_push_sub")}
              </div>
            </div>
          </div>
        </div>

        <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, overflow: "hidden" }}>
          {NOTIF_ROW_DEFS.map((row, i) => {
            const label = t(row.labelKey);
            return (
              <div
                key={row.stateKey}
                style={{
                  display: "flex", alignItems: "center", gap: 14, padding: 14,
                  borderBottom: i < NOTIF_ROW_DEFS.length - 1 ? `1px solid ${BORDER}` : "none",
                }}
              >
                <div style={{
                  width: 36, height: 36, borderRadius: 10, backgroundColor: `${GOLD}18`,
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 16,
                  color: GOLD, fontWeight: 800,
                }} aria-hidden><EmojiIcon emoji={row.icon} size={16} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{label}</div>
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{t(row.subKey)}</div>
                </div>
                <Switch
                  checked={prefs[row.stateKey]}
                  onChange={() => toggle(row.stateKey)}
                  label={t("notif_settings_toggle_aria", { label })}
                />
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
