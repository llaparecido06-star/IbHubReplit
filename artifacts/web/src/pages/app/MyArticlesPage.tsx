import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import {
  fetchMyIdentities, fetchMyArticles, updateArticle, deleteArticle,
  type ArticleListItem,
} from "@/lib/articlesApi";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const WHITE = "#ffffff";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";

function formatDate(d: string | null): string {
  if (!d) return "";
  try { return new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }); } catch { return ""; }
}

export default function MyArticlesPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [articles, setArticles] = useState<ArticleListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const { articles: list } = await fetchMyArticles();
      setArticles(list);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    fetchMyIdentities()
      .then((r) => {
        if (!r.can_publish) { setLocation("/app/artigos"); return; }
        void load();
      })
      .catch(() => setLoading(false));
  }, [setLocation]);

  const togglePublish = async (a: ArticleListItem) => {
    if (busyId) return;
    setBusyId(a.id);
    const publish = !a.published_at;
    try {
      const { article } = await updateArticle(a.id, { publish });
      setArticles((prev) => prev.map((x) => x.id === a.id ? { ...x, published_at: article.published_at, is_featured: article.is_featured } : x));
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(null); }
  };

  const remove = async (a: ArticleListItem) => {
    if (busyId) return;
    if (!window.confirm(`${t("article_confirm_delete")} "${a.title}"${t("article_confirm_delete_end")}`)) return;
    setBusyId(a.id);
    try {
      await deleteArticle(a.id);
      setArticles((prev) => prev.filter((x) => x.id !== a.id));
    } catch (e) { setError((e as Error).message); }
    finally { setBusyId(null); }
  };

  return (
    <AppShell>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "24px 16px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, gap: 12, flexWrap: "wrap" }}>
          <div>
            <button onClick={() => setLocation("/app/artigos")} style={{ background: "none", border: "none", color: MUTED, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0, marginBottom: 6 }}>{t("article_back_to_articles")}</button>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: 0 }}>{t("article_my_articles")}</h1>
          </div>
          <button onClick={() => setLocation("/app/artigos/novo")} style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>✍️ {t("article_write_btn")}</button>
        </div>

        {error && (
          <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#dc2626" }}>{error}</div>
        )}

        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}>{t("article_loading_dots")}</div>
        ) : articles.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 24px", color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="pencil" size={40} /></div>
            <div style={{ fontSize: 15, fontWeight: 700, color: NAVY, marginBottom: 6 }}>{t("article_no_articles_title")}</div>
            <div style={{ fontSize: 14 }}>{t("article_no_articles_desc")}</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {articles.map((a) => {
              const published = !!a.published_at;
              return (
                <div key={a.id} style={{ display: "flex", gap: 14, alignItems: "center", padding: 12, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14 }}>
                  {a.cover_url ? (
                    <img src={a.cover_url} alt={a.title} style={{ width: 84, height: 64, borderRadius: 10, objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 84, height: 64, borderRadius: 10, background: `linear-gradient(135deg, ${NAVY}, #1b3a5c)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 24 }}><Icon name="news" size={24} /></div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, color: WHITE, background: published ? GOLD : MUTED, borderRadius: 5, padding: "2px 8px" }}>{published ? t("article_published") : t("article_draft")}</span>
                      {a.is_featured && <span style={{ fontSize: 11, color: GOLD, fontWeight: 700 }}>{t("article_featured_label")}</span>}
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.title}</div>
                    <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{formatDate(a.published_at ?? a.created_at)} · 👁 {a.views_count} {t("article_views_count")}</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                    <button onClick={() => setLocation(`/app/artigos/${a.slug}/editar`)} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t("article_edit_btn")}</button>
                    <button onClick={() => togglePublish(a)} disabled={busyId === a.id} style={{ padding: "6px 12px", borderRadius: 8, border: `1px solid ${GOLD}80`, background: `${GOLD}12`, color: GOLD, fontSize: 12, fontWeight: 700, cursor: busyId === a.id ? "wait" : "pointer", fontFamily: "inherit" }}>{published ? t("article_unpublish_btn") : t("article_publish")}</button>
                    <button onClick={() => remove(a)} disabled={busyId === a.id} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #dc262640", background: "#fef2f2", color: "#dc2626", fontSize: 12, fontWeight: 700, cursor: busyId === a.id ? "wait" : "pointer", fontFamily: "inherit" }}>{t("article_delete_btn")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
