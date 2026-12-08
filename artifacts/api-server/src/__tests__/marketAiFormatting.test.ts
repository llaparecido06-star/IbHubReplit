import { describe, expect, it } from "vitest";
import {
  brasilImportsQueryInconsistencyMsg,
  isMarketEmptyResult,
  shouldChargeMarketAiResponse,
  shouldPersistMarketAiIntent,
  containsAbsoluteNumbers,
  formatCompactAbsolute,
  formatGenericResult,
  formatBrasilImportsPriceSegmentationRows,
  formatDirectFirstMatchResult,
  formatFocusedAggregatePeriod,
  formatBrasilImportsScopeFilter,
  formatMarketIntentConfirmation,
  formatGlobalAbsoluteTotals,
  formatParetoResult,
  extractGlobalAvailabilityCountry,
  extractGlobalImporterScopeCountry,
  extractBareGlobalCountry,
  getGlobalUnsupportedBusinessDimensions,
  inferBrasilImportsCountryMetricIntent,
  findBrasilImportsRankedEntityMatch,
  getBrasilImportsRollingMonths,
  inferBrasilImportsPositionEntity,
  getMarketIntentConfirmationAction,
  requiresRevisedMarketIntentConfirmation,
  requiresMarketIntentConfirmation,
  isBrasilImportsCompositeBrandRequest,
  buildBrasilImportsCompositePlan,
  allRequiredMarketBlocksHaveData,
  resolveCompositeAnnualMonthCutoff,
  selectGroundedMarketAnswer,
  sanitizeMarketAiUserAnswer,
  normalizeMarketRankByForRpc,
  mergeValidatedTimeSeriesScope,
  validateExecutedMarketBlocks,
  classifyMarketAnalysisType,
  buildRetailResultTitle,
  enforceRetailSkuVolumeOrder,
  applyBrasilImportsOriginExclusion,
} from "../routes/marketAi.js";

