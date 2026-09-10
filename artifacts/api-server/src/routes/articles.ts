import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import OpenAI from "openai";
import { PROVIDER_TIMEOUTS_MS } from "../lib/providerTimeouts.js";
import { requireAdminPermission, resolveUserId, resolveUserIdOptional } from "../lib/planCheck.js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/* ─── Helpers ──────────────────────────────────────────────────────────── */

/** Local admin gate (mirrors routes/admin.ts): returns the admin's user id or null. */
async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return null;
  }
  const token = authHeader.slice(7);
  const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(token);
  if (userError || !userData?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  const userId = userData.user.id;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .or(`id.eq.${userId},user_id.eq.${userId}`)
    .limit(1)
    .maybeSingle();
  if (!profile || !(profile as { is_admin: boolean }).is_admin) {
    res.status(403).json({ error: "Admin access required" });
    return null;
  }
  return userId;
}

async function requireArticlesAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await resolveUserId(req, res);
  if (!userId || !(await requireAdminPermission(req, res, userId, "admin.articles"))) return null;
  return userId;
}

export interface ArticleAuthor {
  id: string;
  name: string | null;
  avatar_url: string | null;
  is_company: boolean;
  company_page_id: string | null;
}

const ARTICLE_COLS =
  "id, slug, title, summary, content, cover_url, tags, read_time_minutes, views_count, is_featured, author_id, company_page_id, published_at, created_at, updated_at";

const LIST_COLS =
  "id, slug, title, summary, cover_url, tags, read_time_minutes, views_count, is_featured, author_id, company_page_id, published_at, created_at";

/** Resolve profile row handling the auth.uid <-> profiles.id/user_id aliasing. */
async function fetchProfileByAuthId(uid: string): Promise<{ id: string; user_id?: string | null; full_name: string | null; avatar_url: string | null; is_admin?: boolean; can_post_articles?: boolean } | null> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id, user_id, full_name, avatar_url, is_admin, can_post_articles")
    .or(`id.eq.${uid},user_id.eq.${uid}`)
    .limit(1)
    .maybeSingle();
  return (data as any) ?? null;
}

