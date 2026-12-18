// Despacho das tool calls para as consultas e montagem do contexto Pareto.
import { type RetailCatalogResolution, applyRetailCatalogResolution } from "./marketAiRetailCatalog.js";
import { inheritRetailScope, retailHasExplicitColor, retailHasSkuIntent, applyRetailScopeConstraints } from "./marketAiRetailScope.js";
import { isRetailAlcoholFreeRequest } from "./marketAiRetailAlcohol.js";
import { explicitRetailCategory } from "./marketAiRetailCategories.js";
import { applyRetailQuestionConstraints, enforceRetailSkuVolumeOrder } from "./marketAiRetailQuestion.js";
import { applyTradePriceRangeConstraints, applyGlobalRankingDimensionConstraint, requestedRankingLimit, applyBrasilImportsOriginExclusion, hasExplicitRankingLimit, getBrasilImportsRollingMonths } from "./marketAiQuestionIntent.js";
import { normalizeGeoValue, GEO_DIM_RE, stripAccents, mergeCountryRows, normalizeBrasilImportsLabelAlias } from "./marketAiGeoNormalization.js";
import { type SessionFiltros, toolFailureMsg, unsupportedToolFilterMsg, buildPeriodFilter, normalizeMarketRankByForRpc, emptyResultMsg, isSplitChablisDoc, isToolDataResult } from "./marketAiQueryBasics.js";
import { FILTERED_RPC_DIMENSIONS, PERIOD_COLUMN, DEDICATED_FILTERED_RPC, PARETO_RPC } from "./marketAiRouter.js";
import { getSupportedIntentDimensions, normalizeIntentDimensionForRpc, marketAiRankingMaxLimit, getMarketQueryFilterLimit, normalizeMarketFilterForTable } from "./marketAiIntent.js";
import { queryGlobalLastPeriod, queryExactTradePriceRange, isGlobalFilteredRpcUnavailable, queryGlobalDirectRanking, queryGlobalTimeSeries, queryGlobalRankings, canonicalGlobalDirection, buildGlobalRankingRpcParams, formatGlobalRankingScopeNote } from "./marketAiGlobalQueries.js";
import { supabaseAdmin } from "./marketAiClients.js";
import { buildBrasilImportsFilteredRpcParams, isBrasilImportsFilteredRpcUnavailable, queryBrasilImportsDirectRanking, queryBrasilImportsRollingYearRanking, queryBrasilImportsSplitChablisRanking, shouldUseBrasilImportsDirectDocRanking, queryBrasilImportsPriceRangeFallback, queryFilteredData, queryDedicatedTimeSeries } from "./marketAiBrasilImportsQueries.js";
import { formatGenericResult, formatParetoResult, formatAggregatesBlock } from "./marketAiResultFormatting.js";
import { queryRetailProducts, queryRetailStats } from "./marketAiRetailQueries.js";
import { logger } from "./logger.js";
import { validRankingCursor, selectRankingPage } from "./marketAiRankingPagination.js";

// ── AGGREGATES_RPC ────────────────────────────────────────────────────────────
// Preço médio ponderado (FOB/C9L) por tipo de produto — registrado aqui pois
// é usado exclusivamente para montar o contexto da IA.
const AGGREGATES_RPC: Record<string, string> = {
  market_brasil_imports: "market_brasil_imports_aggregates",
  EXP_BRASIL:            "market_ai_aggregates_exp_brasil",
  EXP_ARGENTINA:         "market_ai_aggregates_exp_argentina",
  EXP_CHILE:             "market_ai_aggregates_exp_chile",
  EXP_URUGUAI:           "market_ai_aggregates_exp_uruguai",
  IMP_COLOMBIA:          "market_ai_aggregates_imp_colombia",
  IMP_EQUADOR:           "market_ai_aggregates_imp_equador",
  IMP_MEXICO:            "market_ai_aggregates_imp_mexico",
  IMP_PANAMA:            "market_ai_aggregates_imp_panama",
  IMP_PERU:              "market_ai_aggregates_imp_peru",
  IMP_REPDOMINICANA:     "market_ai_aggregates_imp_repdominicana",
  // wine_imports: sem dados financeiros — sem entrada aqui
};

// ── Pareto context cache (5 min) ──────────────────────────────────────────────
const paretoCache = new Map<string, { data: string; exp: number }>();

// ── Tool dispatch ─────────────────────────────────────────────────────────────

