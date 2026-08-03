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
import { createClient } from "@supabase/supabase-js";
import multer from "multer";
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

const VALID_TIPOS = new Set(["Tinto","Branco","Rosé","Espumante","Espumoso"]);

// ── Multer (memory, 10 MB) ────────────────────────────────────────────────────
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ── POST /wines/import ────────────────────────────────────────────────────────
router.post(
  "/wines/import",
  upload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    const adminId = await requireAdmin(req, res);
    if (!adminId) return;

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
      const tipo = VALID_TIPOS.has(row[COL.TIPO] ?? "") ? row[COL.TIPO] : null;

      const winePayload = {
        nome,
        produtor,
        safra,
        regiao:         row[COL.REGIAO]     || null,
        pais:           row[COL.PAIS]       || null,
        tipo,
        teor_alcoolico: row[COL.TEOR]       || null,
        importador:     row[COL.IMPORTADOR]  || null,
        preco_real:     parsePrice(row[COL.PRECO_REAL] ?? ""),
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
  const q           = ((req.query.q            as string) ?? "").trim();
  const tipo        = (req.query.tipo           as string) ?? "";
  const pais        = (req.query.pais           as string) ?? "";
  const importador  = (req.query.importador     as string) ?? "";
  const source      = (req.query.source         as string) ?? "";
  const notaMin     = req.query.nota_min ? parseInt(req.query.nota_min as string, 10) : null;
  const notaMax     = req.query.nota_max ? parseInt(req.query.nota_max as string, 10) : null;
  const safra       = req.query.safra ? parseInt(req.query.safra as string, 10) : null;
  const page        = Math.max(1, parseInt((req.query.page      as string) ?? "1",  10));
  const pageSize    = Math.min(50, Math.max(1, parseInt((req.query.page_size as string) ?? "20", 10)));
  const offset      = (page - 1) * pageSize;

  let query = supabaseAdmin
    .from("wines")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(offset, offset + pageSize - 1);

  if (q) query = query.or(`nome.ilike.%${q}%,produtor.ilike.%${q}%,importador.ilike.%${q}%,pais.ilike.%${q}%,regiao.ilike.%${q}%`);
  if (tipo)       query = query.eq("tipo", tipo);
  if (pais)       query = query.ilike("pais", `%${pais}%`);
  if (importador) query = query.ilike("importador", `%${importador}%`);
  if (safra)      query = query.eq("safra", safra);

  // nota_min / nota_max / source filters require a wine_ids subquery
  if (notaMin !== null || notaMax !== null || source) {
    let rvQuery = supabaseAdmin
      .from("wine_reviews")
      .select("wine_id");
    if (notaMin !== null) rvQuery = rvQuery.gte("nota", notaMin);
    if (notaMax !== null) rvQuery = rvQuery.lte("nota", notaMax);
    if (source)           rvQuery = rvQuery.eq("source", source);
    const { data: rvRows } = await rvQuery;
    const ids = [...new Set((rvRows ?? []).map((r: { wine_id: string }) => r.wine_id))];
    if (!ids.length) {
      const emptyFacets = { paises: [], tipos: [], importadores: [], sources: [] };
      res.json({ wines: [], total: 0, page, page_size: pageSize, facets: emptyFacets });
      return;
    }
    query = query.in("id", ids);
  }

  const { data: wines, count, error } = await query;

  if (error) {
    logger.error({ error }, "GET /wines: query error");
    res.status(500).json({ error: error.message });
    return;
  }

  const wineIds = (wines ?? []).map((w: { id: string }) => w.id);

  // Fetch scores for the current page only
  let scores: RawReview[] = [];
  if (wineIds.length) {
    const { data: rvData } = await supabaseAdmin
      .from("wine_reviews")
      .select("wine_id, source, is_official, nota")
      .in("wine_id", wineIds);
    scores = (rvData ?? []) as RawReview[];
  }

  const winesWithScores = (wines ?? []).map((w: { id: string }) => ({
    ...w,
    scores: buildScores(scores, w.id),
  }));

  // Facets (distinct values for filters)
  const [paisRes, tipoRes, importadorRes, sourceRes] = await Promise.all([
    supabaseAdmin.from("wines").select("pais").neq("pais", null).order("pais"),
    supabaseAdmin.from("wines").select("tipo").neq("tipo", null).order("tipo"),
    supabaseAdmin.from("wines").select("importador").neq("importador", null).order("importador"),
    supabaseAdmin.from("wine_reviews").select("source").eq("is_official", true).order("source"),
  ]);

  const unique = <T extends Record<string, unknown>>(rows: T[] | null, key: keyof T) =>
    [...new Set((rows ?? []).map((r) => r[key] as string).filter(Boolean))];

  res.json({
    wines: winesWithScores,
    total:     count ?? 0,
    page,
    page_size: pageSize,
    facets: {
      paises:       unique(paisRes.data,       "pais"),
      tipos:        unique(tipoRes.data,       "tipo"),
      importadores: unique(importadorRes.data, "importador"),
      sources:      unique(sourceRes.data,     "source"),
    },
  });
});

// ── POST /wines — create a single wine (any authenticated user) ───────────────
// Uses supabaseAdmin so RLS is bypassed — no admin role required.
// If a wine with the same EAN already exists, returns it with already_exists:true
// instead of creating a duplicate. The identity uniqueness (nome+produtor+safra)
// is also handled gracefully via the DB unique index.
router.post("/wines", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  const body = req.body as {
    nome?: string; produtor?: string; safra?: string | number;
    regiao?: string; pais?: string; tipo?: string;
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
      teor_alcoolico: body.teor_alcoolico?.trim() || null,
      importador:     body.importador?.trim()     || null,
      preco_real:     preco,
      ean,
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

  res.json({ wine: wineRes.data, reviews: reviewsRes.data ?? [] });
});

// ── POST /wines/:id/reviews ───────────────────────────────────────────────────
router.post("/wines/:id/reviews", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUser(req, res);
  if (!userId) return;

  const { id: wineId } = req.params;
  const { nota, resenha } = req.body as { nota?: number; resenha?: string };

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

  const source = profile?.full_name ?? profile?.username ?? "Usuário";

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
      wine_id:     wineId,
      reviewer_id: userId,
      source,
      is_official: false,
      nota:        Number(nota),
      resenha:     resenha?.trim() || null,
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