/** Attach author display info (person or company) to a list of article rows. */
async function attachAuthors(rows: any[]): Promise<any[]> {
  if (!rows.length) return rows;
  const companyIds = [...new Set(rows.filter(r => r.company_page_id).map(r => r.company_page_id as string))];
  const userIds = [...new Set(rows.filter(r => !r.company_page_id).map(r => r.author_id as string))];

  const [companiesRes, profilesRes] = await Promise.all([
    companyIds.length
      ? supabaseAdmin.from("company_pages").select("id, name, avatar_url").in("id", companyIds)
      : Promise.resolve({ data: [] as any[] }),
    userIds.length
      ? supabaseAdmin.from("profiles").select("id, user_id, full_name, avatar_url").or(userIds.map(id => `id.eq.${id},user_id.eq.${id}`).join(","))
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const cMap = new Map(((companiesRes.data ?? []) as any[]).map(c => [c.id, c]));
  const pMap = new Map<string, any>();
  for (const p of (profilesRes.data ?? []) as any[]) {
    pMap.set(p.id, p);
    if (p.user_id) pMap.set(p.user_id, p);
  }

  return rows.map(r => {
    let author: ArticleAuthor;
    if (r.company_page_id && cMap.has(r.company_page_id)) {
      const c = cMap.get(r.company_page_id);
      author = { id: c.id, name: c.name, avatar_url: c.avatar_url, is_company: true, company_page_id: c.id };
    } else {
      const p = pMap.get(r.author_id);
      author = { id: p?.id ?? r.author_id, name: p?.full_name ?? null, avatar_url: p?.avatar_url ?? null, is_company: false, company_page_id: null };
    }
    return { ...r, author };
  });
}

/** Generate a unique slug from a pt-BR title. */
async function generateSlug(title: string, excludeId?: string): Promise<string> {
  const base = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80) || "artigo";

  let slug = base;
  for (let i = 2; i < 100; i++) {
    let q = supabaseAdmin.from("articles").select("id").eq("slug", slug).limit(1);
    if (excludeId) q = q.neq("id", excludeId);
    const { data } = await q.maybeSingle();
    if (!data) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

/** Only allow covers that live in our public article-covers bucket. */
function isValidCoverUrl(url: unknown): url is string {
  if (typeof url !== "string" || !url) return false;
  return url.startsWith(`${supabaseUrl}/storage/v1/object/public/article-covers/`);
}

function readTimeMinutes(html: string): number {
  const words = html.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

interface PublishIdentity {
  kind: "person" | "company";
  company_page_id: string | null;
  name: string | null;
  avatar_url: string | null;
}

/** Compute the identities (person and/or companies) the user may publish as. */
async function getPublishIdentities(uid: string): Promise<{ isAdmin: boolean; identities: PublishIdentity[] }> {
  const profile = await fetchProfileByAuthId(uid);
  const isAdmin = !!profile?.is_admin;
  const identities: PublishIdentity[] = [];

  if (isAdmin || profile?.can_post_articles) {
    identities.push({ kind: "person", company_page_id: null, name: profile?.full_name ?? null, avatar_url: profile?.avatar_url ?? null });
  }

  // Companies owned by the user with can_post_articles
  const ids = [uid, profile?.id, profile?.user_id].filter(Boolean) as string[];
  const uniq = [...new Set(ids)];
  const { data: owned } = await supabaseAdmin
    .from("company_pages")
    .select("id, name, avatar_url")
    .in("owner_id", uniq)
    .eq("can_post_articles", true);
  for (const c of (owned ?? []) as any[]) {
    identities.push({ kind: "company", company_page_id: c.id, name: c.name, avatar_url: c.avatar_url });
  }

  // Companies where user is admin member with can_post_articles
  const { data: member } = await supabaseAdmin
    .from("company_page_admins")
    .select("company_id, company_pages!inner(id, name, avatar_url, can_post_articles)")
    .in("user_id", uniq)
    .eq("company_pages.can_post_articles", true);
  for (const m of (member ?? []) as any[]) {
    const c = m.company_pages;
    if (c && !identities.some(i => i.company_page_id === c.id)) {
      identities.push({ kind: "company", company_page_id: c.id, name: c.name, avatar_url: c.avatar_url });
    }
  }

  return { isAdmin, identities };
}

/* ─── Public listing & search ──────────────────────────────────────────── */

/**
 * GET /articles?q=&tag=&limit=&offset=
 * Published articles (all users). Search matches title, summary or author name.
 */
router.get("/articles", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  const tag = (req.query.tag as string | undefined)?.trim() ?? "";
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
  const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

  let query = supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false });

  if (tag) query = query.contains("tags", [tag]);

  if (q) {
    // Author-name matching: find matching profiles/companies first
    const [pRes, cRes] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, user_id").ilike("full_name", `%${q}%`).limit(50),
      supabaseAdmin.from("company_pages").select("id").ilike("name", `%${q}%`).limit(50),
    ]);
    const authorIds = new Set<string>();
    for (const p of (pRes.data ?? []) as any[]) { authorIds.add(p.id); if (p.user_id) authorIds.add(p.user_id); }
    const companyIds = ((cRes.data ?? []) as any[]).map(c => c.id);

    const esc = q.replace(/[%_,()]/g, "");
    const ors = [`title.ilike.%${esc}%`, `summary.ilike.%${esc}%`];
    if (authorIds.size) ors.push(`author_id.in.(${[...authorIds].join(",")})`);
    if (companyIds.length) ors.push(`company_page_id.in.(${companyIds.join(",")})`);
    query = query.or(ors.join(","));
  }

  const { data, error } = await query.range(offset, offset + limit - 1);
  if (error) { res.status(500).json({ error: error.message }); return; }

  res.json({ articles: await attachAuthors(data ?? []) });
});

/** GET /articles/featured — the single featured published article (or null). */
router.get("/articles/featured", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .eq("is_featured", true)
    .not("published_at", "is", null)
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }

  const rows = data ? await attachAuthors([data]) : [];
  res.json({ article: rows[0] ?? null });
});

/** GET /articles/my-identities — identities the user can publish as. */
router.get("/articles/my-identities", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  const { isAdmin, identities } = await getPublishIdentities(userId);
  res.json({ is_admin: isAdmin, identities, can_publish: identities.length > 0 });
});

