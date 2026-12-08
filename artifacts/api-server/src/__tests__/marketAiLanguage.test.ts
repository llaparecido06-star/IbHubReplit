/**
 * marketAiLanguage.test.ts
 *
 * Verifies that IA de Mercado injects the correct language instruction into
 * every one of the five live prompt builders used by the chat route.
 *
 * The five prompt builders correspond to the five execution modes the route
 * selects at request time:
 *
 *   1. buildSystemPrompt360        — direcao="ideal360"  (Ideal 360° knowledge base)
 *   2. buildSystemPromptRetail     — direcao="retail"     (Brazilian retail prices)
 *   3. buildGlobalSystemPrompt     — source="global"      (63-country global aggregate)
 *   4. buildDedicatedCountrySystemPrompt — EXP_/IMP_ tables (dedicated export/import)
 *   5. buildSystemPrompt           — standard Brasil imports and everything else
 *
 * No Supabase connection, HTTP server, or OpenAI call is required.
 * All tested functions are pure prompt-string builders.
 */

import { describe, it, expect } from "vitest";
import {
  getLangInstruction,
  resolveUserLang,
  buildSystemPrompt360,
  buildIdeal360SystemMessage,
  isIdeal360ReportOverviewQuestion,
  isReliableIdeal360ShopperProfileChunk,
  expandIdeal360CitationRefs,
  stripIdeal360EvidenceCitations,
  validateIdeal360Evidence,
  isIdeal360PartnerRecommendationQuestion,
  ideal360PartnerRecommendationUnavailableMsg,
  selectGroundedMarketAnswer,
  buildSystemPromptRetail,
  explainRetailPriceSegment,
  buildGlobalSystemPrompt,
  buildDedicatedCountrySystemPrompt,
  removeImplicitDedicatedImportMarketOrigin,
  buildSystemPrompt,
  applyBrasilImportsPriceRangeConstraints,
  applyTradePriceRangeConstraints,
  getBrasilImportsPriceSegmentPrefixes,
  applyGlobalRankingDimensionConstraint,
  buildExactTradePriceRangeRpcParams,
  buildGlobalRankingRpcParams,
  globalRegionSourceCountryValues,
  formatGlobalRankingScopeNote,
  formatGenericResult,
  mergeCountryRows,
  normalizeGlobalCx9l,
  buildGlobalCountryTimeSeriesRpcParams,
  buildGlobalTimeSeriesPeriod,
  buildBrasilImportsGrowthContinuationArgs,
  getTemporalContinuationDimensions,
  isBrasilImportsNamedBusinessDetailEvolutionIntent,
  buildGlobalGrowthContinuationArgs,
  isGlobalEvolutionQuestion,
  applyBrasilImportsDefaultEvolutionPeriod,
  resolveBrasilImportsEvolutionYearArgs,
  formatMarketEvolutionGrowthLine,
  formatTemporalDimensionResults,
  formatAnnualRankingsUnderstanding,
  formatMarketTimeSeriesEntityName,
  preserveBrasilImportsFollowUpRankingMetrics,
  requestedRankingLimit,
  emptyResultMsg,
  resolveGlobalTimeSeriesMarketScope,
  buildDedicatedTimeSeriesRpcParams,
  calculateExactGrowth,
  calculatePriceEvolutionPercent,
  canonicalGlobalDirection,
  isGlobalFilteredRpcUnavailable,
  buildBrasilImportsFilteredRpcParams,
  mergeValidatedTimeSeriesScope,
  isBrasilImportsFilteredRpcUnavailable,
  inferBrasilImportsRegionListingIntent,
  inferBrasilImportsWineRegionRankingIntent,
  preservePendingCountryRegionConflict,
  isBrasilImportsDenominationYearSeriesQuestion,
  isBrasilImportsDenominationVolumeQuestion,
  isBrasilImportsAveragePriceAnnualSeriesQuestion,
  getBrasilImportsUnsupportedPriceClarification,
  resolveBrasilImportsReceiptIntent,
  isBrasilImportsMarginQuestion,
  brasilImportsMarginUnavailableMsg,
  inferBrasilImportsProducerAveragePriceEvolutionIntent,
  extractRequestedRecentYears,
  logicalBrasilImportsSubregion,
  normalizeRetailBrandAlias,
  inferRetailNamedBrandPriceQuery,
  inferRetailUnsupportedRegionClarification,
  inferRetailStructuredFollowUp,
  inferBrazilExportForeignOriginMismatch,
  matchesRetailBrandName,
  normalizeBrasilImportsLabelAlias,
  normalizeGeoValue,
  canDisplayAbsoluteMetricsForDimension,
  canDisplayAbsoluteMetricsForScope,
  requiresExactAbsoluteMetrics,
  isBrasilImportsPublicAggregateEvolutionQuestion,
  extractEvolutionYearRangeFromQuestion,
  inferPublicAggregateEvolutionMetric,
  resolveDefaultEvolutionYearRange,
  buildExactDenominationPeriod,
  attachExplicitBrasilImportsCountryFilter,
  removeCountryFiltersDerivedFromCommercialNames,
  applyRetailQuestionConstraints,
  aggregateRetailRowsByEan,
  calculateRetailBrandAverages,
  calculateRetailProductAverages,
  inferRetailNamedProductPriceQueries,
  isRetailMarginQuestion,
  matchesRetailProductDescription,
  matchesRetailWineType,
  retailMarginUnavailableMsg,
  enforceRetailSkuVolumeOrder,
  isRetailRankableEntity,
  shouldScanRetailProductRows,
  isRetailUsablePriceRecord,
  sortRetailProductRows,
  isToolDataResult,
} from "../routes/marketAi.js";
import {
  BASE_PROFILE,
  buildBaseIntro,
  detectLangFromText,
} from "../lib/marketAiBaseInfo.js";
import {
  buildIntentInterpreterPrompt,
  buildValidatedToolArgsForEachDimension,
  mergeMarketQueryIntentWithPrevious,
  normalizeMarketQuestionTypos,
  validateBrasilImportsPreQueryReceipt,
  validateMarketQueryIntent,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";

describe("Brasil Importação — listagem de regiões", () => {
  it("uses the latest three available years when evolution has no explicit period", () => {
    expect(resolveDefaultEvolutionYearRange(null, null, 2025, 2026)).toEqual({
      anoIni: 2023,
      anoFim: 2025,
    });
    expect(resolveDefaultEvolutionYearRange(null, 2025, 2025, 2026)).toEqual({
      anoIni: 2023,
      anoFim: 2025,
    });
    expect(resolveDefaultEvolutionYearRange(2025, null, 2025, 2026)).toEqual({
      anoIni: 2025,
      anoFim: 2025,
    });
  });

  it("uses a non-Brasil dedicated base coverage year instead of the calendar year", () => {
    const expChileLatestAvailableYear = 2024;
    expect(resolveDefaultEvolutionYearRange(
      null,
      null,
      expChileLatestAvailableYear,
      2026,
    )).toEqual({
      anoIni: 2022,
      anoFim: 2024,
    });
  });

  it("ends a no-period Global evolution at the latest covered source year", () => {
    expect(buildGlobalTimeSeriesPeriod(
      {},
      { source: "global", direcao: "importacao" },
      2024,
    )).toMatchObject({
      anoIni: 2022,
      anoFim: 2024,
    });
  });

  it("keeps a metric-only response on the validated producer scope", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "tipo", val: "BRANCO" },
      ],
      rank_by: "volume",
      ano: 2025,
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "distribuidor"],
      filters: previous.filters,
      rank_by: "value",
    }, previous, "e em share por valor", "market_brasil_imports");
    const validation = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(validation).toMatchObject({
      status: "ready",
      intent: {
        dimensions: ["produtor"],
        rank_by: "value",
        ano: 2025,
      },
    });
    if (validation.status !== "ready") return;

    const answer = formatGenericResult([
      { entity: "ZENITH", share_pct: 2.5, avg_price_c9l: 30.5 },
    ], validation.intent.dimension, validation.intent.rank_by);
    expect(answer).toContain("ZENITH");
    expect(answer).toContain("2.5% do faturamento (valor FOB)");
    expect(answer).not.toMatch(/rótulos|distribuidores/i);
  });

  it("normalizes Reservado Cyt to the label spelling stored in Brasil Importação", () => {
    expect(normalizeBrasilImportsLabelAlias("Reservado Cyt")).toBe("CYT Reservado");
    expect(normalizeBrasilImportsLabelAlias("CYT Reservado")).toBe("CYT Reservado");
  });

  it("keeps Portugal as an explicit filter in a deterministic NCM query", () => {
    expect(attachExplicitBrasilImportsCountryFilter({
      action: "ranking",
      dimension: "descricao_ncm",
      filters: [],
    }, "Qual o share por NCM de Portugal?")).toMatchObject({
      filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
    });
  });

  it("treats Brasil as the implicit destination in Brasil Importação", () => {
    expect(attachExplicitBrasilImportsCountryFilter({
      action: "ranking",
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [
        { dim: "pais_origem", val: "BRASIL" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    }, "Qual o share dos principais tipos de vinhos no Brasil?")).toMatchObject({
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
    });
  });

  it("keeps an explicit origin country when Brasil is also the destination", () => {
    expect(attachExplicitBrasilImportsCountryFilter({
      action: "ranking",
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [],
    }, "Quais tipos de vinhos argentinos são importados no Brasil?")).toMatchObject({
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
    });
  });

  it("still accepts Brasil when it is explicitly the wine origin", () => {
    expect(attachExplicitBrasilImportsCountryFilter({
      action: "ranking",
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [],
    }, "Quais os tipos de vinhos de origem do Brasil?")).toMatchObject({
      filters: [{ dim: "pais_origem", val: "BRASIL" }],
    });
  });

  it("allows absolute metrics for regions but keeps company dimensions confidential", () => {
    expect(canDisplayAbsoluteMetricsForDimension("regiao")).toBe(true);
    expect(canDisplayAbsoluteMetricsForDimension("doc")).toBe(true);
    expect(canDisplayAbsoluteMetricsForDimension("pais_origem")).toBe(true);
    expect(canDisplayAbsoluteMetricsForDimension("marca")).toBe(false);
    expect(canDisplayAbsoluteMetricsForDimension("rotulo")).toBe(false);
    expect(canDisplayAbsoluteMetricsForDimension("distribuidor")).toBe(false);
  });

  it("routes Portugal regions to a validated region ranking", () => {
    expect(inferBrasilImportsRegionListingIntent("Quais são as regiões de Portugal?")).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
      rank_by: "value",
    });
  });

  it("routes Europe region lists through the continent filter", () => {
    expect(inferBrasilImportsRegionListingIntent("Quais são as regioes da Europa?")).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      filters: [{ dim: "continente", val: "EUROPA" }],
    });
  });

  it("keeps the sub-region dimension and normalizes France for this data source", () => {
    expect(inferBrasilImportsRegionListingIntent("E quais são as sub regiões da França?")).toMatchObject({
      action: "ranking",
      dimension: "doc",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    });
    expect(normalizeGeoValue("France", "market_brasil_imports")).toBe("FRANCA");
  });

  it("recognizes Italy regions and Portugal subregions even when subregião is written together", () => {
    expect(inferBrasilImportsRegionListingIntent("Quais são as regiões da Itália?")).toMatchObject({
      dimension: "regiao",
      filters: [{ dim: "pais_origem", val: "ITÁLIA" }],
    });
    expect(normalizeGeoValue("Itália", "market_brasil_imports")).toBe("ITALIA");
    expect(inferBrasilImportsRegionListingIntent("Quais são as subregiões de Portugal?")).toMatchObject({
      dimension: "doc",
      filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
    });
  });

  it("detects a missing Brasil Importação ranking RPC without treating other query failures as retryable", () => {
    expect(isBrasilImportsFilteredRpcUnavailable({ code: "PGRST202" })).toBe(true);
    expect(isBrasilImportsFilteredRpcUnavailable({ code: "42501", message: "permission denied" })).toBe(false);
  });

  it("maps Brunello and Chablis from the invalid type filter to sub-region", () => {
    const brunelloIntent = inferBrasilImportsWineRegionRankingIntent("Quero um ranking de vinhos italianos de Brunello");
    expect(brunelloIntent).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
      ],
    });
    expect(brunelloIntent?.remove_filter_dimensions).toContain("tipo");
    expect(inferBrasilImportsWineRegionRankingIntent("Quero um ranking de vinhos franceses de Chablis")).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
      ],
    });
  });

  it("corrects Bourgnone and asks the user to resolve the Italy-Bourgogne conflict", () => {
    const question = normalizeMarketQuestionTypos(
      "Preciso dos prinpais produtores da italia da região de bourgnone",
    );
    expect(question).toContain("bourgogne");
    expect(inferBrasilImportsWineRegionRankingIntent(question)).toMatchObject({
      action: "clarify",
      ambiguities: ["country_region_conflict"],
    });
    expect(inferBrasilImportsWineRegionRankingIntent(question)?.clarification)
      .toMatch(/BOURGOGNE pertence à FRANÇA, não à ITÁLIA/i);
  });

  it("keeps the geography choice open when a bare Sim cannot select either option", () => {
    const previous = "BOURGOGNE pertence à FRANÇA, não à ITÁLIA. Escolha uma opção: produtores de BOURGOGNE, FRANÇA; ou produtores da ITÁLIA, informando a região italiana desejada.";
    expect(preservePendingCountryRegionConflict(previous, "Sim")).toMatchObject({
      action: "clarify",
      ambiguities: ["country_region_conflict_choice_required"],
      follow_up: true,
    });
  });

  it("ranks producers when Bourgogne is paired with its correct country", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Principais produtores de Bourgogne, França",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "BOURGOGNE" },
      ],
    });
  });

  it("maps Ribera del Duero to the Spain region and keeps an importer request singular", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Quais os principais importadores de Ribera del Duero?",
    )).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "regiao", val: "RIBERA DEL DUERO" },
      ],
      follow_up: false,
      clear_filters: true,
    });
  });

  it("maps Bordeaux to REGIAO, never DOC", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Quais os principais rótulos de Bordeaux?",
    )).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "regiao", val: "BORDEAUX" },
      ],
    });
  });

  it("keeps Languedoc as REGIAO when a follow-up requests labels", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      top_n: 20,
    };
    const current = inferBrasilImportsWineRegionRankingIntent(
      "quais os rótulos da região de Languedoc?",
    )!;

    expect(current).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "regiao", val: "LANGUEDOC" },
      ],
    });
    expect(current.remove_filter_dimensions).toContain("doc");

    const merged = mergeMarketQueryIntentWithPrevious(
      current,
      previous,
      "quais os rótulos da região de Languedoc?",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "regiao", val: "LANGUEDOC" },
      ],
    });
    expect(validateMarketQueryIntent(merged, "market_brasil_imports").status).toBe("ready");
  });

  it("removes a stale tipo filter when a follow-up reclassifies Chablis", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "tipo", val: "CHABLIS" },
      ],
      rank_by: "value",
      top_n: 20,
    };
    const current = inferBrasilImportsWineRegionRankingIntent("Quero um ranking de vinhos franceses de Chablis")!;
    const merged = mergeMarketQueryIntentWithPrevious(
      current,
      previous,
      "Quero um ranking de vinhos franceses de Chablis",
      "market_brasil_imports",
    );
    expect(merged.filters).toEqual([
      { dim: "pais_origem", val: "FRANÇA" },
      { dim: "doc", val: "CHABLIS" },
    ]);
  });

  it("keeps Petit Chablis distinct from the broader Chablis sub-region", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
      ],
      rank_by: "value",
      top_n: 20,
    };
    const current = inferBrasilImportsWineRegionRankingIntent("E o volume de Petit Chablis?")!;
    const merged = mergeMarketQueryIntentWithPrevious(
      current,
      previous,
      "E o volume de Petit Chablis?",
      "market_brasil_imports",
    );

    expect(merged.filters).toEqual([
      { dim: "pais_origem", val: "FRANÇA" },
      { dim: "doc", val: "PETIT CHABLIS" },
    ]);
    expect(isBrasilImportsDenominationYearSeriesQuestion("E o volume de Petit Chablis?")).toBe(true);
  });

  it("splits Petit Chablis only when the physical row is under Chablis", () => {
    expect(logicalBrasilImportsSubregion(
      "CHABLIS",
      "VINHO FINO BRANCO SECO — AOC PETIT CHABLIS",
    )).toBe("PETIT CHABLIS");
    expect(logicalBrasilImportsSubregion(
      "CHABLIS",
      "VINHO FINO BRANCO SECO — AOC CHABLIS",
    )).toBe("CHABLIS");
    expect(logicalBrasilImportsSubregion(
      "MEURSAULT",
      "VINHO FINO BRANCO SECO — AOC PETIT CHABLIS",
    )).toBe("MEURSAULT");
  });

  it("recognizes a yearly value and growth question for a denomination", () => {
    expect(isBrasilImportsDenominationYearSeriesQuestion(
      "Qual é o valor importado de chablis por ano e qual foi o crescimento?",
    )).toBe(true);
    expect(isBrasilImportsDenominationYearSeriesQuestion(
      "Quero um ranking de vinhos franceses de Chablis",
    )).toBe(false);
    expect(isBrasilImportsDenominationVolumeQuestion("E o volume?")).toBe(true);
    expect(isBrasilImportsDenominationYearSeriesQuestion(
      "Quais distribuidores de vinhos franceses da Região de Bordeaux em 2025 por volume?",
    )).toBe(false);
  });

  it("does not turn a different analytical region question into a static list", () => {
    expect(inferBrasilImportsRegionListingIntent("Qual região de Portugal cresceu mais?")).toBeNull();
  });

  it("instructs the intent interpreter to query country-specific regions", () => {
    expect(buildIntentInterpreterPrompt("market_brasil_imports")).toContain(
      '"Quais são as regiões de Portugal?" → dimension="regiao"',
    );
  });
});