describe("Market AI Stage 2 semantic output guards", () => {
  it("shows price segments by imported FOB value, with weighted price as supporting data", () => {
    const result = formatBrasilImportsPriceSegmentationRows([
      { entity: "SEG A", fob_usd: 1234567.89, share_pct: 62.5, avg_price_c9l: 29.79 },
      { entity: "SEG B", fob_usd: 740740.73, share_pct: 37.5, avg_price_c9l: null },
    ]);
    expect(result).toContain("Segmentação de preço por valor importado (FOB)");
    expect(result).toContain("SEG A — valor FOB importado: US$ 1.234.567,89 | 62,5% do valor FOB importado | preço médio: US$ 29,79/C9L");
    expect(result).toContain("SEG B — valor FOB importado: US$ 740.740,73 | 37,5% do valor FOB importado");
    expect(result).not.toContain("volume importado");
  });

  it.each([
    '{"tool_calls":[{"function":{"name":"get_market_data"}}]}',
    "```sql\nselect * from market_ai_paid_turns;\n```",
    "TypeError: failed\n    at handler (/app/src/routes/marketAi.ts:10:2)",
    "PGRST203: ambiguous RPC call",
    "<|tool|> internal result",
  ])("replaces technical output with a safe user response", unsafe => {
    const result = sanitizeMarketAiUserAnswer(unsafe);
    expect(result).toContain("Não consegui validar essa resposta");
    expect(result).not.toContain(unsafe);
  });

  it("preserves a normal grounded market answer", () => {
    expect(sanitizeMarketAiUserAnswer("1. França — 18,2% do valor FOB"))
      .toBe("1. França — 18,2% do valor FOB");
  });

  it("keeps value and volume rankings distinct at the RPC boundary", () => {
    expect(normalizeMarketRankByForRpc("volume", "market_brasil_imports")).toBe("volume");
    expect(normalizeMarketRankByForRpc("value", "market_brasil_imports")).toBe("fob");
    expect(normalizeMarketRankByForRpc("volume", "EXP_CHILE")).toBe("volume");
    expect(normalizeMarketRankByForRpc(undefined, "EXP_CHILE")).toBe("value");
  });

  it("preserves the complete metric contract in a temporal follow-up", () => {
    const merged = mergeValidatedTimeSeriesScope(
      { dimension: "pais_origem", growth: true },
      {
        action: "ranking",
        dimension: "pais_origem",
        dimensions: ["pais_origem"],
        filters: [{ dim: "tipo", val: "TINTO" }],
        rank_by: "volume",
        rank_metrics: ["value", "volume"],
        metric: "both",
        ano_inicio: 2023,
        ano_fim: 2025,
        top_n: 10,
      },
      "market_brasil_imports",
    );
    expect(merged).toMatchObject({
      metric: "both",
      rank_by: "volume",
      rank_metrics: ["value", "volume"],
      growth: true,
    });
  });

  it("requires exact, ordered, unique completion of every metric/dimension block", () => {
    const required = [
      "1:produtor:value",
      "2:produtor:volume",
      "3:distribuidor:value",
      "4:distribuidor:volume",
    ];
    expect(validateExecutedMarketBlocks(required, required, [
      "Produtores por valor",
      "Produtores por volume",
      "Distribuidores por valor",
      "Distribuidores por volume",
    ])).toBe(true);
    expect(validateExecutedMarketBlocks(required, required.slice(0, 3), [
      "Produtores por valor",
      "Produtores por volume",
      "Distribuidores por valor",
    ])).toBe(false);
    expect(validateExecutedMarketBlocks(required, [
      "1:produtor:value",
      "2:produtor:value",
      "3:distribuidor:value",
      "4:distribuidor:volume",
    ], [
      "Produtores por valor",
      "Produtores por valor repetido",
      "Distribuidores por valor",
      "Distribuidores por volume",
    ])).toBe(false);
  });

  it("keeps total, ranking, share, average price and evolution as separate analyses", () => {
    const base = { ano_inicio: undefined, ano_fim: undefined };
    expect(classifyMarketAnalysisType("ranking por valor", base)).toBe("ranking");
    expect(classifyMarketAnalysisType("qual é o preço médio?", base)).toBe("average_price");
    expect(classifyMarketAnalysisType("evolução do preço médio", base)).toBe("evolution");
    expect(classifyMarketAnalysisType("qual a participação?", {
      ...base,
      single_value: true,
      direct_answer: "share",
    })).toBe("share");
    expect(classifyMarketAnalysisType("qual o total?", {
      ...base,
      single_value: true,
      metric: "both",
    })).toBe("total");
  });

  it.each([
    ["dimension", { dimension: "distribuidor", dimensions: ["distribuidor"] }],
    ["metric", { rank_by: "volume" }],
    ["period", { ano: 2024 }],
    ["filter", { filters: [{ dim: "pais_origem", val: "ITÁLIA" }] }],
    ["top N", { top_n: 25 }],
  ])("requires reconfirmation after a material %s change", (_label, change) => {
    const previous = {
      action: "ranking" as const,
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      rank_by: "value" as const,
      ano: 2025,
      top_n: 10,
    };
    expect(requiresMarketIntentConfirmation({
      ...previous,
      ...change,
    } as Parameters<typeof requiresMarketIntentConfirmation>[0], "continue", previous)).toBe(true);
  });
});

describe("Global absolute metric formatting", () => {
  it("rounds authorized values to compact K/M/B units", () => {
    expect(formatCompactAbsolute(1_234_567)).toBe("1.2M");
    expect(formatCompactAbsolute(987_654_321)).toBe("988M");
    expect(formatCompactAbsolute(1_200)).toBe("1.2K");
    expect(formatCompactAbsolute(987)).toBe("987");
  });

  it("promotes a rounded value instead of returning 1000K", () => {
    expect(formatCompactAbsolute(999_500)).toBe("1M");
  });

  it("formats Global value and volume without leaking either exact total", () => {
    const result = formatGlobalAbsoluteTotals(1_234_567, 987_654_321);
    expect(result).toContain("Valor FOB (resumido): US$ 1.2M");
    expect(result).toContain("Volume (resumido): 988M C9L");
    expect(result).not.toContain("1.234.567");
    expect(result).not.toContain("987.654.321");
  });

  it("allows compact Global totals through the absolute-number guard", () => {
    expect(containsAbsoluteNumbers("US$ 1.2M e 988M C9L")).toBe(false);
    expect(containsAbsoluteNumbers("US$ 1.234.567 e 987.654.321 C9L")).toBe(true);
  });
});

