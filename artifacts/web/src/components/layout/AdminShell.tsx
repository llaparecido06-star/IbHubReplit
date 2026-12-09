import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { useTranslation } from "react-i18next";
import { canReadCorporateContracts } from "@/services/corporateAccess";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const SIDEBAR_W = 228;

function isActive(current: string, path: string): boolean {
  if (path === "/admin") return current === "/admin" || current === "/admin/";
  return current.startsWith(path);
}

function isMobileDevice(): boolean {
  if (typeof window === "undefined") return false;
  // Use matchMedia for touch/pointer detection — more reliable than width alone
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const narrow = window.innerWidth < 1024;
  return coarse || narrow;
}

function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <div style={{ width: 22, height: 18, display: "flex", flexDirection: "column", justifyContent: "space-between", cursor: "pointer" }}>
      <span style={{ display: "block", height: 2, backgroundColor: "#fff", borderRadius: 2, transition: "all 0.25s", transform: open ? "translateY(8px) rotate(45deg)" : "none" }} />
      <span style={{ display: "block", height: 2, backgroundColor: "#fff", borderRadius: 2, transition: "all 0.25s", opacity: open ? 0 : 1 }} />
      <span style={{ display: "block", height: 2, backgroundColor: "#fff", borderRadius: 2, transition: "all 0.25s", transform: open ? "translateY(-8px) rotate(-45deg)" : "none" }} />
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { profile, user, signOut } = useAuth();
  const { is_super_admin, hasPermission, roles, permissions } = useAdminAccess();
  const [location, setLocation] = useLocation();
  const [isMobile, setIsMobile] = useState(isMobileDevice);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { t } = useTranslation();

  const isGlobalAdmin = profile?.is_admin || is_super_admin;
  const isLimitedAdmin = !isGlobalAdmin;
  const roleName = roles.length > 0 ? roles.map(r => r.name).join(", ") : t("adm_nav_administrator");

  const SECTIONS = [
    {
      title: t("adm_nav_section_overview"),
      items: [
        { path: "/admin",                     permission: "admin.dashboard", label: t("adm_nav_dashboard"),           icon: "⊞" },
        { path: "/admin/logs",                permission: "admin.logs", label: t("adm_nav_activity_logs"),       icon: "◎" },
      ],
    },
    {
      title: t("adm_nav_section_content"),
      items: [
        { path: "/admin/momentos", permission: "admin.momentos", label: t("adm_nav_momentos"), icon: "▶" },
        { path: "/admin/eventos", permission: "admin.eventos", label: t("adm_nav_eventos"), icon: "📅" },
        { path: "/admin/marketplace", permission: "admin.marketplace", label: t("adm_nav_marketplace"), icon: "🛍" },
        { path: "/admin/wine-import", permission: "admin.wine_import", label: t("adm_nav_wine_reviews"), icon: "🍷" },
        { path: "/admin/slides-mercado", permission: "admin.market", label: t("adm_nav_market"), icon: "📊" },
        { path: "/admin/creditos-mercado", permission: "admin.market_ai_credits", label: t("adm_nav_ai_credits"), icon: "🧠" },
        { path: "/admin/ia-mercado", permission: "admin.market_ai", label: "IA de Mercado", icon: "IA" },
        { path: "/admin/ia-auditoria", permission: "admin.market_ai_audit", label: "Auditoria da IA", icon: "AU" },
        { path: "/admin/retail-cobertura", permission: "admin.market_ai_audit", label: "Cobertura Retail", icon: "CR" },
        { path: "/admin/ia-feedback", permission: "admin.market_ai_feedback", label: t("adm_nav_ia_feedback"), icon: "💬" },
        { path: "/admin/empresas-feed", permission: "admin.companies_feed", label: t("adm_nav_companies_feed"), icon: "📡" },
        { path: "/admin/artigos", permission: "admin.articles", label: t("adm_nav_articles"), icon: "📰" },
        { path: "/admin/presentation-slides", permission: "admin.presentation_slides", label: t("adm_nav_pres_slides"), icon: "⧉" },
        { path: "/admin/publicacoes", permission: "admin.publications", label: t("adm_nav_publications"), icon: "📌" },
        { path: "/admin/moderacao", permission: "admin.moderation", label: t("adm_nav_moderation"), icon: "🛡" },
        { path: "/admin/campanhas", permission: "admin.campaigns", label: t("adm_nav_utm_campaigns"), icon: "📣" },
        { path: "/admin/analytics-pages", permission: "admin.campaigns", label: t("adm_nav_page_analytics", "Analytics de páginas"), icon: "📈" },
      ],
    },
    {
      title: t("adm_nav_section_users_revenue"),
      items: [
        { path: "/admin/crm", permission: "admin.crm_users", label: t("adm_nav_crm_users"), icon: "👥" },
        { path: "/admin/inscricoes-evento", permission: "admin.event_registrations", label: t("adm_nav_event_registrations"), icon: "IN" },
        { path: "/admin/empresas-crm", permission: "admin.crm_companies", label: t("adm_nav_crm_companies"), icon: "🏢" },
        ...(canReadCorporateContracts({ is_super_admin, permissions }) ? [{ path: "/admin/contratos-corporativos", permission: "admin.crm_companies", label: "Contratos Corporativos", icon: "CC" }] : []),
        { path: "/admin/badges", permission: "admin.badges", label: t("adm_nav_badges"), icon: "🏅" },
        { path: "/admin/indicacoes", permission: "admin.referrals", label: t("adm_nav_referrals"), icon: "🔗" },
        { path: "/admin/financeiro", permission: "finance.read", label: t("adm_nav_financial"), icon: "💳" },
        { path: "/admin/plan-builder", permission: "admin.plan_builder", label: t("adm_nav_plan_builder"), icon: "📦" },
        { path: "/admin/interesses-empresarial", permission: "admin.enterprise_leads", label: "Interesses EMPRESARIAL", icon: "🏢" },
      ],
    },
    {
      title: t("adm_nav_section_system"),
      items: [
        { path: "/admin/comunicacao", permission: "admin.communication", label: t("adm_nav_communication"), icon: "📢" },
        { path: "/admin/admins", permission: "admin.admins", label: t("adm_nav_admins"), icon: "🔐" },
        { path: "/admin/configuracoes", permission: "admin.settings", label: t("adm_nav_settings"), icon: "⚙" },
      ],
    },
  ];

  let visibleSections = SECTIONS;
  if (isLimitedAdmin) {
    visibleSections = SECTIONS.map(sec => ({
      ...sec,
      items: sec.items.filter(item => item.path !== "/admin/admins" && hasPermission(item.permission))
    })).filter(sec => sec.items.length > 0);
  }

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const check = () => {
      const mobile = mq.matches || window.innerWidth < 1024;
      setIsMobile(mobile);
      if (!mobile) setSidebarOpen(false);
    };
    window.addEventListener("resize", check);
    mq.addEventListener("change", check);
    return () => {
      window.removeEventListener("resize", check);
      mq.removeEventListener("change", check);
    };
  }, []);

  // Close drawer when navigating to a new page on mobile
  const navigate = useCallback((path: string) => {
    setLocation(path);
    if (isMobile) setSidebarOpen(false);
  }, [setLocation, isMobile]);

  const displayName = profile?.full_name ?? user?.email ?? "Admin";
  const initial = displayName[0]?.toUpperCase() ?? "A";

  const handleSignOut = async () => {
    await signOut();
    setLocation("/");
  };

  const sidebarContent = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "20px 16px 14px", borderBottom: "1px solid rgba(255,255,255,0.09)", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <img src="/logo-ibhub-branco.png" alt="ibhub" style={{ height: 28, width: "auto", objectFit: "contain" }} />
          <span style={{ fontSize: 9, fontWeight: 800, backgroundColor: GOLD, color: "#fff", padding: "2px 7px", borderRadius: 4, letterSpacing: 1 }}>ADMIN</span>
          {isMobile && (
            <button
              onClick={() => setSidebarOpen(false)}
              style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", padding: 4, color: "rgba(255,255,255,0.5)", fontSize: 18, lineHeight: 1 }}
              aria-label={t("adm_nav_close_menu")}
            >✕</button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: "#722f37", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, color: "#fff", flexShrink: 0 }}>
            {initial}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{displayName}</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{isLimitedAdmin ? roleName : t("adm_nav_administrator")}</div>
          </div>
        </div>
      </div>

      <nav style={{ flex: 1, overflowY: "auto", padding: "6px 0" }}>
        {visibleSections.map((section) => (
          <div key={section.title} style={{ marginBottom: 2 }}>
            <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.2, color: "rgba(255,255,255,0.28)", padding: "10px 16px 4px", textTransform: "uppercase" }}>
              {section.title}
            </div>
            {section.items.map((item) => {
              const active = isActive(location, item.path);
              return (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    padding: "8px 16px 8px 13px",
                    background: active ? "rgba(201,168,76,0.13)" : "none",
                    border: "none",
                    borderLeft: active ? `3px solid ${GOLD}` : "3px solid transparent",
                    cursor: "pointer",
                    textAlign: "left",
                    color: active ? GOLD : "rgba(255,255,255,0.6)",
                    fontSize: 13,
                    fontWeight: active ? 700 : 400,
                    transition: "all 0.12s",
                  }}
                >
                  <span style={{ fontSize: 13, width: 18, textAlign: "center", flexShrink: 0 }}><EmojiIcon emoji={item.icon} size={13} /></span>
                  <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div style={{ padding: "12px 16px", borderTop: "1px solid rgba(255,255,255,0.09)", flexShrink: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <button
          onClick={() => navigate("/app")}
          style={{ width: "100%", padding: "7px 12px", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 7, color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: 600, cursor: "pointer", textAlign: "left" }}
        >{t("adm_nav_back_to_app")}</button>
        <button
          onClick={handleSignOut}
          style={{ width: "100%", padding: "7px 12px", background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.35)", fontSize: 12, textAlign: "left" }}
        >{t("adm_nav_sign_out")}</button>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f2f3f5", fontFamily: "'Inter', sans-serif", display: "flex" }}>

      {/* ── Desktop sidebar — always visible, sticky ── */}
      {!isMobile && (
        <div style={{ width: SIDEBAR_W, backgroundColor: NAVY, flexShrink: 0, position: "sticky", top: 0, height: "100vh", overflowY: "auto" }}>
          {sidebarContent}
        </div>
      )}

      {/* ── Mobile: dark backdrop ── */}
      {isMobile && sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed", inset: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            zIndex: 200,
            transition: "opacity 0.25s",
          }}
        />
      )}

      {/* ── Mobile: sliding drawer ── */}
      {isMobile && (
        <div style={{
          position: "fixed",
          top: 0, left: 0,
          width: SIDEBAR_W,
          height: "100vh",
          backgroundColor: NAVY,
          zIndex: 201,
          transform: sidebarOpen ? "translateX(0)" : `translateX(-${SIDEBAR_W}px)`,
          transition: "transform 0.28s cubic-bezier(0.4, 0, 0.2, 1)",
          boxShadow: sidebarOpen ? "4px 0 24px rgba(0,0,0,0.35)" : "none",
          overflowY: "auto",
        }}>
          {sidebarContent}
        </div>
      )}

      {/* ── Main content ── */}
      <main style={{ flex: 1, minWidth: 0, overflowX: "hidden", display: "flex", flexDirection: "column" }}>

        {/* Mobile top bar with hamburger */}
        {isMobile && (
          <div style={{
            position: "sticky",
            top: 0,
            zIndex: 100,
            backgroundColor: NAVY,
            padding: "14px 16px",
            display: "flex",
            alignItems: "center",
            gap: 14,
            boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
          }}>
            <button
              onClick={() => setSidebarOpen((o) => !o)}
              style={{ background: "none", border: "none", cursor: "pointer", padding: 4, display: "flex", alignItems: "center", justifyContent: "center" }}
              aria-label={sidebarOpen ? t("adm_nav_close_menu") : t("adm_nav_open_menu")}
            >
              <HamburgerIcon open={sidebarOpen} />
            </button>
            <img src="/logo-ibhub-branco.png" alt="ibhub" style={{ height: 24, width: "auto", objectFit: "contain" }} />
            <span style={{ fontSize: 9, fontWeight: 800, backgroundColor: GOLD, color: "#fff", padding: "2px 7px", borderRadius: 4, letterSpacing: 1 }}>ADMIN</span>
          </div>
        )}

        <div style={{ flex: 1 }}>
          {children}
        </div>
      </main>
    </div>
  );
}
