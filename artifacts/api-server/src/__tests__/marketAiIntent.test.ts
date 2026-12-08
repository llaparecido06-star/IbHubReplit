import { describe, expect, it } from "vitest";
import {
  applyGlobalRegionalCountryScope,
  attachExplicitBrasilImportsContinentFilter,
  buildIntentInterpreterPrompt,
  captureBrasilImportsExplicitIntentConstraints,
  enforceBrasilImportsExplicitIntentConstraints,
  buildValidatedToolArgsForEachDimension,
  enforceBrasilImportsBrandRankingIntent,
  enforceBrasilImportsDirectAnswerIntent,
  enforceBrasilImportsExactPriceRangeIntent,
  enforceBrasilImportsWineCategoryAndColorIntent,
  enforceExportArgentinaTypeQuestionFilter,
  inferArgentinaExportPublicRankingIntent,
  inferArgentinaExportRankingIntent,
  inferBrasilImportsChampagneRankingIntent,
  inferBrasilImportsCompositeBrandAnalysisIntent,
  inferBrasilImportsCompleteCountryAnalysisIntent,
  inferBrasilImportsColorFollowUpIntent,
  inferBrasilImportsEntityRelationshipIntent,
  inferBrasilImportsEmptyResultRetryIntent,
  inferDedicatedExportDestinationIntent,
  inferBrasilExportPublicRankingIntent,
  inferDedicatedImportActorRankingIntent,
  inferDedicatedTradeActorRankingIntent,
  inferDimensionOnlyRankingFollowUp,
  inferBrasilImportsPortfolioIntent,
  inferBrasilImportsZonaSulDistributorIntent,
  repairBrasilImportsRegionAndDocEvolutionIntent,
  inferBrasilImportsZonaSulFollowUpIntent,
  isBrasilImportsContextlessTemporalQuestion,
  isBrasilImportsFreeContextCorrection,
  inferBrasilImportsAmbiguousPortfolioIntent,
  preservePendingBusinessEntityClarification,
  resumeBrasilImportsImportExportClarification,
  resumeBrasilImportsNamedBusinessConfirmation,
  inferBrasilImportsSingleGeographyMetricIntent,
  inferMarketAiAggregateMetricIntent,
  inferBrasilImportsPriceSegmentationIntent,
  inferBrasilImportsFrenchWineLabelsByVolumeIntent,
  inferBrasilImportsProducerAlternativesIntent,
  inferBrasilImportsAmbiguousNamedLabelsIntent,
  rejectBrasilImportsDestinationAsDistributor,
  normalizeMarketProductSelection,
  inferBrasilImportsKnownLabelDistributorIntent,
  inferBrasilImportsLabelContainsRankingIntent,
  inferBrasilImportsNamedBusinessAnalysisIntent,
  inferBrasilImportsNamedImporterActivityIntent,
  validateBrasilImportsPostQueryReceipt,
  validateBrasilImportsPreQueryReceipt,
  auditMarketAiConversation,
  inferBrasilImportsChileanProducerRankingIntent,
  inferBrasilImportsCompanyRankingIntent,
  inferBrasilImportsPartnerProspectingIntent,
  inferBrasilImportsMultipleDistributorRankingIntent,
  inferBrasilImportsMultipleRankingIntent,
  inferBrasilImportsNcmRankingIntent,
  inferBrasilImportsBottleSizeRankingIntent,
  inferBrasilImportsCountryOfOriginRankingIntent,
  inferBrasilImportsImporterRankingIntent,
  marketAiRankingMaxLimit,
  buildValidatedToolArgs,
  discardUnrequestedModelYear,
  extractBrasilImportsDistributorNames,
  extractRequestedUsdPriceRange,
  formatIntentConfirmation,
  getSupportedIntentDimensions,
  inheritValidatedTimeSeriesScope,
  mergeMarketQueryIntentWithPrevious,
  mergeProgressiveMarketIntent,
  normalizeIntentDimensionForRpc,
  normalizeStructuredPeriodFilters,
  normalizeMarketQuestionTypos,
  normalizeBrasilImportsFilter,
  normalizeBrasilImportsBottleSizeFilterValue,
  normalizeExportArgentinaTypeFilterValue,
  normalizeMarketFilterForTable,
  normalizeBrasilImportsTypeFilterValue,
  enforceBrasilImportsBottleSizeIntent,
  inferExportArgentinaTypeQuestionFilter,
  parseStoredValidatedRankingIntent,
  removeBrasilImportsContinentActorFilters,
  requireProgressiveMarketIntentClarification,
  shouldInheritValidatedScopeForTemporalQuery,
  validateMarketQueryIntent,
  type RawMarketQueryIntent,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";
import {
  applyBrasilImportsDefaultEvolutionPeriod,
  formatMarketIntentConfirmation,
  inferBrasilImportsLabelShareAfterAbsoluteRefusal,
  inferBrasilImportsWineRegionRankingIntent,
  inferBrasilImportsFourNamedBordeauxIntent,
  inferBrasilImportsNamedWineAbsoluteRefusal,
  inferBrasilImportsOversizedBordeauxRanking,
  inferBrasilImportsPositionEntity,
  extractBrasilImportsFourNamedWines,
  formatFourNamedWineShares,
  allRequiredMarketBlocksHaveData,
  isGlobalEvolutionQuestion,
  materializeBrasilImportsTemporalExecutionIntent,
  preserveBrasilImportsFollowUpRankingMetrics,
} from "../routes/marketAi.js";

describe("Brasil Importação model-invented years", () => {
  const ranking: RawMarketQueryIntent = {
    action: "ranking",
    dimension: "pais_origem",
    filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
    rank_by: "value",
    ano: 2022,
    ano_inicio: 2022,
    ano_fim: 2023,
    comparison_years: [2022, 2023],
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
  };

  it("does not put an unrequested 2022 in a new confirmation or query", () => {
    const normalized = normalizeStructuredPeriodFilters({
      ...ranking,
      filters: [{ dim: "ano", val: "2022" }, ...ranking.filters!],
    });
    const guarded = discardUnrequestedModelYear(normalized, "Ranking dos países de origem de VINHOS por valor FOB");
    const merged = mergeMarketQueryIntentWithPrevious(
      guarded, null, "Ranking dos países de origem de VINHOS por valor FOB", "market_brasil_imports",
    );
    const validated = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(validated.status).toBe("ready");
    if (validated.status !== "ready") return;
    expect(validated.intent.ano).toBeUndefined();
    expect(validated.intent.ano_inicio).toBeUndefined();
    expect(validated.intent.ano_fim).toBeUndefined();
    expect(validated.intent.comparison_years).toBeUndefined();
    expect(formatMarketIntentConfirmation(validated.intent, "pt-BR").answer).not.toContain("2022");
    expect(buildValidatedToolArgs(validated.intent, "market_brasil_imports")).not.toMatchObject({ ano: 2022 });
  });

  it("inherits a previously validated year instead of a new model guess", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "pais_origem", filters: ranking.filters!,
      rank_by: "value", ano: 2025, top_n: 15,
    };
    const question = "E por volume no mesmo recorte?";
    const guarded = discardUnrequestedModelYear({ ...ranking, rank_by: "volume" }, question);
    const merged = mergeMarketQueryIntentWithPrevious(guarded, previous, question, "market_brasil_imports");
    expect(merged.ano).toBe(2025);
    expect(merged.ano_inicio).toBeNull();
    expect(merged.comparison_years).toBeUndefined();
  });

  it("keeps an earlier user-supplied year during progressive clarification", () => {
    const guarded = discardUnrequestedModelYear(ranking, "Países de origem por FOB");
    const merged = mergeProgressiveMarketIntent(
      { action: "clarify", ano: 2025, filters: [], missing_fields: ["dimension"] },
      guarded,
    );
    expect(merged.ano).toBe(2025);
  });

  it("preserves an explicit calendar year and an explicit period reset", () => {
    const explicit = discardUnrequestedModelYear(ranking, "Ranking dos países em 2025");
    expect(explicit.ano).toBe(2022);
    const constraints = captureBrasilImportsExplicitIntentConstraints("Ranking dos países em 2025", explicit);
    const corrected = enforceBrasilImportsExplicitIntentConstraints(explicit, constraints);
    expect(corrected.intent.ano).toBe(2025);
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "pais_origem", filters: [], rank_by: "value", ano: 2025, top_n: 15,
    };
    const reset = mergeMarketQueryIntentWithPrevious(
      discardUnrequestedModelYear({ ...ranking, clear_period: true }, "Sem restringir o período"),
      previous, "Sem restringir o período", "market_brasil_imports",
    );
    expect(reset.ano).toBeNull();
  });

  it("leaves relative requests to their existing period policy", () => {
    expect(discardUnrequestedModelYear(ranking, "Últimos 3 anos").ano_inicio).toBe(2022);
    const question = "Evolução dos países de origem";
    const guarded = discardUnrequestedModelYear(ranking, question);
    const defaulted = applyBrasilImportsDefaultEvolutionPeriod(guarded, question);
    expect(defaulted).toMatchObject({ ano: null, ano_inicio: 2024, ano_fim: 2026 });
  });
});

describe("progressive market intent collection", () => {
  it("preserves collected scope while the next answer supplies one missing slot", () => {
    const merged = mergeProgressiveMarketIntent(
      {
        action: "clarify",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        missing_fields: ["dimension"],
      },
      {
        action: "ranking",
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [],
        rank_by: "value",
        missing_fields: [],
      },
    );

    expect(merged).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      missing_fields: [],
    });
  });

  it("asks one free dimension question for a broad analysis request", () => {
    const clarified = requireProgressiveMarketIntentClarification(
      {
        action: "ranking",
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      },
      "Quero analisar os vinhos franceses",
      "pt",
    );

    expect(clarified).toMatchObject({
      action: "clarify",
      missing_fields: ["dimension"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    });
    expect(clarified.clarification).toMatch(/marcas\/rótulos.*produtores.*distribuidores/i);
  });

  it("does not interrupt an explicit ranking request", () => {
    const raw: RawMarketQueryIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    };
    expect(requireProgressiveMarketIntentClarification(
      raw,
      "Quero analisar o ranking das marcas francesas",
      "pt",
    )).toEqual(raw);
  });

  it("instructs the forced function call to return partial state and one question", () => {
    const prompt = buildIntentInterpreterPrompt("market_brasil_imports", "pt");
    expect(prompt).toContain("missing_fields");
    expect(prompt).toMatch(/UMA única pergunta curta/);
    expect(prompt).toContain("PESQUISA PARCIAL");
  });

  it("canonicalizes aliases, preserves distinct roles and replaces stale OR filters", () => {
    const merged = mergeProgressiveMarketIntent(
      {
        action: "ranking",
        filters: [
          { dim: "marca", val: "Cantu" },
          { dim: "pais", val: "França" },
        ],
        or_filters: [
          { dim: "produtor", val: "Cantu" },
          { dim: "produtor", val: "Catena" },
        ],
      },
      {
        action: "ranking",
        filters: [{ dim: "produtor", val: "Contri" }],
        or_filters: [{ dim: "produtor", val: "Contri" }],
      },
      "market_brasil_imports",
    );

    expect(merged.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "Contri" },
      { dim: "pais_origem", val: "França" },
      { dim: "rotulo", val: "Cantu" },
    ]));
    expect(merged.or_filters).toEqual([{ dim: "produtor", val: "Contri" }]);
  });

  it("clears incompatible inherited taxonomy while preserving scope and period", () => {
    const merged = mergeProgressiveMarketIntent(
      {
        action: "ranking",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        rank_by: "value",
        rank_metrics: ["value", "volume"],
        metric: "both",
        ano: 2025,
      },
      {
        action: "other",
        filters: [],
        metric: "volume",
      },
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      action: "other",
      metric: "volume",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      ano: 2025,
    });
    expect(merged.rank_by).toBeUndefined();
    expect(merged.rank_metrics).toBeUndefined();
  });
});

describe("Argentina export public ranking intent", () => {
  it.each([
    ["Quais os principais exportadores argentinos por market share?", "exportador"],
    ["¿Cuáles son los principales exportadores argentinos?", "exportador"],
    ["Who are the main Argentine exporters by market share?", "exportador"],
    ["Quels sont les principaux exportateurs argentins ?", "exportador"],
    ["Quali sono i principali esportatori argentini?", "exportador"],
    ["Quais os principais destinos?", "pais_destino"],
    ["Quais os principais destinos de vinho?", "pais_destino"],
    ["¿Cuáles son los principales destinos del vino argentino?", "pais_destino"],
    ["Quels sont les principaux pays de destination ?", "pais_destino"],
  ])("recognizes the supported ranking %s", (question, dimension) => {
    const intent = inferArgentinaExportPublicRankingIntent(question);
    expect(intent).toMatchObject({
      action: "ranking",
      dimension,
      dimensions: [dimension],
      filters: [],
      rank_by: "value",
      confidence: 1,
    });
    expect(inferArgentinaExportPublicRankingIntent(normalizeMarketQuestionTypos(question))).toMatchObject({
      dimension,
    });
  });

  it("does not typo-correct exporters into importers", () => {
    const question = "Quais os principais exportadores argentinos por market share?";
    expect(normalizeMarketQuestionTypos(question)).toBe(question);
    expect(inferArgentinaExportPublicRankingIntent(normalizeMarketQuestionTypos(question))).toMatchObject({
      dimension: "exportador",
    });
  });

  it("preserves validated filters and periods while replacing a poisoned old dimension", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "pais_destino",
      filters: [{ dim: "tipo", val: "WINE" }],
      rank_by: "volume",
      ano: 2025,
      top_n: 10,
    };
    const inferred = inferArgentinaExportPublicRankingIntent(
      "Quais os principais exportadores argentinos por market share?",
      previous,
    );
    expect(inferred).toMatchObject({
      dimension: "exportador",
      rank_by: "value",
      ano: 2025,
    });
    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "Quais os principais exportadores argentinos por market share?",
      "EXP_ARGENTINA",
    );
    expect(merged).toMatchObject({
      dimension: "exportador",
      filters: [{ dim: "tipo", val: "WINE" }],
      ano: 2025,
    });
    expect(validateMarketQueryIntent(merged, "EXP_ARGENTINA").status).toBe("ready");
  });

  it("leaves unsupported criteria and unsupported month requests for normal refusal", () => {
    expect(inferArgentinaExportPublicRankingIntent(
      "Quais os principais exportadores com distribuidores?",
    )).toBeNull();
    expect(inferArgentinaExportPublicRankingIntent(
      "Quais os principais destinos em março de 2026?",
    )).toBeNull();
    expect(validateMarketQueryIntent({
      action: "ranking",
      dimension: "exportador",
      filters: [{ dim: "distribuidor", val: "IMPORTADOR" }],
      rank_by: "value",
    }, "EXP_ARGENTINA").status).toBe("clarify");
    expect(validateMarketQueryIntent({
      action: "ranking",
      dimension: "pais_destino",
      filters: [],
      rank_by: "value",
      mes: 3,
      mes_fim: 3,
    }, "EXP_ARGENTINA").status).toBe("clarify");
  });
});

describe("aggregate metric intent routing", () => {
  it("does not treat named wineries' confidential totals as whole-market totals", () => {
    const question = "Qual é o volume e o valor de importações ao Brasil destes 4 vinícolas francesas desde 2024 : Château La Dominique, Chateau Clement Pichon, Chateau Fayat, Relais de la Dominique";
    expect(inferBrasilImportsNamedWineAbsoluteRefusal(question)).toContain("confidenciais");
    expect(inferBrasilImportsNamedWineAbsoluteRefusal(
      "qual é o volume e valor do Château La Dominique (bordeaux) importado no brasil em 2025?",
    )).toContain("confidenciais");
    expect(inferBrasilImportsNamedWineAbsoluteRefusal("Qual o valor FOB total dos vinhos franceses?")).toBeNull();
  });

  it("restricts the Bordeaux comparison to all four requested names, not a general Top 4", () => {
    const question = "qual é o ranking destes 4 vinhos nos bordeaux : Château La Dominique, Chateau Clement Pichon, Chateau Fayat, Relais de la Dominique";
    const names = extractBrasilImportsFourNamedWines(question);
    expect(names).toHaveLength(4);
    const raw = inferBrasilImportsFourNamedBordeauxIntent(question);
    expect(raw).toMatchObject({
      dimension: "rotulo", top_n: 4, rank_by: "value", clear_filters: true,
      filters: [{ dim: "pais_origem", val: "FRANÇA" }, { dim: "regiao", val: "BORDEAUX" },
        { dim: "descricao_ncm", val: "VINHOS" }],
      or_filters: names.map(val => ({ dim: "rotulo", val })),
    });
    const validation = validateMarketQueryIntent(raw, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status === "ready") {
      expect(buildValidatedToolArgsForEachDimension(validation.intent, "market_brasil_imports")).toHaveLength(4);
    }
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "descricao_ncm", rank_by: "value", ano: 2025, top_n: 15,
      filters: [{ dim: "distribuidor", val: "NO BRASIL" }],
    };
    const merged = mergeMarketQueryIntentWithPrevious(raw!, previous, question, "market_brasil_imports");
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, raw!, previous);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    expect(validateMarketQueryIntent(enforced.intent, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: { dimension: "rotulo", top_n: 4, or_filters: names.map(val => ({ dim: "rotulo", val })) },
    });
    expect(enforced.intent.filters?.some(filter => filter.dim === "distribuidor")).toBe(false);
    expect(inferBrasilImportsFourNamedBordeauxIntent(
      "qual é o ranking dos vinhos de bordeaux?",
    )).toBeNull();
  });

  it("orders only the requested labels by a common public share and never exposes totals", () => {
    const compared = formatFourNamedWineShares([
      { name: "A", total: 100 },
      { name: "B", total: 200 },
      { name: "C", total: 50 },
      { name: "D", total: 75 },
    ], 1000, "value");
    expect(compared.answer).toContain("1. B — 20.0%");
    expect(compared.answer).toContain("2. A — 10.0%");
    expect(compared.answer).toContain("3. D — 7.5%");
    expect(compared.answer).toContain("4. C — 5.0%");
    expect(compared.answer).not.toContain("1000");
    expect(allRequiredMarketBlocksHaveData(compared.blocks)).toBe(true);

    const partial = formatFourNamedWineShares([
      { name: "A", total: 100 },
      { name: "B", total: 0 },
      { name: "C", total: NaN },
      { name: "D", total: 50 },
    ], 1000, "volume");
    expect(partial.answer).toContain("NÃO ENCONTRADO NA BASE para: B, C");
    expect(partial.answer).toContain("não será cobrada");
    expect(allRequiredMarketBlocksHaveData(partial.blocks)).toBe(false);
  });

  it("treats Brasil as the destination of Bordeaux imports, not a conflicting origin", () => {
    for (const question of [
      "qual e o ranking do Château La Dominique nos vinhos de bordeaux importando no brasil?",
      "qual é o ranking do Château La Dominique nos vinhos de bordeaux importado no brasil em 2025?",
      "ranking dos 100 bordeaux mais importado ao brasil em 2025",
    ]) {
      const raw = inferBrasilImportsWineRegionRankingIntent(question);
      expect(raw?.action).toBe("ranking");
      expect(raw?.filters).toContainEqual({ dim: "pais_origem", val: "FRANÇA" });
      expect(raw?.filters).toContainEqual({ dim: "regiao", val: "BORDEAUX" });
    }
    expect(inferBrasilImportsPositionEntity(
      "qual é o ranking do Château La Dominique nos vinhos de bordeaux importado no brasil em 2025?",
    )).toBe("Château La Dominique");
    const positionQuestion = "qual é o ranking do Château La Dominique nos vinhos de bordeaux importado no brasil em 2025?";
    const positionRaw = inferBrasilImportsWineRegionRankingIntent(positionQuestion)!;
    const positionConstraints = captureBrasilImportsExplicitIntentConstraints(positionQuestion, positionRaw);
    const positionValidated = validateMarketQueryIntent(
      enforceBrasilImportsExplicitIntentConstraints(positionRaw, positionConstraints).intent,
      "market_brasil_imports",
    );
    expect(positionValidated).toMatchObject({
      status: "ready",
      intent: { ano: 2025, dimension: "rotulo",
        filters: [{ dim: "pais_origem", val: "FRANÇA" },
          { dim: "regiao", val: "BORDEAUX" }, { dim: "descricao_ncm", val: "VINHOS" }] },
    });
    expect(inferBrasilImportsWineRegionRankingIntent(
      "produtores de Bordeaux de origem italiana",
    )?.action).toBe("clarify");
    expect(inferBrasilImportsOversizedBordeauxRanking(
      "ranking dos 100 bordeaux mais importado ao brasil em 2025",
    )).toBeNull();
  });

  it("understands a pending plan's 2024 / 2025 / 2026 edit as all three years", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "rotulo", filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value", ano: 2024, top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      { action: "ranking", dimension: "rotulo", filters: [], confidence: 1, ambiguities: [], unsupported_filters: [] },
      previous, "periodo 2024 / 2025 / 2026", "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      ano: null, ano_inicio: 2024, ano_fim: 2026, comparison_years: [2024, 2025, 2026],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    });
  });

  it("keeps French wine labels with their volume as a label ranking, not a volume total", () => {
    const question = "Quais os rotulos de vinhos franceses e volumes respectivos?";
    expect(inferMarketAiAggregateMetricIntent(question, "market_brasil_imports")).toBeNull();
    const raw = inferBrasilImportsFrenchWineLabelsByVolumeIntent(question);
    expect(raw).toMatchObject({
      dimension: "rotulo", rank_by: "volume",
      filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "descricao_ncm", val: "VINHOS" }],
    });
    expect(raw?.single_value).not.toBe(true);
    expect(validateMarketQueryIntent(raw, "market_brasil_imports")).toMatchObject({
      status: "ready", intent: { dimension: "rotulo", rank_by: "volume" },
    });
  });

  it("keeps alternative producers separate and preserves the French wine scope", () => {
    const question = "QUAIS OS ROTULOS E VOLUME de vinhos de produtor CHATEAU LA DOMINIQUE ou GRUPO FAYAT";
    expect(inferMarketAiAggregateMetricIntent(question, "market_brasil_imports")).toBeNull();
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANCA" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "distribuidor", val: "NO BRASIL" },
      ],
      rank_by: "volume", top_n: 15,
    };
    const raw = inferBrasilImportsProducerAlternativesIntent(question, previous);
    expect(raw?.or_filters).toEqual([
      { dim: "produtor", val: "CHATEAU LA DOMINIQUE" },
      { dim: "produtor", val: "GRUPO FAYAT" },
    ]);
    const merged = mergeMarketQueryIntentWithPrevious(raw!, previous, question, "market_brasil_imports");
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, raw!, previous);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(validation.intent.filters).toEqual([
      { dim: "pais_origem", val: "FRANCA" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ]);
    expect(validation.intent.or_filters).toEqual(raw?.or_filters);
    expect(buildValidatedToolArgsForEachDimension(validation.intent, "market_brasil_imports"))
      .toMatchObject([
        { dimension: "rotulo", rank_by: "volume",
          filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "descricao_ncm", val: "VINHOS" },
            { dim: "produtor", val: "CHATEAU LA DOMINIQUE" }] },
        { dimension: "rotulo", rank_by: "volume",
          filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "descricao_ncm", val: "VINHOS" },
            { dim: "produtor", val: "GRUPO FAYAT" }] },
      ]);
  });

  it("clarifies an unnamed château's role instead of inventing distributor NO BRASIL", () => {
    expect(inferBrasilImportsAmbiguousNamedLabelsIntent(
      "Quais os rotulos do CHateau La Dominique (groupe Fayat) importados no Brasil?",
    )).toMatchObject({ action: "clarify" });
    expect(rejectBrasilImportsDestinationAsDistributor({
      action: "ranking", dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "NO BRASIL" }],
    }, "Quais os rótulos do Château La Dominique importados no Brasil?"))
      .toMatchObject({ action: "clarify" });
    expect(rejectBrasilImportsDestinationAsDistributor({
      action: "ranking", dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "CASA FLORA" }],
    }, "Quais os rótulos da Casa Flora importados no Brasil?"))
      .toMatchObject({ action: "ranking" });
  });

  it("turns a refused confidential label volume into a same-scope percentage share", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "produtor", rank_by: "volume", top_n: 15,
      filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "descricao_ncm", val: "VINHOS" }],
    };
    const question = "Qual a participação em % de Château La dominique";
    const history = [
      { role: "user" as const, content: "Qual o volume importador da França do rotulo Château La DOminique" },
      { role: "assistant" as const, content: "Totais absolutos, valores e volumes por empresas, marcas, rótulos, produtores ou distribuidores são confidenciais nesta base. Posso mostrar participação percentual." },
    ];
    const raw = inferBrasilImportsLabelShareAfterAbsoluteRefusal(question, history, previous);
    expect(raw).toMatchObject({
      action: "ranking", dimension: "rotulo", rank_by: "volume",
      single_value: true, direct_answer: "share",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "rotulo", val: "CHATEAU LA DOMINIQUE" },
      ],
    });
    const merged = mergeMarketQueryIntentWithPrevious(raw!, previous, question, "market_brasil_imports");
    expect(validateMarketQueryIntent(merged, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: { dimension: "rotulo", rank_by: "volume", single_value: true, direct_answer: "share" },
    });
    expect(inferBrasilImportsLabelShareAfterAbsoluteRefusal(
      "Qual a participação em % de outro rótulo", history, previous,
    )).toBeNull();
    expect(inferBrasilImportsLabelShareAfterAbsoluteRefusal(question, history, {
      ...previous,
      filters: [{ dim: "pais_origem", val: "ITALIA" }, { dim: "descricao_ncm", val: "VINHOS" }],
    })?.filters).toContainEqual({ dim: "pais_origem", val: "FRANÇA" });
    expect(inferBrasilImportsLabelShareAfterAbsoluteRefusal(question, [
      ...history,
      { role: "user", content: question },
      { role: "assistant", content: "Essa busca mistura o nome procurado com o tipo de informação solicitado." },
    ], previous)).toMatchObject({
      dimension: "rotulo", rank_by: "volume", direct_answer: "share",
    });
  });

  const priceSegmentationQuestion =
    "Por favor, mostre o Segmentação de Preço para a categoria Vinhos considerando Preço médio US$/C9L no período: Últimos 12 meses.";

  it("keeps a 12-month VINHOS price segmentation ranked by imported FOB value", () => {
    expect(inferMarketAiAggregateMetricIntent(priceSegmentationQuestion, "market_brasil_imports")).toBeNull();
    const raw = inferBrasilImportsPriceSegmentationIntent(priceSegmentationQuestion);
    expect(raw).toMatchObject({
      action: "ranking",
      dimension: "segmento",
      dimensions: ["segmento"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "value",
      rank_metrics: ["value"],
      rolling_months: 12,
      clear_filters: true,
    });
    expect(raw?.single_value).not.toBe(true);
    const merged = mergeMarketQueryIntentWithPrevious(raw!, null, priceSegmentationQuestion, "market_brasil_imports");
    const constraints = captureBrasilImportsExplicitIntentConstraints(priceSegmentationQuestion, raw!);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(validation.intent).toMatchObject({
      dimension: "segmento",
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "value",
      rolling_months: 12,
    });
    expect(validation.intent.single_value).not.toBe(true);
    expect(buildValidatedToolArgsForEachDimension(validation.intent, "market_brasil_imports")).toMatchObject([
      { dimension: "segmento", rank_by: "value", rolling_months: 12,
        filters: [{ dim: "descricao_ncm", val: "VINHOS" }] },
    ]);
    const confirmation = formatMarketIntentConfirmation(validation.intent, "pt-BR").answer;
    expect(confirmation).toContain("- Dimensões: segmento");
    expect(confirmation).toContain("- Métricas: valor FOB; preço médio US$/C9L");
    expect(confirmation).toContain("12 meses mais recentes");
    expect(confirmation).not.toContain("volume C9L");
  });

  it("does not carry an earlier mistaken volume total into a repeated segmentation question", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "descricao_ncm",
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "volume", rank_metrics: ["volume"], metric: "volume",
      single_value: true, rolling_months: 12, top_n: 1,
    };
    const raw = inferBrasilImportsPriceSegmentationIntent(priceSegmentationQuestion, previous);
    const merged = mergeMarketQueryIntentWithPrevious(raw!, previous, priceSegmentationQuestion, "market_brasil_imports");
    const validation = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(validation).toMatchObject({
      status: "ready",
      intent: {
        dimension: "segmento", rank_by: "value", rank_metrics: ["value"],
        filters: [{ dim: "descricao_ncm", val: "VINHOS" }], rolling_months: 12,
      },
    });
    if (validation.status === "ready") {
      expect(validation.intent.single_value).not.toBe(true);
      expect(validation.intent.metric).not.toBe("volume");
    }
    expect(inferBrasilImportsPriceSegmentationIntent(
      "Segmentação de preço dos vinhos do Chile nos últimos 12 meses",
    )).toBeNull();
  });

  it.each([
    ["Qual foi o valor e o volume de espumantes?", "ESPUMANTES"],
    ["Qual foi o volume e o valor da importação do Brasil em 2025?", undefined],
    ["qual o tamanho do mercado brasileiro em 2025?", undefined],
  ] as const)("creates a single exact-total plan: %s", (question, category) => {
    const intent = inferMarketAiAggregateMetricIntent(question, "market_brasil_imports");
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "descricao_ncm",
      single_value: true,
      metric: "both",
      top_n: 1,
    });
    expect(intent?.filters ?? []).toEqual(
      category ? [{ dim: "descricao_ncm", val: category }] : [],
    );
    expect(intent?.ano).toBe(question.includes("2025") ? 2025 : undefined);
  });

  it("owns explicit comparison years for market-wide growth", () => {
    expect(inferMarketAiAggregateMetricIntent(
      "qual o crescimento 2025 x 2024?",
      "market_brasil_imports",
    )).toMatchObject({
      dimension: "descricao_ncm",
      filters: [],
      single_value: true,
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
      clear_filters: true,
    });
  });

  it("keeps Argentina temporal requests aggregate-only", () => {
    expect(inferMarketAiAggregateMetricIntent(
      "Qual foi a exportação da Argentina YTD?",
      "EXP_ARGENTINA",
    )).toMatchObject({
      dimension: "tipo",
      filters: [],
      single_value: true,
    });
    expect(inferMarketAiAggregateMetricIntent(
      "Qual foi a exportação da Bodega X nos últimos 12 meses?",
      "EXP_ARGENTINA",
    )).toMatchObject({
      dimension: "tipo",
      filters: [{ dim: "exportador", val: "BODEGA X" }],
      single_value: true,
      rolling_months: 12,
    });
  });
});

