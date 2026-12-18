import { Router, type IRouter, type Request, type Response } from "express";
import { getGuestProgram, refreshGuestWalletIfPresent, IndividualGuestError } from "../lib/individualGuest.js";
import { consumeCorporateCredit, selectedCorporateAccess } from "../lib/corporateAccess.js";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { resolveUserId } from "../lib/planCheck.js";
import { sendPushToUser } from "../lib/pushUtils.js";
import { logger } from "../lib/logger.js";
import { applyPlanChangeToAllCredits } from "../lib/creditUtils.js";
import { readBuscadorCatalog } from "../lib/buscadorCatalogPages.js";
import OpenAI from "openai";
import { PROVIDER_TIMEOUTS_MS } from "../lib/providerTimeouts.js";
import { MARKET_AI_OPENAI_MODEL } from "../lib/marketAiModels.js";

// Lazy singleton — prioriza OPENAI_API_KEY direto; cai para integração Replit se ausente
let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (!_openai) {
    const directKey = process.env.OPENAI_API_KEY;
    const integKey  = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    const apiKey    = directKey ?? integKey;
    if (!apiKey) throw new Error("OpenAI API key não configurada (defina OPENAI_API_KEY nos secrets)");
    // Usa o proxy Replit apenas quando não há chave direta
    const baseURL = directKey ? undefined : process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
    _openai = new OpenAI({ apiKey, timeout: PROVIDER_TIMEOUTS_MS.openAi, ...(baseURL ? { baseURL } : {}) });
  }
  return _openai;
}

const router: IRouter = Router();

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const CREDITS_FALLBACK: Record<string, number> = {
  gratuito:     0,
  free:         0,
  profissional: 3,
  basico:       3,
  premium:      3,
  empresa:      10,
  empresas:     10,
  business:     10,
  executivo:    25,
  exclusive:    25,
};

/**
 * Compute the ISO date string (YYYY-MM-DD) for the start of the current
 * billing period, anchored to the user's subscription renewal day.
 *
 * @param billingDay  Day-of-month when the subscription renews (1–31).
 *                    NULL or undefined → defaults to 1 (free users, 1st of month).
 *
 * Example: billingDay=15, today=June 20 → "2026-06-15"
 *          billingDay=15, today=June 10 → "2026-05-15"
 *          billingDay=31, today=March 5 → "2026-02-28" (clamped to Feb)
 */
