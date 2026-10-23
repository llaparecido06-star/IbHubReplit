/**
 * wines.ts — Wine Hub API
 *
 * POST   /wines/import                Admin-only multipart TSV/CSV import
 * GET    /wines                       Public paginated listing with filters + embedded scores
 * POST   /wines                       Authenticated — create a single wine (EAN dedup)
 * GET    /wines/by-ean/:ean           Public — lookup wine by EAN barcode
 * GET    /wines/reviews/me            Authenticated — wines the current user reviewed
 * GET    /wines/:id                   Public full wine detail + all reviews
 * POST   /wines/:id/reviews           Authenticated — upsert the caller's review
 * DELETE /wines/:id/reviews/me        Authenticated — remove the caller's review
 */

import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import multer from "multer";
import { authorizedMultipart, multipartLimits } from "../lib/multipartSecurity.js";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

// ── Auth helpers ──────────────────────────────────────────────────────────────

async function resolveUser(req: Request, res: Response): Promise<string | null> {
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!token) { res.status(401).json({ error: "Autenticação necessária." }); return null; }
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) { res.status(401).json({ error: "Token inválido." }); return null; }
  return data.user.id;
}

async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await resolveUser(req, res);
  if (!userId) return null;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle() as { data: { is_admin: boolean } | null };
  if (!profile?.is_admin) {
    res.status(403).json({ error: "Acesso de administrador necessário." });
    return null;
  }
  return userId;
}

// ── Pure utilities (imported from wineUtils for testability) ──────────────────
import {
  parseTsvCsv,
  parsePrice,
  parseDateBR,
  buildScores as _buildScores,
  type RawReview,
  type ScoreEntry,
} from "../utils/wineUtils.js";

// Column order from Revista Adega export
const COL = {
  NOME:       0,
  PRODUTOR:   1,
  SAFRA:      2,
  REGIAO:     3,
  PAIS:       4,
  DEGUSTATION:5,
  LINK:       6,
  NOTA:       7,
  RESENHA:    8,
  TEOR:       9,
  TIPO:       10,
  IMPORTADOR: 11,
  PRECO_REAL: 12,
};

const VALID_TIPOS = new Set(["Vinho","Espumante","Champagne"]);
const VALID_CORS  = new Set(["Tinto","Branco","Rosé"]);

// ── Multer (memory, 10 MB) ────────────────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: multipartLimits(10 * 1024 * 1024) });

// ── GET /wines/import/history — Admin: list official import sources with counts ──
router.get(
  "/wines/import/history",
  async (req: Request, res: Response): Promise<void> => {
    const adminId = await requireAdmin(req, res);
    if (!adminId) return;

    const { data, error } = await supabaseAdmin
      .from("wine_reviews")
      .select("source, wine_id, created_at")
      .eq("is_official", true)
      .order("created_at", { ascending: false });

    if (error) { res.status(500).json({ error: error.message }); return; }

    // Group by source
    const map = new Map<string, { source: string; review_count: number; wine_ids: Set<string>; latest: string }>();
    for (const row of (data ?? []) as { source: string; wine_id: string; created_at: string }[]) {
      if (!map.has(row.source)) {
        map.set(row.source, { source: row.source, review_count: 0, wine_ids: new Set(), latest: row.created_at });
      }
      const entry = map.get(row.source)!;
      entry.review_count++;
      entry.wine_ids.add(row.wine_id);
      if (row.created_at > entry.latest) entry.latest = row.created_at;
    }

    const history = [...map.values()]
      .sort((a, b) => b.latest.localeCompare(a.latest))
      .map(({ source, review_count, wine_ids, latest }) => ({
        source,
        review_count,
        wine_count: wine_ids.size,
        latest,
      }));

    res.json({ history });
  },
);