/** GET /articles/mine — all articles (drafts + published) of the caller. */
router.get("/articles/mine", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const profile = await fetchProfileByAuthId(userId);
  const ids = [...new Set([userId, profile?.id, profile?.user_id].filter(Boolean))] as string[];

  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .in("author_id", ids)
    .order("created_at", { ascending: false });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ articles: await attachAuthors(data ?? []) });
});

/**
 * GET /articles/by-author/:userId?limit=&exclude=
 * Published articles of a given user (profile id or auth id). Used by
 * public-profile tab and "Mais deste autor".
 */
router.get("/articles/by-author/:userId", async (req: Request, res: Response): Promise<void> => {
  const callerId = await resolveUserId(req, res);
  if (!callerId) return;

  const target = String(req.params.userId);
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
  const exclude = (req.query.exclude as string | undefined)?.trim();

  const profile = await fetchProfileByAuthId(target);
  const ids = [...new Set([target, profile?.id, profile?.user_id].filter(Boolean))] as string[];

  let query = supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .in("author_id", ids)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (exclude) query = query.neq("slug", exclude);

  const { data, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ articles: await attachAuthors(data ?? []) });
});

/** GET /search/articles?q=&limit= — global search (published only). */
router.get("/search/articles", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);
  if (!q) { res.json({ articles: [] }); return; }

  const esc = q.replace(/[%_,()]/g, "");
  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .not("published_at", "is", null)
    .or(`title.ilike.%${esc}%,summary.ilike.%${esc}%`)
    .order("published_at", { ascending: false })
    .limit(limit);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ articles: await attachAuthors(data ?? []) });
});

/* ─── Detail & views ───────────────────────────────────────────────────── */

/** GET /articles/:slug — full article. Publicly readable when published; drafts only visible to their author. */
router.get("/articles/:slug", async (req: Request, res: Response): Promise<void> => {
  // Optional auth — unauthenticated visitors can read published articles (content
  // gate is handled on the frontend). Drafts remain hidden to non-authors.
  const userId = await resolveUserIdOptional(req);

  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(ARTICLE_COLS)
    .eq("slug", req.params.slug)
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data) { res.status(404).json({ error: "Artigo não encontrado" }); return; }

  let isAuthor = false;
  let isAdmin  = false;
  if (userId) {
    const profile = await fetchProfileByAuthId(userId);
    const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
    isAuthor = myIds.has((data as any).author_id);
    const { data: adminRow } = await supabaseAdmin
      .from("profiles").select("is_admin").or(`id.eq.${userId},user_id.eq.${userId}`).limit(1).maybeSingle();
    isAdmin = !!(adminRow as any)?.is_admin;
  }

  if (!(data as any).published_at && !isAuthor && !isAdmin) {
    res.status(404).json({ error: "Artigo não encontrado" });
    return;
  }

  const [row] = await attachAuthors([data]);
  res.json({ article: row, is_author: isAuthor });
});

/** POST /articles/:slug/view — increment views (not for the author, deduplicated per user/day in DB). */
router.post("/articles/:slug/view", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { data } = await supabaseAdmin
    .from("articles")
    .select("id, author_id")
    .eq("slug", req.params.slug)
    .not("published_at", "is", null)
    .maybeSingle();
  if (!data) { res.status(404).json({ error: "Artigo não encontrado" }); return; }

  const profile = await fetchProfileByAuthId(userId);
  const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
  if (myIds.has((data as any).author_id)) { res.json({ counted: false }); return; }

  // DB-backed deduplication: one view per user per article per day (survives server restarts).
  // record_article_view inserts into article_views (ON CONFLICT DO NOTHING) and increments
  // articles.views_count only when a new row is inserted.
  const { data: counted, error } = await supabaseAdmin.rpc("record_article_view", {
    p_article_id: (data as any).id,
    p_viewer_id: userId,
  });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ counted: !!counted });
});

/* ─── Authoring ────────────────────────────────────────────────────────── */

/**
 * POST /articles
 * Body: { title, summary?, content, cover_url?, tags?, company_page_id?, publish? }
 * company_page_id null → publish as person (requires personal permission or admin).
 */