/** Pure Retail call finalizer used for both planning and execution. */
export function finalizeRetailToolCall(
  toolName: string,
  toolArgs: Record<string, unknown>,
  sourceQuestion?: string,
  previousPlan?: unknown,
  catalogResolution?: RetailCatalogResolution,
): { name: string; args: Record<string, unknown> } {
  const inherited = inheritRetailScope(toolName, toolArgs, sourceQuestion ?? "", previousPlan);
  toolName = inherited.name;
  const args = inherited.args;
  if (isRetailAlcoholFreeRequest(sourceQuestion ?? "") && inherited.preserveOrder === undefined
    && !retailHasExplicitColor(sourceQuestion ?? "")) {
    // Even a bare new "Sem álcool" must not accept a model-inferred color.
    delete args.tipo;
    if (/^(?:VINHO )?(?:BRANCO|TINTO|ROSE|OUTROS)$/i.test(String(args.tipo_espumante ?? ""))) delete args.tipo_espumante;
  }
  if (isRetailAlcoholFreeRequest(sourceQuestion ?? "") && inherited.preserveOrder === undefined
    && !explicitRetailCategory(sourceQuestion ?? "") && !/\bvinhos?\b/i.test(sourceQuestion ?? "")) {
    // A style column shared with still wines does not imply ESPUMANTE.
    delete args.categoria;
  }
  for (const key of Object.keys(args)) if (key.startsWith("_")) delete args[key];
  delete args.product_offset; // Pagination is derived only from the saved server plan.
  applyRetailQuestionConstraints(args, sourceQuestion);
  const skuIntent = retailHasSkuIntent(sourceQuestion ?? "");
  // A list of SKUs is a product result, not a model-inferred brand aggregate.
  if (skuIntent && ["get_retail_stats", "query_retail_stats", "search_retail_products"].includes(toolName)
    && !/\bpre[cç]o\s+m[eé]dio\b/i.test(sourceQuestion ?? "")) {
    toolName = "search_retail_products";
    delete args.group_by;
    delete args.result_kind;
    delete args.rank_by;
    if (/\b(?:todos|todas|all)\b/i.test(sourceQuestion ?? "")) {
      args.limit = 15;
      delete args.top_n;
    }
  }
  if (toolName === "search_retail_products" && (!inherited.preserveOrder || skuIntent)) {
    enforceRetailSkuVolumeOrder(args, sourceQuestion);
  }
  applyTradePriceRangeConstraints(args, "market_brasil_retail", sourceQuestion);
  if (sourceQuestion) applyRetailScopeConstraints(args, sourceQuestion);
  if (inherited.preserveOrder !== undefined) {
    const filters = Object.fromEntries(["regiao", "doc", "uva"]
      .filter(key => Boolean(args[key])).map(key => [key, String(args[key])]));
    applyRetailCatalogResolution(args, { filters, choices: [] });
  }
  if (catalogResolution) applyRetailCatalogResolution(args, catalogResolution);
  if (args.result_kind === "ranking" && args.group_by) toolName = "get_retail_stats";
  const requestedLimit = sourceQuestion?.match(/\bTOP\s*(\d{1,2})\b|\b(\d{1,2})\s+(?:SKUS|PRODUTOS|ITENS|ROTULOS|RÓTULOS|VINHOS)\b/i);
  if (requestedLimit) {
    const limit = Math.min(Math.max(Number(requestedLimit[1] ?? requestedLimit[2]), 1), 50);
    if (toolName === "search_retail_products") args.limit = limit;
    else args.top_n = limit;
  }
  if (toolName === "search_retail_products" && skuIntent && !requestedLimit) {
    args.limit = 15;
    delete args.top_n;
  }
  if (typeof args.pais_origem === "string") {
    args.pais_origem = normalizeGeoValue(args.pais_origem, "market_brasil_retail");
  }
  if (Array.isArray(args.filters)) {
    args.filters = (args.filters as Array<{ dim?: string; val?: string }>).map(filter =>
      filter && typeof filter.val === "string" && GEO_DIM_RE.test(filter.dim ?? "")
        ? { ...filter, val: normalizeGeoValue(filter.val, "market_brasil_retail") }
        : filter
    );
  }
  if (typeof args.filter_val === "string" && GEO_DIM_RE.test(String(args.filter_dim ?? ""))) {
    args.filter_val = normalizeGeoValue(args.filter_val, "market_brasil_retail");
  }
  return { name: toolName, args };
}