// ── DELETE /wines/import — Admin: remove all official reviews for a source + orphan wines ──
router.delete(
  "/wines/import",
  async (req: Request, res: Response): Promise<void> => {
    const adminId = await requireAdmin(req, res);
    if (!adminId) return;

    const source = ((req.body as { source?: string }).source ?? "").trim();
    if (!source) {
      res.status(400).json({ error: "Campo 'source' obrigatório." });
      return;
    }

    // 1. Delete official reviews for this source
    const { data: deletedReviews, error: rvErr } = await supabaseAdmin
      .from("wine_reviews")
      .delete()
      .eq("source", source)
      .eq("is_official", true)
      .select("wine_id");

    if (rvErr) {
      res.status(500).json({ error: rvErr.message });
      return;
    }

    const reviews_deleted = deletedReviews?.length ?? 0;

    // 2. Delete wines that no longer have ANY review (official or community)
    const { data: allReviews } = await supabaseAdmin
      .from("wine_reviews")
      .select("wine_id");

    const wineIdsWithReviews = new Set((allReviews ?? []).map((r: { wine_id: string }) => r.wine_id));

    // Collect wine IDs that were linked to the deleted source and now have no other reviews
    const orphanIds = [...new Set((deletedReviews ?? []).map((r: { wine_id: string }) => r.wine_id))]
      .filter((id) => !wineIdsWithReviews.has(id));

    let wines_deleted = 0;
    if (orphanIds.length) {
      const { error: wineErr } = await supabaseAdmin
        .from("wines")
        .delete()
        .in("id", orphanIds);
      if (!wineErr) wines_deleted = orphanIds.length;
    }

    logger.info({ source, reviews_deleted, wines_deleted }, "wines/import DELETE: complete");
    res.json({ reviews_deleted, wines_deleted });
  },
);

// ── POST /wines/import ────────────────────────────────────────────────────────
router.post(
  "/wines/import",
  authorizedMultipart(requireAdmin, upload.single("file")),
  async (req: Request, res: Response): Promise<void> => {
    const adminId = res.locals.multipartActorId as string;

    if (!req.file) {
      res.status(400).json({ error: "Arquivo TSV/CSV não enviado (campo: file)." });
      return;
    }

    const source = ((req.body as { source?: string }).source ?? "Revista Adega").trim();
    const text = req.file.buffer.toString("utf-8");
    const rows = parseTsvCsv(text);

    if (rows.length < 2) {
      res.status(422).json({ error: "Arquivo vazio ou sem linhas de dados." });
      return;
    }

    // Skip header row (first row)
    const dataRows = rows.slice(1);

    let wines_inserted = 0;
    let wines_updated = 0;
    let reviews_inserted = 0;
    let skipped = 0;

    for (const row of dataRows) {
      const nome = row[COL.NOME] ?? "";
      const produtor = row[COL.PRODUTOR] ?? "";
      const notaRaw = row[COL.NOTA] ?? "";
      const nota = parseInt(notaRaw, 10);

      if (!nome || !produtor || isNaN(nota)) {
        skipped++;
        continue;
      }

      const safraRaw = row[COL.SAFRA]?.trim();
      const safra: number | null = safraRaw ? (isNaN(parseInt(safraRaw, 10)) ? null : parseInt(safraRaw, 10)) : null;
      // Map legacy Revista Adega tipo values → new schema (tipo + cor)
      const rawTipo = (row[COL.TIPO] ?? "").trim();
      let wineType: string | null = null;
      let wineCor:  string | null = null;
      if (VALID_CORS.has(rawTipo)) {
        wineType = "Vinho"; wineCor = rawTipo;
      } else if (rawTipo === "Espumante" || rawTipo === "Espumoso") {
        wineType = "Espumante";
      } else if (rawTipo === "Champagne") {
        wineType = "Champagne";
      }

      const winePayload = {
        nome,
        produtor,
        safra,
        regiao:           row[COL.REGIAO]     || null,
        pais:             row[COL.PAIS]       || null,
        tipo:             wineType,
        cor:              wineCor,
        teor_alcoolico:   row[COL.TEOR]       || null,
        importador:       row[COL.IMPORTADOR]  || null,
        preco_real:       parsePrice(row[COL.PRECO_REAL] ?? ""),
        is_admin_upload:  true,
      };

      // Null-safe wine lookup: COALESCE(safra, -1) makes the functional unique index
      // treat all null-safra wines as distinct from each other only when nome+produtor differ.
      // We must do SELECT → UPDATE/INSERT instead of upsert because PostgREST cannot
      // resolve functional index expressions as onConflict targets.
      let existingWineQuery = supabaseAdmin
        .from("wines")
        .select("id")
        .eq("nome", nome)
        .eq("produtor", produtor);
      if (safra === null) {
        existingWineQuery = existingWineQuery.is("safra", null);
      } else {
        existingWineQuery = existingWineQuery.eq("safra", safra);
      }
      const { data: existingWine } = await existingWineQuery.maybeSingle();

      let wineId: string;

      if (existingWine) {
        const { error: updateErr } = await supabaseAdmin
          .from("wines")
          .update(winePayload)
          .eq("id", existingWine.id);
        if (updateErr) {
          logger.warn({ updateErr, nome, produtor }, "wines/import: failed to update wine");
          skipped++;
          continue;
        }
        wineId = existingWine.id;
        wines_updated++;
      } else {
        const { data: newWine, error: insertErr } = await supabaseAdmin
          .from("wines")
          .insert(winePayload)
          .select("id")
          .single();
        if (insertErr || !newWine) {
          logger.warn({ insertErr, nome, produtor }, "wines/import: failed to insert wine");
          skipped++;
          continue;
        }
        wineId = newWine.id;
        wines_inserted++;
      }

      // Insert or replace official review.
      // The partial unique index wine_reviews_official_wine_source_unique enforces
      // (wine_id, source) uniqueness for is_official=true rows at DB level, but
      // PostgREST cannot use partial indexes as ON CONFLICT targets. We therefore
      // use DELETE + INSERT — idempotent and simple: re-importing the same TSV
      // replaces existing official reviews with fresh data, never creates duplicates.
      await supabaseAdmin
        .from("wine_reviews")
        .delete()
        .eq("wine_id", wineId)
        .eq("source", source)
        .eq("is_official", true);

      const { error: reviewErr } = await supabaseAdmin.from("wine_reviews").insert({
        wine_id:      wineId,
        source,
        is_official:  true,
        source_url:   row[COL.LINK]       || null,
        nota,
        resenha:      row[COL.RESENHA]    || null,
        reviewer_id:  null,
        tasting_date: parseDateBR(row[COL.DEGUSTATION] ?? ""),
      });

      if (reviewErr) {
        logger.warn({ reviewErr, nome }, "wines/import: failed to insert review");
      } else {
        reviews_inserted++;
      }
    }

    logger.info({ source, wines_inserted, wines_updated, reviews_inserted, skipped }, "wines/import: complete");
    res.json({ wines_inserted, wines_updated, reviews_inserted, skipped });
  },
);

