import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  adminListAccessCompanies, adminSetCompanyAccess,
  adminListAccessUsers, adminSetUserAccess,
  type AdminAccessCompany, type AdminAccessUser,
} from "@/lib/articlesApi";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";
const WHITE = "#ffffff";

type Tab = "empresas" | "usuarios";

interface RowItem {
  id: string;
  name: string;
  subtitle: string | null;
  avatar_url: string | null;
  can_post_articles: boolean;
}

export default function AdminArticlesAccessPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("empresas");
  const [items, setItems] = useState<RowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (tabVal: Tab, q: string) => {
    setLoading(true);
    setError(null);
    try {
      if (tabVal === "empresas") {
        const { companies } = await adminListAccessCompanies(q);
        setItems(companies.map((c: AdminAccessCompany) => ({ id: c.id, name: c.name, subtitle: null, avatar_url: c.avatar_url, can_post_articles: c.can_post_articles })));
      } else {
        const { users } = await adminListAccessUsers(q);
        setItems(users.map((u: AdminAccessUser) => ({ id: u.id, name: u.full_name ?? t("adm_user"), subtitle: u.username ? `@${u.username}` : null, avatar_url: u.avatar_url, can_post_articles: u.can_post_articles })));
      }
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [t]);

  useEffect(() => { void load(tab, ""); }, [tab, load]);

  const handleSearch = (q: string) => {
    setSearch(q);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void load(tab, q), 350);
  };

  const handleTabChange = (tabVal: Tab) => {
    setSearch("");
    setTab(tabVal);
  };

  const handleToggle = async (item: RowItem) => {
    if (togglingId) return;
    const newVal = !item.can_post_articles;
    setTogglingId(item.id);
    try {
      if (tab === "empresas") await adminSetCompanyAccess(item.id, newVal);
      else await adminSetUserAccess(item.id, newVal);
      setItems((prev) => prev.map((x) => x.id === item.id ? { ...x, can_post_articles: newVal } : x));
    } catch (e) { setError((e as Error).message); }
    finally { setTogglingId(null); }
  };

  const withAccess = items.filter((c) => c.can_post_articles);
  const withoutAccess = items.filter((c) => !c.can_post_articles);

  return (
    <AdminShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "32px 24px" }}>
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <span style={{ fontSize: 22 }}>✍️</span>
            <h1 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: 0 }}>{t("adm_articles_access_title")}</h1>
          </div>
          <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{t("adm_articles_access_desc")}</p>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
          {(["empresas", "usuarios"] as Tab[]).map((tabOption) => (
            <button key={tabOption} onClick={() => handleTabChange(tabOption)} style={{
              padding: "9px 20px", borderRadius: 10, border: `1px solid ${tab === tabOption ? GOLD : BORDER}`,
              background: tab === tabOption ? `${GOLD}15` : WHITE, color: tab === tabOption ? GOLD : MUTED,
              fontSize: 14, fontWeight: tab === tabOption ? 700 : 500, cursor: "pointer", fontFamily: "inherit",
            }}>{tabOption === "empresas" ? t("adm_tab_companies") : t("adm_tab_users")}</button>
          ))}
        </div>

        {/* Search */}
        <div style={{ marginBottom: 20 }}>
          <input aria-label={tab === "empresas" ? t("adm_search_company_placeholder") : t("adm_search_user_by_name")}
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder={tab === "empresas" ? t("adm_search_company_placeholder") : t("adm_search_user_by_name")}
            style={{ width: "100%", boxSizing: "border-box", padding: "10px 14px", border: `1px solid ${BORDER}`, borderRadius: 10, fontSize: 14, fontFamily: "inherit", outline: "none", backgroundColor: WHITE }}
          />
          {tab === "usuarios" && (
            <div style={{ fontSize: 12, color: MUTED, marginTop: 6 }}>{search ? `${t("adm_no_results_for")} "${search}"` : ""}</div>
          )}
        </div>

        {error && (
          <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#dc2626" }}>{error}</div>
        )}

        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}>{t("adm_loading_ellipsis")}</div>
        ) : items.length === 0 ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>{tab === "empresas" ? "🏢" : "👥"}</div>
            <div style={{ fontSize: 14 }}>{t("adm_no_results_for")}{search ? ` "${search}"` : ""}.</div>
          </div>
        ) : (
          <>
            {withAccess.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: GOLD, textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: 10 }}>{t("adm_with_access")} ({withAccess.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {withAccess.map((c) => <AccessRow key={c.id} item={c} toggling={togglingId === c.id} onToggle={() => void handleToggle(c)} canPostLabel={t("adm_can_post_articles")} noAccessLabel={t("adm_no_article_access")} revokeLabel={t("adm_revoke")} releaseLabel={t("adm_release")} />)}
                </div>
              </div>
            )}
            {withoutAccess.length > 0 && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.6px", marginBottom: 10 }}>{t("adm_without_access")} ({withoutAccess.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {withoutAccess.map((c) => <AccessRow key={c.id} item={c} toggling={togglingId === c.id} onToggle={() => void handleToggle(c)} canPostLabel={t("adm_can_post_articles")} noAccessLabel={t("adm_no_article_access")} revokeLabel={t("adm_revoke")} releaseLabel={t("adm_release")} />)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AdminShell>
  );
}

function AccessRow({ item, toggling, onToggle, canPostLabel, noAccessLabel, revokeLabel, releaseLabel }: { item: RowItem; toggling: boolean; onToggle: () => void; canPostLabel: string; noAccessLabel: string; revokeLabel: string; releaseLabel: string }) {
  const initials = item.name.slice(0, 2).toUpperCase();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, backgroundColor: WHITE, border: `1px solid ${item.can_post_articles ? GOLD + "60" : BORDER}`, borderRadius: 12, padding: "12px 16px", transition: "border-color 0.2s" }}>
      {item.avatar_url ? (
        <img src={item.avatar_url} alt={item.name} style={{ width: 40, height: 40, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
      ) : (
        <div style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0, backgroundColor: `${GOLD}20`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 800, color: GOLD }}>{initials}</div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.name}</div>
        <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>{item.subtitle ?? (item.can_post_articles ? canPostLabel : noAccessLabel)}</div>
      </div>
      <button onClick={onToggle} disabled={toggling} style={{ flexShrink: 0, padding: "7px 16px", borderRadius: 8, border: item.can_post_articles ? `1px solid #dc262640` : `1px solid ${GOLD}80`, backgroundColor: item.can_post_articles ? "#fef2f2" : `${GOLD}12`, color: item.can_post_articles ? "#dc2626" : GOLD, fontSize: 12, fontWeight: 700, cursor: toggling ? "wait" : "pointer", fontFamily: "inherit", transition: "all 0.15s", opacity: toggling ? 0.6 : 1 }}>
        {toggling ? "…" : item.can_post_articles ? revokeLabel : releaseLabel}
      </button>
    </div>
  );
}