export async function dispatchTool(
  toolName: string,
  toolArgs: Record<string, unknown>,
  tableName: string,
  filtros: SessionFiltros,
  sourceQuestion?: string,
  finalizedRetailArgs = false,
): Promise<string> {
  try {
    const exclusions = toolArgs.exclude_filters;
    if (Array.isArray(exclusions) && exclusions.length) {
      const filter = exclusions[0] as { dim?: unknown; val?: unknown } | null;
      const validSingleOriginExclusion = tableName === "market_brasil_imports"
        && exclusions.length === 1
        && filter?.dim === "pais_origem"
        && typeof filter.val === "string"
        && stripAccents(filter.val).trim().toUpperCase() === "CHILE"
        && ["distribuidor", "importador"].includes(String(toolArgs.dimension ?? ""));
      if (!validSingleOriginExclusion) {
        return toolFailureMsg("Exclusão de origem inválida para esta consulta.");
      }
      if (
        toolArgs.rolling_months != null
        || toolArgs.ytd === true
        || toolArgs.ano_inicio != null
        || toolArgs.ano_fim != null
        || (Array.isArray(toolArgs.comparison_years) && toolArgs.comparison_years.length)
      ) {
        return toolFailureMsg("A exclusão por origem exige um período único e fechado.");
      }
      if (toolName !== "get_market_data" && toolName !== "get_filtered_data") {
        return toolFailureMsg("A exclusão por origem está disponível apenas em rankings de importadores.");
      }
      if (Array.isArray(toolArgs.filters)
        && (toolArgs.filters as Array<{ dim?: unknown }>).some(item => item?.dim === "pais_origem")) {
        return toolFailureMsg("Não é possível combinar exclusão de origem com um filtro positivo de origem.");
      }
      if (typeof toolArgs.pais_origem === "string" && toolArgs.pais_origem.trim()) {
        return toolFailureMsg("Não é possível combinar exclusão de origem com um filtro positivo de origem.");
      }
    }
    // Final server-side guard: model/tool payloads can bypass the validated
    // intent path (notably follow-ups and legacy tool calls). Never let an
    // unsupported dimension degrade into a broader ranking.
    const rpcDimensions = new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
    // Argentina's SQL compatibility map contains a legacy `marca` key, but
    // its public base profile explicitly does not support brands/labels.
    const publicDimensions = tableName === "EXP_ARGENTINA"
      ? new Set(getSupportedIntentDimensions(tableName))
      : rpcDimensions;
    if (rpcDimensions.size > 0 && (toolName === "get_market_data" || toolName === "get_filtered_data")) {
      const requested = normalizeIntentDimensionForRpc(
        String(toolArgs.dimension ?? "rotulo"),
        tableName,
      );
      const dimensions = [
        requested,
        ...(Array.isArray(toolArgs.filters)
          ? (toolArgs.filters as Array<{ dim?: unknown }>).map(filter =>
            normalizeIntentDimensionForRpc(String(filter?.dim ?? ""), tableName))
          : []),
      ].filter(Boolean);
      const unsupported = [...new Set(dimensions.filter(dimension => !publicDimensions.has(dimension)))];
      if (unsupported.length) return unsupportedToolFilterMsg(unsupported);
    }
    const period = buildPeriodFilter(filtros);
    if (tableName === "market_brasil_retail" && !finalizedRetailArgs) {
      applyRetailQuestionConstraints(toolArgs, sourceQuestion);
      if (toolName === "search_retail_products") {
        enforceRetailSkuVolumeOrder(toolArgs, sourceQuestion);
      }
    }
    if (tableName === "market_global" && toolName === "get_global_rankings") {
      applyGlobalRankingDimensionConstraint(toolArgs, sourceQuestion);
    }
    if (!finalizedRetailArgs) {
      applyTradePriceRangeConstraints(toolArgs, tableName, sourceQuestion);

      // Normaliza variações linguísticas de países ("brazil"/"br"/"eua"…) para o
      // nome usado nas bases antes de qualquer filtro geográfico.
      if (typeof toolArgs.pais_origem === "string") toolArgs.pais_origem = normalizeGeoValue(toolArgs.pais_origem, tableName);
      if (Array.isArray(toolArgs.filters)) {
        toolArgs.filters = (toolArgs.filters as Array<{ dim?: string; val?: string }>).map(f =>
          f && typeof f.val === "string" && GEO_DIM_RE.test(f.dim ?? "") ? { ...f, val: normalizeGeoValue(f.val, tableName) } : f
        );
      }
      if (typeof toolArgs.filter_val === "string" && GEO_DIM_RE.test(String(toolArgs.filter_dim ?? ""))) {
        toolArgs.filter_val = normalizeGeoValue(toolArgs.filter_val, tableName);
      }
    }

    if (toolName === "get_last_period") {
      if (tableName === "market_global") return await queryGlobalLastPeriod();
      const periodCol = PERIOD_COLUMN[tableName];
      if (!periodCol) return "Período não disponível para esta base.";
      const [minRes, maxRes] = await Promise.all([
        supabaseAdmin.from(tableName as any).select(periodCol).order(periodCol, { ascending: true }).limit(1),
        supabaseAdmin.from(tableName as any).select(periodCol).order(periodCol, { ascending: false }).limit(1),
      ]);
      const minYear = (minRes.data as any)?.[0]?.[periodCol];
      const maxYear = (maxRes.data as any)?.[0]?.[periodCol];
      return `Período disponível nesta base: de ${minYear} a ${maxYear}.`;
    }

    if (toolName === "get_market_data") {
      const isBrasilImports = tableName === "market_brasil_imports";
      const requestedDim = normalizeIntentDimensionForRpc(
        (toolArgs.dimension as string | undefined) ?? "rotulo",
        tableName,
      );
      toolArgs.top_n = requestedRankingLimit(
        sourceQuestion, toolArgs.top_n, marketAiRankingMaxLimit(tableName),
      );
        if ((toolArgs.preco_min_usd != null || toolArgs.preco_max_usd != null)
          && !(Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length)) {
          return await queryExactTradePriceRange(tableName, { ...toolArgs, dimension: requestedDim }, filtros, []);
        }

      // All tables that have a dedicated filtered RPC use it for get_market_data —
      // it always returns a clean single-dimension ranking (no mixing of dimensions).
      const dedRpc = DEDICATED_FILTERED_RPC[tableName];
      if (dedRpc) {
        if (!(FILTERED_RPC_DIMENSIONS[tableName] ?? []).includes(requestedDim)) {
          return unsupportedToolFilterMsg([requestedDim]);
        }
        let params: Record<string, unknown>;
        if (isBrasilImports) {
          params = buildBrasilImportsFilteredRpcParams({
            p_dimension: requestedDim,
            p_ano_corte: toolArgs.ano ?? period.anoMin ?? null,
            p_ano_fim:   toolArgs.ano ?? period.anoMax ?? null,
            p_mes_min:   toolArgs.mes ?? null,
            p_mes_max:   toolArgs.mes_fim ?? toolArgs.mes ?? null,
            p_top_n:     toolArgs.top_n,
            p_rank_by:   normalizeMarketRankByForRpc(toolArgs.rank_by, tableName),
          });
          if (filtros.produtos?.length) params.p_produtos = filtros.produtos;
          if (toolArgs.pais_origem) { params.p_filter1_dim = "pais_origem"; params.p_filter1_val = toolArgs.pais_origem; }
          if (toolArgs.preco_min_usd != null) params.p_preco_min_usd = toolArgs.preco_min_usd;
          if (toolArgs.preco_max_usd != null) params.p_preco_max_usd = toolArgs.preco_max_usd;
        } else {
          // Dedicated country tables (EXP_ARGENTINA, IMP_COLOMBIA, …)
          params = {
            p_dimension: requestedDim,
            p_ano:       toolArgs.ano ?? null,
            p_mes:       toolArgs.mes ?? null,
            p_mes_fim:   toolArgs.mes_fim ?? null,
            p_top_n:     toolArgs.top_n,
            p_rank_by:   normalizeMarketRankByForRpc(toolArgs.rank_by, tableName),
          };
          if (toolArgs.pais_origem) { params.p_filter_dim_1 = "pais_origem"; params.p_filter_val_1 = toolArgs.pais_origem; }
        }
        applyBrasilImportsOriginExclusion(params, toolArgs, tableName);
        const { data, error } = await supabaseAdmin.rpc(dedRpc, params);
        if (error) {
          if (tableName === "market_brasil_imports" && isBrasilImportsFilteredRpcUnavailable(error)) {
            if (Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length) {
              return toolFailureMsg("A exclusão por origem ainda não está disponível na base.");
            }
            return await queryBrasilImportsDirectRanking(
              { ...toolArgs, dimension: requestedDim },
              filtros,
              toolArgs.pais_origem ? [{ dim: "pais_origem", val: String(toolArgs.pais_origem) }] : [],
            );
          }
          if (tableName === "market_global" && isGlobalFilteredRpcUnavailable(error)) {
            return await queryGlobalDirectRanking(
              {
                ...toolArgs,
                dimension: requestedDim,
                top_n: toolArgs.top_n,
                filters: toolArgs.pais_origem
                  ? [{ dim: "pais_origem", val: String(toolArgs.pais_origem) }]
                  : [],
              },
              filtros,
            );
          }
          return toolFailureMsg(error.message);
        }
        if (!data || (data as any[]).length === 0) return emptyResultMsg();
        const rows0 = tableName === "market_global" && /pais/i.test(String(requestedDim))
          ? mergeCountryRows(data as any[]) : (data as any[]);
        return formatGenericResult(rows0, requestedDim, "value", {
          limit: Number(toolArgs.top_n) || 15,
          maxLimit: marketAiRankingMaxLimit(tableName),
          showMoreLabelsHint: !hasExplicitRankingLimit(sourceQuestion),
        });
      }

      // Fallback for tables without a dedicated filtered RPC (market_global, wine_imports)
      const paretoRpc = PARETO_RPC[tableName];
      if (!paretoRpc) return "Dados de Pareto não disponíveis para esta tabela.";
      const params: Record<string, unknown> = {};
      if (toolArgs.pais_origem) params.p_pais_origem = toolArgs.pais_origem;
      if (toolArgs.ano) params.p_ano = toolArgs.ano;
      if (toolArgs.mes) params.p_mes = toolArgs.mes;
      if (toolArgs.mes_fim) params.p_mes_fim = toolArgs.mes_fim;
      if (period.anoMin) params.p_ano_inicio = period.anoMin;
      if (period.anoMax) params.p_ano_fim    = period.anoMax;
      const { data, error } = await supabaseAdmin.rpc(paretoRpc, params);
      if (error) return toolFailureMsg(error.message);
      if (!data || (data as any[]).length === 0) return emptyResultMsg();
      return formatParetoResult(data as any[], tableName);
    }

    if (toolName === "get_filtered_data") {
      const filters = ((toolArgs.filters as Array<{ dim: string; val: string }>) ?? [])
        .slice(0, getMarketQueryFilterLimit(tableName))
        .map(filter => {
          const dim = normalizeIntentDimensionForRpc(filter.dim, tableName);
          const normalized = normalizeMarketFilterForTable(tableName, dim, filter.val);
          return {
            dim: normalized.dim,
            val: normalized.dim === "rotulo"
              ? normalizeBrasilImportsLabelAlias(normalized.val)
              : normalized.val,
            ...((filter as { op?: unknown }).op === "contains" ? { op: "contains" as const } : {}),
          };
        });
      const requestedDim = normalizeIntentDimensionForRpc(String(toolArgs.dimension ?? "rotulo"), tableName);
      toolArgs.top_n = requestedRankingLimit(
        sourceQuestion, toolArgs.top_n, marketAiRankingMaxLimit(tableName),
      );
      const rollingMonths = tableName === "market_brasil_imports"
        ? getBrasilImportsRollingMonths(sourceQuestion)
        : null;
      if (rollingMonths != null) {
        return await queryBrasilImportsRollingYearRanking(
          { ...toolArgs, dimension: requestedDim, rolling_months: rollingMonths },
          filtros,
          filters,
        );
      }
        if ((toolArgs.preco_min_usd != null || toolArgs.preco_max_usd != null)
          && !(Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length)) {
          // A deployed exact-price RPC can silently ignore newer filters.
          // Read Brasil source rows directly so category/type constraints are
          // enforced for price rankings as well.
          if (tableName === "market_brasil_imports") {
            return await queryBrasilImportsPriceRangeFallback(
              { ...toolArgs, dimension: requestedDim },
              filtros,
              filters,
            );
          }
          return await queryExactTradePriceRange(tableName, { ...toolArgs, dimension: requestedDim }, filtros, filters);
        }
      if (tableName === "market_brasil_imports" && requestedDim === "doc") {
        return await queryBrasilImportsSplitChablisRanking(
          { ...toolArgs, dimension: requestedDim, filters },
          filtros,
          filters,
        );
      }
      if (
        tableName === "market_brasil_imports"
        && filters.some(filter => filter.dim === "doc" && isSplitChablisDoc(filter.val))
      ) {
        return await queryBrasilImportsSplitChablisRanking(
          { ...toolArgs, filters },
          filtros,
          filters,
        );
      }
      if (
        tableName === "market_brasil_imports"
        && !(Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length)
        && (
          shouldUseBrasilImportsDirectDocRanking(filters)
          || filters.some(filter => (filter as { op?: unknown }).op === "contains")
        )
      ) {
        return await queryBrasilImportsDirectRanking(
          { ...toolArgs, dimension: requestedDim, filters },
          filtros,
          filters,
        );
      }
      const dedRpc = DEDICATED_FILTERED_RPC[tableName];
      if (dedRpc) {
        const supportedRpcDims = new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
        const unsupported = [
          ...(supportedRpcDims.has(requestedDim) ? [] : [requestedDim]),
          ...filters.filter(filter => !supportedRpcDims.has(filter.dim)).map(filter => filter.dim),
        ];
        if (unsupported.length) return unsupportedToolFilterMsg([...new Set(unsupported)]);

        let params: Record<string, unknown>;
        if (tableName === "market_brasil_imports") {
          // market_brasil_imports uses a different param schema
          params = buildBrasilImportsFilteredRpcParams({
            p_dimension: requestedDim,
            p_ano_corte: toolArgs.ano ?? period.anoMin ?? null,
            p_ano_fim:   toolArgs.ano ?? period.anoMax ?? null,
            p_mes_min:   toolArgs.mes ?? null,
            p_mes_max:   toolArgs.mes_fim ?? toolArgs.mes ?? null,
            p_top_n:     toolArgs.top_n ?? 15,
            p_rank_by:   toolArgs.rank_by ?? "fob",
          });
          if (filtros.produtos?.length) params.p_produtos = filtros.produtos;
          // filter keys: p_filter1_dim / p_filter1_val (not p_filter_dim_1)
          // Pass dim names as-is — the RPC's internal dmap handles the mapping
          // to physical column names (e.g. "distribuidor" → "PROVÁVEL DISTRIBUIDOR")
          filters.forEach((f, i) => { params[`p_filter${i+1}_dim`] = f.dim; params[`p_filter${i+1}_val`] = f.val; });
          if (toolArgs.preco_min_usd != null) params.p_preco_min_usd = toolArgs.preco_min_usd;
          if (toolArgs.preco_max_usd != null) params.p_preco_max_usd = toolArgs.preco_max_usd;
        } else {
          params = {
            p_dimension: requestedDim,
            p_ano:       toolArgs.ano ?? null,
            p_mes:       toolArgs.mes ?? null,
            p_mes_fim:   toolArgs.mes_fim ?? null,
            p_top_n:     toolArgs.top_n ?? 15,
            p_rank_by:   toolArgs.rank_by ?? "value",
          };
          filters.forEach((f, i) => { params[`p_filter_dim_${i+1}`] = f.dim; params[`p_filter_val_${i+1}`] = f.val; });
        }
        applyBrasilImportsOriginExclusion(params, toolArgs, tableName);
        let { data, error } = await supabaseAdmin.rpc(dedRpc, params);
        if (
          error &&
          tableName === "market_brasil_imports" &&
          toolArgs.preco_min_usd != null &&
          toolArgs.preco_max_usd != null &&
          !(Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length) &&
          /could not find the function/i.test(error.message)
        ) {
          return await queryBrasilImportsPriceRangeFallback(
            { ...toolArgs, dimension: requestedDim },
            filtros,
            filters,
          );
        }
        if (error) {
          if (tableName === "market_brasil_imports" && isBrasilImportsFilteredRpcUnavailable(error)) {
            if (Array.isArray(toolArgs.exclude_filters) && toolArgs.exclude_filters.length) {
              return toolFailureMsg("A exclusão por origem ainda não está disponível na base.");
            }
            return await queryBrasilImportsDirectRanking(
              { ...toolArgs, dimension: requestedDim, filters },
              filtros,
              filters,
            );
          }
          if (tableName === "market_global" && isGlobalFilteredRpcUnavailable(error)) {
            return await queryGlobalDirectRanking(
              { ...toolArgs, dimension: requestedDim, filters },
              filtros,
            );
          }
          return toolFailureMsg(error.message);
        }
        if (!data || (data as any[]).length === 0) return emptyResultMsg();
        // Use the original toolArgs.dimension as label — pre-normalization name
        // (e.g. "produtor" not "marca") so the model sees the right context.
        const resolvedDim = String(toolArgs.dimension ?? (params as any).p_dimension ?? "");
        let rows0 = tableName === "market_global" && /pais/i.test(resolvedDim)
          ? mergeCountryRows(data as any[]) : (data as any[]);
        return formatGenericResult(rows0, resolvedDim, toolArgs.rank_by, {
          limit: Number(toolArgs.top_n) || 15,
          maxLimit: marketAiRankingMaxLimit(tableName),
          showMoreLabelsHint: !hasExplicitRankingLimit(sourceQuestion),
        });
      }
      // Brasil standard: direct query
      return await queryFilteredData(tableName, toolArgs as any, filtros);
    }

    // Evolução no tempo / comparação entre anos para bases com RPC dedicada:
    // chama a RPC filtrada ano a ano e monta a série (share% e preço médio).
    if (
      (toolName === "get_time_series" || toolName === "get_yoy_comparison" || toolName === "get_trending") &&
      DEDICATED_FILTERED_RPC[tableName]
    ) {
      // Global also uses its own per-year aggregation because it must preserve
      // the selected IMP/EXP direction in both ranks and exact totals.
      if (tableName === "market_global") return await queryGlobalTimeSeries(toolArgs as any, filtros, sourceQuestion);
      return await queryDedicatedTimeSeries(tableName, toolName, toolArgs, period, filtros, sourceQuestion);
    }

    if (toolName === "search_retail_products") {
      return await queryRetailProducts(toolArgs as any);
    }

    if (toolName === "get_retail_stats") {
      return await queryRetailStats(toolArgs as any);
    }

    if (toolName === "get_global_rankings") {
      return await queryGlobalRankings(toolArgs as any, filtros);
    }

    if (toolName === "get_global_time_series") {
      return await queryGlobalTimeSeries(toolArgs as any, filtros, sourceQuestion);
    }

    // Other tools for Brasil standard — delegate to RPC or return placeholder
    return await queryGenericBrasilTool(toolName, toolArgs, tableName, filtros);

  } catch (err) {
    logger.warn({ err, toolName }, "dispatchTool error");
    return toolFailureMsg(`ferramenta ${toolName}`);
  }
}

