import {
  getSessionSafe,
  refreshAccessToken,
  API_URL,
  guardedFetch,
  UPLOAD_FETCH_TIMEOUT_MS,
} from "./_shared";

/* ─── Types ────────────────────────────────────────────────────────────── */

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
  read_time_minutes: number | null;
  views_count: number | null;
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

export interface ArticleInput {
  title: string;
  summary?: string;
  content: string;
  cover_url?: string | null;
  tags?: string[];
  company_page_id?: string | null;
  publish?: boolean;
}

/* ─── Auth helper ──────────────────────────────────────────────────────── */

/**
 * Perform an authenticated request against the API server, transparently
 * refreshing the Supabase JWT once on 401 (mirrors the pattern used by the
 * other API modules such as market.ts).
 */
async function authedFetch(
  path: string,
  init: RequestInit = {},
  timeoutMs?: number,
): Promise<Response | null> {
  const { data: { session } } = await getSessionSafe();
  let token = session?.access_token;
  if (!token) {
    token = (await refreshAccessToken()) ?? undefined;
    if (!token) return null;
  }
  const build = (t: string): RequestInit => ({
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t}` },
  });
  let res = await guardedFetch(`${API_URL}${path}`, build(token), timeoutMs);
  if (res.status === 401) {
    const fresh = await refreshAccessToken(token);
    if (fresh) res = await guardedFetch(`${API_URL}${path}`, build(fresh), timeoutMs);
  }
  return res;
}

const jsonHeaders = { "Content-Type": "application/json" };

/* ─── Reads ────────────────────────────────────────────────────────────── */

export async function fetchArticles(opts: {
  q?: string;
  tag?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<ArticleListItem[]> {
  const params = new URLSearchParams();
  if (opts.q) params.set("q", opts.q);
  if (opts.tag) params.set("tag", opts.tag);
  if (opts.limit != null) params.set("limit", String(opts.limit));
  if (opts.offset != null) params.set("offset", String(opts.offset));
  const qs = params.toString();
  const res = await authedFetch(`/articles${qs ? `?${qs}` : ""}`);
  if (!res || !res.ok) return [];
  const json = (await res.json()) as { articles?: ArticleListItem[] };
  return json.articles ?? [];
}

export async function fetchFeaturedArticle(): Promise<ArticleListItem | null> {
  const res = await authedFetch(`/articles/featured`);
  if (!res || !res.ok) return null;
  const json = (await res.json()) as { article?: ArticleListItem | null };
  return json.article ?? null;
}

export async function fetchMyIdentities(): Promise<MyIdentities> {
  const res = await authedFetch(`/articles/my-identities`);
  if (!res || !res.ok) return { is_admin: false, can_publish: false, identities: [] };
  return (await res.json()) as MyIdentities;
}

export async function fetchMyArticles(): Promise<ArticleListItem[]> {
  const res = await authedFetch(`/articles/mine`);
  if (!res || !res.ok) return [];
  const json = (await res.json()) as { articles?: ArticleListItem[] };
  return json.articles ?? [];
}

export async function fetchArticlesByAuthor(
  userId: string,
  opts: { limit?: number; exclude?: string } = {},
): Promise<ArticleListItem[]> {
  const params = new URLSearchParams();
  if (opts.limit != null) params.set("limit", String(opts.limit));
  if (opts.exclude) params.set("exclude", opts.exclude);
  const qs = params.toString();
  const res = await authedFetch(`/articles/by-author/${encodeURIComponent(userId)}${qs ? `?${qs}` : ""}`);
  if (!res || !res.ok) return [];
  const json = (await res.json()) as { articles?: ArticleListItem[] };
  return json.articles ?? [];
}

export async function searchArticles(q: string, limit = 10): Promise<ArticleListItem[]> {
  if (!q.trim()) return [];
  const params = new URLSearchParams({ q: q.trim(), limit: String(limit) });
  const res = await authedFetch(`/search/articles?${params}`);
  if (!res || !res.ok) return [];
  const json = (await res.json()) as { articles?: ArticleListItem[] };
  return json.articles ?? [];
}

export async function fetchArticle(
  slug: string,
): Promise<{ article: ArticleDetail; is_author: boolean } | null> {
  const res = await authedFetch(`/articles/${encodeURIComponent(slug)}`);
  if (!res || !res.ok) return null;
  return (await res.json()) as { article: ArticleDetail; is_author: boolean };
}

export async function registerArticleView(slug: string): Promise<void> {
  try {
    await authedFetch(`/articles/${encodeURIComponent(slug)}/view`, { method: "POST" });
  } catch {
    // best-effort — never block the detail screen on a failed view count
  }
}

/* ─── Writes ───────────────────────────────────────────────────────────── */

export async function createArticle(input: ArticleInput): Promise<ArticleDetail | null> {
  const res = await authedFetch(`/articles`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  if (!res || !res.ok) return null;
  const json = (await res.json()) as { article?: ArticleDetail };
  return json.article ?? null;
}

export async function updateArticle(
  id: string,
  input: Partial<ArticleInput>,
): Promise<ArticleDetail | null> {
  const res = await authedFetch(`/articles/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  if (!res || !res.ok) return null;
  const json = (await res.json()) as { article?: ArticleDetail };
  return json.article ?? null;
}

export async function deleteArticle(id: string): Promise<boolean> {
  const res = await authedFetch(`/articles/${encodeURIComponent(id)}`, { method: "DELETE" });
  return !!res && res.ok;
}

/* ─── Cover upload ─────────────────────────────────────────────────────── */

export async function uploadArticleCover(
  fileBase64: string,
  fileName: string,
  mimeType: string,
): Promise<string | null> {
  const res = await authedFetch(
    `/uploads/article-cover`,
    {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ fileBase64, fileName, mimeType }),
    },
    UPLOAD_FETCH_TIMEOUT_MS,
  );
  if (!res || !res.ok) return null;
  const json = (await res.json()) as { url?: string };
  return json.url ?? null;
}

