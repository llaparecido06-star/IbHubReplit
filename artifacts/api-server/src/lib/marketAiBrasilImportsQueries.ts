// Consultas às importações do Brasil e às bases dedicadas por país.
import { type ValidatedRankingIntent, normalizeIntentDimensionForRpc, getMarketQueryFilterLimit, normalizeMarketFilterForTable, getSupportedIntentDimensions, normalizeBrasilImportsFilter, marketAiRankingMaxLimit } from "./marketAiIntent.js";
import { type SessionFiltros, mapDimToColumn, unsupportedToolFilterMsg, applyBrasilImportsDocConstraint, toolFailureMsg, brasilImportsMonthNumber, logicalBrasilImportsDoc, retailNum, buildPeriodFilter, emptyResultMsg, buildExactDenominationPeriod, isSplitChablisDoc, getBrasilImportsPriceSegmentPrefixes } from "./marketAiQueryBasics.js";
import { supabaseAdmin } from "./marketAiClients.js";
import { normalizeGeoValue, normalizeBrasilImportsLabelAlias, mergeCountryRows } from "./marketAiGeoNormalization.js";
import { DEDICATED_FILTERED_RPC, FILTERED_RPC_DIMENSIONS, normalizeDimForTable, getTradePriceInfo, PRODUCT_COLUMN, PERIOD_COLUMN, PARETO_COLUMNS } from "./marketAiRouter.js";
import { requiresExactAbsoluteMetrics, isGlobalEvolutionQuestion, extractEvolutionYearRangeFromQuestion, resolveDefaultEvolutionYearRange, extractRequestedRecentYears, MAX_ROLLING_MONTHS, requestedRankingLimit, findBrasilImportsRankedEntityMatch } from "./marketAiQuestionIntent.js";
import { canDisplayAbsoluteMetricsForDimension, confidentialAbsoluteMetricsMsg, canDisplayAbsoluteMetricsForScope, exactTotalsUnavailableMsg, formatMarketTimeSeriesEntityName, formatCompactAbsolute, formatFocusedAggregatePeriod, formatMarketEvolutionGrowthLine, calculatePriceEvolutionPercent, calculateExactGrowth, formatGenericResult, formatFourNamedWineShares } from "./marketAiResultFormatting.js";
import { getBaseCoverage } from "./marketAiBaseInfo.js";
import { buildExactTradePriceRangeRpcParams, buildExactTradeTotalsRpcParams } from "./marketAiGlobalQueries.js";
import { logger } from "./logger.js";

/**
 * Every Brasil Importação call uses the one canonical signature, which has
 * optional row-level price bounds. Naming both bounds keeps live databases
 * with the former overload deterministic until v162 removes it.
 */
export function buildBrasilImportsFilteredRpcParams(
  params: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...params,
    p_preco_min_usd: null,
    p_preco_max_usd: null,
  };
}

/**
 * Adds a previously validated ranking scope to a temporal tool call. The model
 * still chooses the time range and requested output dimension, while validated
 * filters and row-level price bounds remain the server-owned source of truth.
 */
export function mergeValidatedTimeSeriesScope(
  args: Record<string, unknown>,
  intent: ValidatedRankingIntent,
  tableName: string,
): Record<string, unknown> {
  // Tool arguments are model generated. For a continuation, the server owns
  // the scope: do not let a tool call replace a validated country, producer,
  // category, type, or row-level price range.
  const {
    filters: _modelFilters,
    filter_dim: _modelFilterDim,
    filter_val: _modelFilterVal,
    pais_origem: _modelCountry,
    pais_base: _modelBaseCountry,
    preco_min_usd: _modelPriceMin,
    preco_max_usd: _modelPriceMax,
    ...safeArgs
  } = args;
  void _modelFilters;
  void _modelFilterDim;
  void _modelFilterVal;
  void _modelCountry;
  void _modelBaseCountry;
  void _modelPriceMin;
  void _modelPriceMax;

  return {
    ...safeArgs,
    dimension: args.dimension ?? args.dim ?? intent.dimension,
    filters: intent.filters.map(filter => ({
      dim: normalizeIntentDimensionForRpc(filter.dim, tableName),
      val: filter.val,
    })),
    exclude_filters: intent.exclude_filters?.map(filter => ({ ...filter })),
    rank_by: intent.rank_by,
    metric: args.metric ?? intent.metric ?? (intent.rank_by === "volume" ? "volume" : "value"),
    rank_metrics: intent.rank_metrics,
    growth: args.growth ?? Boolean(intent.ano_inicio != null || intent.ano_fim != null),
    top_n: args.top_n ?? intent.top_n,
    preco_min_usd: intent.preco_min_usd,
    preco_max_usd: intent.preco_max_usd,
  };
}

/**
 * Builds the per-period ranking RPC payload used by dedicated time series.
 * Exact value and volume totals use a separate source-row aggregate, but receive
 * the same validated time scope and filters as these ranking rows.
 */
export function buildDedicatedTimeSeriesRpcParams(
  tableName: string,
  options: {
    dimension: string;
    ano: number;
    mes: number | null;
    mesFim?: number | null;
    topN: number;
    rankBy: string;
    filters: Array<{ dim: string; val: string }>;
    precoMinUsd?: unknown;
    precoMaxUsd?: unknown;
  },
): Record<string, unknown> {
  const isBrasil = tableName === "market_brasil_imports";
  const params: Record<string, unknown> = isBrasil
    ? buildBrasilImportsFilteredRpcParams({
      p_dimension: options.dimension,
      p_ano_corte: options.ano,
      p_ano_fim: options.ano,
      p_mes_min: options.mes,
      p_mes_max: options.mesFim ?? options.mes,
      p_top_n: options.topN,
      p_rank_by: options.rankBy,
    })
    : {
      p_dimension: options.dimension,
      p_ano: options.ano,
      p_mes: options.mes,
      p_mes_fim: options.mesFim ?? options.mes,
      p_top_n: options.topN,
      p_rank_by: options.rankBy,
    };

  options.filters
    .slice(0, getMarketQueryFilterLimit(tableName))
    .forEach((filter, index) => {
      const suffix = index + 1;
      if (isBrasil) {
        params[`p_filter${suffix}_dim`] = filter.dim;
        params[`p_filter${suffix}_val`] = filter.val;
      } else {
        params[`p_filter_dim_${suffix}`] = filter.dim;
        params[`p_filter_val_${suffix}`] = filter.val;
      }
    });
  if (isBrasil) {
    params.p_preco_min_usd = options.precoMinUsd ?? null;
    params.p_preco_max_usd = options.precoMaxUsd ?? null;
  }
  return params;
}