describe("Brasil Importação — evolução de preço médio", () => {
  it("routes annual average-price evolution to the direct source-row calculation", () => {
    expect(isBrasilImportsAveragePriceAnnualSeriesQuestion(
      "Como evoluiu o preço médio US$/C9L nos últimos anos?",
    )).toBe(true);
    expect(isBrasilImportsAveragePriceAnnualSeriesQuestion(
      "Qual foi a evolução anual do preço médio?",
    )).toBe(true);
  });

  it("does not replace an explicitly monthly price series", () => {
    expect(isBrasilImportsAveragePriceAnnualSeriesQuestion(
      "Como evoluiu mensalmente o preço médio US$/C9L?",
    )).toBe(false);
  });

  it("does not reduce a composite brand analysis to price only", () => {
    expect(isBrasilImportsAveragePriceAnnualSeriesQuestion(
      "Faça uma análise da marca Marqués de Cáceres. Compare 2026 com 2025 e use os últimos 12 meses com dados fechados. Mostre a evolução de valor FOB, volume C9L e US$/C9L. Compare com as principais marcas de origem espanhola e da região de Rioja. Apresente rankings por valor e volume e mostre os principais importadores/distribuidores relacionados à marca.",
    )).toBe(false);
  });

  it("creates a validation receipt for a market-wide annual average-price query", () => {
    expect(resolveBrasilImportsReceiptIntent(
      "market_brasil_imports",
      "Como evoluiu o preço médio US$/C9L nos últimos anos?",
      null,
      null,
    )).toMatchObject({
      action: "ranking",
      filters: [],
      rank_by: "value",
    });
  });

  it("builds a fresh producer-vs-market scope for the requested five years", () => {
    const question = "Como evoluiu, nos últimos 5 anos, o preço médio dos vinhos da Fundação Eugénio de Almeida em comparação com o mercado?";
    expect(extractRequestedRecentYears(question)).toBe(5);
    expect(inferBrasilImportsProducerAveragePriceEvolutionIntent(question)).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      filters: [{ dim: "produtor", val: "Fundação Eugénio de Almeida" }],
      clear_filters: true,
      clear_period: true,
      follow_up: false,
    });
  });

  it("builds an exact label scope for Cartuxa Colheita price evolution", () => {
    expect(inferBrasilImportsProducerAveragePriceEvolutionIntent(
      "Preço do rótulo: Cartuxa Colheita tinto 750ml e evolução dos últimos anos?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "rotulo", val: "Cartuxa Colheita" },
        { dim: "tipo", val: "TINTO" },
        { dim: "formato_garrafa", val: "750ml" },
      ],
    });
  });

  it("blocks an import-margin question instead of substituting a ranking", () => {
    const question = "Qual margem do Cartuxa Colheita tinto 750ml?";
    expect(isBrasilImportsMarginQuestion(question)).toBe(true);
    expect(brasilImportsMarginUnavailableMsg()).toMatch(/não vou estimar uma margem/i);
  });

  it("calculates the annual percentage change in the average price", () => {
    expect(calculatePriceEvolutionPercent(29.29, 30.03)).toBeCloseTo(2.5265, 4);
    expect(calculatePriceEvolutionPercent(0, 30.03)).toBeNull();
    expect(calculatePriceEvolutionPercent("indisponível", 30.03)).toBeNull();
  });
});

describe("Brasil Importação — preço de Gran Reserva por garrafa", () => {
  it("asks a free Spanish clarification instead of dropping Gran Reserva and bottle size", () => {
    const result = getBrasilImportsUnsupportedPriceClarification(
      "Quiero saber el precio promedio FOB de una botella de un tinto gran reserva de Argentina en el mercado brasilero",
      "es",
    );
    expect(result?.answer).toContain("Gran Reserva");
    expect(result?.answer).toContain("US$/C9L");
    expect(result?.answer).toContain("750 ml");
    expect(result?.answer).toContain("no consume crédito");
    expect(result?.suggestions).toContain(
      "Buscar rótulos argentinos tintos cuyo nombre contenga Gran Reserva",
    );
  });

  it("treats equivalent Spanish wording consistently", () => {
    expect(getBrasilImportsUnsupportedPriceClarification(
      "Cuál es el precio FOB promedio de un vino tinto gran reserva de Argentina para el mercado brasilero?",
      "es",
    )).not.toBeNull();
  });

  it("allows a supported aggregate price question through", () => {
    expect(getBrasilImportsUnsupportedPriceClarification(
      "Cuál es el precio FOB promedio US$/C9L de vinos tintos de Argentina?",
      "es",
    )).toBeNull();
  });
});

describe("Brasil Importação — detalhamento temporal de produtor", () => {
  it("routes a producer detail through the comparative time-series path", () => {
    expect(isBrasilImportsNamedBusinessDetailEvolutionIntent(
      "market_brasil_imports",
      {
        action: "ranking",
        dimension: "distribuidor",
        dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
        filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
        rank_by: "value",
        comparison_years: [2024, 2025, 2026],
        top_n: 10,
      },
      "Detalhe o produtor Concha y Toro nos últimos anos",
    )).toBe(true);
  });

  it("routes an importer detail through the comparative time-series path", () => {
    expect(isBrasilImportsNamedBusinessDetailEvolutionIntent(
      "market_brasil_imports",
      {
        action: "ranking",
        dimension: "produtor",
        dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
        filters: [{ dim: "distribuidor", val: "VCT BRASIL" }],
        rank_by: "value",
        comparison_years: [2024, 2025, 2026],
        top_n: 10,
      },
      "Detalhe o importador VCT Brasil nos últimos anos",
    )).toBe(true);
  });

  it("does not treat a country word inside an importer name as origin", () => {
    const intent = {
      action: "ranking" as const,
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
      filters: [{ dim: "distribuidor", val: "VCT BRASIL" }],
      rank_by: "value" as const,
      comparison_years: [2024, 2025, 2026],
      top_n: 10,
    };
    expect(attachExplicitBrasilImportsCountryFilter(
      intent,
      "Detalhe o importador VCT Brasil nos últimos anos",
    ).filters).toEqual([
      { dim: "distribuidor", val: "VCT BRASIL" },
    ]);
  });

  it("removes a stale origin filter added from a commercial name before validation", () => {
    const cleaned = removeCountryFiltersDerivedFromCommercialNames({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
      filters: [
        { dim: "distribuidor", val: "VCT BRASIL" },
        { dim: "pais_origem", val: "BRASIL" },
      ],
      rank_by: "value",
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    }, "Detalhe o importador VCT Brasil nos últimos anos");
    expect(cleaned.filters).toEqual([{ dim: "distribuidor", val: "VCT BRASIL" }]);
    expect(validateMarketQueryIntent(cleaned, "market_brasil_imports", "pt").status).toBe("ready");
  });

  it("keeps an origin explicitly requested outside the commercial name", () => {
    expect(removeCountryFiltersDerivedFromCommercialNames({
      action: "ranking",
      dimension: "produtor",
      filters: [
        { dim: "distribuidor", val: "VCT BRASIL" },
        { dim: "pais_origem", val: "BRASIL" },
      ],
      rank_by: "value",
    }, "Quais produtos do Brasil o importador VCT Brasil trouxe?").filters).toContainEqual({
      dim: "pais_origem",
      val: "BRASIL",
    });
  });
});