function currentPeriodStart(billingDay?: number | null): string {
  const now      = new Date();
  const todayDay = now.getUTCDate();
  const anchor   = billingDay && billingDay >= 1 && billingDay <= 31 ? billingDay : 1;
  const year     = now.getUTCFullYear();
  const month    = now.getUTCMonth(); // 0-indexed

  if (todayDay >= anchor) {
    // Period started this month on the anchor day
    const daysInMonth  = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const effectiveDay = Math.min(anchor, daysInMonth);
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(effectiveDay).padStart(2, "0")}`;
  } else {
    // Period started last month on the anchor day
    const prevMonth    = month === 0 ? 11 : month - 1;
    const prevYear     = month === 0 ? year - 1 : year;
    const daysInPrev   = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();
    const effectiveDay = Math.min(anchor, daysInPrev);
    return `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-${String(effectiveDay).padStart(2, "0")}`;
  }
}

async function getPlanCredits(userId: string): Promise<number> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan")
    .eq("id", userId)
    .single();

  const planId = (profile?.plan as string | null)?.toLowerCase() ?? "free";

  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("ai_search_credits")
    .eq("id", planId)
    .maybeSingle();

  if (planRow && typeof planRow.ai_search_credits === "number") {
    return planRow.ai_search_credits;
  }

  return CREDITS_FALLBACK[planId] ?? 0;
}

async function legacyGetOrCreateCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  period_start: string;
}> {
  // Fetch billing_day and existing credit row in parallel
  const [billingDayRes, creditsRes] = await Promise.all([
    supabaseAdmin.from("profiles").select("billing_day").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("ai_search_credits").select("credits_remaining, credits_total, period_start").eq("user_id", userId).single(),
  ]);
  const billingDay = (billingDayRes.data as { billing_day: number | null } | null)?.billing_day ?? null;
  const period = currentPeriodStart(billingDay);
  const existing = creditsRes.data;

  if (!existing) {
    const total = await getPlanCredits(userId);
    await supabaseAdmin.from("ai_search_credits").insert({
      user_id: userId,
      credits_remaining: total,
      credits_total: total,
      period_start: period,
    });
    return { credits_remaining: total, credits_total: total, period_start: period };
  }

  if (existing.period_start < period) {
    const total = await getPlanCredits(userId);
    // Preserve any one-time purchased credits that weren't spent in the previous period.
    // One-time credits sit above credits_total; they must survive the monthly reset.
    const oneTimeCarryover = Math.max(0, existing.credits_remaining - existing.credits_total);
    const newRemaining = total + oneTimeCarryover;
    await supabaseAdmin
      .from("ai_search_credits")
      .update({ credits_remaining: newRemaining, credits_total: total, period_start: period, updated_at: new Date().toISOString() })
      .eq("user_id", userId);

    // Notify the user that their AI credits have been renewed for the new period
    if (total > 0) {
      void sendPushToUser({
        userId,
        title: "✨ Créditos de IA renovados!",
        body: `Você tem ${total} crédito${total === 1 ? "" : "s"} disponíve${total === 1 ? "l" : "is"} este mês na busca inteligente de vinhos.`,
        data: { type: "credits_renewed", deepLink: "/(tabs)/mercado" },
      }).catch((err) => logger.error({ err, userId }, "wine import: failed to enqueue push"));
    }

    return { credits_remaining: newRemaining, credits_total: total, period_start: period };
  }

  return existing as { credits_remaining: number; credits_total: number; period_start: string };
}

async function getOrCreateCredits(userId: string): Promise<{
  credits_remaining: number;
  credits_total: number;
  period_start: string;
}> {
  void legacyGetOrCreateCredits;
  const synchronized = await applyPlanChangeToAllCredits(userId);
  return {
    credits_remaining: synchronized.search_remaining,
    credits_total: synchronized.search_total,
    period_start: synchronized.search_period_start,
  };
}

const EXTRACT_SYSTEM_PROMPT = `Você é um assistente especializado em extrair nomes de marcas de vinho de consultas de usuários para um banco de dados profissional da indústria vinícola brasileira.

Sua ÚNICA função é identificar e normalizar o nome da marca de vinho que o usuário está buscando.

REGRAS ESTRITAS:
1. Se o usuário digitou um nome de marca (mesmo com erros ortográficos, abreviações ou variações), retorne APENAS o nome normalizado da marca. Exemplos:
   - "chandon" → "Chandon"
   - "vuve clicot" → "Veuve Clicquot"
   - "moet" → "Moët & Chandon"
   - "penfolds bin 389" → "Penfolds"
   - "santa carolina cabernet" → "Santa Carolina"

2. Se a consulta NÃO for sobre uma marca específica (ex: perguntas sobre distribuidores, países, regiões, tipos de vinho, preços, ou qualquer outra coisa que não seja identificar uma marca), retorne exatamente: FORA_DO_ESCOPO

3. Retorne APENAS o nome da marca ou FORA_DO_ESCOPO — sem explicações, pontuação extra, aspas ou qualquer outro texto.

4. Mantenha o nome no idioma original da marca (francês, italiano, português, inglês etc.).`;

async function extractBrandName(userQuery: string): Promise<string | null> {
  const completion = await getOpenAI().chat.completions.create({
    model: MARKET_AI_OPENAI_MODEL,
    max_completion_tokens: 64,
    messages: [
      { role: "system", content: EXTRACT_SYSTEM_PROMPT },
      { role: "user", content: userQuery },
    ],
  });

  const result = completion.choices[0]?.message?.content?.trim() ?? "";
  if (!result || result === "FORA_DO_ESCOPO") return null;
  return result;
}

/**
 * GET /wine-imports/bi-search/importadores?q=&limit=&offset=
 * GET /wine-imports/bi-search/exportadores?q=&limit=&offset=
 * GET /wine-imports/bi-search/produtores?q=&limit=&offset=
 * BI importer/exporter lists are free; their reveal actions retain their existing
 * personal-credit rules. Producer searches retain their existing first-page charge.
 */
async function logCreditUsage(userId: string, creditType: "ai_search" | "bi_reveal"): Promise<void> {
  try {
    await supabaseAdmin.from("ai_credit_usage_log").insert({ user_id: userId, credit_type: creditType, credits_used: 1 });
  } catch {
    // Non-critical — log failure must not block the main request
  }
}

async function consumeCredit(userId: string, req?: Request): Promise<{ credits_remaining: number; credits_total: number } | null> {
  const corporate = req ? await selectedCorporateAccess(req, userId) : null;
  if (corporate) {
    const result = await consumeCorporateCredit(userId, corporate.contract_id, "ai");
    return result.ok ? result : null;
  }
  const shared = req ? await guestMainCreditOwner(req, userId) : null;
  if (shared) {
    const { data, error } = await supabaseAdmin.rpc("consume_company_ai_search_credit" as any, {
      p_actor_id: userId, p_company_id: shared.walletId,
    });
    if (error) throw new IndividualGuestError();
    return data as { credits_remaining: number; credits_total: number } | null;
  }
  const { data, error } = await supabaseAdmin.rpc("consume_ai_search_credit" as any, { p_user_id: userId });
  if (error) throw new Error(`Failed to consume search credit: ${error.message}`);
  if (!data) return null;
  const result = data as { credits_remaining: number; credits_total: number };
  void logCreditUsage(userId, "ai_search");
  return result;
}

async function getSelectedWalletCredits(userId: string, req?: Request) {
  const corporate = req ? await selectedCorporateAccess(req, userId) : null;
  if (corporate) return corporate.ai;
  const shared = req ? await guestMainCreditOwner(req, userId) : null;
  return getOrCreateCredits(shared?.ownerId ?? userId);
}

router.get("/wine-imports/bi-search/importadores", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

  const credits = await getSelectedWalletCredits(userId, req);

  type RawRow = { id: string; name: string; pais: string; segmentos: string; exportador: string | null };
  type GroupedItem = { id: string; name: string; segmentos: string; exportadores: { exportador: string; pais: string }[] };

  const { data, error } = await readBuscadorCatalog<RawRow>((from, to) => {
    let query = supabaseAdmin.from("bi_importadores")
      .select("id, name, pais, segmentos, exportador", { count: "exact" })
      .order("name", { ascending: true }).order("id", { ascending: true });
    if (q) query = query.or(`name.ilike.%${q}%,pais.ilike.%${q}%,segmentos.ilike.%${q}%`);
    return query.range(from, to);
  });
  if (error) return res.status(500).json({ error: error.message });

  // Group rows by distribuidor name — one importador may import from many exportadores
  const grouped = new Map<string, GroupedItem>();
  for (const row of (data ?? []) as RawRow[]) {
    const key = row.name.trim();
    if (!grouped.has(key)) {
      grouped.set(key, { id: row.id, name: row.name, segmentos: row.segmentos ?? "", exportadores: [] });
    }
    if (row.exportador) {
      grouped.get(key)!.exportadores.push({ exportador: row.exportador, pais: row.pais ?? "" });
    }
  }

  const allGroups = Array.from(grouped.values());
  const total = allGroups.length;
  // exportadores hidden in search — revealed only via /bi/importadores/reveal
  const items = allGroups.slice(offset, offset + limit).map(g => ({
    id: g.id, name: g.name, segmentos: g.segmentos, exportadores: [] as { exportador: string; pais: string }[],
  }));

  return res.json({ items, total, limit, offset, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
});

router.get("/wine-imports/bi-search/exportadores", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

  const credits = await getSelectedWalletCredits(userId, req);

  // Fetch all matching rows (financial data NOT sent — requires reveal credit)
  // One exportador may have many rows (one per distribuidor), so we dedup by name
  const { data, error } = await readBuscadorCatalog<{ id: string; name: string; origem_exportador: string | null }>((from, to) => {
    let query = supabaseAdmin.from("bi_exportadores")
      .select("id, name, origem_exportador", { count: "exact" })
      .order("name", { ascending: true }).order("id", { ascending: true });
    if (q) query = query.or(`name.ilike.%${q}%,origem_exportador.ilike.%${q}%`);
    return query.range(from, to);
  });
  if (error) return res.status(500).json({ error: error.message });

  // Dedup by exportador name — keep first occurrence of each name
  const seen = new Map<string, { id: string; name: string; origem_exportador: string }>();
  for (const row of (data ?? []) as { id: string; name: string; origem_exportador: string | null }[]) {
    const key = row.name.trim();
    if (!seen.has(key)) seen.set(key, { id: row.id, name: row.name, origem_exportador: row.origem_exportador ?? "" });
  }

  const allGroups = Array.from(seen.values());
  const total = allGroups.length;
  const items = allGroups.slice(offset, offset + limit).map(g => ({
    id: g.id,
    name: g.name,
    origem_exportador: g.origem_exportador,
    distribuidor: null as string | null,
  }));

  return res.json({ items, total, limit, offset, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
});

/* ─── Reveal importador (IMPORTA DE) — consumes 1 main credit ────────────── */
router.post("/wine-imports/bi/importadores/reveal", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { importador_name } = req.body as { importador_name?: string };
  if (!importador_name?.trim()) return res.status(400).json({ error: "importador_name is required" });

  const credits = await getSelectedWalletCredits(userId, req);
  if (credits.credits_remaining <= 0) {
    return res.status(402).json({ error: "Sem créditos", credits_remaining: 0, credits_total: credits.credits_total });
  }

  const name = importador_name.trim();

  const { data, error } = await supabaseAdmin
    .from("bi_importadores")
    .select("exportador, pais")
    .ilike("name", name);

  if (error) return res.status(500).json({ error: error.message });

  const exportadores = ((data ?? []) as { exportador: string | null; pais: string | null }[])
    .filter(r => r.exportador)
    .map(r => ({ exportador: r.exportador!, pais: r.pais ?? "" }));

  const consumed = await consumeCredit(userId, req);
  if (!consumed) {
    return res.status(402).json({ error: "Sem créditos", credits_remaining: 0, credits_total: credits.credits_total });
  }

  return res.json({
    exportadores,
    credits_remaining: consumed.credits_remaining,
    credits_total: consumed.credits_total,
  });
});

router.get("/wine-imports/bi-search/produtores", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim() ?? "";
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

  let credits = await getSelectedWalletCredits(userId, req);

  if (offset === 0) {
    if (credits.credits_remaining <= 0) {
      return res.status(402).json({ error: "Sem créditos", credits_remaining: 0, credits_total: credits.credits_total });
    }
    const consumed = await consumeCredit(userId, req);
    if (!consumed) {
      return res.status(402).json({ error: "Sem créditos", credits_remaining: 0, credits_total: credits.credits_total });
    }
    credits = { ...credits, ...consumed };
  }

  let query = supabaseAdmin
    .from("bi_produtores")
    .select("id, name, name_fantasia, regiao, estado, created_at", { count: "exact" })
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (q) query = query.or(`name.ilike.%${q}%,name_fantasia.ilike.%${q}%,regiao.ilike.%${q}%,estado.ilike.%${q}%`);

  const { data, error, count } = await query;
  if (error) return res.status(500).json({ error: error.message });

  return res.json({ items: data ?? [], total: count ?? 0, limit, offset, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
});

router.get("/wine-imports/suggestions", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const q = (req.query.q as string | undefined)?.trim();
  if (!q || q.length < 2) {
    return res.json({ suggestions: [] });
  }

  const pattern = `%${q}%`;
  const { data, error } = await supabaseAdmin
    .from("wine_imports")
    .select("marca_completa")
    .ilike("marca_completa", pattern)
    .order("marca_completa")
    .limit(25);

  if (error) {
    return res.status(500).json({ suggestions: [] });
  }

  const seen = new Set<string>();
  const suggestions: string[] = [];
  for (const row of (data ?? []) as { marca_completa: string }[]) {
    const name = row.marca_completa?.trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      suggestions.push(name);
    }
  }

  return res.json({ suggestions });
});

/**
 * GET /wine-imports/bi-suggestions/exportadores?q=X
 * GET /wine-imports/bi-suggestions/importadores?q=X
 * GET /wine-imports/bi-suggestions/produtores?q=X
 * Lightweight autocomplete — no credit consumed.
 */
function makeBiSuggestions(table: string, column: string) {
  return async (req: Request, res: Response) => {
    const userId = await resolveUserId(req, res);
    if (!userId) return;
    const q = (req.query.q as string | undefined)?.trim();
    if (!q || q.length < 2) return res.json({ suggestions: [] });
    const pattern = `%${q}%`;
    const { data, error } = await supabaseAdmin
      .from(table)
      .select(column)
      .ilike(column, pattern)
      .order(column)
      .limit(20);
    if (error) return res.json({ suggestions: [] });
    const seen = new Set<string>();
    const suggestions: string[] = [];
    for (const row of (data ?? []) as unknown as Record<string, string>[]) {
      const name = row[column]?.trim();
      if (name && !seen.has(name)) { seen.add(name); suggestions.push(name); }
    }
    return res.json({ suggestions });
  };
}
router.get("/wine-imports/bi-suggestions/exportadores", makeBiSuggestions("bi_exportadores", "name"));
router.get("/wine-imports/bi-suggestions/importadores", makeBiSuggestions("bi_importadores", "name"));
router.get("/wine-imports/bi-suggestions/produtores", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  const q = (req.query.q as string | undefined)?.trim();
  if (!q || q.length < 2) return res.json({ suggestions: [] });
  const { data, error } = await supabaseAdmin
    .from("bi_produtores")
    .select("name, name_fantasia")
    .or(`name.ilike.%${q}%,name_fantasia.ilike.%${q}%`)
    .order("name")
    .limit(30);
  if (error) return res.json({ suggestions: [] });
  const seen = new Set<string>();
  const suggestions: string[] = [];
  for (const row of (data ?? []) as { name: string | null; name_fantasia: string | null }[]) {
    for (const val of [row.name, row.name_fantasia]) {
      const v = val?.trim();
      if (v && v.toLowerCase().includes(q.toLowerCase()) && !seen.has(v.toLowerCase())) {
        seen.add(v.toLowerCase());
        suggestions.push(v);
        if (suggestions.length >= 20) break;
      }
    }
    if (suggestions.length >= 20) break;
  }
  return res.json({ suggestions });
});

/**
 * GET /wine-imports/exportador-importadores?nome=X
 * Returns distinct distribuidores (importadores no Brasil) for the given
 * exportador name, sourced from bi_exportadores.distribuidor.
 * Consumes 1 AI search credit on the first call per exportador.
 * Returns 402 if credits are exhausted.
 */
router.get("/wine-imports/exportador-importadores", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const nome = (req.query.nome as string | undefined)?.trim();
  if (!nome || nome.length < 2) {
    return res.json({ importadores: [], credits_remaining: null, credits_total: null });
  }

    const deducted = await consumeCredit(userId, req);
  if (!deducted) {
    const current = await getSelectedWalletCredits(userId, req);
    return res.status(402).json({ error: "Sem créditos", credits_remaining: 0, credits_total: current.credits_total });
  }

  const { data, error } = await supabaseAdmin
    .from("bi_exportadores")
    .select("distribuidor")
    .ilike("name", nome)
    .not("distribuidor", "is", null)
    .limit(200);

  if (error) {
    req.log.error({ err: error }, "exportador-importadores query failed");
    return res.status(500).json({ importadores: [] });
  }

  const seen = new Set<string>();
  const importadores: { name: string; company_page_id: string | null }[] = [];
  for (const r of (data ?? []) as { distribuidor: string | null }[]) {
    const raw = (r.distribuidor ?? "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      importadores.push({ name: raw, company_page_id: null });
    }
  }

  // Resolve company_pages links
  if (importadores.length > 0) {
    try {
      const lookups = await Promise.all(
        importadores.slice(0, 20).map(async (d) => {
          const { data } = await supabaseAdmin
            .from("company_pages")
            .select("id")
            .ilike("name", d.name)
            .limit(1)
            .maybeSingle();
          return { key: d.name.toLowerCase(), id: (data as { id?: string } | null)?.id ?? null };
        })
      );
      const pageMap = new Map(lookups.filter(l => l.id).map(l => [l.key, l.id!]));
      for (const d of importadores) {
        const link = pageMap.get(d.name.toLowerCase());
        if (link) d.company_page_id = link;
      }
    } catch {}
  }

  return res.json({ importadores, credits_remaining: deducted.credits_remaining, credits_total: deducted.credits_total });
});

router.get("/wine-imports/credits", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const credits = await getSelectedWalletCredits(userId, req);
  return res.json(credits);
});

router.get("/wine-imports/search", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const credits = await getSelectedWalletCredits(userId, req);
  if (credits.credits_remaining <= 0) {
    return res.status(402).json({
      error: "Sem créditos",
      credits_remaining: 0,
      credits_total: credits.credits_total,
    });
  }

  const q = (req.query.q as string | undefined)?.trim();
  if (!q || q.length < 2) {
    return res.json({ data: [], credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
  }

  // direct=true skips AI extraction (used when user clicks a DB suggestion)
  const direct = req.query.direct === "true";

  let brandName: string | null = null;

  if (direct) {
    brandName = q;
  } else {
    brandName = await extractBrandName(q);

    // Fallback: if AI doesn't recognise the term, try it directly in the DB.
    // If records are found we treat the query as a valid brand name.
    if (!brandName) {
      const fallbackPattern = `%${q}%`;
      const { data: fallbackCheck } = await supabaseAdmin
        .from("wine_imports")
        .select("id")
        .ilike("marca_completa", fallbackPattern)
        .limit(1);

      if (fallbackCheck && fallbackCheck.length > 0) {
        brandName = q; // treat original query as the brand name
      }
    }
  }

  if (!brandName) {
    return res.status(422).json({
      error: "Consulta fora do escopo",
      message: "Por favor, pesquise pelo nome de uma marca específica de vinho.",
      credits_remaining: credits.credits_remaining,
      credits_total: credits.credits_total,
    });
  }

  const pattern = `%${brandName}%`;
  const { data, error } = await supabaseAdmin
    .from("wine_imports")
    .select("id, marca_completa, exportador, pais_de_origem, importador")
    .ilike("marca_completa", pattern)
    .order("marca_completa")
    .limit(50);

  if (error) {
    console.error("wine-imports search error", error);
    return res.status(500).json({ error: "Erro ao buscar dados" });
  }

  let rows = data ?? [];

  // Fallback: if AI extracted a brand but nothing matched, try progressively shorter
  // prefixes of the original query (word by word) until we get a hit.
  // This handles cases where AI hallucinates a wrong brand name.
  if (rows.length === 0 && !direct && brandName !== q) {
    const words = q.split(/\s+/).filter(Boolean);
    for (let len = words.length - 1; len >= 2; len--) {
      const prefix = words.slice(0, len).join(" ");
      const prefixPattern = `%${prefix}%`;
      const { data: prefixData } = await supabaseAdmin
        .from("wine_imports")
        .select("id, marca_completa, exportador, pais_de_origem, importador")
        .ilike("marca_completa", prefixPattern)
        .order("marca_completa")
        .limit(50);
      if (prefixData && prefixData.length > 0) {
        rows = prefixData as typeof rows;
        brandName = prefix; // use the effective prefix, not the AI's wrong extraction
        break;
      }
    }
  }

  // Build deduplicated distributor list (case-insensitive on trimmed name)
  // and try to resolve a company_pages link for each distributor name.
  const distribuidoresMap = new Map<string, { name: string; company_page_id: string | null }>();
  for (const r of rows as { importador: string | null }[]) {
    const raw = (r.importador ?? "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!distribuidoresMap.has(key)) {
      distribuidoresMap.set(key, { name: raw, company_page_id: null });
    }
  }

  const distribuidoresList = Array.from(distribuidoresMap.values());

  if (distribuidoresList.length > 0) {
    try {
      const lookups = await Promise.all(
        distribuidoresList.map(async (d): Promise<{ key: string; id: string | null }> => {
          try {
            const { data } = await supabaseAdmin
              .from("company_pages")
              .select("id, name")
              .ilike("name", d.name)
              .limit(1)
              .maybeSingle();
            return { key: d.name.toLowerCase(), id: (data as { id?: string } | null)?.id ?? null };
          } catch {
            return { key: d.name.toLowerCase(), id: null };
          }
        })
      );
      const pagesByName = new Map<string, string>();
      for (const r of lookups) {
        if (r.id) pagesByName.set(r.key, r.id);
      }
      for (const d of distribuidoresList) {
        const link = pagesByName.get(d.name.toLowerCase());
        if (link) d.company_page_id = link;
      }
    } catch (e) {
      console.error("wine-imports company_pages lookup error", e);
    }
  }

  if (rows.length > 0) {
    const consumed = await consumeCredit(userId, req);
    if (!consumed) {
      return res.status(402).json({ error: "Sem créditos de IA disponíveis", credits_remaining: 0 });
    }

    return res.json({
      data: rows,
      distribuidores: distribuidoresList,
      brand_extracted: brandName,
      credits_remaining: consumed.credits_remaining,
      credits_total: consumed.credits_total,
    });
  }

  return res.json({
    data: [],
    distribuidores: [],
    brand_extracted: brandName,
    credits_remaining: credits.credits_remaining,
    credits_total: credits.credits_total,
  });
});

/* ─── Reveal Credit System ───────────────────────────────────────────────── */

async function individualRevealWallet(req: Request, actorId: string): Promise<{ walletId: string | null } | null> {
  const selected = req.header("X-Company-Wallet-Id")?.trim();
  if (selected) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(selected)) {
      throw new IndividualGuestError("Carteira inválida.", 400);
    }
    if (await refreshGuestWalletIfPresent(actorId, selected)) return { walletId: selected };
    const legacy = await supabaseAdmin.rpc("resolve_company_ai_wallet" as any, {
      p_actor_id: actorId, p_company_id: selected,
    });
    if (legacy.error || typeof legacy.data !== "string") throw new IndividualGuestError();
  }
  // Legacy companies keep personal reveals. Once the new program is opened,
  // personal + guest concurrent consumption uses the same row-level debit lock.
  return (await getGuestProgram()).enabled ? { walletId: null } : null;
}

async function guestMainCreditOwner(req: Request, actorId: string): Promise<{ walletId: string; ownerId: string } | null> {
  const context = await individualRevealWallet(req, actorId);
  if (!context?.walletId) return null;
  const { data, error } = await supabaseAdmin.rpc("resolve_individual_guest_wallet" as any, {
    p_actor_id: actorId, p_agreement_id: context.walletId,
  });
  if (error || typeof data !== "string") throw new IndividualGuestError();
  return { walletId: context.walletId, ownerId: data };
}

async function atomicRevealReply(
  req: Request, res: Response, actorId: string, type: string, key: string, responseData: object,
): Promise<boolean> {
  try {
    const corporate = await selectedCorporateAccess(req, actorId);
    if (corporate) {
      const result = await consumeCorporateCredit(actorId, corporate.contract_id, "reveal", type, key);
      if (!result.ok) res.status(402).json({ error: "Sem créditos de revelação", ...result });
      else res.json({ ...responseData, ...result });
      return true;
    }
    const context = await individualRevealWallet(req, actorId);
    if (!context) return false;
    const { data, error } = await supabaseAdmin.rpc("consume_bi_reveal_credit_v2" as any, {
      p_actor_id: actorId, p_wallet_id: context.walletId, p_record_type: type, p_record_key: key,
    });
    if (error || !data || typeof data !== "object") throw new IndividualGuestError();
    const result = data as { ok: boolean; already_revealed?: boolean; credits_remaining: number; credits_total: number };
    if (!result.ok) res.status(402).json({ error: "Sem créditos de revelação", credits_remaining: 0, credits_total: result.credits_total });
    else res.json({ ...responseData, already_revealed: !!result.already_revealed,
      credits_remaining: result.credits_remaining, credits_total: result.credits_total });
  } catch (err) {
    res.status(err instanceof IndividualGuestError ? err.status : 503)
      .json({ code: "GUEST_UNAVAILABLE", error: "Não foi possível validar a carteira. Nenhum débito alternativo foi feito." });
  }
  return true;
}

const REVEAL_CREDITS_FALLBACK: Record<string, number> = {
  gratuito: 0, free: 0, basico: 0, profissional: 0,
  premium: 3, empresa: 5, empresas: 5, business: 5,
  executivo: 15, exclusive: 15,
};

async function getRevealPlanCredits(userId: string): Promise<number> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan, reveal_credits_override")
    .eq("id", userId)
    .single();
  const overrideVal = (profile as { reveal_credits_override?: number | null } | null)?.reveal_credits_override;
  const planId = ((profile as { plan?: string | null } | null)?.plan ?? "free").toLowerCase();
  if (!planId.trim() || ["free", "gratuito"].includes(planId.trim())) return 0;
  if (overrideVal != null) return overrideVal;
  const { data: planRow } = await supabaseAdmin
    .from("plans")
    .select("reveal_credits")
    .eq("id", planId)
    .maybeSingle();
  const rc = (planRow as { reveal_credits?: number } | null)?.reveal_credits;
  if (typeof rc === "number") return rc;
  return REVEAL_CREDITS_FALLBACK[planId] ?? 0;
}

async function getOrCreateRevealCredits(userId: string): Promise<{ credits_remaining: number; credits_total: number; period_start: string }> {
  const [billingDayRes, creditsRes] = await Promise.all([
    supabaseAdmin.from("profiles").select("billing_day").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("bi_reveal_credits").select("credits_remaining, credits_total, period_start").eq("user_id", userId).single(),
  ]);
  const billingDay = (billingDayRes.data as { billing_day: number | null } | null)?.billing_day ?? null;
  const period = currentPeriodStart(billingDay);
  const existing = creditsRes.data;
  if (!existing) {
    const total = await getRevealPlanCredits(userId);
    await supabaseAdmin.from("bi_reveal_credits").insert({
      user_id: userId, credits_remaining: total, credits_total: total, period_start: period,
    });
    return { credits_remaining: total, credits_total: total, period_start: period };
  }
  const row = existing as { credits_remaining: number; credits_total: number; period_start: string };
  if (row.period_start < period) {
    const total = await getRevealPlanCredits(userId);
    // Preserve any one-time purchased reveal credits that weren't spent in the previous period.
    const oneTimeCarryover = Math.max(0, row.credits_remaining - row.credits_total);
    const newRemaining = total + oneTimeCarryover;
    await supabaseAdmin.from("bi_reveal_credits")
      .update({ credits_remaining: newRemaining, credits_total: total, period_start: period, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return { credits_remaining: newRemaining, credits_total: total, period_start: period };
  }
  return row;
}

/**
 * GET /wine-imports/bi/reveal-credits
 * Returns user's monthly reveal-credit balance for financial data.
 */
router.get("/wine-imports/bi/reveal-credits", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  try {
    const corporate = await selectedCorporateAccess(req, userId);
    if (corporate) return res.json({ ...corporate.reveal, period_start: corporate.cycle_start, wallet_kind: "corporate" });
    const context = await individualRevealWallet(req, userId);
    if (context) {
      const { data, error } = await supabaseAdmin.rpc("consume_bi_reveal_credit_v2" as any, {
        p_actor_id: userId, p_wallet_id: context.walletId, p_record_type: null, p_record_key: null,
      });
      if (error || !data) throw new IndividualGuestError();
      return res.json(data);
    }
    return res.json(await getOrCreateRevealCredits(userId));
  } catch {
    return res.status(503).json({ code: "GUEST_UNAVAILABLE", error: "Não foi possível validar a carteira." });
  }
});

/**
 * POST /wine-imports/bi/exportadores/:id/reveal
 * Consumes 1 reveal credit to return fob_usd / cx9l / usd_por_cx9l.
 * If the same record was already revealed this month, it's free.
 * Admins bypass the credit check entirely.
 */
/**
 * POST /wine-imports/bi/exportadores/reveal
 * Body: { name: string }
 * Consumes 1 reveal credit; free if already revealed this month or admin.
 * Returns aggregated totals + per-distribuidor breakdown.
 */
router.post("/wine-imports/bi/exportadores/reveal", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { name } = req.body as { name?: string };
  if (!name?.trim()) return res.status(400).json({ error: "name é obrigatório" });
  const exportadorName = name.trim();

  // Busca os dados financeiros consolidados da tabela separada (fonte: planilha Ideal.BI)
  type FinRow = { fob_usd: string | null; cx9l: string | null; usd_por_cx9l: string | null; periodo: string | null };
  const { data: finRow, error: finError } = await supabaseAdmin
    .from("bi_exportadores_financeiro")
    .select("fob_usd, cx9l, usd_por_cx9l, periodo")
    .eq("name", exportadorName)
    .maybeSingle();

  if (finError) return res.status(500).json({ error: finError.message });

  // Se não há dados financeiros, retorna null nos campos (sem erro — dado pode não existir ainda)
  const financeiro = finRow as FinRow | null;
  const kpis = {
    fob_usd:      financeiro?.fob_usd      ?? null,
    cx9l:         financeiro?.cx9l         ?? null,
    usd_por_cx9l: financeiro?.usd_por_cx9l ?? null,
    periodo:      financeiro?.periodo       ?? null,
  };

  // Admins bypass credit check
  const { data: profile } = await supabaseAdmin.from("profiles").select("is_admin").eq("id", userId).single();
  const isAdmin = (profile as { is_admin?: boolean } | null)?.is_admin === true;
  if (isAdmin) {
    return res.json({ kpis, already_revealed: true, credits_remaining: null, credits_total: 0 });
  }

  if (await atomicRevealReply(req, res, userId, "exportador", exportadorName, { kpis })) return;

  // Check if already revealed this month (keyed by exportador name) — free repeat
  const { data: logEntry } = await supabaseAdmin
    .from("bi_reveal_log")
    .select("id")
    .eq("user_id", userId)
    .eq("record_type", "exportador")
    .eq("record_key", exportadorName)
    .maybeSingle();

  if (logEntry) {
    const rc = await getOrCreateRevealCredits(userId);
    return res.json({ kpis, already_revealed: true, credits_remaining: rc.credits_remaining, credits_total: rc.credits_total });
  }

  // Deduct 1 reveal credit from bi_reveal_credits
  const rc = await getOrCreateRevealCredits(userId);
  if (rc.credits_remaining <= 0) {
    return res.status(402).json({ error: "Sem créditos de revelação", credits_remaining: 0, credits_total: rc.credits_total });
  }

  const newRemaining = rc.credits_remaining - 1;
  await supabaseAdmin
    .from("bi_reveal_credits")
    .update({ credits_remaining: newRemaining, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  void logCreditUsage(userId, "bi_reveal");

  await supabaseAdmin.from("bi_reveal_log").insert({
    user_id: userId, record_type: "exportador", record_key: exportadorName,
  });

  return res.json({
    kpis,
    already_revealed: false,
    credits_remaining: newRemaining,
    credits_total: rc.credits_total,
  });
});

/**
 * POST /wine-imports/bi/retail-prices/reveal
 * Body: { id: string }   — UUID de um registro de wine_price_list
 * Consome 1 reveal credit; gratuito se já revelado neste período ou admin.
 */
router.post("/wine-imports/bi/retail-prices/reveal", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const { id } = req.body as { id?: string };
  if (!id?.trim()) return res.status(400).json({ error: "id é obrigatório" });
  const recordId = id.trim();

  try {
    // Busca o registro completo na tabela wine_price_list
    type PriceRow = {
      id: string;
      descricao_detalhada: string | null;
      codigo_barras: string | null;
      marca_completa: string | null;
      distribuidor: string | null;
      pais_de_origem: string | null;
      preco_medio: string | null;
      fonte: string | null;
    };
    const { data: row, error: rowError } = await supabaseAdmin
      .from("wine_price_list")
      .select("id, descricao_detalhada, codigo_barras, marca_completa, distribuidor, pais_de_origem, preco_medio, fonte")
      .eq("id", recordId)
      .maybeSingle();

    if (rowError) {
      req.log.error({ err: rowError, recordId }, "[retail-prices/reveal] wine_price_list query failed");
      return res.status(500).json({ error: rowError.message });
    }
    if (!row) return res.status(404).json({ error: "Registro não encontrado" });

    const priceData = row as PriceRow;

    // Admins não consomem crédito
    const { data: profile } = await supabaseAdmin.from("profiles").select("is_admin").eq("id", userId).single();
    const isAdmin = (profile as { is_admin?: boolean } | null)?.is_admin === true;
    if (isAdmin) {
      return res.json({ data: priceData, already_revealed: true, credits_remaining: null, credits_total: 0 });
    }

    // Verifica se já foi revelado este período (repetição gratuita)
    const { data: logEntry, error: logCheckErr } = await supabaseAdmin
      .from("bi_reveal_log")
      .select("id")
      .eq("user_id", userId)
      .eq("record_type", "retail_price")
      .eq("record_key", recordId)
      .maybeSingle();

    if (logCheckErr) {
      req.log.error({ err: logCheckErr }, "[retail-prices/reveal] bi_reveal_log check failed");
      return res.status(500).json({ error: logCheckErr.message });
    }

    if (await atomicRevealReply(req, res, userId, "retail_price", recordId, { data: priceData })) return;

    if (logEntry) {
      const rc = await getOrCreateRevealCredits(userId);
      return res.json({ data: priceData, already_revealed: true, credits_remaining: rc.credits_remaining, credits_total: rc.credits_total });
    }

    // Deduz 1 reveal credit
    const rc = await getOrCreateRevealCredits(userId);
    if (rc.credits_remaining <= 0) {
      return res.status(402).json({ error: "Sem créditos de revelação", credits_remaining: 0, credits_total: rc.credits_total });
    }

    const newRemaining = rc.credits_remaining - 1;
    const { error: updateErr } = await supabaseAdmin
      .from("bi_reveal_credits")
      .update({ credits_remaining: newRemaining, updated_at: new Date().toISOString() })
      .eq("user_id", userId);

    if (updateErr) {
      req.log.error({ err: updateErr }, "[retail-prices/reveal] bi_reveal_credits update failed");
      return res.status(500).json({ error: updateErr.message });
    }
    void logCreditUsage(userId, "bi_reveal");

    const { error: insertErr } = await supabaseAdmin.from("bi_reveal_log").insert({
      user_id: userId, record_type: "retail_price", record_key: recordId,
    });

    if (insertErr) {
      req.log.error({ err: insertErr }, "[retail-prices/reveal] bi_reveal_log insert failed");
      return res.status(500).json({ error: insertErr.message });
    }

    return res.json({ data: priceData, already_revealed: false, credits_remaining: newRemaining, credits_total: rc.credits_total });
  } catch (err: unknown) {
    req.log.error({ err }, "[retail-prices/reveal] unexpected error");
    return res.status(500).json({ error: "Erro interno ao revelar dados" });
  }
});

// ── POST /wine-imports/spell-correct ─────────────────────────────────────────
router.post("/wine-imports/spell-correct", async (req: Request, res: Response) => {
  const { query, context } = req.body as { query?: string; context?: string };
  if (!query || typeof query !== "string" || query.trim().length < 2) {
    return res.json({ corrected: null });
  }
  const sq = query.trim().slice(0, 200);

  const contextHint =
    context === "marca"
      ? "nomes de vinhos e marcas (ex: Châteauneuf-du-Pape, Penfolds, Casillero del Diablo)"
      : context === "importador"
      ? "nomes de importadores e distribuidores de vinho no Brasil"
      : context === "produtor"
      ? "nomes de vinícolas e produtores nacionais"
      : "nomes de exportadores de vinho e países de origem";

  try {
    const openai = getOpenAI();
    const completion = await openai.chat.completions.create({
      model: MARKET_AI_OPENAI_MODEL,
      messages: [
        {
          role: "system",
          content: `Você é especialista em ortografia para o mercado de vinhos brasileiro.
O usuário buscou por ${contextHint}.
Corrija apenas erros de ortografia evidentes (letras trocadas, acento errado, etc).
Se a busca estiver correta, responda apenas: OK
Se houver correção necessária, responda SOMENTE o texto corrigido, sem explicações.
Preserve maiúsculas/minúsculas e o idioma original (português, inglês, espanhol, francês, italiano).
Exemplos: "Concha y Toro" → OK | "Conca y Toro" → Concha y Toro | "malbek" → malbec | "Borgonha" → OK`,
        },
        { role: "user", content: sq },
      ],
      temperature: 0,
      max_tokens: 80,
    });
    const raw = (completion.choices[0]?.message?.content ?? "").trim();
    if (!raw || raw === "OK" || raw.toLowerCase() === sq.toLowerCase()) {
      return res.json({ corrected: null });
    }
    return res.json({ corrected: raw });
  } catch {
    return res.json({ corrected: null });
  }
});

export default router;