async function queryBrasilImportsDirectTimeSeriesRows(options: {
  dimension: string;
  ano: number;
  mesMin: number | null;
  mesMax: number | null;
  topN: number;
  rankBy: string;
  filters: Array<{ dim: string; val: string }>;
}, filtros: SessionFiltros): Promise<any[] | string> {
  const entityColumn = mapDimToColumn(options.dimension, "market_brasil_imports");
  if (!entityColumn) return unsupportedToolFilterMsg([options.dimension]);
  const groups = new Map<string, { fob: number; c9l: number }>();
  const PAGE = 1_000;
  const MAX_ROWS = 50_000;
  let offset = 0;

  while (offset < MAX_ROWS) {
    const descriptionColumn = options.dimension === "doc"
      ? ',"DESCRICAO DETALHADA DO PRODUTO"'
      : "";
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ID","ANO","MÊS","${entityColumn}"${descriptionColumn},"FOB US$","C9L"`)
      .eq("ANO", options.ano)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const rawFilter of options.filters) {
      const filter = normalizeMarketFilterForTable(
        "market_brasil_imports",
        rawFilter.dim,
        rawFilter.val,
      );
      const column = mapDimToColumn(filter.dim, "market_brasil_imports");
      if (!column) return unsupportedToolFilterMsg([filter.dim]);
      const value = filter.dim === "pais_origem"
        ? normalizeGeoValue(filter.val, "market_brasil_imports")
        : filter.val;
      query = applyBrasilImportsDocConstraint(query, filter.dim, value, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const sourceRows = (data as any[] | null) ?? [];
    for (const row of sourceRows) {
      const month = brasilImportsMonthNumber(row["MÊS"]);
      if ((options.mesMin != null || options.mesMax != null) && month == null) continue;
      if (options.mesMin != null && month != null && month < options.mesMin) continue;
      if (options.mesMax != null && month != null && month > options.mesMax) continue;
      const rawEntity = String(row[entityColumn] ?? "").trim();
      const entity = options.dimension === "doc" && rawEntity
        ? logicalBrasilImportsDoc(
          rawEntity,
          String(row["DESCRICAO DETALHADA DO PRODUTO"] ?? ""),
        )
        : rawEntity || "OUTROS";
      const group = groups.get(entity) ?? { fob: 0, c9l: 0 };
      group.fob += retailNum(row["FOB US$"]);
      group.c9l += retailNum(row.C9L);
      groups.set(entity, group);
    }
    if (sourceRows.length < PAGE) break;
    offset += PAGE;
  }
  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta DOC excedeu o limite seguro de registros.");
  const rankByVolume = options.rankBy === "volume";
  const total = [...groups.values()].reduce(
    (sum, group) => sum + (rankByVolume ? group.c9l : group.fob),
    0,
  );
  if (!(total > 0)) return [];
  return [...groups.entries()]
    .map(([entity, group]) => ({
      entity,
      share_pct: (rankByVolume ? group.c9l : group.fob) / total * 100,
      avg_price_c9l: group.c9l > 0 ? group.fob / group.c9l : null,
      volume_cx9l: group.c9l,
    }))
    .filter(row => Number.isFinite(row.share_pct))
    .sort((left, right) => right.share_pct - left.share_pct)
    .slice(0, options.topN);
}

/**
 * A deployed database can temporarily lack the ranking RPC (or its schema cache
 * can still expose an older signature). The data table remains authoritative, so
 * callers can use the direct, paginated fallback instead of sending this error
 * back into the model's tool loop.
 */
export function isBrasilImportsFilteredRpcUnavailable(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | null;
  return candidate?.code === "PGRST202"
    || /could not find the function\s+public\.market_brasil_imports_filtered/i.test(String(candidate?.message ?? ""));
}

export async function queryDedicatedTimeSeries(
  tableName: string,
  toolName: string,
  args: any,
  period: { anoMin?: number | null; anoMax?: number | null },
  filtros: SessionFiltros,
  sourceQuestion?: string,
): Promise<string> {
  const dedRpc = DEDICATED_FILTERED_RPC[tableName];
  const isBrasil = tableName === "market_brasil_imports";
  const monthly = /\b(?:por\s+m[eê]s|mensal(?:mente)?|m[eê]s\s+a\s+m[eê]s|cada\s+m[eê]s)\b/i.test(sourceQuestion ?? "");
  // Brasil: "marca" → "rotulo" (MARCA COMPLETA); "produtor" → "marca" (MARCA RELATORIO).
  // Keep the logical dimension for user-facing labels so a producer ranking is
  // never described as a brand ranking merely because both share a physical column.
  const logicalDim = String(args.dimension ?? args.dim ?? "tipo");
  const supportedDimensions = tableName === "EXP_ARGENTINA"
    ? new Set(getSupportedIntentDimensions(tableName))
    : new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
  const requestedRpcDim = normalizeIntentDimensionForRpc(logicalDim, tableName);
  if (supportedDimensions.size > 0 && !supportedDimensions.has(requestedRpcDim)) {
    return unsupportedToolFilterMsg([requestedRpcDim]);
  }
  if (Array.isArray(args.filters)) {
    const unsupported: string[] = args.filters
      .map((filter: any) => normalizeIntentDimensionForRpc(String(filter?.dim ?? ""), tableName))
      .filter((dimension: string) => dimension && !supportedDimensions.has(dimension));
    if (unsupported.length) return unsupportedToolFilterMsg([...new Set(unsupported)]);
  }
  const dim = normalizeDimForTable(logicalDim, tableName);
  const displayDim = tableName === "market_brasil_imports" && logicalDim === "produtor"
    ? "produtor"
    : logicalDim;
  const displayDimPlural = ({
    produtor: "produtores",
    marca: "marcas",
    rotulo: "rótulos",
    distribuidor: "distribuidores",
    importador: "importadores",
  } as Record<string, string>)[displayDim] ?? displayDim;
  const compactConfidentialRanking = tableName === "market_brasil_imports"
    && ["produtor", "marca", "rotulo", "distribuidor", "importador"].includes(displayDim);
  const compactTimeSeries = Boolean(args.compact) || compactConfidentialRanking;
  const requestGrowth = Boolean(args.growth)
    || /\b(?:crescimento|cresceu|crescer|caiu|tend[eê]ncia|evolu[cç][aã]o|evoluiu|aumentou|diminuiu|varia[cç][aã]o|ano\s+a\s+ano|yoy|year[-\s]?over[-\s]?year)\b/i.test(sourceQuestion ?? "");
  if (
    requiresExactAbsoluteMetrics(args, sourceQuestion)
    && !requestGrowth
    && !canDisplayAbsoluteMetricsForDimension(dim)
  ) {
    return confidentialAbsoluteMetricsMsg();
  }

  const nowY = new Date().getFullYear();
  const coverage = await getBaseCoverage(tableName).catch(() => null);
  const latestAvailableYear = coverage?.anoMax ?? null;
  const enforceBrasilDefaultEvolutionRange = isBrasil
    && isGlobalEvolutionQuestion(sourceQuestion ?? "")
    && !extractEvolutionYearRangeFromQuestion(sourceQuestion ?? "");
  const requestedStart = enforceBrasilDefaultEvolutionRange
    ? 2024
    : args.ano_inicio ?? args.ano ?? args.ano_base ?? args.ano_a ?? period.anoMin ?? null;
  const requestedEnd = enforceBrasilDefaultEvolutionRange
    ? 2026
    : args.ano_fim ?? args.ano_cmp ?? args.ano_b ?? args.ano ?? period.anoMax ?? null;
  const { anoIni, anoFim } = resolveDefaultEvolutionYearRange(
    requestedStart,
    requestedEnd,
    latestAvailableYear,
    nowY,
  );

  const topN = Math.min(Math.max(Number(args.top_n) || 15, 1), 50);
  const sessionPeriod = buildPeriodFilter(filtros);
  const rawMonthMin = args.mes ?? sessionPeriod.mesMin ?? null;
  const rawMonthMax = args.mes_fim ?? args.mes ?? sessionPeriod.mesMax ?? rawMonthMin;
  const monthMin = rawMonthMin == null ? null : Math.min(Math.max(Number(rawMonthMin), 1), 12);
  const monthMax = rawMonthMax == null ? null : Math.min(Math.max(Number(rawMonthMax), 1), 12);
  if ((monthMin != null && !Number.isInteger(monthMin)) || (monthMax != null && !Number.isInteger(monthMax)) || (monthMin != null && monthMax != null && monthMin > monthMax)) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Informe um intervalo mensal válido entre 1 e 12.";
  }
  const latestAvailableMonth = coverage?.ultimoMes ?? null;
  const hasExplicitMonthScope = monthMin != null || monthMax != null;
  const partialCurrentYearMonth = !monthly
    && !hasExplicitMonthScope
    && latestAvailableYear === nowY
    && latestAvailableMonth != null
    && latestAvailableMonth < 12
    ? latestAvailableMonth
    : null;
  const entities: string[] = Array.isArray(args.entities) ? args.entities.map((e: string) => e.toLowerCase()) : [];
  const addEntity = (value: string) => {
    const entity = value.toLowerCase();
    if (!entities.includes(entity)) entities.push(entity);
  };

  // A series may receive several validated filters from the previous ranking.
  // If one targets the displayed dimension, keep it as an entity highlight
  // rather than limiting the denominator to that entity (which would show
  // 100% share for its own subset).
  const scopeByDimension = new Map<string, { dim: string; val: string }>();
  // Exact totals have a different contract: the full validated filter set,
  // including the displayed dimension, defines the absolute market recorte.
  const exactFiltersByDimension = new Map<string, { dim: string; val: string }>();
  const addScopeFilter = (candidate: unknown) => {
    const filter = candidate as { dim?: unknown; val?: unknown } | null;
    const initialDim = normalizeIntentDimensionForRpc(String(filter?.dim ?? ""), tableName);
    const initialVal = String(filter?.val ?? "").trim();
    if (!initialDim || !initialVal) return;
    const normalized = normalizeMarketFilterForTable(tableName, initialDim, initialVal);
    const filterDim = normalized.dim;
    const normalizedValue = filterDim === "rotulo"
      ? normalizeBrasilImportsLabelAlias(normalized.val)
      : normalized.val;
    const filterVal = /pais/.test(filterDim)
      ? normalizeGeoValue(normalizedValue, tableName)
      : normalizedValue;
    exactFiltersByDimension.set(filterDim, { dim: filterDim, val: filterVal });
    if (filterDim === dim) {
      addEntity(filterVal);
      return;
    }
    scopeByDimension.set(filterDim, { dim: filterDim, val: filterVal });
  };
  if (Array.isArray(args.filters)) args.filters.forEach(addScopeFilter);
  if (args.filter_dim != null && args.filter_val != null) {
    addScopeFilter({ dim: args.filter_dim, val: args.filter_val });
  }
  if (args.pais_origem != null) addScopeFilter({ dim: "pais_origem", val: args.pais_origem });
  const scopeFilters = [...scopeByDimension.values()]
    .slice(0, getMarketQueryFilterLimit(tableName));
  const years: number[] = [];
  for (let y = anoIni as number; y <= (anoFim as number); y++) years.push(y);
  const requiresExactMetrics = requiresExactAbsoluteMetrics(args, sourceQuestion);
  if (requiresExactMetrics && !requestGrowth && entities.length > 1) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Para obter valor, volume ou crescimento exato, consulte uma empresa, marca, rótulo, produtor ou distribuidor por vez; não é seguro somar uma lista de nomes.";
  }
  if (requiresExactMetrics && entities.length === 1 && !exactFiltersByDimension.has(dim)) {
    const rawEntity = String((args.entities as unknown[] | undefined)?.[0] ?? "").trim();
    const entityValue = /pais/.test(dim) ? normalizeGeoValue(rawEntity, tableName) : rawEntity;
    if (entityValue) exactFiltersByDimension.set(dim, { dim, val: entityValue });
  }
  const exactScopeFilters = [...exactFiltersByDimension.values()]
    .slice(0, getMarketQueryFilterLimit(tableName));
  const requestTotals = requiresExactMetrics
    && canDisplayAbsoluteMetricsForScope(dim, exactScopeFilters);
  const focusedAggregateEntity = requestTotals
    && entities.length === 1
    && exactFiltersByDimension.has(dim)
    ? exactFiltersByDimension.get(dim)!.val
    : null;
  if (requiresExactMetrics && !requestGrowth && !requestTotals) {
    return confidentialAbsoluteMetricsMsg();
  }

  type TimeSeriesPeriod = {
    ano: number;
    mes?: number;
    ytdMonthEnd?: number;
    rows: any[];
    overall: number | null;
    fob: number;
    volume: number;
  };
  const perPeriod: TimeSeriesPeriod[] = [];
  for (const ano of years) {
    const months = monthly
      ? Array.from({ length: (monthMax ?? 12) - (monthMin ?? 1) + 1 }, (_, index) => (monthMin ?? 1) + index)
      : [null];
    for (const mes of months) {
      const isPartialCurrentYear = mes == null && partialCurrentYearMonth != null && ano === latestAvailableYear;
      const periodMonthMin = mes ?? (isPartialCurrentYear ? 1 : monthMin);
      const periodMonthMax = mes ?? (isPartialCurrentYear ? partialCurrentYearMonth : monthMax);
      const hasPriceScope = args.preco_min_usd != null || args.preco_max_usd != null;
      let data: any[] | null = null;
      let exactTotals: { total_fob?: unknown; total_cx9l?: unknown } | null = null;
      if (hasPriceScope && !isBrasil) {
        // Dedicated-country ranking RPCs do not accept row-level price bounds.
        // Use the closed exact-price registry year by year instead of silently
        // broadening a continuation that was validated with a price range.
        const min = Number(args.preco_min_usd);
        const max = Number(args.preco_max_usd);
        if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || min > max) {
          return "⚠️ CONSULTA NÃO DISPONÍVEL. A evolução anual precisa de uma faixa de preço válida em US$/C9L.";
        }
        const baseArgs = {
          ...args,
          ano,
          ano_fim: ano,
          mes: periodMonthMin,
          mes_fim: periodMonthMax,
          preco_min_usd: min,
          preco_max_usd: max,
        };
        const [rankResult, totalsResult] = await Promise.all([
          supabaseAdmin.rpc(
            "market_ai_exact_trade_price_range",
            buildExactTradePriceRangeRpcParams(
              tableName,
              { ...baseArgs, dimension: dim, top_n: Math.max(topN, 15) },
              filtros,
              scopeFilters,
            ),
          ),
          supabaseAdmin.rpc(
            "market_ai_exact_trade_totals",
            buildExactTradeTotalsRpcParams(
              tableName,
              baseArgs,
              filtros,
              exactScopeFilters,
            ),
          ),
        ]);
        if (rankResult.error) return toolFailureMsg(rankResult.error.message);
        if (totalsResult.error) return exactTotalsUnavailableMsg(totalsResult.error);
        data = rankResult.data as any[] | null;
        exactTotals = ((totalsResult.data as any[] | null) ?? [])[0] ?? null;
      } else {
        const directDocRows = isBrasil && dim === "doc"
          ? await queryBrasilImportsDirectTimeSeriesRows({
            dimension: dim,
            ano,
            mesMin: periodMonthMin,
            mesMax: periodMonthMax,
            topN: Math.max(topN, 15),
            rankBy: args.rank_by ?? "fob",
            filters: scopeFilters,
          }, filtros)
          : null;
        if (typeof directDocRows === "string") return directDocRows;
        const params = buildDedicatedTimeSeriesRpcParams(tableName, {
          dimension: dim,
          ano,
          mes: periodMonthMin,
          mesFim: periodMonthMax,
          topN: Math.max(topN, 15),
          rankBy: args.rank_by ?? (isBrasil ? "fob" : "value"),
          filters: scopeFilters,
          precoMinUsd: args.preco_min_usd,
          precoMaxUsd: args.preco_max_usd,
        });
        if (isBrasil && filtros.produtos?.length) params.p_produtos = filtros.produtos;
        if (directDocRows) {
          data = directDocRows;
        } else {
          const rankResult = await supabaseAdmin.rpc(dedRpc, params);
          if (rankResult.error) return toolFailureMsg(rankResult.error.message);
          data = rankResult.data as any[] | null;
        }

        const totalsResult = await supabaseAdmin.rpc(
          "market_ai_exact_trade_totals",
          buildExactTradeTotalsRpcParams(tableName, {
            ano,
            ano_fim: ano,
            mes: periodMonthMin,
            mes_fim: periodMonthMax,
            preco_min_usd: args.preco_min_usd,
            preco_max_usd: args.preco_max_usd,
          }, filtros, exactScopeFilters),
        );
        if (totalsResult.error) return exactTotalsUnavailableMsg(totalsResult.error);
        exactTotals = ((totalsResult.data as any[] | null) ?? [])[0] ?? null;
      }
      const fob = Number(exactTotals?.total_fob);
      const volume = Number(exactTotals?.total_cx9l);
      if (!Number.isFinite(fob) || !Number.isFinite(volume)) {
        return "⚠️ CONSULTA NÃO DISPONÍVEL. A agregação direta não retornou totais absolutos válidos. Não estime valor ou volume.";
      }
      const periodRows = tableName === "market_global" && /pais/i.test(String(dim))
        ? mergeCountryRows(data ?? []) : (data ?? []);
      perPeriod.push({
        ano,
        mes: mes ?? undefined,
        ytdMonthEnd: isPartialCurrentYear ? partialCurrentYearMonth ?? undefined : undefined,
        rows: periodRows,
        overall: volume > 0 ? fob / volume : null,
        fob,
        volume,
      });
    }
  }
  // Keep completed years in the main series, but obtain the same YTD window of
  // the prior year exclusively for an apples-to-apples comparison with the
  // latest partial year.
  let comparablePreviousYtd: TimeSeriesPeriod | null = null;
  if (
    partialCurrentYearMonth != null
    && latestAvailableYear != null
    && years.includes(latestAvailableYear)
    && years.includes(latestAvailableYear - 1)
  ) {
    const previousYear = latestAvailableYear - 1;
    const params = buildDedicatedTimeSeriesRpcParams(tableName, {
      dimension: dim,
      ano: previousYear,
      mes: 1,
      mesFim: partialCurrentYearMonth,
      topN: Math.max(topN, 15),
      rankBy: args.rank_by ?? (isBrasil ? "fob" : "value"),
      filters: scopeFilters,
      precoMinUsd: args.preco_min_usd,
      precoMaxUsd: args.preco_max_usd,
    });
    if (isBrasil && filtros.produtos?.length) params.p_produtos = filtros.produtos;
    const directDocRows = isBrasil && dim === "doc"
      ? await queryBrasilImportsDirectTimeSeriesRows({
        dimension: dim,
        ano: previousYear,
        mesMin: 1,
        mesMax: partialCurrentYearMonth,
        topN: Math.max(topN, 15),
        rankBy: args.rank_by ?? "fob",
        filters: scopeFilters,
      }, filtros)
      : null;
    if (typeof directDocRows === "string") return directDocRows;
    const [rankResult, totalsResult] = await Promise.all([
      directDocRows
        ? Promise.resolve({ data: directDocRows, error: null })
        : supabaseAdmin.rpc(dedRpc, params),
      supabaseAdmin.rpc(
        "market_ai_exact_trade_totals",
        buildExactTradeTotalsRpcParams(tableName, {
          ano: previousYear,
          ano_fim: previousYear,
          mes: 1,
          mes_fim: partialCurrentYearMonth,
          preco_min_usd: args.preco_min_usd,
          preco_max_usd: args.preco_max_usd,
        }, filtros, exactScopeFilters),
      ),
    ]);
    const fob = Number(((totalsResult.data as any[] | null) ?? [])[0]?.total_fob);
    const volume = Number(((totalsResult.data as any[] | null) ?? [])[0]?.total_cx9l);
    if (!rankResult.error && !totalsResult.error && Number.isFinite(fob) && Number.isFinite(volume)) {
      comparablePreviousYtd = {
        ano: previousYear,
        ytdMonthEnd: partialCurrentYearMonth,
        rows: (rankResult.data as any[] | null) ?? [],
        overall: volume > 0 ? fob / volume : null,
        fob,
        volume,
      };
    }
  }
  if (!focusedAggregateEntity && perPeriod.every(periodRow => periodRow.rows.length === 0)) return emptyResultMsg();

  const missingEntityLabel = formatMarketTimeSeriesEntityName("-", displayDim);
  const nameOf = (r: any) => formatMarketTimeSeriesEntityName(r.entity, displayDim);
  const lines: string[] = [];
  const shareDenominator = args.rank_by === "volume"
    ? "volume total (C9L)"
    : "faturamento total (valor FOB)";
  const monthLabels = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const formatUsd = (value: number) => `US$ ${formatCompactAbsolute(value)}`;
  const formatPeriod = ({ ano, mes, ytdMonthEnd, rows, overall: overallNum, fob, volume }: TimeSeriesPeriod): string => {
    const periodLabel = mes
      ? `${monthLabels[mes - 1]}/${ano}`
      : ytdMonthEnd
        ? `${ano} (até ${monthLabels[ytdMonthEnd - 1]}; parcial)`
        : String(ano);
    const overall = overallNum != null ? overallNum.toFixed(1) : null;
    if (focusedAggregateEntity) return formatFocusedAggregatePeriod({
      periodLabel,
      entity: focusedAggregateEntity,
      fob,
      volume,
      averagePrice: overallNum,
    });
    if (!rows.length) return `**${periodLabel}:** sem registros.`;
    const shown = entities.length
      ? rows.filter(r => entities.some(e => nameOf(r).toLowerCase().includes(e)))
      : rows.slice(0, topN);
    const items = shown.map(r =>
      `• ${nameOf(r)}: ${Number(r.share_pct ?? 0).toFixed(1)}% share${r.avg_price_c9l != null ? `, preço médio US$ ${Number(r.avg_price_c9l).toFixed(1)}/C9L` : ""}`
    );
    const ranking = items.length
      ? items.join("\n")
      : `• A entidade solicitada não apareceu entre as ${rows.length} posições retornadas para este período. Isso não comprova ausência de dados fora do ranking consultado.`;
    const totals = requestTotals
      ? `\n• Valor ${getTradePriceInfo(tableName)?.metric ?? "FOB"}: ${formatUsd(fob)}\n• Volume: ${formatCompactAbsolute(volume)} C9L`
      : "";
    return `**${periodLabel}**${overall ? ` (preço médio geral: US$ ${overall}/C9L)` : ""}:${totals}\n${ranking}`;
  };
  for (const periodRow of perPeriod) {
    lines.push(formatPeriod(periodRow));
  }
  const notaFiltro = scopeFilters.length
    ? `\n(⚠️ Recorte filtrado por ${scopeFilters.map(filter => `${filter.dim}="${filter.val}"`).join(", ")} — os share% são relativos a esse recorte, não ao mercado total.)`
    : "";
  const annualPeriods = perPeriod.filter(periodRow => periodRow.mes == null);
  const growthLines: string[] = [];
  const shareChangeLines: string[] = [];
  const dimensionAnalysisLines: string[] = [];
  const addComparablePeriodAnalysis = (previous: TimeSeriesPeriod, current: TimeSeriesPeriod) => {
    const sameYtdWindow = current.ytdMonthEnd != null && current.ytdMonthEnd === previous.ytdMonthEnd;
    const comparisonLabel = sameYtdWindow
      ? `${current.ano} vs. ${previous.ano} (jan–${monthLabels[current.ytdMonthEnd! - 1]})`
      : `${current.ano} vs. ${previous.ano}`;
    const growthLine = formatMarketEvolutionGrowthLine(
      { total_fob: previous.fob, total_cx9l: previous.volume },
      { total_fob: current.fob, total_cx9l: current.volume },
      comparisonLabel,
    );
    if (growthLine) {
      const priceGrowth = focusedAggregateEntity
        ? calculatePriceEvolutionPercent(previous.overall, current.overall)
        : null;
      growthLines.push(priceGrowth == null
        ? growthLine
        : `${growthLine}; preço médio ${priceGrowth >= 0 ? "+" : ""}${priceGrowth.toFixed(1)}%`);
    }
    if (focusedAggregateEntity) return;

    // Shares are comparable only for entities present in both returned
    // periods. This avoids calling an entity absent from a top-N result a
    // zero-share player when it may simply have fallen below the cutoff.
    const previousShares = new Map(
      previous.rows.map(row => [nameOf(row), Number(row.share_pct)] as const)
        .filter(([, share]) => Number.isFinite(share)),
    );
    const currentShares = new Map(
      current.rows.map(row => [nameOf(row), Number(row.share_pct)] as const)
        .filter(([, share]) => Number.isFinite(share)),
    );
    const previousRows = new Map(previous.rows.map(row => [nameOf(row), row] as const));
    const changes = [...currentShares.entries()]
      .filter(([name]) => previousShares.has(name))
      .map(([name, share]) => ({
        name,
        change: share - previousShares.get(name)!,
      }))
      .filter(item => Math.abs(item.change) >= 0.05);
    const gains = changes.filter(item => item.change > 0)
      .sort((left, right) => right.change - left.change)
      .slice(0, 3);
    const losses = changes.filter(item => item.change < 0)
      .sort((left, right) => left.change - right.change)
      .slice(0, 3);
    if (gains.length || losses.length) {
      const parts = [
        gains.length
          ? `ganhos: ${gains.map(item => `${item.name} +${item.change.toFixed(1)} p.p.`).join(", ")}`
          : null,
        losses.length
          ? `perdas: ${losses.map(item => `${item.name} ${item.change.toFixed(1)} p.p.`).join(", ")}`
          : null,
      ].filter((part): part is string => Boolean(part));
      shareChangeLines.push(`• ${comparisonLabel}: ${parts.join("; ")}`);
    }

    // Give the synthesis model a concrete per-category narrative instead of
    // leaving it to infer changes from isolated annual ranking rows. Revenue
    // is intentionally excluded here unless the source returns it directly:
    // share percentages are rounded and must never be used to reconstruct FOB.
    const shareMetric = args.rank_by === "volume" ? "volume" : "valor FOB";
    const canShowCategoryVolume = canDisplayAbsoluteMetricsForDimension(dim);
    const shownCurrentRows = entities.length
      ? current.rows.filter(row => entities.some(entity => nameOf(row).toLowerCase().includes(entity)))
      : [...current.rows].sort((left, right) => Number(right.share_pct ?? 0) - Number(left.share_pct ?? 0)).slice(0, topN);
    const detailRows = shownCurrentRows
      .map(currentRow => {
        const previousRow = previousRows.get(nameOf(currentRow));
        if (!previousRow) return null;
        const currentShare = Number(currentRow.share_pct);
        const previousShare = Number(previousRow.share_pct);
        if (!Number.isFinite(currentShare) || !Number.isFinite(previousShare)) return null;
        const shareDelta = currentShare - previousShare;
        const parts = [
          `share ${currentShare.toFixed(1)}% do ${shareMetric} (${shareDelta >= 0 ? "+" : ""}${shareDelta.toFixed(1)} p.p.)`,
        ];
        const previousVolume = Number(previousRow.volume_cx9l);
        const currentVolume = Number(currentRow.volume_cx9l);
        if (canShowCategoryVolume && previousVolume > 0 && Number.isFinite(currentVolume)) {
          const volumeChange = (currentVolume - previousVolume) / previousVolume * 100;
          parts.push(`volume ${volumeChange >= 0 ? "+" : ""}${volumeChange.toFixed(1)}%`);
        }
        const previousPrice = Number(previousRow.avg_price_c9l);
        const currentPrice = Number(currentRow.avg_price_c9l);
        if (previousPrice > 0 && Number.isFinite(currentPrice)) {
          const priceChange = (currentPrice - previousPrice) / previousPrice * 100;
          parts.push(`preço médio ${priceChange >= 0 ? "+" : ""}${priceChange.toFixed(1)}%`);
        }
        return `• ${nameOf(currentRow)}: ${parts.join("; ")}.`;
      })
      .filter((line): line is string => Boolean(line));
    if (detailRows.length) {
      dimensionAnalysisLines.push(`• ${comparisonLabel}:\n${detailRows.join("\n")}`);
    }
  };
  if (requestGrowth && annualPeriods.length > 1) {
    for (let index = 1; index < annualPeriods.length; index++) {
      const previous = annualPeriods[index - 1];
      const current = annualPeriods[index];
      const bothClosedYears = previous.ytdMonthEnd == null && current.ytdMonthEnd == null;
      const sameYtdWindow = previous.ytdMonthEnd != null && previous.ytdMonthEnd === current.ytdMonthEnd;
      if (bothClosedYears || sameYtdWindow) addComparablePeriodAnalysis(previous, current);
    }
    const currentPartialPeriod = annualPeriods.find(
      periodRow => periodRow.ano === latestAvailableYear && periodRow.ytdMonthEnd != null,
    );
    if (currentPartialPeriod && comparablePreviousYtd) {
      addComparablePeriodAnalysis(comparablePreviousYtd, currentPartialPeriod);
    }
  }
  const heading = focusedAggregateEntity
    ? `**Evolução ${monthly ? "mensal" : "anual"} de ${focusedAggregateEntity} (${years[0]}–${years[years.length - 1]}):**`
    : monthly
      ? `**Evolução mensal por ${displayDim} — Top ${topN} (${years[0]}–${years[years.length - 1]}):**`
      : `**Evolução anual por ${displayDim} — Top ${topN} (${years[0]}–${years[years.length - 1]}):**`;
  const growthBlock = growthLines.length
    && canDisplayAbsoluteMetricsForScope(dim, exactScopeFilters)
    ? `\n\n**Variação anual ${focusedAggregateEntity ? `de ${focusedAggregateEntity}` : "do mercado"}:**\n${growthLines.join("\n")}`
    : "";
  const shareChangeBlock = !focusedAggregateEntity && shareChangeLines.length
    ? `\n\n**Maiores mudanças de participação entre ${displayDimPlural}:**\n${shareChangeLines.join("\n")}`
    : "";
  const dimensionAnalysisBlock = !focusedAggregateEntity
    && !compactTimeSeries
    && dimensionAnalysisLines.length
    ? `\n\n**Detalhamento por ${displayDim} — share e preço:**\n${dimensionAnalysisLines.join("\n")}`
    : "";
  const currentPartialPeriod = annualPeriods.find(
    periodRow => periodRow.ano === latestAvailableYear && periodRow.ytdMonthEnd != null,
  );
  const ytdComparisonBlock = comparablePreviousYtd
    && currentPartialPeriod
    && !compactTimeSeries
    ? `\n\n**Base comparável para ${comparablePreviousYtd.ano} × ${currentPartialPeriod.ano} (mesmos meses):**\n${formatPeriod(comparablePreviousYtd)}\n\n${formatPeriod(currentPartialPeriod)}`
    : "";
  const shareDenominatorNote = !focusedAggregateEntity
    ? `\n**Share calculado sobre o ${shareDenominator} de cada ano dentro do recorte confirmado.**`
    : "";
  const exactScopeNote = focusedAggregateEntity
    ? `\n(Recorte absoluto: ${exactScopeFilters.map(filter => `${filter.dim}="${filter.val}"`).join(", ")}.)`
    : notaFiltro;
  const hasMissingClassification = perPeriod.some(periodRow =>
    periodRow.rows.some(row => nameOf(row) === missingEntityLabel)
  );
  const qualityNotes = [
    hasMissingClassification
      ? `“${missingEntityLabel}” reúne registros cuja classificação não foi preenchida na fonte.`
      : null,
    dim === "rotulo"
      ? "Os nomes de rótulo reproduzem o cadastro da fonte; variações de grafia não são consolidadas automaticamente."
      : null,
    dim === "regiao" && exactScopeFilters.some(filter => filter.dim === "pais_origem")
      ? "Os nomes de região reproduzem o cadastro da fonte; localidades inesperadas devem ser tratadas como possível inconsistência cadastral."
      : null,
  ].filter((note): note is string => Boolean(note));
  const qualityBlock = qualityNotes.length
    ? `\n\n**Qualidade dos dados:**\n${qualityNotes.map(note => `• ${note}`).join("\n")}`
    : "";
  return `${heading}${shareDenominatorNote}\n${lines.join("\n\n")}${ytdComparisonBlock}${growthBlock}${shareChangeBlock}${dimensionAnalysisBlock}${qualityBlock}${exactScopeNote}`;
}

