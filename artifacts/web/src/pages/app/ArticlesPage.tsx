import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import {
  listArticles, fetchFeaturedArticle, fetchMyIdentities,
  type ArticleListItem,
} from "@/lib/articlesApi";
import i18nSingleton from "@/i18n";
import { fmtDate as fmtDateLocale } from "@/lib/formatLocale";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const WHITE = "#ffffff";
const BG = "#f5f5f0";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";

function formatDate(d: string | null): string {
  if (!d) return "";
  try {
    return fmtDateLocale(d, { day: "2-digit", month: "short", year: "numeric" }, i18nSingleton.language ?? "pt");
  } catch { return ""; }
}

function AuthorLink({ article, size = 26 }: { article: ArticleListItem; size?: number }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const a = article.author;
  const href = a.is_company ? `/app/empresa/${a.company_page_id ?? a.id}` : `/app/usuario/${a.id}`;
  return (
    <span
      onClick={(e) => { e.stopPropagation(); setLocation(href); }}
      style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}
    >
      {a.avatar_url ? (
        <img src={a.avatar_url} alt={a.name ?? ""} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />
      ) : (
        <span style={{ width: size, height: size, borderRadius: "50%", background: a.is_company ? GOLD : NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.42, fontWeight: 700 }}>
          {(a.name?.[0] ?? "?").toUpperCase()}
        </span>
      )}
      <span style={{ fontSize: 13, fontWeight: 600, color: NAVY }}>{a.name ?? t("article_author_fallback")}</span>
    </span>
  );
}

function TagChips({ tags }: { tags: string[] | null }) {
  if (!tags?.length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {tags.slice(0, 3).map((tag) => (
        <span key={tag} style={{ fontSize: 11, fontWeight: 600, color: GOLD, background: `${GOLD}15`, borderRadius: 6, padding: "2px 8px" }}>{tag}</span>
      ))}
    </div>
  );
}