describe("Brasil Importação — recibo de entidade", () => {
  it("accepts a catalog-corrected exporter typo without losing the producer role", () => {
    expect(validateBrasilImportsPreQueryReceipt(
      "Detalhe o exportador Conha y toro nos últimos anos",
      {
        action: "ranking",
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
        rank_by: "value",
        top_n: 1,
      },
    )).toMatchObject({
      ok: true,
      explicit_entities: [{ dim: "produtor", val: "CONHA Y TORO" }],
    });
  });
});

describe("totais exatos e crescimento", () => {
  it.each([
    ["Qual a evolução do faturamento FOB de vinho de Região Provence em 2024, 2025 e 2026?", "value"],
    ["Qual a crescimento de vinhos da Região Provence em 2024, 2025 e 2026?", "both"],
    ["Qual a evolução do faturamento de vinho de Região Provence em 2024, 2025 e 2026, em valor e volume?", "both"],
  ] as const)("routes public regional evolution to exact annual totals: %s", (question, metric) => {
    expect(isBrasilImportsPublicAggregateEvolutionQuestion(question)).toBe(true);
    expect(extractEvolutionYearRangeFromQuestion(question)).toEqual({
      anoInicio: 2024,
      anoFim: 2026,
    });
    expect(inferPublicAggregateEvolutionMetric(question)).toBe(metric);
  });

  it("calculates value and volume growth only from exact source totals", () => {
    expect(calculateExactGrowth(
      { total_fob: "100.005", total_cx9l: "10.005" },
      { total_fob: "110.005", total_cx9l: "12.005" },
      "value",
    )).toBeCloseTo(9.9995, 4);
    expect(calculateExactGrowth(
      { total_fob: "100.005", total_cx9l: "10.005" },
      { total_fob: "110.005", total_cx9l: "12.005" },
      "volume",
    )).toBeCloseTo(19.9900, 4);
    expect(calculateExactGrowth({ total_fob: 0 }, { total_fob: 10 }, "value")).toBeNull();
  });

  it("requires exact totals for value, volume, and growth but not a share-only request", () => {
    expect(requiresExactAbsoluteMetrics({ metric: "value" })).toBe(true);
    expect(requiresExactAbsoluteMetrics({ metric: "volume" })).toBe(true);
    expect(requiresExactAbsoluteMetrics({ growth: true })).toBe(true);
    expect(requiresExactAbsoluteMetrics({}, "Qual foi o crescimento anual?")).toBe(true);
    expect(requiresExactAbsoluteMetrics({ metric: "share" }, "Mostre o share anual.")).toBe(false);
    expect(requiresExactAbsoluteMetrics(
      { metric: "share", growth: false },
      "Evolução dos últimos anos de cada rótulo exportado",
    )).toBe(false);
  });

  it("keeps confidential-dimension evolution on share and price instead of absolute growth", () => {
    const prompt = buildSystemPrompt(
      {
        pais: "Brasil",
        direcao: "importacao",
        produtos: [],
      } as any,
      "",
      "market_brasil_imports",
    );

    expect(prompt).toContain("EVOLUÇÃO DE DIMENSÕES CONFIDENCIAIS");
    expect(prompt).toContain("Não acrescente totais, crescimento absoluto de valor FOB ou volume");
  });

  it("rejects an absolute market total constrained by a confidential dimension", () => {
    expect(canDisplayAbsoluteMetricsForScope("pais_origem", [
      { dim: "marca" },
    ])).toBe(false);
    expect(canDisplayAbsoluteMetricsForScope("pais_origem", [
      { dim: "categoria_hts" },
    ])).toBe(true);
  });

  it("uses a validated denomination year and month instead of a broader session period", () => {
    expect(buildExactDenominationPeriod(
      { periodo: "2021–2025" } as any,
      { ano: 2024, mes: 3, mes_fim: 7 },
    )).toEqual({ anoMin: 2024, anoMax: 2024, mesMin: 3, mesMax: 7 });
  });

  it("uses the Global session year and month scope when tools omit a period", () => {
    expect(buildGlobalTimeSeriesPeriod(
      {},
      { periodoConfig: { anoInicio: 2021, anoFim: 2023, mesMin: 3, mesMax: 9 } } as any,
    )).toEqual({ anoIni: 2021, anoFim: 2023, mesMin: 3, mesMax: 9 });
  });

  it("treats a market-name entity as country scope, not a supplier to display", () => {
    expect(resolveGlobalTimeSeriesMarketScope({ entities: ["Brasil"] })).toEqual({
      paisBase: "Brasil",
      entities: [],
    });
  });
});

// ── resolveUserLang — language priority & tiebreak ────────────────────────────

describe("resolveUserLang", () => {
  const noop = async () => "pt"; // profile not called when client lang provided

  it("uses explicit client lang immediately, without calling profile getter", async () => {
    let called = false;
    const result = await resolveUserLang("es", async () => { called = true; return "pt"; }, "hello");
    expect(result).toBe("es");
    expect(called).toBe(false);
  });

  it("uses profile lang when client lang is empty and profile is non-pt", async () => {
    const result = await resolveUserLang("", async () => "fr", "ok");
    expect(result).toBe("fr");
  });

  it("uses profile lang when client lang is empty and profile is non-pt, regardless of message", async () => {
    // user profile = 'en', even if message is Spanish → respect profile
    const result = await resolveUserLang("", async () => "en",
      "cuál es el precio del vino más importado?");
    expect(result).toBe("en");
  });

  it("overrides default pt profile with message-detected language (es)", async () => {
    const result = await resolveUserLang("", async () => "pt",
      "cuál es el precio del vino más importado por año?");
    expect(result).toBe("es");
  });

  it("overrides default pt profile with message-detected language (en)", async () => {
    const result = await resolveUserLang("", async () => "pt",
      "which country has the highest wine imports and what is the price?");
    expect(result).toBe("en");
  });

  it("overrides default pt profile with message-detected language (fr)", async () => {
    const result = await resolveUserLang("", async () => "pt",
      "quel est le prix du vin importé par pays?");
    expect(result).toBe("fr");
  });

  it("keeps pt when profile is pt AND message is also Portuguese", async () => {
    const result = await resolveUserLang("", async () => "pt",
      "qual o preço do vinho para importações?");
    expect(result).toBe("pt");
  });

  it("keeps pt when profile is pt AND message is too short to detect confidently", async () => {
    const result = await resolveUserLang("", async () => "pt", "ok");
    expect(result).toBe("pt");
  });

  it("falls back to pt when profile getter throws", async () => {
    const result = await resolveUserLang("", async () => { throw new Error("DB down"); }, "hello");
    // getUserLang swallows errors and returns 'pt' — resolveUserLang receives 'pt'
    // so the fallback chain still produces a valid language
    expect(["pt", "en"]).toContain(result); // 'hello' alone is too ambiguous → pt
  });

  it("treats empty client lang the same as undefined", async () => {
    const result = await resolveUserLang("", async () => "it", "ciao");
    expect(result).toBe("it");
  });
});

// ── Language instruction unit tests ───────────────────────────────────────────

describe("getLangInstruction", () => {
  it("returns Portuguese (pt-BR) instruction for lang=pt", () => {
    expect(getLangInstruction("pt")).toMatch(/PORTUGUÊS DO BRASIL/i);
    expect(getLangInstruction("pt")).toMatch(/independentemente/i);
  });

  it("returns English instruction for lang=en", () => {
    expect(getLangInstruction("en")).toMatch(/ENGLISH/i);
    expect(getLangInstruction("en")).toMatch(/ALWAYS/i);
  });

  it("returns Spanish instruction for lang=es", () => {
    expect(getLangInstruction("es")).toMatch(/ESPAÑOL/i);
    expect(getLangInstruction("es")).toMatch(/SIEMPRE/i);
  });

  it("returns Italian instruction for lang=it", () => {
    expect(getLangInstruction("it")).toMatch(/ITALIANO/i);
    expect(getLangInstruction("it")).toMatch(/SEMPRE/i);
  });

  it("returns French instruction for lang=fr", () => {
    expect(getLangInstruction("fr")).toMatch(/FRANÇAIS/i);
    expect(getLangInstruction("fr")).toMatch(/TOUJOURS/i);
  });

  it("falls back to Portuguese for unknown lang codes", () => {
    expect(getLangInstruction("zh")).toMatch(/PORTUGUÊS DO BRASIL/i);
    expect(getLangInstruction("")).toMatch(/PORTUGUÊS DO BRASIL/i);
    expect(getLangInstruction("xx")).toMatch(/PORTUGUÊS DO BRASIL/i);
  });

  it("each supported language returns a distinct, non-empty string", () => {
    const langs = ["pt", "en", "es", "it", "fr"];
    const instructions = langs.map(getLangInstruction);
    const unique = new Set(instructions);
    expect(unique.size).toBe(langs.length);
    instructions.forEach(i => expect(i.length).toBeGreaterThan(10));
  });
});

// ── Helper: common language assertions ───────────────────────────────────────

const PT_MARKER = "PORTUGUÊS DO BRASIL";
const EN_MARKER = "ALWAYS respond in ENGLISH";
const ES_MARKER = "SIEMPRE en ESPAÑOL";
const IT_MARKER = "SEMPRE in ITALIANO";
const FR_MARKER = "TOUJOURS en FRANÇAIS";

function assertLangInjection(
  prompt: string,
  expectedLang: "pt" | "en" | "es" | "it" | "fr",
) {
  const MARKERS: Record<string, string> = {
    pt: PT_MARKER, en: EN_MARKER, es: ES_MARKER, it: IT_MARKER, fr: FR_MARKER,
  };
  expect(prompt).toContain(MARKERS[expectedLang]);
  // No other lang marker must appear
  for (const [lang, marker] of Object.entries(MARKERS)) {
    if (lang !== expectedLang) {
      expect(prompt).not.toContain(marker);
    }
  }
}

// ── Mode 1: buildSystemPrompt360 (direcao="ideal360") ────────────────────────

describe("Mode 1 — buildSystemPrompt360 (Ideal 360°)", () => {
  it("embeds pt-BR instruction by default", () => {
    const prompt = buildSystemPrompt360();
    expect(prompt).toContain(PT_MARKER);
  });

  it("embeds pt-BR when lang='pt'", () => assertLangInjection(buildSystemPrompt360("pt"), "pt"));
  it("embeds English when lang='en'", () => assertLangInjection(buildSystemPrompt360("en"), "en"));
  it("embeds Spanish when lang='es'", () => assertLangInjection(buildSystemPrompt360("es"), "es"));
  it("embeds Italian when lang='it'", () => assertLangInjection(buildSystemPrompt360("it"), "it"));
  it("embeds French when lang='fr'",  () => assertLangInjection(buildSystemPrompt360("fr"), "fr"));
  it("falls back to pt-BR for unknown lang", () => assertLangInjection(buildSystemPrompt360("xx"), "pt"));

  it("IDIOMA: label appears exactly once", () => {
    const prompt = buildSystemPrompt360("pt");
    expect((prompt.match(/^IDIOMA:/gm) ?? []).length).toBe(1);
  });

  it("keeps retrieved documents in the system message", () => {
    const prompt = buildIdeal360SystemMessage("Documento de teste: uvas e regiões.", "pt");
    expect(prompt).toContain("CONTEXTO DOS DOCUMENTOS:");
    expect(prompt).toContain("Documento de teste: uvas e regiões.");
    expect(prompt).toContain("REGRAS PARA A RESPOSTA:");
    expect(prompt).not.toContain("[Fonte REF=S1]");
  });

  it("recognizes broad report-summary questions", () => {
    expect(isIdeal360ReportOverviewQuestion(
      "Quais foram os principais destaques do relatório mais recente?",
    )).toBe(true);
    expect(isIdeal360ReportOverviewQuestion("Qual perfil de shopper?")).toBe(false);
  });

  it("rejects incomplete shopper distributions and keeps coherent ones", () => {
    const incomplete = `
      PERFIL DO SHOPPER DE ESPUMANTES
      Faixa Etária
      2025: A: 1% B: 4% C: 5%
      2026: A: 1% B: 5% C: 7%
      Classe Social
      2025: A: 5% B1: 5% B2: 41%
      2026: A: 5% B1: 28% B2: 41%
      Gênero
      2025: Homens: 39% Mulheres: 61%
      2026: Homens: 38% Mulheres: 62%
    `;
    const coherent = `
      PERFIL DO SHOPPER DE ESPUMANTES
      Faixa Etária
      2025: A: 20% B: 30% C: 50%
      2026: A: 25% B: 25% C: 50%
      Classe Social
      2025: A: 12% B1: 34% B2: 41% C1: 12% C2: 1% D-E: 1%
      2026: A: 9% B1: 37% B2: 41% C1: 12% C2: 1% D-E: 1%
      Gênero
      2025: Homens: 42% Mulheres: 58%
      2026: Homens: 47% Mulheres: 53%
    `;
    expect(isReliableIdeal360ShopperProfileChunk(incomplete)).toBe(false);
    expect(isReliableIdeal360ShopperProfileChunk(coherent)).toBe(true);
  });

  it("does not turn country-level context into importer recommendations", () => {
    const question = "Quais os melhores importadores de vinhos no mercado brasileiro para apresentar para o produtor italiano Velenosi, com penetração em São Paulo e volume relevante?";
    expect(isIdeal360PartnerRecommendationQuestion(question)).toBe(true);

    const answer = ideal360PartnerRecommendationUnavailableMsg();
    expect(answer).toContain("Brasil → Importação");
    expect(answer).toContain("não comprova porte empresarial nem presença específica em São Paulo");
    expect(answer).not.toContain("Infelizmente");

    const prompt = buildSystemPrompt360("pt");
    expect(prompt).toContain("Nunca transforme indicadores agregados de país ou categoria em recomendação");
    expect(prompt).toContain("não complete a resposta com tendências genéricas");
  });
});

