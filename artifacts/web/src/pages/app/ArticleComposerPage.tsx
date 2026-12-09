import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useParams, useSearch } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import RichTextEditor from "@/components/RichTextEditor";
import { ArticleView } from "@/pages/app/ArticleDetailPage";
import {
  fetchMyIdentities, fetchArticle, createArticle, updateArticle, uploadArticleCover,
  fetchArticleTranslationLanguages, fetchArticleTranslation, saveArticleTranslation,
  deleteArticleTranslation, aiTranslateArticle,
  TRANSLATION_LANGS,
  type PublishIdentity, type ArticleDetail, type ArticleTranslation,
} from "@/lib/articlesApi";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const WHITE = "#ffffff";
const BG = "#f5f5f0";
const BORDER = "#e5e7eb";
const MUTED = "#8a93a2";

const inputStyle: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: "11px 14px",
  border: `1px solid ${BORDER}`, borderRadius: 10, fontSize: 15,
  fontFamily: "inherit", outline: "none", backgroundColor: WHITE,
};
const labelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 6, display: "block" };

export default function ArticleComposerPage() {
  const { t } = useTranslation();
  const params = useParams<{ slug?: string }>();
  const editingSlug = params.slug ?? null;
  const [, setLocation] = useLocation();
  const search = useSearch();
  const fromAdmin = new URLSearchParams(search).get("from") === "admin";

  const [identities, setIdentities] = useState<PublishIdentity[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [articleId, setArticleId] = useState<string | null>(null);
  const [alreadyPublished, setAlreadyPublished] = useState(false);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  // Local blob URL for instant preview (revoked when cover is cleared or component unmounts)
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Translation state ────────────────────────────────────────────────────
  const [transLang, setTransLang] = useState<string>("en");
  const [transTitle, setTransTitle] = useState("");
  const [transSummary, setTransSummary] = useState("");
  const [transContent, setTransContent] = useState("");
  const [transLangs, setTransLangs] = useState<string[]>([]); // languages that already have translations
  const [transLoading, setTransLoading] = useState(false);
  const [transSaving, setTransSaving] = useState(false);
  const [transAiLoading, setTransAiLoading] = useState(false);
  const [transError, setTransError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const ids = await fetchMyIdentities();
        if (cancelled) return;
        if (!ids.can_publish) { setLocation("/app/artigos"); return; }
        setIdentities(ids.identities);
        setCompanyId(ids.identities[0]?.company_page_id ?? null);

        if (editingSlug) {
          const { article } = await fetchArticle(editingSlug);
          if (cancelled) return;
          setArticleId(article.id);
          setTitle(article.title);
          setSummary(article.summary ?? "");
          setContent(article.content);
          setCoverUrl(article.cover_url);
          setTags(article.tags ?? []);
          setCompanyId(article.company_page_id);
          setAlreadyPublished(!!article.published_at);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [editingSlug, setLocation]);

  // Load list of existing translations whenever the editing slug is known.
  useEffect(() => {
    if (!editingSlug) return;
    fetchArticleTranslationLanguages(editingSlug).then(setTransLangs).catch(() => {});
  }, [editingSlug]);

  // Switch active translation tab: clear form, then load existing translation if present.
  const switchTransLang = async (lang: string) => {
    setTransLang(lang);
    setTransTitle(""); setTransSummary(""); setTransContent(""); setTransError(null);
    if (!editingSlug) return;
    setTransLoading(true);
    try {
      const t = await fetchArticleTranslation(editingSlug, lang);
      if (t) { setTransTitle(t.title); setTransSummary(t.summary ?? ""); setTransContent(t.content); }
    } catch { /* no existing translation */ }
    finally { setTransLoading(false); }
  };

  const handleAiTranslate = async () => {
    if (!editingSlug) return;
    setTransAiLoading(true); setTransError(null);
    try {
      const t = await aiTranslateArticle(editingSlug, transLang);
      setTransTitle(t.title); setTransSummary(t.summary ?? ""); setTransContent(t.content);
    } catch (e) { setTransError((e as Error).message); }
    finally { setTransAiLoading(false); }
  };

  const handleSaveTranslation = async () => {
    if (!editingSlug) return;
    if (!transTitle.trim() || !transContent.trim()) {
      setTransError(t("article_trans_required")); return;
    }
    setTransSaving(true); setTransError(null);
    try {
      await saveArticleTranslation(editingSlug, transLang, { title: transTitle, summary: transSummary, content: transContent });
      if (!transLangs.includes(transLang)) setTransLangs((prev) => [...prev, transLang]);
    } catch (e) { setTransError((e as Error).message); }
    finally { setTransSaving(false); }
  };

  const handleDeleteTranslation = async () => {
    if (!editingSlug || !transLangs.includes(transLang)) return;
    if (!confirm(t("article_trans_delete_confirm", { lang: TRANSLATION_LANGS.find((l) => l.code === transLang)?.label }))) return;
    setTransSaving(true); setTransError(null);
    try {
      await deleteArticleTranslation(editingSlug, transLang);
      setTransLangs((prev) => prev.filter((l) => l !== transLang));
      setTransTitle(""); setTransSummary(""); setTransContent("");
    } catch (e) { setTransError((e as Error).message); }
    finally { setTransSaving(false); }
  };

  const handleCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Show local blob instantly so the user sees the image right away,
    // regardless of whether the Supabase bucket is accessible yet.
    const localBlob = URL.createObjectURL(file);
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverPreview(localBlob);
    setUploading(true);
    setError(null);
    try {
      const url = await uploadArticleCover(file);
      setCoverUrl(url);
    } catch (err) {
      setError((err as Error).message);
      // Keep local preview even if upload failed so user sees what they chose
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const clearCover = () => {
    if (coverPreview) { URL.revokeObjectURL(coverPreview); setCoverPreview(null); }
    setCoverUrl(null);
  };

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t) && tags.length < 10) setTags((prev) => [...prev, t]);
    setTagInput("");
  };

  const save = async (publish: boolean) => {
    if (!title.trim()) { setError(t("article_title_required")); return; }
    if (!content.trim() || content === "<p></p>") { setError(t("article_content_required")); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = { title: title.trim(), summary: summary.trim() || null, content, cover_url: coverUrl, tags, company_page_id: companyId, publish };
      let saved: ArticleDetail;
      if (articleId) {
        saved = (await updateArticle(articleId, payload)).article;
      } else {
        saved = (await createArticle(payload)).article;
      }
      if (fromAdmin) setLocation("/admin/artigos");
      else if (publish) setLocation(`/app/artigos/${saved.slug}`);
      else setLocation("/app/artigos/meus");
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const previewArticle = {
    id: articleId ?? "preview", slug: "preview", title: title || "Título do artigo",
    summary: summary || null, cover_url: coverUrl, tags, read_time_minutes: Math.max(1, Math.ceil(content.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length / 200)),
    views_count: 0, is_featured: false, author_id: "", company_page_id: companyId,
    published_at: new Date().toISOString(), created_at: new Date().toISOString(), content,
    author: {
      id: "", is_company: companyId != null, company_page_id: companyId,
      name: identities.find((i) => (i.company_page_id ?? null) === companyId)?.name ?? null,
      avatar_url: identities.find((i) => (i.company_page_id ?? null) === companyId)?.avatar_url ?? null,
    },
  };

  if (loading) {
    return <AppShell><div style={{ textAlign: "center", padding: 80, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />{t("article_loading")}</div></AppShell>;
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "24px 16px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: 0 }}>{editingSlug ? t("article_edit_title") : t("article_compose_title")}</h1>
          <button onClick={() => setPreview((p) => !p)} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, background: preview ? `${GOLD}15` : WHITE, color: preview ? GOLD : NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            {preview ? t("article_back_edit") : t("article_preview_btn")}
          </button>
        </div>

        {error && (
          <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", marginBottom: 16, fontSize: 13, color: "#dc2626" }}>{error}</div>
        )}

        {preview ? (
          <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16, padding: "28px 20px" }}>
            <ArticleView article={previewArticle as any} />
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Cover */}
            <div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 6 }}>
                <label style={{ ...labelStyle, marginBottom: 0 }}>{t("article_cover_label")}</label>
                <span style={{ fontSize: 12, color: MUTED }}>{t("article_cover_hint")}</span>
              </div>
              {(coverPreview ?? coverUrl) ? (
                <div style={{ position: "relative" }}>
                  <img
                    src={coverPreview ?? coverUrl!}
                    alt="Pré-visualização da capa"
                    style={{ width: "100%", maxHeight: 280, objectFit: "cover", borderRadius: 12, display: "block" }}
                  />
                  {uploading && (
                    <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", color: WHITE, fontSize: 14, fontWeight: 600 }}>
                      <Icon name="hourglass" size={16} style={{ marginRight: 6 }} />{t("article_uploading")}
                    </div>
                  )}
                  <button onClick={clearCover} style={{ position: "absolute", top: 10, right: 10, background: "rgba(0,0,0,0.6)", border: "none", borderRadius: "50%", width: 30, height: 30, color: WHITE, cursor: "pointer", fontSize: 16 }} aria-label={t("article_remove_cover")}>×</button>
                  {/* Allow replacing the cover while one is already set */}
                  <label style={{ position: "absolute", bottom: 10, right: 10, background: "rgba(0,0,0,0.55)", borderRadius: 8, padding: "5px 11px", color: WHITE, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    🔄 {t("article_cover_change")}
                    <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleCover} />
                  </label>
                </div>
              ) : (
                <label style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", padding: "40px 0", backgroundColor: BG, border: `2px dashed ${BORDER}`, borderRadius: 12, cursor: uploading ? "wait" : "pointer", gap: 6, boxSizing: "border-box" }}>
                  <span style={{ fontSize: 28 }}>🖼️</span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: NAVY }}>{uploading ? `⏳ ${t("article_uploading")}` : t("article_cover_click")}</span>
                  <span style={{ fontSize: 12, color: MUTED }}>{t("article_cover_hint2")}</span>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleCover} disabled={uploading} />
                </label>
              )}
            </div>

            {/* Identity selector */}
            {identities.length > 1 && (
              <div>
                <label style={labelStyle}>{t("article_publish_as")}</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {identities.map((id) => {
                    const key = id.company_page_id ?? "person";
                    const active = (id.company_page_id ?? null) === companyId;
                    return (
                      <button key={key} onClick={() => setCompanyId(id.company_page_id ?? null)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 14px", borderRadius: 20, border: `1px solid ${active ? GOLD : BORDER}`, background: active ? `${GOLD}15` : WHITE, color: active ? GOLD : NAVY, fontSize: 13, fontWeight: active ? 700 : 500, cursor: "pointer", fontFamily: "inherit" }}>
                        {id.avatar_url ? (
                          <img src={id.avatar_url} alt="" style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover" }} />
                        ) : (
                          <span style={{ width: 22, height: 22, borderRadius: "50%", background: id.kind === "company" ? GOLD : NAVY, color: WHITE, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700 }}>{(id.name?.[0] ?? "?").toUpperCase()}</span>
                        )}
                        {id.name ?? (id.kind === "company" ? t("article_company_identity") : t("article_you_identity"))}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Title */}
            <div>
              <label style={labelStyle}>{t("article_field_title")}</label>
              <input aria-label={t("article_field_title_placeholder")} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("article_field_title_placeholder")} style={{ ...inputStyle, fontSize: 18, fontWeight: 700 }} />
            </div>

            {/* Summary */}
            <div>
              <label style={labelStyle}>{t("article_field_summary")}</label>
              <textarea aria-label={t("article_field_summary_placeholder")} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder={t("article_field_summary_placeholder")} rows={3} style={{ ...inputStyle, resize: "vertical" }} />
            </div>

            {/* Tags */}
            <div>
              <label style={labelStyle}>{t("article_field_tags")}</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: tags.length ? 10 : 0 }}>
                {tags.map((t) => (
                  <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: GOLD, background: `${GOLD}15`, borderRadius: 8, padding: "4px 10px" }}>
                    {t}
                    <button onClick={() => setTags((prev) => prev.filter((x) => x !== t))} style={{ background: "none", border: "none", cursor: "pointer", color: GOLD, fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                  </span>
                ))}
              </div>
              <input aria-label={t("article_tag_placeholder")}
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
                onBlur={addTag}
                placeholder={t("article_tag_placeholder")}
                style={inputStyle}
              />
            </div>

            {/* Content */}
            <div>
              <label style={labelStyle}>{t("article_field_content")}</label>
              <RichTextEditor value={content} onChange={setContent} placeholder={t("article_field_content_placeholder")} />
            </div>

            {/* Actions */}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button onClick={() => save(false)} disabled={saving} style={{ padding: "11px 20px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 14, fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit", opacity: saving ? 0.6 : 1 }}>{t("article_save_draft")}</button>
              <button onClick={() => save(true)} disabled={saving} style={{ padding: "11px 24px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 14, fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit", opacity: saving ? 0.6 : 1 }}>{saving ? t("article_saving") : alreadyPublished ? t("article_update") : t("article_publish")}</button>
            </div>

            {/* Translations — only visible when editing a saved article */}
            {articleId && (
              <div style={{ marginTop: 12, borderTop: `2px solid ${BORDER}`, paddingTop: 28 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 18 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, color: NAVY, margin: 0 }}><Icon name="globe" size={16} style={{ marginRight: 6 }} />{t("article_trans_title")}</h2>
                  <span style={{ fontSize: 13, color: MUTED }}>{t("article_trans_sub")}</span>
                </div>

                {/* Language tabs */}
                <div style={{ display: "flex", gap: 8, marginBottom: 24, flexWrap: "wrap" }}>
                  {TRANSLATION_LANGS.map(({ code, label }) => {
                    const active = transLang === code;
                    const hasTrans = transLangs.includes(code);
                    return (
                      <button
                        key={code}
                        onClick={() => switchTransLang(code)}
                        style={{ position: "relative", padding: "7px 18px", borderRadius: 20, border: `1px solid ${active ? GOLD : BORDER}`, background: active ? `${GOLD}18` : WHITE, color: active ? GOLD : NAVY, fontSize: 13, fontWeight: active ? 700 : 500, cursor: "pointer", fontFamily: "inherit" }}
                      >
                        {label}
                        {hasTrans && (
                          <span style={{ position: "absolute", top: -3, right: -3, width: 9, height: 9, background: "#22c55e", border: `2px solid ${WHITE}`, borderRadius: "50%" }} />
                        )}
                      </button>
                    );
                  })}
                </div>

                {transLoading ? (
                  <div style={{ color: MUTED, padding: "20px 0", fontSize: 14 }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />{t("article_trans_loading")}</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                    {transError && (
                      <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#dc2626" }}>{transError}</div>
                    )}

                    <div>
                      <label style={labelStyle}>{t("article_trans_title_in", { lang: TRANSLATION_LANGS.find((l) => l.code === transLang)?.label })}</label>
                      <input aria-label={t("article_trans_title_placeholder")} value={transTitle} onChange={(e) => setTransTitle(e.target.value)} placeholder={t("article_trans_title_placeholder")} style={{ ...inputStyle, fontSize: 16, fontWeight: 600 }} />
                    </div>

                    <div>
                      <label style={labelStyle}>{t("article_field_summary")}</label>
                      <textarea aria-label={t("article_trans_summary_placeholder")} value={transSummary} onChange={(e) => setTransSummary(e.target.value)} rows={3} placeholder={t("article_trans_summary_placeholder")} style={{ ...inputStyle, resize: "vertical" } as React.CSSProperties} />
                    </div>

                    <div>
                      <label style={labelStyle}>{t("article_field_content")}</label>
                      <RichTextEditor value={transContent} onChange={setTransContent} placeholder={t("article_trans_content_placeholder")} />
                    </div>

                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        onClick={handleAiTranslate}
                        disabled={transAiLoading || transSaving}
                        style={{ padding: "10px 18px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: transAiLoading ? "wait" : "pointer", fontFamily: "inherit", opacity: transAiLoading || transSaving ? 0.6 : 1 }}
                      >
                        {transAiLoading ? `⏳ ${t("article_trans_ai_loading")}` : `🤖 ${t("article_trans_ai_btn")}`}
                      </button>
                      <button
                        onClick={handleSaveTranslation}
                        disabled={transSaving || transAiLoading}
                        style={{ padding: "10px 20px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 13, fontWeight: 700, cursor: transSaving ? "wait" : "pointer", fontFamily: "inherit", opacity: transSaving || transAiLoading ? 0.6 : 1 }}
                      >
                        {transSaving ? t("article_saving") : t("article_trans_save")}
                      </button>
                      {transLangs.includes(transLang) && (
                        <button
                          onClick={handleDeleteTranslation}
                          disabled={transSaving}
                          style={{ padding: "10px 18px", borderRadius: 10, border: "1px solid #fecaca", background: "#fef2f2", color: "#dc2626", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
                        >
                          {t("article_trans_delete")}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