describe("focused public aggregate formatting", () => {
  it("shows Rioja's exact value, volume and price without presenting a Spain share ranking", () => {
    const result = formatFocusedAggregatePeriod({
      periodLabel: "2025",
      entity: "RIOJA",
      fob: 5_200_000,
      volume: 74_000,
      averagePrice: 70.27,
    });
    expect(result).toContain("Valor FOB de RIOJA: US$ 5.2M");
    expect(result).toContain("Volume de RIOJA: 74K C9L");
    expect(result).toContain("Preço médio de RIOJA: US$ 70.3/C9L");
    expect(result).not.toContain("share");
    expect(result).not.toContain("preço médio geral");
    expect(result).not.toContain("Denominador");
  });
});

describe("Brasil Importação scope labels", () => {
  it("labels Bordeaux as a region when the validated filter dimension is regiao", () => {
    expect(formatBrasilImportsScopeFilter({ dim: "regiao", val: "BORDEAUX" }))
      .toBe("região = BORDEAUX");
    expect(formatBrasilImportsScopeFilter({ dim: "doc", val: "CHABLIS" }))
      .toBe("DOC = CHABLIS");
  });
});

describe("Brasil Importação confidential ranking confirmation", () => {
  it("describes producer value and volume rankings as shares before confirmation", () => {
    const confirmation = formatMarketIntentConfirmation({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "regiao", val: "BORDEAUX" },
        { dim: "pais_origem", val: "FRANÇA" },
      ],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: 10,
    }, "pt");

    expect(confirmation.answer).toContain("participação no valor FOB (%)");
    expect(confirmation.answer).toContain("participação no volume C9L (%)");
    expect(confirmation.answer).toContain("preço médio US$/C9L");
    expect(confirmation.answer).toContain("- Limite: Top 10");
    expect(confirmation.answer).not.toContain("- Métricas: valor FOB e volume C9L");
  });

  it("shows Top 15 when the validated intent has no explicit limit", () => {
    const confirmation = formatMarketIntentConfirmation({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "regiao", val: "PROVENCE" }],
      rank_by: "value",
      rank_metrics: ["value", "volume"],
      ano_inicio: 2024,
      ano_fim: 2026,
      top_n: undefined as unknown as number,
    }, "pt");

    expect(confirmation.answer).toContain("- Limite: Top 15");
  });
});

describe("grounded Market AI answer selection", () => {
  it("renders an identical tool result only once", () => {
    const result = "Evolução anual por tipo:\n\n2026: US$ 272M e 8.8M C9L";
    expect(selectGroundedMarketAnswer("texto livre", [result, `  ${result}\n`]))
      .toBe(result);
  });

  it("preserves distinct metric blocks in their original order", () => {
    expect(selectGroundedMarketAnswer("", ["Ranking por valor", "Ranking por volume", "Ranking por valor"]))
      .toBe("Ranking por valor\n\nRanking por volume");
  });
});

