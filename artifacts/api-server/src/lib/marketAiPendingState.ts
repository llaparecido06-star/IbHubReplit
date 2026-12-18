// Confirmações e esclarecimentos pendentes: formato, leitura e gravação na sessão.
import { type RawMarketQueryIntent, type ValidatedRankingIntent, parseStoredValidatedRankingIntent, normalizeIntentDimensionForRpc } from "./marketAiIntent.js";
import { type BrasilImportsGeographyChoice } from "./marketAiGeoCatalog.js";
import { buildValidatedIntentExecutionManifest } from "./marketAiBillingDecisions.js";
import { createMarketAiExecutionPlan } from "./marketAiPaidTurn.js";
import { supabaseAdmin } from "./marketAiClients.js";
import { toSlug } from "./marketAiRouter.js";
import { portfolioConfirmation } from "./marketAiImporterPortfolio.js";

// ── Session helpers ───────────────────────────────────────────────────────────

interface PendingBrasilImportsGeographyClarification {
  kind: "brasil_imports_geography_choice";
  question: string;
  intent: RawMarketQueryIntent;
  options: BrasilImportsGeographyChoice[];
}

export function parsePendingBrasilImportsGeographyClarification(
  filtros: Record<string, unknown> | null | undefined,
): PendingBrasilImportsGeographyClarification | null {
  const pending = filtros?._pendingBrasilImportsGeographyClarification;
  if (!pending || typeof pending !== "object") return null;
  const value = pending as Record<string, unknown>;
  if (value.kind !== "brasil_imports_geography_choice" || typeof value.question !== "string" || !value.question.trim()) {
    return null;
  }
  if (!value.intent || typeof value.intent !== "object" || !Array.isArray(value.options)) return null;
  const options = value.options
    .filter((option): option is Record<string, unknown> => Boolean(option) && typeof option === "object")
    .map(option => ({
      dimension: option.dimension === "doc" ? "doc" : option.dimension === "regiao" ? "regiao" : null,
      display_value: String(option.display_value ?? "").trim(),
      normalized_value: String(option.normalized_value ?? "").trim(),
    }))
    .filter((option): option is BrasilImportsGeographyChoice =>
      option.dimension !== null && Boolean(option.display_value) && Boolean(option.normalized_value),
    );
  return options.length === 2
    ? {
      kind: "brasil_imports_geography_choice",
      question: value.question.trim(),
      intent: value.intent as RawMarketQueryIntent,
      options,
    }
    : null;
}

interface PendingMarketIntentConfirmation {
  kind: "market_intent_confirmation";
  question: string;
  table_name: string;
  intent: ValidatedRankingIntent;
  plan_version: number;
  plan_hash: string;
  turn_id: string;
  created_at: string;
  execution?: ReturnType<typeof buildValidatedIntentExecutionManifest>;
  filter_snapshot?: Record<string, unknown>;
}

export function snapshotMarketAiPlanFilters(filtros: Record<string, unknown>): Record<string, unknown> {
  return structuredClone(Object.fromEntries(
    Object.entries(filtros).filter(([key]) => !key.startsWith("_")),
  ));
}