describe("dedicated import actor semantics", () => {
  it("maps importer vocabulary only to importador and clears conflicting roles", () => {
    const intent = inferDedicatedImportActorRankingIntent(
      "Quais os principais importadores por volume em 2025?",
      "IMP_COLOMBIA",
    );
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "importador",
      dimensions: ["importador"],
      rank_by: "volume",
      ano: 2025,
      clear_filters: true,
    });
    expect(intent?.remove_filter_dimensions).toEqual(expect.arrayContaining([
      "importador", "fornecedor", "produtor", "exportador", "distribuidor",
    ]));
  });

  it("does not collapse an explicit producer or distributor request into importer", () => {
    expect(inferDedicatedImportActorRankingIntent(
      "Quais os principais produtores?",
      "IMP_COLOMBIA",
    )).toBeNull();
    expect(inferDedicatedImportActorRankingIntent(
      "Quais os principais distribuidores?",
      "IMP_COLOMBIA",
    )).toBeNull();
  });
});

describe("Brasil Importação current-turn scope invariants", () => {
  const previousTintoScope: ValidatedRankingIntent = {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [
      { dim: "tipo", val: "TINTO" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ],
    rank_by: "value",
    top_n: 10,
  };

  it("replaces stale color and preserves every explicitly requested dimension", () => {
    const question = "E o top 15 rótulos de vinho branco da França e os principais produtores dos últimos anos";
    const modelIntent: RawMarketQueryIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      top_n: 15,
    };
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      modelIntent,
      previousTintoScope,
    );
    expect(constraints).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo", "produtor"],
      top_n: 15,
    });
    expect(constraints.filters).toEqual(expect.arrayContaining([
      { dim: "tipo", val: "BRANCO" },
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "pais_origem", val: "FRANÇA" },
    ]));

    const merged = mergeMarketQueryIntentWithPrevious(
      modelIntent,
      previousTintoScope,
      question,
      "market_brasil_imports",
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    expect(enforced.intent.dimensions).toEqual(["rotulo", "produtor"]);
    expect(enforced.intent.filters).toEqual(expect.arrayContaining([
      { dim: "tipo", val: "BRANCO" },
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "pais_origem", val: "FRANÇA" },
    ]));
    expect(enforced.intent.filters).not.toContainEqual({ dim: "tipo", val: "TINTO" });
    expect(enforced.conflicts).toEqual(expect.arrayContaining([
      "explicit_constraint_changed:dimensions",
      "explicit_constraint_changed:filter:tipo",
    ]));

    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status === "ready") {
      expect(validation.intent.dimensions).toEqual(["rotulo", "produtor"]);
      expect(validation.intent.filters).toEqual(expect.arrayContaining([
        { dim: "tipo", val: "BRANCO" },
        { dim: "pais_origem", val: "FRANÇA" },
      ]));
    }
  });

  it.each([
    {
      question: "Top 20 produtores de vinho rosé do Chile e principais distribuidores",
      dimensions: ["produtor", "distribuidor"],
      color: "ROSE",
      country: "CHILE",
      topN: 20,
    },
    {
      question: "Ranking das marcas e países de origem dos vinhos brancos de Portugal",
      dimensions: ["rotulo", "pais_origem"],
      color: "BRANCO",
      country: "PORTUGAL",
      topN: undefined,
    },
  ])("captures reusable multi-scope constraints: $question", ({ question, dimensions, color, country, topN }) => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
      action: "ranking",
      filters: [],
    });
    expect(constraints.dimensions).toEqual(dimensions);
    expect(constraints.filters).toEqual(expect.arrayContaining([
      { dim: "tipo", val: color },
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "pais_origem", val: country },
    ]));
    expect(constraints.top_n).toBe(topN);
  });

  it("keeps a named producer as a filter instead of promoting it to a ranking dimension", () => {
    const question = "Top 10 rótulos do produtor Contri";
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [],
      rank_by: "value",
      top_n: 10,
    });
    expect(constraints.dimensions).toEqual(["rotulo"]);
    expect(constraints.filters).toContainEqual({ dim: "produtor", val: "CONTRI" });
  });

  it("restores and flags a named entity even when the model omitted its filter", () => {
    const question = "Quais são os principais distribuidores do produtor Contri?";
    const modelIntent: RawMarketQueryIntent = {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [],
      rank_by: "value",
      top_n: 10,
    };
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, modelIntent);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(modelIntent, constraints);
    expect(enforced.intent.dimensions).toEqual(["distribuidor"]);
    expect(enforced.intent.filters).toContainEqual({ dim: "produtor", val: "CONTRI" });
    expect(enforced.conflicts).toContain("explicit_constraint_changed:filter:produtor");
  });

  it("materializes the temporal target and effective years as the executed scope", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo", "produtor"],
      filters: [
        { dim: "tipo", val: "BRANCO" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const executed = materializeBrasilImportsTemporalExecutionIntent(
      previous,
      "Como evoluíram o valor FOB, volume C9L e preço médio nos últimos anos?",
      "tipo",
    );
    expect(executed).toMatchObject({
      dimension: "tipo",
      dimensions: ["tipo"],
      ano_inicio: 2024,
      ano_fim: 2026,
      metric: "both",
    });
    expect(executed.filters).toEqual(previous.filters);
  });

  it.each([
    ["Ranking por região", "regiao"],
    ["Evolução por país de origem", "pais_origem"],
    ["Top 1 produtor", "produtor"],
  ])("protects a singular dimension in an explicit ranking clause: %s", (question, dimension) => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
      action: "ranking",
      filters: [],
    });
    expect(constraints.dimension).toBe(dimension);
    expect(constraints.dimensions).toEqual([dimension]);
  });

  it.each([
    "Top 10 distribuidores da marca Vinhos de Portugal",
    "Principais distribuidores do produtor Branco Wines",
  ])("does not derive wine category or color from a commercial name: %s", question => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [],
    });
    expect(constraints.filters.some(filter => filter.dim === "descricao_ncm")).toBe(false);
    expect(constraints.filters.some(filter => filter.dim === "tipo")).toBe(false);
  });

  it("uses the prior question period when materializing a temporal continuation", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      rank_by: "value",
      top_n: 10,
    };
    const executed = materializeBrasilImportsTemporalExecutionIntent(
      previous,
      "E a evolução?",
      null,
      "Quais os principais produtores do Chile em 2025?",
    );
    expect(executed).toMatchObject({
      ano_inicio: 2025,
      ano_fim: 2025,
      dimensions: ["produtor"],
    });
  });

  it("clears stale comparison years when a temporal continuation changes the period", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      rank_by: "value",
      top_n: 10,
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
    };
    const executed = materializeBrasilImportsTemporalExecutionIntent(
      previous,
      "E a evolução em 2026?",
    );
    expect(executed).toMatchObject({ ano_inicio: 2026, ano_fim: 2026 });
    expect(executed.comparison_years).toBeUndefined();
  });

  it.each([
    ["Top 10 rótulos dos produtores Contri e Catena", "rotulo"],
    ["Principais distribuidores dos produtores Contri e Catena", "distribuidor"],
  ])("keeps plural named relationships as filters, not output dimensions: %s", (question, dimension) => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
      action: "ranking",
      filters: [],
    });
    expect(constraints.dimensions).toEqual([dimension]);
    expect(constraints.filters.some(filter => filter.dim === "produtor")).toBe(false);
    expect(constraints.or_filters).toEqual([
      { dim: "produtor", val: "CONTRI" },
      { dim: "produtor", val: "CATENA" },
    ]);
  });

  it("stops a plural entity list before a new ranked dimension", () => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      "Top rótulos dos produtores Contri e principais distribuidores",
      { action: "ranking", filters: [] },
    );
    expect(constraints.dimensions).toEqual(["rotulo", "distribuidor"]);
    expect(constraints.filters).toContainEqual({ dim: "produtor", val: "CONTRI" });
  });

  it("materializes a bounded multi-dimension plan for a complete country analysis", () => {
    expect(inferBrasilImportsCompleteCountryAnalysisIntent(
      "Faça uma análise completa da França nos últimos anos",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "regiao", "doc", "tipo", "distribuidor"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 5,
      clear_filters: true,
      clear_period: true,
    });
  });

  it.each([
    ["E de distribuidores?", "pt"],
    ["E dos importadores?", "pt"],
    ["And distributors?", "en"],
    ["Y los distribuidores?", "es"],
    ["Et les distributeurs ?", "fr"],
    ["E i distributori?", "it"],
  ])("does not inherit an exporter ranking for an unavailable Argentina trade role: %s", (question, lang) => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "exportador", dimensions: ["exportador"],
      filters: [{ dim: "pais_destino", val: "BRASIL" }],
      rank_by: "value", ano: 2025, top_n: 15,
    };
    const raw: RawMarketQueryIntent = {
      action: "ranking", dimension: "exportador", dimensions: ["exportador"],
      filters: [], rank_by: "value", confidence: 1, follow_up: true,
    };
    const inferred = inferDimensionOnlyRankingFollowUp(raw, question, "EXP_ARGENTINA");
    expect(inferred?.dimension).toBe("distribuidor");
    const merged = mergeMarketQueryIntentWithPrevious(raw, previous, question, "EXP_ARGENTINA");
    expect(merged.dimension).toBe("distribuidor");
    expect(merged.filters).toContainEqual({ dim: "pais_destino", val: "BRASIL" });
    expect(merged.ano).toBe(2025);
    const result = validateMarketQueryIntent(merged, "EXP_ARGENTINA", lang);
    expect(result.status).toBe("clarify");
    if (result.status === "clarify") expect(result.message).toMatch(/distrib/i);
  });

  it.each([
    ["E os distribuidores?", "distribuidor"],
    ["E por região e DOC?", "regiao"],
    ["Principais rótulos?", "rotulo"],
  ])("preserves prior value+volume through the real current-turn pipeline: %s", (question, dimension) => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 15,
    };
    const modelIntent: RawMarketQueryIntent = {
      action: "ranking",
      dimension,
      dimensions: question.includes("DOC") ? ["regiao", "doc"] : [dimension],
      filters: [],
      rank_by: "value",
      top_n: 15,
      confidence: 0.99,
      ambiguities: [],
      unsupported_filters: [],
      follow_up: true,
      clear_filters: false,
      clear_period: false,
    };
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      modelIntent,
      previous,
    );
    const merged = mergeMarketQueryIntentWithPrevious(
      modelIntent,
      previous,
      question,
      "market_brasil_imports",
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(preserveBrasilImportsFollowUpRankingMetrics(
      validation.intent,
      previous,
      constraints,
      question,
    )).toMatchObject({
      dimensions: question.includes("DOC") ? ["regiao", "doc"] : [dimension],
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2026,
    });
  });
});

describe("market conversation audit stage 3 signals", () => {
  const baseIntent: ValidatedRankingIntent = {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [],
    rank_by: "value",
    top_n: 10,
  };

  it("flags an explicit origin that is absent from the validated scope", () => {
    const findings = auditMarketAiConversation({
      intent: {
        ...baseIntent,
        filters: [{ dim: "pais_origem", val: "CHILE" }],
      },
      messages: [
        { role: "user", content: "Quais os principais produtores da França?" },
        { role: "assistant", content: "## Produtores\n1. Exemplo — 10%" },
      ],
    });
    expect(findings.some(item => item.code === "geographic_mismatch")).toBe(true);
  });

  it("flags unsupported dimensions instead of treating them as generic rankings", () => {
    const findings = auditMarketAiConversation({
      intent: { ...baseIntent, unsupported_dimensions: ["casta"] },
      messages: [
        { role: "user", content: "Quais são os principais rankings?" },
        { role: "assistant", content: "Não foi possível consultar essa dimensão." },
      ],
    });
    expect(findings.some(item => item.code === "unsupported_dimension")).toBe(true);
  });

  it("flags a requested metric missing from a structured answer", () => {
    const findings = auditMarketAiConversation({
      intent: { ...baseIntent, rank_metrics: ["value", "volume"] },
      messages: [
        { role: "user", content: "Compare por valor e volume." },
        { role: "assistant", content: "## Ranking\n1. Exemplo — volume: 10 C9L" },
      ],
    });
    expect(findings.some(item => item.code === "metric_mismatch")).toBe(true);
  });

  it("flags incomplete multi-dimensional and multi-year result blocks", () => {
    const findings = auditMarketAiConversation({
      intent: {
        ...baseIntent,
        dimensions: ["rotulo", "distribuidor"],
        comparison_years: [2024, 2025],
      },
      messages: [
        { role: "user", content: "Compare rótulos e distribuidores em 2024 e 2025." },
        { role: "assistant", content: "## Rótulos — 2024\n1. Exemplo — 10%" },
      ],
    });
    expect(findings.some(item => item.code === "missing_required_blocks")).toBe(true);
    expect(findings.some(item => item.code === "incomplete_years_or_dimensions")).toBe(true);
  });
});

describe("Brasil Importação direct public category totals", () => {
  it("keeps Espumantes as a filter instead of ranking every NCM", () => {
    const intent = inferBrasilImportsNcmRankingIntent(
      "Evolução do Mercado para a categoria Espumantes considerando Volume C9L e Valor FOB nos últimos 3 anos",
    );
    expect(intent).toMatchObject({
      dimension: "descricao_ncm",
      filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
      metric: "both",
      single_value: true,
      ano_inicio: 2024,
      ano_fim: 2026,
    });
  });

  it("builds a direct aggregate for a category value/volume question", () => {
    const intent = inferBrasilImportsSingleGeographyMetricIntent(
      "Qual foi o valor FOB e o volume de Espumantes em 2025?",
    );
    expect(intent).toMatchObject({
      single_value: true,
      metric: "both",
      filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
      ano: 2025,
    });
  });

  it("uses the physical plural NCM value without a year", () => {
    expect(inferBrasilImportsSingleGeographyMetricIntent(
      "Qual foi o valor e o volume de espumantes?",
    )).toMatchObject({
      single_value: true,
      metric: "both",
      filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
      follow_up: false,
      clear_filters: true,
    });
  });

  it("inherits the validated Espumantes filter on a metric-only follow-up", () => {
    expect(inferBrasilImportsSingleGeographyMetricIntent(
      "Qual foi o valor e o volume importado?",
      {
        action: "ranking",
        dimension: "descricao_ncm",
        filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
        rank_by: "value",
        top_n: 15,
      },
    )).toMatchObject({
      single_value: true,
      metric: "both",
      filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
      follow_up: true,
      clear_filters: false,
      clear_period: false,
    });
  });

  it("preserves Italy and requests both annual metrics for generic growth", () => {
    expect(inferBrasilImportsSingleGeographyMetricIntent(
      "crescimento dos ultimos anos da Italia",
    )).toMatchObject({
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      single_value: true,
      metric: "both",
    });
  });
});

describe("Brasil Importação label substring intent", () => {
  it("keeps Gran Reserva as a required part of every ranked label", () => {
    const raw = inferBrasilImportsLabelContainsRankingIntent(
      "quais os principais rótulos Gran Reserva do Chile?",
    );
    expect(raw).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "rotulo", val: "GRAN RESERVA", op: "contains" }],
      clear_filters: true,
    });
    expect(validateMarketQueryIntent(
      {
        ...raw!,
        filters: [
          ...(raw?.filters ?? []),
          { dim: "pais_origem", val: "CHILE" },
        ],
      },
      "market_brasil_imports",
    )).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        filters: [
          { dim: "rotulo", val: "GRAN RESERVA", op: "contains" },
          { dim: "pais_origem", val: "CHILE" },
        ],
      },
    });
  });
});

describe("Brasil Importação incomplete temporal follow-up", () => {
  it("repairs an omitted 'anos' and preserves the validated Rioja scope", () => {
    const question = "Faça uma analise dos últimos do volume e valor importado, junto com preço médio";
    const normalized = normalizeMarketQuestionTypos(question);
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "regiao", val: "RIOJA" },
        { dim: "pais_origem", val: "ESPANHA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    expect(normalized).toContain("dos últimos anos do volume");
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [], follow_up: true },
      previous,
      normalized,
    )).toBe(true);
  });
});