describe("Market AI conversational confirmation", () => {
  const simpleIntent = {
    action: "ranking" as const,
    dimension: "pais_origem",
    dimensions: ["pais_origem"],
    filters: [],
    or_filters: [],
    rank_by: "value" as const,
    rank_metrics: ["value" as const],
    top_n: 10,
    ano: 2025,
    follow_up: false,
    clear_filters: false,
    clear_period: false,
  };

  it("recognizes confirmation, revision and cancellation actions", () => {
    expect(getMarketIntentConfirmationAction("Confirmar e consultar — 1 crédito")).toBe("confirm");
    expect(getMarketIntentConfirmationAction("Modificar investigación")).toBe("revise");
    expect(getMarketIntentConfirmationAction("Cancelar")).toBe("cancel");
    expect(getMarketIntentConfirmationAction("Top 10 países em 2025")).toBeNull();
  });

  it("keeps a simple unambiguous ranking direct", () => {
    expect(requiresMarketIntentConfirmation(
      simpleIntent,
      "Top 10 países de origem por valor FOB em 2025",
    )).toBe(false);
  });

  it("requires confirmation for rolling, multi-metric and multi-scope analysis", () => {
    expect(requiresMarketIntentConfirmation({
      ...simpleIntent,
      dimension: "distribuidor",
      dimensions: ["produtor", "distribuidor"],
      filters: [
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "regiao", val: "RIOJA" },
        { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
      ],
      rank_metrics: ["value", "volume"],
      rolling_months: 12,
      ano_inicio: 2025,
      ano_fim: 2026,
    }, "Compare a marca, os rankings da Espanha e de Rioja e os distribuidores")).toBe(true);
  });

  it("requires a new confirmation after Alterar pesquisa edits", () => {
    expect(requiresRevisedMarketIntentConfirmation({
      action: "ranking",
      dimension: "produtor",
      filters: [{ dim: "descricao_ncm", val: "ESPUMANTES" }],
      rank_by: "value",
      top_n: 15,
    })).toBe(true);
    expect(requiresRevisedMarketIntentConfirmation(null)).toBe(false);
  });
});

describe("Retail contextual result titles", () => {
  it.each([
    ["Todos", {}, "todos"],
    ["Importados", { nac_imp: "Importado" }, "importados"],
    ["Nacionais", { nac_imp: "Nacional" }, "nacionais"],
  ])("labels the independent %s scope", (_label, args, scope) => {
    const title = buildRetailResultTitle({
      ...args,
      group_by: "marca",
      preco_min: 20,
      preco_max: 30,
      categoria: "VINHO",
      rank_by: "value",
    });
    expect(title).toContain("R$ 20,00–R$ 30,00");
    expect(title).toContain(scope);
    expect(title).toContain("categoria: VINHO");
    expect(title).toContain("marcas");
    expect(title).toContain("valor");
  });

  it("uses a natural open-ended title for até R$ 50", () => {
    const title = buildRetailResultTitle({
      group_by: "marca",
      preco_max: 50,
      rank_by: "value",
    });
    expect(title).toContain("até R$ 50,00");
    expect(title).not.toContain("R$ 0,00");
  });

  it("keeps generic vinhos mais vendidos on value ordering", () => {
    const args: Record<string, unknown> = {};
    enforceRetailSkuVolumeOrder(args, "Quais são os vinhos mais vendidos?");
    expect(args.order_by).toBe("value_desc");
  });
});