function parsePendingMarketIntentConfirmation(
  filtros: Record<string, unknown> | null | undefined,
  tableName: string,
): PendingMarketIntentConfirmation | null {
  const value = filtros?._pendingMarketIntentConfirmation;
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.kind !== "market_intent_confirmation" || raw.table_name !== tableName || typeof raw.question !== "string") {
    return null;
  }
  const intent = parseStoredValidatedRankingIntent(raw.intent, tableName);
  if (
    !intent
    || raw.plan_version !== 1
    || typeof raw.plan_hash !== "string"
    || !/^[a-f0-9]{64}$/.test(raw.plan_hash)
    || typeof raw.turn_id !== "string"
    || !/^[0-9a-f-]{36}$/.test(raw.turn_id)
  ) return null;
  const filterSnapshot = raw.filter_snapshot && typeof raw.filter_snapshot === "object" && !Array.isArray(raw.filter_snapshot)
    ? raw.filter_snapshot as Record<string, unknown>
    : filtros ?? {};
  const expectedPlan = createMarketAiExecutionPlan({
    tableName,
    mode: "standard",
    question: raw.question,
    filtros: filterSnapshot,
    intent,
    execution: raw.execution && typeof raw.execution === "object"
      ? raw.execution
      : buildValidatedIntentExecutionManifest(intent, tableName, raw.question),
  });
  if (expectedPlan.plan_hash !== raw.plan_hash) return null;
  return {
    kind: "market_intent_confirmation",
    question: raw.question,
    table_name: tableName,
    intent,
    plan_version: 1,
    plan_hash: raw.plan_hash,
    turn_id: raw.turn_id,
    created_at: typeof raw.created_at === "string" ? raw.created_at : new Date(0).toISOString(),
    execution: raw.execution && typeof raw.execution === "object"
      ? raw.execution as ReturnType<typeof buildValidatedIntentExecutionManifest>
      : undefined,
    filter_snapshot: filterSnapshot,
  };
}

export async function loadPendingMarketIntentConfirmation(
  sessionId: string | undefined,
  userId: string,
  tableName: string,
): Promise<PendingMarketIntentConfirmation | null> {
  if (!sessionId) return null;
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  return parsePendingMarketIntentConfirmation((data as any)?.filtros, tableName);
}