describe("Brasil Importação recent-session corrections", () => {
  it("repairs analytical typos without changing business entity names", () => {
    expect(normalizeMarketQuestionTypos(
      "Quais os pricipais paises de orrigem por market sher da Decanter?",
    )).toBe(
      "Quais os principais paises de origem por market share da Decanter?",
    );
    expect(normalizeMarketQuestionTypos(
      "Como evoluio o preso mediu dos vinhos da Fundação Eugénio de Almeida?",
    )).toBe(
      "Como evoluiu o preco medio dos vinhos da Fundação Eugénio de Almeida?",
    );
  });

  const contriScope: ValidatedRankingIntent = {
    action: "ranking",
    dimension: "distribuidor",
    dimensions: ["distribuidor"],
    filters: [{ dim: "rotulo", val: "CONTRI" }],
    rank_by: "value",
    top_n: 15,
  };

  it("keeps Contri as a producer filter in named business analysis", () => {
    expect(inferBrasilImportsNamedBusinessAnalysisIntent(
      "faça uma analise do produtor Contri em 2025 e 2026",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "produtor", val: "CONTRI" }],
      comparison_years: [2025, 2026],
    });
  });

  it("treats a detailed import-market exporter as a producer over time", () => {
    const intent = inferBrasilImportsNamedBusinessAnalysisIntent(
      "Detalhe o exportador Conha y toro nos últimos anos",
    );
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
      filters: [{ dim: "produtor", val: "CONHA Y TORO" }],
      comparison_years: [2024, 2025, 2026],
      top_n: 10,
    });
    expect(validateMarketQueryIntent(
      intent!,
      "market_brasil_imports",
    )).toMatchObject({
      status: "ready",
      intent: {
        dimension: "distribuidor",
        dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
        filters: [{ dim: "produtor", val: "CONHA Y TORO" }],
        comparison_years: [2024, 2025, 2026],
      },
    });
  });

  it("details a named importer through its suppliers and portfolio over time", () => {
    expect(inferBrasilImportsNamedBusinessAnalysisIntent(
      "Detalhe o importador VCT Brasil nos ultimos anos",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
      filters: [{ dim: "distribuidor", val: "VCT BRASIL" }],
      comparison_years: [2024, 2025, 2026],
      top_n: 10,
    });
  });

  it("preserves a composite importer, wine type, month and year request", () => {
    const raw = inferBrasilImportsNamedImporterActivityIntent(
      "O que a VCT Brasil importou de vinhos tintos em Março de 2026?",
    );
    expect(raw).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo", "produtor"],
      filters: [
        { dim: "distribuidor", val: "VCT BRASIL" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "TINTO" },
      ],
      ano: 2026,
      mes: 3,
      mes_fim: 3,
    });

    const validated = validateMarketQueryIntent(raw!, "market_brasil_imports", "pt");
    expect(validated.status).toBe("ready");
    if (validated.status !== "ready") return;
    expect(validateBrasilImportsPreQueryReceipt(
      "O que a VCT Brasil importou de vinhos tintos em Março de 2026?",
      validated.intent,
    )).toMatchObject({ ok: true, reasons: [] });
  });

  it("accepts a catalog-canonicalized importer with a trailing country name", () => {
    expect(validateBrasilImportsPreQueryReceipt(
      "O que a VCT Brasil importou de vinhos tintos em Março de 2026?",
      {
        action: "ranking",
        dimension: "produtor",
        dimensions: ["rotulo", "produtor"],
        filters: [
          { dim: "distribuidor", val: "VCT" },
          { dim: "descricao_ncm", val: "VINHOS" },
          { dim: "tipo", val: "TINTO" },
        ],
        rank_by: "value",
        ano: 2026,
        mes: 3,
        mes_fim: 3,
        top_n: 15,
      },
    )).toMatchObject({ ok: true, reasons: [] });
  });

  it("changes a short follow-up to a type ranking and removes the prior type filter", () => {
    const merged = mergeMarketQueryIntentWithPrevious(
      {
        action: "ranking",
        dimension: null,
        filters: [],
        rank_by: "value",
        confidence: 1,
        ambiguities: [],
        unsupported_filters: [],
        follow_up: true,
      },
      {
        action: "ranking",
        dimension: "rotulo",
        dimensions: ["rotulo", "produtor"],
        filters: [
          { dim: "distribuidor", val: "VCT" },
          { dim: "descricao_ncm", val: "VINHOS" },
          { dim: "tipo", val: "TINTO" },
        ],
        rank_by: "value",
        ano: 2026,
        mes: 3,
        mes_fim: 3,
        top_n: 15,
      },
      "E quais os tipos?",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      action: "ranking",
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [
        { dim: "distribuidor", val: "VCT" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      ano: 2026,
      mes: 3,
      mes_fim: 3,
    });
  });

  it("treats a named brand as producer when asking for its distributors", () => {
    expect(inferBrasilImportsNamedBusinessAnalysisIntent(
      "quais os distribuidores da marca Contri?",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "produtor", val: "CONTRI" }],
    });
  });

  it("scopes a complete Mistral analysis without a general distributor ranking", () => {
    expect(inferBrasilImportsNamedBusinessAnalysisIntent(
      "faça uma analise completa sobre as importações da Mistral",
    )).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "distribuidor", val: "MISTRAL" }],
    });
  });

  it("replaces a stale label role when the user explicitly says producer", () => {
    expect(mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: "distribuidor", filters: [{ dim: "rotulo", val: "CONTRI" }] }),
      contriScope,
      "filtrar contri como produtor",
      "market_brasil_imports",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "produtor", val: "CONTRI" }],
      clear_filters: true,
    });
  });

  it("treats 'apenas 2026' as a period-only continuation", () => {
    expect(mergeMarketQueryIntentWithPrevious(
      { action: "other", unsupported_filters: ["ano"] },
      { ...contriScope, filters: [{ dim: "produtor", val: "CONTRI" }], mes: 3, mes_fim: 6 },
      "apenas 2026",
      "market_brasil_imports",
    )).toMatchObject({
      action: "ranking",
      ano: 2026,
      mes: null,
      mes_fim: null,
      filters: [{ dim: "produtor", val: "CONTRI" }],
      unsupported_filters: [],
      clear_period: true,
    });
  });

  it("treats a month name as a period-only continuation", () => {
    expect(mergeMarketQueryIntentWithPrevious(
      { action: "other", unsupported_filters: ["mês"] },
      { ...contriScope, filters: [{ dim: "produtor", val: "CONTRI" }], ano: 2025 },
      "apenas maio",
      "market_brasil_imports",
    )).toMatchObject({
      action: "ranking",
      ano: 2025,
      mes: 5,
      mes_fim: 5,
      filters: [{ dim: "produtor", val: "CONTRI" }],
      unsupported_filters: [],
      clear_period: true,
    });
  });

  it("accepts a month and year together in a short continuation", () => {
    expect(mergeMarketQueryIntentWithPrevious(
      { action: "other" },
      { ...contriScope, filters: [{ dim: "produtor", val: "CONTRI" }], ano: 2025 },
      "somente setembro de 2026",
      "market_brasil_imports",
    )).toMatchObject({
      action: "ranking",
      ano: 2026,
      mes: 9,
      mes_fim: 9,
      filters: [{ dim: "produtor", val: "CONTRI" }],
    });
  });

  it("preserves explicit years as independent ranking blocks", () => {
    expect(mergeMarketQueryIntentWithPrevious(
      { action: "other" },
      { ...contriScope, filters: [{ dim: "produtor", val: "CONTRI" }] },
      "separar 2024, 2025 e 2026",
      "market_brasil_imports",
    )).toMatchObject({
      action: "ranking",
      comparison_years: [2024, 2025, 2026],
      filters: [{ dim: "produtor", val: "CONTRI" }],
    });
  });
});

describe("Brasil Importação double-check receipts", () => {
  const intent: ValidatedRankingIntent = {
    action: "ranking",
    dimension: "distribuidor",
    dimensions: ["distribuidor"],
    filters: [{ dim: "produtor", val: "CONTRI" }],
    rank_by: "value",
    ano_inicio: 2025,
    ano_fim: 2026,
    comparison_years: [2025, 2026],
    top_n: 15,
  };

  it("approves an intent that preserves the explicit entity and years", () => {
    expect(validateBrasilImportsPreQueryReceipt(
      "faça uma análise do produtor Contri nos anos 2025 e 2026",
      intent,
    )).toMatchObject({ ok: true, reasons: [] });
  });

  it("blocks execution when the explicit producer disappears", () => {
    expect(validateBrasilImportsPreQueryReceipt(
      "faça uma análise do produtor Contri nos anos 2025 e 2026",
      { ...intent, filters: [] },
    )).toMatchObject({
      ok: false,
      reasons: ["explicit_entity_missing:produtor:CONTRI"],
    });
  });

  it("requires France to remain an origin-country filter for supplier wording", () => {
    const franceIntent: ValidatedRankingIntent = {
      ...intent,
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    };
    expect(validateBrasilImportsPreQueryReceipt(
      "Qual a posição da França como fornecedor do Brasil e sua evolução?",
      franceIntent,
    )).toMatchObject({ ok: true, reasons: [] });
    expect(validateBrasilImportsPreQueryReceipt(
      "Qual a posição da França como fornecedor do Brasil e sua evolução?",
      { ...franceIntent, filters: [] },
    )).toMatchObject({
      ok: false,
      reasons: ["explicit_entity_missing:pais_origem:FRANÇA"],
    });
  });

  it("treats singular distributor-of-label wording as a relationship, not a distributor name", () => {
    const almavivaIntent: ValidatedRankingIntent = {
      ...intent,
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "rotulo", val: "ALMAVIVA" }],
      comparison_years: undefined,
      ano_inicio: undefined,
      ano_fim: undefined,
    };
    expect(validateBrasilImportsPreQueryReceipt(
      "Qual o distribuidor do rótulo Almaviva?",
      almavivaIntent,
    )).toMatchObject({
      ok: true,
      reasons: [],
      explicit_entities: [{ dim: "rotulo", val: "ALMAVIVA" }],
    });
    expect(validateBrasilImportsPreQueryReceipt(
      "Qual o distribuidor do rótulo Almaviva?",
      { ...almavivaIntent, filters: [] },
    )).toMatchObject({
      ok: false,
      reasons: ["explicit_entity_missing:rotulo:ALMAVIVA"],
    });
  });

  it("does not interpret the destination country as a producer", () => {
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Quais são os principais importadores do Brasil?",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [],
      clear_filters: true,
    });
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Quais são os principais importadores da Argentina?",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
    });
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Principais importadores com origem Argentina",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
    });
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Principais importadoras de vinho argentino no Brasil e preços médios",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
    });
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Quais os principais exportadores argentinos por market share?",
    )).toMatchObject({
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
    });
  });

  it("blocks execution when separated years collapse into one range", () => {
    expect(validateBrasilImportsPreQueryReceipt(
      "separar os anos 2025 e 2026",
      { ...intent, comparison_years: undefined },
    )).toMatchObject({
      ok: false,
      reasons: ["separate_years_not_preserved"],
    });
  });

  it("approves post-query execution only with every independent year block", () => {
    expect(validateBrasilImportsPostQueryReceipt(intent, {
      toolReturnedData: true,
      executedYears: [2025, 2026],
      answer: "## 2025\n1. A\n\n## 2026\n1. B",
    })).toMatchObject({ ok: true, reasons: [] });
  });

  it("approves comparative time-series year headings", () => {
    expect(validateBrasilImportsPostQueryReceipt(intent, {
      toolReturnedData: true,
      executedYears: [2025, 2026],
      answer: [
        "**Evolução anual por distribuidor (2025–2026):**",
        "**2025**:",
        "• A: 60.0% share",
        "**2026 (até Ago; parcial)**:",
        "• A: 55.0% share",
        "**Variação de market share entre os principais distribuidor:**",
        "• 2026 vs. 2025: perdas: A -5.0 p.p.",
      ].join("\n"),
    })).toMatchObject({ ok: true, reasons: [] });
  });

  it("approves a verified France evolution range without independent year calls", () => {
    expect(validateBrasilImportsPostQueryReceipt({
      ...intent,
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      comparison_years: undefined,
      ano_inicio: 2024,
      ano_fim: 2026,
    }, {
      toolReturnedData: true,
      answer: [
        "**2024**:",
        "• França: 14,0% share",
        "**2025**:",
        "• França: 15,0% share",
        "**2026 (até Ago; parcial)**:",
        "• França: 16,0% share",
      ].join("\n"),
    })).toMatchObject({ ok: true, reasons: [] });
  });

  it("does not require a year heading for a current snapshot with an implicit latest year", () => {
    expect(validateBrasilImportsPostQueryReceipt({
      ...intent,
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      comparison_years: undefined,
      ano_inicio: undefined,
      ano_fim: undefined,
      ano: 2026,
    }, {
      toolReturnedData: true,
      answer: "## 1. pais_origem\nFRANÇA — 15,4% do faturamento (valor FOB)",
    })).toMatchObject({ ok: true, reasons: [] });
  });

  it("blocks charging when a year block is absent or an error is mixed in", () => {
    const receipt = validateBrasilImportsPostQueryReceipt(intent, {
      toolReturnedData: true,
      executedYears: [2025],
      answer: "FILTRO NÃO SUPORTADO: ano\n\n## 2025\n1. A",
    });
    expect(receipt.ok).toBe(false);
    expect(receipt.reasons).toEqual(expect.arrayContaining([
      "error_mixed_with_answer",
      "year_block_missing:2026",
      "year_heading_missing:2026",
    ]));
  });

  it("requires every requested dimension block before a compound result can be charged", () => {
    const compoundIntent: ValidatedRankingIntent = {
      ...intent,
      dimension: "rotulo",
      dimensions: ["rotulo", "distribuidor"],
      comparison_years: undefined,
      ano_inicio: 2024,
      ano_fim: 2026,
    };
    const incomplete = validateBrasilImportsPostQueryReceipt(compoundIntent, {
      toolReturnedData: true,
      executedYears: [2024, 2025, 2026],
      answer: [
        "## rotulo",
        "**2024**:\n• A",
        "**2025**:\n• B",
        "**2026**:\n• C",
      ].join("\n"),
    });
    expect(incomplete.ok).toBe(false);
    expect(incomplete.reasons).toContain("dimension_block_missing:distribuidor");

    const complete = validateBrasilImportsPostQueryReceipt(compoundIntent, {
      toolReturnedData: true,
      executedYears: [2024, 2025, 2026],
      answer: [
        "## rotulo",
        "**2024**:\n• A",
        "**2025**:\n• B",
        "**2026**:\n• C",
        "## distribuidor",
        "**2024**:\n• D",
        "**2025**:\n• E",
        "**2026**:\n• F",
      ].join("\n"),
    });
    expect(complete).toMatchObject({ ok: true, reasons: [] });
  });
});

describe("periodic Market AI conversation audit", () => {
  it("signals missing entities, ignored years and a broad ranking", () => {
    const cases = auditMarketAiConversation({
      messages: [
        { role: "user", content: "analise o produtor Contri em 2026" },
        { role: "assistant", content: "## Ranking\n1. OUTRO PRODUTOR" },
      ],
    });
    expect(cases.map(item => item.code)).toEqual(expect.arrayContaining([
      "explicit_entity_absent",
      "explicit_year_ignored",
      "specific_query_became_general",
    ]));
  });

  it("signals errors mixed with data and duplicate blocks", () => {
    const cases = auditMarketAiConversation({
      messages: [
        { role: "user", content: "separar 2025 e 2026" },
        { role: "assistant", content: "FILTRO NÃO SUPORTADO: ano\n## 2025\n1. A\n## 2025\n1. B\n## 2026\n1. C" },
      ],
    });
    expect(cases.map(item => item.code)).toEqual(expect.arrayContaining([
      "error_mixed_with_data",
      "duplicate_blocks",
    ]));
  });

  it("signals repeated corrections and charges without approved receipts", () => {
    const cases = auditMarketAiConversation({
      messages: [
        { role: "user", content: "filtrar Contri como produtor" },
        { role: "assistant", content: "ok" },
        { role: "user", content: "filtrar o produtor Contri" },
        { role: "assistant", content: "ok" },
      ],
      receipts: [{
        created_at: "2026-09-05T12:00:00.000Z",
        question: "teste",
        pre_ok: true,
        post_ok: false,
        charged: false,
        reasons: ["no_verified_data"],
      }],
      usageCount: 1,
    });
    expect(cases.map(item => item.code)).toEqual(expect.arrayContaining([
      "repeated_corrections",
      "charge_without_approved_receipt",
    ]));
  });

  it("signals a charge when no validation receipt exists", () => {
    expect(auditMarketAiConversation({
      messages: [],
      receipts: [],
      usageCount: 1,
    })).toContainEqual(expect.objectContaining({
      code: "charge_without_approved_receipt",
      severity: "critical",
    }));
  });
});
import { BASE_PROFILE } from "../lib/marketAiBaseInfo.js";
import { FILTERED_RPC_DIMENSIONS } from "../lib/marketAiRouter.js";

const ranking = (overrides: Partial<RawMarketQueryIntent> = {}): RawMarketQueryIntent => ({
  action: "ranking",
  dimension: "rotulo",
  filters: [],
  rank_by: "value",
  ano: null,
  mes: null,
  mes_fim: null,
  top_n: 10,
  confidence: 0.98,
  ambiguities: [],
  unsupported_filters: [],
  clarification: null,
  follow_up: false,
  clear_filters: false,
  clear_period: false,
  remove_filter_dimensions: [],
  ...overrides,
});