/**
 * Calculates the yearly unit price from the source rows themselves:
 * sum(FOB US$) / sum(C9L). This intentionally does not depend on a ranking
 * result, because "preço médio do mercado" has no ranking dimension.
 */
export async function queryBrasilImportsAnnualAveragePrice(
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }> = [],
  question?: string,
): Promise<string> {
  const coverage = await getBaseCoverage("market_brasil_imports").catch(() => null);
  const currentYear = coverage?.anoMax ?? new Date().getFullYear();
  const currentMonth = coverage?.ultimoMes ?? 12;
  const currentYearIsPartial = currentMonth < 12;
  const monthLabels = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const selectedPeriod = buildPeriodFilter(filtros);
  const recentYears = extractRequestedRecentYears(question ?? "");
  // "Nos últimos anos" should remain useful and bounded when the session does
  // not carry an explicit range. The current year is kept and labelled partial.
  const yearEnd = recentYears != null ? currentYear : selectedPeriod.anoMax ?? currentYear;
  const yearStart = recentYears != null
    ? yearEnd - recentYears + 1
    : selectedPeriod.anoMin ?? currentYear - 3;
  const requestedYears = Array.from(
    { length: Math.max(0, yearEnd - yearStart + 1) },
    (_, index) => yearStart + index,
  );
  const formatYearlyResult = (
    yearly: Map<number, { fob: number; c9l: number }>,
    comparablePreviousYtd?: { fob: number; c9l: number } | null,
  ): string => {
    const years = [...yearly.entries()]
      .filter(([, total]) => total.c9l > 0)
      .sort(([left], [right]) => left - right);
    if (!years.length) return emptyResultMsg();

    const formatPrice = (value: number) => `US$ ${value.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}/C9L`;
    const lines = years.map(([year, total]) => {
      const partial = year === currentYear && currentYearIsPartial
        ? ` (até ${monthLabels[currentMonth - 1]}; parcial)`
        : "";
      return `• ${year}: ${formatPrice(total.fob / total.c9l)}${partial}`;
    });
    const evolutionLines = years.slice(1)
      .map(([year, total], index) => {
        const previousYear = years[index][0];
        const previousTotal = years[index][1];
        if (year === currentYear && currentYearIsPartial) return null;
        const previousPrice = previousTotal.c9l > 0 ? previousTotal.fob / previousTotal.c9l : NaN;
        const currentPrice = total.c9l > 0 ? total.fob / total.c9l : NaN;
        const change = calculatePriceEvolutionPercent(previousPrice, currentPrice);
        if (change == null) {
          return null;
        }
        return `• ${previousYear} → ${year}: ${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
      })
      .filter((line): line is string => Boolean(line));
    const currentTotal = yearly.get(currentYear);
    const previousYtdPrice = comparablePreviousYtd && comparablePreviousYtd.c9l > 0
      ? comparablePreviousYtd.fob / comparablePreviousYtd.c9l
      : null;
    const currentYtdPrice = currentTotal && currentTotal.c9l > 0
      ? currentTotal.fob / currentTotal.c9l
      : null;
    const ytdChange = previousYtdPrice != null && currentYtdPrice != null
      ? calculatePriceEvolutionPercent(previousYtdPrice, currentYtdPrice)
      : null;
    const ytdComparisonBlock = currentYearIsPartial
      && previousYtdPrice != null
      && currentYtdPrice != null
      && ytdChange != null
      ? `\n\n**Comparação equivalente — Jan–${monthLabels[currentMonth - 1]}:**\n`
        + `• ${currentYear - 1}: ${formatPrice(previousYtdPrice)}\n`
        + `• ${currentYear}: ${formatPrice(currentYtdPrice)}\n`
        + `• Variação: ${ytdChange >= 0 ? "+" : ""}${ytdChange.toFixed(1)}%`
      : "";
    const evolutionBlock = evolutionLines.length
      ? `\n\n**Variação percentual do preço médio ano a ano:**\n${evolutionLines.join("\n")}`
      : "";
    const scope = filters.length
      ? `\n\n_Recorte aplicado: ${filters.map(filter => `${filter.dim}="${filter.val}"`).join(", ")}._`
      : "";
    return `**Evolução anual do preço médio FOB (US$/C9L):**\n${lines.join("\n")}` +
      evolutionBlock +
      ytdComparisonBlock +
      scope;
  };

  // Aggregate in the database rather than downloading every source row. Apart
  // from being faster, this avoids treating a large, valid dataset as a tool
  // failure solely because it crosses the API pagination safety limit.
  const exactTotals = await Promise.all(requestedYears.map(async year => {
    const result = await supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams(
        "market_brasil_imports",
        { ano: year, ano_fim: year },
        filtros,
        filters,
      ),
    );
    const row = ((result.data as any[] | null) ?? [])[0] as
      | { total_fob?: unknown; total_cx9l?: unknown }
      | undefined;
    const fob = Number(row?.total_fob);
    const c9l = Number(row?.total_cx9l);
    return {
      year,
      error: result.error,
      fob,
      c9l,
    };
  }));
  const comparablePreviousYtdResult = currentYearIsPartial && requestedYears.includes(currentYear)
    ? await supabaseAdmin.rpc(
        "market_ai_exact_trade_totals",
        buildExactTradeTotalsRpcParams(
          "market_brasil_imports",
          { ano: currentYear - 1, ano_fim: currentYear - 1, mes: 1, mes_fim: currentMonth },
          filtros,
          filters,
        ),
      )
    : null;
  if (exactTotals.every(result => !result.error && Number.isFinite(result.fob) && Number.isFinite(result.c9l))) {
    const yearly = new Map<number, { fob: number; c9l: number }>();
    for (const result of exactTotals) {
      if (result.c9l > 0) yearly.set(result.year, { fob: result.fob, c9l: result.c9l });
    }
    const comparableRow = (((comparablePreviousYtdResult?.data as any[] | null) ?? [])[0] ?? null) as
      | { total_fob?: unknown; total_cx9l?: unknown }
      | null;
    const comparableFob = Number(comparableRow?.total_fob);
    const comparableC9l = Number(comparableRow?.total_cx9l);
    const comparablePreviousYtd = !comparablePreviousYtdResult?.error
      && Number.isFinite(comparableFob)
      && comparableC9l > 0
      ? { fob: comparableFob, c9l: comparableC9l }
      : null;
    return formatYearlyResult(yearly, comparablePreviousYtd);
  }

  // The aggregate RPC may not yet be installed in an older environment. Keep
  // a safe compatibility path, but paginate independently per year so a
  // multi-year series never fails merely because all years together exceed
  // the row budget.
  logger.warn(
    { errors: exactTotals.filter(result => result.error).map(result => result.error?.message) },
    "marketAi: exact totals unavailable for annual average-price series; using per-year source fallback",
  );
  const yearly = new Map<number, { fob: number; c9l: number }>();
  const PAGE = 1_000;
  const MAX_ROWS = 100_000;
  for (const requestedYear of requestedYears) {
    let offset = 0;
    while (offset < MAX_ROWS) {
      let query: any = supabaseAdmin
        .from("market_brasil_imports" as any)
        .select('"ID","ANO","FOB US$","C9L"')
        .order("ID", { ascending: true })
        .range(offset, offset + PAGE - 1)
        .eq("ANO", requestedYear);

      // Match the count guard and the user-facing filters: product labels are
      // broader categories, not necessarily literal DESCRICAO_NCM values.
      if (filtros.produtos?.length) {
        const productConditions = filtros.produtos
          .map(product => String(product).replace(/[(),%]/g, "").trim())
          .filter(Boolean)
          .map(product => `"DESCRICAO_NCM".ilike.%${product}%`)
          .join(",");
        if (productConditions) query = query.or(productConditions);
      }
      for (const rawFilter of filters) {
        const normalized = normalizeBrasilImportsFilter(
          normalizeIntentDimensionForRpc(rawFilter.dim, "market_brasil_imports"),
          rawFilter.val,
        );
        const column = mapDimToColumn(normalized.dim, "market_brasil_imports");
        if (!column) return unsupportedToolFilterMsg([rawFilter.dim]);
        const value = normalized.dim === "pais_origem"
          ? normalizeGeoValue(normalized.val, "market_brasil_imports")
          : normalized.val;
        query = applyBrasilImportsDocConstraint(query, normalized.dim, value, column);
      }

      const { data, error } = await query;
      if (error) return toolFailureMsg(error.message);
      const rows = (data as any[] | null) ?? [];
      for (const row of rows) {
        const fob = retailNum(row["FOB US$"]);
        const c9l = retailNum(row.C9L);
        if (!Number.isFinite(fob) || !Number.isFinite(c9l) || c9l <= 0) continue;
        const total = yearly.get(requestedYear) ?? { fob: 0, c9l: 0 };
        total.fob += fob;
        total.c9l += c9l;
        yearly.set(requestedYear, total);
      }
      if (rows.length < PAGE) break;
      offset += rows.length;
    }
    if (offset >= MAX_ROWS) {
      return toolFailureMsg(`A série anual de preço excedeu o limite seguro de registros em ${requestedYear}.`);
    }
  }

  return formatYearlyResult(yearly);
}

export async function queryBrasilImportsProducerVsMarketAnnualAveragePrice(
  filtros: SessionFiltros,
  producerFilter: { dim: string; val: string },
  question: string,
): Promise<string> {
  const currentYear = new Date().getFullYear();
  const selectedPeriod = buildPeriodFilter(filtros);
  const recentYears = extractRequestedRecentYears(question) ?? 4;
  const yearEnd = extractRequestedRecentYears(question) != null
    ? currentYear
    : selectedPeriod.anoMax ?? currentYear;
  const yearStart = extractRequestedRecentYears(question) != null
    ? yearEnd - recentYears + 1
    : selectedPeriod.anoMin ?? yearEnd - recentYears + 1;
  const years = Array.from({ length: Math.max(0, yearEnd - yearStart + 1) }, (_, index) => yearStart + index);

  const results = await Promise.all(years.flatMap(year => [
    supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams(
        "market_brasil_imports",
        { ano: year, ano_fim: year },
        filtros,
        [producerFilter],
      ),
    ).then(result => ({ year, scope: "producer" as const, ...result })),
    supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams(
        "market_brasil_imports",
        { ano: year, ano_fim: year },
        filtros,
        [],
      ),
    ).then(result => ({ year, scope: "market" as const, ...result })),
  ]));
  if (results.some(result => result.error)) {
    logger.warn(
      { errors: results.filter(result => result.error).map(result => result.error?.message) },
      "marketAi: producer-vs-market annual price comparison failed",
    );
    return toolFailureMsg("Falha ao consultar a comparação anual de preço médio por produtor.");
  }

  const byYear = new Map<number, { producer?: number; market?: number }>();
  for (const result of results) {
    const row = ((result.data as any[] | null) ?? [])[0] as
      | { total_fob?: unknown; total_cx9l?: unknown }
      | undefined;
    const fob = Number(row?.total_fob);
    const c9l = Number(row?.total_cx9l);
    if (!Number.isFinite(fob) || !Number.isFinite(c9l) || c9l <= 0) continue;
    byYear.set(result.year, {
      ...byYear.get(result.year),
      [result.scope]: fob / c9l,
    });
  }
  const formatPrice = (value: number | undefined) => value == null
    ? "sem dados no recorte"
    : `US$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/C9L`;
  const lines = years.map(year => {
    const values = byYear.get(year);
    const difference = values?.producer != null && values.market != null
      ? ` (${values.producer >= values.market ? "+" : ""}${(((values.producer / values.market) - 1) * 100).toFixed(1)}% vs. mercado)`
      : "";
    const partial = year === currentYear ? " (parcial)" : "";
    return `• ${year}${partial}: **${producerFilter.val}** ${formatPrice(values?.producer)} | **Mercado** ${formatPrice(values?.market)}${difference}`;
  });
  return `**Preço médio FOB anual — ${producerFilter.val} versus mercado (${yearStart}–${yearEnd}):**\n`
    + `${lines.join("\n")}\n\n`
    + "_Cálculo direto em cada série: soma do FOB US$ ÷ soma do C9L. O mercado não herda filtros da consulta anterior._";
}

/**
 * Calculates annual FOB totals for a named European denomination. Dedicated
 * filtered RPCs return shares and prices by entity, but do not expose the
 * total FOB required for "valor importado por ano".
 */
export async function queryBrasilImportsDenominationAnnualValue(
  filters: Array<{ dim: string; val: string }>,
  filtros: SessionFiltros,
  metric: "value" | "volume" = "value",
  scope?: { ano?: unknown; mes?: unknown; mes_fim?: unknown; preco_min_usd?: unknown; preco_max_usd?: unknown },
): Promise<string> {
  const country = filters.find(filter => filter.dim === "pais_origem");
  const namedWine = filters.find(filter => filter.dim === "rotulo" || filter.dim === "doc");
  if (!country || !namedWine) return unsupportedToolFilterMsg(["país de origem e rótulo ou DOC"]);
  if (!canDisplayAbsoluteMetricsForScope(namedWine.dim, filters)) return confidentialAbsoluteMetricsMsg();

  const period = buildExactDenominationPeriod(filtros, scope);
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  const yearly = new Map<number, { fob: number; c9l: number }>();
  const hasPriceScope = scope?.preco_min_usd != null || scope?.preco_max_usd != null;
  const priceMin = Number(scope?.preco_min_usd);
  const priceMax = Number(scope?.preco_max_usd);
  if (
    hasPriceScope
    && (!Number.isFinite(priceMin) || !Number.isFinite(priceMax) || priceMin < 0 || priceMin > priceMax)
  ) {
    return "⚠️ CONSULTA NÃO DISPONÍVEL. Informe uma faixa de preço válida, com mínimo e máximo em US$/C9L.";
  }
  const monthNumber = (raw: unknown): number | null => {
    const text = String(raw ?? "").toUpperCase();
    const numeric = text.match(/(?:^|\D)(1[0-2]|0?[1-9])(?:\D|$)/)?.[1];
    if (numeric) return Number(numeric);
    const byName: Record<string, number> = {
      JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5,
      JUN: 6, JUL: 7, AGO: 8, AUG: 8, SET: 9, SEP: 9, OUT: 10, OCT: 10,
      NOV: 11, DEZ: 12, DEC: 12,
    };
    return Object.entries(byName).find(([token]) => new RegExp(`\\b${token}\\b`).test(text))?.[1] ?? null;
  };
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ANO","MÊS","FOB US$","C9L"`)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);

    if (period.anoMin) query = query.gte("ANO", period.anoMin);
    if (period.anoMax) query = query.lte("ANO", period.anoMax);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const rawFilter of filters) {
      const normalized = normalizeBrasilImportsFilter(
        normalizeIntentDimensionForRpc(rawFilter.dim, "market_brasil_imports"),
        rawFilter.val,
      );
      const column = mapDimToColumn(normalized.dim, "market_brasil_imports");
      const value = normalized.dim === "pais_origem"
        ? normalizeGeoValue(normalized.val, "market_brasil_imports")
        : normalized.val;
      if (!column) continue;
      query = applyBrasilImportsDocConstraint(query, normalized.dim, value, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const year = Number(row.ANO);
      const month = monthNumber(row["MÊS"]);
      const fob = retailNum(row["FOB US$"]);
      const c9l = retailNum(row.C9L);
      const unitPrice = c9l > 0 ? fob / c9l : NaN;
      if (
        !Number.isInteger(year)
        || !Number.isFinite(fob)
        || (period.mesMin != null && (month == null || month < period.mesMin))
        || (period.mesMax != null && (month == null || month > period.mesMax))
        || (hasPriceScope && (!Number.isFinite(unitPrice) || unitPrice < priceMin || unitPrice > priceMax))
      ) continue;
      const total = yearly.get(year) ?? { fob: 0, c9l: 0 };
      total.fob += fob;
      total.c9l += Number.isFinite(c9l) ? c9l : 0;
      yearly.set(year, total);
    }

    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta anual excedeu o limite seguro de registros.");
  const years = [...yearly.keys()].sort((a, b) => a - b);
  if (!years.length) return emptyResultMsg();

  const formatUsd = (value: number) => `US$ ${formatCompactAbsolute(value)}`;
  const currentYear = new Date().getFullYear();
  const values = years.map(year => {
    const total = yearly.get(year)!;
    const partial = year === currentYear ? " (parcial — não comparar com ano completo)" : "";
    if (metric === "volume") {
      return `• ${year}: ${formatCompactAbsolute(total.c9l)} caixas equivalentes de 9 litros (C9L)${partial}`;
    }
    const price = total.c9l > 0 ? ` | preço médio ${formatUsd(total.fob / total.c9l)}/C9L` : "";
    return `• ${year}: ${formatUsd(total.fob)}${price}${partial}`;
  });

  const metricLabel = metric === "volume" ? "volume (C9L)" : "valor FOB";
  const growth = years.slice(1)
    .filter(year => year < currentYear)
    .map(year => {
      const previous = yearly.get(year - 1);
      const current = yearly.get(year)!;
      if (!previous || previous.fob <= 0) return null;
      const previousMetric = metric === "volume" ? previous.c9l : previous.fob;
      const currentMetric = metric === "volume" ? current.c9l : current.fob;
      if (previousMetric <= 0) return null;
      const pct = calculateExactGrowth(
        { total_fob: previous.fob, total_cx9l: previous.c9l },
        { total_fob: current.fob, total_cx9l: current.c9l },
        metric,
      );
      if (pct == null) return null;
      return `• ${year} vs. ${year - 1}: ${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
    })
    .filter(Boolean);

  return `**${metricLabel[0].toUpperCase()}${metricLabel.slice(1)} importado por ano — ${namedWine.val} (${country.val}):**\n${values.join("\n")}` +
    (growth.length ? `\n\n**Crescimento anual do ${metricLabel}:**\n${growth.join("\n")}` : "");
}

/**
 * DOC filters must use the physical source column. Older deployed versions of
 * market_brasil_imports_filtered silently ignore `doc`, producing an unfiltered
 * country ranking while claiming the DOC scope was applied.
 */
export function shouldUseBrasilImportsDirectDocRanking(
  filters: Array<{ dim: string; val: string }>,
): boolean {
  return filters.some(filter => filter.dim === "doc" && !isSplitChablisDoc(filter.val));
}

export async function queryBrasilImportsSplitChablisRanking(
  args: { dimension?: string; filters?: Array<{ dim: string; val: string }>; rank_by?: string; top_n?: number; ano?: number },
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Promise<string> {
  const dimension = args.dimension ?? "rotulo";
  const entityColumn = mapDimToColumn(dimension, "market_brasil_imports");
  if (!entityColumn) return unsupportedToolFilterMsg([dimension]);

  const period = buildPeriodFilter(filtros);
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  const groups = new Map<string, { fob: number; c9l: number }>();
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(
        entityColumn === "DOC"
          ? `"${entityColumn}","DESCRICAO DETALHADA DO PRODUTO","FOB US$","C9L"`
          : `"${entityColumn}","FOB US$","C9L"`,
      )
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);

    const yearStart = args.ano ?? period.anoMin;
    const yearEnd = args.ano ?? period.anoMax;
    if (yearStart) query = query.gte("ANO", yearStart);
    if (yearEnd) query = query.lte("ANO", yearEnd);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);

    for (const filter of filters) {
      const column = mapDimToColumn(filter.dim, "market_brasil_imports");
      if (!column) continue;
      const value = filter.dim === "pais_origem"
        ? normalizeGeoValue(filter.val, "market_brasil_imports")
        : filter.val;
      query = applyBrasilImportsDocConstraint(query, filter.dim, value, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const rawEntity = String(row[entityColumn] ?? "").trim();
      const entity = dimension === "doc"
        ? logicalBrasilImportsDoc(rawEntity, String(row["DESCRICAO DETALHADA DO PRODUTO"] ?? ""))
        : rawEntity;
      if (!entity || entity === "-") continue;
      const totals = groups.get(entity) ?? { fob: 0, c9l: 0 };
      totals.fob += retailNum(row["FOB US$"]);
      totals.c9l += retailNum(row.C9L);
      groups.set(entity, totals);
    }

    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta excedeu o limite seguro de registros.");
  if (!groups.size) return emptyResultMsg();

  const rankByVolume = /^(?:volume|cx9l|vol)$/i.test(args.rank_by ?? "fob");
  const totalMetric = [...groups.values()].reduce((sum, row) => sum + (rankByVolume ? row.c9l : row.fob), 0);
  if (!(totalMetric > 0)) return emptyResultMsg();

  const rows = [...groups.entries()]
    .map(([entity, totals]) => ({
      entity,
      metric: rankByVolume ? totals.c9l : totals.fob,
      fob: totals.fob,
      c9l: totals.c9l,
    }))
    .filter(row => row.metric > 0)
    .sort((a, b) => b.metric - a.metric)
    .slice(0, Math.max(1, Math.min(Number(args.top_n) || 15, 100)))
    .map((row, index) => ({
      rank: index + 1,
      entity: row.entity,
      share_pct: Number((row.metric / totalMetric * 100).toFixed(1)),
      avg_price_c9l: row.c9l > 0 ? Number((row.fob / row.c9l).toFixed(1)) : null,
      volume_cx9l: Number(row.c9l.toFixed(1)),
    }));

  return formatGenericResult(rows, dimension, args.rank_by, {
    limit: Number(args.top_n) || 15,
    maxLimit: 100,
  });
}

export async function queryFilteredData(tableName: string, args: any, filtros: SessionFiltros): Promise<string> {
  const period = buildPeriodFilter(filtros);
  const filters: Array<{ dim: string; val: string }> = args.filters ?? [];
  const productCol = PRODUCT_COLUMN[tableName] ?? "tipo";
  const periodCol  = PERIOD_COLUMN[tableName];
  const paretoCol  = PARETO_COLUMNS[tableName];

  let q = supabaseAdmin.from(tableName as any).select("*");

  if (periodCol && args.ano)     q = (q as any).eq(periodCol, args.ano);
  else if (periodCol && period.anoMin) q = (q as any).gte(periodCol, period.anoMin);
  if (periodCol && period.anoMax) q = (q as any).lte(periodCol, period.anoMax);
  if (filtros.produtos?.length && productCol) {
    q = (q as any).in(productCol, filtros.produtos);
  }
  for (const f of filters) {
    const col = mapDimToColumn(f.dim, tableName);
    if (col) q = (q as any).ilike(col, `%${f.val}%`);
  }
  q = (q as any).limit(args.top_n ?? 15);

  const { data, error } = await q;
  if (error) return toolFailureMsg(error.message);
  if (!data || (data as any[]).length === 0) return emptyResultMsg();
  return formatGenericResult(data as any[], args.dimension ?? "resultado", args.rank_by, {
    limit: Number(args.top_n) || 15,
    maxLimit: marketAiRankingMaxLimit(tableName),
  });
}

/**
 * Fallback for Brasil Importação while market_brasil_imports_filtered is absent
 * or its PostgREST schema cache is stale. It preserves the validated filters,
 * aggregates every matching row, and returns the same ranking shape as the RPC.
 */
export async function queryBrasilImportsDirectRanking(
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Promise<string> {
  const dimension = normalizeIntentDimensionForRpc(String(args.dimension ?? "rotulo"), "market_brasil_imports");
  const entityColumn = mapDimToColumn(dimension, "market_brasil_imports");
  if (!entityColumn) return unsupportedToolFilterMsg([dimension]);

  const period = buildPeriodFilter(filtros);
  const groups = new Map<string, { fob: number; c9l: number }>();
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ID","${entityColumn}","FOB US$","C9L"`)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);

    if (args.ano != null) query = query.eq("ANO", args.ano);
    else if (period.anoMin) query = query.gte("ANO", period.anoMin);
    if (args.ano == null && period.anoMax) query = query.lte("ANO", period.anoMax);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);

    for (const filter of filters) {
      const column = mapDimToColumn(filter.dim, "market_brasil_imports");
      if (!column) return unsupportedToolFilterMsg([filter.dim]);
      query = applyBrasilImportsDocConstraint(query, filter.dim, filter.val, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const entity = String(row[entityColumn] ?? "").trim().replace(/\s+/g, " ") || "Outros (sem especificação)";
      const group = groups.get(entity) ?? { fob: 0, c9l: 0 };
      group.fob += retailNum(row["FOB US$"]);
      group.c9l += retailNum(row.C9L);
      groups.set(entity, group);
    }
    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta excedeu o limite seguro de registros.");
  const rankByVolume = String(args.rank_by ?? "value").toLowerCase() === "volume";
  const total = [...groups.values()].reduce((sum, group) => sum + (rankByVolume ? group.c9l : group.fob), 0);
  if (!(total > 0)) return emptyResultMsg();

  const rows = [...groups.entries()]
    .map(([entity, group]) => ({
      entity,
      share_pct: (rankByVolume ? group.c9l : group.fob) / total * 100,
      avg_price_c9l: group.c9l > 0 ? group.fob / group.c9l : null,
      volume_cx9l: group.c9l,
    }))
    .sort((a, b) => b.share_pct - a.share_pct)
    .slice(0, Number(args.top_n) || 15);
  return formatGenericResult(rows, dimension, args.rank_by);
}

export async function queryBrasilImportsRollingYearRanking(
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Promise<string> {
  const dimension = normalizeIntentDimensionForRpc(String(args.dimension ?? "rotulo"), "market_brasil_imports");
  const entityColumn = mapDimToColumn(dimension, "market_brasil_imports");
  if (!entityColumn) return unsupportedToolFilterMsg([dimension]);

  const coverage = await getBaseCoverage("market_brasil_imports").catch(() => null);
  const endYear = coverage?.anoMax ?? null;
  const endMonth = coverage?.ultimoMes ?? null;
  if (!endYear || !endMonth) return toolFailureMsg("Não foi possível determinar o último mês disponível da base.");

  const rollingMonths = Number.isInteger(args.rolling_months)
    && args.rolling_months >= 1
    && args.rolling_months <= MAX_ROLLING_MONTHS
    ? args.rolling_months
    : 12;
  const endIndex = endYear * 12 + endMonth - 1;
  const startIndex = endIndex - rollingMonths + 1;
  const startYear = Math.floor(startIndex / 12);
  const startMonth = startIndex % 12 + 1;
  const topN = requestedRankingLimit(undefined, args.top_n, 100);
  const groups = new Map<string, { fob: number; c9l: number }>();
  const PAGE = 1000;
  const MAX_ROWS = 200_000;
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ID","ANO","MÊS","${entityColumn}","FOB US$","C9L"`)
      .gte("ANO", startYear)
      .lte("ANO", endYear)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const rawFilter of filters) {
      const normalized = normalizeBrasilImportsFilter(
        normalizeIntentDimensionForRpc(rawFilter.dim, "market_brasil_imports"),
        rawFilter.val,
      );
      const column = mapDimToColumn(normalized.dim, "market_brasil_imports");
      if (!column) return unsupportedToolFilterMsg([normalized.dim]);
      const value = normalized.dim === "pais_origem"
        ? normalizeGeoValue(normalized.val, "market_brasil_imports")
        : normalized.val;
      query = applyBrasilImportsDocConstraint(query, normalized.dim, value, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const year = Number(row.ANO);
      const month = brasilImportsMonthNumber(row["MÊS"]);
      if (!Number.isInteger(year) || month == null) continue;
      const monthIndex = year * 12 + month - 1;
      if (monthIndex < startIndex || monthIndex > endIndex) continue;
      const entity = String(row[entityColumn] ?? "").trim().replace(/\s+/g, " ");
      if (!entity || entity === "-" || /^\d+$/.test(entity)) continue;
      const group = groups.get(entity) ?? { fob: 0, c9l: 0 };
      group.fob += retailNum(row["FOB US$"]);
      group.c9l += retailNum(row.C9L);
      groups.set(entity, group);
    }
    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta excedeu o limite seguro de registros.");
  const rankByVolume = String(args.rank_by ?? "value").toLowerCase() === "volume";
  const total = [...groups.values()].reduce((sum, group) => sum + (rankByVolume ? group.c9l : group.fob), 0);
  if (!(total > 0)) return emptyResultMsg();
  const rows = [...groups.entries()]
    .map(([entity, group]) => ({
      entity,
      fob_usd: group.fob,
      share_pct: (rankByVolume ? group.c9l : group.fob) / total * 100,
      avg_price_c9l: group.c9l > 0 ? group.fob / group.c9l : null,
    }))
    .sort((left, right) => right.share_pct - left.share_pct)
    .slice(0, topN);
  const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const periodLabel = `${monthNames[startMonth - 1]} de ${startYear} a ${monthNames[endMonth - 1]} de ${endYear}`;
  const displayDimension = dimension === "marca" ? "produtor" : dimension;
  const formatted = dimension === "segmento" && !rankByVolume
    ? formatBrasilImportsPriceSegmentationRows(rows)
    : formatGenericResult(rows, displayDimension, args.rank_by, {
      limit: topN,
      maxLimit: 100,
    });
  return `**Período: ${periodLabel} — ${rollingMonths} meses disponíveis mais recentes.**\n\n${formatted}`;
}

export function formatBrasilImportsPriceSegmentationRows(
  rows: Array<{ entity: string; fob_usd: number; share_pct: number; avg_price_c9l: number | null }>,
): string {
  const money = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const percentage = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return [
    "**Segmentação de preço por valor importado (FOB):**",
    "**Denominador: valor FOB importado das faixas de preço identificadas no recorte consultado.**",
    ...rows.map((row, index) =>
      `${index + 1}. ${row.entity} — valor FOB importado: US$ ${money.format(row.fob_usd)}`
      + ` | ${percentage.format(row.share_pct)}% do valor FOB importado`
      + (row.avg_price_c9l != null ? ` | preço médio: US$ ${money.format(row.avg_price_c9l)}/C9L` : ""),
    ),
  ].join("\n");
}

type CompositeQueryResult = { result: string; complete: boolean };

export function resolveCompositeAnnualMonthCutoff(
  years: number[],
  coverage: { anoMax?: number | null; ultimoMes?: number | null } | null,
): number | null {
  if (!years.length || !coverage?.anoMax || !coverage.ultimoMes) return null;
  const latestRequestedYear = Math.max(...years);
  return coverage.anoMax === latestRequestedYear && coverage.ultimoMes < 12
    ? coverage.ultimoMes
    : null;
}

export async function queryBrasilImportsAnnualBrandComparison(
  producer: { dim: "produtor"; val: string },
  filters: Array<{ dim: string; val: string }>,
  years: number[],
  filtros: SessionFiltros,
): Promise<CompositeQueryResult> {
  const coverage = await getBaseCoverage("market_brasil_imports").catch(() => null);
  const latestRequestedYear = Math.max(...years);
  if (!coverage?.anoMax || coverage.anoMax < latestRequestedYear) {
    return {
      result: toolFailureMsg("A cobertura da base não permite formar todos os anos da comparação solicitada."),
      complete: false,
    };
  }
  const commonMonthEnd = resolveCompositeAnnualMonthCutoff(years, coverage);
  const totals = new Map(years.map(year => [year, { fob: 0, c9l: 0 }]));
  let offset = 0;
  const PAGE = 1000;
  const MAX_ROWS = 200_000;
  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select('"ID","ANO","MÊS","FOB US$","C9L"')
      .in("ANO", years)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const rawFilter of [producer, ...filters]) {
      const normalized = normalizeBrasilImportsFilter(
        normalizeIntentDimensionForRpc(rawFilter.dim, "market_brasil_imports"),
        rawFilter.val,
      );
      const filterColumn = mapDimToColumn(normalized.dim, "market_brasil_imports");
      if (!filterColumn) return { result: unsupportedToolFilterMsg([normalized.dim]), complete: false };
      query = applyBrasilImportsDocConstraint(query, normalized.dim, normalized.val, filterColumn);
    }
    const { data, error } = await query;
    if (error) return { result: toolFailureMsg(error.message), complete: false };
    const rows = ((data as any[] | null) ?? []);
    for (const row of rows) {
      const month = brasilImportsMonthNumber(row["MÊS"]);
      if (commonMonthEnd != null && (month == null || month > commonMonthEnd)) continue;
      const bucket = totals.get(Number(row.ANO));
      if (!bucket) continue;
      bucket.fob += retailNum(row["FOB US$"]);
      bucket.c9l += retailNum(row.C9L);
    }
    if (rows.length < PAGE) break;
    offset += PAGE;
  }
  if (offset >= MAX_ROWS) {
    return { result: toolFailureMsg("A consulta excedeu o limite seguro de registros."), complete: false };
  }
  const complete = years.every(year => {
    const bucket = totals.get(year)!;
    return bucket.fob > 0 && bucket.c9l > 0;
  });
  if (!complete) {
    const missing = years.filter(year => {
      const bucket = totals.get(year)!;
      return !(bucket.fob > 0 && bucket.c9l > 0);
    });
    return {
      result: `${emptyResultMsg()}\n\nAnos sem valor FOB e volume C9L completos para ${producer.val}: ${missing.join(", ")}.`,
      complete: false,
    };
  }
  const pct = (current: number, previous: number) =>
    `${((current - previous) / previous * 100).toFixed(1)}%`;
  const lines = [
    `**Comparação anual da marca ${producer.val}${commonMonthEnd != null ? ` — janeiro a ${["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][commonMonthEnd - 1]} em todos os anos` : ""}.**`,
    ...years.map(year => {
      const bucket = totals.get(year)!;
      const periodLabel = commonMonthEnd != null
        ? `${year} (jan–${["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"][commonMonthEnd - 1]})`
        : String(year);
      return `- ${periodLabel}: preço médio US$ ${(bucket.fob / bucket.c9l).toFixed(2)}/C9L.`;
    }),
  ];
  for (let index = 1; index < years.length; index++) {
    const previousYear = years[index - 1];
    const currentYear = years[index];
    const previous = totals.get(previousYear)!;
    const current = totals.get(currentYear)!;
    lines.push(
      `- ${currentYear} vs. ${previousYear}: valor FOB ${pct(current.fob, previous.fob)}; volume C9L ${pct(current.c9l, previous.c9l)}; preço médio ${pct(current.fob / current.c9l, previous.fob / previous.c9l)}.`,
    );
  }
  return { result: lines.join("\n"), complete: true };
}

export async function queryBrasilImportsRollingBrandComparison(
  producer: { dim: "produtor"; val: string },
  filters: Array<{ dim: string; val: string }>,
  rollingMonths: number,
  filtros: SessionFiltros,
): Promise<CompositeQueryResult> {
  const coverage = await getBaseCoverage("market_brasil_imports").catch(() => null);
  const endYear = coverage?.anoMax ?? null;
  const endMonth = coverage?.ultimoMes ?? null;
  if (!endYear || !endMonth) {
    return { result: toolFailureMsg("Não foi possível determinar o último mês disponível da base."), complete: false };
  }
  const currentEnd = endYear * 12 + endMonth - 1;
  const currentStart = currentEnd - rollingMonths + 1;
  const previousEnd = currentStart - 1;
  const previousStart = previousEnd - rollingMonths + 1;
  const groups = { current: { fob: 0, c9l: 0 }, previous: { fob: 0, c9l: 0 } };
  let offset = 0;
  const PAGE = 1000;
  const MAX_ROWS = 200_000;
  const column = mapDimToColumn("produtor", "market_brasil_imports");
  if (!column) return { result: unsupportedToolFilterMsg(["produtor"]), complete: false };
  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ID","ANO","MÊS","${column}","FOB US$","C9L"`)
      .gte("ANO", Math.floor(previousStart / 12))
      .lte("ANO", endYear)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const rawFilter of [producer, ...filters]) {
      const normalized = normalizeBrasilImportsFilter(
        normalizeIntentDimensionForRpc(rawFilter.dim, "market_brasil_imports"),
        rawFilter.val,
      );
      const filterColumn = mapDimToColumn(normalized.dim, "market_brasil_imports");
      if (!filterColumn) return { result: unsupportedToolFilterMsg([normalized.dim]), complete: false };
      const value = normalized.dim === "pais_origem"
        ? normalizeGeoValue(normalized.val, "market_brasil_imports")
        : normalized.val;
      query = applyBrasilImportsDocConstraint(query, normalized.dim, value, filterColumn);
    }
    const { data, error } = await query;
    if (error) return { result: toolFailureMsg(error.message), complete: false };
    for (const row of ((data as any[] | null) ?? [])) {
      const year = Number(row.ANO);
      const month = brasilImportsMonthNumber(row["MÊS"]);
      if (!Number.isInteger(year) || month == null) continue;
      const index = year * 12 + month - 1;
      const bucket = index >= currentStart && index <= currentEnd
        ? groups.current
        : index >= previousStart && index <= previousEnd ? groups.previous : null;
      if (!bucket) continue;
      bucket.fob += retailNum(row["FOB US$"]);
      bucket.c9l += retailNum(row.C9L);
    }
    const rows = ((data as any[] | null) ?? []);
    if (rows.length < PAGE) break;
    offset += PAGE;
  }
  if (offset >= MAX_ROWS) {
    return { result: toolFailureMsg("A consulta excedeu o limite seguro de registros."), complete: false };
  }
  if (!(groups.current.fob > 0 && groups.current.c9l > 0)
    || !(groups.previous.fob > 0 && groups.previous.c9l > 0)) {
    return { result: emptyResultMsg(), complete: false };
  }
  const pct = (current: number, previous: number) => previous > 0
    ? `${((current - previous) / previous * 100).toFixed(1)}%`
    : "não calculável";
  const currentPrice = groups.current.c9l > 0 ? groups.current.fob / groups.current.c9l : 0;
  const previousPrice = groups.previous.c9l > 0 ? groups.previous.fob / groups.previous.c9l : 0;
  const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const label = `${monthNames[currentStart % 12]} de ${Math.floor(currentStart / 12)} a ${monthNames[currentEnd % 12]} de ${Math.floor(currentEnd / 12)}`;
  return { result: [
    `**Comparação móvel da marca ${producer.val} — ${rollingMonths} meses consecutivos por janela (${label}).**`,
    `- Valor FOB: ${pct(groups.current.fob, groups.previous.fob)} na janela atual versus a anterior.`,
    `- Volume C9L: ${pct(groups.current.c9l, groups.previous.c9l)} na janela atual versus a anterior.`,
    `- Preço médio US$/C9L: ${currentPrice > 0 && previousPrice > 0 ? pct(currentPrice, previousPrice) : "não calculável"} na janela atual versus a anterior.`,
  ].join("\n"), complete: true };
}

