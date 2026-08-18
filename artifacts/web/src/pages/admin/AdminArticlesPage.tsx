import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  adminListArticles, adminSetFeatured, adminSetPublish, adminDeleteArticle,
  type ArticleListItem,
} from "@/lib/articlesApi";
import i18n from "@/i18n";
import { fmtDate } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";
const WHITE = "#ffffff";

function formatDate(d: string | null): string {
  if (!d) return "—";
  try { return fmtDate(d, { day: "2-digit", month: "short", year: "numeric" }, lang); } catch { return "—"; }
}

export default function AdminArticlesPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [articles, setArticles] = useState<ArticleListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { articles: list } = await adminListArticles();
      setArticles(list);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const togglePublish = async (a: ArticleListItem) => {
    if (busyId) return;
    setBusyId(a.id);
    const publish = !a.published_at;
    try {
      await adminSetPublish(a.id, publish);
      setArticles((prev) => prev.map((x) => x.id === a.id ? { ...x, published_at: publish ? (x.published_at ?? new Date().toISOString()) : null, is_featured: publish ? x.is_featured : false } : x));
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(null); }
  };

  const toggleFeatured = async (a: ArticleListItem) => {
    if (busyId) return;
    if (!a.published_at) { setError(t("adm_publish_first")); return; }
    setBusyId(a.id);
    const featured = !a.is_featured;
    try {
      await adminSetFeatured(a.id, featured);
      setArticles((prev) => prev.map((x) => x.id === a.id ? { ...x, is_featured: featured } : { ...x, is_featured: featured ? false : x.is_featured }));
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(null); }
  };

  const remove = async (a: ArticleListItem) => {
    if (busyId) return;
    if (!window.confirm(`${t("adm_delete_article_confirm")} "${a.title}"? ${t("adm_delete_irreversible")}`)) return;
    setBusyId(a.id);
    try {
      await adminDeleteArticle(a.id);
      setArticles((prev) => prev.filter((x) => x.id !== a.id));
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(null); }
  };

  return (
    <AdminShell>
      <div style={{ maxWidth: 940, margin: "0 auto", padding: "32px 24px" }}>
        <div style={{ marginBottom: 24, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span style={{ fontSize: 22 }}>📰</span>
              <h1 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: 0 }}>{t("adm_articles_title")}</h1>
            </div>
            <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{t("adm_articles_desc")}</p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              onClick={() => setLocation("/admin/artigos-acesso")}
              style={{ padding: "10px 18px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}
            >{t("adm_manage_access")}</button>
            <button
              onClick={() => setLocation("/app/artigos/novo?from=admin")}
              style={{ padding: "10px 18px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 13, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}
            >{t("adm_write_article")}</button>
          </div>
        </div>

        {error && (
          <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#dc2626" }}>{error}</div>
        )}

        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}>{t("adm_loading_ellipsis")}</div>
        ) : articles.length === 0 ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>📰</div>
            <div style={{ fontSize: 14 }}>{t("adm_no_articles")}</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {articles.map((a) => {
              const published = !!a.published_at;
              return (
                <div key={a.id} style={{ display: "flex", gap: 14, alignItems: "center", padding: 12, backgroundColor: WHITE, border: `1px solid ${a.is_featured ? GOLD + "80" : BORDER}`, borderRadius: 12 }}>
                  {a.cover_url ? (
                    <img src={a.cover_url} alt={a.title} style={{ width: 72, height: 54, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 72, height: 54, borderRadius: 8, background: `linear-gradient(135deg, ${NAVY}, #1b3a5c)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 22 }}>📰</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      onClick={() => published && setLocation(`/app/artigos/${a.slug}`)}
                      style={{ fontSize: 14, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: published ? "pointer" : "default" }}
                    >{a.title}</div>
                    <div style={{ fontSize: 12, color: MUTED, marginTop: 3 }}>
                      {a.author?.name ?? "—"} · {formatDate(a.published_at ?? a.created_at)} · 👁 {a.views_count}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, color: WHITE, background: published ? GOLD : MUTED, borderRadius: 5, padding: "2px 8px" }}>{published ? t("adm_published") : t("adm_draft")}</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => setLocation(`/app/artigos/${a.slug}/editar?from=admin`)} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>✏️ {t("adm_edit")}</button>
                    <button onClick={() => toggleFeatured(a)} disabled={busyId === a.id} title={t("adm_feature")} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${a.is_featured ? GOLD : BORDER}`, background: a.is_featured ? `${GOLD}15` : WHITE, color: a.is_featured ? GOLD : MUTED, fontSize: 12, fontWeight: 700, cursor: busyId === a.id ? "wait" : "pointer", fontFamily: "inherit" }}>{a.is_featured ? t("adm_featured") : t("adm_feature")}</button>
                    <button onClick={() => togglePublish(a)} disabled={busyId === a.id} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${GOLD}80`, background: `${GOLD}12`, color: GOLD, fontSize: 12, fontWeight: 700, cursor: busyId === a.id ? "wait" : "pointer", fontFamily: "inherit" }}>{published ? t("adm_unpublish") : t("adm_publish")}</button>
                    <button onClick={() => remove(a)} disabled={busyId === a.id} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #dc262640", background: "#fef2f2", color: "#dc2626", fontSize: 12, fontWeight: 700, cursor: busyId === a.id ? "wait" : "pointer", fontFamily: "inherit" }}>{t("adm_delete")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