describe("validateMarketQueryIntent", () => {
  it("treats região e DOC as two evolution dimensions and restores the commercial scope", () => {
    const repaired = repairBrasilImportsRegionAndDocEvolutionIntent(
      ranking({
        dimension: "regiao",
        dimensions: ["regiao"],
        filters: [
          { dim: "regiao", val: "E DOC" },
          { dim: "pais_origem", val: "ITALIA" },
        ],
      }),
      "Qual a evolução de 2024 x 2025 e 2025 x 2026 das importações da região e doc da italia do importador zona sul",
    );
    expect(repaired).toMatchObject({
      dimension: "regiao",
      dimensions: ["regiao", "doc"],
      filters: [
        { dim: "pais_origem", val: "ITALIA" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
      clear_filters: true,
    });
    expect(repaired.filters).not.toContainEqual({ dim: "regiao", val: "E DOC" });
  });
  it("treats região e DOC as two ranking dimensions outside temporal questions", () => {
    const repaired = repairBrasilImportsRegionAndDocEvolutionIntent(
      ranking({
        dimension: "doc",
        dimensions: ["doc"],
        filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
      }),
      "Quais as principais regiões e DOC de Portugal?",
    );
    expect(repaired).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao", "doc"],
      filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
    });
  });
  it("routes a Zona Sul DOC evolution to DOC rather than labels", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "Qual a evolução de 2024 x 2025 e 2025 x 2026 das importações de doc da italia do importador zona sul",
    )).toMatchObject({
      dimension: "doc",
      dimensions: ["doc"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
      ],
    });
  });
  it("preserves either accented or unaccented entity spelling for database-side canonical matching", () => {
    expect(normalizeMarketFilterForTable("EXP_ARGENTINA", "exportador", "  Bódéga Álvarez  "))
      .toEqual({ dim: "exportador", val: "Bódéga Álvarez" });
    expect(normalizeMarketFilterForTable("IMP_COLOMBIA", "importador", "Bodega Alvarez"))
      .toEqual({ dim: "importador", val: "Bodega Alvarez" });
  });

  it.each(["ARGENTINA", "CHILE", "URUGUAI", "BRASIL", "COLÔMBIA"])(
    "allows grape analysis for South American origin %s",
    country => {
      expect(validateMarketQueryIntent(ranking({
        dimension: "uva",
        dimensions: ["uva"],
        filters: [{ dim: "pais_origem", val: country }],
      }), "market_brasil_imports")).toMatchObject({
        status: "ready",
        intent: { dimension: "uva" },
      });
    },
  );

  it.each(["FRANÇA", "ITÁLIA", "PORTUGAL", "ESPANHA", "ALEMANHA"])(
    "rejects grape analysis for European origin %s",
    country => {
      expect(validateMarketQueryIntent(ranking({
        dimension: "uva",
        dimensions: ["uva"],
        filters: [{ dim: "pais_origem", val: country }],
      }), "market_brasil_imports")).toMatchObject({ status: "clarify" });
    },
  );

  it.each(["regiao", "doc"] as const)(
    "rejects %s analysis for South American origins",
    dimension => {
      expect(validateMarketQueryIntent(ranking({
        dimension,
        dimensions: [dimension],
        filters: [{ dim: "pais_origem", val: "CHILE" }],
      }), "market_brasil_imports")).toMatchObject({ status: "clarify" });
    },
  );

  it.each(["regiao", "doc"] as const)(
    "allows %s analysis for European origins",
    dimension => {
      expect(validateMarketQueryIntent(ranking({
        dimension,
        dimensions: [dimension],
        filters: [{ dim: "pais_origem", val: "ITÁLIA" }],
      }), "market_brasil_imports")).toMatchObject({
        status: "ready",
        intent: { dimension },
      });
    },
  );

  it("applies grape/region availability to continent-wide scopes", () => {
    expect(validateMarketQueryIntent(ranking({
      dimension: "uva",
      dimensions: ["uva"],
      filters: [{ dim: "continente", val: "América do Sul" }],
    }), "market_brasil_imports")).toMatchObject({ status: "ready" });
    expect(validateMarketQueryIntent(ranking({
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "continente", val: "América do Sul" }],
    }), "market_brasil_imports")).toMatchObject({ status: "clarify" });
    expect(validateMarketQueryIntent(ranking({
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "continente", val: "Europa" }],
    }), "market_brasil_imports")).toMatchObject({ status: "ready" });
    expect(validateMarketQueryIntent(ranking({
      dimension: "uva",
      dimensions: ["uva"],
      filters: [{ dim: "continente", val: "Europa" }],
    }), "market_brasil_imports")).toMatchObject({ status: "clarify" });
  });

  it("matches the common plural spelling of an Argentine bodega to the stored exporter name", () => {
    expect(normalizeMarketFilterForTable("EXP_ARGENTINA", "exportador", "BODEGAS NORTON"))
      .toEqual({ dim: "exportador", val: "BODEGA NORTON" });
  });

  it("ranks only importers when the user asks for top wine companies", () => {
    expect(inferBrasilImportsCompanyRankingIntent(
      "top 5 empresas de vinho francês que mais importaram pro brasil em 2025 e share de cada uma",
    )).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      ano: 2025,
      top_n: 5,
      rank_by: "value",
      clear_filters: true,
    });
  });

  it("understands a short importer-of-company relationship", () => {
    expect(inferBrasilImportsEntityRelationshipIntent("Importadores de Vinoterra")).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "produtor", val: "VINOTERRA" }],
      clear_filters: true,
      follow_up: false,
    });
  });

  it("keeps 'tem' outside the Zona Sul distributor name", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "Quais vinhos italianos o importador Zona Sul tem?",
    )).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
  });

  it("understands imports made pelo Zona Sul", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "quais as importações de vinhos italianos pelo Zona Sul?",
    )).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
  });

  it("treats 'Zona Sul é distribuidor' as a conversational correction", () => {
    expect(inferBrasilImportsZonaSulFollowUpIntent(
      "Zona Sul é distribuidor",
    )).toMatchObject({
      action: "ranking",
      dimension: null,
      filters: [{ dim: "distribuidor", val: "ZONA SUL" }],
      follow_up: true,
      clear_filters: false,
    });
  });

  it.each([
    "Qual a evolução?",
    "qual o crescimento nos últimos anos",
    "E a evolução?",
    "Variação nos últimos anos",
  ])("recognizes a contextless temporal question: %s", question => {
    expect(isBrasilImportsContextlessTemporalQuestion(question)).toBe(true);
  });

  it.each([
    "Zona Sul é distribuidor",
    "Não, Cantu é o importador",
    "Vinoterra é produtor",
    "Chilano é o rótulo",
    "filtrar Contri como produtor",
    "filtrar o produtor Contri",
  ])("recognizes a free entity-dimension correction: %s", question => {
    expect(isBrasilImportsFreeContextCorrection(question)).toBe(true);
  });

  it("resolves one named distributor in a producer relationship", () => {
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Quais vinícolas chilenas trabalham com Cantu em 2024 por volume?",
    )).toMatchObject({
      dimension: "produtor",
      filters: [{ dim: "distribuidor", val: "CANTU" }],
      ano: 2024,
      rank_by: "volume",
      clear_filters: true,
    });
  });

  it("does not turn a country-qualified grape into a distributor after 'trabalham com'", () => {
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Quais produtores trabalham com Cabernet Sauvignon do Chile?",
    )).toBeNull();
  });

  it("ranks only exporters when exporter companies are explicit", () => {
    expect(inferBrasilImportsCompanyRankingIntent(
      "top 5 empresas exportadoras de vinho francês em 2025",
    )).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      ano: 2025,
      top_n: 5,
    });
  });

  it("keeps importer companies on the importer dimension", () => {
    expect(inferBrasilImportsCompanyRankingIntent(
      "top 5 empresas importadoras de vinho francês em 2025",
    )).toMatchObject({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      ano: 2025,
      top_n: 5,
    });
  });

  it("splits every requested distributor across slashes, commas, and the final conjunction", () => {
    const question = "Quais vinícolas chilenas trabalham com World Wine/La Pastina, Casaflora/Porto a Porto, Cantu, Grand Cru, Zaffari e Angeloni em 2024 por volume?";

    expect(extractBrasilImportsDistributorNames(question)).toEqual([
      "World Wine",
      "La Pastina",
      "Casaflora",
      "Porto a Porto",
      "Cantu",
      "Grand Cru",
      "Zaffari",
      "Angeloni",
    ]);

    const inferred = inferBrasilImportsMultipleDistributorRankingIntent(question);
    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      or_filters: [
        { dim: "distribuidor", val: "World Wine" },
        { dim: "distribuidor", val: "La Pastina" },
        { dim: "distribuidor", val: "Casaflora" },
        { dim: "distribuidor", val: "Porto a Porto" },
        { dim: "distribuidor", val: "Cantu" },
        { dim: "distribuidor", val: "Grand Cru" },
        { dim: "distribuidor", val: "Zaffari" },
        { dim: "distribuidor", val: "Angeloni" },
      ],
      rank_by: "volume",
      ano: 2024,
    });
  });

  it("clarifies confidential absolute totals instead of replacing them with distributor rankings", () => {
    const result = inferBrasilImportsMultipleDistributorRankingIntent(
      "Qual volume C9L e faturamento FOB US$ no acumulado de 2026 das vinícolas chilenas que trabalham com: World Wine/La Pastina, Casaflora/Porto a Porto, Cantu, Grand Cru, Zaffari e Angeloni?",
    );

    expect(result).toMatchObject({
      action: "clarify",
      clear_filters: true,
      follow_up: false,
    });
    expect(result?.clarification).toMatch(/totais absolutos.*confidenciais/i);
    expect(result?.clarification).toMatch(/participação percentual/i);
    expect(result?.or_filters).toBeUndefined();
  });

  it.each([
    ["en", "Which Chilean wineries work with World Wine/La Pastina, Cantu and Angeloni in 2024 by volume?"],
    ["es", "¿Qué bodegas chilenas trabajan con World Wine/La Pastina, Cantu y Angeloni en 2024 por volumen?"],
    ["fr", "Quelles vinicoles chiliennes travaillent avec World Wine/La Pastina, Cantu et Angeloni en 2024 par volume ?"],
    ["it", "Quali cantine cilene lavorano con World Wine/La Pastina, Cantu e Angeloni nel 2024 per volume?"],
  ])("keeps the requested volume metric in %s multi-distributor queries", (_lang, question) => {
    const inferred = inferBrasilImportsMultipleDistributorRankingIntent(question);
    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      ano: 2024,
      rank_by: "volume",
      or_filters: [
        { dim: "distribuidor", val: "World Wine" },
        { dim: "distribuidor", val: "La Pastina" },
        { dim: "distribuidor", val: "Cantu" },
        { dim: "distribuidor", val: "Angeloni" },
      ],
    });
  });

  it("builds one OR query per distributor while preserving country, period, and metric", () => {
    const raw = {
      ...inferBrasilImportsMultipleDistributorRankingIntent(
        "Vinícolas chilenas que trabalham com World Wine/La Pastina, Cantu e Angeloni em 2024 por volume",
      )!,
      filters: [{ dim: "pais_origem", val: "CHILE" }],
    };
    const validation = validateMarketQueryIntent(raw, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;

    const calls = buildValidatedToolArgsForEachDimension(
      validation.intent,
      "market_brasil_imports",
    );
    expect(calls).toHaveLength(4);
    expect(calls.map(call => call.filters)).toEqual([
      [{ dim: "pais_origem", val: "CHILE" }, { dim: "distribuidor", val: "World Wine" }],
      [{ dim: "pais_origem", val: "CHILE" }, { dim: "distribuidor", val: "La Pastina" }],
      [{ dim: "pais_origem", val: "CHILE" }, { dim: "distribuidor", val: "Cantu" }],
      [{ dim: "pais_origem", val: "CHILE" }, { dim: "distribuidor", val: "Angeloni" }],
    ]);
    expect(calls.every(call =>
      call.dimension === "produtor"
      && call.ano === 2024
      && call.rank_by === "volume"
      && (call.filters as Array<{ dim: string }>).filter(filter => filter.dim === "distribuidor").length === 1
    )).toBe(true);
  });

  it("builds value and volume rankings independently for every distributor", () => {
    const validation = validateMarketQueryIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      or_filters: [
        { dim: "distribuidor", val: "World Wine" },
        { dim: "distribuidor", val: "Cantu" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      ano: 2026,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    }, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;

    const calls = buildValidatedToolArgsForEachDimension(
      validation.intent,
      "market_brasil_imports",
    );
    expect(calls.map(call => ({
      distributor: (call.filters as Array<{ dim: string; val: string }>)
        .find(filter => filter.dim === "distribuidor")?.val,
      rankBy: call.rank_by,
      year: call.ano,
    }))).toEqual([
      { distributor: "World Wine", rankBy: "value", year: 2026 },
      { distributor: "World Wine", rankBy: "volume", year: 2026 },
      { distributor: "Cantu", rankBy: "value", year: 2026 },
      { distributor: "Cantu", rankBy: "volume", year: 2026 },
    ]);
  });

  it("keeps all distributor OR branches when a follow-up changes only the period", () => {
    const initial = validateMarketQueryIntent({
      ...inferBrasilImportsMultipleDistributorRankingIntent(
        "Vinícolas chilenas que trabalham com World Wine/La Pastina, Cantu e Angeloni por volume",
      )!,
      filters: [{ dim: "pais_origem", val: "CHILE" }],
    }, "market_brasil_imports");
    expect(initial.status).toBe("ready");
    if (initial.status !== "ready") return;

    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: null, dimensions: [], ano: 2025, filters: [], follow_up: true }),
      initial.intent,
      "E em 2025?",
      "market_brasil_imports",
    );
    const followUp = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(followUp).toMatchObject({
      status: "ready",
      intent: {
        ano: 2025,
        rank_by: "volume",
        filters: [{ dim: "pais_origem", val: "CHILE" }],
        or_filters: initial.intent.or_filters,
      },
    });
  });

  it("replaces a prior single distributor with a newly requested OR scope", () => {
    const previousWithOneDistributor: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "pais_origem", val: "CHILE" },
        { dim: "distribuidor", val: "Distribuidor Antigo" },
      ],
      rank_by: "value",
      ano: 2023,
      top_n: 10,
    };
    const raw = {
      ...inferBrasilImportsMultipleDistributorRankingIntent(
        "Quais vinícolas chilenas são distribuídas por Cantu, Grand Cru e Angeloni em 2024?",
      )!,
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      clear_filters: false,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      raw,
      previousWithOneDistributor,
      "Quais vinícolas chilenas são distribuídas por Cantu, Grand Cru e Angeloni em 2024?",
      "market_brasil_imports",
    );

    expect(merged.clear_filters).toBe(true);
    expect(merged.filters).toEqual([{ dim: "pais_origem", val: "CHILE" }]);
    expect(merged.or_filters).toEqual([
      { dim: "distribuidor", val: "Cantu" },
      { dim: "distribuidor", val: "Grand Cru" },
      { dim: "distribuidor", val: "Angeloni" },
    ]);
    expect(validateMarketQueryIntent(merged, "market_brasil_imports").status).toBe("ready");
  });

  it("treats the volume imported from Marche in Italy as one filtered aggregate", () => {
    const question = "volume de vinhos importados da regiao de marche na italia";
    const inferred = inferBrasilImportsSingleGeographyMetricIntent(question);
    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      rank_by: "volume",
      top_n: 1,
      single_value: true,
      filters: [
        { dim: "regiao", val: "MARCHE" },
        { dim: "pais_origem", val: "ITALIA" },
      ],
    });
    const enriched = enforceBrasilImportsWineCategoryAndColorIntent(inferred!, question);
    expect(enriched).toMatchObject({
      metric: "volume",
      unsupported_filters: [],
      filters: [
        { dim: "regiao", val: "MARCHE" },
        { dim: "pais_origem", val: "ITALIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
    expect(validateMarketQueryIntent(enriched, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "regiao",
        rank_by: "volume",
        top_n: 1,
        single_value: true,
        metric: "volume",
        unsupported_dimensions: undefined,
        filters: [
          { dim: "regiao", val: "MARCHE" },
          { dim: "pais_origem", val: "ITALIA" },
          { dim: "descricao_ncm", val: "VINHOS" },
        ],
      },
    });
  });

  it("treats Chilano as a Brasil Imports consumer label, not Chile", () => {
    const question = "Qual o distribuidor da marca Chilano?";
    const intent = inferBrasilImportsKnownLabelDistributorIntent(question);
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      filters: [{ dim: "rotulo", val: "CHILANO" }],
      clear_filters: true,
    });
    expect(enforceBrasilImportsBrandRankingIntent(intent!, question).dimension).toBe("distribuidor");
  });

  it("returns one direct distributor for singular wording and keeps plural wording as a ranking", () => {
    const singular = inferBrasilImportsKnownLabelDistributorIntent(
      "Qual o distribuidor do rótulo Almaviva?",
    );
    const plural = inferBrasilImportsKnownLabelDistributorIntent(
      "Quais os distribuidores do rótulo Almaviva?",
    );
    expect(singular).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "rotulo", val: "ALMAVIVA" }],
      top_n: 1,
      single_value: true,
      direct_answer: "first_match",
    });
    expect(plural).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "rotulo", val: "ALMAVIVA" }],
      top_n: 15,
    });
    expect(plural?.single_value).toBeFalsy();
    expect(plural?.direct_answer).toBeUndefined();
  });

  it("turns a concrete singular share into a direct answer without changing plural rankings", () => {
    const franceIntent: RawMarketQueryIntent = {
      action: "ranking",
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      top_n: 15,
    };
    expect(enforceBrasilImportsDirectAnswerIntent(
      franceIntent,
      "Qual o share da França?",
    )).toMatchObject({
      top_n: 1,
      single_value: true,
      direct_answer: "share",
    });
    expect(enforceBrasilImportsDirectAnswerIntent(
      franceIntent,
      "Quais os principais países por share?",
    )).toMatchObject({
      top_n: 15,
      single_value: false,
    });
  });

  it("keeps permitted rankings of Chilean wineries scoped to Chile", () => {
    const inferred = inferBrasilImportsChileanProducerRankingIntent(
      "Traga as informações liberadas das principais 10 vinícolas chilenas",
    );
    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      top_n: 10,
      clear_filters: true,
    });
    expect(validateMarketQueryIntent(inferred, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "produtor",
        filters: [{ dim: "pais_origem", val: "CHILE" }],
        top_n: 10,
      },
    });
  });

  it("does not treat a prospecting client as an imported producer filter", () => {
    const question = "Quais os melhores importadores de vinhos no mercado brasileiro para apresentar para o produtor italiano Velenosi, que produz vinhos em Marche e Abruzzo. O ideal são importadoras de médio porte, com penetração nos principais mercados do Brasil, principalmente São Paulo, e volume de compra relevante";
    const inferred = inferBrasilImportsPartnerProspectingIntent(question);

    expect(inferred).toMatchObject({
      action: "clarify",
      clear_filters: true,
      follow_up: false,
    });
    expect(inferred?.clarification).toContain("origem Itália e regiões Marche ou Abruzzo");
    expect(inferred?.clarification).toContain("faça uma nova consulta");
    expect(inferred?.clarification).toContain("Velenosi é o produtor prospectado");
    expect(inferred?.filters).toBeUndefined();
  });

  it("clarifies Chilean producer growth instead of returning a point-in-time ranking", () => {
    const result = inferBrasilImportsChileanProducerRankingIntent(
      "Qual o crescimento em volume ou faturamento das top 10 vinícolas chilenas presentes no Brasil?",
    );
    expect(result).toMatchObject({
      action: "clarify",
      clear_filters: true,
      follow_up: false,
    });
    expect(result?.clarification).toMatch(/crescimento absoluto.*confidencial/i);
    expect(result?.clarification).toMatch(/evolução da participação percentual/i);
    expect(result?.clarification).toMatch(/período de comparação/i);
  });

  it.each([
    ["Qual o distribuidor da marca Chilano?", "distribuidor", "rotulo", "CHILANO"],
    ["Qual é a origem do produtor: ZENITH?", "pais_origem", "produtor", "ZENITH"],
    ["Quem produz o rótulo Catena Alta?", "produtor", "rotulo", "CATENA ALTA"],
    ["Qual o produtor da marca Chilano?", "produtor", "rotulo", "CHILANO"],
    ["Quem é o fabricante do vinho Catena Alta?", "produtor", "rotulo", "CATENA ALTA"],
    ["Quais rótulos do produtor Bodega Norton?", "rotulo", "produtor", "BODEGA NORTON"],
    ["Quais rótulos da marca Catena Zapata?", "rotulo", "produtor", "CATENA ZAPATA"],
    ["Quais rótulos do distribuidor Cantu?", "rotulo", "distribuidor", "CANTU"],
    ["Quais produtores o distribuidor Cantu representa?", "produtor", "distribuidor", "CANTU"],
    ["Qual a origem dos vinhos do distribuidor World Wine?", "pais_origem", "distribuidor", "WORLD WINE"],
    ["Quais os importadores da Concha y Toro?", "distribuidor", "produtor", "CONCHA Y TORO"],
  ])("reads a generic entity relationship from the database: %s", (question, target, source, value) => {
    expect(inferBrasilImportsEntityRelationshipIntent(question)).toMatchObject({
      action: "ranking",
      dimension: target,
      dimensions: [target],
      filters: [{ dim: source, val: value }],
      clear_filters: true,
    });
  });

  it("keeps a validated label role and geography when asking for its importer", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "doc",
      dimensions: ["doc"],
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "regiao", val: "TOSCANA" },
        { dim: "rotulo", val: "TIGNANELLO" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Qual o importador de Tignanello",
      previous,
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "regiao", val: "TOSCANA" },
        { dim: "rotulo", val: "TIGNANELLO" },
      ],
      follow_up: true,
      clear_filters: false,
    });
  });

  it("removes a circular producer filter when a follow-up asks for the principal producers", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "distribuidor",
      filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
      rank_by: "value",
      top_n: 15,
    };
    const inferred = inferBrasilImportsEntityRelationshipIntent(
      "quais os principais produtores?",
      previous,
    );
    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "quais os principais produtores?",
      "market_brasil_imports",
    );

    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      remove_filter_dimensions: ["produtor"],
    });
    expect(merged.filters).toEqual([]);
    expect(validateMarketQueryIntent(merged, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: { dimension: "produtor" },
    });
  });

  it("uses the validated producer as the subject of a short distributor follow-up", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "produtor", val: "ZENITH" }],
      rank_by: "value",
      ano: 2025,
      top_n: 10,
    };
    const inferred = inferBrasilImportsEntityRelationshipIntent("E qual é o distribuidor?", previous);
    expect(inferred).toMatchObject({
      dimension: "distribuidor",
      filters: [],
      follow_up: true,
      ano: 2025,
      remove_filter_dimensions: ["distribuidor"],
    });
    expect(validateMarketQueryIntent(
      mergeMarketQueryIntentWithPrevious(inferred!, previous, "E qual é o distribuidor?", "market_brasil_imports"),
      "market_brasil_imports",
    )).toMatchObject({
      status: "ready",
      intent: {
        dimension: "distribuidor",
        filters: [{ dim: "produtor", val: "ZENITH" }],
        ano: 2025,
      },
    });
  });

  it("changes only the ranking dimension for 'E por produtores?'", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
        { dim: "formato_garrafa", val: "0.75" },
      ],
      rank_by: "value",
      ano: 2026,
      top_n: 20,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: "rotulo", dimensions: ["rotulo", "produtor"], filters: [] }),
      previous,
      "E por produtores?",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: previous.filters,
      ano: 2026,
    });
  });

  it("inherits a resolved DOC scope for a later evolution question", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "distribuidor",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
      ],
      rank_by: "value",
      ano: 2026,
      top_n: 10,
    };
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [] },
      previous,
      "Qual a evolução de vendas de Chablis nos últimos anos?",
    )).toBe(true);
    expect(inheritValidatedTimeSeriesScope(
      "get_time_series",
      { dimension: "doc", metric: "both", growth: true },
      previous,
      "Qual a evolução de vendas de Chablis nos últimos anos?",
      "market_brasil_imports",
    )).toMatchObject({
      dimension: "doc",
      filters: previous.filters,
    });
  });

  it("expands a regional ranking without losing Italy", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "pais_origem", val: "ITÁLIA" }],
      rank_by: "value",
      ano: 2026,
      top_n: 10,
    };
    const expanded = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: null, filters: [], confidence: 0.4 }),
      previous,
      "abrir mais regiões",
      "market_brasil_imports",
    );
    expect(expanded).toMatchObject({
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: previous.filters,
      top_n: 15,
      ano: 2026,
    });
    const explicit = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: null, filters: [] }),
      expanded as ValidatedRankingIntent,
      "lista das 15 maiores",
      "market_brasil_imports",
    );
    expect(explicit).toMatchObject({ filters: previous.filters, top_n: 15 });
  });

  it("preserves every active filter when expanding to 50 results", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "tipo", val: "TINTO" },
        { dim: "doc", val: "DOURO" },
        { dim: "produtor", val: "EXEMPLO" },
      ],
      rank_by: "volume",
      ano: 2025,
      top_n: 15,
    };
    const expanded = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: null, filters: [] }),
      previous,
      "lista das 50 maiores",
      "market_brasil_imports",
    );
    expect(expanded).toMatchObject({
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: previous.filters,
      rank_by: "volume",
      ano: 2025,
      top_n: 50,
    });
  });

  it("requests both exact totals for Marche in 2025 and inherits Italy", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      filters: [{ dim: "pais_origem", val: "ITÁLIA" }],
      rank_by: "value",
      ano: 2026,
      top_n: 15,
    };
    const raw = inferBrasilImportsSingleGeographyMetricIntent(
      "qual o volume e valor importado em 2025 da região de Marche",
      previous,
    );
    expect(raw).toMatchObject({
      dimension: "regiao",
      ano: 2025,
      metric: "both",
      single_value: true,
      follow_up: true,
      clear_filters: false,
    });
    const merged = mergeMarketQueryIntentWithPrevious(
      raw!,
      previous,
      "qual o volume e valor importado em 2025 da região de Marche",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "regiao", val: "MARCHE" },
      ],
      ano: 2025,
      metric: "both",
      single_value: true,
    });
  });

  it.each([
    ["Qual a evolução do faturamento FOB de vinho de Região Provence em 2024, 2025 e 2026?", "value"],
    ["Qual a evolução do FOB de vinho de Região Provence em 2024, 2025 e 2026?", "value"],
    ["Qual a crescimento de vinhos da Região Provence em 2024, 2025 e 2026?", "both"],
    ["Qual a evolução do faturamento de vinho de Região Provence em 2024, 2025 e 2026, em valor e volume?", "both"],
  ] as const)("turns a public regional evolution into an executable aggregate: %s", (question, metric) => {
    expect(inferBrasilImportsSingleGeographyMetricIntent(question)).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [{ dim: "regiao", val: "PROVENCE" }],
      ano: null,
      single_value: true,
      metric,
    });
  });

  it("treats a regional analysis as a grounded temporal continuation", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "regiao", val: "MARCHE" },
      ],
      rank_by: "value",
      ano: 2025,
      top_n: 1,
      single_value: true,
      metric: "both",
    };
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [] },
      previous,
      "fazer uma análise da região de Marche",
    )).toBe(true);
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [] },
      previous,
      "qual o crescimento da regi",
    )).toBe(true);
  });

  it("does not guess a relationship when no source entity is available", () => {
    expect(inferBrasilImportsEntityRelationshipIntent("Qual é o distribuidor?")).toBeNull();
  });

  it("does not choose between conflicting inherited producer and label subjects", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "pais_origem",
      filters: [
        { dim: "produtor", val: "ZENITH" },
        { dim: "rotulo", val: "ZENITH RESERVA" },
      ],
      rank_by: "value",
      top_n: 10,
    };
    expect(inferBrasilImportsEntityRelationshipIntent("E qual é o distribuidor?", previous)).toBeNull();
  });

  it("keeps an explicit year on an entity relationship lookup", () => {
    expect(inferBrasilImportsEntityRelationshipIntent(
      "Qual o distribuidor da marca Chilano em 2024?",
    )).toMatchObject({
      dimension: "distribuidor",
      filters: [{ dim: "rotulo", val: "CHILANO" }],
      ano: 2024,
      clear_period: false,
    });
  });

  it("uses an explicit relationship year for the full year instead of stale months", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "produtor", val: "ZENITH" }],
      rank_by: "value",
      ano: 2023,
      mes: 3,
      mes_fim: 4,
      top_n: 10,
    };
    const explicit = inferBrasilImportsEntityRelationshipIntent(
      "Qual o distribuidor da marca Chilano em 2024?",
      previous,
    );
    const explicitMerged = mergeMarketQueryIntentWithPrevious(
      explicit!,
      previous,
      "Qual o distribuidor da marca Chilano em 2024?",
      "market_brasil_imports",
    );
    expect(explicitMerged).toMatchObject({ ano: 2024, mes: null, mes_fim: null });

    const inherited = inferBrasilImportsEntityRelationshipIntent(
      "E qual é o distribuidor em 2024?",
      previous,
    );
    const inheritedMerged = mergeMarketQueryIntentWithPrevious(
      inherited!,
      previous,
      "E qual é o distribuidor em 2024?",
      "market_brasil_imports",
    );
    expect(inheritedMerged).toMatchObject({
      ano: 2024,
      mes: null,
      mes_fim: null,
      filters: [{ dim: "produtor", val: "ZENITH" }],
    });
  });

  it("inherits one validated distributor as the source of a relationship follow-up", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "CANTU IMPORTADORA" }],
      rank_by: "volume",
      ano: 2024,
      top_n: 10,
    };
    const inferred = inferBrasilImportsEntityRelationshipIntent("E quais produtores?", previous);
    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "E quais produtores?",
      "market_brasil_imports",
    );
    expect(validateMarketQueryIntent(merged, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "produtor",
        filters: [{ dim: "distribuidor", val: "CANTU IMPORTADORA" }],
        rank_by: "volume",
        ano: 2024,
      },
    });
  });

  it("keeps a year when the relationship starts from a distributor", () => {
    const inferred = inferBrasilImportsEntityRelationshipIntent(
      "Quais rótulos do distribuidor Cantu em 2025?",
    );
    expect(inferred).toMatchObject({
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "CANTU" }],
      ano: 2025,
    });
  });

  it("treats a Brasil Imports NCM request as an executable category ranking", () => {
    const intent = inferBrasilImportsNcmRankingIntent("Qual o principal tipo por NCM?");
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "descricao_ncm",
      filters: [],
      clear_filters: false,
      remove_filter_dimensions: ["tipo"],
    });

    const staleTinto: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "tipo", val: "TINTO" },
      ],
      rank_by: "value",
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      intent!,
      staleTinto,
      "Qual o principal tipo por NCM?",
      "market_brasil_imports",
    );
    expect(merged.filters).toEqual([{ dim: "pais_origem", val: "PORTUGAL" }]);
  });

  it("treats category-share wording as an executable NCM ranking", () => {
    const intent = inferBrasilImportsNcmRankingIntent("Quais são o share das categorias?");
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "descricao_ncm",
      rank_by: "value",
      follow_up: true,
    });

    const categoriesOfWine = inferBrasilImportsNcmRankingIntent(
      "Qual o share das categorias de vinhos?",
    );
    const withoutCircularWineFilter = enforceBrasilImportsWineCategoryAndColorIntent(
      categoriesOfWine!,
      "Qual o share das categorias de vinhos?",
    );
    expect(withoutCircularWineFilter.filters).toEqual([]);
    expect(validateMarketQueryIntent(withoutCircularWineFilter, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "descricao_ncm", rank_by: "value" } });
  });

  it("uses a bare NCM reply to recover from an earlier category clarification", () => {
    const recoveryIntent = inferBrasilImportsNcmRankingIntent("NCM");
    expect(recoveryIntent).toMatchObject({
      action: "ranking",
      dimension: "descricao_ncm",
      rank_by: "value",
      follow_up: true,
    });
    expect(validateMarketQueryIntent(recoveryIntent!, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "descricao_ncm", rank_by: "value" } });
  });

  it("allows entity rankings by market share of volume", () => {
    for (const dimension of ["distribuidor", "produtor", "rotulo"] as const) {
      expect(validateMarketQueryIntent(ranking({
        dimension,
        rank_by: "volume",
      }), "market_brasil_imports")).toMatchObject({
        status: "ready",
        intent: { dimension, rank_by: "volume" },
      });
    }
    expect(buildIntentInterpreterPrompt("market_brasil_imports"))
      .toContain("market share de volume (%)");
  });

  it("normalizes wine-color wording to the Brasil Imports tipo value", () => {
    expect(normalizeBrasilImportsTypeFilterValue("vinho BRANCO")).toBe("BRANCO");
    expect(normalizeBrasilImportsTypeFilterValue("vinhos tintos")).toBe("TINTO");
    expect(normalizeBrasilImportsTypeFilterValue("vinho rosé")).toBe("ROSE");

    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [{ dim: "tipo", val: "vinho BRANCO" }],
    }), "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: { filters: [{ dim: "tipo", val: "BRANCO" }] },
    });
  });

  it("keeps a bottle size as a Brasil Imports filter, not a ranking dimension", () => {
    const question = "Quais são os vinhos mais vendidos de 1,5L?";
    const parsed = inferBrasilImportsBottleSizeRankingIntent(question);
    expect(parsed).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "formato_garrafa", val: "1.5" }],
    });

    const scoped = enforceBrasilImportsBottleSizeIntent(
      enforceBrasilImportsWineCategoryAndColorIntent(parsed!, question),
      question,
    );
    expect(validateMarketQueryIntent(scoped, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [
          { dim: "descricao_ncm", val: "VINHOS" },
          { dim: "formato_garrafa", val: "1.5" },
        ],
      },
    });

    const modelMistake = enforceBrasilImportsBottleSizeIntent(ranking({
      dimensions: ["rotulo", "tipo", "formato_garrafa"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
    }), question);
    expect(modelMistake).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "formato_garrafa", val: "1.5" },
      ],
    });
    expect(normalizeBrasilImportsBottleSizeFilterValue("1500ml")).toBe("1.5");
    expect(normalizeBrasilImportsBottleSizeFilterValue("1.5 litros")).toBe("1.5");
  });

  it("keeps the bottle-size scope when ranking producers in the same recorte", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "formato_garrafa", val: "1.5" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimensions: ["rotulo", "tipo", "formato_garrafa"],
      filters: [{ dim: "tipo", val: "TINTO" }],
    }), previous, "Quais são os principais produtores neste mesmo recorte?", "market_brasil_imports");

    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "formato_garrafa", val: "1.5" },
      ],
    });
  });

  it("preserves category, volume and YTD across labels, similar options and list expansion", () => {
    const initial: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "volume",
      ano: 2026,
      top_n: 15,
    };

    const labels = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimensions: ["produtor"],
        filters: [{ dim: "produtor", val: "VINHOS" }],
        rank_by: "value",
        ano: 2023,
        mes: 10,
        mes_fim: 10,
      }),
      initial,
      "Quais são os principais rótulos neste mesmo recorte?",
      "market_brasil_imports",
    );
    expect(labels).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "volume",
      ano: 2026,
      mes: null,
      mes_fim: null,
      top_n: 15,
    });

    const retryRaw = inferBrasilImportsEmptyResultRetryIntent(
      "Procure opções semelhantes que realmente existam nesta base.",
      initial,
      "## 1. Rótulo\nNão encontrei dados para esse ranking de rótulos.",
    );
    expect(retryRaw).not.toBeNull();
    const similar = mergeMarketQueryIntentWithPrevious(
      retryRaw!,
      initial,
      "Procure opções semelhantes que realmente existam nesta base.",
      "market_brasil_imports",
    );
    expect(similar).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "volume",
      ano: 2026,
      top_n: 15,
    });

    const restored = parseStoredValidatedRankingIntent(
      validateMarketQueryIntent(similar, "market_brasil_imports").status === "ready"
        ? (validateMarketQueryIntent(similar, "market_brasil_imports") as { status: "ready"; intent: ValidatedRankingIntent }).intent
        : null,
      "market_brasil_imports",
    );
    expect(restored).not.toBeNull();
    const expanded = mergeMarketQueryIntentWithPrevious(
      { action: "other", filters: [] },
      restored,
      "Ver mais",
      "market_brasil_imports",
    );
    expect(expanded).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "descricao_ncm", val: "VINHOS" }],
      rank_by: "volume",
      ano: 2026,
      top_n: 20,
    });
  });

  it("maps Brasil Imports business vocabulary to the executable dimensions", () => {
    const aliases: Array<[string, string]> = [
      ["classificação fiscal", "descricao_ncm"],
      ["país de procedência", "pais_origem"],
      ["continente de origem", "continente"],
      ["litro/garrafa", "formato_garrafa"],
      ["tamanho da garrafa", "formato_garrafa"],
      ["capacidade", "formato_garrafa"],
      ["embalagem", "formato_garrafa"],
      ["segmentação FOB", "segmento"],
      ["faixas de preço", "segmento"],
      ["clusterização de preço", "segmento"],
      ["casta", "uva"],
      ["variedade", "uva"],
      ["espécie", "uva"],
      ["cor", "tipo"],
      ["tonalidade", "tipo"],
      ["marca completa", "rotulo"],
      ["etiqueta", "rotulo"],
      ["SKU", "rotulo"],
      ["marca relatório", "produtor"],
      ["exportador", "produtor"],
      ["fornecedor", "produtor"],
      ["provável distribuidor", "distribuidor"],
      ["vendedor", "distribuidor"],
      ["tipo de cliente", "distribuicao"],
      ["terroir", "regiao"],
      ["território", "regiao"],
      ["localidade", "regiao"],
      ["tipos de vinho", "doc"],
      ["subregioa", "doc"],
    ];

    for (const [alias, dimension] of aliases) {
      expect(validateMarketQueryIntent(ranking({ dimension: alias }), "market_brasil_imports"))
        .toMatchObject({ status: "ready", intent: { dimension } });
    }

    expect(validateMarketQueryIntent(ranking({
      dimension: "rótulo",
      filters: [{ dim: "procedência", val: "ITÁLIA" }],
    }), "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: { filters: [{ dim: "pais_origem", val: "ITÁLIA" }] },
    });
    expect(normalizeBrasilImportsFilter("continente", "América do Sul")).toEqual({
      dim: "continente",
      val: "AMERICA DO SUL",
    });
    expect(normalizeBrasilImportsFilter("continente", "EU")).toEqual({
      dim: "continente",
      val: "EUROPA",
    });
    expect(normalizeBrasilImportsFilter("continente", "América do Norte")).toEqual({
      dim: "continente",
      val: "AMERICA DO NORTE",
    });
    expect(normalizeBrasilImportsFilter("continente", "África")).toEqual({
      dim: "continente",
      val: "AFRICA",
    });
    expect(buildIntentInterpreterPrompt("market_brasil_imports")).toContain("ticket médio");
    expect(buildIntentInterpreterPrompt("market_brasil_imports")).toContain(
      "AMERICA DO SUL = América do Sul",
    );
    expect(buildIntentInterpreterPrompt("market_brasil_imports")).not.toContain(
      "AS = América do Sul",
    );
  });

  it("normalizes Portuguese product types to Argentina Export values", () => {
    expect(normalizeExportArgentinaTypeFilterValue("vinho")).toBe("WINE");
    expect(normalizeExportArgentinaTypeFilterValue("espumantes")).toBe("SPARKLING");
    expect(normalizeExportArgentinaTypeFilterValue("vinho a granel")).toBe("BULK");
    expect(normalizeExportArgentinaTypeFilterValue("bulk")).toBe("BULK");

    expect(normalizeMarketFilterForTable("EXP_ARGENTINA", "tipo", "espumante")).toEqual({
      dim: "tipo",
      val: "SPARKLING",
    });

    const result = validateMarketQueryIntent(ranking({
      dimension: "pais_destino",
      filters: [{ dim: "tipo", val: "vinho" }],
    }), "EXP_ARGENTINA");
    expect(result).toMatchObject({
      status: "ready",
      intent: { filters: [{ dim: "tipo", val: "WINE" }] },
    });
  });

  it("recognizes Argentina Export type aliases in every supported user language", () => {
    expect(inferExportArgentinaTypeQuestionFilter("exportações de vinho")).toEqual({ dim: "tipo", val: "WINE" });
    expect(inferExportArgentinaTypeQuestionFilter("exportaciones de vino")).toEqual({ dim: "tipo", val: "WINE" });
    expect(inferExportArgentinaTypeQuestionFilter("wine exports")).toEqual({ dim: "tipo", val: "WINE" });
    expect(inferExportArgentinaTypeQuestionFilter("exportations de vin")).toEqual({ dim: "tipo", val: "WINE" });
    expect(inferExportArgentinaTypeQuestionFilter("esportazioni di vino")).toEqual({ dim: "tipo", val: "WINE" });
    expect(inferExportArgentinaTypeQuestionFilter("destinos de espumantes")).toEqual({ dim: "tipo", val: "SPARKLING" });
    expect(inferExportArgentinaTypeQuestionFilter("destinations du vin mousseux")).toEqual({ dim: "tipo", val: "SPARKLING" });
    expect(inferExportArgentinaTypeQuestionFilter("exportações de vinho a granel")).toEqual({ dim: "tipo", val: "BULK" });
    expect(inferExportArgentinaTypeQuestionFilter("esportazioni di vino sfuso")).toEqual({ dim: "tipo", val: "BULK" });
  });

  it("adds an explicit Argentina product type as a query filter, not only as prose", () => {
    const raw = ranking({ dimension: "pais_destino", filters: [] });
    const enforced = enforceExportArgentinaTypeQuestionFilter(
      raw,
      "What are the main destinations for sparkling wine?",
    );
    expect(enforced.filters).toEqual([{ dim: "tipo", val: "SPARKLING" }]);
    expect(validateMarketQueryIntent(enforced, "EXP_ARGENTINA")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "pais_destino",
        filters: [{ dim: "tipo", val: "SPARKLING" }],
      },
    });

    const typeRanking = enforceExportArgentinaTypeQuestionFilter(
      ranking({ dimension: "tipo", filters: [] }),
      "Quais são os tipos exportados pela Argentina?",
    );
    expect(typeRanking.filters).toEqual([]);
  });

  it("does not interpret WINES inside an exporter as a WINE product filter", () => {
    const raw = ranking({
      dimension: "pais_destino",
      filters: [{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "WINE" }],
    });
    expect(enforceExportArgentinaTypeQuestionFilter(
      raw, "Quais são os principais destinos de RUTINI WINES?",
    ).filters).toEqual([{ dim: "exportador", val: "RUTINI WINES" }]);
    expect(enforceExportArgentinaTypeQuestionFilter(
      raw, "Quais são os destinos de vinho de RUTINI WINES?",
    ).filters).toEqual([{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "WINE" }]);
    expect(enforceExportArgentinaTypeQuestionFilter(
      raw, "Quais são os destinos de espumantes de RUTINI WINES?",
    ).filters).toEqual([{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "SPARKLING" }]);
    expect(enforceExportArgentinaTypeQuestionFilter(
      raw, 'Quais são os destinos de "SPARKLING" de "RUTINI WINES"?',
    ).filters).toEqual([{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "SPARKLING" }]);
  });

  it.each([
    ["Quais são os principais destinos de espumantes?", "E espumantes?"],
    ["What are the main destinations for sparkling wine?", "And sparkling wine?"],
    ["Cuáles son los principales destinos de espumosos?", "Y espumosos?"],
    ["Quels sont les principaux pays de destination des vins mousseux ?", "Et les vins mousseux ?"],
    ["Quali sono le principali destinazioni degli spumanti?", "E gli spumanti?"],
  ])("resets the exporter for a complete product question but preserves it for a follow-up: %s", (complete, followUp) => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "pais_destino", dimensions: ["pais_destino"],
      filters: [{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "WINE" }],
      rank_by: "value", ano: 2025, top_n: 15,
    };
    for (const [question, expected] of [
      [complete, [{ dim: "tipo", val: "SPARKLING" }]],
      [followUp, [{ dim: "exportador", val: "RUTINI WINES" }, { dim: "tipo", val: "SPARKLING" }]],
    ] as const) {
      const raw = inferArgentinaExportRankingIntent(question, previous);
      expect(raw).not.toBeNull();
      const merged = mergeMarketQueryIntentWithPrevious(raw!, previous, question, "EXP_ARGENTINA");
      expect(merged.filters).toEqual(expected);
      expect(validateMarketQueryIntent(merged, "EXP_ARGENTINA")).toMatchObject({
        status: "ready", intent: { dimension: "pais_destino", ano: 2025, filters: expected },
      });
    }
  });

  it("ranks commercial brands as labels and removes a generic wine descriptor from entity filters", () => {
    const question = "Quais as top 10 marcas de vinho tinto?";
    const mistakenModelIntent = ranking({
      dimension: "produtor",
      filters: [{ dim: "produtor", val: "vinho tinto" }],
    });
    const corrected = enforceBrasilImportsWineCategoryAndColorIntent(
      enforceBrasilImportsBrandRankingIntent(mistakenModelIntent, question),
      question,
    );

    expect(corrected).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "tipo", val: "TINTO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
    expect(validateMarketQueryIntent(corrected, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "rotulo" } });
  });

  it("does not send a label ranking to an invented producer named vinho tinto", () => {
    const question = "Quais são os principais rótulos de vinho tinto?";
    const corrected = enforceBrasilImportsWineCategoryAndColorIntent(
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "produtor", val: "vinho tinto" }],
      }),
      question,
    );

    expect(corrected.filters).toEqual([
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "tipo", val: "TINTO" },
    ]);
    expect(validateMarketQueryIntent(corrected, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "rotulo" } });
  });

  it("keeps champagne in NCM and moves misplaced white-wine wording to tipo", () => {
    expect(normalizeBrasilImportsFilter("tipo", "champagne")).toEqual({
      dim: "descricao_ncm",
      val: "CHAMPANHA",
    });
    expect(normalizeBrasilImportsFilter("segmento", "brancos")).toEqual({
      dim: "tipo",
      val: "BRANCO",
    });

    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [
        { dim: "tipo", val: "champagne" },
        { dim: "segmento", val: "brancos" },
        { dim: "pais_origem", val: "França" },
      ],
    }), "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: {
        filters: [
          { dim: "descricao_ncm", val: "CHAMPANHA" },
          { dim: "tipo", val: "BRANCO" },
          { dim: "pais_origem", val: "França" },
        ],
      },
    });
  });

  it("supports every shareable Global dimension and preserves a Global month range", () => {
    for (const dimension of ["pais_base", "pais_origem", "categoria_hts", "codigo_hts"]) {
      const result = validateMarketQueryIntent(ranking({
        dimension,
        filters: [{
          dim: dimension === "pais_base" ? "pais_origem" : "pais_base",
          val: dimension === "pais_base" ? "CHILE" : "ESTADOS UNIDOS",
        }],
        ano: 2025,
        mes: 2,
        mes_fim: 4,
      }), "market_global");
      expect(result).toMatchObject({
        status: "ready",
        intent: { dimension, ano: 2025, mes: 2, mes_fim: 4 },
      });
    }
  });

  it("accepts up to ten distinct Brasil Imports filters in one cross-column ranking", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [
        { dim: "tipo", val: "TINTO" },
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "segmento", val: "C" },
        { dim: "seg", val: "PREMIUM" },
        { dim: "continente", val: "AMERICA DO SUL" },
        { dim: "uva", val: "CABERNET SAUVIGNON" },
        { dim: "pais_origem", val: "CHILE" },
        { dim: "distribuicao", val: "VAREJO" },
        { dim: "formato_garrafa", val: "750 ML" },
        { dim: "distribuidor", val: "CANTU IMPORTADORA" },
      ],
    }), "market_brasil_imports");

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.intent.filters).toHaveLength(10);
  });

  it("runs NCM, brands, and distributors with the Chianti + TINTO scope intact", () => {
    const question = "Quais os NCM de Chianti e detalhe as marcas e distribuidores de vinhos tintos italianos?";
    const inferred = inferBrasilImportsMultipleRankingIntent(question);
    expect(inferred).toMatchObject({
      dimensions: ["descricao_ncm", "produtor", "distribuidor"],
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "CHIANTI" },
        { dim: "tipo", val: "TINTO" },
      ],
    });
    expect(inferred?.follow_up).toBe(false);

    const previousScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "produtor", val: "FORNECEDOR ANTERIOR" }],
      rank_by: "value",
      top_n: 10,
    };
    const freshScope = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previousScope,
      question,
      "market_brasil_imports",
    );
    expect(freshScope.filters).toEqual(inferred!.filters);

    const result = validateMarketQueryIntent(freshScope, "market_brasil_imports");
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.intent.dimensions).toEqual(["descricao_ncm", "produtor", "distribuidor"]);
    expect(buildValidatedToolArgsForEachDimension(result.intent, "market_brasil_imports"))
      .toEqual([
        expect.objectContaining({ dimension: "descricao_ncm", filters: inferred!.filters }),
        expect.objectContaining({ dimension: "produtor", filters: inferred!.filters }),
        expect.objectContaining({ dimension: "distribuidor", filters: inferred!.filters }),
      ]);
  });

  it("does not inherit stale filters when the Chianti multi-ranking request is a standalone fragment", () => {
    const fragment = "NCM, marcas e distribuidores de Chianti tinto";
    const inferred = inferBrasilImportsMultipleRankingIntent(fragment);
    expect(inferred).toMatchObject({ follow_up: false, clear_filters: true });

    const merged = mergeMarketQueryIntentWithPrevious(inferred!, {
      action: "ranking",
      dimension: "rotulo",
      filters: [{ dim: "produtor", val: "FORNECEDOR ANTERIOR" }],
      rank_by: "value",
      top_n: 10,
    }, fragment, "market_brasil_imports");

    expect(merged.filters).toEqual(inferred!.filters);
  });

  it("preserves the order in which the Chianti rankings were requested", () => {
    const inferred = inferBrasilImportsMultipleRankingIntent(
      "Distribuidores, NCM e marcas de Chianti tinto",
    );

    expect(inferred?.dimensions).toEqual(["distribuidor", "descricao_ncm", "produtor"]);
  });

  it("preserves a previous geographic scope for top 20 labels and distributors over recent years", () => {
    const previousScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [
        { dim: "regiao", val: "BOURGOGNE" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const question = "Quais são 20 maiores rótulos e distribuidores? Nos últimos anos";
    const inferred = inferBrasilImportsMultipleRankingIntent(question, previousScope);

    expect(inferred).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo", "distribuidor"],
      top_n: 20,
      ano_inicio: 2024,
      ano_fim: 2026,
      follow_up: true,
      clear_filters: false,
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previousScope,
      question,
      "market_brasil_imports",
    );
    expect(merged.filters).toEqual(previousScope.filters);
    expect(merged.dimensions).toEqual(["rotulo", "distribuidor"]);
    expect(merged.top_n).toBe(20);
  });

  it("deduplicates marca and rotulo because both represent product labels", () => {
    const filters = [
      { dim: "pais_origem", val: "ITÁLIA" },
      { dim: "tipo", val: "TINTO" },
      { dim: "doc", val: "CHIANTI" },
      { dim: "segmento", val: "E" },
      { dim: "seg", val: "PREMIUM" },
      { dim: "continente", val: "EUROPA" },
    ];
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      dimensions: ["marca", "rotulo", "distribuidor", "descricao_ncm", "regiao", "formato_garrafa"],
      filters,
    }), "market_brasil_imports");

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.intent.dimensions).toEqual([
      "rotulo", "distribuidor", "descricao_ncm", "regiao", "formato_garrafa",
    ]);
    expect(result.intent.filters).toEqual(filters);
  });

  it("asks for clarification rather than truncating a seventh requested ranking", () => {
    const result = validateMarketQueryIntent(ranking({
      dimensions: ["marca", "rotulo", "distribuidor", "descricao_ncm", "regiao", "subregiao", "continente", "uva"],
    }), "market_brasil_imports");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/até seis rankings/i);
  });

  it("keeps compatible rankings when one requested dimension is unavailable in the selected base", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "pais_base",
      dimensions: ["pais_base", "marca"],
    }), "market_global");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimensions: ["pais_base"],
        unsupported_dimensions: ["marca"],
      },
    });
    if (result.status !== "ready") return;
    expect(formatIntentConfirmation(result.intent)).toMatch(/marca/i);
  });

  it("does not replace an unsupported Argentina brand request with an exporter ranking", () => {
    expect(getSupportedIntentDimensions("EXP_ARGENTINA")).not.toContain("marca");

    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      dimensions: ["marca", "exportador"],
    }), "EXP_ARGENTINA");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/marca/i);
    expect(result.message).toMatch(/não existe nesta base/i);
  });

  it("maps Global HTS aliases to the physical share dimensions", () => {
    expect(normalizeIntentDimensionForRpc("categoria", "market_global")).toBe("categoria_hts");
    expect(normalizeIntentDimensionForRpc("tipo", "market_global")).toBe("categoria_hts");
    expect(normalizeIntentDimensionForRpc("descrição HTS", "market_global")).toBe("categoria_hts");
    expect(normalizeIntentDimensionForRpc("código tarifário", "market_global")).toBe("codigo_hts");
  });

  it("rejects Global dimensions that do not exist instead of falling back to a broad ranking", () => {
    const result = validateMarketQueryIntent(ranking({ dimension: "marca" }), "market_global");
    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/não existe nesta base/i);
  });

  it("turns a Global Central + South America follow-up into one executable regional scope", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "pais_base",
      dimensions: ["pais_base"],
      filters: [{ dim: "pais_origem", val: "ESPANHA" }],
      rank_by: "value",
      top_n: 15,
    };
    const regional = applyGlobalRegionalCountryScope({
      action: "ranking",
      dimension: "pais_base",
      dimensions: ["pais_base"],
      filters: [],
      rank_by: "value",
      confidence: 1,
      ambiguities: [],
      unsupported_filters: ["continente"],
      follow_up: true,
    }, previous, "E se considerarmos somente as americas centrais e do sul");
    const merged = mergeMarketQueryIntentWithPrevious(
      regional,
      previous,
      "E se considerarmos somente as americas centrais e do sul",
      "market_global",
    );
    const validation = validateMarketQueryIntent(merged, "market_global", "pt");

    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(validation.intent.filters).toEqual([{ dim: "pais_origem", val: "ESPANHA" }]);
    expect(validation.intent.country_scope_label).toBe("Américas Central e do Sul");
    expect(validation.intent.country_scope).toEqual(expect.arrayContaining([
      "PANAMÁ",
      "BRASIL",
      "ARGENTINA",
      "CHILE",
      "COLÔMBIA",
      "PERU",
    ]));
    expect(validation.intent.country_scope).not.toContain("ALEMANHA");

    const [toolArgs] = buildValidatedToolArgsForEachDimension(validation.intent, "market_global");
    expect(toolArgs).toMatchObject({
      dimension: "pais_base",
      filters: [{ dim: "pais_origem", val: "ESPANHA" }],
      country_scope_label: "Américas Central e do Sul",
    });
    expect(formatIntentConfirmation(validation.intent, "pt")).toMatch(
      /região dos países importadores = Américas Central e do Sul/i,
    );
  });

  it("preserves Argentina + Catena Zapata while ranking consumer labels", () => {
    const result = validateMarketQueryIntent(ranking({
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "produtor", val: "Catena Zapata" },
      ],
    }), "market_brasil_imports", "pt");

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.intent).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "produtor", val: "Catena Zapata" },
      ],
    });
    expect(buildValidatedToolArgs(result.intent, "market_brasil_imports")).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "produtor", val: "Catena Zapata" },
      ],
    });
    expect(normalizeIntentDimensionForRpc("produtor", "market_brasil_imports")).toBe("marca");
  });

  it("categorizes Brasil Importação MARCA as ROTULO", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [{ dim: "tipo", val: "TINTO" }],
    }), "market_brasil_imports", "pt");

    expect(result).toMatchObject({
      status: "ready",
      intent: { dimension: "rotulo", filters: [{ dim: "tipo", val: "TINTO" }] },
    });
    expect(normalizeIntentDimensionForRpc("marca", "market_brasil_imports")).toBe("rotulo");
  });

  it("does not turn a bottle size into a ranking when the user asks for margin", () => {
    const question = "Qual margem do Cartuxa Colheita tinto 750ml?";
    expect(inferBrasilImportsBottleSizeRankingIntent(question)).toBeNull();
    expect(enforceBrasilImportsBottleSizeIntent(ranking(), question)).toEqual(ranking());
  });

  it("adds an explicit standalone white color to a brand ranking", () => {
    const result = enforceBrasilImportsBrandRankingIntent(ranking({
      dimension: "marca",
      filters: [{ dim: "subregiao", val: "CHABLIS" }],
    }), "marcas, branco, chablis");
    expect(result).toMatchObject({
      dimension: "rotulo",
      filters: [
        { dim: "subregiao", val: "CHABLIS" },
        { dim: "tipo", val: "BRANCO" },
      ],
    });
  });

  it("keeps both VINHOS NCM and color for explicit vinhos tintos wording", () => {
    const result = enforceBrasilImportsWineCategoryAndColorIntent(ranking({
      dimension: "pais_origem",
      filters: [{ dim: "distribuidor", val: "CANTU IMPORTADORA" }],
    }), "quais as origens da distribuidora Cantu, de vinhos tintos em 2025");
    expect(result.filters).toEqual([
      { dim: "distribuidor", val: "CANTU IMPORTADORA" },
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "tipo", val: "TINTO" },
    ]);
  });

  it("turns apenas tintos into a follow-up that changes only the color", () => {
    expect(inferBrasilImportsColorFollowUpIntent("apenas tintos")).toMatchObject({
      action: "ranking",
      dimension: null,
      filters: [{ dim: "tipo", val: "TINTO" }],
      follow_up: true,
    });

    const prior: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
        { dim: "tipo", val: "BRANCO" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      inferBrasilImportsColorFollowUpIntent("apenas tintos")!,
      prior,
      "apenas tintos",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
        { dim: "tipo", val: "TINTO" },
      ],
    });
  });

  it("maps Cantu portfolio questions to distributor-filtered label rankings", () => {
    expect(inferBrasilImportsPortfolioIntent("qual o portfólio da Cantu de tintos")).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "distribuidor", val: "CANTU IMPORTADORA" },
        { dim: "tipo", val: "TINTO" },
      ],
      clear_filters: true,
    });
    expect(inferBrasilImportsPortfolioIntent("detalhar o portfólio da Cantu")).toMatchObject({
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "CANTU IMPORTADORA" }],
    });
    expect(inferBrasilImportsPortfolioIntent("Qual o portfólio do distribuidor Casa Flora?")).toMatchObject({
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "Casa Flora" }],
      rank_by: "value",
    });
  });

  it("accepts common portfolio misspellings and distribution wording", () => {
    expect(inferBrasilImportsPortfolioIntent("qual o portifolio da decanter?")).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "decanter" }],
    });
    expect(inferBrasilImportsPortfolioIntent(
      "qual o portifolio de distribuição da importadora decanter?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "decanter" }],
    });
    expect(inferBrasilImportsPortfolioIntent(
      "qual o portifolio da importadora cellar por produtor?",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "distribuidor", val: "cellar" }],
    });
  });

  it("maps the Zona Sul supermarket portfolio to labels filtered by distributor and Italy", () => {
    expect(inferBrasilImportsPortfolioIntent(
      "Qual o portfólio italiano do supermercado Zona Sul?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "distribuidor", val: "Zona Sul" },
        { dim: "pais_origem", val: "ITÁLIA" },
      ],
    });
  });

  it("treats Italian wine imports from Zona Sul as a distributor portfolio, not a region", () => {
    const intent = inferBrasilImportsZonaSulDistributorIntent(
      "Quais sao as importacoes de vinho italiano da Zona Sul ???",
    );
    expect(intent).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      remove_filter_dimensions: ["regiao"],
    });
    expect(intent?.dimensions).not.toContain("distribuidor");
    expect(intent?.filters).not.toContainEqual({ dim: "regiao", val: "ZONA SUL" });
  });

  it("honors an explicit producer dimension in a Zona Sul portfolio request", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "Somente do Zona Sul - Italia - Por produtor",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
      ],
    });
  });

  it("returns Italian labels imported by Zona Sul without a generic entity clarification", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "Quais vinhos italianos o Zona Sul importa?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      confidence: 1,
    });
  });

  it("recognizes imported by Zona Sul with the masculine Portuguese article", () => {
    expect(inferBrasilImportsZonaSulDistributorIntent(
      "Não, ranking dos vinhos importados pelo Zona Sul",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "distribuidor", val: "ZONA SUL" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
  });

  it("adds Zona Sul to the previous scope without dropping Italy or Brunello", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
      ],
      rank_by: "value",
      top_n: 50,
    };
    const followUp = inferBrasilImportsZonaSulFollowUpIntent("E do Zona Sul?");
    expect(followUp).toMatchObject({
      action: "ranking",
      dimension: null,
      filters: [{ dim: "distribuidor", val: "ZONA SUL" }],
      follow_up: true,
      clear_filters: false,
    });
    expect(mergeMarketQueryIntentWithPrevious(
      followUp!,
      previous,
      "E do Zona Sul?",
      "market_brasil_imports",
    )).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
    });
  });

  it("does not inherit a previous distributor for a new bare portfolio company", () => {
    expect(inferBrasilImportsAmbiguousPortfolioIntent("Portfolio Adega Alentejana?")).toMatchObject({
      action: "clarify",
      clear_filters: true,
      clarification: "Você quer consultar produtores, distribuidores ou rótulos relacionados a Adega Alentejana?",
    });
    expect(inferBrasilImportsAmbiguousPortfolioIntent("portfolio da Cantu?")).toBeNull();
  });

  it("does not guess a producer ranking from a bare entity after a portfolio clarification", () => {
    const priorReply = "Por favor, especifique se você está interessado em produtores, distribuidores ou rótulos da Adega Alentejana.";

    expect(preservePendingBusinessEntityClarification(priorReply, "Adega Alentejana")).toMatchObject({
      action: "clarify",
      clarification: priorReply,
      follow_up: true,
    });
    expect(preservePendingBusinessEntityClarification(priorReply, "produtores da Adega Alentejana")).toBeNull();
    expect(preservePendingBusinessEntityClarification(priorReply, "rótulos da Adega Alentejana")).toBeNull();
  });

  it.each([
    "Tá correto, pode mandar",
    "Sim",
    "importação",
    "Concha y Toro",
  ])("recovers an old import/export ambiguity in the selected import base: %s", reply => {
    const priorReply = "A consulta não é clara se você deseja informações sobre as importações ou exportações de Concha y Toro. Por favor, especifique.";
    expect(resumeBrasilImportsImportExportClarification(priorReply, reply)).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
      filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
      follow_up: true,
      clear_filters: true,
    });
  });

  it("does not guess when the reply rejects or changes the pending ambiguity", () => {
    const priorReply = "A consulta não é clara se você deseja informações sobre as importações ou exportações de Concha y Toro. Por favor, especifique.";
    expect(resumeBrasilImportsImportExportClarification(priorReply, "não, quero outra empresa")).toBeNull();
  });

  it("recovers a detailed producer request after a circular-warning session", () => {
    expect(resumeBrasilImportsNamedBusinessConfirmation([
      { role: "user", content: "Detalhe o produtor Concha y toro nos ultimos anos" },
      { role: "assistant", content: "Essa busca mistura o nome procurado com o tipo de informação solicitado." },
    ], "Sim")).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
      filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
      comparison_years: [2024, 2025, 2026],
      follow_up: true,
    });
  });

  it("recovers a detailed importer request after a circular-warning session", () => {
    expect(resumeBrasilImportsNamedBusinessConfirmation([
      { role: "user", content: "Detalhe o importador VCT Brasil nos ultimos anos" },
      { role: "assistant", content: "Essa busca mistura o nome procurado com o tipo de informação solicitado." },
    ], "Sim")).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
      filters: [{ dim: "distribuidor", val: "VCT BRASIL" }],
      comparison_years: [2024, 2025, 2026],
      follow_up: true,
      clear_filters: true,
    });
  });

  it("keeps the portfolio scope when a follow-up changes only the metric", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "Casa Flora" }],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: "distribuidor", filters: [{ dim: "distribuidor", val: "Casa Flora" }] }),
      previous,
      "E em volume?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "Casa Flora" }],
      rank_by: "volume",
    });
  });

  it("treats share por valor as a metric-only transition", () => {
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
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "rotulo",
        dimensions: ["produtor", "rotulo", "distribuidor"],
        filters: previous.filters,
        rank_by: "value",
      }),
      previous,
      "e em share por valor",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: previous.filters,
      rank_by: "value",
      ano: 2025,
    });
  });

  it("treats share por volume as a metric-only transition", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      ano: 2025,
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: "rotulo", dimensions: ["rotulo", "distribuidor"], rank_by: "volume" }),
      previous,
      "por volume",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: previous.filters,
      rank_by: "volume",
      ano: 2025,
    });
  });

  it("recovers from a circular model response instead of interrupting the established chat scope", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "Casa Flora" }],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "distribuidor",
        dimensions: ["distribuidor"],
        filters: [{ dim: "distribuidor", val: "Casa Flora" }],
      }),
      previous,
      "E os principais?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "Casa Flora" }],
    });
  });

  it("maps Champagne spelling variants to the NCM category", () => {
    for (const wording of ["champagne", "champanhe", "champanha", "champagnes", "champanhes", "champanhas"]) {
      expect(inferBrasilImportsChampagneRankingIntent(`rótulos de ${wording}`)).toMatchObject({
        dimension: "rotulo",
        filters: [{ dim: "descricao_ncm", val: "CHAMPANHA" }],
      });
    }
    expect(inferBrasilImportsChampagneRankingIntent("marcas de champanhe branco")).toMatchObject({
      dimension: "marca",
      filters: [
        { dim: "descricao_ncm", val: "CHAMPANHA" },
        { dim: "tipo", val: "BRANCO" },
      ],
    });
  });

  it("maps sparkling wine wording from the sparkling-type column to NCM only", () => {
    expect(normalizeBrasilImportsFilter("tipo_espumantes", "ESPUMANTE")).toEqual({
      dim: "descricao_ncm",
      val: "ESPUMANTES",
    });
    expect(normalizeBrasilImportsFilter("tipo_espumantes", "ESPUMANTES")).toEqual({
      dim: "descricao_ncm",
      val: "ESPUMANTES",
    });
    expect(normalizeBrasilImportsFilter("tipo_espumantes", "BRUT")).toEqual({
      dim: "tipo_espumantes",
      val: "BRUT",
    });
    expect(normalizeBrasilImportsFilter("tipo", "BRUT")).toEqual({
      dim: "tipo_espumantes",
      val: "BRUT",
    });
    expect(normalizeBrasilImportsFilter("tipo", "extra-brut")).toEqual({
      dim: "tipo_espumantes",
      val: "EXTRA-BRUT",
    });
    expect(normalizeBrasilImportsFilter("tipo_espumantes", "ROSE")).toEqual({
      dim: "tipo",
      val: "ROSE",
    });
  });

  it("switches VINHOS rosé to ESPUMANTES rosé without keeping the stale category", () => {
    const previous = ranking({
      dimension: "rotulo",
      dimensions: ["rotulo", "distribuidor"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "ROSE" },
      ],
    }) as ValidatedRankingIntent;
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: null,
        dimensions: [],
        filters: [
          { dim: "descricao_ncm", val: "VINHOS" },
          { dim: "descricao_ncm", val: "ESPUMANTES" },
          { dim: "tipo_espumantes", val: "ROSE" },
        ],
        ambiguities: ["categoria: ESPUMANTES / VINHOS"],
      }),
      previous,
      "E em espumantes roses?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo", "distribuidor"],
      filters: [
        { dim: "descricao_ncm", val: "ESPUMANTES" },
        { dim: "tipo", val: "ROSE" },
      ],
      ambiguities: [],
      clarification: null,
    });
    expect(merged.filters).not.toContainEqual({ dim: "descricao_ncm", val: "VINHOS" });
    expect(merged.filters).not.toContainEqual({ dim: "tipo_espumantes", val: "ROSE" });
  });

  it("accepts Espumantes as a clarification and preserves the prior rosé color", () => {
    const previous = ranking({
      dimension: "rotulo",
      dimensions: ["rotulo", "distribuidor"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "ROSE" },
      ],
    }) as ValidatedRankingIntent;
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: null,
        dimensions: [],
        filters: [
          { dim: "descricao_ncm", val: "VINHOS" },
          { dim: "tipo", val: "ESPUMANTES" },
        ],
      }),
      previous,
      "Espumantes",
      "market_brasil_imports",
    );

    expect(merged.filters).toEqual([
      { dim: "descricao_ncm", val: "ESPUMANTES" },
      { dim: "tipo", val: "ROSE" },
    ]);
  });

  it("validates marcas de espumantes da Espanha with NCM instead of sparkling type", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "tipo_espumantes", val: "ESPUMANTE" },
      ],
    }), "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        filters: [
          { dim: "pais_origem", val: "ESPANHA" },
          { dim: "descricao_ncm", val: "ESPUMANTES" },
        ],
      },
    });
  });

  it("validates brut as a sparkling-wine style, not the generic type", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
      filters: [{ dim: "tipo", val: "BRUT" }],
    }), "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        filters: [{ dim: "tipo_espumantes", val: "BRUT" }],
      },
    });
  });

  it("treats Todos as a UI sentinel instead of an NCM filter", () => {
    expect(normalizeMarketProductSelection(["Todos"])).toEqual([]);
    expect(normalizeMarketProductSelection(["Todos", "VINHOS"])).toEqual(["VINHOS"]);
    expect(normalizeMarketProductSelection(undefined)).toEqual([]);
  });

  it("preserves a Cantu label filter instead of rewriting its commercial role", () => {
    const prior: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "marca", val: "CANTU" },
        { dim: "pais_origem", val: "CHILE" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      inferBrasilImportsColorFollowUpIntent("apenas brancos")!,
      prior,
      "apenas brancos",
      "market_brasil_imports",
    );
    expect(merged.filters).toEqual([
      { dim: "rotulo", val: "CANTU" },
      { dim: "pais_origem", val: "CHILE" },
      { dim: "tipo", val: "BRANCO" },
    ]);
  });

  it("keeps label interpretation when the user explicitly requests brands", () => {
    const corrected = enforceBrasilImportsBrandRankingIntent(
      ranking({ dimension: "rotulo", filters: [] }),
      "Quais as top 10 marcas de vinho tinto?",
    );
    expect(corrected).toMatchObject({
      dimension: "rotulo",
      filters: [{ dim: "tipo", val: "TINTO" }],
    });
  });

  it.each([
    ["Quais os principais destinos?", "pais_destino", "value", null],
    ["Quais os principais destinos das exportações brasileiras?", "pais_destino", "value", null],
    ["Ranking de países de destino em 2025", "pais_destino", "value", 2025],
    ["Top 10 tipos de vinho por volume", "tipo", "volume", null],
    ["Quais os principais estados de origem?", "estado", "value", null],
    ["Quais os principais segmentos de preço?", "segmento", "value", null],
  ] as const)("routes a simple Brasil Exportação question to data: %s", (question, dimension, metric, year) => {
    const raw = inferBrasilExportPublicRankingIntent(question);
    expect(raw).toMatchObject({
      action: "ranking", dimension, rank_by: metric, ano: year,
      filters: [], confidence: 1,
    });
    const validated = validateMarketQueryIntent(raw, "EXP_BRASIL");
    expect(validated.status).toBe("ready");
    if (validated.status === "ready") {
      expect(validated.intent.dimension).toBe(dimension);
      expect(validated.intent.ano ?? null).toBe(year);
      expect(buildValidatedToolArgs(validated.intent, "EXP_BRASIL").dimension).toBe(dimension);
    }
  });

  it("preserves a validated scope on a short Brasil Exportação follow-up", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking", dimension: "tipo",
      filters: [{ dim: "tipo", val: "ESPUMANTES" }],
      rank_by: "value", ano: 2025, top_n: 15,
    };
    const question = "E os principais destinos?";
    const inferred = inferBrasilExportPublicRankingIntent(question, previous);
    const merged = mergeMarketQueryIntentWithPrevious(inferred!, previous, question, "EXP_BRASIL");
    expect(validateMarketQueryIntent(merged, "EXP_BRASIL")).toMatchObject({
      status: "ready",
      intent: { dimension: "pais_destino", filters: [{ dim: "tipo", val: "ESPUMANTES" }], ano: 2025 },
    });
    expect(inferBrasilExportPublicRankingIntent("Quais os destinos de espumantes?")).toBeNull();
  });

  it("keeps all filters for a dedicated export table", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "exportador",
      filters: [
        { dim: "pais_destino", val: "Paraguai" },
        { dim: "tipo", val: "VINHO TINTO" },
      ],
    }), "EXP_ARGENTINA");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "exportador",
        filters: [
          { dim: "pais_destino", val: "Paraguai" },
          { dim: "tipo", val: "VINHO TINTO" },
        ],
      },
    });
  });

  it.each([
    "quais os destinos da exportação da Bodega Norton?",
    "Quais são os destinos das Bodegas Norton?",
    "quais os paises de destino do exportador: Bodega Norton?",
    "Para quem a Bodega Norton exporta?",
    "Para quem exporta a Bodega Norton?",
    "Para onde a Bodega Norton exporta?",
  ])("routes an Argentina exporter destination follow-up deterministically: %s", question => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "exportador",
      dimensions: ["exportador"],
      filters: [],
      rank_by: "value",
      ano: 2025,
      top_n: 15,
    };
    const inferred = inferDedicatedExportDestinationIntent(question, previous);
    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "pais_destino",
      dimensions: ["pais_destino"],
      filters: [{ dim: "exportador", val: "BODEGA NORTON" }],
      rank_by: "value",
      ano: 2025,
      follow_up: true,
      clear_filters: true,
      clear_period: false,
    });
    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      question,
      "EXP_ARGENTINA",
    );
    expect(validateMarketQueryIntent(merged, "EXP_ARGENTINA")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "pais_destino",
        filters: [{ dim: "exportador", val: "BODEGA NORTON" }],
        ano: 2025,
      },
    });
  });

  it("extracts an exporter without a bodega prefix from a recipient-style question", () => {
    const inferred = inferDedicatedExportDestinationIntent("Para quem a FECOVITA exporta?");

    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "pais_destino",
      dimensions: ["pais_destino"],
      filters: [{ dim: "exportador", val: "FECOVITA" }],
      clear_filters: true,
    });
  });

  it("keeps a short Argentina export follow-up on the exporter dimension", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "pais_destino",
      dimensions: ["pais_destino"],
      filters: [{ dim: "exportador", val: "BODEGA NORTON" }],
      rank_by: "value",
      ano: 2025,
      top_n: 15,
    };
    const inferred = inferDedicatedTradeActorRankingIntent(
      "quais os principais exportadores?",
      "EXP_ARGENTINA",
      previous,
    );

    expect(inferred).toMatchObject({
      action: "ranking",
      dimension: "exportador",
      dimensions: ["exportador"],
      filters: [],
      unsupported_filters: [],
      remove_filter_dimensions: ["exportador", "importador", "distribuidor"],
    });
    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "quais os principais exportadores?",
      "EXP_ARGENTINA",
    );
    expect(validateMarketQueryIntent(merged, "EXP_ARGENTINA")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "exportador",
        filters: [],
        ano: 2025,
      },
    });
  });

  it("accepts and preserves exactly six simultaneous filters", () => {
    const filters = [
      { dim: "pais_origem", val: "Argentina" },
      { dim: "tipo", val: "TINTO" },
      { dim: "seg", val: "PREMIUM" },
      { dim: "uva", val: "MALBEC" },
      { dim: "continente", val: "AMERICA DO SUL" },
      { dim: "formato_garrafa", val: "0.75" },
    ];
    const result = validateMarketQueryIntent(ranking({ filters }), "market_brasil_imports");

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.intent.filters).toEqual(filters);
    expect((buildValidatedToolArgs(result.intent, "market_brasil_imports").filters as unknown[])).toHaveLength(6);
  });

  it("asks which criteria to keep instead of truncating an eleventh Brasil Imports filter", () => {
    const result = validateMarketQueryIntent(ranking({
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "tipo", val: "TINTO" },
        { dim: "seg", val: "PREMIUM" },
        { dim: "uva", val: "MALBEC" },
        { dim: "continente", val: "AMERICA DO SUL" },
        { dim: "formato_garrafa", val: "0.75" },
        { dim: "distribuicao", val: "DISTRIBUIDOR" },
        { dim: "marca", val: "RESERVA" },
        { dim: "rotulo", val: "CLÁSSICO" },
        { dim: "regiao", val: "MENDOZA" },
        { dim: "subregiao", val: "LUJAN DE CUYO" },
      ],
    }), "market_brasil_imports");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/até 10 filtros/i);
  });

  it("blocks an unsupported dedicated-table dimension", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "marca",
    }), "EXP_BRASIL");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/não existe nesta base/i);
  });

  it("blocks an unknown filter instead of running a general ranking", () => {
    const result = validateMarketQueryIntent(ranking({
      unsupported_filters: ["região vinícola"],
    }), "EXP_ARGENTINA");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toContain("região vinícola");
  });

  it("asks for clarification on low-confidence or ambiguous interpretations", () => {
    const result = validateMarketQueryIntent(ranking({
      confidence: 0.45,
      ambiguities: ["Catena Zapata pode ser produtor ou rótulo"],
    }), "market_brasil_imports");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toContain("Catena Zapata");
  });

  it("does not allow a circular ranking/filter pair", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "tipo",
      filters: [{ dim: "tipo", val: "TINTO" }],
    }), "market_brasil_imports");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/mistura o nome procurado com o tipo de informação solicitado/i);
  });

  it("does not silently combine conflicting values for the same filter", () => {
    const result = validateMarketQueryIntent(ranking({
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "pais_origem", val: "Chile" },
      ],
    }), "market_brasil_imports");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/mais de um valor/i);
  });

  it("keeps a single requested month bounded to itself", () => {
    const result = validateMarketQueryIntent(ranking({
      ano: 2025,
      mes: 3,
      mes_fim: null,
    }), "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: { ano: 2025, mes: 3, mes_fim: 3 },
    });
  });

  it("blocks a month filter when the deployed RPC cannot apply it", () => {
    const result = validateMarketQueryIntent(ranking({
      dimension: "exportador",
      mes: 3,
    }), "EXP_ARGENTINA");

    expect(result.status).toBe("clarify");
    if (result.status !== "clarify") return;
    expect(result.message).toMatch(/mês nesta base/i);
  });

  it("passes non-ranking analyses through to the existing tool loop", () => {
    expect(validateMarketQueryIntent({ action: "other" }, "market_brasil_imports"))
      .toEqual({ status: "passthrough" });
  });
});

