import { getCachedSession } from "@/lib/supabase";
import i18n from "@/i18n";

const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;

export const ARTICLE_SHARE_BASE = "https://www.ibhub.com.br/artigo";

export interface ArticleAuthor {
  id: string;
  name: string | null;
  avatar_url: string | null;
  is_company: boolean;
  company_page_id: string | null;
}

export interface ArticleListItem {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  cover_url: string | null;
  tags: string[] | null;
  read_time_minutes: number;
  views_count: number;
  is_featured: boolean;
  author_id: string;
  company_page_id: string | null;
  published_at: string | null;
  created_at: string;
  author: ArticleAuthor;
}

export interface ArticleDetail extends ArticleListItem {
  content: string;
  updated_at?: string;
}

export interface PublishIdentity {
  kind: "person" | "company";
  company_page_id: string | null;
  name: string | null;
  avatar_url: string | null;
}

export interface MyIdentities {
  is_admin: boolean;
  can_publish: boolean;
  identities: PublishIdentity[];
}

export interface ArticleTranslation {
  language: string;
  title: string;
  summary: string | null;
  content: string;
}

export const TRANSLATION_LANGS: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "it", label: "Italiano" },
];

async function authHeaders(json = false): Promise<Record<string, string>> {
  const session = await getCachedSession();
  const token = session?.access_token;
  return {
    "Accept-Language": i18n.language || "pt",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const jsonBody = !!init?.body;
  const res = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { ...(await authHeaders(jsonBody)), ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Erro ${res.status}`);
  }
  return (await res.json()) as T;
}

export function listArticles(params: { q?: string; tag?: string; limit?: number; offset?: number } = {}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.tag) sp.set("tag", params.tag);
  if (params.limit != null) sp.set("limit", String(params.limit));
  if (params.offset != null) sp.set("offset", String(params.offset));
  const qs = sp.toString();
  return req<{ articles: ArticleListItem[] }>(`/articles${qs ? `?${qs}` : ""}`);
}

export function fetchFeaturedArticle() {
  return req<{ article: ArticleListItem | null }>(`/articles/featured`);
}

export function fetchMyIdentities() {
  return req<MyIdentities>(`/articles/my-identities`);
}

export function fetchMyArticles() {
  return req<{ articles: ArticleListItem[] }>(`/articles/mine`);
}

export function fetchArticlesByAuthor(userId: string, params: { limit?: number; exclude?: string } = {}) {
  const sp = new URLSearchParams();
  if (params.limit != null) sp.set("limit", String(params.limit));
  if (params.exclude) sp.set("exclude", params.exclude);
  const qs = sp.toString();
  return req<{ articles: ArticleListItem[] }>(`/articles/by-author/${userId}${qs ? `?${qs}` : ""}`);
}

export function fetchArticle(slug: string) {
  return req<{ article: ArticleDetail; is_author: boolean }>(`/articles/${encodeURIComponent(slug)}`);
}

export function registerArticleView(slug: string) {
  return req<{ counted: boolean }>(`/articles/${encodeURIComponent(slug)}/view`, { method: "POST" });
}

export interface ArticlePayload {
  title: string;
  summary?: string | null;
  content: string;
  cover_url?: string | null;
  tags?: string[];
  company_page_id?: string | null;
  publish?: boolean;
}

export function createArticle(payload: ArticlePayload) {
  return req<{ article: ArticleDetail }>(`/articles`, { method: "POST", body: JSON.stringify(payload) });
}

export function updateArticle(id: string, payload: Partial<ArticlePayload>) {
  return req<{ article: ArticleDetail }>(`/articles/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function deleteArticle(id: string) {
  return req<{ success: boolean }>(`/articles/${id}`, { method: "DELETE" });
}

export function searchArticles(q: string, limit = 10) {
  const sp = new URLSearchParams({ q, limit: String(limit) });
  return req<{ articles: ArticleListItem[] }>(`/search/articles?${sp}`);
}

export async function uploadArticleCover(file: File): Promise<string> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const { url } = await req<{ url: string }>(`/uploads/article-cover`, {
    method: "POST",
    body: JSON.stringify({ fileBase64: base64, fileName: file.name, mimeType: file.type }),
  });
  return url;
}

/* ── Admin ── */
export interface AdminAccessCompany { id: string; name: string; avatar_url: string | null; can_post_articles: boolean; }
export interface AdminAccessUser { id: string; full_name: string | null; username: string | null; avatar_url: string | null; can_post_articles: boolean; }

export function adminListAccessCompanies(q: string) {
  const sp = new URLSearchParams(q ? { q } : {});
  return req<{ companies: AdminAccessCompany[] }>(`/admin/articles-access/companies?${sp}`);
}
export function adminSetCompanyAccess(id: string, can_post_articles: boolean) {
  return req<unknown>(`/admin/articles-access/companies/${id}`, { method: "PATCH", body: JSON.stringify({ can_post_articles }) });
}
export function adminListAccessUsers(q: string) {
  const sp = new URLSearchParams(q ? { q } : {});
  return req<{ users: AdminAccessUser[] }>(`/admin/articles-access/users?${sp}`);
}
export function adminSetUserAccess(id: string, can_post_articles: boolean) {
  return req<unknown>(`/admin/articles-access/users/${id}`, { method: "PATCH", body: JSON.stringify({ can_post_articles }) });
}
export function adminListArticles() {
  return req<{ articles: ArticleListItem[] }>(`/admin/articles`);
}
export function adminSetFeatured(id: string, is_featured: boolean) {
  return req<unknown>(`/admin/articles/${id}/featured`, { method: "PATCH", body: JSON.stringify({ is_featured }) });
}
export function adminSetPublish(id: string, publish: boolean) {
  return req<unknown>(`/admin/articles/${id}/publish`, { method: "PATCH", body: JSON.stringify({ publish }) });
}
export function adminDeleteArticle(id: string) {
  return req<{ success: boolean }>(`/admin/articles/${id}`, { method: "DELETE" });
}

/* ── Translations ── */

export async function fetchArticleTranslationLanguages(slug: string): Promise<string[]> {
  const r = await req<{ languages: string[] }>(`/articles/${encodeURIComponent(slug)}/translations`);
  return r.languages;
}

export async function fetchArticleTranslation(slug: string, lang: string): Promise<ArticleTranslation | null> {
  try {
    return await req<ArticleTranslation>(`/articles/${encodeURIComponent(slug)}/translations/${lang}`);
  } catch {
    return null;
  }
}

export async function saveArticleTranslation(
  slug: string,
  lang: string,
  data: { title: string; summary: string; content: string },
): Promise<ArticleTranslation> {
  return req<ArticleTranslation>(`/articles/${encodeURIComponent(slug)}/translations/${lang}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteArticleTranslation(slug: string, lang: string): Promise<void> {
  await req<unknown>(`/articles/${encodeURIComponent(slug)}/translations/${lang}`, { method: "DELETE" });
}

export async function aiTranslateArticle(
  slug: string,
  lang: string,
): Promise<{ title: string; summary: string | null; content: string }> {
  return req<{ title: string; summary: string | null; content: string }>(
    `/articles/${encodeURIComponent(slug)}/translations/${lang}/ai-translate`,
    { method: "POST" },
  );
}