describe("Ideal 360° evidence validation", () => {
  const hash = "a".repeat(64);
  const sources = new Map([["doc-1", hash]]);

  it("expands short server-owned references into authenticated citations", () => {
    const citation = `[Fonte ID=doc-1; hash=${hash}; página 8]`;
    expect(expandIdeal360CitationRefs(
      "O relatório mostra crescimento. [Fonte REF=S1]",
      new Map([["S1", citation]]),
    )).toBe(`O relatório mostra crescimento. ${citation}`);
    expect(expandIdeal360CitationRefs(
      "O relatório mostra crescimento. [Fonte REF=S999]",
      new Map([["S1", citation]]),
    )).toBeNull();
  });

  it("removes technical evidence citations after validation for display", () => {
    const citation = `[Fonte ID=doc-1; hash=${hash}; página 8]`;
    expect(stripIdeal360EvidenceCitations(
      `O relatório mostra crescimento de 12%. ${citation}\n\nA projeção é positiva. ${citation}`,
    )).toBe("O relatório mostra crescimento de 12%.\n\nA projeção é positiva.");
  });

  it("accepts authenticated citations carrying version/page metadata", () => {
    expect(validateIdeal360Evidence(
      `O estudo identificou crescimento de 12%. [Fonte ID=doc-1; hash=${hash}; versão=3; página 8]`,
      sources,
    )).toBe(true);
  });

  it("rejects unknown sources and requires at least one authenticated citation", () => {
    expect(validateIdeal360Evidence(
      `O estudo identificou crescimento. [Fonte ID=doc-2; hash=${hash}]`,
      sources,
    )).toBe(false);
    expect(validateIdeal360Evidence(
      "Outra conclusão sem fonte.",
      sources,
    )).toBe(false);
    expect(validateIdeal360Evidence(
      `O estudo identificou crescimento. [Fonte ID=doc-1; hash=${hash}]\nOutra conclusão sem fonte.`,
      sources,
    )).toBe(true);
  });

  it("accepts sourced answers with structural headings and wrapped content", () => {
    expect(validateIdeal360Evidence(
      `## Principais destaques\n\n- **Mercado brasileiro:**\n- O estudo identificou crescimento de 12%. [Fonte ID=doc-1; hash=${hash}]`,
      sources,
    )).toBe(true);
  });

  it("accepts any authenticated chunk hash from the same document", () => {
    const secondHash = "b".repeat(64);
    const multiChunkSources = new Map<
      string,
      ReadonlyMap<string, ReadonlySet<number | null>>
    >([
      ["doc-1", new Map([[hash, new Set([4])], [secondHash, new Set([8, 9])]])],
    ]);
    expect(validateIdeal360Evidence(
      `A tabela registra 42%. [Fonte ID=doc-1; hash=${secondHash}; página 9]`,
      multiChunkSources,
    )).toBe(true);
    expect(validateIdeal360Evidence(
      `A tabela registra 42%. [Fonte ID=doc-1; hash=${secondHash}; página 999]`,
      multiChunkSources,
    )).toBe(false);
    expect(validateIdeal360Evidence(
      `A tabela registra 42%. [Fonte ID=doc-1; hash=${secondHash}]`,
      multiChunkSources,
    )).toBe(false);
    expect(validateIdeal360Evidence(
      `A tabela registra 42%. [Fonte ID=doc-1; hash=${secondHash}; página 9; página 999]`,
      multiChunkSources,
    )).toBe(false);
  });
});

describe("Grounded market answers", () => {
  it("discards model prose and preserves every server-formatted result", () => {
    const answer = selectGroundedMarketAnswer(
      "Concha y Toro tem 99% e não há registros.",
      [
        "## 1. tipo\n1. TINTO — 10 CX9L",
        "## 2. pais_origem\n1. Portugal — 10 CX9L",
      ],
      "🔎 **Entendimento validado:** ranking por tipo e país de origem.",
    );

    expect(answer).toContain("Entendimento validado");
    expect(answer).toContain("## 1. tipo");
    expect(answer).toContain("## 2. pais_origem");
    expect(answer).toContain("Portugal — 10 CX9L");
    expect(answer).not.toContain("Concha y Toro");
    expect(answer).not.toContain("99%");
    expect(answer).not.toContain("não há registros");
  });

  it("keeps model prose only when no database tool was used", () => {
    expect(selectGroundedMarketAnswer(
      "Preciso que você escolha uma dimensão.",
      null,
    )).toBe("Preciso que você escolha uma dimensão.");
  });
});

describe("Brasil Exportação — foreign-origin mismatch", () => {
  const originalQuestion = "Quais são os principais exportadores espanhóis no mercado brasileiro?";
  const history = [
    { role: "user" as const, content: originalQuestion },
    { role: "assistant" as const, content: "A consulta corresponde à base Brasil · Importação." },
  ];

  it("redirects the contradictory initial question to Brasil Importação for free", () => {
    const message = inferBrazilExportForeignOriginMismatch(originalQuestion, [], "pt");
    expect(message).toContain("Brasil · Exportação");
    expect(message).toContain("Brasil · Importação");
    expect(message).toContain("país de origem Espanha");
    expect(message).toContain("não consome crédito");
  });

  it.each(["Espanha", "Exports"])(
    "preserves the original mismatch on the short follow-up %s",
    followUp => {
      expect(inferBrazilExportForeignOriginMismatch(followUp, history, "pt"))
        .toContain("Brasil · Importação");
    },
  );

  it("does not treat Spain alone as a mismatch in a fresh Brazil-export session", () => {
    expect(inferBrazilExportForeignOriginMismatch("Espanha", [], "pt")).toBeNull();
  });
});

// ── Mode 2: buildSystemPromptRetail (direcao="retail") ───────────────────────

