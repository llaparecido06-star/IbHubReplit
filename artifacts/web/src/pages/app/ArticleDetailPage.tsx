import { useTranslation } from "react-i18next";
import React, { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { useAuth } from "@/context/AuthContext";
import {
  fetchArticle, registerArticleView, fetchArticlesByAuthor,
  fetchArticleTranslationLanguages, fetchArticleTranslation,
  ARTICLE_SHARE_BASE, type ArticleDetail, type ArticleListItem, type ArticleTranslation,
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
    return fmtDateLocale(d, { day: "2-digit", month: "long", year: "numeric" }, i18nSingleton.language ?? "pt");
  } catch { return ""; }
}

const ARTICLE_TYPO_CSS = `
  .article-body { font-size: 17px; line-height: 1.75; color: ${NAVY}; }
  .article-body p { margin: 0 0 1.1em; }
  .article-body h2 { font-size: 1.5em; font-weight: 800; color: ${NAVY}; margin: 1.6em 0 0.5em; }
  .article-body h3 { font-size: 1.25em; font-weight: 800; color: ${NAVY}; margin: 1.3em 0 0.4em; }
  .article-body ul, .article-body ol { padding-left: 1.5em; margin: 0 0 1.1em; }
  .article-body li { margin: 0.3em 0; }
  .article-body a { color: ${GOLD}; text-decoration: underline; }
  .article-body blockquote { border-left: 3px solid ${GOLD}; padding-left: 16px; margin: 1.2em 0; color: ${MUTED}; font-style: italic; }
  .article-body img { max-width: 100%; border-radius: 10px; }
`;

/** Renders the full article view (also reused by the composer preview). */
export function ArticleView({ article, isAuthor }: { article: ArticleDetail | ArticleListItem & { content: string }; isAuthor?: boolean }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const a = article.author;
  const authorHref = a.is_company ? `/app/empresa/${a.company_page_id ?? a.id}` : `/app/usuario/${a.id}`;

  return (
    <article style={{ maxWidth: 760, margin: "0 auto" }}>
      <style>{ARTICLE_TYPO_CSS}</style>
      {article.cover_url && (
        <img src={article.cover_url} alt={article.title} style={{ width: "100%", maxHeight: 420, objectFit: "cover", borderRadius: 16, marginBottom: 22 }} />
      )}
      {!!article.tags?.length && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {article.tags.map((t) => (
            <span key={t} style={{ fontSize: 12, fontWeight: 600, color: GOLD, background: `${GOLD}15`, borderRadius: 6, padding: "3px 10px" }}>{t}</span>
          ))}
        </div>
      )}
      <div style={{ fontSize: 13, color: MUTED, marginBottom: 10 }}>
        {formatDate(article.published_at)} · {article.read_time_minutes} min de leitura
        {isAuthor && <> · 👁 {article.views_count} visualizações</>}
      </div>
      <h1 style={{ fontSize: 34, fontWeight: 900, color: NAVY, margin: "0 0 18px", lineHeight: 1.2 }}>{article.title}</h1>
      <div
        onClick={() => setLocation(authorHref)}
        style={{ display: "inline-flex", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: 26 }}
      >
        {a.avatar_url ? (
          <img src={a.avatar_url} alt={a.name ?? ""} style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }} />
        ) : (
          <span style={{ width: 44, height: 44, borderRadius: "50%", background: a.is_company ? GOLD : NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontWeight: 700 }}>{(a.name?.[0] ?? "?").toUpperCase()}</span>
        )}
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: NAVY }}>{a.name ?? t("article_author")}</div>
          <div style={{ fontSize: 12, color: MUTED }}>{a.is_company ? t("company_label") : t("article_author")}</div>
        </div>
      </div>
      <div className="article-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(article.content) }} />
    </article>
  );
}