describe("deterministic follow-up merging", () => {
  const previous: ValidatedRankingIntent = {
    action: "ranking",
    dimension: "rotulo",
    filters: [
      { dim: "pais_origem", val: "Argentina" },
      { dim: "produtor", val: "Catena Zapata" },
      { dim: "tipo", val: "TINTO" },
    ],
    rank_by: "value",
    ano: 2024,
    top_n: 10,
    preco_min_usd: 53,
    preco_max_usd: 61,
  };

  it.each([
    "Quais são os tipos? Tinto, rosé e branco",
    "Quais são as cores? Tinto, rose e branco",
    "Quais os tipos de vinho: tintos, roses, brancos",
    "E tipos? Branco e tinto",
  ])("ranks wine types from examples while preserving the Petit Chablis scope: %s", question => {
    const petitChablisScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "pais_origem", val: "FRANCA" },
        { dim: "doc", val: "PETIT CHABLIS" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      rank_by: "value",
      ano: 2025,
      top_n: 15,
    };
    // Reproduces the model interpreting the examples as restrictive filters.
    const modelMistake = ranking({
      dimension: "tipo",
      dimensions: ["tipo"],
      filters: [
        { dim: "tipo", val: "TINTO" },
        { dim: "tipo", val: "ROSE" },
        { dim: "tipo", val: "BRANCO" },
      ],
      ano: null,
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      modelMistake,
      petitChablisScope,
      question,
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "tipo",
      dimensions: ["tipo"],
      ano: 2025,
      filters: [
        { dim: "pais_origem", val: "FRANCA" },
        { dim: "doc", val: "PETIT CHABLIS" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    });
    expect(validateMarketQueryIntent(merged, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "tipo" } });
  });

  it("turns labels of a named producer into a label ranking inside the prior producer scope", () => {
    const producerScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
      rank_by: "value",
      top_n: 15,
    };
    // This reproduces the model mistake that previously caused the circular
    // "item ranqueado também foi usado como filtro" clarification.
    const modelMistake = ranking({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "produtor", val: "Millan" }],
      ano: null,
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      modelMistake,
      producerScope,
      "quais os rótulos de Millan em 2025?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      ano: 2025,
      filters: [
        { dim: "pais_origem", val: "ARGENTINA" },
        { dim: "produtor", val: "Millan" },
      ],
    });
    expect(validateMarketQueryIntent(merged, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "rotulo", ano: 2025 } });
  });

  it("keeps every validated filter in an annual-evolution follow-up", () => {
    const scoped = inheritValidatedTimeSeriesScope(
      "get_trending",
      {
        dimension: "rotulo",
        ano_base: 2024,
        ano_cmp: 2025,
        filter_dim: "pais_origem",
        filter_val: "Chile",
      },
      previous,
      "E a evolução anual de 2025 x 2024?",
      "market_brasil_imports",
    );

    expect(scoped).toMatchObject({
      dimension: "rotulo",
      rank_by: "value",
      filters: [
        { dim: "pais_origem", val: "Chile" },
        { dim: "produtor", val: "Catena Zapata" },
        { dim: "tipo", val: "TINTO" },
      ],
    });
  });

  it("validates, persists and executes an inherited multi-year range", () => {
    const validation = validateMarketQueryIntent({
      action: "ranking",
      dimension: "doc",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      rank_by: "value",
      ano_inicio: 2024,
      ano_fim: 2026,
      confidence: 0.99,
    }, "market_brasil_imports");
    expect(validation).toMatchObject({
      status: "ready",
      intent: { ano: undefined, ano_inicio: 2024, ano_fim: 2026 },
    });
    if (validation.status !== "ready") throw new Error("Expected ready intent");
    expect(parseStoredValidatedRankingIntent(
      validation.intent,
      "market_brasil_imports",
    )).toMatchObject({ ano_inicio: 2024, ano_fim: 2026 });
    expect(buildValidatedToolArgs(
      validation.intent,
      "market_brasil_imports",
    )).toMatchObject({ ano_inicio: 2024, ano_fim: 2026 });
  });

  it("persists Últimos 3 anos before confirming a producer share ranking", () => {
    const question = "Por favor, mostre o Ranking de Produtores considerando Volume e Valor e Preço Médio no período: Últimos 3 anos. Aplicar os seguintes filtros: Da França de Bordeaux";
    const periodIntent = applyBrasilImportsDefaultEvolutionPeriod({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "regiao", val: "BORDEAUX" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
    }, question);

    expect(isGlobalEvolutionQuestion(question)).toBe(true);
    expect(periodIntent).toMatchObject({
      ano: null,
      ano_inicio: 2024,
      ano_fim: 2026,
    });
    const validation = validateMarketQueryIntent(periodIntent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(validation.intent).toMatchObject({
      dimension: "produtor",
      rank_metrics: ["value", "volume"],
      ano_inicio: 2024,
      ano_fim: 2026,
    });
  });

  it("treats Evolução do Mercado for France and Bordeaux as a public aggregate", () => {
    const question = "Por favor, mostre o Evolução do Mercado considerando Volume e Valor e Preço Médio no período: Últimos 3 anos. Aplicar os seguintes filtros: Da França de Bordeaux";
    const repaired = repairBrasilImportsRegionAndDocEvolutionIntent({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      filters: [
        { dim: "regiao", val: "BORDEAUX" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "value",
      top_n: 50,
      confidence: 0.8,
    }, question);

    expect(repaired).toMatchObject({
      action: "ranking",
      dimension: "regiao",
      dimensions: ["regiao"],
      rank_metrics: ["value", "volume"],
      single_value: true,
      follow_up: false,
      clear_filters: true,
    });
    expect(validateMarketQueryIntent(
      applyBrasilImportsDefaultEvolutionPeriod(repaired, question),
      "market_brasil_imports",
    )).toMatchObject({
      status: "ready",
      intent: {
        dimension: "regiao",
        ano_inicio: 2024,
        ano_fim: 2026,
        single_value: true,
      },
    });
  });

  it("round-trips a confirmed producer ranking with both metrics", () => {
    const validation = validateMarketQueryIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
    }, "market_brasil_imports");
    if (validation.status !== "ready") throw new Error("Expected ready intent");

    expect(parseStoredValidatedRankingIntent(
      validation.intent,
      "market_brasil_imports",
    )).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      top_n: 15,
    });
  });

  it("round-trips every required field of a confirmed composite plan", () => {
    const stored = parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "distribuidor"],
      filters: [
        { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "regiao", val: "RIOJA" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      comparison_years: [2025, 2026],
      ano_inicio: 2025,
      ano_fim: 2026,
      rolling_months: 12,
      top_n: 10,
    }, "market_brasil_imports");

    expect(stored).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor", "distribuidor"],
      rank_metrics: ["value", "volume"],
      comparison_years: [2025, 2026],
      ano_inicio: 2025,
      ano_fim: 2026,
      rolling_months: 12,
      top_n: 10,
    });
    expect(stored?.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "regiao", val: "RIOJA" },
    ]));
  });

  it("rejects incomplete or mutated stored confirmation plans", () => {
    expect(parseStoredValidatedRankingIntent(
      { dimension: "produtor" },
      "market_brasil_imports",
    )).toBeNull();

    expect(parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "distribuidor"],
      filters: [
        { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "regiao", val: "RIOJA" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      comparison_years: [2025, 2026],
      ano_inicio: 2025,
      ano_fim: 2026,
      rolling_months: 121,
      top_n: 10,
    }, "market_brasil_imports")).toBeNull();

    expect(parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      rank_by: "value",
      rank_metrics: ["value", "unsupported"],
      top_n: 10,
    }, "market_brasil_imports")).toBeNull();

    expect(parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      rank_by: "value",
      top_n: 10,
      single_value: "yes",
    }, "market_brasil_imports")).toBeNull();

    expect(parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "pais_base",
      dimensions: ["pais_base"],
      filters: [],
      rank_by: "value",
      top_n: 10,
      country_scope: ["Brasil", 42],
      country_scope_label: "América do Sul",
    }, "market_global")).toBeNull();

    expect(parseStoredValidatedRankingIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [],
      rank_by: "value",
      top_n: 10,
      unsupported_dimensions: ["campo_inventado"],
    }, "market_brasil_imports")).toBeNull();
  });

  it("keeps the producer ranking and applies a requested quarter", () => {
    const scoped: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "distribuidor", val: "VINOTERRA" }],
      rank_by: "value",
      ano: 2026,
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      { action: "other", filters: [] },
      scoped,
      "E de quem a Vinoterra importou nesse segundo trimestre?",
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "distribuidor", val: "VINOTERRA" }],
      ano: 2026,
      mes: 4,
      mes_fim: 6,
      rank_by: "value",
    });
    expect(validateMarketQueryIntent(merged, "market_brasil_imports"))
      .toMatchObject({ status: "ready", intent: { dimension: "produtor", ano: 2026, mes: 4, mes_fim: 6 } });
  });

  it("allows an explicit whole-market request to clear the inherited scope", () => {
    expect(inheritValidatedTimeSeriesScope(
      "get_time_series",
      { dimension: "produtor", ano_inicio: 2024, ano_fim: 2025 },
      previous,
      "E a evolução anual do mercado completo?",
      "market_brasil_imports",
    )).toEqual({ dimension: "produtor", ano_inicio: 2024, ano_fim: 2025 });
  });

  it("lists countries of origin without keeping a circular inherited country filter", () => {
    const inferred = inferBrasilImportsCountryOfOriginRankingIntent("E os países de origem?");
    expect(inferred).toMatchObject({
      dimension: "pais_origem",
      dimensions: ["pais_origem"],
      follow_up: true,
      remove_filter_dimensions: ["pais_origem"],
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "E os países de origem?",
      "market_brasil_imports",
    );
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "pais_origem",
        filters: [
          { dim: "produtor", val: "Catena Zapata" },
          { dim: "tipo", val: "TINTO" },
        ],
        ano: 2024,
      },
    });
  });

  it("changes a validated scope to importer ranking while retaining its period", () => {
    const inferred = inferBrasilImportsImporterRankingIntent("E como ficou o ranking de importadores?");
    expect(inferred).toMatchObject({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      follow_up: true,
      remove_filter_dimensions: ["distribuidor"],
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      "E como ficou o ranking de importadores?",
      "market_brasil_imports",
    );
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "distribuidor",
        filters: [
          { dim: "pais_origem", val: "Argentina" },
          { dim: "produtor", val: "Catena Zapata" },
          { dim: "tipo", val: "TINTO" },
        ],
        ano: 2024,
      },
    });
  });

  it("excludes whole importer cohorts when the follow-up negates Chilean origin", () => {
    const question = "E quais importadores não importaram chileno?";
    const inferred = inferBrasilImportsImporterRankingIntent(question);
    expect(inferBrasilImportsImporterRankingIntent("Quais importadores, exclua Chile?")?.exclude_filters)
      .toEqual([{ dim: "pais_origem", val: "CHILE" }]);
    expect(inferBrasilImportsImporterRankingIntent("Quais importadores, não exclua Chile?")?.exclude_filters)
      .toBeUndefined();
    expect(inferred).toMatchObject({
      dimension: "distribuidor",
      exclude_filters: [{ dim: "pais_origem", val: "CHILE" }],
      remove_filter_dimensions: ["distribuidor", "pais_origem"],
    });

    const merged = mergeMarketQueryIntentWithPrevious(
      inferred!,
      previous,
      question,
      "market_brasil_imports",
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, inferred!, previous);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(merged, constraints);
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    if (validation.status !== "ready") throw new Error(JSON.stringify({
      validation,
      merged,
      constraints,
      enforced: enforced.intent,
    }));
    expect(validation).toMatchObject({
      status: "ready",
      intent: {
        dimension: "distribuidor",
        filters: [
          { dim: "produtor", val: "Catena Zapata" },
          { dim: "tipo", val: "TINTO" },
        ],
        exclude_filters: [{ dim: "pais_origem", val: "CHILE" }],
        ano: 2024,
      },
    });
    expect(buildValidatedToolArgs(validation.intent, "market_brasil_imports").exclude_filters)
      .toEqual([{ dim: "pais_origem", val: "CHILE" }]);
    expect(parseStoredValidatedRankingIntent(validation.intent, "market_brasil_imports"))
      .toMatchObject({ exclude_filters: [{ dim: "pais_origem", val: "CHILE" }] });
    expect(formatMarketIntentConfirmation(validation.intent, "pt-BR").answer)
      .toContain("Excluir importadores com compras de origem: CHILE no período");
  });

  it("allows Top 100 only for Brasil Importação rankings", () => {
    const imports = validateMarketQueryIntent(ranking({
      dimension: "distribuidor",
      top_n: 100,
    }), "market_brasil_imports");
    expect(imports).toMatchObject({ status: "ready", intent: { top_n: 100 } });

    expect(marketAiRankingMaxLimit("market_brasil_imports")).toBe(100);
    expect(marketAiRankingMaxLimit("market_brasil_retail")).toBe(50);
  });

  it("moves model-returned year and month filters into period fields", () => {
    const repaired = normalizeStructuredPeriodFilters(ranking({
      dimension: "distribuidor",
      filters: [
        { dim: "ano", val: "2026" },
        { dim: "mes", val: "1" },
        { dim: "mes_fim", val: "6" },
      ],
    }));
    expect(repaired).toMatchObject({
      filters: [],
      ano: 2026,
      mes: 1,
      mes_fim: 6,
    });
    expect(validateMarketQueryIntent(repaired, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: { dimension: "distribuidor", ano: 2026, mes: 1, mes_fim: 6 },
    });
  });

  it("overrides only the filter mentioned in the follow-up", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: null,
      filters: [{ dim: "pais_origem", val: "Espanha" }],
      ano: 2025,
      follow_up: false,
    }), previous, "E da Espanha em 2025?", "market_brasil_imports");
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        ano: 2025,
        filters: [
          { dim: "pais_origem", val: "Espanha" },
          { dim: "produtor", val: "Catena Zapata" },
          { dim: "tipo", val: "TINTO" },
        ],
      },
    });
  });

  it("applies a filter-only transition without ranking the filtered origin", () => {
    const whiteWineScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "tipo", val: "BRANCO" }],
      rank_by: "value",
      ano: 2025,
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "pais_origem",
        dimensions: ["pais_origem"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        ano: 2024,
      }),
      whiteWineScope,
      "filtrar apenas origem França",
      "market_brasil_imports",
    );
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [
          { dim: "tipo", val: "BRANCO" },
          { dim: "pais_origem", val: "FRANÇA" },
        ],
        ano: 2025,
        rank_by: "value",
      },
    });
  });

  it("maps a misspelled 'filtar apenas vinho' follow-up only to the wine category", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "doc",
      dimensions: ["doc"],
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "regiao", val: "TOSCANA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "doc",
        dimensions: ["doc"],
        filters: [
          { dim: "tipo", val: "VINHO" },
          { dim: "descricao_ncm", val: "VINHOS" },
        ],
      }),
      previous,
      "filtar apenas vinho",
      "market_brasil_imports",
    );
    expect(merged.filters).toEqual([
      { dim: "pais_origem", val: "ITÁLIA" },
      { dim: "regiao", val: "TOSCANA" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ]);
  });

  it("ignores model mutators that conflict with a filter-only transition", () => {
    const whiteWineScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      filters: [{ dim: "tipo", val: "BRANCO" }],
      rank_by: "volume",
      ano: 2025,
      top_n: 10,
      preco_min_usd: 30,
      preco_max_usd: 50,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "pais_origem",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        clear_filters: true,
        clear_period: true,
        remove_filter_dimensions: ["tipo"],
        preco_min_usd: 1,
        preco_max_usd: 2,
      }),
      whiteWineScope,
      "filtrar apenas origem França",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "produtor",
      filters: [
        { dim: "tipo", val: "BRANCO" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "volume",
      ano: 2025,
      preco_min_usd: 30,
      preco_max_usd: 50,
      clear_filters: false,
      clear_period: false,
      remove_filter_dimensions: [],
    });
  });

  it("preserves every filter when a follow-up changes only the period", () => {
    const merged = mergeMarketQueryIntentWithPrevious({
      action: "other",
      ano: 2025,
      follow_up: false,
    }, previous, "Em 2025?", "market_brasil_imports");
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        ano: 2025,
        filters: previous.filters,
      },
    });
  });

  it("preserves a validated exact price range in a follow-up", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: null,
      filters: [],
      ano: 2025,
      follow_up: true,
    }), previous, "E em 2025?", "market_brasil_imports");
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");
    expect(result).toMatchObject({
      status: "ready",
      intent: { preco_min_usd: 53, preco_max_usd: 61, ano: 2025 },
    });
  });

  it("inherits a validated scope for an annual evolution, but not for a new filtered temporal query", () => {
    const temporalFollowUp: RawMarketQueryIntent = {
      action: "other",
      filters: [],
    };
    expect(shouldInheritValidatedScopeForTemporalQuery(
      temporalFollowUp,
      previous,
      "Como evoluiu anualmente?",
    )).toBe(true);
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [], follow_up: true },
      previous,
      "E quais os principais DOC da região do Alentejo?",
    )).toBe(false);

    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [{ dim: "pais_origem", val: "Chile" }] },
      previous,
      "E a evolução anual dos vinhos do Chile?",
    )).toBe(false);
    expect(shouldInheritValidatedScopeForTemporalQuery(
      temporalFollowUp,
      previous,
      "Nova consulta: evolução anual sem filtros",
    )).toBe(false);
    expect(shouldInheritValidatedScopeForTemporalQuery(
      temporalFollowUp,
      previous,
      "Evolução anual no geral, sem filtros",
    )).toBe(false);
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [], follow_up: true, clear_filters: true },
      previous,
      "Clear the filters and show the annual trend",
    )).toBe(false);
  });

  it.each([
    "Qual o tamanho do mercado brasileiro em 2025?",
    "Qual foi o volume e o valor da importação do Brasil em 2025?",
    "Qual foi o crescimento das importações do Brasil em 2024 x 2025?",
  ])("does not inject a prior entity into a market-wide time-series tool: %s", question => {
    const args = { metric: "both", ano_inicio: 2024, ano_fim: 2025 };
    expect(inheritValidatedTimeSeriesScope(
      "get_time_series",
      args,
      {
        action: "ranking",
        dimension: "distribuidor",
        dimensions: ["distribuidor"],
        filters: [{ dim: "distribuidor", val: "EXEMPLO" }],
        rank_by: "value",
        top_n: 15,
      },
      question,
      "market_brasil_imports",
    )).toEqual(args);
  });

  it("removes an active OR-filter dimension and preserves unrelated filters", () => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "tipo", val: "TINTO" }],
      or_filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "pais_origem", val: "ITÁLIA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      { action: "clarify", filters: [], clarification: "Qual origem?", confidence: 0.4 },
      pending,
      "Remover país de origem",
      "market_brasil_imports",
    );

    expect(merged.filters).toEqual([{ dim: "tipo", val: "TINTO" }]);
    expect(merged.or_filters).toBeUndefined();
  });

  it.each([
    "Sem produtor definido",
    "Mostrar ranking sem dados estimados de origem",
    "Remover categoria premium",
    "Remover país de origem inexistente",
  ])("does not reinterpret ambiguous or ineffective text as a filter removal: %s", question => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "tipo", val: "TINTO" }],
      rank_by: "value",
      top_n: 15,
    };
    const raw: RawMarketQueryIntent = {
      action: "clarify",
      filters: [],
      clarification: "Preciso confirmar.",
      confidence: 0.4,
    };
    expect(mergeMarketQueryIntentWithPrevious(
      raw,
      pending,
      question,
      "market_brasil_imports",
    )).toMatchObject({ action: "clarify" });
  });

  it("replaces a prior exact price range only when the user explicitly asks for another", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: null,
      filters: [],
      follow_up: true,
    }), previous, "E entre US$ 70 e US$ 99?", "market_brasil_imports");
    expect(merged).toMatchObject({ preco_min_usd: 70, preco_max_usd: 99 });
  });

  it("clears inherited filters only when explicitly requested", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: null,
      filters: [],
      follow_up: false,
      clear_filters: true,
    }), previous, "E no geral?", "market_brasil_imports");
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: { dimension: "rotulo", filters: [] },
    });
  });

  it("starts a clean ranking scope only after an explicit reset instruction", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "Chile" }],
      follow_up: false,
    }), previous, "Nova consulta: top produtores do Chile", "market_brasil_imports");

    expect(merged).toMatchObject({
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "Chile" }],
    });
  });

  it("starts a clean scope when a new ranking subject is explicit", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "Chile" }],
      follow_up: false,
    }), previous, "Quais são os principais produtores do Chile?", "market_brasil_imports");

    expect(merged).toMatchObject({
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "Chile" }],
      clear_filters: true,
    });
  });

  it("starts a clean scope for a short dimension-led query without a verb", () => {
    const prior: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "descricao_ncm", val: "CHAMPANHA" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: "marca",
      filters: [
        { dim: "subregiao", val: "CHABLIS" },
        { dim: "tipo", val: "BRANCO" },
      ],
      follow_up: false,
    }), prior, "marcas, branco, chablis", "market_brasil_imports");

    expect(merged).toMatchObject({
      clear_filters: true,
      filters: [
        { dim: "subregiao", val: "CHABLIS" },
        { dim: "tipo", val: "BRANCO" },
      ],
    });
  });

  it("keeps the prior scope for a conjunction follow-up", () => {
    const merged = mergeMarketQueryIntentWithPrevious(ranking({
      dimension: "rotulo",
      filters: [{ dim: "pais_origem", val: "Espanha" }],
      follow_up: false,
    }), previous, "E da Espanha em 2025?", "market_brasil_imports");

    expect(merged.filters).toEqual([
      { dim: "pais_origem", val: "Espanha" },
      { dim: "produtor", val: "Catena Zapata" },
      { dim: "tipo", val: "TINTO" },
    ]);
  });

  it("keeps Portugal and TINTO when a follow-up changes only the ranking dimension", () => {
    const portugalTinto: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "tipo", val: "TINTO" },
      ],
      rank_by: "value",
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: "marca", filters: [], follow_up: true }),
      portugalTinto,
      "E a marca?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "marca",
      filters: portugalTinto.filters,
    });
  });

  it("keeps every prior result dimension when a multi-ranking follow-up changes only the period", () => {
    const previousMulti: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "descricao_ncm",
      dimensions: ["descricao_ncm", "produtor", "distribuidor"],
      filters: [{ dim: "pais_origem", val: "ITÁLIA" }, { dim: "tipo", val: "TINTO" }],
      rank_by: "value",
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({ dimension: null, dimensions: [], ano: 2025, filters: [], follow_up: true }),
      previousMulti,
      "E em 2025?",
      "market_brasil_imports",
    );
    const result = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(result).toMatchObject({
      status: "ready",
      intent: {
        dimensions: ["descricao_ncm", "produtor", "distribuidor"],
        filters: previousMulti.filters,
        ano: 2025,
      },
    });
  });

  it("removes an origin filter from a pending plan without asking for a replacement", () => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "ESTADOS UNIDOS" }],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      {
        action: "clarify",
        filters: [],
        clarification: "Qual o novo país de origem?",
        confidence: 0.4,
      },
      pending,
      "Remover: pais_origem: ESTADOS UNIDOS",
      "market_brasil_imports",
    );
    const validated = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(validated).toMatchObject({
      status: "ready",
      intent: {
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [],
        rank_metrics: ["value", "volume"],
        ano_inicio: 2024,
        ano_fim: 2026,
      },
    });
  });

  it("removes a producer filter while preserving the remaining confirmed scope", () => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "descricao_ncm", val: "ESPUMANTES" },
        { dim: "produtor", val: "EXEMPLO" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 15,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      {
        action: "clarify",
        filters: [],
        clarification: "Qual produtor?",
        confidence: 0.5,
      },
      pending,
      "Desconsiderar produtor",
      "market_brasil_imports",
    );
    const validated = validateMarketQueryIntent(merged, "market_brasil_imports");

    expect(validated).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
        rank_metrics: ["value", "volume"],
        ano_inicio: 2024,
        ano_fim: 2026,
      },
    });
  });

  it.each([
    "Qual o tamanho do mercado brasileiro em 2025?",
    "Qual foi o volume e o valor da importação do Brasil em 2025?",
    "Qual foi o crescimento das importações do Brasil em 2024 x 2025?",
  ])("does not inherit a prior entity scope for a market-wide aggregate: %s", question => {
    expect(shouldInheritValidatedScopeForTemporalQuery(
      { action: "other", filters: [], follow_up: true },
      {
        action: "ranking",
        dimension: "distribuidor",
        dimensions: ["distribuidor"],
        filters: [{ dim: "distribuidor", val: "EXEMPLO" }],
        rank_by: "value",
        top_n: 15,
      },
      question,
    )).toBe(false);
  });

  it("changes only the period even when the model repeats unrelated dimensions and filters", () => {
    const previousProducerScope: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "tipo", val: "BRANCO" },
      ],
      rank_by: "volume",
      ano: 2024,
      top_n: 10,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo", "distribuidor"],
        filters: [{ dim: "distribuidor", val: "World Wine" }],
        rank_by: "value",
        ano: 2025,
      }),
      previousProducerScope,
      "e 2025",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: previousProducerScope.filters,
      rank_by: "volume",
      ano: 2025,
    });
  });

  it("ignores model mutators that conflict with a year-only transition", () => {
    const previousMonthly: ValidatedRankingIntent = {
      ...previous,
      mes: 2,
      mes_fim: 4,
    };
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "distribuidor",
        filters: [{ dim: "distribuidor", val: "World Wine" }],
        ano: 2025,
        mes: 8,
        mes_fim: 11,
        top_n: 3,
        rank_by: "value",
        clear_filters: true,
        clear_period: true,
        remove_filter_dimensions: ["pais_origem", "tipo"],
        preco_min_usd: 1,
        preco_max_usd: 2,
      }),
      previousMonthly,
      "e 2025",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: previousMonthly.dimension,
      filters: previousMonthly.filters,
      rank_by: previousMonthly.rank_by,
      ano: 2025,
      mes: 2,
      mes_fim: 4,
      top_n: previousMonthly.top_n,
      preco_min_usd: previousMonthly.preco_min_usd,
      preco_max_usd: previousMonthly.preco_max_usd,
      clear_filters: false,
      clear_period: false,
      remove_filter_dimensions: [],
    });
  });

  it("does not mistake an explicit apenas distributor ranking for a filter command", () => {
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "distribuidor",
        dimensions: ["distribuidor"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        follow_up: true,
      }),
      previous,
      "Apenas os principais distribuidores da França",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      clear_filters: true,
    });
  });

  it("starts a new explicit distributor question even when the model marks it as a follow-up", () => {
    const merged = mergeMarketQueryIntentWithPrevious(
      ranking({
        dimension: "distribuidor",
        dimensions: ["distribuidor"],
        filters: [{ dim: "produtor", val: "ZENITH" }],
        follow_up: true,
      }),
      previous,
      "Qual é o distribuidor do produtor ZENITH?",
      "market_brasil_imports",
    );

    expect(merged).toMatchObject({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "produtor", val: "ZENITH" }],
      clear_filters: true,
    });
  });

  it("restores only a still-valid server intent from session metadata", () => {
    expect(parseStoredValidatedRankingIntent(previous, "market_brasil_imports"))
      .toMatchObject(previous);
    expect(parseStoredValidatedRankingIntent(previous, "EXP_BRASIL")).toBeNull();
  });
});