describe("Mode 2 — buildSystemPromptRetail (Brasil Retail)", () => {
  it("explains Seg. C from the conversation without repeating the ranking", () => {
    const answer = explainRetailPriceSegment("o que é seg c?", "pt");
    expect(answer).toContain("R$25–R$34,99");
    expect(answer).toContain("aquisição por garrafa");
    expect(answer).toContain("não do preço final ao consumidor");
    expect(answer).toContain("média ponderada");
    expect(answer).toContain("quantidade de garrafas");
    expect(answer).toContain("nenhum crédito foi descontado");
    expect(answer).not.toContain("Ranking retail por segmentos");
    expect(answer).not.toContain("38.8%");
  });

  it("explains segmentation generally and respects the chosen language", () => {
    const generic = explainRetailPriceSegment("o que é segmentação de preço?", "pt");
    expect(generic).toContain("A (≤R$18,99) a J (>R$300)");
    expect(generic).toContain("não qualidade");
    expect(explainRetailPriceSegment("what is price segmentation?", "en")).toContain("not quality");
    expect(explainRetailPriceSegment("qué es el segmento C?", "es")).toContain("R$25–R$34,99");
    expect(explainRetailPriceSegment("qu'est-ce que le segment C?", "fr")).toContain("aucun crédit");
    expect(explainRetailPriceSegment("che cos'è il segmento C?", "it")).toContain("R$25–R$34,99");
  });

  it("does not divert a request for new segment price data into an explanation", () => {
    expect(explainRetailPriceSegment("qual o preço médio do seg c?", "pt")).toBeNull();
    expect(explainRetailPriceSegment("me mostre o ranking por segmento de preço", "pt")).toBeNull();
    expect(explainRetailPriceSegment("o que é preço médio?", "pt")).toBeNull();
  });

  it("embeds pt-BR instruction by default", () => {
    const prompt = buildSystemPromptRetail();
    expect(prompt).toContain(PT_MARKER);
  });

  it("embeds pt-BR when lang='pt'", () => assertLangInjection(buildSystemPromptRetail("pt"), "pt"));
  it("embeds English when lang='en'", () => assertLangInjection(buildSystemPromptRetail("en"), "en"));
  it("embeds Spanish when lang='es'", () => assertLangInjection(buildSystemPromptRetail("es"), "es"));
  it("embeds Italian when lang='it'", () => assertLangInjection(buildSystemPromptRetail("it"), "it"));
  it("embeds French when lang='fr'",  () => assertLangInjection(buildSystemPromptRetail("fr"), "fr"));
  it("falls back to pt-BR for unknown lang", () => assertLangInjection(buildSystemPromptRetail("xx"), "pt"));

  it("IDIOMA: label appears exactly once", () => {
    const prompt = buildSystemPromptRetail("pt");
    expect((prompt.match(/^IDIOMA:/gm) ?? []).length).toBe(1);
  });

  it("prompt is non-trivially long (sanity check)", () => {
    expect(buildSystemPromptRetail().length).toBeGreaterThan(500);
  });

  it("requires exact numeric price bounds alongside all ranking filters", () => {
    const prompt = buildSystemPromptRetail("pt");
    expect(prompt).toContain('preco_min=50, preco_max=65');
    expect(prompt).toContain('pais_origem="BRASIL", fino_mesa="Vinho Fino"');
  });

  it("does not allow retail placeholders to be ranked as brands", () => {
    for (const placeholder of ["", "-", "Outros", "Outra Marca", "OUTRAS MARCAS", "Sem marca",
      "NaN", "NULL", "None", "OUTRO FABRICANTE", "Outros Fabricantes", " Sem   Fabricante "]) {
      expect(isRetailRankableEntity(placeholder)).toBe(false);
    }
    expect(isRetailRankableEntity("Vinícola Aurora")).toBe(true);
    expect(isRetailRankableEntity("VINHO OUTROS")).toBe(true);
    expect(isRetailRankableEntity("Nanclares")).toBe(true);
  });

  it.each([
    "Quais são as 20 marcas de rosé de provence mais vendidas no Brasil?",
    "Qual é o preço médio dos vinhos rosé de provence e seu marketshare no mercado de vinho rosé total?",
  ])("does not refuse standardized Retail geography using the legacy Provence rule: %s", question => {
    const message = inferRetailUnsupportedRegionClarification(question);
    expect(message).toBeNull();
  });

  it("turns the Provence text-search choice into an aggregated brand ranking", () => {
    expect(inferRetailStructuredFollowUp(
      "Consultar principais marcas que contenham Provence",
      [
        { role: "user", content: "marcas mais vendidas de Rosé de Provence" },
        { role: "assistant", content: "Posso procurar produtos cuja descrição contenha Provence." },
      ],
    )).toEqual({
      group_by: "marca",
      rank_by: "volume",
      top_n: 20,
      tipo: "VINHO ROSE",
      descricao: "PROVENCE",
    });
  });

  it.each(["ROSE", "VINHO ROSE", "VINHO ROSÉ"])(
    "recognizes the source Retail rosé type variant %s",
    actual => {
      expect(matchesRetailWineType(actual, "VINHO ROSE")).toBe(true);
    },
  );

  it("turns the French rosé choice into one highlighted country against the full rosé denominator", () => {
    expect(inferRetailStructuredFollowUp(
      "Vinhos Rosé com origem França",
    )).toEqual({
      group_by: "pais_origem",
      rank_by: "value",
      top_n: 50,
      tipo: "VINHO ROSE",
      display_entity: "FRANCA",
    });
  });

  it("excludes only implausibly cheap imported fine wines from Retail calculations", () => {
    expect(isRetailUsablePriceRecord({
      "FINO / MESA": "Vinho Fino",
      "NAC / IMP": "Importado",
      "PRECO RETAIL": "14,99",
    })).toBe(false);
    expect(isRetailUsablePriceRecord({
      "FINO / MESA": "Vinho Fino",
      "NAC / IMP": "Importado",
      "PRECO RETAIL": "15,00",
    })).toBe(true);
    expect(isRetailUsablePriceRecord({
      "FINO / MESA": "Vinho Fino",
      "NAC / IMP": "Nacional",
      "PRECO RETAIL": "0,01",
    })).toBe(true);
    expect(isRetailUsablePriceRecord({
      "FINO / MESA": "Vinho de Mesa",
      "NAC / IMP": "Importado",
      "PRECO RETAIL": "0,01",
    })).toBe(true);
  });

  it("uses explicit retail constraints from the user question when tools omit them", () => {
    const args: Record<string, unknown> = { group_by: "marca" };
    applyRetailQuestionConstraints(args, "Quais as marcas de vinhos finos brasileiros entre 50 e 65 reais?");
    expect(args).toMatchObject({
      group_by: "marca",
      pais_origem: "BRASIL",
      fino_mesa: "Vinho Fino",
      preco_min: 50,
      preco_max: 65,
    });
  });

  it("preserves an Italian country constraint when the model omits it", () => {
    const args: Record<string, unknown> = { group_by: "marca" };
    applyRetailQuestionConstraints(args, "Quais são as principais marcas de vinhos italianos?");
    expect(args.pais_origem).toBe("ITÁLIA");
    expect(normalizeGeoValue(String(args.pais_origem), "market_brasil_retail")).toBe("ITALIA");
  });

  it("normalizes the Retail alias CYT to Concha y Toro in all product lookup fields", () => {
    expect(normalizeRetailBrandAlias("CYT Gran Reserva")).toBe("Concha y Toro Gran Reserva");
    expect(normalizeRetailBrandAlias("Reservado Cyt")).toBe("Concha y Toro Reservado");
    expect(normalizeRetailBrandAlias("CYT Reservado")).toBe("Concha y Toro Reservado");
    const args: Record<string, unknown> = {
      marca: "CYT",
      fabricante: "CYT",
      descricao: "CYT Reservado",
    };
    applyRetailQuestionConstraints(args, "Qual o preço da CYT?");
    expect(args).toMatchObject({
      marca: "Concha y Toro",
      fabricante: "Concha y Toro",
      descricao: "Concha y Toro Reservado",
    });

    const reservedArgs: Record<string, unknown> = {};
    applyRetailQuestionConstraints(reservedArgs, "Quais os SKUs mais vendidos de Reservado Cyt?");
    expect(reservedArgs.marca).toBe("Concha y Toro Reservado");
  });

  it("normalizes accents and extracts a named Retail brand price request deterministically", () => {
    expect(normalizeRetailBrandAlias("Eugénio de Almeida")).toBe("Eugenio de Almeida");
    expect(normalizeRetailBrandAlias("Eugenio de Almeida")).toBe("Eugenio de Almeida");
    expect(inferRetailNamedBrandPriceQuery(
      "preço médio de venda da marca Eugénio de Almeida ?",
    )).toBe("Eugenio de Almeida");
    expect(inferRetailNamedBrandPriceQuery(
      "preco medio de venda da marca Eugenio de Almeida?",
    )).toBe("Eugenio de Almeida");
    expect(matchesRetailBrandName("Eugénio de Almeida", "Eugenio de Almeida")).toBe(true);
    expect(matchesRetailBrandName("Eugenio de Almeida", "Eugénio de Almeida")).toBe(true);
  });

  it("scans Retail product pages for exact ranges, price ordering, and SKU sales relevance", () => {
    expect(shouldScanRetailProductRows({ preco_min: 30, preco_max: 50 })).toBe(true);
    expect(shouldScanRetailProductRows({ order_by: "preco_asc" })).toBe(true);
    expect(shouldScanRetailProductRows({ order_by: "value_desc" })).toBe(true);
    expect(shouldScanRetailProductRows({ order_by: "volume_desc" })).toBe(true);
    expect(shouldScanRetailProductRows({})).toBe(false);
  });

  it("defaults SKU detail to volume, other products to value, and honors explicit metrics", () => {
    const detailArgs: Record<string, unknown> = { descricao: "Vinho Exemplo", order_by: "preco_desc" };
    enforceRetailSkuVolumeOrder(detailArgs, "Detalhe este SKU: Vinho Exemplo");
    expect(detailArgs.order_by).toBe("volume_desc");

    const expensiveFirstArgs: Record<string, unknown> = { descricao: "Vinho Exemplo" };
    enforceRetailSkuVolumeOrder(expensiveFirstArgs, "Mostre os mais caros do Vinho Exemplo");
    expect(expensiveFirstArgs.order_by).toBe("preco_desc");

    const ordered = sortRetailProductRows([
      { "CODIGO BARRA": "7890000000001", "GARRAFAS": "10", "PRECO RETAIL": "400,00" },
      { "CODIGO BARRA": "7890000000002", "GARRAFAS": "90", "PRECO RETAIL": "40,00" },
      { "CODIGO BARRA": "7890000000003", "GARRAFAS": "30", "PRECO RETAIL": "200,00" },
    ], "volume_desc");
    expect(ordered.map(row => row["CODIGO BARRA"])).toEqual([
      "7890000000002",
      "7890000000003",
      "7890000000001",
    ]);

    const rankingArgs: Record<string, unknown> = { categoria: "ESPUMANTE", limit: 15 };
    enforceRetailSkuVolumeOrder(rankingArgs, "Quais são os rótulos de espumantes mais vendidos? Qual o top 15?");
    expect(rankingArgs.order_by).toBe("value_desc");

    const volumeArgs: Record<string, unknown> = { categoria: "ESPUMANTE", limit: 15 };
    enforceRetailSkuVolumeOrder(volumeArgs, "Quais são os rótulos de espumantes mais vendidos em volume?");
    expect(volumeArgs.order_by).toBe("volume_desc");

    const valueFollowUpArgs: Record<string, unknown> = { categoria: "ESPUMANTE", limit: 15, order_by: "volume_desc" };
    enforceRetailSkuVolumeOrder(valueFollowUpArgs, "E em faturamento?");
    expect(valueFollowUpArgs.order_by).toBe("value_desc");
  });

  it("consolidates duplicate EAN rows before ranking and calculates weighted average price", () => {
    const aggregated = aggregateRetailRowsByEan([
      { "CODIGO BARRA": "7890000000001", "DESCRICAO COMPLETA": "Rosé A", "GARRAFAS": "10", "PRECO RETAIL": "100,00" },
      { "CODIGO BARRA": "7890000000001", "DESCRICAO COMPLETA": "Rosé A", "GARRAFAS": "30", "PRECO RETAIL": "200,00" },
      { "CODIGO BARRA": "7890000000001", "DESCRICAO COMPLETA": "Rosé A", "GARRAFAS": "1000", "PRECO RETAIL": "0,01", "FINO / MESA": "Vinho Fino", "NAC / IMP": "Importado" },
      { "CODIGO BARRA": "7890000000002", "DESCRICAO COMPLETA": "Rosé B", "GARRAFAS": "50", "PRECO RETAIL": "80,00" },
    ]);
    expect(aggregated).toHaveLength(2);
    expect(aggregated.find(row => row["CODIGO BARRA"] === "7890000000001")).toMatchObject({
      GARRAFAS: 40,
      "PRECO RETAIL": "175,00",
      "FATURAMENTO TOTAL": 0,
    });

    const rankedByValue = sortRetailProductRows([
      { "CODIGO BARRA": "1", "FATURAMENTO TOTAL": "100", "GARRAFAS": "1000" },
      { "CODIGO BARRA": "2", "FATURAMENTO TOTAL": "900", "GARRAFAS": "10" },
    ], "value_desc");
    expect(rankedByValue.map(row => row["CODIGO BARRA"])).toEqual(["2", "1"]);
  });

  it("calculates a named brand's Retail average weighted by bottles", () => {
    const averages = calculateRetailBrandAverages([
      { MARCA: "LOS HAROLDOS", "PRECO RETAIL": "100,00", GARRAFAS: "10" },
      { MARCA: "LOS HAROLDOS", "PRECO RETAIL": "200,00", GARRAFAS: "20" },
      { MARCA: "OUTRA MARCA", "PRECO RETAIL": "20,00", GARRAFAS: "100" },
    ]);
    expect(averages).toEqual([{ marca: "LOS HAROLDOS", precoMedio: 166.66666666666666 }]);
  });

  it("treats Vitis as a wine/product and Casa Perini as its producer", () => {
    const args: Record<string, unknown> = {
      group_by: "marca",
      marca: "Vitis Casa Perini",
    };
    applyRetailQuestionConstraints(args, "Qual preço médio de venda vinho vitis casa perini");
    expect(args).toMatchObject({
      group_by: "marca",
      descricao: "VITIS",
      fabricante: "CASA PERINI",
    });
    expect(args).not.toHaveProperty("marca");
  });

  it("calculates a named Retail product's average weighted by bottles", () => {
    const averages = calculateRetailProductAverages([
      { "DESCRICAO COMPLETA": "VINHO VITIS TINTO 750ML", "PRECO RETAIL": "50,00", GARRAFAS: "10" },
      { "DESCRICAO COMPLETA": "VINHO VITIS TINTO 750ML", "PRECO RETAIL": "80,00", GARRAFAS: "20" },
      { "DESCRICAO COMPLETA": "OUTRO VINHO", "PRECO RETAIL": "20,00", GARRAFAS: "100" },
    ]);
    expect(averages).toEqual([
      { produto: "VINHO VITIS TINTO 750ML", precoMedio: 70 },
      { produto: "OUTRO VINHO", precoMedio: 20 },
    ]);
  });

  it("matches short product names as complete words instead of arbitrary substrings", () => {
    expect(matchesRetailProductDescription("VINHO EA TINTO 750ML", "EA")).toBe(true);
    expect(matchesRetailProductDescription("CHATEAU LEOVILLE POYFERRE", "EA")).toBe(false);
    expect(matchesRetailProductDescription("QUINTA DO VALE MEAO", "EA")).toBe(false);
    expect(matchesRetailProductDescription("CARTUXA COLHEITA TINTO 750 ML", "Cartuxa Colheita")).toBe(true);
  });

  it("matches canonical and legacy Retail wine type labels", () => {
    expect(matchesRetailWineType("VINHO TINTO", "VINHO TINTO")).toBe(true);
    expect(matchesRetailWineType("TINTO", "VINHO TINTO")).toBe(true);
    expect(matchesRetailWineType("BRANCO", "VINHO TINTO")).toBe(false);
  });

  it("parses every wine in a multi-product average-price question", () => {
    expect(inferRetailNamedProductPriceQueries(
      "Qual o preço médio de venda do vinho EA tinto 750ml e do vinho Cartuxa Colheita tinto 750ml?",
    )).toEqual([
      { label: "EA tinto 750ml", marca: "EA", tipo: "VINHO TINTO", tam_garrafa: 750 },
      { label: "Cartuxa Colheita tinto 750ml", descricao: "Cartuxa Colheita", tipo: "VINHO TINTO", tam_garrafa: 750 },
    ]);
  });

  it("blocks unsafe import-margin calculations instead of returning a generic ranking", () => {
    expect(isRetailMarginQuestion(
      "considerando o preço de importação, qual a margem do vinho Cartuxa Colheita?",
    )).toBe(true);
    const message = retailMarginUnavailableMsg();
    expect(message).toContain("Não é possível calcular uma margem real");
    expect(message).toContain("não vou estimar uma margem");
    expect(message).toContain("ranking geral");
  });

  it("tells Retail to query a brand directly for its average price", () => {
    expect(buildSystemPromptRetail("pt")).toContain('group_by="marca", marca="Los Haroldos"');
    expect(buildSystemPromptRetail("pt")).toContain('descricao="Vitis", fabricante="Casa Perini"');
  });

  it("allows ordinal product rankings while keeping absolute product sales private", () => {
    const prompt = buildSystemPromptRetail("pt");
    expect(prompt).toContain('order_by="volume_desc"');
    expect(prompt).toContain("ranking explicitamente solicitado de rótulos/produtos");
    expect(prompt).toContain("posição ordinal");
    expect(prompt).toContain("Nunca exponha o valor ou volume absoluto de cada EAN");
    expect(prompt).toContain("ranking numerado em duas linhas por item");
    expect(prompt).not.toContain("NÃO oferece ranking de vendas por produto individual");
  });
});