router.post("/articles", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { title, summary, content, cover_url, tags, company_page_id, publish } = req.body as {
    title?: string; summary?: string; content?: string; cover_url?: string | null;
    tags?: string[]; company_page_id?: string | null; publish?: boolean;
  };

  if (!title?.trim() || !content?.trim()) {
    res.status(400).json({ error: "title e content são obrigatórios" });
    return;
  }

  const { identities } = await getPublishIdentities(userId);
  if (!identities.length) {
    res.status(403).json({ error: "Você não tem permissão para publicar artigos." });
    return;
  }
  const wantedCompany = company_page_id ?? null;
  const identity = identities.find(i => (i.company_page_id ?? null) === wantedCompany);
  if (!identity) {
    res.status(403).json({ error: "Você não tem permissão para publicar com esta identidade." });
    return;
  }

  if (cover_url != null && cover_url !== "" && !isValidCoverUrl(cover_url)) {
    res.status(400).json({ error: "cover_url inválida: use o upload de capa do ibhub." });
    return;
  }

  const slug = await generateSlug(title.trim());
  let data: any = null;
  let error: any = null;
  // Retry on slug uniqueness collision (race condition between generateSlug and INSERT).
  for (let attempt = 0; attempt < 3; attempt++) {
    const slugToUse = attempt === 0 ? slug : await generateSlug(title.trim());
    const result = await supabaseAdmin
      .from("articles")
      .insert({
        slug: slugToUse,
        title: title.trim(),
        summary: summary?.trim() || null,
        content,
        cover_url: isValidCoverUrl(cover_url) ? cover_url : null,
        tags: Array.isArray(tags) ? tags.map(t => String(t).trim()).filter(Boolean).slice(0, 10) : [],
        read_time_minutes: readTimeMinutes(content),
        author_id: userId,
        company_page_id: wantedCompany,
        published_at: publish ? new Date().toISOString() : null,
      })
      .select(ARTICLE_COLS)
      .single();
    data = result.data;
    error = result.error;
    // 23505 = unique_violation (slug collision) — retry with a new slug
    if (!error || (error as any).code !== "23505") break;
  }
  if (error) { res.status(500).json({ error: error.message }); return; }

  const [row] = await attachAuthors([data]);
  res.status(201).json({ article: row });
});

/**
 * PATCH /articles/:id
 * Body: any of { title, summary, content, cover_url, tags, company_page_id, publish (bool → publish/unpublish) }
 * Only the author or an admin may edit.
 */
router.patch("/articles/:id", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { data: existing } = await supabaseAdmin
    .from("articles").select("id, author_id, company_page_id, title, content, published_at").eq("id", req.params.id).maybeSingle();
  if (!existing) { res.status(404).json({ error: "Artigo não encontrado" }); return; }

  const profile = await fetchProfileByAuthId(userId);
  const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
  const isAuthor = myIds.has((existing as any).author_id);
  const isAdmin = !!profile?.is_admin;
  if (!isAuthor && !isAdmin) { res.status(403).json({ error: "Sem permissão" }); return; }

  const { title, summary, content, cover_url, tags, company_page_id, publish } = req.body as Record<string, unknown>;

  // Revocation check: non-admin authors must STILL be entitled to the article's
  // resulting identity (existing or patched) to edit/publish it.
  if (!isAdmin) {
    const resultingCompany = company_page_id !== undefined
      ? ((company_page_id as string | null) ?? null)
      : ((existing as any).company_page_id ?? null);
    const { identities } = await getPublishIdentities(userId);
    if (!identities.some(i => (i.company_page_id ?? null) === resultingCompany)) {
      res.status(403).json({ error: "Sua permissão de publicação foi revogada ou não cobre esta identidade." });
      return;
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (typeof title === "string" && title.trim() && title.trim() !== (existing as any).title) {
    patch.title = title.trim();
    patch.slug = await generateSlug(title.trim(), String(req.params.id));
  }
  if (typeof summary === "string") patch.summary = summary.trim() || null;
  if (typeof content === "string" && content.trim()) {
    patch.content = content;
    patch.read_time_minutes = readTimeMinutes(content);
  }
  if (cover_url !== undefined) {
    if (cover_url != null && cover_url !== "" && !isValidCoverUrl(cover_url)) {
      res.status(400).json({ error: "cover_url inválida: use o upload de capa do ibhub." });
      return;
    }
    patch.cover_url = isValidCoverUrl(cover_url) ? cover_url : null;
  }
  if (Array.isArray(tags)) patch.tags = tags.map(t => String(t).trim()).filter(Boolean).slice(0, 10);
  if (company_page_id !== undefined) {
    // Identity changes are only allowed for the actual author (admin non-authors must not
    // reattribute an article to an arbitrary company — that would be impersonation).
    if (!isAuthor) {
      res.status(403).json({ error: "Apenas o autor pode alterar a identidade do artigo." });
      return;
    }
    // Entitlement to this identity was already verified above (revocation check).
    patch.company_page_id = (company_page_id as string | null) ?? null;
  }
  if (typeof publish === "boolean") {
    patch.published_at = publish
      ? ((existing as any).published_at ?? new Date().toISOString())
      : null;
    if (!publish) patch.is_featured = false;
  }

  const { data, error } = await supabaseAdmin
    .from("articles").update(patch).eq("id", req.params.id).select(ARTICLE_COLS).single();
  if (error) { res.status(500).json({ error: error.message }); return; }

  const [row] = await attachAuthors([data]);
  res.json({ article: row });
});

/** DELETE /articles/:id — author or admin only. */
router.delete("/articles/:id", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { data: existing } = await supabaseAdmin
    .from("articles").select("id, author_id").eq("id", req.params.id).maybeSingle();
  if (!existing) { res.status(404).json({ error: "Artigo não encontrado" }); return; }

  const profile = await fetchProfileByAuthId(userId);
  const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
  if (!myIds.has((existing as any).author_id) && !profile?.is_admin) {
    res.status(403).json({ error: "Sem permissão" });
    return;
  }

  const { error } = await supabaseAdmin.from("articles").delete().eq("id", req.params.id);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

/* ─── Admin ────────────────────────────────────────────────────────────── */

/** GET /admin/articles-access/companies?q= */
router.get("/admin/articles-access/companies", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  let query = supabaseAdmin
    .from("company_pages")
    .select("id, name, avatar_url, can_post_articles, created_at")
    .order("name", { ascending: true });
  if (q) query = query.ilike("name", `%${q}%`);

  const { data, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ companies: data ?? [] });
});