/** Minimal public header shown to visitors who aren't logged in. */
function PublicArticleShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  return (
    <div style={{ minHeight: "100vh", background: BG }}>
      <div style={{ background: NAVY, padding: "0 24px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 40 }}>
        <div onClick={() => setLocation("/")} style={{ cursor: "pointer", fontSize: 22, fontWeight: 900, color: GOLD, letterSpacing: -0.5 }}>
          ib<span style={{ color: WHITE }}>hub</span>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={() => setLocation("/login")} style={{ padding: "7px 16px", borderRadius: 8, border: `1px solid ${GOLD}40`, background: "transparent", color: GOLD, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
             {t("sign_in")}
          </button>
          <button onClick={() => setLocation("/cadastro")} style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: GOLD, color: WHITE, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
             {t("create_free_account")}
          </button>
        </div>
      </div>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "32px 16px 60px" }}>
        {children}
      </div>
    </div>
  );
}

/** Inline gate card shown below the faded content preview. */
function ContentGate() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  return (
    <div style={{
      textAlign: "center", padding: "36px 24px 32px",
      background: WHITE, border: `1px solid ${BORDER}`, borderRadius: "0 0 16px 16px",
      boxShadow: "0 4px 24px rgba(13,27,42,0.08)",
    }}>
      <div style={{ width: 52, height: 52, borderRadius: "50%", background: `${GOLD}18`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px", fontSize: 24 }}><Icon name="news" size={24} /></div>
      <div style={{ fontSize: 21, fontWeight: 900, color: NAVY, marginBottom: 8 }}>{t("article_continue_free")}</div>
      <div style={{ fontSize: 14, color: MUTED, marginBottom: 26, lineHeight: 1.6, maxWidth: 380, margin: "0 auto 26px" }}>
        Cadastre-se para ler artigos completos, acompanhar especialistas e ficar por dentro do mercado de vinhos.
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
        <button
          onClick={() => setLocation("/cadastro")}
          style={{ padding: "12px 28px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
        >
           {t("create_free_account")}
        </button>
        <button
          onClick={() => setLocation("/login")}
          style={{ padding: "12px 24px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
        >
           {t("article_have_account")}
        </button>
      </div>
    </div>
  );
}

/** Article header rendered for public (non-authenticated) visitors. */
function PublicArticleHeader({ article }: { article: ArticleDetail }) {
  const [, setLocation] = useLocation();
  const { t } = useTranslation();
  const a = article.author;
  const authorHref = a.is_company ? `/app/empresa/${a.company_page_id ?? a.id}` : `/app/usuario/${a.id}`;
  return (
    <article style={{ maxWidth: 760, margin: "0 auto" }}>
      <style>{ARTICLE_TYPO_CSS}</style>
      {article.cover_url && (
        <img src={article.cover_url} alt={article.title} style={{ width: "100%", maxHeight: 420, objectFit: "cover", borderRadius: "16px 16px 0 0", marginBottom: 0, display: "block" }} />
      )}
      <div style={{ background: WHITE, border: `1px solid ${BORDER}`, borderBottom: "none", borderRadius: article.cover_url ? "0" : "16px 16px 0 0", padding: "24px 28px 20px" }}>
        {!!article.tags?.length && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {article.tags.map((t) => (
              <span key={t} style={{ fontSize: 12, fontWeight: 600, color: GOLD, background: `${GOLD}15`, borderRadius: 6, padding: "3px 10px" }}>{t}</span>
            ))}
          </div>
        )}
        <div
          onClick={() => setLocation(authorHref)}
          style={{ display: "inline-flex", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: 14 }}
        >
          {a.avatar_url ? (
            <img src={a.avatar_url} alt={a.name ?? ""} style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
          ) : (
            <span style={{ width: 36, height: 36, borderRadius: "50%", background: a.is_company ? GOLD : NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700 }}>
              {(a.name?.[0] ?? "?").toUpperCase()}
            </span>
          )}
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{a.name ?? t("article_author")}</div>
            <div style={{ fontSize: 12, color: MUTED }}>{a.is_company ? t("company_label") : t("article_author")}</div>
          </div>
        </div>
        <h1 style={{ fontSize: 30, fontWeight: 900, color: NAVY, margin: "0 0 10px", lineHeight: 1.2 }}>{article.title}</h1>
        <div style={{ fontSize: 13, color: MUTED }}>
          {formatDate(article.published_at)} · {article.read_time_minutes} min de leitura
        </div>
      </div>
      {/* Partial content preview with fade */}
      <div style={{ position: "relative", maxHeight: 360, overflow: "hidden", background: WHITE, border: `1px solid ${BORDER}`, borderTop: "none", padding: "20px 28px 0" }}>
        <div className="article-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(article.content) }} />
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 220, background: `linear-gradient(to bottom, transparent, ${WHITE})`, pointerEvents: "none" }} />
      </div>
    </article>
  );
}

function ShareMenu({ title, slug }: { title: string; slug: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const url = `${ARTICLE_SHARE_BASE}/${slug}`;

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button onClick={() => setOpen((o) => !o)} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>↗ {t("article_share_btn")}</button>
      {open && (
        <div style={{ position: "absolute", right: 0, top: "110%", background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.12)", overflow: "hidden", zIndex: 20, minWidth: 210 }}>
          <button onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`, "_blank")} style={{ width: "100%", textAlign: "left", padding: "11px 16px", background: "none", border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY, fontFamily: "inherit" }}><Icon name="message" size={16} style={{ marginRight: 6 }} />{t("article_share_whatsapp")}</button>
          <button onClick={copyLink} style={{ width: "100%", textAlign: "left", padding: "11px 16px", background: "none", border: "none", borderTop: `1px solid ${BORDER}`, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY, fontFamily: "inherit" }}>{copied ? t("article_link_copied") : t("article_copy_link")}</button>
        </div>
      )}
    </div>
  );
}

function MiniCard({ article }: { article: ArticleListItem }) {
  const [, setLocation] = useLocation();
  return (
    <div onClick={() => setLocation(`/app/artigos/${article.slug}`)} style={{ cursor: "pointer", background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden" }}>
      {article.cover_url ? (
        <img src={article.cover_url} alt={article.title} style={{ width: "100%", height: 110, objectFit: "cover" }} />
      ) : (
        <div style={{ width: "100%", height: 110, background: `linear-gradient(135deg, ${NAVY}, #1b3a5c)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}><Icon name="news" size={28} /></div>
      )}
      <div style={{ padding: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, lineHeight: 1.35, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" }}>{article.title}</div>
        <div style={{ fontSize: 12, color: MUTED, marginTop: 6 }}>{formatDate(article.published_at)} · {article.read_time_minutes} min</div>
      </div>
    </div>
  );
}

export default function ArticleDetailPage() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const [, setLocation] = useLocation();
  const { session } = useAuth();
  const isAuthenticated = !!session;

  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [isAuthor, setIsAuthor] = useState(false);
  const [more, setMore] = useState<ArticleListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const viewedRef = useRef<string | null>(null);

  // Translation state
  const [transLangs, setTransLangs] = useState<string[]>([]);
  const [activeLang, setActiveLang] = useState("pt");
  const [translation, setTranslation] = useState<ArticleTranslation | null>(null);
  const [transLoading, setTransLoading] = useState(false);

  useEffect(() => {
    if (!slug) return;
    // `cancelled` prevents stale async results from a prior slug applying to
    // the current article when the user navigates quickly between articles.
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setActiveLang("pt");
    setTranslation(null);
    setTransLangs([]);
    fetchArticle(slug)
      .then((r) => {
        if (cancelled) return;
        setArticle(r.article);
        setIsAuthor(r.is_author);
        if (viewedRef.current !== slug) {
          viewedRef.current = slug;
          // View registration requires auth — silent failure for public visitors.
          registerArticleView(slug).catch(() => {});
        }
        // Load available translations; auto-select the browser's language if a
        // matching translation exists (e.g. navigator.language "en-US" → "en").
        fetchArticleTranslationLanguages(slug)
          .then((langs) => {
            if (cancelled) return;
            setTransLangs(langs);
            if (!langs.length) return;
            const browserLang = (navigator.language ?? "").toLowerCase().split("-")[0];
            const supported = ["en", "es", "fr", "it"];
            if (!supported.includes(browserLang) || !langs.includes(browserLang)) return;
            // Browser language has a translation — load it automatically.
            setActiveLang(browserLang);
            setTransLoading(true);
            fetchArticleTranslation(slug, browserLang)
              .then((t) => { if (!cancelled) setTranslation(t); })
              .catch(() => { if (!cancelled) setTranslation(null); })
              .finally(() => { if (!cancelled) setTransLoading(false); });
          })
          .catch(() => {});
        // Recommendations optional — failure must NOT replace article view.
        fetchArticlesByAuthor(r.article.author_id, { limit: 3, exclude: slug })
          .then((rec) => { if (!cancelled) setMore(rec?.articles ?? []); })
          .catch(() => {});
      })
      .catch(() => { if (!cancelled) setNotFound(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [slug]);

  const switchLang = async (lang: string) => {
    setActiveLang(lang);
    if (lang === "pt") { setTranslation(null); return; }
    setTransLoading(true);
    try {
      const t = await fetchArticleTranslation(slug!, lang);
      setTranslation(t);
    } catch { setTranslation(null); }
    finally { setTransLoading(false); }
  };

  // ── Public / unauthenticated view ──────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <PublicArticleShell>
        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />Carregando…</div>
        ) : notFound || !article ? (
          <div style={{ textAlign: "center", padding: "60px 24px", color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="frown" size={40} /></div>
            <div style={{ fontSize: 15, fontWeight: 700, color: NAVY }}>{t("article_not_found")}</div>
          </div>
        ) : (
          <>
            <PublicArticleHeader article={article} />
            <ContentGate />
          </>
        )}
      </PublicArticleShell>
    );
  }

  // ── Authenticated view (full article) ──────────────────────────────────────
  return (
    <AppShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px 60px" }}>
          <button onClick={() => setLocation("/app/artigos")} style={{ background: "none", border: "none", color: MUTED, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: 0, marginBottom: 18 }}>{t("article_back_to_articles")}</button>

        {loading ? (
          <div style={{ textAlign: "center", padding: 60, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />Carregando…</div>
        ) : notFound || !article ? (
          <div style={{ textAlign: "center", padding: "60px 24px", color: MUTED, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="frown" size={40} /></div>
            <div style={{ fontSize: 15, fontWeight: 700, color: NAVY }}>{t("article_not_found")}</div>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
              {isAuthor && (
                <button onClick={() => setLocation(`/app/artigos/${article.slug}/editar`)} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", marginRight: 8 }}><Icon name="pencil" size={16} style={{ marginRight: 6 }} />{t("edit")}</button>
              )}
              <ShareMenu title={translation?.title ?? article.title} slug={article.slug} />
            </div>

            {/* Language selector — shown only when translations are available */}
            {transLangs.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: MUTED, marginRight: 2 }}><Icon name="globe" size={14} /></span>
                {[{ code: "pt", label: "PT" }, ...transLangs.map((l) => ({ code: l, label: l.toUpperCase() }))].map(({ code, label }) => {
                  const active = activeLang === code;
                  return (
                    <button
                      key={code}
                      onClick={() => switchLang(code)}
                      disabled={transLoading}
                      style={{ padding: "4px 13px", borderRadius: 16, border: `1px solid ${active ? GOLD : BORDER}`, background: active ? `${GOLD}15` : "transparent", color: active ? GOLD : MUTED, fontSize: 12, fontWeight: 700, cursor: transLoading ? "wait" : "pointer", fontFamily: "inherit" }}
                    >
                      {label}
                    </button>
                  );
                })}
                {transLoading && <span style={{ fontSize: 12, color: MUTED }}><Icon name="hourglass" size={14} /></span>}
              </div>
            )}

            {(() => {
              // When a translation is active, override title and content but keep cover/tags/author.
              const displayArticle = activeLang !== "pt" && translation
                ? { ...article, title: translation.title, content: translation.content }
                : article;
              return <ArticleView article={displayArticle} isAuthor={isAuthor} />;
            })()}

            {more.length > 0 && (
              <div style={{ marginTop: 48 }}>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: NAVY, margin: "0 0 16px" }}>{t("article_more_from_author")}</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 14 }}>
                  {more.map((m) => <MiniCard key={m.id} article={m} />)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