describe("Brasil Importação — faixa FOB em dólares", () => {
  it("preserves an explicit USD/C9L range when the model omits it", () => {
    const args: Record<string, unknown> = {
      dimension: "rotulo",
      filters: [],
    };
    applyBrasilImportsPriceRangeConstraints(
      args,
      "Quais são as marcas importadas do Chile nos preços entre 50 a 65 dólares?",
    );
    expect(args).toMatchObject({
      preco_min_usd: 50,
      preco_max_usd: 65,
      filters: [{ dim: "pais_origem", val: "CHILE" }],
    });
  });

  it("drops a model-generated textual segment that duplicates an exact open price range", () => {
    const args: Record<string, unknown> = {
      dimension: "produtor",
      filters: [{ dim: "segmento", val: "acima de 100" }],
    };

    applyBrasilImportsPriceRangeConstraints(
      args,
      "quais as principais marcas acima de 100 dólares",
    );

    expect(args).toMatchObject({
      dimension: "produtor",
      filters: [],
      preco_min_usd: 100,
      preco_max_usd: 1_000_000,
    });
  });

  it("does not treat a real-denominated range as a FOB USD constraint", () => {
    const args: Record<string, unknown> = {};
    applyBrasilImportsPriceRangeConstraints(args, "Marcas do Chile entre R$ 50 e R$ 65");
    expect(args).not.toHaveProperty("preco_min_usd");
  });

  it("uses the active Importação context for an unqualified price-range follow-up", () => {
    const args: Record<string, unknown> = {};
    applyBrasilImportsPriceRangeConstraints(args, "E na faixa de preço de 50 a 70?");
    expect(args).toMatchObject({ preco_min_usd: 50, preco_max_usd: 70 });
  });

  it("limits fallback scanning to physical segments that overlap the exact range", () => {
    expect(getBrasilImportsPriceSegmentPrefixes(50, 70)).toEqual(["E", "F"]);
    expect(getBrasilImportsPriceSegmentPrefixes(19, 24.99)).toEqual(["B"]);
  });

  it("tells the Brasil Importação prompt to use exact USD/C9L bounds", () => {
    const prompt = buildSystemPrompt({ pais: "Brasil", direcao: "importacao" }, "", "market_brasil_imports");
    expect(prompt).toContain("preco_min_usd=50 e preco_max_usd=65");
  });

  it("requires annual FOB and C9L totals for broad public-market evolution", () => {
    const prompt = buildSystemPrompt({ pais: "Brasil", direcao: "importacao" }, "", "market_brasil_imports");
    expect(prompt).toContain("EVOLUÇÃO AMPLA DO MERCADO");
    expect(prompt).toContain("Valor FOB exato");
    expect(prompt).toContain("Volume exato");
    expect(prompt).toContain("países, segmentos, tipos, regiões, categorias, uvas e canais");
  });

  it("forbids comparing a partial year with a completed year", () => {
    const prompt = buildSystemPrompt({ pais: "Brasil", direcao: "importacao" }, "", "market_brasil_imports");
    expect(prompt).toContain("ANO PARCIAL");
    expect(prompt).toContain('NUNCA compare o total dele com um ano fechado');
    expect(prompt).toContain("2026 vs. 2025 (jan–mai)");
  });

  it("requires a detailed category analysis in broad market evolution responses", () => {
    const prompt = buildSystemPrompt({ pais: "Brasil", direcao: "importacao" }, "", "market_brasil_imports");
    expect(prompt).toContain("PROFUNDIDADE DA EVOLUÇÃO");
    expect(prompt).toContain("mudança em p.p., volume% e preço médio%");
    expect(prompt).toContain("maiores ganhos e perdas de share");
  });
});

describe("Faixas livres de comércio exterior", () => {
  it("keeps arbitrary inclusive USD bounds for every financial trade base", () => {
    for (const tableName of [
      "market_global", "EXP_ARGENTINA", "EXP_BRASIL", "EXP_CHILE", "EXP_URUGUAI",
      "IMP_COLOMBIA", "IMP_EQUADOR", "IMP_MEXICO", "IMP_PANAMA", "IMP_PERU", "IMP_REPDOMINICANA",
    ]) {
      const args: Record<string, unknown> = {};
      applyTradePriceRangeConstraints(args, tableName, "Ranking entre US$ 53.50 e US$ 61.00 por caixa C9L");
      expect(args).toMatchObject({ preco_min_usd: 53.5, preco_max_usd: 61 });
    }
  });

  it("uses CIF, not FOB, for Mexico and tells the model not to approximate its range", () => {
    const prompt = buildDedicatedCountrySystemPrompt(
      { pais: "México", direcao: "importacao" },
      "",
      "IMP_MEXICO",
    );
    expect(prompt).toContain("CIF/C9L, não FOB");
    expect(prompt).toContain("valor CIF");
  });

  it("keeps exact ranges free of segment substitution in Global", () => {
    expect(buildGlobalSystemPrompt("", "pt")).toContain("preco_min_usd=53 e preco_max_usd=61");
  });

  it("does not mark an empty exact-price response as creditable data", () => {
    expect(isToolDataResult("Sem dados para os filtros selecionados. Informe ao usuário que não há registros para esse recorte.")).toBe(false);
  });
});

describe("Global — shares e recortes de direção", () => {
  it("corrects the known 1,000x CX9L scale errors without changing valid rows", () => {
    expect(normalizeGlobalCx9l(18_225, 1_350_000)).toBe(1_350);
    expect(normalizeGlobalCx9l(68_634.12, 9_714_666.67)).toBeCloseTo(9_714.66667, 5);
    expect(normalizeGlobalCx9l(94_972.21, 6_512)).toBe(6_512);
  });

  it("merges multilingual country variants from exact FOB and CX9L totals", () => {
    const rows = mergeCountryRows([
      { entity: "BRASIL", share_pct: 8, volume_cx9l: 600, fob_usd: 7_200 },
      { entity: "BRAZIL", share_pct: 4, volume_cx9l: 400, fob_usd: 5_600 },
      { entity: "ARGENTINA", share_pct: 10, volume_cx9l: 500, fob_usd: 10_000 },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      entity: "BRASIL",
      share_pct: 12,
      volume_cx9l: 1_000,
      fob_usd: 12_800,
      avg_price_c9l: 12.8,
    });
  });

  it("normalizes the session direction to the physical Global table values", () => {
    expect(canonicalGlobalDirection("importacao")).toBe("IMPORTACAO");
    expect(canonicalGlobalDirection("importação")).toBe("IMPORTACAO");
    expect(canonicalGlobalDirection("exportacao")).toBe("EXPORTACAO");
    expect(canonicalGlobalDirection("retail")).toBeNull();
  });

  it("recognizes a missing Global ranking RPC so the direct fallback can run", () => {
    expect(isGlobalFilteredRpcUnavailable({
      code: "PGRST202",
      message: "Could not find the function public.market_global_filtered in the schema cache",
    })).toBe(true);
  });

  it("chooses HTS category or code when the tool omits the ranking dimension", () => {
    const category: Record<string, unknown> = {};
    applyGlobalRankingDimensionConstraint(category, "Qual o share das categorias de espumante?");
    expect(category.dimension).toBe("categoria_hts");

    const code: Record<string, unknown> = {};
    applyGlobalRankingDimensionConstraint(code, "Quais códigos HTS têm maior share?");
    expect(code.dimension).toBe("codigo_hts");
  });

  it("sends direction, period, filters and ranking metric to the Global RPC together", () => {
    const result = buildGlobalRankingRpcParams({
      dimension: "categoria_hts",
      ano: 2024,
      mes: 3,
      mes_fim: 5,
      rank_by: "volume",
      filters: [
        { dim: "pais_base", val: "ESTADOS UNIDOS" },
        { dim: "codigo_hts", val: "220421" },
      ],
    }, { source: "global", direcao: "importacao" });

    expect(result.dimension).toBe("categoria_hts");
    expect(result.filters).toEqual([
      { dim: "pais_base", val: "ESTADOS UNIDOS" },
      { dim: "codigo_hts", val: "220421" },
    ]);
    expect(result.params).toMatchObject({
      p_dimension: "categoria_hts",
      p_ano: 2024,
      p_ano_fim: 2024,
      p_mes: 3,
      p_mes_fim: 5,
      p_rank_by: "volume",
      p_direcao: "IMPORTACAO",
      p_filter_dim_1: "pais_base",
      p_filter_val_1: "ESTADOS UNIDOS",
      p_filter_dim_2: "codigo_hts",
      p_filter_val_2: "220421",
    });
  });

  it("executes importer rankings for French wine with the validated origin filter and filtered share denominator", () => {
    const validation = validateMarketQueryIntent({
      action: "ranking",
      dimension: "pais_base",
      dimensions: ["pais_base"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      ano: 2026,
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    }, "market_global");

    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;

    const [toolArgs] = buildValidatedToolArgsForEachDimension(validation.intent, "market_global");
    const rpc = buildGlobalRankingRpcParams(
      toolArgs,
      { source: "global", direcao: "importacao" },
    );

    expect(rpc).toMatchObject({
      dimension: "pais_base",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      params: {
        p_dimension: "pais_base",
        p_ano: 2026,
        p_ano_fim: 2026,
        p_rank_by: "value",
        p_filter_dim_1: "pais_origem",
        p_filter_val_1: "FRANÇA",
        p_direcao: "IMPORTACAO",
      },
    });
    expect(formatGlobalRankingScopeNote(rpc.filters, rpc.params.p_rank_by)).toContain(
      "recalculada somente dentro do recorte país de origem = FRANÇA",
    );
  });

  it("maps the Global regional country union to source aliases and labels its denominator", () => {
    expect(globalRegionSourceCountryValues([
      "BRASIL",
      "PANAMÁ",
      "COLÔMBIA",
      "URUGUAI",
    ])).toEqual(expect.arrayContaining([
      "BRASIL",
      "BRAZIL",
      "PANAMA",
      "PANAMÁ",
      "COLOMBIA",
      "COLÔMBIA",
      "URUGUAI",
      "URUGUAY",
    ]));
    expect(formatGlobalRankingScopeNote(
      [{ dim: "pais_origem", val: "ESPANHA" }],
      "value",
      "Américas Central e do Sul",
    )).toContain(
      "região dos países importadores = Américas Central e do Sul",
    );
  });

  it("documents importer-by-origin intent and labels the importing-country dimension clearly", () => {
    expect(buildIntentInterpreterPrompt("market_global")).toContain(
      'dimension="pais_base", filters=[{dim:"pais_origem",val:"FRANÇA"}]',
    );
    const validation = validateMarketQueryIntent({
      action: "ranking",
      dimension: "pais_base",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    }, "market_global");
    expect(validation.status).toBe("ready");
  });

  it("keeps the identical Global scope in a row-level exact FOB/C9L price query", () => {
    const params = buildExactTradePriceRangeRpcParams("market_global", {
      dimension: "codigo_hts",
      ano: 2024,
      mes: 4,
      mes_fim: 6,
      rank_by: "volume",
      top_n: 12,
      preco_min_usd: 50,
      preco_max_usd: 70,
    }, {
      source: "global",
      direcao: "importacao",
      periodoConfig: {
        label: "2024",
        anoInicio: 2024,
        anoFim: 2024,
        mesMin: 1,
        mesMax: 12,
        comparar: false,
      },
    }, [
      { dim: "pais_base", val: "ESTADOS UNIDOS" },
      { dim: "categoria_hts", val: "ESPUMANTES" },
    ]);

    expect(params).toMatchObject({
      p_base: "market_global",
      p_dimension: "codigo_hts",
      p_ano_inicio: 2024,
      p_ano_fim: 2024,
      p_mes_min: 4,
      p_mes_max: 6,
      p_rank_by: "volume",
      p_direcao: "IMPORTACAO",
      p_preco_min_usd: 50,
      p_preco_max_usd: 70,
      p_filters: [
        { dim: "pais_base", val: "ESTADOS UNIDOS" },
        { dim: "categoria_hts", val: "ESPUMANTES" },
      ],
    });
  });

  it("pins both inclusive year bounds for each country-market time-series row", () => {
    expect(buildGlobalCountryTimeSeriesRpcParams(
      2025,
      "BRASIL",
      { top_n: 6 },
      { source: "global", direcao: "importacao" },
    )).toMatchObject({
      p_dimension: "pais_origem",
      p_ano: 2025,
      p_ano_fim: 2025,
      p_filter_dim_1: "pais_base",
      p_filter_val_1: "BRASIL",
      p_direcao: "IMPORTACAO",
    });
  });

  it("documents categories and codes as shareable while direction and month remain scopes", () => {
    const prompt = buildGlobalSystemPrompt("", "pt");
    expect(prompt).toContain('get_global_rankings(dimension="categoria_hts")');
    expect(prompt).toContain('get_global_rankings(dimension="codigo_hts")');
    expect(prompt).toMatch(/Mês e direção existem somente como recortes/i);
  });
});

describe("Brasil Importação — compatibilidade de RPC", () => {
  it("uses the canonical optional price-bound keys for normal rankings", () => {
    expect(buildBrasilImportsFilteredRpcParams({
      p_dimension: "marca",
      p_filter1_dim: "tipo",
      p_filter1_val: "TINTO",
    })).toEqual({
      p_dimension: "marca",
      p_filter1_dim: "tipo",
      p_filter1_val: "TINTO",
      p_preco_min_usd: null,
      p_preco_max_usd: null,
    });
  });

  it("keeps every validated filter and price bound in every annual-series RPC", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "TINTO" },
        { dim: "produtor", val: "ANTINORI" },
        { dim: "segmento", val: "C" },
      ],
      rank_by: "value",
      top_n: 10,
      preco_min_usd: 53,
      preco_max_usd: 61,
    };
    const scoped = mergeValidatedTimeSeriesScope(
      { dimension: "rotulo", ano_inicio: 2023, ano_fim: 2025 },
      previous,
      "market_brasil_imports",
    );
    expect(scoped).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "TINTO" },
        { dim: "marca", val: "ANTINORI" },
        { dim: "segmento", val: "C" },
      ],
      preco_min_usd: 53,
      preco_max_usd: 61,
    });
    expect(mergeValidatedTimeSeriesScope({
      dimension: "rotulo",
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      filter_dim: "tipo",
      filter_val: "BRANCO",
      preco_min_usd: 1,
      preco_max_usd: 2,
    }, previous, "market_brasil_imports")).toMatchObject({
      filters: scoped.filters,
      preco_min_usd: 53,
      preco_max_usd: 61,
    });

    const globalPrevious: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "pais_origem",
      filters: [{ dim: "categoria_hts", val: "ESPUMANTES" }],
      rank_by: "value",
      top_n: 10,
    };
    const globalScoped = mergeValidatedTimeSeriesScope({
      dimension: "pais_origem",
      pais_base: "BRASIL",
      filters: [{ dim: "pais_base", val: "ESTADOS UNIDOS" }],
    }, globalPrevious, "market_global");
    expect(globalScoped).not.toHaveProperty("pais_base");
    expect(buildGlobalRankingRpcParams({
      ...globalScoped,
      ano: 2024,
      ano_fim: 2024,
      mes: null,
      mes_fim: null,
    }, { source: "global", direcao: "importacao" }).filters).toEqual([
      { dim: "categoria_hts", val: "ESPUMANTES" },
    ]);

    const rpcOptions = {
      ano: 2024,
      mes: null,
      topN: 15,
      rankBy: "fob",
      filters: scoped.filters as Array<{ dim: string; val: string }>,
      precoMinUsd: scoped.preco_min_usd,
      precoMaxUsd: scoped.preco_max_usd,
    };
    const rankingParams = buildDedicatedTimeSeriesRpcParams("market_brasil_imports", {
      ...rpcOptions,
      dimension: "rotulo",
    });
    const totalParams = buildDedicatedTimeSeriesRpcParams("market_brasil_imports", {
      ...rpcOptions,
      dimension: "tipo",
    });

    for (const params of [rankingParams, totalParams]) {
      expect(params).toMatchObject({
        p_ano_corte: 2024,
        p_ano_fim: 2024,
        p_filter1_dim: "pais_origem",
        p_filter1_val: "ITÁLIA",
        p_filter2_dim: "descricao_ncm",
        p_filter2_val: "VINHOS",
        p_filter3_dim: "tipo",
        p_filter3_val: "TINTO",
        p_filter4_dim: "marca",
        p_filter4_val: "ANTINORI",
        p_filter5_dim: "segmento",
        p_filter5_val: "C",
        p_preco_min_usd: 53,
        p_preco_max_usd: 61,
      });
    }
  });

  it("uses the row-level exact-price contract for a non-Brasil annual scope", () => {
    expect(buildExactTradePriceRangeRpcParams("EXP_CHILE", {
      dimension: "exportador",
      ano: 2024,
      ano_fim: 2024,
      mes: null,
      mes_fim: null,
      top_n: 15,
      rank_by: "value",
      preco_min_usd: 20,
      preco_max_usd: 40,
    }, { pais: "Chile", direcao: "exportacao" }, [
      { dim: "pais_destino", val: "BRASIL" },
      { dim: "tipo", val: "TINTO" },
    ])).toMatchObject({
      p_base: "EXP_CHILE",
      p_dimension: "exportador",
      p_ano_inicio: 2024,
      p_ano_fim: 2024,
      p_preco_min_usd: 20,
      p_preco_max_usd: 40,
      p_filters: [
        { dim: "pais_destino", val: "BRASIL" },
        { dim: "tipo", val: "TINTO" },
      ],
    });
  });
});