function ArticleCard({ article }: { article: ArticleListItem }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [hover, setHover] = useState(false);
  return (
    <div
      onClick={() => setLocation(`/app/artigos/${article.slug}`)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex", flexDirection: "column", backgroundColor: WHITE,
        border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden", cursor: "pointer",
        boxShadow: hover ? "0 6px 18px rgba(0,0,0,0.08)" : "none", transition: "box-shadow 0.15s",
      }}
    >
      {article.cover_url ? (
        <img src={article.cover_url} alt={article.title} style={{ width: "100%", height: 168, objectFit: "cover" }} />
      ) : (
        <div style={{ width: "100%", height: 168, background: `linear-gradient(135deg, ${NAVY}, #1b3a5c)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 40 }}><Icon name="news" size={40} /></div>
      )}
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <TagChips tags={article.tags} />
        <AuthorLink article={article} />
        <h3 style={{ fontSize: 16, fontWeight: 800, color: NAVY, margin: 0, lineHeight: 1.35 }}>{article.title}</h3>
        {article.summary && (
          <p style={{ fontSize: 13, color: MUTED, margin: 0, lineHeight: 1.55, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" }}>{article.summary}</p>
        )}
        <div style={{ marginTop: "auto", paddingTop: 6, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
          <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>{formatDate(article.published_at)} · {article.read_time_minutes} {t("article_min_read")}</span>
        </div>
      </div>
    </div>
  );
}

export default function ArticlesPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [articles, setArticles] = useState<ArticleListItem[]>([]);
  const [featured, setFeatured] = useState<ArticleListItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [canPublish, setCanPublish] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isFiltering = search.trim().length > 0 || activeTag != null;

  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (q: string, tag: string | null) => {
    setLoading(true);
    setLoadError(null);
    try {
      const { articles: list } = await listArticles({ q: q.trim() || undefined, tag: tag ?? undefined, limit: 30 });
      setArticles(list);
    } catch (e) {
      setArticles([]);
      setLoadError(t("article_load_error"));
    }
    finally { setLoading(false); }
  }, [t]);

  useEffect(() => {
    void load("", null);
    fetchFeaturedArticle().then((r) => setFeatured(r.article)).catch(() => {});
    fetchMyIdentities().then((r) => setCanPublish(r.can_publish)).catch(() => {});
  }, [load]);

  const handleSearch = (q: string) => {
    setSearch(q);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void load(q, activeTag), 350);
  };

  const handleTag = (tag: string | null) => {
    setActiveTag(tag);
    void load(search, tag);
  };

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const a of articles) (a.tags ?? []).forEach((tg) => set.add(tg));
    if (activeTag) set.add(activeTag);
    return [...set].slice(0, 20);
  }, [articles, activeTag]);

  return (
    <AppShell>
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 16px 60px" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: 26, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>{t("article_tab_articles")}</h1>
            <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{t("article_empty")}</p>
          </div>
          {canPublish && (
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setLocation("/app/artigos/meus")} style={{ padding: "9px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t("article_my_articles")}</button>
              <button onClick={() => setLocation("/app/artigos/novo")} style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>✍️ {t("article_write_btn")}</button>
            </div>
          )}
        </div>

        {/* Search */}
        <div style={{ marginBottom: 16 }}>
          <input aria-label={t("article_search_placeholder")}
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder={t("article_search_placeholder")}
            style={{ width: "100%", boxSizing: "border-box", padding: "11px 16px", border: `1px solid ${BORDER}`, borderRadius: 12, fontSize: 14, fontFamily: "inherit", outline: "none", backgroundColor: WHITE }}
          />
        </div>

        {/* Tag chips */}
        {allTags.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
            <button onClick={() => handleTag(null)} style={{ padding: "6px 14px", borderRadius: 20, border: `1px solid ${activeTag == null ? GOLD : BORDER}`, background: activeTag == null ? `${GOLD}15` : WHITE, color: activeTag == null ? GOLD : MUTED, fontSize: 13, fontWeight: activeTag == null ? 700 : 500, cursor: "pointer", fontFamily: "inherit" }}>{t("event_tab_all")}</button>
            {allTags.map((tg) => (
              <button key={tg} onClick={() => handleTag(tg)} style={{ padding: "6px 14px", borderRadius: 20, border: `1px solid ${activeTag === tg ? GOLD : BORDER}`, background: activeTag === tg ? `${GOLD}15` : WHITE, color: activeTag === tg ? GOLD : MUTED, fontSize: 13, fontWeight: activeTag === tg ? 700 : 500, cursor: "pointer", fontFamily: "inherit" }}>{tg}</button>
            ))}
          </div>
        )}

        {/* Featured hero */}
        {!isFiltering && featured && (
          <div
            onClick={() => setLocation(`/app/artigos/${featured.slug}`)}
            style={{ display: "flex", flexWrap: "wrap", gap: 0, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16, overflow: "hidden", cursor: "pointer", marginBottom: 26 }}
          >
            <div style={{ flex: "1 1 340px", minHeight: 220 }}>
              {featured.cover_url ? (
                <img src={featured.cover_url} alt={featured.title} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              ) : (
                <div style={{ width: "100%", height: "100%", minHeight: 220, background: `linear-gradient(135deg, ${NAVY}, #1b3a5c)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 56 }}><Icon name="news" size={48} /></div>
              )}
            </div>
            <div style={{ flex: "1 1 340px", padding: 28, display: "flex", flexDirection: "column", gap: 12, justifyContent: "center" }}>
              <span style={{ alignSelf: "flex-start", fontSize: 11, fontWeight: 800, color: WHITE, background: GOLD, borderRadius: 6, padding: "3px 10px", letterSpacing: 0.5 }}>{t("article_featured_badge")}</span>
              <TagChips tags={featured.tags} />
              <AuthorLink article={featured} size={30} />
              <h2 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: 0, lineHeight: 1.25 }}>{featured.title}</h2>
              {featured.summary && <p style={{ fontSize: 15, color: MUTED, margin: 0, lineHeight: 1.6 }}>{featured.summary}</p>}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: 12, color: MUTED }}>{formatDate(featured.published_at)} · {featured.read_time_minutes} {t("article_min_read")}</span>
              </div>
            </div>
          </div>
        )}

        {/* Grid */}
        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}>{t("article_loading_dots")}</div>
        ) : loadError ? (
          <div style={{ textAlign: "center", padding: "60px 24px", backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 16 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="alert" size={40} /></div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#dc2626", marginBottom: 10 }}>{t("article_error_title")}</div>
            <div style={{ fontSize: 14, color: "#dc2626", marginBottom: 16 }}>{t("article_error_desc")}</div>
            <button onClick={() => void load(search, activeTag)} style={{ padding: "9px 20px", borderRadius: 10, border: "none", background: "#dc2626", color: WHITE, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{t("article_retry_btn")}</button>
          </div>
        ) : articles.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 24px", color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="news" size={40} /></div>
            <div style={{ fontSize: 15, fontWeight: 700, color: NAVY, marginBottom: 6 }}>{t("article_empty_feed")}</div>
            <div style={{ fontSize: 14 }}>{isFiltering ? t("article_empty_filter_msg") : t("article_empty_no_articles")}</div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 18 }}>
            {articles.map((a) => <ArticleCard key={a.id} article={a} />)}
          </div>
        )}
      </div>
    </AppShell>
  );
}