export async function queryBrasilImportsEntityPosition(
  entityName: string,
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
): Promise<string> {
  const dimension = normalizeIntentDimensionForRpc(intent.dimension, "market_brasil_imports");
  const entityColumn = mapDimToColumn(dimension, "market_brasil_imports");
  if (!entityColumn) return unsupportedToolFilterMsg([dimension]);

  const sessionPeriod = buildPeriodFilter(filtros);
  let yearMin = intent.ano ?? sessionPeriod.anoMin;
  let yearMax = intent.ano ?? sessionPeriod.anoMax;
  let monthMin = intent.mes ?? sessionPeriod.mesMin;
  let monthMax = intent.mes_fim ?? sessionPeriod.mesMax;
  let rollingStartIndex: number | null = null;
  let rollingEndIndex: number | null = null;
  let rollingPeriodLabel = "";
  if (intent.rolling_months != null) {
    const coverage = await getBaseCoverage("market_brasil_imports").catch(() => null);
    const endYear = coverage?.anoMax ?? null;
    const endMonth = coverage?.ultimoMes ?? null;
    if (!endYear || !endMonth) return toolFailureMsg("Não foi possível determinar o último mês disponível da base.");
    rollingEndIndex = endYear * 12 + endMonth - 1;
    rollingStartIndex = rollingEndIndex - intent.rolling_months + 1;
    yearMin = Math.floor(rollingStartIndex / 12);
    yearMax = endYear;
    monthMin = undefined;
    monthMax = undefined;
    const startMonth = rollingStartIndex % 12 + 1;
    const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    rollingPeriodLabel = `\nPeríodo: ${monthNames[startMonth - 1]} de ${yearMin} a ${monthNames[endMonth - 1]} de ${endYear}.`;
  }
  const groups = new Map<string, { fob: number; c9l: number }>();
  const PAGE = 1000;
  const MAX_ROWS = 200_000;
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"ID","ANO","MÊS","${entityColumn}","FOB US$","C9L"`)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (yearMin != null) query = query.gte("ANO", yearMin);
    if (yearMax != null) query = query.lte("ANO", yearMax);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const filter of intent.filters) {
      const normalized = normalizeBrasilImportsFilter(
        normalizeIntentDimensionForRpc(filter.dim, "market_brasil_imports"),
        filter.val,
      );
      const column = mapDimToColumn(normalized.dim, "market_brasil_imports");
      if (!column) return unsupportedToolFilterMsg([normalized.dim]);
      const value = normalized.dim === "pais_origem"
        ? normalizeGeoValue(normalized.val, "market_brasil_imports")
        : normalized.val;
      query = applyBrasilImportsDocConstraint(query, normalized.dim, value, column);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const year = Number(row.ANO);
      const month = brasilImportsMonthNumber(row["MÊS"]);
      if (
        !Number.isInteger(year)
        || month == null
        || (monthMin != null && month < monthMin)
        || (monthMax != null && month > monthMax)
      ) continue;
      const monthIndex = year * 12 + month - 1;
      if (
        rollingStartIndex != null
        && rollingEndIndex != null
        && (monthIndex < rollingStartIndex || monthIndex > rollingEndIndex)
      ) continue;
      const name = String(row[entityColumn] ?? "").trim().replace(/\s+/g, " ");
      if (!name || name === "-" || /^\d+$/.test(name)) continue;
      const group = groups.get(name) ?? { fob: 0, c9l: 0 };
      group.fob += retailNum(row["FOB US$"]);
      group.c9l += retailNum(row.C9L);
      groups.set(name, group);
    }
    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) return toolFailureMsg("A consulta excedeu o limite seguro de registros.");
  const rankByVolume = intent.rank_by === "volume";
  const total = [...groups.values()].reduce((sum, group) => sum + (rankByVolume ? group.c9l : group.fob), 0);
  if (!(total > 0)) return emptyResultMsg();
  const ranked = [...groups.entries()]
    .map(([name, group]) => ({
      name,
      metric: rankByVolume ? group.c9l : group.fob,
      share: (rankByVolume ? group.c9l : group.fob) / total * 100,
    }))
    .sort((left, right) => right.metric - left.metric || left.name.localeCompare(right.name, "pt-BR"));
  const resolvedMatch = findBrasilImportsRankedEntityMatch(ranked.map(row => row.name), entityName);
  const displayDimension = dimension === "marca" ? "produtor" : dimension;
  if (!resolvedMatch) {
    return `Não encontrei "${entityName}" no ranking de ${displayDimension} dentro do recorte consultado.`;
  }
  if (resolvedMatch.approximate) {
    return `Não encontrei o nome exato "${entityName}" no ranking de ${displayDimension}. ` +
      `Encontrei um único nome próximo na base: **${resolvedMatch.name}**. ` +
      `Você quis consultar essa entidade?`;
  }
  const match = ranked[resolvedMatch.index];
  const position = resolvedMatch.index + 1;
  const metricLabel = rankByVolume ? "do volume (C9L)" : "do faturamento (valor FOB)";
  return `**${match.name} está na posição ${position} no ranking de ${displayDimension}.**\n\n` +
    `Participação: ${match.share.toFixed(1)}% ${metricLabel} no recorte consultado.${rollingPeriodLabel}`;
}

/** Compare only explicitly named labels against the SAME regional denominator. */
export async function queryFourNamedWineShares(
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
): Promise<{ answer: string; blocks: string[] }> {
  const names = intent.or_filters ?? [];
  const args = {
    ano: intent.ano ?? intent.ano_inicio,
    ano_fim: intent.ano_fim,
    mes: intent.mes,
    mes_fim: intent.mes_fim,
    rolling_months: intent.rolling_months,
    preco_min_usd: intent.preco_min_usd,
    preco_max_usd: intent.preco_max_usd,
  };
  const [scopeResult, ...nameResults] = await Promise.all([
    supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams("market_brasil_imports", args, filtros, intent.filters),
    ),
    ...names.map(name => supabaseAdmin.rpc(
      "market_ai_exact_trade_totals",
      buildExactTradeTotalsRpcParams("market_brasil_imports", args, filtros, [...intent.filters, name]),
    )),
  ]);
  if (scopeResult.error || nameResults.some(result => result.error)) {
    const failure = exactTotalsUnavailableMsg(scopeResult.error ?? nameResults.find(result => result.error)?.error);
    return { answer: failure, blocks: names.map(() => failure) };
  }
  const metricKey = intent.rank_by === "volume" ? "total_cx9l" : "total_fob";
  const denominator = Number(((scopeResult.data as any[] | null) ?? [])[0]?.[metricKey]);
  if (!Number.isFinite(denominator) || denominator <= 0) {
    const failure = exactTotalsUnavailableMsg("O recorte regional não retornou um denominador válido.");
    return { answer: failure, blocks: names.map(() => failure) };
  }
  return formatFourNamedWineShares(
    names.map((name, index) => ({
      name: name.val,
      total: Number(((nameResults[index].data as any[] | null) ?? [])[0]?.[metricKey]),
    })),
    denominator,
    intent.rank_by,
  );
}

/**
 * Legacy compatibility path for deployments that do not yet have v159. New
 * price-range queries use market_ai_exact_trade_price_range above.
 */
export async function queryBrasilImportsPriceRangeFallback(
  args: any,
  filtros: SessionFiltros,
  filters: Array<{ dim: string; val: string }>,
): Promise<string> {
  const min = Number(args.preco_min_usd);
  const max = Number(args.preco_max_usd);
  const dimension = normalizeIntentDimensionForRpc(String(args.dimension ?? "rotulo"), "market_brasil_imports");
  const entityColumn = mapDimToColumn(dimension, "market_brasil_imports");
  if (!entityColumn || !Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    return unsupportedToolFilterMsg(["faixa de preço FOB"]);
  }

  const period = buildPeriodFilter(filtros);
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  const segmentPrefixes = getBrasilImportsPriceSegmentPrefixes(min, max);
  const groups = new Map<string, { fob: number; c9l: number }>();
  let offset = 0;

  while (offset < MAX_ROWS) {
    let query: any = supabaseAdmin
      .from("market_brasil_imports" as any)
      .select(`"${entityColumn}","FOB US$","C9L"`)
      .order("ID", { ascending: true })
      .range(offset, offset + PAGE - 1);

    if (args.ano != null) query = query.eq("ANO", args.ano);
    else if (period.anoMin) query = query.gte("ANO", period.anoMin);
    if (args.ano == null && period.anoMax) query = query.lte("ANO", period.anoMax);
    if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);
    for (const filter of filters) {
      const column = mapDimToColumn(filter.dim, "market_brasil_imports");
      if (!column) continue;
      if (filter.dim === "descricao_ncm" || filter.dim === "tipo") {
        query = query.eq(column, filter.val);
      } else {
        query = query.ilike(`"${column}"`, `%${filter.val}%`);
      }
    }
    if (segmentPrefixes.length) {
      const segmentFilters = segmentPrefixes
        .map(prefix => `"SEG PREÇO FOB / C9L".ilike.${prefix}%`)
        .join(",");
      query = query.or(segmentFilters);
    }

    const { data, error } = await query;
    if (error) return toolFailureMsg(error.message);
    const rows = (data as any[] | null) ?? [];
    for (const row of rows) {
      const fob = retailNum(row["FOB US$"]);
      const c9l = retailNum(row.C9L);
      const unitPrice = c9l > 0 ? fob / c9l : NaN;
      if (!Number.isFinite(unitPrice) || unitPrice < min || unitPrice > max) continue;
      const rawEntity = String(row[entityColumn] ?? "").trim().replace(/\s+/g, " ");
      const entity = rawEntity || "Outros (sem especificação)";
      const previous = groups.get(entity) ?? { fob: 0, c9l: 0 };
      previous.fob += fob;
      previous.c9l += c9l;
      groups.set(entity, previous);
    }

    if (rows.length < PAGE) break;
    offset += PAGE;
  }

  if (offset >= MAX_ROWS) {
    return toolFailureMsg("A consulta por faixa de preço excedeu o limite seguro de registros.");
  }
  if (groups.size === 0) return emptyResultMsg();

  const rankByVolume = String(args.rank_by ?? "fob").toLowerCase() === "volume";
  const total = [...groups.values()].reduce((sum, group) => sum + (rankByVolume ? group.c9l : group.fob), 0);
  if (!(total > 0)) return emptyResultMsg();

  const rows = [...groups.entries()]
    .map(([entity, group]) => ({
      entity,
      share_pct: (rankByVolume ? group.c9l : group.fob) / total * 100,
      avg_price_c9l: group.c9l > 0 ? group.fob / group.c9l : null,
      volume_cx9l: group.c9l,
    }))
    .sort((a, b) => b.share_pct - a.share_pct)
    .slice(0, Number(args.top_n) || 15);

  const displayDimension = dimension === "marca" ? "produtor" : dimension;
  return `**Faixa exata de preço FOB: US$ ${min.toFixed(2)}–US$ ${max.toFixed(2)}/C9L.**\n${formatGenericResult(rows, displayDimension, args.rank_by, {
    limit: Number(args.top_n) || 15,
    maxLimit: 100,
  })}`;
}

export async function brasilImportsSourceConfirmsScope(
  intent: ValidatedRankingIntent,
  filtros: SessionFiltros,
  question: string,
): Promise<boolean> {
  const hasMonthScope = intent.mes != null || intent.mes_fim != null;
  const dimensions = intent.dimensions?.length ? intent.dimensions : [intent.dimension];
  const dimensionColumns = dimensions
    .map(dimension => mapDimToColumn(
      normalizeIntentDimensionForRpc(dimension, "market_brasil_imports"),
      "market_brasil_imports",
    ))
    .filter((column): column is string => Boolean(column));
  if (!dimensionColumns.length) return false;

  let query: any = supabaseAdmin
    .from("market_brasil_imports" as any)
    .select(hasMonthScope ? '"MÊS"' : "*", hasMonthScope
      ? {}
      : { count: "exact", head: true });
  const requestedRange = extractEvolutionYearRangeFromQuestion(question);
  const period = buildPeriodFilter(filtros);
  const yearStart = intent.ano ?? requestedRange?.anoInicio ?? period.anoMin;
  const yearEnd = intent.ano ?? requestedRange?.anoFim ?? period.anoMax;
  if (yearStart != null) query = query.gte("ANO", yearStart);
  if (yearEnd != null) query = query.lte("ANO", yearEnd);
  if (filtros.produtos?.length) query = query.in("DESCRICAO_NCM", filtros.produtos);

  for (const rawFilter of intent.filters) {
    const filter = normalizeMarketFilterForTable(
      "market_brasil_imports",
      rawFilter.dim,
      rawFilter.val,
    );
    const column = mapDimToColumn(filter.dim, "market_brasil_imports");
    if (!column) return false;
    const value = filter.dim === "pais_origem"
      ? normalizeGeoValue(filter.val, "market_brasil_imports")
      : filter.val;
    query = applyBrasilImportsDocConstraint(query, filter.dim, value, column);
  }
  for (const column of dimensionColumns) {
    query = query.not(column, "is", null).neq(column, "").neq(column, "-");
  }
  if (hasMonthScope) query = query.limit(10_000);
  const { count, data, error } = await query;
  if (error) {
    logger.warn({ error, dimensions, filters: intent.filters }, "market-ai empty-scope diagnostic failed");
    return false;
  }
  if (!hasMonthScope) return Number(count ?? 0) > 0;
  const monthStart = intent.mes ?? 1;
  const monthEnd = intent.mes_fim ?? intent.mes ?? 12;
  return ((data as any[] | null) ?? []).some(row => {
    const month = brasilImportsMonthNumber(row["MÊS"]);
    return month != null && month >= monthStart && month <= monthEnd;
  });
}
