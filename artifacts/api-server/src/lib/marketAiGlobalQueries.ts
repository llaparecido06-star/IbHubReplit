// Consultas à base global de comércio exterior e totais exatos (também usados pelas consultas do Brasil).
import { toSlug, PAIS_LABELS, getTradePriceInfo, FILTERED_RPC_DIMENSIONS } from "./marketAiRouter.js";
import { type SessionFiltros, buildPeriodFilter, emptyResultMsg, toolFailureMsg, unsupportedToolFilterMsg, retailNum } from "./marketAiQueryBasics.js";
import { normalizeGeoValue, stripAccents, normalizePaisOrigem, mergeCountryRows } from "./marketAiGeoNormalization.js";
import { supabaseAdmin } from "./marketAiClients.js";
import { normalizeIntentDimensionForRpc, type ValidatedRankingIntent, marketAiRankingMaxLimit } from "./marketAiIntent.js";
import { canDisplayAbsoluteMetricsForDimension, canDisplayAbsoluteMetricsForScope, confidentialAbsoluteMetricsMsg, exactTotalsUnavailableMsg, formatCompactAbsolute, formatGenericResult, normalizeGlobalCx9l, formatGlobalAbsoluteTotals, formatMarketEvolutionGrowthLine, calculateExactGrowth } from "./marketAiResultFormatting.js";
import { getBaseCoverage } from "./marketAiBaseInfo.js";
import { resolveDefaultEvolutionYearRange } from "./marketAiQuestionIntent.js";

/**
 * Calls the closed SQL registry for a row-level price filter before aggregation.
 * This path intentionally never falls back to a segment or unfiltered ranking.
 */
/** Converts the app's session direction to the exact values stored in market_global. */
export function canonicalGlobalDirection(raw: unknown): "IMPORTACAO" | "EXPORTACAO" | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value === "imp" || value === "importacao" || value === "importação") return "IMPORTACAO";
  if (value === "exp" || value === "exportacao" || value === "exportação") return "EXPORTACAO";
  return null;
}