export async function savePendingMarketIntentConfirmation(
  sessionId: string,
  userId: string,
  pending: PendingMarketIntentConfirmation,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({
      filtros: {
        ...((data as any).filtros ?? {}),
        _pendingMarketIntentConfirmation: pending,
      },
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

export async function clearPendingMarketIntentConfirmation(
  sessionId: string,
  userId: string,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  const { _pendingMarketIntentConfirmation: _pending, ...remainingFiltros } = (data as any).filtros ?? {};
  void _pending;
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({ filtros: remainingFiltros })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

interface PendingProgressiveMarketIntent {
  kind: "progressive_market_intent";
  table_name: string;
  original_question: string;
  partial_intent: RawMarketQueryIntent;
  missing_fields: string[];
  created_at: string;
  pilot_focused?: boolean;
}

function parsePendingProgressiveMarketIntent(
  filtros: Record<string, unknown> | null | undefined,
  tableName: string,
): PendingProgressiveMarketIntent | null {
  const value = filtros?._pendingProgressiveMarketIntent;
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (
    raw.kind !== "progressive_market_intent"
    || raw.table_name !== tableName
    || typeof raw.original_question !== "string"
    || !raw.partial_intent
    || typeof raw.partial_intent !== "object"
  ) return null;
  return {
    kind: "progressive_market_intent",
    table_name: tableName,
    original_question: raw.original_question,
    partial_intent: raw.partial_intent as RawMarketQueryIntent,
    missing_fields: Array.isArray(raw.missing_fields)
      ? raw.missing_fields.filter((field): field is string => typeof field === "string")
      : [],
    created_at: typeof raw.created_at === "string" ? raw.created_at : new Date(0).toISOString(),
    pilot_focused: raw.pilot_focused === true,
  };
}

export async function loadPendingProgressiveMarketIntent(
  sessionId: string | undefined,
  userId: string,
  tableName: string,
): Promise<PendingProgressiveMarketIntent | null> {
  if (!sessionId) return null;
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  return parsePendingProgressiveMarketIntent((data as any)?.filtros, tableName);
}

export async function savePendingProgressiveMarketIntent(
  sessionId: string,
  userId: string,
  pending: PendingProgressiveMarketIntent,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({
      filtros: {
        ...((data as any).filtros ?? {}),
        _pendingProgressiveMarketIntent: pending,
      },
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

export async function clearPendingProgressiveMarketIntent(
  sessionId: string,
  userId: string,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  const { _pendingProgressiveMarketIntent: _pending, ...remainingFiltros } = (data as any).filtros ?? {};
  void _pending;
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({ filtros: remainingFiltros })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

export function requiresMarketIntentConfirmation(
  intent: ValidatedRankingIntent,
  question: string,
  previous: ValidatedRankingIntent | null = null,
): boolean {
  const normalized = toSlug(question);
  const dimensions = intent.dimensions ?? [intent.dimension];
  const rankMetrics = intent.rank_metrics ?? [intent.rank_by];
  const asksComparison = /\b(?:compar|versus|vs)\w*/.test(normalized);
  const asksMultipleOutputs = /\b(?:separadamente|tambem|evolucao|analise|principais importadores|principais distribuidores)\b/.test(normalized);
  const materialSnapshot = (value: ValidatedRankingIntent) => JSON.stringify({
    dimensions: [...(value.dimensions ?? [value.dimension])],
    filters: value.filters
      .map(filter => ({ dim: filter.dim, val: filter.val, op: filter.op ?? null }))
      .sort((a, b) => `${a.dim}:${a.val}`.localeCompare(`${b.dim}:${b.val}`)),
    or_filters: (value.or_filters ?? [])
      .map(filter => ({ dim: filter.dim, val: filter.val, op: filter.op ?? null }))
      .sort((a, b) => `${a.dim}:${a.val}`.localeCompare(`${b.dim}:${b.val}`)),
    rank_by: value.rank_by,
    rank_metrics: value.rank_metrics ?? [],
    metric: value.metric ?? null,
    direct_answer: value.direct_answer ?? null,
    single_value: Boolean(value.single_value),
    ano: value.ano ?? null,
    ano_inicio: value.ano_inicio ?? null,
    ano_fim: value.ano_fim ?? null,
    mes: value.mes ?? null,
    mes_fim: value.mes_fim ?? null,
    rolling_months: value.rolling_months ?? null,
    comparison_years: value.comparison_years ?? [],
    top_n: value.top_n,
    preco_min_usd: value.preco_min_usd ?? null,
    preco_max_usd: value.preco_max_usd ?? null,
    country_scope: value.country_scope ?? [],
  });
  const changesValidatedPlan = Boolean(previous)
    && materialSnapshot(intent) !== materialSnapshot(previous!);
  return changesValidatedPlan
    || dimensions.length > 1
    || rankMetrics.length > 1
    || Boolean(intent.rolling_months)
    || (asksComparison && (intent.ano_inicio != null || intent.ano_fim != null))
    || (intent.filters.length >= 2 && asksMultipleOutputs);
}

/** Any plan changed after the user entered revision mode must be re-approved. */
export function requiresRevisedMarketIntentConfirmation(
  pendingIntent: ValidatedRankingIntent | null | undefined,
): boolean {
  return Boolean(pendingIntent);
}

export interface BrasilImportsCompositePlan {
  producer: { dim: "produtor"; val: string };
  annualFilters: Array<{ dim: string; val: string }>;
  spainFilters: Array<{ dim: string; val: string }>;
  riojaFilters: Array<{ dim: string; val: string }>;
  distributorFilters: Array<{ dim: string; val: string }>;
  years: number[];
  rollingMonths: number;
  topN: number;
}

/** Detects the explicitly confirmed multi-scope brand analysis. */
export function isBrasilImportsCompositeBrandRequest(
  tableName: string,
  intent: ValidatedRankingIntent | null | undefined,
): boolean {
  if (tableName !== "market_brasil_imports" || !intent) return false;
  const dimensions = new Set((intent.dimensions?.length ? intent.dimensions : [intent.dimension])
    .map(value => normalizeIntentDimensionForRpc(value, tableName)));
  const producer = intent.filters.find(filter =>
    ["produtor", "marca"].includes(normalizeIntentDimensionForRpc(filter.dim, tableName)),
  );
  const country = intent.filters.some(filter =>
    normalizeIntentDimensionForRpc(filter.dim, tableName) === "pais_origem"
      && /ESPANHA|SPAIN/i.test(filter.val),
  );
  const rioja = intent.filters.some(filter =>
    normalizeIntentDimensionForRpc(filter.dim, tableName) === "regiao"
      && /RIOJA/i.test(filter.val),
  );
  const metrics = new Set(intent.rank_metrics ?? [intent.rank_by]);
  return Boolean(
    producer
    && country
    && rioja
    && (dimensions.has("produtor") || dimensions.has("marca"))
    && dimensions.has("distribuidor")
    && metrics.has("value")
    && metrics.has("volume")
    && (intent.comparison_years?.length || (intent.ano_inicio != null && intent.ano_fim != null))
    && intent.rolling_months != null,
  );
}

/** Creates immutable, denominator-specific scopes for the composite request. */
export function buildBrasilImportsCompositePlan(
  intent: ValidatedRankingIntent,
): BrasilImportsCompositePlan | null {
  if (!isBrasilImportsCompositeBrandRequest("market_brasil_imports", intent)) return null;
  const normalized = intent.filters.map(filter => ({
    ...filter,
    dim: normalizeIntentDimensionForRpc(filter.dim, "market_brasil_imports"),
  }));
  const producer = normalized.find(filter => ["produtor", "marca"].includes(filter.dim));
  if (!producer) return null;
  const competitorFilters = normalized.filter(filter =>
    !["produtor", "marca", "distribuidor", "regiao", "pais_origem"].includes(filter.dim),
  );
  const country = normalized.filter(filter =>
    filter.dim === "pais_origem" && /ESPANHA|SPAIN/i.test(filter.val),
  );
  const region = normalized.filter(filter => filter.dim === "regiao" && /RIOJA/i.test(filter.val));
  const years = intent.comparison_years?.length
    ? [...new Set(intent.comparison_years)].sort((a, b) => a - b)
    : Array.from(
      { length: (intent.ano_fim ?? 0) - (intent.ano_inicio ?? 0) + 1 },
      (_, index) => (intent.ano_inicio ?? 0) + index,
    );
  return {
    producer: { dim: "produtor", val: producer.val },
    annualFilters: [{ ...producer, dim: "produtor" }, ...competitorFilters],
    spainFilters: [...country, ...competitorFilters],
    riojaFilters: [...country, ...region, ...competitorFilters],
    distributorFilters: [{ ...producer, dim: "produtor" }, ...competitorFilters],
    years,
    rollingMonths: intent.rolling_months ?? 12,
    topN: intent.top_n,
  };
}

export function formatMarketIntentConfirmation(
  intent: ValidatedRankingIntent,
  lang: string,
  scope?: { base: string; products: string[] },
): { answer: string; suggestions: string[] } {
  const dimensions = intent.dimensions ?? [intent.dimension];
  const metrics = intent.rank_metrics ?? [intent.rank_by];
  const confidentialRanking = dimensions.some(dimension =>
    ["produtor", "marca", "rotulo", "distribuidor", "importador"].includes(dimension)
  );
  const filterLines = [
    ...(scope ? [`- ${lang === "es" ? "Base" : "Base"}: ${scope.base}`] : []),
    ...(scope?.products.length ? [`- ${lang === "es" ? "Productos" : "Produtos"}: ${scope.products.join(", ")}`] : []),
    ...intent.filters.map(filter => `- ${filter.dim}: ${filter.val}`),
    ...(intent.exclude_filters?.length
      ? [`- Excluir importadores com compras de origem: ${intent.exclude_filters.map(filter => filter.val).join(", ")} no período`]
      : []),
    ...(intent.producer_portfolio_country ? [portfolioConfirmation(intent.producer_portfolio_country, lang)] : []),
    ...(intent.or_filters?.length
      ? [`- ${intent.or_filters[0].dim} (alternativas): ${intent.or_filters.map(filter => filter.val).join(" ou ")}`]
      : []),
    ...(intent.country_scope_label ? [`- Região: ${intent.country_scope_label}`] : []),
    ...(intent.preco_min_usd != null || intent.preco_max_usd != null
      ? [`- Preço US$/C9L: ${
        intent.preco_min_usd === 0 && intent.preco_max_usd != null
          ? `≤ ${intent.preco_max_usd}`
          : intent.preco_max_usd == null || intent.preco_max_usd >= 1_000_000
            ? `≥ ${intent.preco_min_usd ?? 0}`
            : `${intent.preco_min_usd ?? "sem mínimo"}–${intent.preco_max_usd}`
      }`]
      : []),
  ];
  const basePeriod = intent.rolling_months
    ? `${intent.rolling_months} meses mais recentes e fechados`
    : intent.ano_inicio || intent.ano_fim
      ? `${intent.ano_inicio ?? intent.ano_fim}–${intent.ano_fim ?? intent.ano_inicio}`
      : intent.ano
        ? String(intent.ano)
        : "período selecionado";
  const period = intent.mes != null && !intent.rolling_months
    ? `${basePeriod}, mês ${intent.mes}${intent.mes_fim != null && intent.mes_fim !== intent.mes ? `–${intent.mes_fim}` : ""}`
    : basePeriod;
  const metricLabels = metrics.map(metric =>
    metric === "volume"
      ? confidentialRanking ? "participação no volume C9L (%)" : "volume C9L"
      : confidentialRanking ? "participação no valor FOB (%)" : "valor FOB"
  );
  const limitLine = intent.single_value ? [] : [`- ${lang === "es" ? "Límite" : "Limite"}: Top ${intent.top_n ?? 15}`];
  if (lang === "es") {
    return {
      answer: [
        "**Confirma tu investigación antes de consultar los datos**",
        "",
        ...filterLines,
        `- Período: ${period}`,
        `- Dimensiones: ${dimensions.join(", ")}`,
        ...limitLine,
        `- Métricas: ${metricLabels.join(" y ")}; precio medio US$/C9L cuando esté disponible`,
        "",
        "Todavía no consulté los datos ni desconté créditos. ¿Está correcto este entendimiento?",
      ].join("\n"),
      suggestions: ["Confirmar y consultar — 1 crédito", "Modificar investigación", "Cancelar"],
    };
  }
  return {
    answer: [
      "**Confira sua pesquisa antes de consultar os dados**",
      "",
      ...filterLines,
      `- Período: ${period}`,
      `- Dimensões: ${dimensions.join(", ")}`,
      ...limitLine,
      `- Métricas: ${metricLabels.join(" e ")}; preço médio US$/C9L quando disponível`,
      "",
      "Ainda não consultei os dados nem descontei créditos. Esse entendimento está correto?",
    ].join("\n"),
    suggestions: ["Confirmar e consultar — 1 crédito", "Alterar pesquisa", "Cancelar"],
  };
}

export async function loadPendingBrasilImportsGeographyClarification(
  sessionId: string | undefined,
  userId: string,
): Promise<PendingBrasilImportsGeographyClarification | null> {
  if (!sessionId) return null;
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  return parsePendingBrasilImportsGeographyClarification((data as any)?.filtros);
}

export async function savePendingBrasilImportsGeographyClarification(
  sessionId: string,
  userId: string,
  pending: PendingBrasilImportsGeographyClarification,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({
      filtros: {
        ...((data as any).filtros ?? {}),
        _pendingBrasilImportsGeographyClarification: pending,
      },
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
}

export async function clearPendingBrasilImportsGeographyClarification(
  sessionId: string,
  userId: string,
): Promise<void> {
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  const { _pendingBrasilImportsGeographyClarification: _pending, ...remainingFiltros } = (data as any).filtros ?? {};
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({ filtros: remainingFiltros })
    .eq("id", sessionId)
    .eq("user_id", userId);
}
