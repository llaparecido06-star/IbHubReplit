/**
 * Server-side rendering shim for `/app/artigos/:slug`.
 *
 * Link unfurlers (WhatsApp, Telegram, Twitter/X, LinkedIn, iMessage, Slack)
 * request share URLs without running JavaScript, so they only see the default
 * OpenGraph tags in `index.html`. This route fetches the article once on the
 * server, injects per-article `og:` / `twitter:` tags into the same SPA shell,
 * and serves it. Real users still get the React app hydrating exactly as before.
 */

import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { logger } from "../lib/logger.js";
import { providerTimeoutSignal } from "../lib/providerTimeouts.js";
import { getCanonicalWebBaseUrl } from "../lib/canonicalUrl.js";
import { escapeHtmlAttr, injectPostMeta, type PostMeta } from "../lib/postShareMeta.js";

const router: IRouter = Router();

const supabaseUrl = process.env["EXPO_PUBLIC_SUPABASE_URL"];
const supabaseServiceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

const supabaseAdmin = supabaseUrl && supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

const FALLBACK_IMAGE = "https://www.ibhub.com.br/opengraph.jpg";
const SITE_NAME = "ibhub — Rede do Vinho";
const SLUG_RE = /^[\w-]{1,220}$/;

function truncate(str: string, max: number): string {
  return str.length <= max ? str : str.slice(0, max - 1) + "…";
}

// ─── index.html shell loader ────────────────────────────────────────────────
// (Same pattern as postShare.ts — cached in production, live-fetched in dev.)
let cachedShell: string | null = null;

async function loadIndexHtmlShell(): Promise<string> {
  if (process.env["NODE_ENV"] === "production" && cachedShell) {
    return cachedShell;
  }
  const builtPath = path.resolve(process.cwd(), "artifacts/web/dist/public/index.html");
  try {
    const html = await fs.readFile(builtPath, "utf-8");
    if (process.env["NODE_ENV"] === "production") cachedShell = html;
    return html;
  } catch {
    const port = process.env["WEB_DEV_PORT"] ?? "22333";
    const res = await fetch(`http://localhost:${port}/`, {
      headers: { Accept: "text/html" },
      signal: providerTimeoutSignal("internalRender"),
    });
    if (!res.ok) throw new Error(`Failed to load web index.html (status ${res.status})`);
    return await res.text();
  }
}

function fallbackHtml(meta: PostMeta): string {
  const t = escapeHtmlAttr(meta.title);
  const d = escapeHtmlAttr(meta.description);
  const i = escapeHtmlAttr(meta.image);
  const u = escapeHtmlAttr(meta.url);
  return `<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${t}</title>
    <meta name="description" content="${d}" />
    <link rel="canonical" href="${u}" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="${u}" />
    <meta property="og:title" content="${t}" />
    <meta property="og:description" content="${d}" />
    <meta property="og:image" content="${i}" />
    <meta property="og:locale" content="pt_BR" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${t}" />
    <meta name="twitter:description" content="${d}" />
    <meta name="twitter:image" content="${i}" />
  </head>
  <body>
    <p>${t}</p>
    <p><a href="https://www.ibhub.com.br/">Abrir ibhub</a></p>
  </body>
</html>`;
}

// ─── Data fetching ───────────────────────────────────────────────────────────

interface ArticleRow {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  cover_url: string | null;
  published_at: string | null;
}

async function fetchArticleForShare(slug: string): Promise<ArticleRow | null> {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin
    .from("articles")
    .select("id, slug, title, summary, cover_url, published_at")
    .eq("slug", slug)
    .not("published_at", "is", null)   // drafts stay invisible
    .maybeSingle();
  if (error || !data) return null;
  return data as ArticleRow;
}

/** Extract primary language code from an Accept-Language header. Returns
 *  one of "en" | "es" | "fr" | "it" if the browser prefers that language,
 *  otherwise null (fall back to the master PT article). */
function parsePreferredLang(acceptLang: string | undefined): string | null {
  if (!acceptLang) return null;
  // "en-US,en;q=0.9,pt-BR;q=0.8" → ["en-US", "en", "pt-BR", ...]
  const primary = acceptLang.split(",")[0]?.split(";")[0]?.trim();
  if (!primary) return null;
  const lang = primary.toLowerCase().split("-")[0];
  return ["en", "es", "fr", "it"].includes(lang) ? lang : null;
}

/** Fetch the translated title+summary for a given article+language, if it exists. */
async function fetchTranslationForShare(
  articleId: string, lang: string,
): Promise<{ title: string; summary: string | null } | null> {
  if (!supabaseAdmin) return null;
  const { data } = await supabaseAdmin
    .from("article_translations")
    .select("title, summary")
    .eq("article_id", articleId)
    .eq("language", lang)
    .maybeSingle();
  return data as { title: string; summary: string | null } | null;
}

function buildArticleMeta(article: ArticleRow, baseUrl: string): PostMeta {
  const url = `${baseUrl.replace(/\/+$/, "")}/app/artigos/${article.slug}`;
  const title = truncate(`${article.title} | ${SITE_NAME}`, 200);
  const description = truncate(
    article.summary?.trim() || "Artigo sobre o mercado de vinhos na rede ibhub.",
    280,
  );
  const image = article.cover_url || FALLBACK_IMAGE;
  return { title, description, image, url };
}

// ─── Route ───────────────────────────────────────────────────────────────────

router.get("/artigo/:slug", async (req: Request, res: Response): Promise<void> => {
  const rawSlug = req.params["slug"];
  const slug = typeof rawSlug === "string" ? rawSlug : Array.isArray(rawSlug) ? rawSlug[0] : undefined;

  res.set("Content-Type", "text/html; charset=utf-8");
  // Short shared cache: unfurlers cache previews, but allow quick refresh
  // when the cover or title is updated (5 min client, 15 min CDN).
  res.set("Cache-Control", "public, max-age=300, s-maxage=900");

  if (!slug || !SLUG_RE.test(slug)) {
    try { res.status(404).send(await loadIndexHtmlShell()); } catch { res.status(404).type("text/plain").send("Not found"); }
    return;
  }

  const baseUrl = getCanonicalWebBaseUrl();

  let article: ArticleRow | null = null;
  try {
    article = await fetchArticleForShare(slug);
  } catch (e) {
    logger.warn({ err: e, slug }, "article-share: failed to load article");
  }

  let shell: string | null = null;
  try {
    shell = await loadIndexHtmlShell();
  } catch (e) {
    logger.warn({ err: e }, "article-share: failed to load index.html shell");
  }

  if (!article) {
    // Unknown slug or unpublished draft: serve the SPA shell so React renders
    // its own "not found" state for real users.
    if (shell) { res.status(200).send(shell); } else { res.status(503).type("text/plain").send("Service unavailable"); }
    return;
  }

  // Try to serve OG tags in the bot's preferred language when a translation exists.
  let { title, summary } = article;
  const preferredLang = parsePreferredLang(req.headers["accept-language"] as string | undefined);
  if (preferredLang) {
    try {
      const trans = await fetchTranslationForShare(article.id, preferredLang);
      if (trans) { title = trans.title; summary = trans.summary; }
    } catch {/* fall back to master language */}
  }

  const meta = buildArticleMeta({ ...article, title, summary }, baseUrl);

  if (!shell) {
    res.status(200).send(fallbackHtml(meta));
    return;
  }

  res.status(200).send(injectPostMeta(shell, meta));
});

export default router;