async function queryGenericBrasilTool(toolName: string, args: any, tableName: string, filtros: SessionFiltros): Promise<string> {
  // For tools not yet individually implemented, fall back to get_filtered_data style
  if (toolName === "get_cross_dimension_data" || toolName === "search_entity") {
    // Any table with a dedicated filtered RPC must use it for cross-dimension
    // queries. A direct table query returns transaction rows, so repeated
    // destinations (e.g. BRAZIL fifteen times) can leak into the answer instead
    // of one aggregated ranking with share%.
    if (DEDICATED_FILTERED_RPC[tableName]) {
      // Normalize filter dim: the model sometimes uses "importador" (natural language)
      // but the brasil table maps both "importador" and "distribuidor" → "PROVÁVEL DISTRIBUIDOR".
      // Also normalize target_dim: "marca" → "rotulo" consistent with get_filtered_data redirect.
      const normalizeFilterDim = (dim: string | undefined) => {
        if (!dim) return dim;
        if (dim === "importador") return "distribuidor";
        return dim;
      };
      const primaryFilter = args.filter_dim
        ? [{ dim: normalizeFilterDim(args.filter_dim as string) as string, val: args.filter_val as string }]
        : [];
      const extraFilters = Array.isArray(args.extra_filters)
        ? (args.extra_filters as Array<{ dim: string; val: string }>).map(f => ({ ...f, dim: normalizeFilterDim(f.dim) as string }))
        : [];
      const rawFilters = [...primaryFilter, ...extraFilters];
      return await dispatchTool("get_filtered_data", {
        dimension: args.target_dim ?? args.dim,
        filters: rawFilters,
        ano: args.ano,
        mes: args.mes,
        mes_fim: args.mes_fim,
        top_n: args.top_n,
        rank_by: args.rank_by,
      }, tableName, filtros);
    }
    return await queryFilteredData(tableName, {
      dimension: args.target_dim ?? args.dim,
      filters: args.filter_dim ? [{ dim: args.filter_dim, val: args.filter_val }] : [],
      ano: args.ano,
      mes: args.mes,
      mes_fim: args.mes_fim,
    }, filtros);
  }
  // Ferramentas sem implementação para esta base: dizer a verdade ao modelo,
  // senão ele preenche a resposta com números inventados.
  return `⚠️ A ferramenta ${toolName} não está disponível para esta base. ` +
    `NÃO invente números — use get_filtered_data/get_market_data para os dados disponíveis ` +
    `e informe ao usuário qualquer limitação.`;
}