describe("Brasil Imports composite brand plan", () => {
  const compositeIntent = {
    action: "ranking" as const,
    dimension: "produtor",
    dimensions: ["produtor", "distribuidor"],
    filters: [
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "regiao", val: "RIOJA" },
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
    ],
    rank_by: "value" as const,
    rank_metrics: ["value", "volume"] as Array<"value" | "volume">,
    comparison_years: [2025, 2026],
    ano_inicio: 2025,
    ano_fim: 2026,
    rolling_months: 12,
    top_n: 10,
  };

  it("detects the confirmed multi-scope request", () => {
    expect(isBrasilImportsCompositeBrandRequest("market_brasil_imports", compositeIntent)).toBe(true);
    expect(isBrasilImportsCompositeBrandRequest("market_global", compositeIntent)).toBe(false);
  });

  it("builds independent denominator scopes without leaking the brand filter", () => {
    const plan = buildBrasilImportsCompositePlan(compositeIntent);
    expect(plan).not.toBeNull();
    expect(plan?.annualFilters).toEqual([
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
    ]);
    expect(plan?.spainFilters).toEqual([{ dim: "pais_origem", val: "ESPANHA" }]);
    expect(plan?.riojaFilters).toEqual([
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "regiao", val: "RIOJA" },
    ]);
    expect(plan?.distributorFilters).toEqual([
      { dim: "produtor", val: "MARQUÉS DE CÁCERES" },
    ]);
    expect(plan?.years).toEqual([2025, 2026]);
    expect(plan?.rollingMonths).toBe(12);
  });

  it("blocks charging when any required composite block is empty or fails", () => {
    const complete = [
      "produtor — participação do faturamento: 1. MARCA A — 10%",
      "distribuidor — participação do volume: 1. DISTRIBUIDOR A — 20%",
    ];
    const partial = [...complete, "ℹ️ NÃO ENCONTRADO NA BASE. Nenhum dado."];
    expect(allRequiredMarketBlocksHaveData(complete)).toBe(true);
    expect(allRequiredMarketBlocksHaveData(partial)).toBe(false);
    expect(shouldChargeMarketAiResponse({
      tableName: "market_brasil_imports",
      answer: complete.join("\n"),
      usedTools: true,
      toolReturnedData: allRequiredMarketBlocksHaveData(partial),
      isFreeContextCorrection: false,
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(false);
  });

  it("uses the same closed-month cutoff for a partial latest year", () => {
    expect(resolveCompositeAnnualMonthCutoff(
      [2025, 2026],
      { anoMax: 2026, ultimoMes: 9 },
    )).toBe(9);
    expect(resolveCompositeAnnualMonthCutoff(
      [2024, 2025],
      { anoMax: 2026, ultimoMes: 9 },
    )).toBeNull();
    expect(resolveCompositeAnnualMonthCutoff(
      [2025, 2026],
      { anoMax: 2026, ultimoMes: 12 },
    )).toBeNull();
  });
});

describe("Direct answer formatting", () => {
  it("returns only the first grounded match without ranking syntax", () => {
    const ranking = [
      "distribuidor — participação do faturamento (valor FOB):",
      "",
      "**Denominador: total do faturamento (valor FOB) no recorte consultado.**",
      "1. VILA PORTO — 35.1% do faturamento (valor FOB) | US$ 1221.60/C9L",
    ].join("\n");
    const answer = formatDirectFirstMatchResult(ranking, "distribuidor");
    expect(answer).toBe(
      "**Principal distribuidor no recorte:** VILA PORTO — 35.1% do faturamento (valor FOB) | US$ 1221.60/C9L",
    );
    expect(answer).not.toMatch(/(?:^|\n)1\.\s/);
    expect(answer).not.toContain("Denominador");
  });
});

describe("Global country availability questions", () => {
  it("extracts a direct country-existence question instead of treating it as a ranking", () => {
    expect(extractGlobalAvailabilityCountry("Haiti está na base de dados?")).toBe("Haiti");
    expect(extractGlobalAvailabilityCountry("Há dados do Haiti na base?")).toBe("Haiti");
  });

  it("does not intercept ordinary country analysis questions", () => {
    expect(extractGlobalAvailabilityCountry("Efetuar uma análise das importações do Haiti")).toBeNull();
    expect(extractGlobalAvailabilityCountry("Quais países importam vinho do Haiti?")).toBeNull();
  });

  it("detects an importer-country scope that may need role clarification", () => {
    expect(extractGlobalImporterScopeCountry(
      "Efetuar uma análise das importações do Haiti",
    )).toBe("Haiti");
    expect(extractGlobalImporterScopeCountry(
      "Quais países importam produtos originários do Haiti?",
    )).toBeNull();
  });

  it("does not turn a long named-brand follow-up into an importer country", () => {
    const question = "Faça uma análise sobre a Marca Marqués de Cáceres com todos os dados que você possui. Compare 2026x2025 (se possível, use ano móvel para cobrir 12 meses). Traga informação de FOB e de Volume, comparando com as importadores tanto de origem espanhola, quanto da região do Rioja";
    expect(extractGlobalImporterScopeCountry(question)).toBeNull();
    expect(getGlobalUnsupportedBusinessDimensions(question)).toEqual([
      "marca",
      "região vitivinícola",
    ]);
  });

  it("keeps supported country-level Global questions out of the business-dimension guard", () => {
    expect(getGlobalUnsupportedBusinessDimensions(
      "Compare FOB e volume dos países importadores de vinhos originários da Espanha em 2025 e 2026",
    )).toEqual([]);
  });

  it("recognizes a bare supported country so Global can ask which role the user means", () => {
    expect(extractBareGlobalCountry("China")).toBe("China");
    expect(extractBareGlobalCountry("Estados Unidos?")).toBe("Estados Unidos");
    expect(extractBareGlobalCountry("Quais países importam da China?")).toBeNull();
  });
});

describe("Brasil Imports country metric intent", () => {
  it("keeps the named country and both comparison years server-side", () => {
    expect(inferBrasilImportsCountryMetricIntent(
      "qual o crescimento em volume e valor da França entre 2024 x 2025?",
    )).toMatchObject({
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      ano_inicio: 2024,
      ano_fim: 2025,
      comparison_years: [2024, 2025],
      metric: "both",
    });
  });

  it("keeps a direct country average-price request out of generic rankings", () => {
    expect(inferBrasilImportsCountryMetricIntent(
      "qual o preço médio da França?",
    )).toMatchObject({
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      single_value: true,
      metric: "value",
      top_n: 1,
    });
  });
});

describe("Brasil Importação empty-result diagnosis", () => {
  it("recognizes standard and per-dimension empty responses", () => {
    expect(isMarketEmptyResult("ℹ️ NÃO ENCONTRADO NA BASE. Sem dados.")).toBe(true);
    expect(isMarketEmptyResult("## DOC\nℹ️ Não há registros disponíveis para esta dimensão no recorte.")).toBe(true);
    expect(isMarketEmptyResult("Sem dados globais para os filtros selecionados.")).toBe(true);
    expect(isMarketEmptyResult("1. Barolo — 12,5%")).toBe(false);
  });

  it("does not charge the legacy Global empty-result response", () => {
    expect(shouldChargeMarketAiResponse({
      tableName: "market_global",
      answer: "Sem dados globais para os filtros selecionados.",
      usedTools: true,
      toolReturnedData: true,
      isFreeContextCorrection: false,
    })).toBe(false);
  });

  it("reports a source-confirmed empty as technical and explicitly free", () => {
    const message = brasilImportsQueryInconsistencyMsg();
    expect(message).toContain("INCONSISTÊNCIA TÉCNICA");
    expect(message).toContain("fonte confirma registros");
    expect(message).toContain("nenhum crédito será descontado");
    expect(message).not.toContain("NÃO ENCONTRADO NA BASE");
  });

  it("charges data regardless of semantic validation, but keeps absence and failures free", () => {
    const base = {
      tableName: "market_brasil_imports",
      usedTools: true,
      toolReturnedData: true,
      isFreeContextCorrection: false,
    };
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "ℹ️ NÃO ENCONTRADO NA BASE. Sem dados.",
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(false);
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "1. WINE.COM.BR — 8,6%",
      preQueryOk: false,
      postQueryOk: true,
    })).toBe(true);
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "1. WINE.COM.BR — 8,6%",
      preQueryOk: undefined,
      postQueryOk: true,
    })).toBe(true);
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "1. WINE.COM.BR — 8,6%",
      preQueryOk: true,
      postQueryOk: undefined,
    })).toBe(true);
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "1. WINE.COM.BR — 8,6%",
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(true);
    expect(shouldChargeMarketAiResponse({
      ...base,
      answer: "⚠️ CONSULTA NÃO DISPONÍVEL. Não é seguro somar uma lista.\n\n1. WINE.COM.BR — 8,6%",
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(false);
  });

  it("persists only an executed and fully validated intent", () => {
    const base = {
      tableName: "market_brasil_imports",
      answer: "1. WINE.COM.BR — 8,6%",
      usedTools: true,
      toolReturnedData: true,
      positionLookupHandled: false,
    };
    expect(shouldPersistMarketAiIntent({
      ...base,
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(true);
    expect(shouldPersistMarketAiIntent({
      ...base,
      preQueryOk: false,
      postQueryOk: true,
    })).toBe(false);
    expect(shouldPersistMarketAiIntent({
      ...base,
      answer: "ℹ️ NÃO ENCONTRADO NA BASE. Sem dados.",
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(false);
    expect(shouldPersistMarketAiIntent({
      ...base,
      toolReturnedData: false,
      preQueryOk: true,
      postQueryOk: true,
    })).toBe(false);
  });
});

describe("market AI ranking metric labels", () => {
  const rows = [{ entity: "Santa Carolina Reservado", share_pct: 24.5, avg_price_c9l: 17.1 }];

  it("identifies default value rankings as billing/value FOB", () => {
    const result = formatGenericResult(rows, "rotulo", "value");

    expect(result).toContain("participação do faturamento (valor FOB)");
    expect(result).toContain("Denominador: total do faturamento (valor FOB) no recorte consultado");
    expect(result).toContain("24.5% do faturamento (valor FOB)");
    expect(result).not.toContain("24.5% do volume");
  });

  it("identifies volume rankings as C9L", () => {
    const result = formatGenericResult(rows, "rotulo", "volume");

    expect(result).toContain("participação do volume (C9L)");
    expect(result).toContain("Denominador: total do volume (C9L) no recorte consultado");
    expect(result).toContain("24.5% do volume (C9L)");
  });

  it("uses the physical destination column instead of an internal Argentina row identifier", () => {
    const result = formatGenericResult([
      {
        Identificador: "ARGENTINA0000129950",
        "País de Destino": "NETHERLANDS",
        "U$S FOB": "1204",
        C9L: "70",
      },
    ], "pais_destino", "value");

    expect(result).toContain("NETHERLANDS");
    expect(result).not.toContain("ARGENTINA0000129950");
  });

  it("never presents Argentina internal row identifiers as destination countries", () => {
    const result = formatGenericResult([
      { entity: "ARGENTINA0000129950" },
      { entity: "ARGENTINA0000129951" },
    ], "pais_destino", "value");

    expect(result).toContain("NÃO ENCONTRADO NA BASE");
    expect(result).not.toContain("ARGENTINA0000129950");
  });

  it("does not truncate a 30-position ranking at 20", () => {
    const result = formatGenericResult(
      Array.from({ length: 30 }, (_, index) => ({
        entity: `Produtor ${index + 1}`,
        share_pct: 30 - index,
      })),
      "produtor",
      "value",
    );

    expect(result).toContain("20. Produtor 20");
    expect(result).toContain("30. Produtor 30");
  });

  it("formats Top 100 only when the caller explicitly raises the base limit", () => {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      entity: `Importador ${index + 1}`,
      share_pct: 100 - index,
    }));
    const importsResult = formatGenericResult(rows, "distribuidor", "value", {
      limit: 100,
      maxLimit: 100,
    });
    const defaultResult = formatGenericResult(rows, "distribuidor", "value", { limit: 100 });

    expect(importsResult).toContain("100. Importador 100");
    expect(defaultResult).toContain("50. Importador 50");
    expect(defaultResult).not.toContain("51. Importador 51");
  });

  it("limits an unspecified label ranking to 15 and offers more labels", () => {
    const result = formatGenericResult(
      Array.from({ length: 20 }, (_, index) => ({
        entity: `Rótulo ${index + 1}`,
        share_pct: 20 - index,
      })),
      "rotulo",
      "value",
      { limit: 15, showMoreLabelsHint: true },
    );

    expect(result).toContain("15. Rótulo 15");
    expect(result).not.toContain("16. Rótulo 16");
    expect(result).toContain("Há mais rótulos disponíveis neste recorte");
  });

  it("does not add the more-labels message when the user requested an explicit top", () => {
    const result = formatGenericResult(
      Array.from({ length: 20 }, (_, index) => ({
        entity: `Rótulo ${index + 1}`,
        share_pct: 20 - index,
      })),
      "rotulo",
      "value",
      { limit: 10, showMoreLabelsHint: false },
    );

    expect(result).toContain("10. Rótulo 10");
    expect(result).not.toContain("11. Rótulo 11");
    expect(result).not.toContain("Há mais rótulos disponíveis");
  });

  it("extracts the requested entity from a position follow-up", () => {
    expect(inferBrasilImportsPositionEntity('Qual a posição de "quinta do Castro"?'))
      .toBe("quinta do Castro");
  });

  it("resolves a small spelling variation only against names present in the ranking", () => {
    expect(findBrasilImportsRankedEntityMatch(
      ["QUINTA DO VALLADO", "QUINTA DO CRASTO", "QUINTA DO INFANTADO"],
      "quinta do castro",
    )).toEqual({ index: 1, name: "QUINTA DO CRASTO", approximate: true });
  });

  it("does not guess when approximate entity matches are ambiguous", () => {
    expect(findBrasilImportsRankedEntityMatch(
      ["CASA PORTO", "CAVA PORTO"],
      "CATA PORTO",
    )).toBeNull();
  });

  it("recognizes arbitrary rolling periods from the user's wording", () => {
    expect(getBrasilImportsRollingMonths("ranking dos últimos 8 meses")).toBe(8);
    expect(getBrasilImportsRollingMonths("ranking dos últimos oito meses")).toBe(8);
    expect(getBrasilImportsRollingMonths("ranking do ano móvel")).toBe(12);
    expect(getBrasilImportsRollingMonths("ranking for the last 18 months")).toBe(18);
  });

  it("rejects unsafe or absent rolling periods", () => {
    expect(getBrasilImportsRollingMonths("ranking dos últimos 121 meses")).toBeNull();
    expect(getBrasilImportsRollingMonths("ranking dos últimos anos")).toBeNull();
  });

  it("keeps the metric label in the Pareto fallback formatter", () => {
    const result = formatParetoResult(
      [{ entity: "Santa Carolina Reservado", share_pct: 24.5, preco_medio_usd: 17.1 }],
      "market_brasil_imports",
      "value",
    );

    expect(result).toContain("Participação do faturamento (valor FOB)");
    expect(result).toContain("Denominador: total do faturamento (valor FOB) no recorte consultado");
    expect(result).toContain("24.5% do faturamento (valor FOB)");
  });

  it("explains Brasil Imports continent codes in generic rankings", () => {
    const result = formatGenericResult([
      { entity: "AMERICA DO SUL", share_pct: 46.2 },
      { entity: "EUROPA", share_pct: 41.8 },
      { entity: "AMERICA DO NORTE", share_pct: 8.4 },
      { entity: "AFRICA", share_pct: 3.6 },
    ], "continente", "value");

    expect(result).toContain("América do Sul");
    expect(result).toContain("EU — Europa");
    expect(result).toContain("América do Norte");
    expect(result).toContain("África");
  });

  it("keeps the denominator when most returned entities have no real label", () => {
    const result = formatGenericResult([
      { entity: null, share_pct: 18.2 },
      { entity: "?", share_pct: 12.4 },
      { entity: "Rótulo confirmado", share_pct: 8.1 },
    ], "rotulo", "value");

    expect(result).toContain("os nomes reais não estão disponíveis");
    expect(result).toContain("Denominador: total do faturamento (valor FOB) no recorte consultado");
    expect(result).toContain("Outros (sem especificação na base)");
    expect(result).toContain("Rótulo confirmado");
  });
});

describe("Brasil Importação importer exclusions", () => {
  it("passes only a validated Chile exclusion to the dedicated RPC", () => {
    const params: Record<string, unknown> = {};
    applyBrasilImportsOriginExclusion(params, {
      dimension: "distribuidor",
      exclude_filters: [{ dim: "pais_origem", val: "CHILE" }],
    }, "market_brasil_imports");
    expect(params).toEqual({ p_exclude_origin: "CHILE" });

    const ignored: Record<string, unknown> = {};
    applyBrasilImportsOriginExclusion(ignored, {
      dimension: "rotulo",
      exclude_filters: [{ dim: "pais_origem", val: "CHILE" }],
    }, "market_brasil_imports");
    expect(ignored).toEqual({});
  });
});