// Re-export for internal use with the local alias
const buildScores = _buildScores;

// ── GET /wines ────────────────────────────────────────────────────────────────
router.get("/wines", async (req: Request, res: Response): Promise<void> => {
  const q          = ((req.query.q           as string) ?? "").trim();
  const tipo       = (req.query.tipo          as string) ?? "";
  const cor        = (req.query.cor           as string) ?? "";
  const pais       = (req.query.pais          as string) ?? "";
  const importador = (req.query.importador    as string) ?? "";
  const source     = (req.query.source        as string) ?? "";
  const notaMin    = req.query.nota_min  ? parseInt(req.query.nota_min  as string, 10)    : null;
  const notaMax    = req.query.nota_max  ? parseInt(req.query.nota_max  as string, 10)    : null;
  const precoMin   = req.query.preco_min ? parseFloat(req.query.preco_min as string) : null;
  const precoMax   = req.query.preco_max ? parseFloat(req.query.preco_max as string) : null;
  const safra      = req.query.safra ? parseInt(req.query.safra as string, 10) : null;
  const page       = Math.max(1, parseInt((req.query.page      as string) ?? "1",  10));
  const pageSize   = Math.min(50, Math.max(1, parseInt((req.query.page_size as string) ?? "20", 10)));
  const sort       = ((req.query.sort as string) ?? "recent").trim(); // "recent"|"score"|"reviews"|"price_asc"|"price_desc"
  const offset     = (page - 1) * pageSize;

  const emptyFacets = { paises: [], tipos: [], importadores: [], sources: [] };

  // ── Helper: apply text + field filters to any Supabase query ────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function applyFilters<T extends Record<string, any>>(q_: string, base: T): T {
    let qb = base;
    if (q_) qb = qb.or(`nome.ilike.%${q_}%,produtor.ilike.%${q_}%,importador.ilike.%${q_}%,pais.ilike.%${q_}%,regiao.ilike.%${q_}%,denominacao.ilike.%${q_}%,ean.ilike.%${q_}%,uva.ilike.%${q_}%,harmonizacao.ilike.%${q_}%,amadurecimento.ilike.%${q_}%`);
    if (tipo)       qb = qb.eq("tipo", tipo);
    if (cor)        qb = qb.eq("cor", cor);
    if (pais)       qb = qb.ilike("pais", `%${pais}%`);
    if (importador) qb = qb.ilike("importador", `%${importador}%`);
    if (safra)      qb = qb.eq("safra", safra);
    if (precoMin != null) qb = qb.gte("preco_real", precoMin);
    if (precoMax != null) qb = qb.lte("preco_real", precoMax);
    return qb;
  }

  // ── Facets (always run against full catalogue, before any early-return) ────────
  const [paisRes, tipoRes, corRes, importadorRes, sourceRes] = await Promise.all([
    supabaseAdmin.from("wines").select("pais").neq("pais", null).order("pais"),
    supabaseAdmin.from("wines").select("tipo").neq("tipo", null).order("tipo"),
    supabaseAdmin.from("wines").select("cor").neq("cor", null).order("cor"),
    supabaseAdmin.from("wines").select("importador").neq("importador", null).order("importador"),
    supabaseAdmin.from("wine_reviews").select("source").eq("is_official", true).order("source"),
  ]);
  const unique = <T extends Record<string, unknown>>(rows: T[] | null, key: keyof T) =>
    [...new Set((rows ?? []).map((r) => r[key] as string).filter(Boolean))];
  const facets = {
    paises:       unique(paisRes.data,       "pais"),
    tipos:        unique(tipoRes.data,       "tipo"),
    cores:        unique(corRes.data,        "cor"),
    importadores: unique(importadorRes.data, "importador"),
    sources:      unique(sourceRes.data,     "source"),
  };

  // ── Resolve source / nota filter → allowlist of wine IDs ────────────────────
  // source filter only applies to official reviews (consistent with facets dropdown)
  let sourceFilterIds: string[] | null = null;
  if (notaMin !== null || notaMax !== null || source) {
    let rvQ = supabaseAdmin
      .from("wine_reviews")
      .select("wine_id")
      .eq("is_official", true);
    if (notaMin !== null) rvQ = rvQ.gte("nota", notaMin);
    if (notaMax !== null) rvQ = rvQ.lte("nota", notaMax);
    if (source)           rvQ = rvQ.eq("source", source);
    const { data: rvRows } = await rvQ;
    sourceFilterIds = [...new Set((rvRows ?? []).map((r: { wine_id: string }) => r.wine_id))];
    if (!sourceFilterIds.length) {
      // Return real facets so the filter dropdowns stay populated
      res.json({ wines: [], total: 0, page, page_size: pageSize, facets });
      return;
    }
  }

  // ── Fast paths: "recent" / "price_asc" / "price_desc" ──────────────────────
  if (sort === "price_asc" || sort === "price_desc") {
    const asc = sort === "price_asc";
    let query = applyFilters(q,
      supabaseAdmin.from("wines").select("*", { count: "exact" })
        .not("preco_real", "is", null)
        .order("preco_real", { ascending: asc })
        .range(offset, offset + pageSize - 1),
    );
    if (sourceFilterIds) query = query.in("id", sourceFilterIds);
    const { data: wines, count, error } = await query;
    if (error) { logger.error({ error }, "GET /wines price sort error"); res.status(500).json({ error: error.message }); return; }
    const wineIds = (wines ?? []).map((w: { id: string }) => w.id);
    let pageScores: RawReview[] = [];
    if (wineIds.length) {
      const { data: rvData } = await supabaseAdmin.from("wine_reviews").select("wine_id, source, is_official, nota").in("wine_id", wineIds);
      pageScores = (rvData ?? []) as RawReview[];
    }
    res.json({
      wines: (wines ?? []).map((w: { id: string }) => ({ ...w, scores: buildScores(pageScores, w.id) })),
      total: count ?? 0, page, page_size: pageSize, facets,
    });
    return;
  }

  if (sort === "recent") {
    let query = applyFilters(q,
      supabaseAdmin.from("wines").select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(offset, offset + pageSize - 1),
    );
    if (sourceFilterIds) query = query.in("id", sourceFilterIds);

    const { data: wines, count, error } = await query;
    if (error) { logger.error({ error }, "GET /wines: query error"); res.status(500).json({ error: error.message }); return; }

    const wineIds = (wines ?? []).map((w: { id: string }) => w.id);
    let pageScores: RawReview[] = [];
    if (wineIds.length) {
      const { data: rvData } = await supabaseAdmin.from("wine_reviews").select("wine_id, source, is_official, nota").in("wine_id", wineIds);
      pageScores = (rvData ?? []) as RawReview[];
    }
    res.json({
      wines: (wines ?? []).map((w: { id: string }) => ({ ...w, scores: buildScores(pageScores, w.id) })),
      total: count ?? 0, page, page_size: pageSize, facets,
    });
    return;
  }

  // ── Sort path: "score" | "reviews" — global sort across all matching wines ───
  // Step 1: fetch all matching wine IDs (no pagination)
  let idsQ = applyFilters(q, supabaseAdmin.from("wines").select("id"));
  if (sourceFilterIds) idsQ = idsQ.in("id", sourceFilterIds);
  const { data: allWineRows, error: idsErr } = await idsQ;
  if (idsErr) { logger.error({ idsErr }, "GET /wines: ids query error"); res.status(500).json({ error: idsErr.message }); return; }

  const allIds = (allWineRows ?? []).map((w: { id: string }) => w.id);
  const total = allIds.length;

  if (!total) {
    res.json({ wines: [], total: 0, page, page_size: pageSize, facets });
    return;
  }

  // Step 2: fetch scores for all matching wines
  // .in() with >200 UUIDs exceeds PostgREST's URL limit — chunk to stay safe
  const CHUNK = 200;
  const scoreChunks = await Promise.all(
    Array.from({ length: Math.ceil(allIds.length / CHUNK) }, (_, i) =>
      supabaseAdmin
        .from("wine_reviews")
        .select("wine_id, is_official, nota, source")
        .in("wine_id", allIds.slice(i * CHUNK, (i + 1) * CHUNK)),
    ),
  );
  const allScores = scoreChunks.flatMap((r) => (r.data ?? []) as RawReview[]);

  // Step 3: build sort key per wine and sort IDs
  const sortMap = new Map<string, { topScore: number; count: number }>();
  for (const id of allIds) sortMap.set(id, { topScore: 0, count: 0 });
  for (const r of allScores) {
    const entry = sortMap.get(r.wine_id);
    if (!entry) continue;
    entry.count++;
    if (r.is_official && (r.nota ?? 0) > entry.topScore) entry.topScore = r.nota ?? 0;
  }
  const sortedIds = [...allIds].sort((a, b) => {
    const ae = sortMap.get(a)!;
    const be = sortMap.get(b)!;
    if (sort === "score")   return be.topScore - ae.topScore || be.count - ae.count;
    /* reviews */           return be.count - ae.count || be.topScore - ae.topScore;
  });

  // Step 4: paginate
  const pageIds = sortedIds.slice(offset, offset + pageSize);
  if (!pageIds.length) {
    res.json({ wines: [], total, page, page_size: pageSize, facets });
    return;
  }

  // Step 5: fetch wine rows for this page and restore sorted order
  const { data: wineRows, error: wineErr } = await supabaseAdmin.from("wines").select("*").in("id", pageIds);
  if (wineErr) { logger.error({ wineErr }, "GET /wines: page fetch error"); res.status(500).json({ error: wineErr.message }); return; }

  const wineMap = new Map((wineRows ?? []).map((w: { id: string }) => [w.id, w]));
  const pageScores = allScores.filter((r) => pageIds.includes(r.wine_id));
  const winesWithScores = pageIds
    .map((id) => wineMap.get(id))
    .filter(Boolean)
    .map((w) => ({ ...(w as object), scores: buildScores(pageScores, (w as { id: string }).id) }));

  res.json({ wines: winesWithScores, total, page, page_size: pageSize, facets });
});