// ── Pareto Context Builder ────────────────────────────────────────────────────

export async function buildParetoContext(tableName: string, filtros: SessionFiltros): Promise<string> {
  const cacheKey = JSON.stringify({
    tableName,
    produtos: filtros.produtos,
    periodo: filtros.periodo,
    direcao: filtros.direcao,
  });
  const cached   = paretoCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) return cached.data;

  try {
    const paretoRpc = PARETO_RPC[tableName];
    if (!paretoRpc) return "";

    const period = buildPeriodFilter(filtros);
    const isBrasilImports = tableName === "market_brasil_imports";

    // ── Tables with a dedicated filtered RPC: build two separate dimension blocks
    // so the context clearly labels what each list represents (entity vs geography).
    const dedRpc = DEDICATED_FILTERED_RPC[tableName];
    if (dedRpc) {
      let dim1: string, dim2: string, label1: string, label2: string;
      let baseParams: Record<string, unknown>;

      if (isBrasilImports) {
        dim1 = "marca";     label1 = "Top marcas (por volume FOB)";
        dim2 = "pais_origem"; label2 = "Top países de origem (por volume FOB)";
        baseParams = buildBrasilImportsFilteredRpcParams({
          p_ano_corte: period.anoMin ?? null,
          p_ano_fim:   period.anoMax ?? null,
          p_mes_min:   null,
          p_mes_max:   null,
          p_top_n:     15,
          p_rank_by:   "fob",
        });
        if (filtros.produtos?.length) baseParams.p_produtos = filtros.produtos;
      } else if (tableName.startsWith("EXP_")) {
        // EXP tables: entity = exportador, geographic = pais_destino
        dim1 = "exportador";   label1 = "Top exportadores (por volume)";
        dim2 = "pais_destino"; label2 = "Top países de destino (por volume)";
        baseParams = { p_ano: period.anoMin ?? null, p_top_n: 15, p_rank_by: "value" };
      } else if (tableName === "market_global") {
        // Base global: não tem empresas — dimensões são países
        dim1 = "pais_base";   label1 = "Top países (base) por FOB";
        dim2 = "pais_origem"; label2 = "Top países de origem (por FOB)";
        baseParams = {
          p_ano: period.anoMin ?? null,
          p_ano_fim: period.anoMax ?? null,
          p_top_n: 15,
          p_rank_by: "value",
          p_direcao: canonicalGlobalDirection(filtros.direcao),
        };
      } else {
        // IMP tables: entity = importador, geographic = pais_origem
        dim1 = "importador";  label1 = "Top importadores (por volume)";
        dim2 = "pais_origem"; label2 = "Top países de origem (por volume)";
        baseParams = { p_ano: period.anoMin ?? null, p_top_n: 15, p_rank_by: "value" };
      }

      const aggRpc = AGGREGATES_RPC[tableName];
      const [res1, res2, aggRes] = await Promise.all([
        supabaseAdmin.rpc(dedRpc, { ...baseParams, p_dimension: dim1 }),
        supabaseAdmin.rpc(dedRpc, { ...baseParams, p_dimension: dim2 }),
        aggRpc ? Promise.resolve(supabaseAdmin.rpc(aggRpc, baseParams)).catch(() => ({ data: null })) : Promise.resolve({ data: null }),
      ]);

      const blocks: string[] = [];
      if (!res1.error && res1.data?.length) {
        blocks.push(`**${label1}:**\n` + formatGenericResult(res1.data as any[], dim1));
      }
      if (!res2.error && res2.data?.length) {
        blocks.push(`**${label2}:**\n` + formatGenericResult(res2.data as any[], dim2));
      }
      if ((aggRes as any).data?.length) {
        blocks.push(formatAggregatesBlock((aggRes as any).data as any[]));
      }

      const result = blocks.join("\n\n");
      if (result) paretoCache.set(cacheKey, { data: result, exp: Date.now() + 5 * 60 * 1000 });
      return result;
    }

    const params: Record<string, unknown> = {};
    // market_brasil_imports uses p_ano_corte; all others use p_ano_inicio
    const anoInitKey = isBrasilImports ? "p_ano_corte" : "p_ano_inicio";
    if (period.anoMin)  params[anoInitKey]  = period.anoMin;
    if (period.anoMax)  params.p_ano_fim    = period.anoMax;
    if (filtros.produtos?.length) params.p_produtos = filtros.produtos;

    // market_global needs p_direcao sent to the RPC
    if (tableName === "market_global") {
      const direction = canonicalGlobalDirection(filtros.direcao);
      if (direction) params.p_direcao = direction;
    }

    // Fire pareto + aggregates in parallel
    const aggRpc = AGGREGATES_RPC[tableName];
    const [paretoRes, aggRes] = await Promise.all([
      supabaseAdmin.rpc(paretoRpc, params),
      aggRpc
        ? Promise.resolve(supabaseAdmin.rpc(aggRpc, params)).catch(() => ({ data: null }))
        : Promise.resolve({ data: null }),
    ]);

    if (paretoRes.error) {
      logger.warn({ rpc: paretoRpc, err: paretoRes.error.message, tableName }, "buildParetoContext: RPC error");
      return "";
    }
    if (!paretoRes.data || (paretoRes.data as any[]).length === 0) return "";

    let result = formatParetoResult(paretoRes.data as any[], tableName);

    // Append real price-average block when available
    if ((aggRes as any).data && ((aggRes as any).data as any[]).length > 0) {
      result += "\n\n" + formatAggregatesBlock((aggRes as any).data as any[]);
    }

    paretoCache.set(cacheKey, { data: result, exp: Date.now() + 5 * 60 * 1000 });
    return result;
  } catch {
    return "";
  }
}