/* ─── HTML <-> plain-text helpers (shared by composer + detail) ─────────── */

/** Convert plain-text lines (one paragraph per line) into simple <p> HTML. */
export function plainTextToHtml(text: string): string {
  return text
    .split(/\n{1,}/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

/** Convert stored HTML back into editable plain-text lines. */
export function htmlToPlainText(html: string): string {
  if (!html) return "";
  return html
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\/\s*(p|h1|h2|h3|h4|li|div)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export interface ArticleBlock {
  type: "h2" | "h3" | "p" | "li";
  text: string;
}

/**
 * Parse stored HTML into renderable blocks for the detail screen. Splits on the
 * common block tags (<p>, <h2>, <h3>, <li>, <br>) and strips any remaining
 * inline tags, returning plain text per block.
 */
export function parseArticleBlocks(html: string): ArticleBlock[] {
  if (!html) return [];
  const normalized = html.replace(/<\s*br\s*\/?\s*>/gi, "\n");
  const blocks: ArticleBlock[] = [];
  const re = /<(h2|h3|li|p)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let matchedAny = false;
  while ((match = re.exec(normalized)) !== null) {
    matchedAny = true;
    const tag = match[1].toLowerCase() as ArticleBlock["type"];
    const text = stripInline(match[2]);
    if (text) blocks.push({ type: tag, text });
  }
  if (!matchedAny) {
    // No block tags — fall back to newline-split plain text.
    const plain = htmlToPlainText(html);
    for (const line of plain.split("\n")) {
      if (line.trim()) blocks.push({ type: "p", text: line.trim() });
    }
  }
  return blocks;
}

function stripInline(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export const ARTICLE_SHARE_BASE = "https://www.ibhub.com.br/artigo";

/* ─── Translations ─────────────────────────────────────────────────────── */

export interface ArticleTranslation {
  language: string;
  title: string;
  summary: string | null;
  content: string;
}

/** Returns the list of language codes that have a translation for the article. */
export async function fetchArticleTranslationLanguages(slug: string): Promise<string[]> {
  const res = await authedFetch(`/articles/${encodeURIComponent(slug)}/translations`);
  if (!res || !res.ok) return [];
  const json = (await res.json()) as { languages?: string[] };
  return json.languages ?? [];
}

/** Fetches the translated title, summary, and content for a specific language. */
export async function fetchArticleTranslation(slug: string, lang: string): Promise<ArticleTranslation | null> {
  const res = await authedFetch(`/articles/${encodeURIComponent(slug)}/translations/${encodeURIComponent(lang)}`);
  if (!res || !res.ok) return null;
  return (await res.json()) as ArticleTranslation;
}
