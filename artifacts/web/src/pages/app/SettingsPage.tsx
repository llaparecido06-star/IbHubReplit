import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { fetchWebCompanyPages, type WebCompanyPage } from "@/services/api";
import { useTranslation } from "react-i18next";
import i18n, { normalizeLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";
const BG     = "#f5f5f0";

const LANGS = [
  { code: "pt", flag: "🇧🇷", labelKey: "lang_pt" as const },
  { code: "en", flag: "🇺🇸", labelKey: "lang_en" as const },
  { code: "es", flag: "🇪🇸", labelKey: "lang_es" as const },
  { code: "it", flag: "🇮🇹", labelKey: "lang_it" as const },
  { code: "fr", flag: "🇫🇷", labelKey: "lang_fr" as const },
];

interface RowItem {
  icon: string;
  label: string;
  sub?: string;
  to: string;
  external?: boolean;
}

interface Section {
  title: string;
  rows: RowItem[];
}

function Row({ row, onNav }: { row: RowItem; onNav: (to: string, external?: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onNav(row.to, row.external)}
      style={{
        width: "100%", textAlign: "left", background: "none", border: "none", cursor: "pointer",
        display: "flex", alignItems: "center", gap: 12, padding: 14, fontFamily: "inherit",
      }}
    >
      <div style={{
        width: 34, height: 34, borderRadius: 10, backgroundColor: BG,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        fontSize: 16,
      }} aria-hidden><EmojiIcon emoji={row.icon} size={16} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{row.label}</div>
        {row.sub && <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{row.sub}</div>}
      </div>
      <span aria-hidden style={{ color: MUTED, fontSize: 18 }}>›</span>
    </button>
  );
}

export default function SettingsPage() {
  const [, setLocation] = useLocation();
  const { profile, signOut } = useAuth();
  const { hasFeature } = usePermissions();
  const { t } = useTranslation();
  const canCreateEmpresa = hasFeature("Criar Página Empresa");

  const [myPages, setMyPages] = useState<WebCompanyPage[]>([]);
  const [currentLang, setCurrentLang] = useState(normalizeLocale(localStorage.getItem("ibhub_lang")));
  const [langOpen, setLangOpen] = useState(false);
  const [savingLang, setSavingLang] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile?.id || !canCreateEmpresa) return;
    fetchWebCompanyPages(profile.id).then(setMyPages).catch(() => {});
  }, [profile?.id, canCreateEmpresa]);

  const handleNav = (to: string, external?: boolean) => {
    if (external) {
      window.open(to, "_blank", "noopener,noreferrer");
    } else {
      setLocation(to);
    }
  };

  const handleSignOut = async () => {
    if (!confirm(t("confirm_sign_out"))) return;
    await signOut();
    setLocation("/");
  };

  const handleLangChange = async (code: string) => {
    const locale = normalizeLocale(code);
    setCurrentLang(locale);
    setLangOpen(false);
    setLangError(null);
    localStorage.setItem("ibhub_lang", locale);
    setSavingLang(true);
    await i18n.changeLanguage(locale);
    if (profile?.id || profile?.user_id) {
      try {
        let result: any = profile?.id
          ? await supabase.from("profiles").update({ lang: locale }).eq("id", profile.id).select("id")
          : { data: [], error: null };
        if (!result.error && !(result.data?.length)) {
          result = await supabase.from("profiles").update({ lang: locale }).eq("user_id", profile?.user_id).select("id");
        }
        if (result.error || !result.data?.length) throw result.error ?? new Error("Perfil não encontrado");
      } catch (error) {
        setLangError("Não foi possível salvar o idioma. Tente novamente.");
      }
    }
    setSavingLang(false);
  };

  const planMap: Record<string, string> = {
    exclusive:    t("plan_executive"),
    business:     t("plan_company"),
    premium:      t("plan_professional"),
    profissional: t("plan_professional"),
    empresa:      t("plan_company"),
    executivo:    t("plan_executive"),
    basico:       t("plan_basic"),
    gratuito:     t("plan_free"),
    free:         t("plan_free"),
  };
  const planRaw = (profile?.plan ?? "").toLowerCase();
  const planLabel = planMap[planRaw] ?? (planRaw ? `Plano ${planRaw}` : t("plan_free"));
  const name = profile?.full_name ?? t("user_label");
  const initial = name.charAt(0).toUpperCase();

  const sections: Section[] = [
    {
      title: t("section_account"),
      rows: [
        { icon: "✏️", label: t("edit_profile"),    sub: t("edit_profile_sub"),    to: "/minha-conta" },
        { icon: "📊", label: t("analytics"),        sub: t("analytics_sub"),      to: "/app/analytics" },
        { icon: "🏅", label: t("certifications"),   sub: t("certifications_sub"), to: "/app/certificacoes" },
      ],
    },
    {
      title: t("section_content"),
      rows: [
        { icon: "🔖", label: t("saved_posts"),  sub: t("saved_posts_sub"), to: "/app/salvos" },
        { icon: "📅", label: t("events"),       sub: t("events_sub"),      to: "/app/eventos" },
      ],
    },
    {
      title: t("section_preferences"),
      rows: [
        { icon: "🔔", label: t("notifications"),    sub: t("notifications_sub"),    to: "/app/configuracoes/notificacoes" },
        { icon: "🔒", label: t("privacy_security"), sub: t("privacy_security_sub"), to: "/app/configuracoes/privacidade" },
        { icon: "🚫", label: t("blocked_users"),    sub: t("blocked_users_sub"),    to: "/app/bloqueados" },
      ],
    },
    {
      title: t("section_subscription"),
      rows: [
        { icon: "💳", label: t("subscription"), sub: t("subscription_sub"), to: "/minha-conta" },
      ],
    },
    {
      title: t("section_support"),
      rows: [
        { icon: "📄", label: t("terms_of_use"),   sub: t("terms_of_use_sub"),   to: "/termos-de-uso" },
        { icon: "🛡️", label: t("privacy_policy"), sub: t("privacy_policy_sub"), to: "/politica-de-privacidade" },
        { icon: "💬", label: t("contact_us"),      sub: t("contact_us_sub"),     to: "/app/configuracoes/contato" },
        { icon: "🐛", label: t("report_bug"),      sub: t("report_bug_sub"),     to: "/app/configuracoes/reportar-bug" },
        { icon: "🚩", label: t("my_reports"),      sub: undefined,               to: "/app/configuracoes/denuncias" },
      ],
    },
  ];

  const companySection: Section = {
    title: t("section_company"),
    rows: [
      ...myPages.map(p => ({
        icon: "🏢",
        label: t("manage_page") + (myPages.length > 1 ? `: ${p.name}` : ""),
        sub: p.name,
        to: `/app/empresa/${p.id}/editar`,
      })),
      ...(canCreateEmpresa ? [{
        icon: "➕",
        label: t("create_business_page"),
        sub: t("create_business_page_sub"),
        to: "/app/criar-empresa",
      }] : []),
    ],
  };

  const currentLangData = LANGS.find(l => l.code === currentLang) ?? LANGS[0];

  return (
    <AppShell>
      <div style={{ maxWidth: 640, margin: "0 auto", paddingBottom: 60 }}>

        {/* Profile card */}
        <div style={{
          backgroundColor: WHITE, borderRadius: 16, margin: "16px 16px 0",
          padding: "24px 20px", display: "flex", alignItems: "center", gap: 16,
          boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
        }}>
          <div style={{
            width: 56, height: 56, borderRadius: "50%", backgroundColor: "#722f37",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 22, fontWeight: 800, color: WHITE, flexShrink: 0,
          }}>
            {profile?.avatar_url
              ? <img src={profile.avatar_url} alt={name} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover" }} />
              : initial}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</div>
            <div style={{ fontSize: 13, color: GOLD, fontWeight: 600, marginTop: 2 }}>{planLabel}</div>
          </div>
        </div>

        {/* Language picker */}
        <div style={{
          backgroundColor: WHITE, borderRadius: 16, margin: "12px 16px 0",
          boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden",
        }}>
          <div style={{ padding: "10px 16px 6px", fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            {t("section_preferences")}
          </div>
          {/* Language row */}
          <button
            type="button"
            onClick={() => setLangOpen(o => !o)}
            style={{
              width: "100%", textAlign: "left", background: "none", border: "none", cursor: "pointer",
              display: "flex", alignItems: "center", gap: 12, padding: 14, fontFamily: "inherit",
              borderTop: `1px solid ${BORDER}`,
            }}
          >
            <div style={{
              width: 34, height: 34, borderRadius: 10, backgroundColor: BG,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 18,
            }}>{currentLangData.flag}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: NAVY }}>{t("language")}</div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>
                {savingLang ? "…" : langError ?? t(currentLangData.labelKey)}
              </div>
            </div>
            <span style={{ color: MUTED, fontSize: 14 }}>{langOpen ? "▲" : "▼"}</span>
          </button>

          {langOpen && (
            <div style={{ borderTop: `1px solid ${BORDER}`, padding: "8px 16px 12px" }}>
              {LANGS.map(lang => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleLangChange(lang.code)}
                  style={{
                    display: "flex", alignItems: "center", gap: 10, width: "100%",
                    padding: "10px 12px", borderRadius: 10, border: "none",
                    background: lang.code === currentLang ? `${GOLD}18` : "none",
                    cursor: "pointer", fontFamily: "inherit", marginBottom: 2,
                  }}
                >
                  <span style={{ fontSize: 20 }}>{lang.flag}</span>
                  <span style={{ fontSize: 14, fontWeight: lang.code === currentLang ? 700 : 500, color: lang.code === currentLang ? GOLD : NAVY }}>
                    {t(lang.labelKey)}
                  </span>
                  {lang.code === currentLang && <span style={{ marginLeft: "auto", color: GOLD, fontSize: 16 }}>✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sections */}
        {sections.map(section => (
          <div key={section.title} style={{
            backgroundColor: WHITE, borderRadius: 16, margin: "12px 16px 0",
            boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden",
          }}>
            <div style={{ padding: "10px 16px 6px", fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              {section.title}
            </div>
            {section.rows.map((row, i) => (
              <div key={row.to} style={{ borderTop: i === 0 ? `1px solid ${BORDER}` : `1px solid ${BORDER}` }}>
                <Row row={row} onNav={handleNav} />
              </div>
            ))}
          </div>
        ))}

        {/* Company section */}
        {(companySection.rows.length > 0 || canCreateEmpresa) && (
          <div style={{
            backgroundColor: WHITE, borderRadius: 16, margin: "12px 16px 0",
            boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden",
          }}>
            <div style={{ padding: "10px 16px 6px", fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              {t("section_company")}
            </div>
            {companySection.rows.map((row, i) => (
              <div key={row.to} style={{ borderTop: `1px solid ${BORDER}` }}>
                <Row row={row} onNav={handleNav} />
              </div>
            ))}
          </div>
        )}

        {/* Admin panel */}
        {(profile as unknown as { is_admin?: boolean } | null)?.is_admin && (
          <div style={{
            backgroundColor: WHITE, borderRadius: 16, margin: "12px 16px 0",
            boxShadow: "0 1px 4px rgba(0,0,0,0.06)", overflow: "hidden",
          }}>
            <div style={{ padding: "10px 16px 6px", fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: "0.5px" }}>
              Admin
            </div>
            <div style={{ borderTop: `1px solid ${BORDER}` }}>
              <Row row={{ icon: "⚙️", label: t("admin_panel"), sub: t("admin_panel_sub"), to: "/admin" }} onNav={handleNav} />
            </div>
          </div>
        )}

        {/* Sign out */}
        <div style={{ margin: "20px 16px 0" }}>
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              width: "100%", padding: "14px", borderRadius: 12,
              backgroundColor: "#fdecea", border: "1px solid #f5c6cb",
              color: "#c0392b", fontWeight: 700, fontSize: 15,
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            {t("sign_out")}
          </button>
        </div>
      </div>
    </AppShell>
  );
}