/** @internal exported for formatter contract tests. */
export async function queryRankingContinuation(args: Record<string, any>, tableName: string, filtros: SessionFiltros): Promise<string> {
  if (!validRankingCursor(args.ranking_page) || !DEDICATED_FILTERED_RPC[tableName])
    return toolFailureMsg("Não foi possível recuperar a continuação deste ranking.");
  const limit = Math.min(Math.max(Number(args.top_n) || 50, 1), 50);
  const prefixLimit = args.ranking_page.offset + limit + 1;
  const dimension = normalizeIntentDimensionForRpc(args.dimension, tableName);
  const filters = Array.isArray(args.filters) ? args.filters : [];
  const supported = new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
  if (!supported.has(dimension) || filters.some((filter: any) => !supported.has(filter.dim) || filter.op === "contains"))
    return unsupportedToolFilterMsg([dimension]);
  const period = buildPeriodFilter(filtros);
  let params: Record<string, unknown>;
  if (tableName === "market_brasil_imports") {
    params = buildBrasilImportsFilteredRpcParams({
      p_dimension: dimension, p_top_n: prefixLimit,
      p_rank_by: normalizeMarketRankByForRpc(args.rank_by, tableName),
      p_ano_corte: args.ano ?? args.ano_inicio ?? period.anoMin ?? null,
      p_ano_fim: args.ano ?? args.ano_fim ?? period.anoMax ?? null,
      p_mes_min: args.mes ?? null, p_mes_max: args.mes_fim ?? args.mes ?? null,
    });
    if (filtros.produtos?.length) params.p_produtos = filtros.produtos;
    filters.forEach((filter: any, index: number) => {
      params[`p_filter${index + 1}_dim`] = filter.dim;
      params[`p_filter${index + 1}_val`] = filter.val;
    });
    if (args.preco_min_usd != null) params.p_preco_min_usd = args.preco_min_usd;
    if (args.preco_max_usd != null) params.p_preco_max_usd = args.preco_max_usd;
    applyBrasilImportsOriginExclusion(params, args, tableName);
  } else if (tableName === "market_global") {
    params = { ...buildGlobalRankingRpcParams(args, filtros).params, p_top_n: prefixLimit };
  } else {
    params = {
      p_dimension: dimension, p_top_n: prefixLimit, p_rank_by: args.rank_by,
      p_ano: args.ano ?? null, p_mes: args.mes ?? null, p_mes_fim: args.mes_fim ?? null,
    };
    filters.forEach((filter: any, index: number) => {
      params[`p_filter_dim_${index + 1}`] = filter.dim;
      params[`p_filter_val_${index + 1}`] = filter.val;
    });
  }
  const { data, error } = await supabaseAdmin.rpc(DEDICATED_FILTERED_RPC[tableName], params);
  if (error) return toolFailureMsg(error.message);
  const sourceRows = tableName === "market_global" && /pais/i.test(dimension)
    ? mergeCountryRows(data ?? []) : data ?? [];
  const page = selectRankingPage(sourceRows, args.ranking_page, limit);
  if (!page.rows.length) return `${emptyResultMsg()}\nNão há mais opções disponíveis neste mesmo recorte. Nenhum crédito foi descontado.`;
  const formatted = formatGenericResult(page.rows, args.dimension, args.rank_by, { limit, offset: args.ranking_page.offset });
  if (!isToolDataResult(formatted)) return formatted;
  const scope = tableName === "market_global"
    ? formatGlobalRankingScopeNote(filters, args.rank_by, args.country_scope_label) : "";
  return `${scope}**Continuação do ranking: posições ${args.ranking_page.offset + 1} a ${args.ranking_page.offset + page.rows.length}.**\n`
    + formatted
    + (page.hasMore ? "\n\nHá mais opções neste mesmo recorte. Peça para ver mais." : "\n\nFim das opções disponíveis neste recorte.");
}
