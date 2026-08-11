import React, { useEffect, useRef, useState } from "react";
import { useLocation, useParams, useSearch } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import RichTextEditor from "@/components/RichTextEditor";
import { ArticleView } from "@/pages/app/ArticleDetailPage";
import {
  fetchMyIdentities, fetchArticle, createArticle, updateArticle, uploadArticleCover,
  type PublishIdentity, type ArticleDetail,
} from "@/lib/articlesApi";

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
    if (!title.trim()) { setError("Informe um título."); return; }
    if (!content.trim() || content === "<p></p>") { setError("Escreva o conteúdo do artigo."); return; }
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
    return <AppShell><div style={{ textAlign: "center", padding: 80, color: MUTED }}>⏳ Carregando…</div></AppShell>;
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 780, margin: "0 auto", padding: "24px 16px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: 0 }}>{editingSlug ? "Editar artigo" : "Escrever artigo"}</h1>
          <button onClick={() => setPreview((p) => !p)} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, background: preview ? `${GOLD}15` : WHITE, color: preview ? GOLD : NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            {preview ? "✏️ Voltar a editar" : "👁 Pré-visualizar"}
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
                <label style={{ ...labelStyle, marginBottom: 0 }}>Imagem de capa</label>
                <span style={{ fontSize: 12, color: MUTED }}>1280 × 720 px · proporção 16:9 · máx. 8 MB</span>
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
                      ⏳ Enviando…
                    </div>
                  )}
                  <button onClick={clearCover} style={{ position: "absolute", top: 10, right: 10, background: "rgba(0,0,0,0.6)", border: "none", borderRadius: "50%", width: 30, height: 30, color: WHITE, cursor: "pointer", fontSize: 16 }}>×</button>
                  {/* Allow replacing the cover while one is already set */}
                  <label style={{ position: "absolute", bottom: 10, right: 10, background: "rgba(0,0,0,0.55)", borderRadius: 8, padding: "5px 11px", color: WHITE, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    🔄 Trocar
                    <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleCover} />
                  </label>
                </div>
              ) : (
                <label style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: "100%", padding: "40px 0", backgroundColor: BG, border: `2px dashed ${BORDER}`, borderRadius: 12, cursor: uploading ? "wait" : "pointer", gap: 6, boxSizing: "border-box" }}>
                  <span style={{ fontSize: 28 }}>🖼️</span>
                  <span style={{ fontSize: 14, fontWeight: 600, color: NAVY }}>{uploading ? "⏳ Enviando…" : "Clique para escolher a capa"}</span>
                  <span style={{ fontSize: 12, color: MUTED }}>PNG, JPG ou WebP · recomendado 1280×720 px</span>
                  <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleCover} disabled={uploading} />
                </label>
              )}
            </div>

            {/* Identity selector */}
            {identities.length > 1 && (
              <div>
                <label style={labelStyle}>Publicar como:</label>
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
                        {id.name ?? (id.kind === "company" ? "Empresa" : "Você")}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Title */}
            <div>
              <label style={labelStyle}>Título</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título do artigo" style={{ ...inputStyle, fontSize: 18, fontWeight: 700 }} />
            </div>

            {/* Summary */}
            <div>
              <label style={labelStyle}>Resumo</label>
              <textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Um breve resumo que aparece nas listagens…" rows={3} style={{ ...inputStyle, resize: "vertical" }} />
            </div>

            {/* Tags */}
            <div>
              <label style={labelStyle}>Tags</label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: tags.length ? 10 : 0 }}>
                {tags.map((t) => (
                  <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: GOLD, background: `${GOLD}15`, borderRadius: 8, padding: "4px 10px" }}>
                    {t}
                    <button onClick={() => setTags((prev) => prev.filter((x) => x !== t))} style={{ background: "none", border: "none", cursor: "pointer", color: GOLD, fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                  </span>
                ))}
              </div>
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
                onBlur={addTag}
                placeholder="Digite uma tag e pressione Enter"
                style={inputStyle}
              />
            </div>

            {/* Content */}
            <div>
              <label style={labelStyle}>Conteúdo</label>
              <RichTextEditor value={content} onChange={setContent} placeholder="Escreva seu artigo aqui…" />
            </div>

            {/* Actions */}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button onClick={() => save(false)} disabled={saving} style={{ padding: "11px 20px", borderRadius: 10, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontSize: 14, fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit", opacity: saving ? 0.6 : 1 }}>Salvar rascunho</button>
              <button onClick={() => save(true)} disabled={saving} style={{ padding: "11px 24px", borderRadius: 10, border: "none", background: GOLD, color: WHITE, fontSize: 14, fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit", opacity: saving ? 0.6 : 1 }}>{saving ? "Salvando…" : alreadyPublished ? "Atualizar" : "Publicar"}</button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