// ── POST /wines — create a single wine ───────────────────────────────────────
// Uses supabaseAdmin so RLS is bypassed — open to any authenticated user.
// Admin-created wines are flagged with is_admin_upload=true (counts as official).
// If a wine with the same EAN already exists, returns it with already_exists:true
// instead of creating a duplicate. The identity uniqueness (nome+produtor+safra)
// is also handled gracefully via the DB unique index.
router.post("/wines", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  // Determine if the creator is an admin (for is_admin_upload flag)
  const { data: creatorProfile } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle() as { data: { is_admin: boolean } | null };
  const isAdminCreator = creatorProfile?.is_admin === true;

  const body = req.body as {
    nome?: string; produtor?: string; safra?: string | number;
    regiao?: string; pais?: string; tipo?: string; cor?: string; uva?: string;
    denominacao?: string; amadurecimento?: string;
    barrica?: boolean | string; barrica_meses?: number | string; barrica_tipo?: string;
    nivel_doçura?: string; potencial_guarda?: string; temperatura_servico?: string; harmonizacao?: string;
    teor_alcoolico?: string; importador?: string;
    preco_real?: string | number; ean?: string;
  };

  const nome    = body.nome?.trim() ?? "";
  const produtor = body.produtor?.trim() ?? "";
  if (!nome || !produtor) {
    res.status(400).json({ error: "nome e produtor são obrigatórios." });
    return;
  }

  const ean = body.ean?.trim() || null;

  // Check EAN uniqueness before insert
  if (ean) {
    const { data: byEan } = await supabaseAdmin
      .from("wines").select("*").eq("ean", ean).maybeSingle();
    if (byEan) {
      res.json({ wine: { ...byEan, scores: [] }, already_exists: true });
      return;
    }
  }

  const safraRaw = body.safra != null ? String(body.safra).trim() : "";
  const safra    = safraRaw ? (parseInt(safraRaw, 10) || null) : null;
  const tipo     = VALID_TIPOS.has(body.tipo ?? "") ? body.tipo! : null;
  const preco    = body.preco_real != null
    ? parseFloat(String(body.preco_real).replace(",", ".")) || null
    : null;

  const { data: wine, error } = await supabaseAdmin
    .from("wines")
    .insert({
      nome,
      produtor,
      safra,
      regiao:         body.regiao?.trim()        || null,
      pais:           body.pais?.trim()           || null,
      tipo,
      cor:                 VALID_CORS.has(body.cor ?? "") ? body.cor! : null,
      uva:                 body.uva?.trim()                || null,
      denominacao:         body.denominacao?.trim()        || null,
      amadurecimento:      body.amadurecimento?.trim()     || null,
      barrica:             body.barrica === true || body.barrica === "true" || false,
      barrica_meses:       body.barrica_meses ? parseInt(String(body.barrica_meses), 10) || null : null,
      barrica_tipo:        body.barrica_tipo?.trim()       || null,
      nivel_doçura:        body.nivel_doçura?.trim()       || null,
      potencial_guarda:    body.potencial_guarda?.trim()   || null,
      temperatura_servico: body.temperatura_servico?.trim()|| null,
      harmonizacao:        body.harmonizacao?.trim()       || null,
      teor_alcoolico:      body.teor_alcoolico?.trim()     || null,
      importador:          body.importador?.trim()         || null,
      preco_real:          preco,
      ean,
      is_admin_upload:     isAdminCreator,
    })
    .select("*")
    .single();

  if (error) {
    // Unique constraint violation — wine already exists
    if (error.code === "23505") {
      // Try to find it by EAN first, then by identity key
      const existing = ean
        ? (await supabaseAdmin.from("wines").select("*").eq("ean", ean).maybeSingle()).data
        : (await supabaseAdmin.from("wines").select("*")
            .eq("nome", nome).eq("produtor", produtor).maybeSingle()).data;
      if (existing) {
        res.json({ wine: { ...existing, scores: [] }, already_exists: true });
        return;
      }
    }
    logger.error({ error, nome, produtor }, "POST /wines: insert error");
    res.status(500).json({ error: "Erro ao criar vinho." });
    return;
  }

  logger.info({ wineId: wine.id, nome, userId }, "POST /wines: created");
  res.status(201).json({ wine: { ...wine, scores: [] }, already_exists: false });
});