/** @internal exported for deterministic availability-question tests. */
export function extractGlobalAvailabilityCountry(question: string): string | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(?:esta|existe|consta|aparece|tem|possui|ha)\b[\s\S]*\b(?:base|dados|registros?)\b|\b(?:base|dados|registros?)\b[\s\S]*\b(?:esta|existe|consta|aparece|tem|possui|ha)\b/.test(normalized)) {
    return null;
  }
  const leading = question.match(
    /^\s*(?:o\s+pa[ií]s\s+)?([\p{L}][\p{L}\s'’-]*?)\s+(?:est[aá]|existe|consta|aparece|tem|possui)(?=\s|[?.!,;:]|$)/iu,
  )?.[1];
  const embedded = question.match(
    /\b(?:dados|registros?)\s+(?:de|do|da)\s+([\p{L}][\p{L}\s'’-]*?)(?=\s+(?:na|no|em)\s+(?:base|banco)|[?.!,;:]|$)/iu,
  )?.[1];
  const country = (leading ?? embedded)?.trim();
  return country && country.length >= 2 ? country : null;
}

/** @internal exported for role-ambiguity tests. */
export function extractGlobalImporterScopeCountry(question: string): string | null {
  if (/\b(?:origem|origin[aá]rios?|provenientes?|exporta[cç][aã]o|exportadores?)\b/i.test(question)) {
    return null;
  }
  const match = question.match(
    /\b(?:importadores?|importa[cç][oõ]es?|compras?)\s+(?:de|do|da|dos|das)\s+([\p{L}][\p{L}\s'’-]*?)(?=[?.!,;:]|$)/iu,
  );
  return match?.[1]?.trim() || null;
}

/** @internal exported for deterministic unsupported-scope tests. */
export function getGlobalUnsupportedBusinessDimensions(question: string): string[] {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const unsupported: string[] = [];
  if (/\b(?:marca|marcas|brand|brands)\b/.test(normalized)) unsupported.push("marca");
  if (/\b(?:produtor|produtores|producer|producers|vinicola|vinicolas|bodega|bodegas)\b/.test(normalized)) {
    unsupported.push("produtor/vinícola");
  }
  if (/\b(?:distribuidor|distribuidores|distributor|distributors)\b/.test(normalized)) {
    unsupported.push("distribuidor");
  }
  if (/\b(?:regiao|regioes|subregiao|subregioes|region|regions)\b/.test(normalized)) {
    unsupported.push("região vitivinícola");
  }
  return unsupported;
}

/** @internal exported for deterministic bare-country clarification tests. */
export function extractBareGlobalCountry(question: string): string | null {
  const candidate = question.trim().replace(/[?.!,;:]+$/g, "").trim();
  if (!candidate || candidate.split(/\s+/).length > 3) return null;
  const slug = toSlug(candidate);
  const country = PAIS_LABELS[slug];
  return country && slug !== "global" ? country : null;
}

export function formatGlobalUnsupportedBusinessDimensions(dimensions: string[]): string {
  const requested = dimensions.join(", ");
  return `A base Global não possui dados por ${requested}. Ela permite análises por país importador (país-base), país de origem e categoria ou código HTS. Por isso, não consigo analisar marcas, empresas importadoras ou regiões como Rioja nesta base sem inventar dados. Nenhum crédito foi descontado.`;
}

interface GlobalCountryAvailability {
  country: string;
  asImporterBase: boolean;
  asOrigin: boolean;
}

export function formatGlobalCountryAvailability(result: GlobalCountryAvailability): string {
  if (result.asImporterBase && result.asOrigin) {
    return `Sim. **${result.country}** aparece na base Global tanto como país importador (país-base) quanto como país de origem.`;
  }
  if (result.asImporterBase) {
    return `Sim. **${result.country}** aparece na base Global como país importador (país-base), mas não como país de origem.`;
  }
  if (result.asOrigin) {
    return `Sim. **${result.country}** aparece na base Global como país de origem, mas não como país importador (país-base).`;
  }
  return `Não encontrei **${result.country}** na base Global nem como país importador (país-base), nem como país de origem.`;
}

export async function queryGlobalCountryAvailability(
  country: string,
  filtros: SessionFiltros,
): Promise<GlobalCountryAvailability> {
  const canonicalCountry = normalizeGeoValue(country, "market_global");
  const unboundedFilters: SessionFiltros = {
    ...filtros,
    periodo: undefined,
    periodoConfig: null,
  };
  const [importerResult, originResult] = await Promise.all([
    supabaseAdmin.rpc(
      "market_global_exact_trade_totals",
      buildExactTradeTotalsRpcParams(
        "market_global",
        {},
        unboundedFilters,
        [{ dim: "pais_base", val: canonicalCountry }],
      ),
    ),
    supabaseAdmin.rpc(
      "market_global_exact_trade_totals",
      buildExactTradeTotalsRpcParams(
        "market_global",
        {},
        unboundedFilters,
        [{ dim: "pais_origem", val: canonicalCountry }],
      ),
    ),
  ]);
  if (importerResult.error) throw importerResult.error;
  if (originResult.error) throw originResult.error;
  const hasTotals = (data: unknown): boolean => {
    const row = ((data as any[] | null) ?? [])[0];
    return Number(row?.total_fob) > 0 || Number(row?.total_cx9l) > 0;
  };
  return {
    country: country.trim().toLocaleUpperCase("pt-BR"),
    asImporterBase: hasTotals(importerResult.data),
    asOrigin: hasTotals(originResult.data),
  };
}

/** @internal exported for contract tests of exact price filtering. */
export function buildExactTradePriceRangeRpcParams(
  tableName: string,
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Record<string, unknown> {
  const period = buildPeriodFilter(filtros);
  return {
    p_base: tableName,
    p_dimension: normalizeIntentDimensionForRpc(String(args.dimension ?? "rotulo"), tableName),
    p_ano_inicio: args.ano ?? period.anoMin ?? null,
    p_ano_fim: args.ano_fim ?? (args.ano ?? period.anoMax ?? null),
    p_mes_min: args.mes ?? period.mesMin ?? null,
    p_mes_max: args.mes_fim ?? args.mes ?? period.mesMax ?? null,
    p_top_n: args.top_n ?? 15,
    p_rank_by: args.rank_by ?? "value",
    p_filters: filters,
    p_preco_min_usd: Number(args.preco_min_usd),
    p_preco_max_usd: Number(args.preco_max_usd),
    // The shared price-range RPC ignores this for non-Global tables. In Global,
    // it is mandatory to keep import and export rows from being mixed.
    p_direcao: tableName === "market_global" ? canonicalGlobalDirection(filtros.direcao) : null,
  };
}

/**
 * Builds the source-row aggregate used for absolute value and volume totals.
 * Unlike ranking RPCs, this RPC never derives FOB/CIF from a rounded average.
 */
export function buildExactTradeTotalsRpcParams(
  tableName: string,
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Record<string, unknown> {
  const period = buildPeriodFilter(filtros);
  const hasProducts = Array.isArray(filtros.produtos) && filtros.produtos.length > 0;
  return {
    p_base: tableName,
    p_ano_inicio: args.ano ?? period.anoMin ?? null,
    p_ano_fim: args.ano_fim ?? (args.ano ?? period.anoMax ?? null),
    p_mes_min: args.mes ?? period.mesMin ?? null,
    p_mes_max: args.mes_fim ?? args.mes ?? period.mesMax ?? null,
    ...(args.rolling_months != null ? { p_rolling_months: args.rolling_months } : {}),
    p_filters: filters,
    // Only Brasil Importação has a session-level product selector in its
    // ranking RPC. Keep the aggregate scope identical to the ranking scope.
    p_produtos: tableName === "market_brasil_imports" && hasProducts ? filtros.produtos : null,
    p_preco_min_usd: args.preco_min_usd ?? null,
    p_preco_max_usd: args.preco_max_usd ?? null,
    p_direcao: tableName === "market_global" ? canonicalGlobalDirection(filtros.direcao) : null,
  };
}

export async function queryExactSinglePublicAggregateTotals(
  tableName: string,
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
): Promise<{ row?: { total_fob?: unknown; total_cx9l?: unknown }; error?: string }> {
  const publicAggregateScope = tableName === "EXP_ARGENTINA"
    ? intent.dimension === "tipo"
      && intent.filters.every(filter => canDisplayAbsoluteMetricsForDimension(filter.dim))
    : canDisplayAbsoluteMetricsForScope(intent.dimension, intent.filters);
  if (!publicAggregateScope) {
    return { error: confidentialAbsoluteMetricsMsg() };
  }
  const coverage = tableName === "EXP_ARGENTINA"
    ? await getBaseCoverage(tableName).catch(() => null)
    : null;
  const latestYear = coverage?.anoMax ?? new Date().getFullYear();
  const latestMonth = coverage?.ultimoMes ?? 12;
  const exactArgs = {
    ...buildExactAggregatePeriodArgs(intent, {
    anoMax: latestYear,
    ultimoMes: latestMonth,
    }),
    preco_min_usd: intent.preco_min_usd,
    preco_max_usd: intent.preco_max_usd,
  };
  const { data, error } = await supabaseAdmin.rpc(
    "market_ai_exact_trade_totals",
    buildExactTradeTotalsRpcParams(
      tableName,
      exactArgs,
      filtros,
      intent.filters,
    ),
  );
  if (error) return { error: exactTotalsUnavailableMsg(error) };
  const row = ((data as any[] | null) ?? [])[0] as
    | { total_fob?: unknown; total_cx9l?: unknown }
    | undefined;
  const fob = Number(row?.total_fob);
  const volume = Number(row?.total_cx9l);
  if (!Number.isFinite(fob) || !Number.isFinite(volume)) {
    return { error: exactTotalsUnavailableMsg("A agregação não retornou os totais esperados.") };
  }
  return { row };
}

export async function queryExactSinglePublicAggregate(
  tableName: string,
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
): Promise<string> {
  const result = await queryExactSinglePublicAggregateTotals(tableName, intent, filtros);
  if (result.error) return result.error;
  const row = result.row ?? {};
  const fob = Number(row.total_fob);
  const volume = Number(row.total_cx9l);
  if (fob === 0 && volume === 0) return emptyResultMsg();
  const metric = intent.metric ?? (intent.rank_by === "volume" ? "volume" : "value");
  const lines = [
    metric === "value" || metric === "both"
      ? `• Valor FOB importado: US$ ${formatCompactAbsolute(fob)}`
      : null,
    metric === "volume" || metric === "both"
      ? `• Volume importado: ${formatCompactAbsolute(volume)} C9L`
      : null,
    fob > 0 && volume > 0
      ? `• Preço médio ponderado: US$ ${(fob / volume).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}/C9L`
      : null,
  ].filter((line): line is string => Boolean(line));
  return lines.join("\n");
}

export function buildExactAggregatePeriodArgs(
  intent: Pick<ValidatedRankingIntent, "ano" | "ano_fim" | "mes" | "mes_fim" | "rolling_months" | "ytd">,
  coverage: { anoMax?: number | null; ultimoMes?: number | null },
): Record<string, unknown> {
  const latestYear = coverage.anoMax ?? new Date().getFullYear();
  const latestMonth = coverage.ultimoMes ?? 12;
  const rollingMonths = intent.rolling_months;
  const rollingStart = rollingMonths
    ? (() => {
      const end = latestYear * 12 + latestMonth;
      const start = end - rollingMonths + 1;
      return { year: Math.floor((start - 1) / 12), month: ((start - 1) % 12) + 1 };
    })()
    : null;
  return {
    ano: intent.ano ?? (rollingStart ? rollingStart.year : intent.ytd ? latestYear : undefined),
    ano_fim: intent.ano_fim ?? (rollingStart ? latestYear : intent.ytd ? latestYear : undefined),
    mes: intent.mes ?? (rollingStart ? rollingStart.month : intent.ytd ? 1 : undefined),
    mes_fim: intent.mes_fim ?? (rollingStart ? latestMonth : intent.ytd ? latestMonth : undefined),
    rolling_months: rollingMonths,
  };
}

export async function queryExactSinglePublicShare(
  tableName: string,
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
): Promise<string> {
  const entityFilter = intent.filters.find(filter => filter.dim === intent.dimension);
  if (!entityFilter) return exactTotalsUnavailableMsg("A entidade solicitada não foi preservada no recorte.");
  const denominatorFilters = intent.filters.filter(filter => filter !== entityFilter);
  const args = {
    ano: intent.ano ?? intent.ano_inicio,
    ano_fim: intent.ano_fim,
    mes: intent.mes,
    mes_fim: intent.mes_fim,
    rolling_months: intent.rolling_months,
    preco_min_usd: intent.preco_min_usd,
    preco_max_usd: intent.preco_max_usd,
  };
  const [numeratorResult, denominatorResult] = await Promise.all([
    supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams(tableName, args, filtros, intent.filters),
    ),
    supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams(tableName, args, filtros, denominatorFilters),
    ),
  ]);
  if (numeratorResult.error) return exactTotalsUnavailableMsg(numeratorResult.error);
  if (denominatorResult.error) return exactTotalsUnavailableMsg(denominatorResult.error);
  const numerator = ((numeratorResult.data as any[] | null) ?? [])[0];
  const denominator = ((denominatorResult.data as any[] | null) ?? [])[0];
  const numeratorValue = intent.rank_by === "volume"
    ? Number(numerator?.total_cx9l)
    : Number(numerator?.total_fob);
  const denominatorValue = intent.rank_by === "volume"
    ? Number(denominator?.total_cx9l)
    : Number(denominator?.total_fob);
  if (!Number.isFinite(numeratorValue) || !Number.isFinite(denominatorValue) || denominatorValue <= 0) {
    return exactTotalsUnavailableMsg("A agregação não retornou um denominador válido.");
  }
  if (numeratorValue <= 0) return emptyResultMsg();
  const metricLabel = intent.rank_by === "volume"
    ? "do volume (C9L)"
    : "do faturamento (valor FOB)";
  return `**${entityFilter.val}:** ${((numeratorValue / denominatorValue) * 100).toFixed(1)}% ${metricLabel} no recorte consultado.`;
}

export async function queryExactTradePriceRange(
  tableName: string,
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Promise<string> {
  const info = getTradePriceInfo(tableName);
  if (!info) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Esta base não possui preço e volume suficientes para analisar uma faixa numérica. Explique isso ao usuário e não retorne um ranking mais amplo.";
  }
  const min = Number(args.preco_min_usd);
  const max = Number(args.preco_max_usd);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || min > max) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Informe uma faixa de preço válida, com mínimo e máximo em US$/C9L.";
  }

  const exactPriceRpc = tableName === "market_global"
    ? "market_global_exact_trade_price_range"
    : "market_ai_exact_trade_price_range";
  const { data, error } = await supabaseAdmin.rpc(
    exactPriceRpc,
    buildExactTradePriceRangeRpcParams(tableName, { ...args, preco_min_usd: min, preco_max_usd: max }, filtros, filters),
  );
  if (error) {
    if (
      tableName === "market_global"
      && (
        isGlobalFilteredRpcUnavailable(error)
        || /could not find the function\s+public\.(?:market_global_exact_trade_price_range|market_ai_exact_trade_price_range)/i.test(error.message)
      )
    ) {
      return queryGlobalDirectRanking({ ...args, filters }, filtros);
    }
    return toolFailureMsg(error.message);
  }
  if (!data || (data as any[]).length === 0) return emptyResultMsg();

  const label = info.metric === "CIF" ? "CIF" : "FOB";
  const dimension = String(args.dimension ?? "resultado");
  return `**Faixa exata de preço ${label}: US$ ${min.toFixed(2)}–US$ ${max.toFixed(2)}/C9L.**\n${formatGenericResult(data as any[], dimension, args.rank_by, {
    limit: Number(args.top_n) || 15,
    maxLimit: marketAiRankingMaxLimit(tableName),
  })}`;
}

/** @internal exported for unit tests and to keep normal and price paths in lockstep. */
export function buildGlobalRankingRpcParams(
  args: any,
  filtros: SessionFiltros,
): {
  dimension: string;
  topN: number;
  filters: Array<{ dim: string; val: string }>;
  params: Record<string, unknown>;
} {
  const requested = normalizeIntentDimensionForRpc(String(args.dimension ?? "pais_origem"), "market_global");
  // Keep an invalid dimension visible to the caller. Silently changing it to
  // pais_origem turns unsupported requests (for example, "marca") into a
  // valid-looking but semantically unrelated ranking.
  const dimension = requested;
  const topN = Math.min(Math.max(Number(args.top_n) || 15, 1), 50);
  const period = buildPeriodFilter(filtros);
  const filters = (Array.isArray(args.filters) ? args.filters : [])
    .map((filter: any) => ({
      dim: normalizeIntentDimensionForRpc(String(filter?.dim ?? ""), "market_global"),
      val: String(filter?.val ?? "").trim(),
    }))
    .filter((filter: { dim: string; val: string }) => Boolean(filter.val))
    .slice(0, 6);

  // Legacy tool arguments may still provide pais_base outside `filters`.
  if (args.pais_base && !filters.some((filter: { dim: string }) => filter.dim === "pais_base")) {
    filters.push({ dim: "pais_base", val: String(args.pais_base) });
  }

  const params: Record<string, unknown> = {
    p_dimension: dimension,
    p_ano: args.ano ?? period.anoMin ?? null,
    p_mes: args.mes ?? period.mesMin ?? null,
    p_mes_fim: args.mes_fim ?? args.mes ?? period.mesMax ?? null,
    p_top_n: dimension === "pais_origem" ? Math.min(topN * 4, 100) : topN,
    p_rank_by: args.rank_by === "volume" ? "volume" : "value",
    p_ano_fim: args.ano_fim ?? (args.ano ?? period.anoMax ?? null),
    p_direcao: canonicalGlobalDirection(filtros.direcao),
  };
  filters.forEach((filter: { dim: string; val: string }, index: number) => {
    params[`p_filter_dim_${index + 1}`] = filter.dim;
    params[`p_filter_val_${index + 1}`] = filter.val;
  });
  return { dimension, topN, filters, params };
}

const GLOBAL_REGION_SOURCE_COUNTRY_ALIASES: Record<string, string[]> = {
  BELIZE: ["BELIZE"],
  "COSTA RICA": ["COSTA RICA"],
  "EL SALVADOR": ["EL SALVADOR"],
  GUATEMALA: ["GUATEMALA"],
  HONDURAS: ["HONDURAS"],
  NICARAGUA: ["NICARAGUA"],
  PANAMA: ["PANAMA", "PANAMÁ"],
  ARGENTINA: ["ARGENTINA"],
  BOLIVIA: ["BOLIVIA", "BOLÍVIA"],
  BRASIL: ["BRASIL", "BRAZIL"],
  CHILE: ["CHILE"],
  COLOMBIA: ["COLOMBIA", "COLÔMBIA"],
  EQUADOR: ["EQUADOR", "ECUADOR"],
  GUIANA: ["GUIANA", "GUYANA"],
  "GUIANA FRANCESA": ["GUIANA FRANCESA", "FRENCH GUIANA"],
  PARAGUAI: ["PARAGUAI", "PARAGUAY"],
  PERU: ["PERU"],
  SURINAME: ["SURINAME"],
  URUGUAI: ["URUGUAI", "URUGUAY"],
  VENEZUELA: ["VENEZUELA"],
};

function normalizedGlobalRegionCountry(value: unknown): string {
  return stripAccents(normalizePaisOrigem(String(value ?? "")))
    .toUpperCase()
    .trim();
}

/** @internal exported for regional-scope regression tests. */
export function globalRegionSourceCountryValues(countryScope: unknown): string[] {
  if (!Array.isArray(countryScope)) return [];
  return [...new Set(countryScope.flatMap(country => {
    const normalized = normalizedGlobalRegionCountry(country);
    return GLOBAL_REGION_SOURCE_COUNTRY_ALIASES[normalized] ?? [String(country).trim()];
  }).filter(Boolean))];
}

/** Makes the filtered denominator explicit so synthesis cannot present it as worldwide share. */
export function formatGlobalRankingScopeNote(
  filters: Array<{ dim: string; val: string }>,
  rankBy: unknown = "value",
  countryScopeLabel?: string,
): string {
  if (!filters.length && !countryScopeLabel) return "";
  const labels: Record<string, string> = {
    pais_base: "país importador",
    pais_origem: "país de origem",
    categoria_hts: "categoria HTS",
    codigo_hts: "código HTS",
  };
  const metric = rankBy === "volume"
    ? "participação do volume (C9L)"
    : "participação do faturamento (valor FOB)";
  const scopeParts = filters
    .map(filter => `${labels[filter.dim] ?? filter.dim} = ${filter.val}`)
  if (countryScopeLabel) scopeParts.push(`região dos países importadores = ${countryScopeLabel}`);
  const scope = scopeParts.join("; ");
  return `**Share do ranking: ${metric}, recalculada somente dentro do recorte ${scope}.**\n`;
}

/** Detects a Global RPC absent from the deployed schema or PostgREST cache. */
export function isGlobalFilteredRpcUnavailable(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  return candidate?.code === "PGRST202"
    || /could not find the function\s+public\.market_global_filtered/i.test(String(candidate?.message ?? ""));
}

const GLOBAL_DIMENSION_COLUMNS: Record<string, string> = {
  pais_base: "país base",
  pais_origem: "País de Origem",
  categoria_hts: "DESCRICAO HTS",
  codigo_hts: "Código HTS",
};

function globalMonthMatches(rawValue: unknown, minMonth: unknown, maxMonth: unknown): boolean {
  if (minMonth == null && maxMonth == null) return true;
  const raw = stripAccents(String(rawValue ?? "")).trim().toUpperCase();
  const numeric = Number(raw);
  if (Number.isInteger(numeric)) {
    return (minMonth == null || numeric >= Number(minMonth))
      && (maxMonth == null || numeric <= Number(maxMonth));
  }
  if (raw === "J-OUT") {
    return (minMonth == null || 10 >= Number(minMonth))
      && (maxMonth == null || 1 <= Number(maxMonth));
  }
  const monthMap: Record<string, number> = {
    JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
    JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
  };
  const matches = [...raw.matchAll(/JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ/g)]
    .map(match => monthMap[match[0]])
    .filter((month): month is number => Number.isInteger(month));
  if (!matches.length) return false;
  const start = Math.min(...matches);
  const end = Math.max(...matches);
  return (minMonth == null || end >= Number(minMonth))
    && (maxMonth == null || start <= Number(maxMonth));
}

/**
 * Fallback for an un-applied market_global_filtered migration. It uses the
 * authoritative source rows, applies the same scope and filters, then computes
 * share and weighted price locally.
 */
export async function queryGlobalDirectRanking(args: any, filtros: SessionFiltros): Promise<string> {
  const { dimension, topN, filters, params } = buildGlobalRankingRpcParams(args, filtros);
  const countryScope = Array.isArray(args.country_scope)
    ? args.country_scope.map(normalizedGlobalRegionCountry).filter(Boolean)
    : [];
  const countryScopeSet = new Set(countryScope);
  const countrySourceValues = globalRegionSourceCountryValues(args.country_scope);
  const entityColumn = GLOBAL_DIMENSION_COLUMNS[dimension];
  if (!entityColumn) return unsupportedToolFilterMsg([dimension]);
  // market_global has hundreds of thousands of source rows. An unscoped
  // fallback would be slower and less reliable than a clear requirement to
  // publish the aggregate RPC. Narrow, row-level lookups remain available.
  const hasNarrowScope = filters.length > 0
    || params.p_ano != null
    || params.p_mes != null
    || args.preco_min_usd != null
    || args.preco_max_usd != null;
  if (!hasNarrowScope) {
    return "⚠️ O ranking Global completo depende da agregação `market_global_filtered`, que ainda não está publicada no banco conectado. A migração v161 precisa ser aplicada antes de calcular um ranking geral por país-base com segurança.";
  }

  const groups = new Map<string, { fob: number; cx9l: number }>();
  const PAGE = 1_000;
  const MAX_ROWS = 100_000;
  let offset = 0;
  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_global" as any)
      .select('"ANO","MÊS","IMP/EXP","País de Origem","país base","DESCRICAO HTS","Código HTS","FOB US$","CX9L"')
      .order('"ANO"', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (params.p_ano != null) query = query.gte('"ANO"', params.p_ano);
    if (params.p_ano_fim != null) query = query.lte('"ANO"', params.p_ano_fim);
    if (params.p_direcao) query = query.eq('"IMP/EXP"', params.p_direcao);
    if (countrySourceValues.length > 0) query = query.in('"país base"', countrySourceValues);
    for (const filter of filters) {
      const column = GLOBAL_DIMENSION_COLUMNS[filter.dim];
      if (!column) return unsupportedToolFilterMsg([filter.dim]);
      const expected = /pais/.test(filter.dim)
        ? normalizeGeoValue(filter.val, "market_global")
        : filter.val;
      query = query.ilike(`"${column}"`, `%${expected}%`);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const sourceRows = (data as any[] | null) ?? [];
    for (const row of sourceRows) {
      if (!globalMonthMatches(row["MÊS"], params.p_mes, params.p_mes_fim)) continue;
      if (
        countryScopeSet.size > 0
        && !countryScopeSet.has(normalizedGlobalRegionCountry(row["país base"]))
      ) continue;
      const matchesFilters = filters.every(filter => {
        const column = GLOBAL_DIMENSION_COLUMNS[filter.dim];
        if (!column) return false;
        const expected = /pais/.test(filter.dim)
          ? normalizeGeoValue(filter.val, "market_global")
          : filter.val;
        return stripAccents(String(row[column] ?? "")).toLowerCase()
          .includes(stripAccents(expected).toLowerCase());
      });
      if (!matchesFilters) continue;

      const rawEntity = String(row[entityColumn] ?? "").trim();
      const entity = /pais/.test(dimension) ? normalizePaisOrigem(rawEntity) : rawEntity;
      const fob = retailNum(row["FOB US$"]);
      const cx9l = normalizeGlobalCx9l(fob, retailNum(row.CX9L));
      if (!entity || entity === "-" || !Number.isFinite(fob) || fob <= 0) continue;
      const unitPrice = cx9l > 0 ? fob / cx9l : NaN;
      if (
        (args.preco_min_usd != null || args.preco_max_usd != null)
        && (
          !Number.isFinite(unitPrice)
          || (args.preco_min_usd != null && unitPrice < Number(args.preco_min_usd))
          || (args.preco_max_usd != null && unitPrice > Number(args.preco_max_usd))
        )
      ) continue;
      const group = groups.get(entity) ?? { fob: 0, cx9l: 0 };
      group.fob += fob;
      group.cx9l += Number.isFinite(cx9l) && cx9l > 0 ? cx9l : 0;
      groups.set(entity, group);
    }
    if (sourceRows.length < PAGE) break;
    offset += sourceRows.length;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta global excedeu o limite seguro de registros.");
  const rankByVolume = params.p_rank_by === "volume";
  const total = [...groups.values()].reduce((sum, group) => sum + (rankByVolume ? group.cx9l : group.fob), 0);
  if (!(total > 0)) return emptyResultMsg();

  const rows = [...groups.entries()]
    .map(([entity, group]) => ({
      entity,
      share_pct: (rankByVolume ? group.cx9l : group.fob) / total * 100,
      avg_price_c9l: group.cx9l > 0 ? group.fob / group.cx9l : null,
      volume_cx9l: group.cx9l,
      fob_usd: group.fob,
    }))
    .filter(row => Number.isFinite(row.share_pct))
    .sort((a, b) => b.share_pct - a.share_pct)
    .slice(0, topN);

  if (!rows.length) return emptyResultMsg();
  const label = {
    pais_base: "países importadores (país-base)",
    pais_origem: "países de origem/exportadores",
    categoria_hts: "categorias HTS",
    codigo_hts: "códigos HTS",
  }[dimension] ?? dimension;
  const priceHeading = args.preco_min_usd != null && args.preco_max_usd != null
    ? `**Faixa exata de preço FOB: US$ ${Number(args.preco_min_usd).toFixed(2)}–US$ ${Number(args.preco_max_usd).toFixed(2)}/C9L.**\n`
    : "";
  const scopeNote = formatGlobalRankingScopeNote(filters, params.p_rank_by, args.country_scope_label);
  return `${priceHeading}${scopeNote}**Ranking global — ${label}:**\n${formatGenericResult(rows, dimension, params.p_rank_by)}`;
}

export async function queryGlobalRankings(args: any, filtros: SessionFiltros): Promise<string> {
  const { dimension, topN, filters, params } = buildGlobalRankingRpcParams(args, filtros);
  const supported = new Set(FILTERED_RPC_DIMENSIONS.market_global ?? []);
  const unsupported = [
    ...(!supported.has(dimension) ? [dimension] : []),
    ...filters.filter(filter => !supported.has(filter.dim)).map(filter => filter.dim),
  ];
  if (unsupported.length) return unsupportedToolFilterMsg([...new Set(unsupported)]);
  if (Array.isArray(args.country_scope) && args.country_scope.length > 0) {
    return queryGlobalDirectRanking({ ...args, dimension, top_n: topN, filters }, filtros);
  }
  if (args.preco_min_usd != null || args.preco_max_usd != null) {
    return queryExactTradePriceRange(
      "market_global",
      { ...args, dimension, top_n: topN, rank_by: args.rank_by === "volume" ? "volume" : "value" },
      filtros,
      filters,
    );
  }

  const { data, error } = await supabaseAdmin.rpc("market_global_filtered", params);
  if (error) {
    if (isGlobalFilteredRpcUnavailable(error)) return queryGlobalDirectRanking({ ...args, filters }, filtros);
    return toolFailureMsg(error.message);
  }
  if (!data || (data as any[]).length === 0) return "Sem dados globais para os filtros selecionados.";

  const rows = dimension === "pais_origem"
    ? mergeCountryRows(data as any[]).slice(0, topN)
    : (data as any[]).slice(0, topN);
  const label = {
    pais_base: "países importadores (país-base)",
    pais_origem: "países de origem/exportadores",
    categoria_hts: "categorias HTS",
    codigo_hts: "códigos HTS",
  }[dimension] ?? dimension;
  const scopeNote = formatGlobalRankingScopeNote(filters, params.p_rank_by, args.country_scope_label);
  return `${scopeNote}**Ranking global — ${label}:**\n${formatGenericResult(rows, dimension, params.p_rank_by)}`;
}

/** @internal exported for the per-year Global time-series contract tests. */
export function buildGlobalCountryTimeSeriesRpcParams(
  ano: number,
  paisBase: string,
  args: any,
  filtros: SessionFiltros,
): Record<string, unknown> {
  return {
    p_dimension: "pais_origem",
    // market_global_filtered accepts an inclusive range. A time-series row is
    // one year, so both bounds must be fixed to avoid cumulative results.
    p_ano: ano,
    p_ano_fim: ano,
    p_mes: null,
    p_mes_fim: null,
    p_top_n: Math.max(args.top_n ?? 5, 10),
    p_rank_by: "value",
    p_filter_dim_1: "pais_base",
    p_filter_val_1: paisBase,
    p_direcao: canonicalGlobalDirection(filtros.direcao),
  };
}

/** Resolves a Global series period, preferring explicit validated tool fields over session scope. */
export function buildGlobalTimeSeriesPeriod(
  args: { ano?: unknown; ano_inicio?: unknown; ano_base?: unknown; ano_a?: unknown; ano_fim?: unknown; ano_cmp?: unknown; ano_b?: unknown; mes?: unknown; mes_fim?: unknown },
  filtros: SessionFiltros,
  latestAvailableYear: number | null = null,
): { anoIni: number; anoFim: number; mesMin: number | null; mesMax: number | null } {
  const sessionPeriod = buildPeriodFilter(filtros);
  const requestedStart = args.ano ?? args.ano_inicio ?? args.ano_base ?? args.ano_a ?? sessionPeriod.anoMin ?? null;
  const requestedEnd = args.ano_fim ?? args.ano_cmp ?? args.ano_b ?? sessionPeriod.anoMax ?? null;
  const { anoIni, anoFim } = resolveDefaultEvolutionYearRange(
    requestedStart,
    requestedEnd,
    latestAvailableYear,
  );

  const mesMin = args.mes == null ? sessionPeriod.mesMin ?? null : Number(args.mes);
  const mesMax = args.mes_fim == null
    ? (args.mes == null ? sessionPeriod.mesMax ?? mesMin : mesMin)
    : Number(args.mes_fim);
  return { anoIni, anoFim, mesMin, mesMax };
}

/**
 * Runs a filtered Global time series as one closed aggregation per year.
 * The legacy Global series RPC has no generic filter contract, so using it for
 * a continuation would silently turn a prior filtered ranking into a worldwide
 * series.
 */
export async function queryScopedGlobalTimeSeries(
  args: any,
  filtros: SessionFiltros,
  sourceQuestion?: string,
): Promise<string> {
  const requestedDim = normalizeIntentDimensionForRpc(String(args.dimension ?? "pais_origem"), "market_global");
  const supported = new Set(FILTERED_RPC_DIMENSIONS.market_global ?? []);
  if (!supported.has(requestedDim)) return unsupportedToolFilterMsg([requestedDim]);
  const dimension = requestedDim;
  const entities: string[] = Array.isArray(args.entities)
    ? args.entities.map((entity: unknown) => String(entity).toLowerCase())
    : [];
  const addEntity = (value: string) => {
    const entity = value.toLowerCase();
    if (!entities.includes(entity)) entities.push(entity);
  };
  const filtersByDimension = new Map<string, { dim: string; val: string }>();
  const exactFiltersByDimension = new Map<string, { dim: string; val: string }>();
  for (const candidate of Array.isArray(args.filters) ? args.filters : []) {
    const filter = candidate as { dim?: unknown; val?: unknown };
    const dim = normalizeIntentDimensionForRpc(String(filter.dim ?? ""), "market_global");
    const val = String(filter.val ?? "").trim();
    if (!dim || !val) continue;
    if (!supported.has(dim)) return unsupportedToolFilterMsg([dim]);
    const normalizedVal = /pais/.test(dim) ? normalizeGeoValue(val, "market_global") : val;
    exactFiltersByDimension.set(dim, { dim, val: normalizedVal });
    if (dim === dimension) {
      addEntity(val);
      continue;
    }
    filtersByDimension.set(dim, {
      dim,
      val: normalizedVal,
    });
  }
  const scopeFilters = [...filtersByDimension.values()];
  const hasPriceScope = args.preco_min_usd != null || args.preco_max_usd != null;
  if (hasPriceScope) {
    const min = Number(args.preco_min_usd);
    const max = Number(args.preco_max_usd);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || min > max) {
      return "⚠️ CONSULTA NÃO DISPONÍVEL. A evolução anual precisa de uma faixa de preço válida em US$/C9L.";
    }
  }

  const coverage = await getBaseCoverage("market_global").catch(() => null);
  const { anoIni, anoFim, mesMin, mesMax } = buildGlobalTimeSeriesPeriod(
    args,
    filtros,
    coverage?.anoMax ?? null,
  );

  const periods: Array<{ ano: number; rows: any[]; fob: number; volume: number; ytdMonthEnd?: number }> = [];
  const topN = Math.min(Math.max(Number(args.top_n) || 5, 1), 50);
  const requestTotals = args.metric === "value" || args.metric === "volume"
    || args.metric === "both"
    || /\b(?:valor(?:es)?|fob|cif|volume(?:s)?|quantidade|quanto\s+foi\s+(?:importado|exportado))\b/i.test(sourceQuestion ?? "");
  const requestGrowth = Boolean(args.growth)
    || /\b(?:crescimento|cresceu|crescer|caiu|tend[eê]ncia|evolu[cç][aã]o|evoluiu|aumentou|diminuiu|varia[cç][aã]o|ano\s+a\s+ano|yoy|year[-\s]?over[-\s]?year)\b/i.test(sourceQuestion ?? "");
  const needsExactEntityScope = requestTotals || requestGrowth;
  if (needsExactEntityScope && entities.length > 1) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Para obter valor, volume ou crescimento exato, consulte uma empresa, marca, rótulo, produtor ou distribuidor por vez; não é seguro somar uma lista de nomes.";
  }
  if (needsExactEntityScope && entities.length === 1 && !exactFiltersByDimension.has(dimension)) {
    const rawEntity = String((args.entities as unknown[] | undefined)?.[0] ?? "").trim();
    const entityValue = /pais/.test(dimension) ? normalizeGeoValue(rawEntity, "market_global") : rawEntity;
    if (entityValue) exactFiltersByDimension.set(dimension, { dim: dimension, val: entityValue });
  }
  const exactScopeFilters = [...exactFiltersByDimension.values()];
  const currentYear = new Date().getFullYear();
  const latestAvailableMonth = coverage?.ultimoMes ?? null;
  const hasExplicitMonthScope = mesMin != null || mesMax != null;
  const partialCurrentYearMonth = !hasExplicitMonthScope
    && anoFim === currentYear
    && latestAvailableMonth != null
    && latestAvailableMonth < 12
    ? latestAvailableMonth
    : null;
  const fetchPeriod = async (
    ano: number,
    periodMesMin: number | null,
    periodMesMax: number | null,
  ): Promise<{ ano: number; rows: any[]; fob: number; volume: number } | string> => {
    const periodArgs = {
      ...args,
      dimension,
      ano,
      ano_fim: ano,
      mes: periodMesMin,
      mes_fim: periodMesMax,
      top_n: topN,
      filters: scopeFilters,
    };
    const result = hasPriceScope
      ? await supabaseAdmin.rpc(
        "market_global_exact_trade_price_range",
        buildExactTradePriceRangeRpcParams("market_global", periodArgs, filtros, scopeFilters),
      )
      : await supabaseAdmin.rpc(
        "market_global_filtered",
        buildGlobalRankingRpcParams(periodArgs, filtros).params,
      );
    if (result.error) return toolFailureMsg(result.error.message);
    const totalsResult = await supabaseAdmin.rpc(
      "market_global_exact_trade_totals",
      buildExactTradeTotalsRpcParams("market_global", periodArgs, filtros, exactScopeFilters),
    );
    if (totalsResult.error) return exactTotalsUnavailableMsg(totalsResult.error);
    const totals = ((totalsResult.data as any[] | null) ?? [])[0] as
      | { total_fob?: unknown; total_cx9l?: unknown }
      | undefined;
    const fob = Number(totals?.total_fob);
    const volume = Number(totals?.total_cx9l);
    if (!Number.isFinite(fob) || !Number.isFinite(volume)) {
      return "⚠️ CONSULTA NÃO DISPONÍVEL. A agregação direta não retornou totais absolutos válidos. Não estime valor ou volume.";
    }
    const rows = /pais/.test(dimension)
      ? mergeCountryRows((result.data as any[]) ?? [])
      : ((result.data as any[]) ?? []);
    return { ano, rows, fob, volume };
  };
  for (let ano = Number(anoIni); ano <= Number(anoFim); ano++) {
    const isPartialCurrentYear = partialCurrentYearMonth != null && ano === anoFim;
    const fetched = await fetchPeriod(
      ano,
      isPartialCurrentYear ? 1 : mesMin,
      isPartialCurrentYear ? partialCurrentYearMonth : mesMax,
    );
    if (typeof fetched === "string") return fetched;
    periods.push({
      ...fetched,
      ytdMonthEnd: isPartialCurrentYear ? partialCurrentYearMonth : undefined,
    });
  }
  let comparablePreviousYtd: { ano: number; rows: any[]; fob: number; volume: number; ytdMonthEnd: number } | null = null;
  if (partialCurrentYearMonth != null && anoFim - 1 >= anoIni) {
    const fetched = await fetchPeriod(anoFim - 1, 1, partialCurrentYearMonth);
    if (typeof fetched === "string") return fetched;
    comparablePreviousYtd = { ...fetched, ytdMonthEnd: partialCurrentYearMonth };
  }
  if (periods.every(period => period.rows.length === 0)) return emptyResultMsg();
  const shareDenominator = args.rank_by === "volume"
    ? "volume total (C9L)"
    : "faturamento total (valor FOB)";
  const lines = periods.map(({ ano, rows, fob, volume, ytdMonthEnd }) => {
    const shown = entities.length
      ? rows.filter(row => entities.some(entity => String(row.entity ?? "").toLowerCase().includes(entity)))
      : rows.slice(0, topN);
    const ranking = shown.length
      ? shown.map(row =>
        `• ${row.entity ?? "?"}: ${Number(row.share_pct ?? 0).toFixed(1)}% share${
          row.avg_price_c9l != null ? `, preço médio US$ ${Number(row.avg_price_c9l).toFixed(1)}/C9L` : ""
        }`
      ).join("\n")
      : rows.length
        ? `A entidade solicitada não apareceu entre as ${rows.length} posições retornadas para este período. Isso não comprova ausência de dados fora do ranking consultado.`
        : "Sem registros para o recorte e período consultados.";
    const totals = requestTotals || requestGrowth
      ? `\n${formatGlobalAbsoluteTotals(fob, volume)}`
      : "";
    const periodLabel = ytdMonthEnd != null ? `${ano} (YTD jan–${ytdMonthEnd})` : String(ano);
    return `**${periodLabel}:**${totals}\n**Denominador do share: ${shareDenominator} no recorte e período acima.**\n${ranking}`;
  });
  const growthLines: string[] = [];
  if (requestGrowth && periods.length > 1) {
    for (let index = 1; index < periods.length; index++) {
      const previous = periods[index - 1];
      const current = periods[index];
      const bothClosedYears = previous.ytdMonthEnd == null && current.ytdMonthEnd == null;
      const sameYtdWindow = previous.ytdMonthEnd != null
        && previous.ytdMonthEnd === current.ytdMonthEnd;
      if (!bothClosedYears && !sameYtdWindow) continue;
      const comparisonLabel = `${current.ano} vs. ${previous.ano}`;
      const previousTotals = { total_fob: previous.fob, total_cx9l: previous.volume };
      const currentTotals = { total_fob: current.fob, total_cx9l: current.volume };
      if (args.metric === "both") {
        const line = formatMarketEvolutionGrowthLine(
          previousTotals,
          currentTotals,
          comparisonLabel,
        );
        if (line) growthLines.push(line);
        continue;
      }
      const requestedMetric: "value" | "volume" = args.metric === "volume" ? "volume" : "value";
      const growth = calculateExactGrowth(
        previousTotals,
        currentTotals,
        requestedMetric,
      );
      if (growth != null) {
        const metricLabel = requestedMetric === "volume" ? "volume" : "valor";
        growthLines.push(`• ${comparisonLabel} (${metricLabel} exato): ${growth >= 0 ? "+" : ""}${growth.toFixed(1)}%`);
      }
    }
    const currentPartial = periods.find(period => period.ytdMonthEnd != null);
    if (currentPartial && comparablePreviousYtd) {
      const line = formatMarketEvolutionGrowthLine(
        { total_fob: comparablePreviousYtd.fob, total_cx9l: comparablePreviousYtd.volume },
        { total_fob: currentPartial.fob, total_cx9l: currentPartial.volume },
        `${currentPartial.ano} vs. ${comparablePreviousYtd.ano} (YTD jan–${currentPartial.ytdMonthEnd})`,
      );
      if (line) growthLines.push(line);
    }
  }
  const note = scopeFilters.length
    ? `\n(share% relativo ao recorte filtrado por ${scopeFilters.map(filter => `${filter.dim}="${filter.val}"`).join(", ")})`
    : "";
  const growthBlock = growthLines.length
    ? `\n\n**Crescimento anual calculado sobre totais exatos:**\n${growthLines.join("\n")}`
    : "";
  return `**Evolução anual por ${dimension} (${anoIni}–${anoFim}):**${note}\n\n${lines.join("\n\n")}${growthBlock}`;
}

export function resolveGlobalTimeSeriesMarketScope(args: {
  pais_base?: unknown;
  filter_dim?: unknown;
  filter_val?: unknown;
  entities?: unknown;
}): { paisBase?: string; entities: string[] } {
  let paisBase = args.pais_base ?? (args.filter_dim === "pais_base" ? args.filter_val : undefined);
  const entities = Array.isArray(args.entities) ? args.entities.map(entity => String(entity)) : [];
  // Some model calls use entities=["Brasil"] for a country market. Convert
  // that to a scope filter so the exact denominator is the Brazilian market.
  if (!paisBase && entities.length === 1) {
    const mercados = new Set(["brasil", "estados unidos", "eua", "reino unido", "japão", "japao", "canadá", "canada", "méxico", "mexico", "colômbia", "colombia", "peru", "panamá", "panama"]);
    if (mercados.has(entities[0].trim().toLowerCase())) {
      return { paisBase: entities[0], entities: [] };
    }
  }
  return { paisBase: paisBase == null ? undefined : String(paisBase), entities };
}

export async function queryGlobalTimeSeries(
  args: any,
  filtros: SessionFiltros,
  sourceQuestion?: string,
): Promise<string> {
  const { paisBase, entities } = resolveGlobalTimeSeriesMarketScope(args);
  const filters = [
    ...(Array.isArray(args.filters) ? args.filters : []),
    ...(paisBase ? [{ dim: "pais_base", val: paisBase }] : []),
  ];
  return queryScopedGlobalTimeSeries({ ...args, entities, filters }, filtros, sourceQuestion);
}

export async function queryGlobalLastPeriod(): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("market_global_last_period");
  if (!error && data && (data as any[]).length > 0) {
    const r = (data as any[])[0];
    const min = r.ano_min ?? r.min_ano ?? r.ano_inicio;
    const max = r.ano_max ?? r.max_ano ?? r.ano_fim;
    return `Período disponível na base global: de ${min} a ${max}.`;
  }
  // Fallback: direct query
  const [minR, maxR] = await Promise.all([
    supabaseAdmin.from("market_global" as any).select('"ANO"').order('"ANO"', { ascending: true }).limit(1),
    supabaseAdmin.from("market_global" as any).select('"ANO"').order('"ANO"', { ascending: false }).limit(1),
  ]);
  const minY = (minR.data as any)?.[0]?.ANO;
  const maxY = (maxR.data as any)?.[0]?.ANO;
  return `Período disponível na base global: de ${minY} a ${maxY}.`;
}