describe("intent prompt and confirmation", () => {
  it("advertises the four executable Global share dimensions, not unavailable company data", () => {
    expect(getSupportedIntentDimensions("market_global")).toEqual([
      "pais_base", "pais_origem", "categoria_hts", "codigo_hts",
    ]);
    expect(buildIntentInterpreterPrompt("market_global")).toContain(
      "DIMENSÕES CANÔNICAS SUPORTADAS: pais_base, pais_origem, categoria_hts, codigo_hts",
    );
  });

  it("uses only BASE_PROFILE dimensions executable by the deployed RPC", () => {
    expect(getSupportedIntentDimensions("EXP_BRASIL")).toEqual([
      "tipo", "pais_destino", "estado", "segmento",
    ]);
    expect(buildIntentInterpreterPrompt("EXP_BRASIL")).toContain(
      "DIMENSÕES CANÔNICAS SUPORTADAS: tipo, pais_destino, estado, segmento",
    );
  });

  it("keeps every advertised query dimension in lockstep with its RPC map", () => {
    for (const [tableName, profile] of Object.entries(BASE_PROFILE)) {
      if (!profile.queryDimensions) continue;
      const rpcDimensions = new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
      for (const logicalDim of profile.queryDimensions) {
        expect(
          rpcDimensions.has(normalizeIntentDimensionForRpc(logicalDim, tableName)),
          `${tableName}.${logicalDim} must exist in its filtered RPC dmap`,
        ).toBe(true);
      }
    }
  });

  it("does not advertise dimensions silently ignored by dedicated RPCs", () => {
    expect(getSupportedIntentDimensions("EXP_BRASIL")).not.toContain("porto");
    expect(getSupportedIntentDimensions("EXP_ARGENTINA")).not.toContain("garrafa");
    expect(getSupportedIntentDimensions("IMP_COLOMBIA")).not.toContain("pais_procedencia");
    expect(getSupportedIntentDimensions("IMP_PANAMA")).not.toContain("pais_procedencia");
  });

  it("requires follow-ups to preserve confirmed filters", () => {
    const prompt = buildIntentInterpreterPrompt("market_brasil_imports");
    expect(prompt).toMatch(/preserve os filtros e a dimensão confirmados/i);
    expect(prompt).toMatch(/Nunca descarte um filtro/i);
  });

  it("extracts decimal USD ranges and rejects a real-denominated range", () => {
    expect(extractRequestedUsdPriceRange("faixa de preço entre US$ 53.50 e US$ 61.00/C9L"))
      .toEqual({ min: 53.5, max: 61 });
    expect(extractRequestedUsdPriceRange("quais os rótulos até 18,99"))
      .toEqual({ min: 0, max: 18.99 });
    expect(extractRequestedUsdPriceRange("preço acima de US$ 50"))
      .toEqual({ min: 50, max: 1_000_000 });
    expect(extractRequestedUsdPriceRange("entre R$ 53 e R$ 61")).toBeNull();
    expect(extractRequestedUsdPriceRange(
      "Mostre FOB, volume e US$/C9L, com rankings por valor e volume, com até 10 posições.",
    )).toBeNull();
  });

  it("removes a duplicate textual price-segment filter from an exact Brasil Imports range", () => {
    const question = "quais as principais marcas acima de 100 dólares";
    const corrected = enforceBrasilImportsExactPriceRangeIntent(
      enforceBrasilImportsBrandRankingIntent(ranking({
        dimension: "rotulo",
        filters: [{ dim: "segmento", val: "acima de 100" }],
      }), question),
      question,
    );

    expect(corrected).toMatchObject({
      dimension: "rotulo",
      filters: [],
      preco_min_usd: 100,
      preco_max_usd: 1_000_000,
    });
    expect(validateMarketQueryIntent(corrected, "market_brasil_imports")).toMatchObject({
      status: "ready",
      intent: {
        dimension: "rotulo",
        filters: [],
        preco_min_usd: 100,
        preco_max_usd: 1_000_000,
      },
    });
  });

  it("tells Mexico intent interpretation to use CIF/C9L", () => {
    expect(buildIntentInterpreterPrompt("IMP_MEXICO")).toContain("CIF/C9L, não FOB");
  });

  it("formats the server-validated understanding before the result", () => {
    const intent: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "Argentina" },
        { dim: "produtor", val: "Catena Zapata" },
      ],
      rank_by: "value",
      ano: 2025,
      top_n: 10,
    };

    expect(formatIntentConfirmation(intent, "pt")).toBe(
      "🔎 **Entendimento validado:** ranking de rótulos, com país de origem = Argentina; produtores = Catena Zapata; período = 2025.",
    );
    expect(formatIntentConfirmation(intent, "en")).toContain("**Validated understanding:**");
  });
});