/** PATCH /admin/articles-access/companies/:id  Body: { can_post_articles } */
router.patch("/admin/articles-access/companies/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const value = !!(req.body as { can_post_articles?: boolean }).can_post_articles;
  const { data, error } = await supabaseAdmin
    .from("company_pages")
    .update({ can_post_articles: value })
    .eq("id", req.params.id)
    .select("id, name, can_post_articles")
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data) { res.status(404).json({ error: "Empresa não encontrada" }); return; }
  res.json(data);
});

/** GET /admin/articles-access/users?q= */
router.get("/admin/articles-access/users", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  let query = supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, avatar_url, can_post_articles")
    .not("username", "ilike", "campanha_%")
    .not("full_name", "ilike", "[Campanha]%")
    .order("can_post_articles", { ascending: false })
    .order("full_name", { ascending: true })
    .limit(150);
  if (q) query = query.or(`full_name.ilike.%${q}%,username.ilike.%${q}%`);

  const { data, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ users: data ?? [] });
});

/** PATCH /admin/articles-access/users/:id  Body: { can_post_articles } */
router.patch("/admin/articles-access/users/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const value = !!(req.body as { can_post_articles?: boolean }).can_post_articles;
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .update({ can_post_articles: value })
    .eq("id", req.params.id)
    .select("id, full_name, can_post_articles")
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data) { res.status(404).json({ error: "Usuário não encontrado" }); return; }
  res.json(data);
});

/** GET /admin/articles — every article (drafts included). */
router.get("/admin/articles", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const { data, error } = await supabaseAdmin
    .from("articles")
    .select(LIST_COLS)
    .order("created_at", { ascending: false });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ articles: await attachAuthors(data ?? []) });
});

/** PATCH /admin/articles/:id/featured  Body: { is_featured } */
router.patch("/admin/articles/:id/featured", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const value = !!(req.body as { is_featured?: boolean }).is_featured;

  // Validate target article exists (and is published when featuring).
  const { data: target } = await supabaseAdmin
    .from("articles")
    .select("id, published_at, is_featured")
    .eq("id", req.params.id)
    .maybeSingle();
  if (!target) { res.status(404).json({ error: "Artigo não encontrado" }); return; }
  if (value && !(target as any).published_at) {
    res.status(400).json({ error: "Apenas artigos publicados podem ser destacados." });
    return;
  }

  // Only after validating the target: clear existing featured (partial unique index allows one).
  if (value) {
    await supabaseAdmin
      .from("articles")
      .update({ is_featured: false })
      .eq("is_featured", true)
      .neq("id", req.params.id);
  }

  const { data, error } = await supabaseAdmin
    .from("articles")
    .update({ is_featured: value })
    .eq("id", req.params.id)
    .select("id, is_featured")
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data);
});

