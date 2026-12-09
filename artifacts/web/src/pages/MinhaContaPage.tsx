import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import React, { useEffect, useRef, useState } from "react";
import { fmtDate } from "@/lib/formatLocale";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import {
  Edit2, BarChart2, Shield, Bookmark, Bell, Lock, Slash, Star,
  FileText, Mail, AlertCircle, ChevronRight, LogOut,
} from "lucide-react";
import { usePushSubscription } from "@/hooks/usePushSubscription";

function useWindowWidth() {
  const [w, setW] = useState(typeof window !== "undefined" ? window.innerWidth : 1280);
  useEffect(() => {
    const h = () => setW(window.innerWidth);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return w;
}
import { createPortalSession } from "@/services/stripe";
import { AppShell } from "@/components/layout/AppShell";
import { getEntitlementStatus } from "@/utils/entitlement";
import { supabase } from "@/lib/supabase";
import { ci } from "@/lib/corporateInvitationsText";
import { CorporateAccessPanel } from "@/components/CorporateAccessPanel";
import { GuestBenefitPanel } from "@/components/GuestBenefitPanel";
import { usePlans, formatPlanPrice } from "@/hooks/usePlans";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

const NAVY  = "#0d1b2a";
const GOLD  = "#c9a84c";
const WHITE = "#ffffff";
const BORDER = "#e8e8e3";
const MUTED = "#7a8494";
const BG    = "#f5f5f0";

const LANGUAGES = [
  { code: "pt", flag: "🇧🇷", label: "PT" },
  { code: "en", flag: "🇺🇸", label: "EN" },
  { code: "es", flag: "🇪🇸", label: "ES" },
  { code: "it", flag: "🇮🇹", label: "IT" },
  { code: "fr", flag: "🇫🇷", label: "FR" },
] as const;

type Section = "perfil" | "assinatura" | "seguranca" | "notificacoes" | "privacidade" | "suporte";

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ backgroundColor: WHITE, borderRadius: 16, border: `1px solid ${BORDER}`, padding: "24px", marginBottom: 20 }}>
      {children}
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h2 style={{ fontSize: 16, fontWeight: 800, color: NAVY, marginBottom: 20, marginTop: 0 }}>{title}</h2>;
}

function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 14, marginBottom: 14, borderBottom: `1px solid ${BORDER}` }}>
      <div>
        <div style={{ fontSize: 14, fontWeight: 600, color: NAVY }}>{label}</div>
        {desc && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{desc}</div>}
      </div>
      <button
        onClick={() => onChange(!value)}
        style={{
          width: 44, height: 24, borderRadius: 12, border: "none", cursor: "pointer",
          backgroundColor: value ? GOLD : "#d1d5db",
          position: "relative", transition: "background 0.2s", flexShrink: 0,
        }}
      >
        <div style={{
          width: 18, height: 18, borderRadius: "50%", backgroundColor: WHITE,
          position: "absolute", top: 3, transition: "left 0.2s",
          left: value ? 23 : 3,
          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        }} />
      </button>
    </div>
  );
}