describe("immutable explicit Brasil Importação constraints", () => {
  it("treats categoria Champagne as NCM only, not as the Champagne region", () => {
    const question = "Por favor, mostre o Ranking de Importadores para a categoria Champagne considerando Volume e Valor e Preço Médio no período: Últimos 3 anos.";
    const interpreted = ranking({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "descricao_ncm", val: "CHAMPANHA" },
        { dim: "regiao", val: "CHAMPAGNE" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
    );
    expect(constraints.filters).toContainEqual({
      dim: "descricao_ncm",
      val: "CHAMPANHA",
    });
    expect(constraints.filters).not.toContainEqual(
      expect.objectContaining({ dim: "regiao" }),
    );
    expect(constraints.protected_filter_dimensions).toContain("regiao");
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      interpreted,
      constraints,
    );
    expect(enforced.intent.filters).toEqual([
      { dim: "descricao_ncm", val: "CHAMPANHA" },
    ]);
  });

  it("preserves an explicitly requested Champagne region alongside the category", () => {
    const question = "Ranking por volume da categoria Champagne na região: Champagne";
    const interpreted = ranking({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "descricao_ncm", val: "CHAMPANHA" },
        { dim: "regiao", val: "CHAMPAGNE" },
      ],
      rank_by: "volume",
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
    );
    expect(constraints.filters).toEqual(
      expect.arrayContaining([
        { dim: "descricao_ncm", val: "CHAMPANHA" },
        { dim: "regiao", val: "CHAMPAGNE" },
      ]),
    );
  });

  it("does not erase a different inherited region when adding categoria Champagne", () => {
    const question = "E na categoria Champagne?";
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "regiao", val: "BORDEAUX" }],
      rank_by: "volume",
      top_n: 15,
    };
    const merged = ranking({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "regiao", val: "BORDEAUX" },
        { dim: "descricao_ncm", val: "CHAMPANHA" },
      ],
      rank_by: "volume",
      follow_up: true,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      merged,
      previous,
    );
    expect(constraints.protected_filter_dimensions).not.toContain("regiao");
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      merged,
      constraints,
    );
    expect(enforced.intent.filters).toEqual(
      expect.arrayContaining([
        { dim: "regiao", val: "BORDEAUX" },
        { dim: "descricao_ncm", val: "CHAMPANHA" },
      ]),
    );
  });

  it("does not erase an inherited Champagne region when adding the category", () => {
    const question = "E na categoria Champagne?";
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "regiao", val: "CHAMPAGNE" }],
      rank_by: "volume",
      top_n: 15,
    };
    const merged = ranking({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "regiao", val: "CHAMPAGNE" },
        { dim: "descricao_ncm", val: "CHAMPANHA" },
      ],
      rank_by: "volume",
      follow_up: true,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      merged,
      previous,
    );
    expect(constraints.protected_filter_dimensions).not.toContain("regiao");
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      merged,
      constraints,
    );
    expect(enforced.intent.filters).toEqual(
      expect.arrayContaining([
        { dim: "regiao", val: "CHAMPAGNE" },
        { dim: "descricao_ncm", val: "CHAMPANHA" },
      ]),
    );
  });

  it("turns 'rótulos mais importados da América do Sul' into one volume ranking and one continent filter", () => {
    const question = "Os rótulos mais importados da América do Sul?";
    const interpreted = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo", "distribuidor"],
        filters: [{ dim: "pais_origem", val: "AMERICA DO SUL" }],
        rank_by: "value",
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      interpreted,
      constraints,
    );
    expect(enforced.intent).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
      rank_by: "volume",
    });
    expect(enforced.intent.filters).not.toContainEqual(
      expect.objectContaining({ dim: "pais_origem" }),
    );
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(buildValidatedToolArgs(validation.intent, "market_brasil_imports"))
      .toMatchObject({
        dimension: "rotulo",
        filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
        rank_by: "volume",
      });
  });

  it("does not turn Europa into a distributor when ranking imported labels", () => {
    const question = "Quais os rótulos mais importados da Europa?";
    const interpreted = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [{ dim: "distribuidor", val: "EUROPA" }],
        rank_by: "value",
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      interpreted,
      constraints,
    );
    expect(enforced.intent).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "continente", val: "EUROPA" }],
      rank_by: "volume",
    });
    expect(enforced.intent.filters).not.toContainEqual(
      expect.objectContaining({ dim: "distribuidor" }),
    );
    expect(enforced.conflicts).toEqual(
      expect.arrayContaining([
        "explicit_constraint_changed:rank_by",
        "explicit_constraint_changed:filter:distribuidor",
      ]),
    );
    expect(removeBrasilImportsContinentActorFilters({
      ...enforced.intent,
      filters: [
        ...(enforced.intent.filters ?? []),
        { dim: "distribuidor", val: "EUROPA" },
      ],
    }).filters).toEqual([
      { dim: "continente", val: "EUROPA" },
    ]);
  });

  it("does not capture a continent alias as an explicit actor constraint", () => {
    const question = "“Quais os rótulos mais importados da América do Sul?”";
    const interpreted = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [{ dim: "distribuidor", val: "AMÉRICA DO SUL" }],
        rank_by: "value",
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
    );
    expect(constraints.filters).toEqual([
      { dim: "continente", val: "AMERICA DO SUL" },
    ]);
    expect(constraints.protected_filter_dimensions).toContain("distribuidor");
    expect(constraints.rank_by).toBe("volume");
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      interpreted,
      constraints,
    );
    expect(enforced.intent).toMatchObject({
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
      rank_by: "volume",
    });
  });

  it("does not restore a previous continent-shaped distributor through relationship inference", () => {
    const question = "“Quais os rótulos mais importados da Europa?”";
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "distribuidor", val: "EUROPA" }],
      rank_by: "value",
      top_n: 15,
    };
    const interpreted = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [{ dim: "distribuidor", val: "EUROPA" }],
        rank_by: "value",
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      interpreted,
      previous,
    );
    expect(constraints.filters).toEqual([
      { dim: "continente", val: "EUROPA" },
    ]);
    expect(constraints.rank_by).toBe("volume");
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      interpreted,
      constraints,
    );
    expect(enforced.intent.filters).toEqual([
      { dim: "continente", val: "EUROPA" },
    ]);
    expect(enforced.intent.rank_by).toBe("volume");
  });

  it("preserves a named producer when a follow-up adds a continent", () => {
    const previous: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "produtor", val: "CONCHA Y TORO" }],
      rank_by: "volume",
      top_n: 15,
    };
    const question = "E só na Europa?";
    const raw = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "rotulo",
        dimensions: ["rotulo"],
        filters: [],
        rank_by: "volume",
        follow_up: true,
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      raw,
      previous,
    );
    const merged = mergeMarketQueryIntentWithPrevious(
      raw,
      previous,
      question,
      "market_brasil_imports",
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      merged,
      constraints,
    );
    expect(enforced.intent.filters).toEqual([
      { dim: "produtor", val: "CONCHA Y TORO" },
      { dim: "continente", val: "EUROPA" },
    ]);
  });

  it("merges a continent-only revision into the pending complete plan before clarification", () => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [],
      rank_by: "volume",
      top_n: 15,
    };
    const revised = mergeMarketQueryIntentWithPrevious(
      {
        action: "clarify",
        filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
        missing_fields: ["dimension"],
      },
      pending,
      "Continente: América do Sul",
      "market_brasil_imports",
    );
    expect(revised).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
      rank_by: "volume",
    });
    expect(requireProgressiveMarketIntentClarification(
      revised,
      "Continente: América do Sul",
      "pt",
    ).action).toBe("ranking");
  });

  it("preserves an existing country when a revision adds its continent", () => {
    const pending: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      rank_by: "volume",
      top_n: 15,
    };
    const revised = mergeMarketQueryIntentWithPrevious(
      {
        action: "clarify",
        filters: [{ dim: "continente", val: "AMERICA DO SUL" }],
        missing_fields: ["dimension"],
      },
      pending,
      "Continente: América do Sul",
      "market_brasil_imports",
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      "Continente: América do Sul",
      revised,
      pending,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(revised, constraints);
    expect(enforced.intent.filters).toEqual([
      { dim: "pais_origem", val: "CHILE" },
      { dim: "continente", val: "AMERICA DO SUL" },
    ]);
  });

  it("keeps África do Sul as a country rather than broadening it to continent África", () => {
    const question = "Quais os principais produtores da África do Sul?";
    const interpreted = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "produtor",
        filters: [{ dim: "pais_origem", val: "AFRICA DO SUL" }],
      }),
      question,
    );
    expect(interpreted.filters).toEqual([
      { dim: "pais_origem", val: "AFRICA DO SUL" },
    ]);
    expect(captureBrasilImportsExplicitIntentConstraints(question, interpreted).filters)
      .toContainEqual({ dim: "pais_origem", val: "ÁFRICA DO SUL" });
  });

  it.each([
    ["Quem são os maiores produtores da América do Sul?", "AMERICA DO SUL"],
    ["Who are the biggest producers in South America?", "AMERICA DO SUL"],
    ["¿Quiénes son los mayores productores de América del Sur?", "AMERICA DO SUL"],
  ])("protects the explicit continent through confirmation and execution: %s", (question, continent) => {
    const raw = attachExplicitBrasilImportsContinentFilter(
      ranking({
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [],
      }),
      question,
    );
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, raw);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [],
      }),
      constraints,
    );
    expect(enforced.conflicts).toContain("explicit_constraint_changed:filter:continente");
    const validation = validateMarketQueryIntent(enforced.intent, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;
    expect(validation.intent.filters).toContainEqual({ dim: "continente", val: continent });
    expect(formatIntentConfirmation(validation.intent, "pt")).toContain("continente = AMERICA DO SUL");
    expect(buildValidatedToolArgs(validation.intent, "market_brasil_imports"))
      .toMatchObject({ filters: [{ dim: "continente", val: continent }] });
  });

  it("restores the explicit country and importer role after history or catalogs mutate them", () => {
    const question = "Quais os principais importadores da Argentina em 2024 e 2025?";
    const currentTurn = ranking({
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
      comparison_years: [2024, 2025],
      ano_inicio: 2024,
      ano_fim: 2025,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      currentTurn,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [{ dim: "produtor", val: "ARGENTINA" }],
        ano: 2026,
        comparison_years: undefined,
      }),
      constraints,
    );

    expect(enforced.intent).toMatchObject({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
      ano: undefined,
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
    });
    expect(enforced.conflicts).toEqual(expect.arrayContaining([
      "explicit_constraint_changed:dimension",
      "explicit_constraint_changed:filter:pais_origem",
      "explicit_constraint_changed:comparison_years",
    ]));
  });

  it("keeps an explicit country, metric and period intact through the final merge", () => {
    const question = "Evolução da França em valor e volume entre 2024 e 2025";
    const currentTurn = ranking({
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      currentTurn,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "pais_origem", val: "CHILE" }],
        rank_by: "volume",
        metric: "volume",
        ano_inicio: 2023,
        ano_fim: 2026,
      }),
      constraints,
    );

    expect(enforced.intent).toMatchObject({
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      metric: "both",
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
    });
    expect(enforced.conflicts.length).toBeGreaterThan(0);
  });

  it("clears an inherited comparison when the current turn explicitly asks for one year", () => {
    const question = "Principais importadores da Argentina em 2025";
    const currentTurn = ranking({
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
      ano: 2025,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, currentTurn);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "distribuidor",
        filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
        ano: 2025,
        ano_inicio: 2023,
        ano_fim: 2025,
        comparison_years: [2023, 2024, 2025],
      }),
      constraints,
    );

    expect(enforced.intent).toMatchObject({
      ano: 2025,
      ano_inicio: undefined,
      ano_fim: undefined,
      comparison_years: undefined,
    });
    expect(enforced.conflicts).toEqual(expect.arrayContaining([
      "explicit_constraint_changed:ano_inicio",
      "explicit_constraint_changed:ano_fim",
      "explicit_constraint_changed:comparison_years",
    ]));
  });

  it("does not report a conflict for an equivalent partially populated intent", () => {
    const question = "Principais importadores da Argentina em 2025";
    const currentTurn: RawMarketQueryIntent = {
      action: "ranking",
      dimension: "distribuidor",
      filters: [{ dim: "pais_origem", val: "ARGENTINA" }],
      rank_by: "value",
      ano: 2025,
    };
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, currentTurn);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      { ...currentTurn, dimensions: undefined },
      constraints,
    );

    expect(enforced.conflicts).toEqual([]);
    expect(enforced.intent.dimensions).toEqual(["distribuidor"]);
  });

  it("preserves the explicit commercial entity role while allowing canonical spelling", () => {
    const question = "Analise a marca Marqués de Cáceres em 2025";
    const currentTurn = ranking({
      dimension: "rotulo",
      filters: [{ dim: "produtor", val: "MARQUÉS DE CÁCERES" }],
      ano: 2025,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      currentTurn,
    );
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "distribuidor", val: "MARQUÉS DE CÁCERES" }],
        ano: 2024,
      }),
      constraints,
    );

    expect(enforced.intent.filters).toContainEqual({
      dim: "produtor",
      val: "MARQUÉS DE CÁCERES",
    });
    expect(enforced.intent.filters).not.toContainEqual({
      dim: "distribuidor",
      val: "MARQUÉS DE CÁCERES",
    });
    expect(enforced.intent.ano).toBe(2025);
    expect(enforced.conflicts).toContain("explicit_constraint_changed:filter:produtor");
  });

  it("preserves every scope in the exact composite brand request", () => {
    const question = "Faça uma análise da marca Marqués de Cáceres. Compare 2026 com 2025 e use os últimos 12 meses com dados fechados. Mostre a evolução de valor FOB, volume C9L e US$/C9L. Compare com as principais marcas de origem espanhola e da região de Rioja. Apresente rankings por valor e volume com até 10 posições e mostre os principais importadores/distribuidores relacionados à marca.";
    const currentTurn = ranking({
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [
        { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
        { dim: "pais_origem", val: "ESPANHA" },
      ],
      rank_by: "value",
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, currentTurn);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(currentTurn, constraints);

    expect(enforced.intent).toMatchObject({
      dimension: "produtor",
      dimensions: ["produtor", "distribuidor"],
      rank_metrics: ["value", "volume"],
      comparison_years: [2025, 2026],
      rolling_months: 12,
      top_n: 10,
    });
    expect(enforced.intent.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "regiao", val: "RIOJA" },
    ]));
  });

  it("routes the exact Marqués request to the composite executor before generic business analysis", () => {
    const question = "Faça uma análise da marca Marqués de Cáceres. Compare 2026 com 2025 e, se possível, use os últimos 12 meses com dados fechados. Mostre a evolução de valor FOB, volume C9L e US$/C9L. Compare a marca com as principais marcas de origem espanhola e, separadamente, com as principais marcas da região de Rioja. Apresente rankings por valor e volume, com até 10 posições, e inclua Marqués de Cáceres mesmo que esteja fora do top 10. Mostre também os principais importadores/distribuidores brasileiros relacionados à marca.";
    const raw = inferBrasilImportsCompositeBrandAnalysisIntent(question);
    const validation = validateMarketQueryIntent(raw, "market_brasil_imports");

    expect(raw).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "distribuidor"],
      rank_metrics: ["value", "volume"],
      comparison_years: [2025, 2026],
      rolling_months: 12,
      top_n: 10,
    });
    expect(raw?.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "regiao", val: "RIOJA" },
    ]));
    expect(validation).toMatchObject({
      status: "ready",
      intent: {
        dimension: "produtor",
        dimensions: ["produtor", "distribuidor"],
      },
    });
  });

  it("does not mistake Brasil as origin when it is explicitly the destination", () => {
    const question = "Quais vinhos os importadores trazem para o Brasil?";
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      question,
      ranking({ dimension: "rotulo", filters: [] }),
    );

    expect(constraints.filters).not.toContainEqual(
      expect.objectContaining({ dim: "pais_origem", val: "BRASIL" }),
    );
  });

  it("does not mistake the English pronoun us for United States", () => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      "Show us the top importers by volume",
      ranking({ dimension: "distribuidor", filters: [], rank_by: "volume" }),
    );

    expect(constraints.filters).not.toContainEqual(
      expect.objectContaining({ dim: "pais_origem", val: "ESTADOS UNIDOS" }),
    );
  });

  it("protects a named importer as the physical distributor role", () => {
    const question = "Analise o importador Mistral com origem da Argentina em 2025";
    const currentTurn = ranking({
      dimension: "rotulo",
      filters: [
        { dim: "distribuidor", val: "MISTRAL" },
        { dim: "pais_origem", val: "ARGENTINA" },
      ],
      ano: 2025,
    });
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, currentTurn);
    const enforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "rotulo",
        filters: [
          { dim: "produtor", val: "MISTRAL" },
          { dim: "pais_origem", val: "ARGENTINA" },
        ],
        ano: 2025,
      }),
      constraints,
    );

    expect(enforced.intent.filters).toEqual(expect.arrayContaining([
      { dim: "distribuidor", val: "MISTRAL" },
      { dim: "pais_origem", val: "ARGENTINA" },
    ]));
    expect(enforced.intent.filters).not.toContainEqual({ dim: "produtor", val: "MISTRAL" });
  });

  it("does not turn a country inside a commercial name into an origin filter", () => {
    const namedOnly = captureBrasilImportsExplicitIntentConstraints(
      "Analise a marca Wines of Argentina em 2025",
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "produtor", val: "WINES OF ARGENTINA" }],
        ano: 2025,
      }),
    );
    expect(namedOnly.filters).toContainEqual({
      dim: "produtor",
      val: "WINES OF ARGENTINA",
    });
    expect(namedOnly.filters).not.toContainEqual(
      expect.objectContaining({ dim: "pais_origem" }),
    );

    const withDeclaredOrigin = captureBrasilImportsExplicitIntentConstraints(
      "Analise a marca Wines of Argentina com origem da Argentina em 2025",
      ranking({
        dimension: "rotulo",
        filters: [
          { dim: "produtor", val: "WINES OF ARGENTINA" },
          { dim: "pais_origem", val: "ARGENTINA" },
        ],
        ano: 2025,
      }),
    );
    expect(withDeclaredOrigin.filters).toContainEqual({
      dim: "pais_origem",
      val: "ARGENTINA",
    });

    const crossLanguageAlias = captureBrasilImportsExplicitIntentConstraints(
      "Analise a marca Wines of France com origem da Itália em 2025",
      ranking({
        dimension: "rotulo",
        filters: [
          { dim: "produtor", val: "WINES OF FRANCE" },
          { dim: "pais_origem", val: "ITÁLIA" },
        ],
        ano: 2025,
      }),
    );
    expect(crossLanguageAlias.filters).toContainEqual({
      dim: "pais_origem",
      val: "ITÁLIA",
    });
    expect(crossLanguageAlias.filters).not.toContainEqual({
      dim: "pais_origem",
      val: "FRANÇA",
    });

    const originSyntaxInsideName = captureBrasilImportsExplicitIntentConstraints(
      "Analise a marca Vinhos de Portugal em 2025",
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "produtor", val: "VINHOS DE PORTUGAL" }],
        ano: 2025,
      }),
    );
    expect(originSyntaxInsideName.filters).not.toContainEqual(
      expect.objectContaining({ dim: "pais_origem" }),
    );

    const originAfterName = captureBrasilImportsExplicitIntentConstraints(
      "Analise a marca Vinhos de Portugal com origem da Itália em 2025",
      ranking({
        dimension: "rotulo",
        filters: [
          { dim: "produtor", val: "VINHOS DE PORTUGAL" },
          { dim: "pais_origem", val: "ITÁLIA" },
        ],
        ano: 2025,
      }),
    );
    expect(originAfterName.filters).toContainEqual({
      dim: "pais_origem",
      val: "ITÁLIA",
    });
    expect(originAfterName.filters).not.toContainEqual({
      dim: "pais_origem",
      val: "PORTUGAL",
    });
  });

  it("restores explicit calendar months and rolling periods", () => {
    const monthConstraints = captureBrasilImportsExplicitIntentConstraints(
      "Evolução da França de março a junho de 2025",
      ranking({
        dimension: "pais_origem",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        ano: 2025,
        mes: 3,
        mes_fim: 6,
      }),
    );
    const monthEnforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "pais_origem",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        ano: 2025,
        mes: 1,
        mes_fim: 12,
      }),
      monthConstraints,
    );
    expect(monthEnforced.intent).toMatchObject({ ano: 2025, mes: 3, mes_fim: 6 });

    const rollingConstraints = captureBrasilImportsExplicitIntentConstraints(
      "Evolução da França nos últimos 12 meses",
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      }),
    );
    const rollingEnforced = enforceBrasilImportsExplicitIntentConstraints(
      ranking({
        dimension: "rotulo",
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      }),
      rollingConstraints,
    );
    expect(rollingEnforced.intent.rolling_months).toBe(12);
    const validated = validateMarketQueryIntent(
      rollingEnforced.intent,
      "market_brasil_imports",
    );
    expect(validated.status).toBe("ready");
    if (validated.status === "ready") {
      expect(buildValidatedToolArgsForEachDimension(
        validated.intent,
        "market_brasil_imports",
      )[0]).toMatchObject({ rolling_months: 12 });
    }
  });
});