/** PATCH /admin/articles/:id/publish  Body: { publish } */
router.patch("/admin/articles/:id/publish", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const publish = !!(req.body as { publish?: boolean }).publish;
  const patch: Record<string, unknown> = publish
    ? { published_at: new Date().toISOString() }
    : { published_at: null, is_featured: false };

  const { data, error } = await supabaseAdmin
    .from("articles")
    .update(patch)
    .eq("id", req.params.id)
    .select("id, published_at")
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data) { res.status(404).json({ error: "Artigo não encontrado" }); return; }
  res.json(data);
});

/** DELETE /admin/articles/:id */
router.delete("/admin/articles/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireArticlesAdmin(req, res);
  if (!adminId) return;

  const { error } = await supabaseAdmin.from("articles").delete().eq("id", req.params.id);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

/* ─── Article translations ─────────────────────────────────────────────────
 * PT is always the master stored in articles; translations for EN/ES/FR/IT
 * live in article_translations. The API server uses service-role so it
 * bypasses RLS — author checks are enforced in-route.
 * ─────────────────────────────────────────────────────────────────────────── */

const SUPPORTED_TRANS_LANGS = ["en", "es", "fr", "it"] as const;
type TransLang = typeof SUPPORTED_TRANS_LANGS[number];
const LANG_NAMES: Record<TransLang, string> = {
  en: "English", es: "Español", fr: "Français", it: "Italiano",
};

/** Resolve article + assert caller is the author (or admin). Returns article row or null. */
async function resolveArticleForTranslation(
  slug: string, userId: string, res: Response,
): Promise<{ id: string; author_id: string; title: string; summary: string | null; content: string } | null> {
  const { data: article } = await supabaseAdmin
    .from("articles")
    .select("id, author_id, title, summary, content, published_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!article) { res.status(404).json({ error: "Artigo não encontrado" }); return null; }

  const profile = await fetchProfileByAuthId(userId);
  const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
  if (!myIds.has((article as any).author_id)) {
    const { data: adminRow } = await supabaseAdmin
      .from("profiles").select("is_admin").or(`id.eq.${userId},user_id.eq.${userId}`).limit(1).maybeSingle();
    if (!(adminRow as any)?.is_admin) {
      res.status(403).json({ error: "Somente o autor pode gerenciar traduções" });
      return null;
    }
  }
  return article as any;
}

/** Shared guard: resolve article by slug + enforce draft visibility.
 *  Published articles are public. Drafts are only visible to their author or an admin.
 *  Returns the article row on success, or responds with 404 and returns null. */
async function resolveArticleForRead(
  slug: string, req: Request, res: Response,
): Promise<{ id: string; author_id: string; published_at: string | null } | null> {
  const { data: article } = await supabaseAdmin
    .from("articles")
    .select("id, author_id, published_at")
    .eq("slug", slug)
    .maybeSingle();
  if (!article) { res.status(404).json({ error: "Artigo não encontrado" }); return null; }

  // If published, anyone may read.
  if ((article as any).published_at) return article as any;

  // Draft: require the caller to be the author or an admin.
  const userId = await resolveUserIdOptional(req);
  if (userId) {
    const profile = await fetchProfileByAuthId(userId);
    const myIds = new Set([userId, profile?.id, profile?.user_id].filter(Boolean));
    if (myIds.has((article as any).author_id)) return article as any;
    const { data: adminRow } = await supabaseAdmin
      .from("profiles").select("is_admin").or(`id.eq.${userId},user_id.eq.${userId}`).limit(1).maybeSingle();
    if ((adminRow as any)?.is_admin) return article as any;
  }

  // Not authorised to see this draft — respond as if it doesn't exist.
  res.status(404).json({ error: "Artigo não encontrado" }); return null;
}

/** GET /articles/:slug/translations → { languages: string[] } */
router.get("/articles/:slug/translations", async (req: Request, res: Response): Promise<void> => {
  const slug = String(req.params.slug);
  const article = await resolveArticleForRead(slug, req, res);
  if (!article) return;
  const { data } = await supabaseAdmin
    .from("article_translations").select("language").eq("article_id", article.id);
  res.json({ languages: (data ?? []).map((r: any) => r.language) });
});

/** GET /articles/:slug/translations/:lang → ArticleTranslation */
router.get("/articles/:slug/translations/:lang", async (req: Request, res: Response): Promise<void> => {
  const slug = String(req.params.slug);
  const article = await resolveArticleForRead(slug, req, res);
  if (!article) return;
  const { data } = await supabaseAdmin
    .from("article_translations").select("language, title, summary, content")
    .eq("article_id", article.id).eq("language", req.params.lang).maybeSingle();
  if (!data) { res.status(404).json({ error: "Tradução não encontrada" }); return; }
  res.json(data);
});

/** PUT /articles/:slug/translations/:lang — upsert (author only) */
router.put("/articles/:slug/translations/:lang", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  const lang = req.params.lang as TransLang;
  if (!SUPPORTED_TRANS_LANGS.includes(lang)) { res.status(400).json({ error: "Idioma não suportado" }); return; }

  const article = await resolveArticleForTranslation(String(req.params.slug), userId, res);
  if (!article) return;

  const { title, summary, content } = req.body as Record<string, string>;
  if (!title?.trim() || !content?.trim()) {
    res.status(400).json({ error: "Título e conteúdo são obrigatórios" }); return;
  }

  const { data, error } = await supabaseAdmin
    .from("article_translations")
    .upsert(
      { article_id: article.id, language: lang, title: title.trim(), summary: summary?.trim() ?? null, content, updated_at: new Date().toISOString() },
      { onConflict: "article_id,language" },
    )
    .select("language, title, summary, content")
    .maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json(data);
});

/** DELETE /articles/:slug/translations/:lang (author only) */
router.delete("/articles/:slug/translations/:lang", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const article = await resolveArticleForTranslation(String(req.params.slug), userId, res);
  if (!article) return;

  const { error } = await supabaseAdmin
    .from("article_translations").delete().eq("article_id", article.id).eq("language", req.params.lang);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

/** POST /articles/:slug/translations/:lang/ai-translate — AI translation (author only) */
router.post("/articles/:slug/translations/:lang/ai-translate", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  const lang = req.params.lang as TransLang;
  if (!SUPPORTED_TRANS_LANGS.includes(lang)) { res.status(400).json({ error: "Idioma não suportado" }); return; }

  const article = await resolveArticleForTranslation(String(req.params.slug), userId, res);
  if (!article) return;

  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  if (!apiKey || !baseURL) { res.status(503).json({ error: "Serviço de IA não configurado" }); return; }

  const openai = new OpenAI({ apiKey, baseURL, timeout: PROVIDER_TIMEOUTS_MS.openAi });
  const langName = LANG_NAMES[lang];

  let completion;
  try {
    completion = await openai.chat.completions.create({
      model: "gpt-5.6-luna",
      max_completion_tokens: 8192,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `You are a professional translator specializing in wine industry content. Translate the article from Brazilian Portuguese to ${langName}. Return a JSON object with exactly these keys: "title" (string), "summary" (string or null), "content" (string). The "content" field contains HTML — preserve every HTML tag exactly as-is and translate only visible text nodes. Keep wine names, brand names, proper nouns, and numbers unchanged. If summary is null or empty, return null for "summary".`,
        },
        {
          role: "user",
          content: JSON.stringify({ title: article.title, summary: article.summary, content: article.content }),
        },
      ],
    });
  } catch (e: any) {
    res.status(502).json({ error: `Erro na IA: ${e?.message ?? "desconhecido"}` }); return;
  }

  let translated: { title?: string; summary?: string | null; content?: string };
  try {
    translated = JSON.parse(completion.choices[0]?.message?.content ?? "{}");
  } catch {
    res.status(500).json({ error: "Resposta inválida da IA" }); return;
  }

  res.json({
    title: translated.title ?? article.title,
    summary: translated.summary ?? null,
    content: translated.content ?? article.content,
  });
});

export default router;