describe("Brasil Importação — unidade C9L", () => {
  it("does not show the technical C9L explanation in the base welcome card", () => {
    const intro = buildBaseIntro("market_brasil_imports", "Brasil · Importação", {
      anoMin: 2024,
      anoMax: 2026,
      ultimoMes: null,
      ultimoMesNome: null,
    });
    expect(intro).not.toContain("C9L (ou CX9L) é a unidade-padrão");
    expect(intro).toContain("caixas equivalentes de 9 litros (C9L)");
  });

  it("defines C9L as a 9-liter equivalent case in the response prompt", () => {
    const prompt = buildSystemPrompt({ pais: "Brasil", direcao: "importacao" }, "", "market_brasil_imports");
    expect(prompt).toContain("caixa equivalente a 9 litros");
    expect(prompt).toContain("caixas equivalentes de 9 litros (C9L)");
    expect(prompt).toContain("USD/C9L = preço FOB médio");
  });

  it("tells the intent interpreter that C9L requests are volume rankings", () => {
    const prompt = buildIntentInterpreterPrompt("market_brasil_imports", "pt");
    expect(prompt).toContain('"por C9L", "por CX9L", "por caixas de 9 litros"');
    expect(prompt).toContain('rank_by="volume"');
  });

  it("applies the C9L definition to global and dedicated trade prompts", () => {
    expect(buildGlobalSystemPrompt("", "pt")).toContain("caixa equivalente a 9 litros");
    expect(buildDedicatedCountrySystemPrompt({ pais: "Chile", direcao: "exportacao" }, "", "EXP_CHILE", "pt"))
      .toContain("caixa equivalente a 9 litros");
  });

  it("uses the same full volume label in every non-retail base profile", () => {
    for (const [tableName, profile] of Object.entries(BASE_PROFILE)) {
      if (tableName === "market_brasil_retail" || tableName === "wine_imports" || tableName === "_ideal360") continue;
      expect(profile.metricas.join(" ")).toContain("caixas equivalentes de 9 litros");
    }
  });

  it("keeps C9L explicitly out of the Retail interpretation", () => {
    expect(buildSystemPromptRetail("pt")).toContain("NÃO se aplica ao Retail");
    expect(buildIntentInterpreterPrompt("market_brasil_retail", "pt"))
      .toContain("não é uma unidade aplicável a esta base");
  });

  it("keeps the Retail metric in its profile without adding trade units to the new welcome card", () => {
    const intro = buildBaseIntro("market_brasil_retail", "Brasil · Preço Retail", {
      anoMin: null,
      anoMax: null,
      ultimoMes: null,
      ultimoMesNome: null,
    });
    expect(BASE_PROFILE.market_brasil_retail.metricas).toEqual(["preço médio retail R$"]);
    expect(intro).not.toContain("C9L");
    expect(intro).toContain("Segmentação de Preço de Venda");
  });

  it("does not invent a C9L metric for the catalog-only base", () => {
    expect(buildIntentInterpreterPrompt("wine_imports", "pt"))
      .toContain("base de catálogo, sem preço ou volume");
  });
});

// ── Mode 3: buildGlobalSystemPrompt (source="global") ────────────────────────