// ── GET /wines/by-ean/:ean — must come BEFORE /wines/:id ─────────────────────
router.get("/wines/by-ean/:ean", async (req: Request, res: Response): Promise<void> => {
  const { ean } = req.params;
  if (!ean) { res.status(400).json({ error: "EAN obrigatório." }); return; }

  const { data, error } = await supabaseAdmin
    .from("wines").select("*").eq("ean", ean).maybeSingle();

  if (error) { res.status(500).json({ error: error.message }); return; }
  if (!data)  { res.status(404).json({ error: "Vinho não encontrado." }); return; }

  res.json({ wine: { ...data, scores: [] } });
});

// ── GET /wines/reviews/me — must come BEFORE /wines/:id ──────────────────────
router.get("/wines/reviews/me", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  const { data, error } = await supabaseAdmin
    .from("wine_reviews")
    .select(`
      id, nota, resenha, tasting_date, created_at,
      wine:wines ( id, nome, produtor, safra, pais, tipo )
    `)
    .eq("reviewer_id", userId)
    .eq("is_official", false)
    .order("created_at", { ascending: false });

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ reviews: data ?? [] });
});

// ── GET /wines/:id ────────────────────────────────────────────────────────────
router.get("/wines/:id", async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;

  const [wineRes, reviewsRes] = await Promise.all([
    supabaseAdmin.from("wines").select("*").eq("id", id).maybeSingle(),
    supabaseAdmin
      .from("wine_reviews")
      .select(`
        id, source, is_official, source_url, nota, resenha, tasting_date, created_at,
        reviewer_id,
        reviewer:profiles ( id, full_name, username, avatar_url )
      `)
      .eq("wine_id", id)
      .order("is_official", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  if (wineRes.error || !wineRes.data) {
    res.status(404).json({ error: "Vinho não encontrado." });
    return;
  }

  // Build scores from the fetched reviews so the detail page has the same
  // shape as the list endpoint (wine.scores is always an array, never undefined).
  const reviewsData = reviewsRes.data ?? [];
  const rawForScores: RawReview[] = reviewsData.map((r: any) => ({
    wine_id: id as string,
    source: r.source as string,
    is_official: r.is_official as boolean,
    nota: r.nota as number,
  }));
  const scores = buildScores(rawForScores, id as string);

  res.json({ wine: { ...wineRes.data, scores }, reviews: reviewsData });
});

// ── POST /wines/:id/reviews ───────────────────────────────────────────────────
router.post("/wines/:id/reviews", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  const { id: wineId } = req.params;
  const { nota, resenha, source_name, corpo, acidez, taninos, potencial_evolucao } =
    req.body as { nota?: number; resenha?: string; source_name?: string; corpo?: string; acidez?: string; taninos?: string; potencial_evolucao?: string };

  if (nota === undefined || isNaN(Number(nota)) || nota < 0 || nota > 100) {
    res.status(400).json({ error: "nota deve ser um número entre 0 e 100." });
    return;
  }

  // Fetch user profile for source label + reviewer shape in response
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("full_name, username, avatar_url")
    .eq("id", userId)
    .maybeSingle() as { data: { full_name: string | null; username: string | null; avatar_url: string | null } | null };

  const source = source_name?.trim() || profile?.full_name || profile?.username || "Usuário";

  // The partial unique index on (wine_id, reviewer_id) WHERE reviewer_id IS NOT NULL
  // cannot be used as a PostgREST onConflict target. Use DELETE + INSERT instead —
  // idempotent and reliable: replaces any existing review from this user for this wine.
  await supabaseAdmin
    .from("wine_reviews")
    .delete()
    .eq("wine_id", wineId)
    .eq("reviewer_id", userId);

  const { data, error } = await supabaseAdmin
    .from("wine_reviews")
    .insert({
      wine_id:            wineId,
      reviewer_id:        userId,
      source,
      is_official:        false,
      nota:               Number(nota),
      resenha:            resenha?.trim()             || null,
      corpo:              corpo?.trim()               || null,
      acidez:             acidez?.trim()              || null,
      taninos:            taninos?.trim()             || null,
      potencial_evolucao: potencial_evolucao?.trim()  || null,
    })
    .select()
    .single();

  if (error) {
    logger.error({ error, wineId, userId }, "POST /wines/:id/reviews: insert error");
    res.status(500).json({ error: error.message });
    return;
  }

  // Return the same hydrated shape as GET /wines/:id so clients can update local state
  // without a full reload. The `reviewer_id` field is also included as a stable identity key.
  const hydratedReview = {
    ...data,
    reviewer: {
      id:         userId,
      full_name:  profile?.full_name ?? null,
      username:   profile?.username ?? null,
      avatar_url: profile?.avatar_url ?? null,
    },
  };

  res.json({ review: hydratedReview });
});

// ── DELETE /wines/:id/reviews/me ──────────────────────────────────────────────
router.delete("/wines/:id/reviews/me", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  const { id: wineId } = req.params;

  const { error } = await supabaseAdmin
    .from("wine_reviews")
    .delete()
    .eq("wine_id", wineId)
    .eq("reviewer_id", userId);

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ success: true });
});

export default router;