export default function MinhaContaPage() {
  const { t, i18n: i18nHook } = useTranslation();
  const { session, profile, signOut, patchProfile, resetPassword } = useAuth();
  const [, setLocation] = useLocation();
  const width = useWindowWidth();
  const isMobile = width < 768;
  const [activeSection, setActiveSection] = useState<Section>("perfil");
  const [mobileView, setMobileView] = useState<"menu" | Section>("menu");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const webPush = usePushSubscription();

  // Subscription
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError]     = useState<string | null>(null);

  // Profile editing
  const [fullName,  setFullName]  = useState(profile?.full_name ?? "");
  const [bio,       setBio]       = useState((profile as any)?.bio ?? "");
  const [headline,  setHeadline]  = useState((profile as any)?.headline ?? "");
  const [position,  setPosition]  = useState((profile as any)?.position ?? "");
  const [company,   setCompany]   = useState((profile as any)?.company ?? "");
  const [saving,    setSaving]    = useState(false);
  const [saved,     setSaved]     = useState(false);

  // Notifications — initialised from profile once loaded
  const [notifFeed,    setNotifFeed]    = useState((profile as any)?.notif_feed    ?? true);
  const [notifMsgs,    setNotifMsgs]    = useState((profile as any)?.notif_msgs    ?? true);
  const [notifOport,   setNotifOport]   = useState((profile as any)?.notif_oport   ?? true);
  const [notifEmail,   setNotifEmail]   = useState((profile as any)?.notif_email   ?? true);

  // Privacy
  const [pubPerfil,    setPubPerfil]    = useState((profile as any)?.is_public        ?? true);
  const [showConex,    setShowConex]    = useState((profile as any)?.show_connections  ?? true);
  const [allowMsg,     setAllowMsg]     = useState((profile as any)?.allow_messages    ?? true);

  useEffect(() => {
    if (profile) {
      setFullName((profile as any).full_name ?? "");
      setBio((profile as any).bio ?? "");
      setHeadline((profile as any).headline ?? "");
      setPosition((profile as any).position ?? "");
      setCompany((profile as any).company ?? "");
      setNotifFeed((profile as any).notif_feed ?? true);
      setNotifMsgs((profile as any).notif_msgs ?? true);
      setNotifOport((profile as any).notif_oport ?? true);
      setNotifEmail((profile as any).notif_email ?? true);
      setPubPerfil((profile as any).is_public ?? true);
      setShowConex((profile as any).show_connections ?? true);
      setAllowMsg((profile as any).allow_messages ?? true);
    }
  }, [profile]);

  async function savePref(field: string, value: boolean) {
    if (!profile?.id) return;
    await supabase.from("profiles").update({ [field]: value }).or(`id.eq.${profile.id},user_id.eq.${profile.id}`);
  }

  const { paidPlans, getPlanLabel } = usePlans();
  const plan               = profile?.plan ?? "gratuito";
  const entitleStatus      = getEntitlementStatus(profile);
  const isAnnual           = entitleStatus === "annual";
  const annualPlanExpiresAt = (profile as any)?.annual_plan_expires_at ?? null;
  const stripeStatus       = profile?.stripe_subscription_status ?? null;
  const periodEnd          = profile?.stripe_current_period_end ?? null;

  const STATUS_LABELS: Record<string, { label: string; color: string; bg: string }> = {
    active:    { label: t("account_status_active"),    color: "#059669", bg: "#d1fae5" },
    trialing:  { label: t("account_status_trialing"),  color: "#2563eb", bg: "#dbeafe" },
    past_due:  { label: t("account_status_past_due"),  color: "#d97706", bg: "#fef3c7" },
    canceled:  { label: t("account_status_canceled"),  color: "#dc2626", bg: "#fee2e2" },
    inactive:  { label: t("account_status_inactive"),  color: "#6b7280", bg: "#f3f4f6" },
    annual:    { label: t("account_status_annual"),    color: "#c9a84c", bg: "#fef9ee" },
  };

  const status = isAnnual
    ? STATUS_LABELS.annual
    : stripeStatus
      ? STATUS_LABELS[stripeStatus] ?? STATUS_LABELS.inactive
      : STATUS_LABELS.inactive;
  const hasStripeSub  = entitleStatus === "active" || entitleStatus === "trialing" || entitleStatus === "courtesy";
  const hasActiveSub  = hasStripeSub || isAnnual;
  const isPastDue     = entitleStatus === "past_due";
  const currentPlanData = paidPlans.find(p => p.id === plan);

  const SECTIONS: { key: Section; label: string; emoji: string }[] = [
    { key: "perfil",         label: t("account_section_profile"),       emoji: "👤" },
    { key: "assinatura",     label: t("account_section_subscription"),   emoji: "⭐" },
    { key: "notificacoes",   label: t("account_section_notifications"),  emoji: "🔔" },
    { key: "privacidade",    label: t("account_section_privacy"),        emoji: "🔒" },
    { key: "seguranca",      label: t("account_section_security"),       emoji: "🛡️" },
    { key: "suporte",        label: t("account_section_support"),        emoji: "💬" },
  ];

  async function handlePortal() {
    if (!session) return;
    setPortalLoading(true);
    setPortalError(null);
    try {
      const { url } = await createPortalSession(session.access_token);
      window.location.href = url;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t("account_subscription_portal_title");
      setPortalError(message);
    } finally {
      setPortalLoading(false);
    }
  }

  async function handleAvatarUpload(file: File) {
    if (!profile?.id || avatarUploading) return;
    const ext = file.name.split(".").pop() ?? "jpg";
    const path = `${profile.id}/${Date.now()}.${ext}`;
    setAvatarUploading(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, bytes, { contentType: file.type, upsert: true });
      if (upErr) { console.error("avatar upload:", upErr); return; }
      const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;
      await supabase.from("profiles").update({ avatar_url: publicUrl }).or(`id.eq.${profile.id},user_id.eq.${profile.id}`);
      patchProfile({ avatar_url: publicUrl });
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleSavePerfil() {
    if (!profile?.id) return;
    setSaving(true);
    try {
      const patch = { full_name: fullName, bio, headline, position, company };
      const { error } = await supabase.from("profiles").update(patch).or(`id.eq.${profile.id},user_id.eq.${profile.id}`);
      if (!error) {
        patchProfile(patch);
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      }
    } finally {
      setSaving(false);
    }
  }

  function renderSection() {
    switch (activeSection) {

      case "perfil": return (
        <Card>
          <SectionTitle title={t("account_profile_title")} />
          {/* Avatar */}
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", overflow: "hidden", backgroundColor: "#722f37", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 900, color: WHITE, flexShrink: 0 }}>
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                (profile?.full_name ?? "U")[0].toUpperCase()
              )}
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleAvatarUpload(f); e.target.value = ""; }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                style={{ fontSize: 13, fontWeight: 700, color: GOLD, backgroundColor: `${GOLD}12`, border: `1px solid ${GOLD}40`, borderRadius: 8, padding: "7px 16px", cursor: avatarUploading ? "not-allowed" : "pointer", opacity: avatarUploading ? 0.6 : 1 }}
              >
                {avatarUploading ? t("account_profile_avatar_uploading") : t("account_profile_avatar_change")}
              </button>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>{t("account_profile_avatar_hint")}</div>
            </div>
          </div>

          {[
            { label: t("account_profile_name_label"),     value: fullName,  setter: setFullName,  placeholder: t("account_profile_name_placeholder") },
            { label: t("account_profile_headline_label"), value: headline,  setter: setHeadline,  placeholder: t("account_profile_headline_placeholder") },
            { label: t("account_profile_position_label"), value: position,  setter: setPosition,  placeholder: t("account_profile_position_placeholder") },
            { label: t("account_profile_company_label"),  value: company,   setter: setCompany,   placeholder: t("account_profile_company_placeholder") },
          ].map(({ label, value, setter, placeholder }) => (
            <div key={label} style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 5 }}>{label}</label>
              <input aria-label={placeholder} value={value} onChange={e => setter(e.target.value)} placeholder={placeholder} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: 14, outline: "none", fontFamily: "inherit" }} />
            </div>
          ))}

          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: NAVY, display: "block", marginBottom: 5 }}>{t("account_profile_bio_label")}</label>
            <textarea aria-label={t("account_profile_bio_placeholder")} value={bio} onChange={e => setBio(e.target.value)} placeholder={t("account_profile_bio_placeholder")} rows={4} style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: 14, outline: "none", resize: "none", fontFamily: "inherit" }} />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button onClick={handleSavePerfil} disabled={saving} style={{ backgroundColor: GOLD, color: NAVY, fontWeight: 800, fontSize: 14, border: "none", borderRadius: 10, padding: "12px 28px", cursor: "pointer", opacity: saving ? 0.7 : 1 }}>
              {saving ? t("account_saving") : saved ? `✓ ${t("account_saved")}` : `${t("account_save_btn")} ${t("account_profile_save_changes")}`}
            </button>
            {saved && <span style={{ fontSize: 13, color: "#059669", fontWeight: 600 }}>{t("account_profile_saved_msg")}</span>}
          </div>
        </Card>
      );

      case "assinatura": return (
        <div>
          {/* Current plan card */}
          <Card>
            <SectionTitle title={t("account_subscription_title")} />

            {/* Plan info row */}
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontSize: 26, fontWeight: 900, color: NAVY }}>
                  {getPlanLabel(plan)}
                </div>
                {currentPlanData && (
                  <div style={{ fontSize: 13, color: GOLD, fontWeight: 700, marginTop: 2 }}>
                    {formatPlanPrice(currentPlanData).main}
                    {formatPlanPrice(currentPlanData).period && (
                      <span style={{ fontWeight: 400, color: MUTED }}>{formatPlanPrice(currentPlanData).period}</span>
                    )}
                  </div>
                )}
                {isAnnual && annualPlanExpiresAt ? (
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>
                    {t("account_subscription_annual")}: <strong>{fmtDate(annualPlanExpiresAt, {}, i18nHook.language)}</strong>
                  </div>
                ) : periodEnd ? (
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>
                    {hasStripeSub ? t("account_subscription_renews") : t("account_subscription_ends")}: <strong>{fmtDate(periodEnd, {}, i18nHook.language)}</strong>
                  </div>
                ) : null}
              </div>
              <div style={{ backgroundColor: status.bg, color: status.color, fontWeight: 700, fontSize: 12, padding: "6px 16px", borderRadius: 100, whiteSpace: "nowrap" }}>
                {status.label}
              </div>
            </div>

            {/* Features of current plan */}
            {currentPlanData && currentPlanData.features.filter(f => !f.startsWith("mercado:")).length > 0 && (
              <div style={{ backgroundColor: BG, borderRadius: 10, padding: "14px 16px", marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.5 }}>
                  {t("account_subscription_plan_features")}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {currentPlanData.features.filter(f => !f.startsWith("mercado:")).map(f => (
                    <div key={f} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: NAVY }}>
                      <span style={{ color: "#059669", fontSize: 14 }}>✓</span> {f}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pagamento pendente */}
            {isPastDue && (
              <div style={{ backgroundColor: "#fef3c7", border: "1px solid #fde68a", borderRadius: 10, padding: "12px 14px", marginBottom: 14, fontSize: 13, color: "#92400e", display: "flex", alignItems: "flex-start", gap: 8 }}>
                <span><Icon name="alert" size={18} /></span>
                <span>{t("account_subscription_past_due_msg")} <strong>{t("account_subscription_past_due_action")}</strong> {t("account_subscription_past_due_end")}</span>
              </div>
            )}

            {/* CTA buttons */}
            {(plan === "gratuito" || plan === "basico") && !hasActiveSub ? (
              <button onClick={() => setLocation("/assinar")} style={{ width: "100%", backgroundColor: GOLD, color: NAVY, border: "none", borderRadius: 10, padding: "14px 0", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>
                {t("account_subscription_upgrade")}
              </button>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {(hasStripeSub || isPastDue) && (
                  <button onClick={handlePortal} disabled={portalLoading} style={{ width: "100%", backgroundColor: NAVY, color: WHITE, border: "none", borderRadius: 10, padding: "14px 0", fontSize: 15, fontWeight: 700, cursor: "pointer", opacity: portalLoading ? 0.7 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    <span><Icon name="settings" size={18} /></span>
                    <span>{portalLoading ? t("account_subscription_opening") : t("account_subscription_manage")}</span>
                  </button>
                )}
                {!hasActiveSub && (
                  <button onClick={() => setLocation("/assinar")} style={{ width: "100%", backgroundColor: GOLD, color: NAVY, border: "none", borderRadius: 10, padding: "14px 0", fontSize: 15, fontWeight: 800, cursor: "pointer" }}>
                    {t("account_subscription_reactivate")}
                  </button>
                )}
                {hasActiveSub && (
                  <button onClick={() => setLocation("/assinar")} style={{ width: "100%", backgroundColor: "transparent", color: MUTED, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "12px 0", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                    {t("account_subscription_view_plans")}
                  </button>
                )}
              </div>
            )}
            <button onClick={() => setLocation("/convites-corporativos")} data-testid="link-corporate-invitations" style={{ width: "100%", marginTop: 10, backgroundColor: "transparent", color: NAVY, border: `1px dashed ${GOLD}`, borderRadius: 10, padding: "12px 0", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
              {ci("entry")}
            </button>

            {portalError && (
              <p style={{ fontSize: 13, color: "#dc2626", marginTop: 12, textAlign: "center", backgroundColor: "#fef2f2", padding: "10px", borderRadius: 8 }}>
                <Icon name="alert" size={16} style={{ marginRight: 6 }} />{portalError}
              </p>
            )}
          </Card>

          {/* Portal Stripe explanation card */}
          {(hasStripeSub || isPastDue) && (
            <Card>
              <SectionTitle title={t("account_subscription_portal_title")} />
              <p style={{ fontSize: 13, color: MUTED, margin: "0 0 16px", lineHeight: 1.6 }}>
                {t("account_subscription_portal_desc")}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12, marginBottom: 16 }}>
                {[
                  { emoji: "💳", title: t("account_subscription_change_card"),  desc: t("account_subscription_change_card_desc") },
                  { emoji: "🧾", title: t("account_subscription_invoices"),     desc: t("account_subscription_invoices_desc") },
                  { emoji: "📋", title: t("account_subscription_history"),      desc: t("account_subscription_history_desc") },
                  { emoji: "🔄", title: t("account_subscription_change_plan"),  desc: t("account_subscription_change_plan_desc") },
                  { emoji: "❌", title: t("account_cancel_btn"),                desc: t("account_subscription_cancel_desc") },
                ].map(item => (
                  <div key={item.title} style={{ backgroundColor: BG, borderRadius: 10, padding: "14px 12px" }}>
                    <div style={{ fontSize: 22, marginBottom: 6 }}>{item.emoji}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 4 }}>{item.title}</div>
                    <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.5 }}>{item.desc}</div>
                  </div>
                ))}
              </div>
              <button onClick={handlePortal} disabled={portalLoading} style={{ width: "100%", backgroundColor: NAVY, color: WHITE, border: "none", borderRadius: 10, padding: "13px 0", fontSize: 14, fontWeight: 700, cursor: "pointer", opacity: portalLoading ? 0.7 : 1 }}>
                {portalLoading ? t("account_subscription_opening") : t("account_subscription_open_portal")}
              </button>
            </Card>
          )}
        </div>
      );

      case "notificacoes": return (
        <Card>
          <SectionTitle title={t("account_lang_title")} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 24, paddingBottom: 20, borderBottom: `1px solid ${BORDER}` }}>
            {LANGUAGES.map(lang => {
              const isActive = i18nHook.language === lang.code || i18nHook.language.startsWith(lang.code + "-");
              return (
                <button
                  key={lang.code}
                  onClick={() => {
                    i18n.changeLanguage(lang.code);
                    localStorage.setItem("ibhub_lang", lang.code);
                  }}
                  style={{
                    display: "flex", alignItems: "center", gap: 6,
                    padding: "8px 14px", border: "none", borderRadius: 8, cursor: "pointer",
                    fontSize: 14, fontWeight: isActive ? 800 : 500,
                    color: isActive ? GOLD : NAVY,
                    backgroundColor: isActive ? `${GOLD}18` : BG,
                    fontFamily: "inherit",
                    outline: isActive ? `2px solid ${GOLD}` : `1px solid ${BORDER}`,
                  }}
                >
                  <span style={{ fontSize: 18 }}>{lang.flag}</span>
                  {lang.label}
                </button>
              );
            })}
          </div>
          <SectionTitle title={t("account_notif_title")} />
          <Toggle label={t("account_notif_feed_label")}  desc={t("account_notif_feed_desc")}  value={notifFeed}   onChange={v => { setNotifFeed(v); savePref("notif_feed", v); }} />
          <Toggle label={t("account_notif_msgs_label")}  desc={t("account_notif_msgs_desc")}  value={notifMsgs}   onChange={v => { setNotifMsgs(v); savePref("notif_msgs", v); }} />
          <Toggle label={t("account_notif_oport_label")} desc={t("account_notif_oport_desc")} value={notifOport}  onChange={v => { setNotifOport(v); savePref("notif_oport", v); }} />
          <Toggle label={t("account_notif_email_label")} desc={t("account_notif_email_desc")} value={notifEmail}  onChange={v => { setNotifEmail(v); savePref("notif_email", v); }} />

          {/* Web Push */}
          {!webPush.isSupported ? null : (
            <div style={{ paddingBottom: 14, marginBottom: 14, borderBottom: `1px solid ${BORDER}` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: NAVY }}>{t("account_notif_browser_label")}</div>
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
                    {webPush.permission === "denied"
                      ? t("account_notif_browser_blocked")
                      : t("account_notif_browser_desc")}
                  </div>
                </div>
                <button
                  onClick={webPush.subscribed ? webPush.unsubscribe : webPush.subscribe}
                  disabled={webPush.loading || webPush.permission === "denied"}
                  style={{
                    width: 44, height: 24, borderRadius: 12, border: "none",
                    cursor: webPush.permission === "denied" ? "not-allowed" : "pointer",
                    backgroundColor: webPush.subscribed ? GOLD : "#d1d5db",
                    position: "relative", transition: "background 0.2s", flexShrink: 0,
                    opacity: webPush.loading ? 0.6 : 1,
                  }}
                >
                  <div style={{
                    width: 18, height: 18, borderRadius: "50%", backgroundColor: WHITE,
                    position: "absolute", top: 3, transition: "left 0.2s",
                    left: webPush.subscribed ? 23 : 3,
                    boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                  }} />
                </button>
              </div>
              {webPush.error && (
                <div style={{ fontSize: 12, color: "#dc2626", marginTop: 6 }}>{webPush.error}</div>
              )}
            </div>
          )}

          <p style={{ fontSize: 12, color: MUTED, marginTop: 0 }}>{t("account_notif_auto_saved")}</p>
        </Card>
      );

      case "privacidade": return (
        <Card>
          <SectionTitle title={t("account_privacy_title")} />
          <Toggle label={t("account_privacy_profile_label")}     desc={t("account_privacy_profile_desc")}     value={pubPerfil}  onChange={v => { setPubPerfil(v); savePref("is_public", v); }} />
          <Toggle label={t("account_privacy_connections_label")} desc={t("account_privacy_connections_desc")} value={showConex}  onChange={v => { setShowConex(v); savePref("show_connections", v); }} />
          <Toggle label={t("account_privacy_messages_label")}    desc={t("account_privacy_messages_desc")}    value={allowMsg}   onChange={v => { setAllowMsg(v); savePref("allow_messages", v); }} />
          <p style={{ fontSize: 12, color: MUTED, marginTop: 0 }}>{t("account_privacy_auto_saved")}</p>
        </Card>
      );

      case "seguranca": return (
        <Card>
          <SectionTitle title={t("account_security_title")} />
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: NAVY, marginBottom: 4 }}>{t("account_security_email_label")}</div>
            <div style={{ fontSize: 14, color: MUTED, backgroundColor: BG, padding: "10px 14px", borderRadius: 10 }}>
              {session?.user?.email ?? "—"}
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, marginBottom: 6 }}>{t("account_security_password_title")}</div>
            <p style={{ fontSize: 13, color: MUTED, margin: "0 0 12px" }}>{t("account_security_password_desc")}</p>
            <button
              onClick={async () => {
                if (!session?.user?.email) return;
                const { error } = await resetPassword(session.user.email);
                if (error) alert(error);
                else alert(t("account_security_password_sent"));
              }}
              style={{ backgroundColor: NAVY, color: WHITE, fontWeight: 700, fontSize: 14, border: "none", borderRadius: 10, padding: "11px 24px", cursor: "pointer" }}
            >
              {t("account_security_password_btn")}
            </button>
          </div>

          <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 20 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#dc2626", marginBottom: 6 }}>{t("account_security_logout_title")}</div>
            <button
              onClick={async () => { await signOut(); setLocation("/"); }}
              style={{ width: "100%", backgroundColor: "transparent", color: "#dc2626", border: `1px solid #fee2e2`, borderRadius: 10, padding: "12px 0", fontSize: 14, fontWeight: 700, cursor: "pointer" }}
            >
              {t("account_security_logout_btn")}
            </button>
          </div>
        </Card>
      );

      case "suporte": return (
        <Card>
          <SectionTitle title={t("account_support_title")} />
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {([
              { icon: "💬", label: t("account_support_contact_label"), desc: t("account_support_contact_desc"), to: "/app/configuracoes/contato",      external: false },
              { icon: "🐛", label: t("account_support_bug_label"),     desc: t("account_support_bug_desc"),     to: "/app/configuracoes/reportar-bug", external: false },
              { icon: "🚩", label: t("account_support_reports_label"), desc: t("account_support_reports_desc"), to: "/app/configuracoes/denuncias",    external: false },
              { icon: "📜", label: t("account_support_terms_label"),   desc: t("account_support_terms_desc"),   to: "/termos-de-uso",                  external: false },
              { icon: "🔐", label: t("account_support_privacy_label"), desc: t("account_support_privacy_desc"), to: "/politica-de-privacidade",        external: false },
            ] as const).map(item => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (item.external) window.open(item.to, "_blank", "noopener,noreferrer");
                  else setLocation(item.to);
                }}
                style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderRadius: 10, border: `1px solid ${BORDER}`, color: NAVY, backgroundColor: BG, transition: "background 0.12s", cursor: "pointer", fontFamily: "inherit", textAlign: "left", width: "100%" }}
                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = `${GOLD}12`; }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.backgroundColor = BG; }}
              >
                <span style={{ fontSize: 22 }} aria-hidden><EmojiIcon emoji={item.icon} size={22} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: MUTED }}>{item.desc}</div>
                </div>
                <span aria-hidden style={{ color: MUTED, fontSize: 18 }}>›</span>
              </button>
            ))}
          </div>
          <div style={{ marginTop: 20, textAlign: "center", fontSize: 12, color: MUTED }}>{t("account_support_footer")}</div>
        </Card>
      );

      default: return null;
    }
  }

  if (isMobile) {
    const name      = profile?.full_name ?? t("conn_user_fallback");
    const initial   = name.charAt(0).toUpperCase();
    const planRaw   = profile?.plan ?? "";
    const planMap2: Record<string, string> = {
      gratuito:     t("account_mobile_plan_free"),
      profissional: t("account_mobile_plan_pro"),
      basico:       t("account_mobile_plan_basic"),
      empresa:      t("account_mobile_plan_company"),
      executivo:    t("account_mobile_plan_exec"),
      free:         t("account_mobile_plan_free"),
      premium:      t("account_mobile_plan_pro"),
      business:     t("account_mobile_plan_company"),
      exclusive:    t("account_mobile_plan_exec"),
    };
    const planLabel2 = planMap2[planRaw.toLowerCase()] ?? (planRaw ? `${t("account_mobile_subscription")} ${planRaw}` : t("account_mobile_plan_free"));

    const sectionTitles: Record<Section, string> = {
      perfil:       t("account_mobile_edit_profile"),
      assinatura:   t("account_section_subscription"),
      notificacoes: t("account_section_notifications"),
      privacidade:  t("account_section_privacy"),
      seguranca:    t("account_section_security"),
      suporte:      t("account_support_title"),
    };

    type IconComp = React.ComponentType<{ size?: number; color?: string }>;
    type MobileRow =
      | { kind: "section"; icon: IconComp; label: string; sub: string; section: Section }
      | { kind: "route";   icon: IconComp; label: string; sub: string; href: string };

    const mobileSections: { title: string; rows: MobileRow[] }[] = [
      {
        title: t("account_mobile_group_account"),
        rows: [
          { kind: "section", icon: Edit2,     label: t("account_mobile_edit_profile"),   sub: t("account_mobile_edit_profile_sub"),   section: "perfil" },
          { kind: "route",   icon: BarChart2, label: t("account_mobile_analytics"),      sub: t("account_mobile_analytics_sub"),      href: "/app/analytics" },
          { kind: "route",   icon: Shield,    label: t("account_mobile_certs"),          sub: t("account_mobile_certs_sub"),          href: "/app/certificacoes" },
        ],
      },
      {
        title: t("account_mobile_group_content"),
        rows: [
          { kind: "route", icon: Bookmark, label: t("account_mobile_saved"), sub: t("account_mobile_saved_sub"), href: "/app/salvos" },
        ],
      },
      {
        title: t("account_mobile_group_prefs"),
        rows: [
          { kind: "section", icon: Bell,   label: t("account_mobile_notifications"), sub: t("account_mobile_notifications_sub"), section: "notificacoes" },
          { kind: "section", icon: Lock,   label: t("account_mobile_privacy"),       sub: t("account_mobile_privacy_sub"),       section: "privacidade" },
          { kind: "section", icon: Shield, label: t("account_mobile_security"),      sub: t("account_mobile_security_sub"),      section: "seguranca" },
          { kind: "route",   icon: Slash,  label: t("account_mobile_blocked"),       sub: t("account_mobile_blocked_sub"),       href: "/app/bloqueados" },
        ],
      },
      {
        title: t("account_mobile_group_subscription"),
        rows: [
          { kind: "section", icon: Star, label: t("account_mobile_subscription"), sub: t("account_mobile_subscription_sub"), section: "assinatura" },
          { kind: "route", icon: Mail, label: ci("entry"), sub: ci("entrySub"), href: "/convites-corporativos" },
        ],
      },
      {
        title: t("account_mobile_group_support"),
        rows: [
          { kind: "route", icon: Mail,        label: t("account_mobile_contact"),        sub: t("account_mobile_contact_sub"),        href: "/app/configuracoes/contato" },
          { kind: "route", icon: AlertCircle, label: t("account_mobile_bug"),            sub: t("account_mobile_bug_sub"),            href: "/app/configuracoes/reportar-bug" },
          { kind: "route", icon: AlertCircle, label: t("account_mobile_reports"),        sub: t("account_mobile_reports_sub"),        href: "/app/configuracoes/denuncias" },
          { kind: "route", icon: FileText,    label: t("account_mobile_terms"),          sub: t("account_mobile_terms_sub"),          href: "/termos-de-uso" },
          { kind: "route", icon: FileText,    label: t("account_mobile_privacy_policy"), sub: t("account_mobile_privacy_policy_sub"), href: "/politica-de-privacidade" },
        ],
      },
    ];

    function handleMobileRow(row: MobileRow) {
      if (row.kind === "section") {
        setMobileView(row.section);
        setActiveSection(row.section);
      } else {
        if (row.href.startsWith("http") || row.href.startsWith("mailto")) {
          window.open(row.href, "_blank");
        } else {
          setLocation(row.href);
        }
      }
    }

    if (mobileView !== "menu") {
      return (
        <AppShell>
          <div style={{ backgroundColor: "#f2f3f5", minHeight: "100vh", paddingBottom: 80 }}>
            <div style={{ position: "sticky", top: 56, zIndex: 20, backgroundColor: WHITE, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px" }}>
              <button
                onClick={() => setMobileView("menu")}
                style={{ background: "none", border: "none", cursor: "pointer", color: NAVY, display: "flex", alignItems: "center", padding: 0 }}
              >
                <ChevronRight size={22} color={NAVY} style={{ transform: "rotate(180deg)" }} />
              </button>
              <span style={{ fontSize: 18, fontWeight: 800, color: NAVY }}>{sectionTitles[mobileView as Section]}</span>
              <div style={{ width: 22 }} />
            </div>
            <div style={{ padding: "16px" }}>
              {renderSection()}
            </div>
          </div>
        </AppShell>
      );
    }

    return (
      <AppShell>
        <div style={{ backgroundColor: "#f2f3f5", minHeight: "100vh", paddingBottom: 80 }}>

          {/* Header */}
          <div style={{ backgroundColor: WHITE, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px" }}>
            <div style={{ width: 22 }} />
            <span style={{ fontSize: 20, fontWeight: 700, color: NAVY }}>{t("account_mobile_title")}</span>
            <div style={{ width: 22 }} />
          </div>

          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>

            {/* User card */}
            <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, padding: 16, display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 48, height: 48, borderRadius: 24, overflow: "hidden", backgroundColor: NAVY, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800, color: GOLD, flexShrink: 0 }}>
                {profile?.avatar_url
                  ? <img src={profile.avatar_url} alt="avatar" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : initial}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
                <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>{planLabel2}</div>
              </div>
            </div>

            {/* Account-level slot (mobile); self-hides without a guest benefit. */}
            <CorporateAccessPanel />
            <GuestBenefitPanel />

            {/* Sections */}
            {mobileSections.map(group => (
              <div key={group.title}>
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase" as const, padding: "0 2px 8px" }}>
                  {group.title}
                </div>
                <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, overflow: "hidden" }}>
                  {group.rows.map((row, i) => {
                    const IconEl = row.icon;
                    return (
                      <button
                        key={row.label}
                        onClick={() => handleMobileRow(row)}
                        style={{
                          width: "100%", display: "flex", alignItems: "center", gap: 12,
                          padding: 14, background: "none", border: "none", cursor: "pointer",
                          borderBottom: i < group.rows.length - 1 ? `1px solid ${BORDER}` : "none",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: "#f2f3f5", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <IconEl size={16} color={MUTED} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{row.label}</div>
                          <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{row.sub}</div>
                        </div>
                        <ChevronRight size={18} color={MUTED} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Language picker */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase" as const, padding: "0 2px 8px" }}>
                <Icon name="globe" size={16} style={{ marginRight: 6 }} />{t("account_lang_title")}
              </div>
              <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, padding: "12px 14px" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {LANGUAGES.map(lang => {
                    const isActive = i18nHook.language === lang.code || i18nHook.language.startsWith(lang.code + "-");
                    return (
                      <button
                        key={lang.code}
                        onClick={() => {
                          i18n.changeLanguage(lang.code);
                          localStorage.setItem("ibhub_lang", lang.code);
                        }}
                        style={{
                          display: "flex", alignItems: "center", gap: 6,
                          padding: "8px 14px", border: "none", borderRadius: 8, cursor: "pointer",
                          fontSize: 14, fontWeight: isActive ? 800 : 500,
                          color: isActive ? GOLD : NAVY,
                          backgroundColor: isActive ? `${GOLD}18` : BG,
                          fontFamily: "inherit",
                          outline: isActive ? `2px solid ${GOLD}` : `1px solid ${BORDER}`,
                        }}
                      >
                        <span style={{ fontSize: 18 }}>{lang.flag}</span>
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Admin panel */}
            {profile?.is_admin && (
              <div>
                <div style={{ backgroundColor: WHITE, borderRadius: 12, border: `1px solid ${BORDER}`, overflow: "hidden" }}>
                  <button
                    onClick={() => setLocation("/admin")}
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 14, background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
                  >
                    <div style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: `${GOLD}18`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Shield size={16} color={GOLD} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{t("account_mobile_admin")}</div>
                      <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{t("account_mobile_admin_sub")}</div>
                    </div>
                    <ChevronRight size={18} color={MUTED} />
                  </button>
                </div>
              </div>
            )}

            {/* Sign out */}
            <button
              onClick={async () => { await signOut(); setLocation("/"); }}
              style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "16px 0", borderRadius: 12, border: "1.5px solid #dc2626", background: "none", cursor: "pointer", width: "100%" }}
            >
              <LogOut size={16} color="#dc2626" />
              <span style={{ fontSize: 15, fontWeight: 700, color: "#dc2626" }}>{t("account_mobile_signout")}</span>
            </button>

            {/* Footer */}
            <div style={{ textAlign: "center", fontSize: 12, color: MUTED, paddingBottom: 8 }}>{t("account_mobile_footer")}</div>

          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "8px 0" }}>
        <h1 style={{ fontSize: 22, fontWeight: 900, color: NAVY, marginBottom: 20 }}>{t("account_settings_title")}</h1>

        {/* Always reachable account-level slot (desktop); self-hides without a guest benefit. */}
        <CorporateAccessPanel />
            <GuestBenefitPanel />

        {/* Section tabs */}
        <div style={{ display: "flex", gap: 4, marginBottom: 20, overflowX: "auto", paddingBottom: 2 }}>
          {SECTIONS.map(s => (
            <button
              key={s.key}
              onClick={() => setActiveSection(s.key)}
              style={{
                padding: "8px 16px", borderRadius: 20, fontSize: 13, fontWeight: activeSection === s.key ? 700 : 500,
                border: `1px solid ${activeSection === s.key ? GOLD : BORDER}`,
                backgroundColor: activeSection === s.key ? `${GOLD}12` : WHITE,
                color: activeSection === s.key ? GOLD : MUTED,
                cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
              }}
            >
              {s.emoji} {s.label}
            </button>
          ))}
        </div>

        {renderSection()}
      </div>
    </AppShell>
  );
}