describe("Mode 3 — buildGlobalSystemPrompt (63-country global aggregate)", () => {
  const PARETO = "PARETO_GLOBAL_MARKER_XYZ";

  it("embeds pt-BR instruction by default", () => {
    const prompt = buildGlobalSystemPrompt("");
    expect(prompt).toContain(PT_MARKER);
  });

  it("embeds pt-BR when lang='pt'", () => assertLangInjection(buildGlobalSystemPrompt("", "pt"), "pt"));

  it("requires compact absolute values for both Global value and volume", () => {
    const prompt = buildGlobalSystemPrompt("", "pt");
    expect(prompt).toContain("NÚMEROS ABSOLUTOS AUTORIZADOS");
    expect(prompt).toContain("US$ 1.2B");
    expect(prompt).toContain("450K C9L");
    expect(prompt).toContain("NUNCA escreva o total exato");
  });

  it("uses Germany as the Global country-base label", () => {
    const prompt = buildGlobalSystemPrompt("", "pt");
    expect(prompt).toContain("Alemanha→Germany");
    expect(prompt).not.toContain("Alemanha→FR GERMANY");
    expect(normalizeGeoValue("Alemanha", "market_global")).toBe("GERMANY");
  });

  it("routes crescimento and evolução to the Global time-series intent", () => {
    expect(isGlobalEvolutionQuestion("Qual foi o crescimento do mercado?")).toBe(true);
    expect(isGlobalEvolutionQuestion("Como evoluiu o mercado entre os anos?")).toBe(true);
    expect(isGlobalEvolutionQuestion("Quais países lideram hoje?")).toBe(false);
  });

  it("defaults an evolution without dates to the latest three source years", () => {
    expect(resolveDefaultEvolutionYearRange(null, null, 2026, 2026))
      .toEqual({ anoIni: 2024, anoFim: 2026 });
  });

  it("overrides a model-invented single year for a generic Brasil evolution", () => {
    expect(applyBrasilImportsDefaultEvolutionPeriod({
      action: "ranking",
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      ano: 2024,
    }, "Qual a evolução da Itália?")).toMatchObject({
      ano: null,
      ano_inicio: 2024,
      ano_fim: 2026,
    });
  });

  it("passes the validated default range into the public evolution executor", () => {
    expect(resolveBrasilImportsEvolutionYearArgs(
      "Qual a evolução da Itália?",
      { ano_inicio: 2024, ano_fim: 2026 },
    )).toEqual({ ano_inicio: 2024, ano_fim: 2026 });
  });

  it("keeps years explicitly requested by the user", () => {
    const result = applyBrasilImportsDefaultEvolutionPeriod({
      action: "ranking",
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      ano: 2025,
    }, "Qual a evolução da Itália em 2025?");
    expect(result.ano).toBe(2025);
    expect(result).not.toHaveProperty("ano_inicio");
    expect(result).not.toHaveProperty("ano_fim");
  });

  it("keeps a Global growth follow-up in one inherited multi-year query", () => {
    expect(buildGlobalGrowthContinuationArgs({
      action: "ranking",
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      filters: [{ dim: "pais_base", val: "CHINA" }],
      rank_by: "value",
      top_n: 5,
      ano: 2024,
    } as any, "qual a evolução em volume e valor das importações da China 2024 x 2025")).toMatchObject({
      dimension: "pais_origem",
      filters: [{ dim: "pais_base", val: "CHINA" }],
      ano_inicio: 2024,
      ano_fim: 2025,
      metric: "both",
      growth: true,
    });
  });

  it("keeps a Brasil Importação share-growth follow-up in one inherited multi-year query", () => {
    expect(buildBrasilImportsGrowthContinuationArgs({
      action: "ranking",
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      filters: [{ dim: "tipo", val: "TINTO" }],
      rank_by: "value",
      top_n: 15,
      ano: 2024,
    } as any, "evolução do market share dos tintos entre 2024 e 2025")).toMatchObject({
      dimension: "pais_origem",
      filters: [{ dim: "tipo", val: "TINTO" }],
      ano_inicio: 2024,
      ano_fim: 2025,
      metric: "both",
      growth: true,
    });
  });

  it("preserves a server-owned 2024–2026 range in Brasil Importação follow-ups", () => {
    expect(buildBrasilImportsGrowthContinuationArgs({
      action: "ranking",
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      rank_by: "value",
      top_n: 15,
      ano_inicio: 2024,
      ano_fim: 2026,
    }, "Qual a evolução da Itália?", "E qual o volume e faturamento?")).toMatchObject({
      ano_inicio: 2024,
      ano_fim: 2026,
      metric: "both",
      growth: true,
    });
  });

  it("expands a legacy single-year scope for a new generic evolution request", () => {
    expect(buildBrasilImportsGrowthContinuationArgs({
      action: "ranking",
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      rank_by: "value",
      top_n: 15,
      ano: 2024,
    }, "Ranking da Itália", "Qual a evolução?")).toMatchObject({
      ano_inicio: 2024,
      ano_fim: 2026,
      growth: true,
    });
  });

  it("uses the current evolution period and preserves both region and DOC series", () => {
    const intent = {
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao", "doc"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITALIA" },
      ],
      rank_by: "value",
      top_n: 15,
    } as any;
    expect(buildBrasilImportsGrowthContinuationArgs(
      intent,
      "ranking atual",
      "evolução de 2024 x 2025 e 2025 x 2026",
    )).toMatchObject({
      ano_inicio: 2024,
      ano_fim: 2026,
      growth: true,
    });
    expect(getTemporalContinuationDimensions(intent)).toEqual(["regiao", "doc"]);
  });

  it("formats value and volume growth together for a Global comparison", () => {
    expect(formatMarketEvolutionGrowthLine(
      { total_fob: 1_600_000_000, total_cx9l: 31_000_000 },
      { total_fob: 1_400_000_000, total_cx9l: 23_000_000 },
      "2025 vs. 2024",
    )).toBe("• 2025 vs. 2024: valor FOB -12.5%; volume C9L -25.8%");
  });

  it("labels an empty DOC series without claiming the whole temporal scope is empty", () => {
    const result = formatTemporalDimensionResults([
      { dimension: "regiao", result: "**Evolução anual por regiao:**\n• TOSCANA: 18.9% share" },
      { dimension: "doc", result: emptyResultMsg() },
    ]).join("\n\n");
    expect(result).toContain("## regiao");
    expect(result).toContain("## doc");
    expect(result).toContain("Não há registros disponíveis para esta dimensão");
    expect(result).not.toContain("Não há registros para o recorte solicitado");
    expect(result).not.toContain("nenhum crédito será descontado");
  });
  it("does not render an empty 'com' clause for unfiltered annual rankings", () => {
    const answer = formatAnnualRankingsUnderstanding({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 15,
    }, ["produtor"]);
    expect(answer).toBe("🔎 **Entendimento validado:** rankings anuais dos 15 maiores produtor.");
    expect(answer).not.toContain("com .");
  });
  it("labels missing source classifications instead of rendering a dash", () => {
    expect(formatMarketTimeSeriesEntityName("-", "doc")).toBe("SEM DOC INFORMADO");
    expect(formatMarketTimeSeriesEntityName(null, "regiao")).toBe("SEM REGIAO INFORMADO");
    expect(formatMarketTimeSeriesEntityName("CHABLIS", "doc")).toBe("CHABLIS");
  });
  it("keeps the server-owned compact limit unless the user states another Top N", () => {
    expect(requestedRankingLimit("Faça uma análise completa da França", 5)).toBe(5);
    expect(requestedRankingLimit("Faça uma análise completa Top 8 produtores da França", 5)).toBe(8);
    expect(requestedRankingLimit("Top 100 importadores", 15, 100)).toBe(100);
    expect(requestedRankingLimit("Top 100 importadores", 15)).toBe(50);
  });
  it.each([
    "E por região e DOC?",
    "E os distribuidores?",
    "Principais rótulos?",
  ])("preserves both ranking metrics for a short dimension continuation: %s", question => {
    const current = {
      action: "ranking" as const,
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value" as const,
      top_n: 15,
    };
    const previous = {
      ...current,
      dimension: "produtor",
      dimensions: ["produtor"],
      rank_metrics: ["value", "volume"] as Array<"value" | "volume">,
      metric: "both" as const,
    };
    expect(preserveBrasilImportsFollowUpRankingMetrics(
      current,
      previous,
      null,
      question,
    )).toMatchObject({
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      metric: "both",
    });
  });
  it("embeds English when lang='en'", () => assertLangInjection(buildGlobalSystemPrompt("", "en"), "en"));
  it("embeds Spanish when lang='es'", () => assertLangInjection(buildGlobalSystemPrompt("", "es"), "es"));
  it("embeds Italian when lang='it'", () => assertLangInjection(buildGlobalSystemPrompt("", "it"), "it"));
  it("embeds French when lang='fr'",  () => assertLangInjection(buildGlobalSystemPrompt("", "fr"), "fr"));
  it("falls back to pt-BR for unknown lang", () => assertLangInjection(buildGlobalSystemPrompt("", "xx"), "pt"));

  it("IDIOMA: label appears exactly once", () => {
    const prompt = buildGlobalSystemPrompt("", "pt");
    expect((prompt.match(/^IDIOMA:/gm) ?? []).length).toBe(1);
  });

  it("includes the paretoCtx string", () => {
    const prompt = buildGlobalSystemPrompt(PARETO, "pt");
    expect(prompt).toContain(PARETO);
  });

  it("distinguishes importing countries from countries of origin", () => {
    const importers: Record<string, unknown> = {};
    applyGlobalRankingDimensionConstraint(importers, "Quais países mais importam vinho?");
    expect(importers.dimension).toBe("pais_base");

    const exporters: Record<string, unknown> = {};
    applyGlobalRankingDimensionConstraint(exporters, "Quais países mais exportam vinho?");
    expect(exporters.dimension).toBe("pais_origem");

    const prompt = buildGlobalSystemPrompt("", "pt");
    expect(prompt).toContain('get_global_rankings(dimension="pais_base")');
    expect(prompt).toContain('get_global_rankings(dimension="pais_origem")');
  });
});

// ── Mode 4: buildDedicatedCountrySystemPrompt (EXP_/IMP_ tables) ─────────────

const DEDICATED_CASES = [
  { label: "EXP_ARGENTINA", tableName: "EXP_ARGENTINA", filtros: { pais: "Argentina", direcao: "exportacao" as const } },
  { label: "EXP_BRASIL",    tableName: "EXP_BRASIL",    filtros: { pais: "Brasil",    direcao: "exportacao" as const } },
  { label: "EXP_CHILE",     tableName: "EXP_CHILE",     filtros: { pais: "Chile",     direcao: "exportacao" as const } },
  { label: "IMP_COLOMBIA",  tableName: "IMP_COLOMBIA",  filtros: { pais: "Colômbia",  direcao: "importacao" as const } },
  { label: "IMP_PERU",      tableName: "IMP_PERU",      filtros: { pais: "Peru",      direcao: "importacao" as const } },
];

describe("Mode 4 — buildDedicatedCountrySystemPrompt (EXP_/IMP_ tables)", () => {
  for (const c of DEDICATED_CASES) {
    describe(`table: ${c.label}`, () => {
      const build = (lang?: string) =>
        buildDedicatedCountrySystemPrompt(c.filtros as any, "", c.tableName, lang);

      it("embeds pt-BR by default", () => expect(build()).toContain(PT_MARKER));
      it("embeds pt-BR when lang='pt'", () => assertLangInjection(build("pt"), "pt"));
      it("embeds English when lang='en'", () => assertLangInjection(build("en"), "en"));
      it("embeds Spanish when lang='es'", () => assertLangInjection(build("es"), "es"));
      it("falls back to pt-BR for unknown lang", () => assertLangInjection(build("xx"), "pt"));

      it("IDIOMA: label appears exactly once", () => {
        const prompt = build("pt");
        expect((prompt.match(/^IDIOMA:/gm) ?? []).length).toBe(1);
      });
    });
  }

  it("does not turn the selected Mexican market into a country-of-origin filter", () => {
    const repaired = removeImplicitDedicatedImportMarketOrigin(
      {
        action: "ranking",
        dimension: "tipo",
        dimensions: ["tipo"],
        filters: [{ dim: "pais_origem", val: "MEXICO" }],
        rank_by: "value",
        confidence: 1,
        ambiguities: [],
        unsupported_filters: [],
      },
      "Quais tipos de vinhos são mais importados no México?",
      "IMP_MEXICO",
    );
    expect(repaired.filters).toEqual([]);
  });

  it("preserves Mexico when the user explicitly requests Mexican-origin wine", () => {
    const intent = {
      action: "ranking" as const,
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [{ dim: "pais_origem", val: "MEXICO" }],
      rank_by: "value" as const,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    };
    expect(removeImplicitDedicatedImportMarketOrigin(
      intent,
      "Quais tipos de vinhos de origem mexicana são importados no México?",
      "IMP_MEXICO",
    ).filters).toEqual([{ dim: "pais_origem", val: "MEXICO" }]);
  });

  it("teaches dedicated import prompts that the selected country is the destination market", () => {
    const prompt = buildDedicatedCountrySystemPrompt(
      { pais: "México", direcao: "importacao" } as any,
      "",
      "IMP_MEXICO",
      "pt",
    );
    expect(prompt).toContain("México é o mercado importador fixo desta base");
    expect(prompt).toContain("não criam filtro pais_origem=MÉXICO");
  });
});

// ── Mode 5: buildSystemPrompt (standard — Brasil imports and others) ──────────

const STANDARD_CASES = [
  {
    label: "market_brasil_imports",
    tableName: "market_brasil_imports",
    filtros: { pais: "Brasil", direcao: "importacao" as const, produtos: ["Vinho Tinto"] },
  },
  {
    label: "wine_imports (França)",
    tableName: "wine_imports",
    filtros: { pais: "França", direcao: "exportacao" as const },
  },
];

describe("Mode 5 — buildSystemPrompt (standard Brasil imports and wine_imports)", () => {
  for (const c of STANDARD_CASES) {
    describe(`table: ${c.label}`, () => {
      const build = (lang?: string) =>
        buildSystemPrompt(c.filtros as any, "", c.tableName, lang);

      it("embeds pt-BR by default", () => expect(build()).toContain(PT_MARKER));
      it("embeds pt-BR when lang='pt'", () => assertLangInjection(build("pt"), "pt"));
      it("embeds English when lang='en'", () => assertLangInjection(build("en"), "en"));
      it("embeds Spanish when lang='es'", () => assertLangInjection(build("es"), "es"));
      it("embeds Italian when lang='it'", () => assertLangInjection(build("it"), "it"));
      it("embeds French when lang='fr'",  () => assertLangInjection(build("fr"), "fr"));
      it("falls back to pt-BR for unknown lang", () => assertLangInjection(build("xx"), "pt"));

      it("IDIOMA: label appears exactly once", () => {
        const prompt = build("pt");
        expect((prompt.match(/^IDIOMA:/gm) ?? []).length).toBe(1);
      });

      it("prompt is non-trivially long (sanity check)", () => {
        expect(build().length).toBeGreaterThan(500);
      });
    });
  }

  it("includes the product name when filtros.produtos is set", () => {
    const prompt = buildSystemPrompt(
      { pais: "Brasil", direcao: "importacao", produtos: ["Malbec"] },
      "",
      "market_brasil_imports",
      "pt",
    );
    expect(prompt).toContain("Malbec");
  });

  it("uses 'todos os produtos' when filtros.produtos is empty", () => {
    const prompt = buildSystemPrompt(
      { pais: "Brasil", direcao: "importacao" },
      "",
      "market_brasil_imports",
      "pt",
    );
    expect(prompt).toContain("todos os produtos");
  });
});

// ── detectLangFromText (language-detection helper) ────────────────────────────

describe("detectLangFromText", () => {
  it("detects Portuguese from a pt-BR sentence (≥2 stopword hits)", () => {
    // hits: qual, preço, vinho, para, importações
    expect(detectLangFromText("qual o preço do vinho para importações?")).toBe("pt");
  });

  it("detects English from an English sentence", () => {
    expect(detectLangFromText("which country has the highest wine imports and what is the price?")).toBe("en");
  });

  it("detects Spanish from a Spanish sentence", () => {
    expect(detectLangFromText("cuál es el precio del vino más importado por año?")).toBe("es");
  });

  it("detects French from a French sentence", () => {
    expect(detectLangFromText("quel est le prix du vin importé par pays?")).toBe("fr");
  });

  it("detects Italian from an Italian sentence", () => {
    expect(detectLangFromText("quale paese importa più vino e quali sono le esportazioni?")).toBe("it");
  });

  it("returns empty string for a single ambiguous word (score < 2)", () => {
    expect(detectLangFromText("ok")).toBe("");
  });

  it("returns empty string for an empty input", () => {
    expect(detectLangFromText("")).toBe("");
  });
});
