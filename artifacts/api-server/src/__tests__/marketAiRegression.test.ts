import { describe, expect, it } from "vitest";
import {
  compareMarketAiRegressionRuns,
  scoreMarketAiRegression,
  type MarketAiRegressionCaseForScoring,
} from "../lib/marketAiRegression.js";
import {
  buildValidatedToolArgsForEachDimension,
  buildValidatedToolArgs,
  enforceBrasilImportsBrandRankingIntent,
  inferBrasilImportsCountryOfOriginRankingIntent,
  inferBrasilImportsKnownLabelDistributorIntent,
  inferBrasilImportsMultipleDistributorRankingIntent,
  inferBrasilImportsPortfolioIntent,
  mergeMarketQueryIntentWithPrevious,
  normalizeStructuredPeriodFilters,
  validateMarketQueryIntent,
  type RawMarketQueryIntent,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";
import {
  buildGlobalTimeSeriesPeriod,
  attachExplicitBrasilImportsCountryFilter,
  attachExplicitBrasilImportsCountryToToolArgs,
  calculateExactGrowth,
  emptyResultMsg,
  extractSuggestions,
  formatBrasilImportsDistributorScope,
  formatGenericResult,
  formatMarketEvolutionGrowthLine,
  inferBrasilImportsWineRegionRankingIntent,
  inferBrasilImportsConfidentialRankingFollowUp,
  interpretMarketQueryWithCompletion,
  marketDataToolChoice,
  mergeValidatedTimeSeriesScope,
  selectGroundedMarketAnswer,
  shouldUseBrasilImportsDirectDocRanking,
  type MarketIntentCompletion,
} from "../routes/marketAi.js";

describe("Brasil Imports country and distributor grounding", () => {
  it("is honest and free when the requested records do not exist", () => {
    const answer = emptyResultMsg();
    expect(answer).toContain("NÃO ENCONTRADO NA BASE");
    expect(answer).toContain("nenhum crédito será descontado");
    expect(answer).toContain("opções semelhantes que realmente existam");
    expect(extractSuggestions(answer, "market_brasil_imports")).toEqual([
      "Procure opções semelhantes que realmente existam nesta base.",
      "Quais dimensões e filtros estão disponíveis nesta base?",
    ]);
  });

  it("requires a database tool before accepting any market-data answer", () => {
    expect(marketDataToolChoice(0)).toBe("required");
    expect(marketDataToolChoice(1)).toBe("auto");
  });

  it("maps Provence to the physical REGIAO column", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Ranking dos importadores de rosé de Provence entre 2024 e maio de 2026",
    )).toMatchObject({
      action: "ranking",
      dimension: "distribuidor",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "regiao", val: "PROVENCE" },
      ],
    });
  });

  it("keeps Zona Sul as distributor when asking which Brunello it imported", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Quais os Brunello importados pela Zona Sul e os preços?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
    });
  });

  it("keeps Zona Sul as distributor when it is the subject importing Brunello", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Quais os rótulos de Brunello que o Zona Sul importa?",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
    });
  });

  it("keeps Zona Sul as distributor in an explicit structured Brunello scope", () => {
    expect(inferBrasilImportsWineRegionRankingIntent(
      "Zona Sul Origem: Italia DOC: Brunello",
    )).toMatchObject({
      action: "ranking",
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "ITÁLIA" },
        { dim: "doc", val: "BRUNELLO" },
        { dim: "distribuidor", val: "ZONA SUL" },
      ],
    });
  });

  it("bypasses stale aggregate RPCs whenever a physical DOC filter must be enforced", () => {
    expect(shouldUseBrasilImportsDirectDocRanking([
      { dim: "pais_origem", val: "ITÁLIA" },
      { dim: "doc", val: "BRUNELLO" },
      { dim: "distribuidor", val: "ZONA SUL" },
    ])).toBe(true);
    expect(shouldUseBrasilImportsDirectDocRanking([
      { dim: "pais_origem", val: "ITÁLIA" },
      { dim: "distribuidor", val: "ZONA SUL" },
    ])).toBe(false);
    // Chablis already has a stricter source-row path that separates Petit Chablis.
    expect(shouldUseBrasilImportsDirectDocRanking([
      { dim: "doc", val: "CHABLIS" },
    ])).toBe(false);
  });

  it.each([
    "Quais as 20 principais marcas de Região Provence em valor, com faixa de preço?",
    "Quais as 20 principais marcas de vinho de Provence?",
  ])("never drops Provence from the exact user wording: %s", question => {
    expect(inferBrasilImportsWineRegionRankingIntent(question)).toMatchObject({
      action: "ranking",
      dimension: "marca",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "regiao", val: "PROVENCE" },
      ],
    });
  });

  it("does not invent Provence DOC/AOP/IGP subdivisions absent from the source", () => {
    const intent = inferBrasilImportsWineRegionRankingIntent(
      "Diferencie Côtes de Provence, Coteaux d’Aix-en-Provence e IGPs",
    );
    expect(intent).toMatchObject({ action: "clarify" });
    expect(intent?.clarification).toContain("somente como Região = PROVENCE");
    expect(intent?.clarification).toContain("campo DOC está vazio");
  });

  it("blocks the exact multi-ranking Provence request before conflicting DOC interpretation", () => {
    const intent = inferBrasilImportsWineRegionRankingIntent(
      "Ranking dos importadores e marcas de vinhos rosé de provence entre 2024 e maio 2026, diferenciando as AOPs Cotes de Provence, Coteaux d'Aix-en-Provence e Coteaux Varois-en-Provence, das IGPs. Preço médio US$/C9L",
    );
    expect(intent).toMatchObject({
      action: "clarify",
      confidence: 1,
    });
    expect(intent?.clarification).toContain("somente como Região = PROVENCE");
    expect(intent?.clarification).toContain("sem atribuir os registros a uma AOP ou IGP específica");
    expect(intent?.clarification).not.toContain("Qual deles devo usar");
  });

  it.each(["chilena", "chilenas", "chileno", "chilenos"])(
    "maps the nationality adjective %s to Chile",
    adjective => {
      expect(attachExplicitBrasilImportsCountryFilter(
        { action: "ranking", filters: [] },
        `principais vinícolas ${adjective}`,
      )).toMatchObject({
        filters: [{ dim: "pais_origem", val: "CHILE" }],
      });
    },
  );

  it("adds Chile to free-form tool arguments without dropping the distributor", () => {
    expect(attachExplicitBrasilImportsCountryToToolArgs({
      dimension: "produtor",
      filters: [{ dim: "distribuidor", val: "Grand Cru" }],
    }, "vinícolas chilenas que trabalham com Grand Cru")).toMatchObject({
      filters: [
        { dim: "distribuidor", val: "Grand Cru" },
        { dim: "pais_origem", val: "CHILE" },
      ],
    });
  });

  it("preserves a legacy distributor filter when adding Chile", () => {
    expect(attachExplicitBrasilImportsCountryToToolArgs({
      dimension: "produtor",
      filter_dim: "distribuidor",
      filter_val: "Cantu",
    }, "vinícolas chilenas que trabalham com Cantu")).toMatchObject({
      filters: [
        { dim: "distribuidor", val: "Cantu" },
        { dim: "pais_origem", val: "CHILE" },
      ],
    });
  });

  it("labels grounded result blocks with the distributor that was queried", () => {
    expect(formatBrasilImportsDistributorScope({
      filters: [{ dim: "distribuidor", val: "World Wine" }],
    })).toBe("**Distribuidor consultado: World Wine**\n");
  });

  it("keeps every requested distributor visible in independently executable result blocks", () => {
    const question = "Vinícolas chilenas que trabalham com World Wine/La Pastina, Casaflora/Porto a Porto, Cantu, Grand Cru, Zaffari e Angeloni em 2024";
    const raw = inferBrasilImportsMultipleDistributorRankingIntent(question);
    const validation = validateMarketQueryIntent({
      ...raw!,
      filters: [{ dim: "pais_origem", val: "CHILE" }],
    }, "market_brasil_imports");
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;

    const calls = buildValidatedToolArgsForEachDimension(
      validation.intent,
      "market_brasil_imports",
    );
    const labels = calls.map(formatBrasilImportsDistributorScope);
    expect(labels).toEqual([
      "**Distribuidor consultado: World Wine**\n",
      "**Distribuidor consultado: La Pastina**\n",
      "**Distribuidor consultado: Casaflora**\n",
      "**Distribuidor consultado: Porto a Porto**\n",
      "**Distribuidor consultado: Cantu**\n",
      "**Distribuidor consultado: Grand Cru**\n",
      "**Distribuidor consultado: Zaffari**\n",
      "**Distribuidor consultado: Angeloni**\n",
    ]);
    expect(calls.every(call =>
      call.ano === 2024
      && (call.filters as Array<{ dim: string }>).some(filter =>
        filter.dim === "pais_origem"
      )
    )).toBe(true);
  });

  it("resumes the confidential totals clarification as value and volume rankings", () => {
    const original = "Qual volume C9L e faturamento FOB US$ no acumulado de 2026 das vinícolas chilenas que trabalham com: World Wine/La Pastina, Casaflora/Porto a Porto, Cantu, Grand Cru, Zaffari e Angeloni?";
    const clarification = "Os totais absolutos de volume C9L e faturamento FOB por vinícola, produtor ou distribuidor são confidenciais nesta base. Posso mostrar o ranking por participação percentual.";
    const resumed = inferBrasilImportsConfidentialRankingFollowUp(
      "Pode ser o ranking por valor e por volume",
      [
        { role: "user", content: original },
        { role: "assistant", content: clarification },
      ],
    );

    expect(resumed).toMatchObject({
      action: "ranking",
      filters: [{ dim: "pais_origem", val: "CHILE" }],
      rank_metrics: ["value", "volume"],
      ano: 2026,
      follow_up: true,
    });
    expect(resumed?.or_filters).toHaveLength(8);
  });

  it.each([
    {
      lang: "pt",
      question: "Quais vinícolas chilenas são distribuídas por World Wine/La Pastina, Cantu e Angeloni em 2024?",
      names: ["World Wine", "La Pastina", "Cantu", "Angeloni"],
    },
    {
      lang: "es",
      question: "¿Qué bodegas chilenas trabajan con World Wine/La Pastina, Cantu y Angeloni en 2024 por volumen?",
      names: ["World Wine", "La Pastina", "Cantu", "Angeloni"],
    },
    {
      lang: "en",
      question: "Which Chilean wineries work with World Wine/La Pastina, Cantu and Angeloni in 2024 by volume?",
      names: ["World Wine", "La Pastina", "Cantu", "Angeloni"],
    },
    {
      lang: "fr",
      question: "Quelles vinicoles chiliennes travaillent avec World Wine/La Pastina, Cantu et Angeloni en 2024 par volume ?",
      names: ["World Wine", "La Pastina", "Cantu", "Angeloni"],
    },
    {
      lang: "it",
      question: "Quali cantine cilene lavorano con World Wine/La Pastina, Cantu e Angeloni nel 2024 per volume?",
      names: ["World Wine", "La Pastina", "Cantu", "Angeloni"],
    },
  ])("supports OR distributor branches through the normal $lang interpreted-intent path", async ({
    lang,
    question,
    names,
  }) => {
    const completion: MarketIntentCompletion = async request => {
      const toolSchema = JSON.stringify(request.tools);
      const systemPrompt = String(request.messages[0]?.content ?? "");
      expect(toolSchema).toContain("or_filters");
      expect(systemPrompt).toContain("or_filters");
      return {
        choices: [{
          message: {
            tool_calls: [{
              function: {
                arguments: JSON.stringify({
                  ...intent({
                    dimension: "produtor",
                    dimensions: ["produtor"],
                    filters: [],
                    ano: 2024,
                    rank_by: /\b(?:volume|volumen)\b/i.test(question) ? "volume" : "value",
                  }),
                  or_filters: names.map(val => ({ dim: "distribuidor", val })),
                }),
              },
            }],
          },
        }],
      } as never;
    };

    const interpreted = await interpretMarketQueryWithCompletion(
      completion,
      question,
      [],
      "market_brasil_imports",
      lang,
    );
    const scoped = attachExplicitBrasilImportsCountryFilter(interpreted, question);
    const validation = validateMarketQueryIntent(scoped, "market_brasil_imports", lang);
    expect(validation.status).toBe("ready");
    if (validation.status !== "ready") return;

    const calls = buildValidatedToolArgsForEachDimension(
      validation.intent,
      "market_brasil_imports",
    );
    expect(calls).toHaveLength(names.length);
    expect(calls.map(formatBrasilImportsDistributorScope)).toEqual(
      names.map(name => `**Distribuidor consultado: ${name}**\n`),
    );
    expect(calls.every(call =>
      call.ano === 2024
      && call.rank_by === (/\b(?:volume|volumen)\b/i.test(question) ? "volume" : "value")
      && (call.filters as Array<{ dim: string; val: string }>).some(filter =>
        filter.dim === "pais_origem" && filter.val === "CHILE"
      )
    )).toBe(true);
  });
});

const TABLE = "market_brasil_imports";

const intent = (overrides: Partial<RawMarketQueryIntent> = {}): RawMarketQueryIntent => ({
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

const previousIntent = (
  overrides: Partial<ValidatedRankingIntent> = {},
): ValidatedRankingIntent => ({
  action: "ranking",
  dimension: "produtor",
  dimensions: ["produtor"],
  filters: [
    { dim: "pais_origem", val: "PORTUGAL" },
    { dim: "tipo", val: "TINTO" },
  ],
  rank_by: "volume",
  ano: 2024,
  top_n: 10,
  ...overrides,
});

type RankingRegressionCase = MarketAiRegressionCaseForScoring & {
  question: string;
  raw: RawMarketQueryIntent;
  previous?: ValidatedRankingIntent;
  prepare?: (raw: RawMarketQueryIntent, question: string) => RawMarketQueryIntent;
  rows: Array<Record<string, unknown>>;
  expected: MarketAiRegressionCaseForScoring["expected"] & {
    dimension: string;
    dimensions?: string[];
    filters: Array<{ dim: string; val: string }>;
    rankBy: "value" | "volume";
    period: { ano?: number; mes?: number; mes_fim?: number };
    contradictions?: string[];
  };
};

const rankingCases: RankingRegressionCase[] = [
  {
    id: "ranking-rotulos-franca-tinto-volume-2024",
    question: "Quais os principais rótulos de vinhos tintos da França em 2024 por volume?",
    raw: intent({
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "tipo", val: "vinhos tintos" },
      ],
      rank_by: "volume",
      ano: 2024,
    }),
    rows: [
      { entity: "Château Nova", share_pct: 42.5, avg_price_c9l: 18.4 },
      { entity: "Vinhas do Vale", share_pct: 21.3, avg_price_c9l: 22.1 },
    ],
    expected: {
      evidence: ["Château Nova", "42.5%", "US$ 18.40/C9L"],
      contradictions: ["Espanha", "2023", "do faturamento"],
      dimension: "rotulo",
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "tipo", val: "TINTO" },
      ],
      rankBy: "volume",
      period: { ano: 2024 },
    },
  },
  {
    id: "filter-only-tintos-para-brancos",
    question: "Apenas vinhos brancos.",
    raw: intent({
      dimension: null,
      filters: [{ dim: "tipo", val: "BRANCO" }],
      rank_by: "value",
      follow_up: true,
    }),
    previous: previousIntent(),
    rows: [
      { entity: "Casa do Douro", share_pct: 31.2, avg_price_c9l: 12.5 },
      { entity: "Adega Atlântica", share_pct: 18.8, avg_price_c9l: 14.75 },
    ],
    expected: {
      evidence: ["Casa do Douro", "31.2%", "US$ 12.50/C9L"],
      contradictions: ["TINTO", "2023", "do volume"],
      dimension: "produtor",
      filters: [
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "tipo", val: "BRANCO" },
      ],
      rankBy: "value",
      period: { ano: 2024 },
    },
  },
  {
    id: "troca-de-metrica-preserva-recorte",
    question: "E em share por valor?",
    raw: intent({
      dimension: "produtor",
      filters: [],
      rank_by: "value",
      follow_up: true,
    }),
    previous: previousIntent(),
    rows: [
      { entity: "Casa do Douro", share_pct: 27.4, avg_price_c9l: 13.1 },
      { entity: "Adega Atlântica", share_pct: 19.6, avg_price_c9l: 16.2 },
    ],
    expected: {
      evidence: ["Casa do Douro", "27.4%", "US$ 13.10/C9L"],
      contradictions: ["2023", "do volume"],
      dimension: "produtor",
      filters: [
        { dim: "pais_origem", val: "PORTUGAL" },
        { dim: "tipo", val: "TINTO" },
      ],
      rankBy: "value",
      period: { ano: 2024 },
    },
  },
  {
    id: "ranking-por-pais-de-origem",
    question: "E quais são os principais países de origem?",
    raw: intent({
      dimension: "pais_origem",
      filters: [],
      rank_by: "value",
      follow_up: true,
    }),
    previous: previousIntent({
      filters: [
        { dim: "pais_origem", val: "ITALIA" },
        { dim: "tipo", val: "TINTO" },
      ],
    }),
    prepare: raw => inferBrasilImportsCountryOfOriginRankingIntent(
      "E quais são os principais países de origem?",
    ) ?? raw,
    rows: [
      { entity: "PORTUGAL", share_pct: 38.6, avg_price_c9l: 11.3 },
      { entity: "FRANÇA", share_pct: 24.2, avg_price_c9l: 19.4 },
    ],
    expected: {
      evidence: ["PORTUGAL", "38.6%", "US$ 11.30/C9L"],
      contradictions: ["ITALIA", "2023"],
      dimension: "pais_origem",
      filters: [{ dim: "tipo", val: "TINTO" }],
      rankBy: "value",
      period: { ano: 2024 },
    },
  },
  {
    id: "ranking-produtores-marca-nao-rotulo",
    question: "Quais as principais marcas produtoras de vinhos italianos?",
    raw: intent({
      dimension: "rotulo",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      rank_by: "value",
    }),
    prepare: (raw, question) => enforceBrasilImportsBrandRankingIntent(raw, question),
    rows: [
      { entity: "Marchesi", share_pct: 34.1, avg_price_c9l: 28.6 },
      { entity: "Tenuta Alta", share_pct: 20.7, avg_price_c9l: 24.2 },
    ],
    expected: {
      evidence: ["Marchesi", "34.1%", "US$ 28.60/C9L"],
      contradictions: ["rótulos", "2023"],
      dimension: "produtor",
      filters: [{ dim: "pais_origem", val: "ITALIA" }],
      rankBy: "value",
      period: {},
    },
  },
  {
    id: "ranking-rotulos-de-um-produtor",
    question: "Quais rótulos da Catena Zapata vieram em 2024?",
    raw: intent({
      dimension: "rotulo",
      filters: [
        { dim: "produtor", val: "Catena Zapata" },
        { dim: "pais_origem", val: "ARGENTINA" },
      ],
      ano: 2024,
    }),
    rows: [
      { entity: "Malbec Reserva", share_pct: 46.8, avg_price_c9l: 31.2 },
      { entity: "Cabernet Andino", share_pct: 15.4, avg_price_c9l: 27.9 },
    ],
    expected: {
      evidence: ["Malbec Reserva", "46.8%", "US$ 31.20/C9L"],
      contradictions: ["Chile", "2023"],
      dimension: "rotulo",
      filters: [
        { dim: "produtor", val: "Catena Zapata" },
        { dim: "pais_origem", val: "ARGENTINA" },
      ],
      rankBy: "value",
      period: { ano: 2024 },
    },
  },
  {
    id: "distribuidor-do-rotulo-chilano",
    question: "Qual o distribuidor da marca Chilano?",
    raw: intent(),
    prepare: () => inferBrasilImportsKnownLabelDistributorIntent(
      "Qual o distribuidor da marca Chilano?",
    ) ?? intent(),
    rows: [
      { entity: "Cantu Importadora", share_pct: 71.9, avg_price_c9l: 9.8 },
      { entity: "Outro Distribuidor", share_pct: 28.1, avg_price_c9l: 10.2 },
    ],
    expected: {
      evidence: ["Cantu Importadora", "71.9%", "US$ 9.80/C9L"],
      contradictions: ["CHILE", "produtor", "2023"],
      dimension: "distribuidor",
      filters: [{ dim: "rotulo", val: "CHILANO" }],
      rankBy: "value",
      period: {},
    },
  },
  {
    id: "share-de-rotulos-no-portfolio-cantu",
    question: "Qual o share dos rótulos do portfólio da Cantu, em volume?",
    raw: intent(),
    prepare: () => inferBrasilImportsPortfolioIntent(
      "Qual o share dos rótulos do portfólio da Cantu, em volume?",
    ) ?? intent(),
    rows: [
      { entity: "Montes Alpha", share_pct: 52.6, avg_price_c9l: 15.3 },
      { entity: "Palo Alto", share_pct: 18.4, avg_price_c9l: 11.7 },
    ],
    expected: {
      evidence: ["Montes Alpha", "52.6%", "US$ 15.30/C9L"],
      contradictions: ["produtor", "do faturamento", "2023"],
      dimension: "rotulo",
      filters: [{ dim: "distribuidor", val: "CANTU IMPORTADORA" }],
      rankBy: "volume",
      period: {},
    },
  },
];

function sortedFilters(filters: Array<{ dim: string; val: string }>) {
  return [...filters].sort((a, b) => a.dim.localeCompare(b.dim));
}

function expectedRowEvidence(row: Record<string, unknown>) {
  return {
    entity: String(row.entity),
    values: [
      `${Number(row.share_pct).toFixed(1)}%`,
      `US$ ${Number(row.avg_price_c9l).toFixed(2)}/C9L`,
    ],
  };
}

function expectedScope(regressionCase: RankingRegressionCase) {
  return {
    dimension: regressionCase.expected.dimension,
    filters: regressionCase.expected.filters,
    rankBy: regressionCase.expected.rankBy,
    period: regressionCase.expected.period,
  };
}

function resolveRankingCase(
  regressionCase: RankingRegressionCase,
  interpretedRaw: RawMarketQueryIntent = regressionCase.raw,
) {
  const periodNormalized = normalizeStructuredPeriodFilters(interpretedRaw);
  const prepared = regressionCase.prepare
    ? regressionCase.prepare(periodNormalized, regressionCase.question)
    : periodNormalized;
  const merged = mergeMarketQueryIntentWithPrevious(
    prepared,
    regressionCase.previous ?? null,
    regressionCase.question,
    TABLE,
  );
  const validation = validateMarketQueryIntent(merged, TABLE);
  expect(validation.status, `${regressionCase.id} should be executable`).toBe("ready");
  if (validation.status !== "ready") {
    throw new Error(`${regressionCase.id} produced ${validation.status}`);
  }
  const answer = formatGenericResult(
    regressionCase.rows,
    validation.intent.dimension,
    validation.intent.rank_by,
  );
  return {
    intent: validation.intent,
    args: buildValidatedToolArgs(validation.intent, TABLE),
    answer: selectGroundedMarketAnswer("Texto livre que não pode vazar.", [answer]),
    scope: {
      dimension: validation.intent.dimension,
      filters: validation.intent.filters,
      rankBy: validation.intent.rank_by,
      period: Object.fromEntries(Object.entries({
        ano: validation.intent.ano,
        mes: validation.intent.mes,
        mes_fim: validation.intent.mes_fim,
      }).filter(([, value]) => value != null)),
    },
  };
}

describe("IA de Mercado — corpus de perguntas reais", () => {
  it.each(rankingCases)("$id preserva o recorte, a métrica e os fatos", regressionCase => {
    const result = resolveRankingCase(regressionCase);
    const expected = regressionCase.expected;

    expect(result.intent.dimension).toBe(expected.dimension);
    expect(result.intent.dimensions).toEqual(expected.dimensions ?? [expected.dimension]);
    expect(sortedFilters(result.intent.filters)).toEqual(sortedFilters(expected.filters));
    expect(result.intent.rank_by).toBe(expected.rankBy);
    const actualPeriod = Object.fromEntries(Object.entries({
      ano: result.intent.ano,
      mes: result.intent.mes,
      mes_fim: result.intent.mes_fim,
    }).filter(([, value]) => value != null));
    expect(actualPeriod).toEqual(expected.period);
    expect(result.args).toMatchObject({
      dimension: expected.dimension,
      rank_by: expected.rankBy,
      filters: expected.filters,
      ano: expected.period.ano,
    });
    for (const fact of expected.evidence) expect(result.answer).toContain(fact);
    const rankedLines = result.answer.split("\n").filter(line => /^\d+\.\s/.test(line));
    expect(rankedLines).toHaveLength(regressionCase.rows.length);
    regressionCase.rows.forEach((row, index) => {
      const rowEvidence = expectedRowEvidence(row);
      expect(rankedLines[index]).toContain(rowEvidence.entity);
      for (const value of rowEvidence.values) {
        expect(rankedLines[index]).toContain(value);
      }
    });
    for (const forbidden of expected.contradictions ?? []) {
      expect(result.answer.toLocaleLowerCase()).not.toContain(forbidden.toLocaleLowerCase());
    }
  });

  it("emite o corpo formatado pela ferramenta, nunca a síntese livre do modelo", () => {
    const result = resolveRankingCase(rankingCases[0]);
    expect(result.answer).not.toContain("Texto livre que não pode vazar.");
    expect(result.answer).toContain("Denominador: total do volume (C9L)");
  });
});

const evolutionCase = {
  id: "evolucao-produtor-espanhol-volume-2022-2024",
  question: "Como evoluiu em volume o produtor espanhol entre 2022 e 2024?",
  previous: previousIntent({
    dimension: "produtor",
    filters: [
      { dim: "pais_origem", val: "ESPANHA" },
      { dim: "tipo", val: "TINTO" },
    ],
    rank_by: "volume",
    ano: 2024,
  }),
  requestedArgs: {
    dimension: "produtor",
    rank_by: "value",
    filters: [{ dim: "pais_origem", val: "FRANÇA" }],
    ano_inicio: 2022,
    ano_fim: 2024,
  },
  series: [
    { entity: "Bodega Solar", ano: 2022, total_cx9l: 80 },
    { entity: "Bodega Solar", ano: 2024, total_cx9l: 100 },
  ],
  expected: {
    scope: {
      dimension: "produtor",
      filters: [
        { dim: "pais_origem", val: "ESPANHA" },
        { dim: "tipo", val: "TINTO" },
      ],
      rankBy: "volume" as const,
      period: { ano_inicio: 2022, ano_fim: 2024 },
    },
    entity: "Bodega Solar",
    numbers: ["80 C9L", "100 C9L", "25.0%"],
  },
};

function resolveEvolutionCase() {
  const args = mergeValidatedTimeSeriesScope(
    evolutionCase.requestedArgs,
    evolutionCase.previous,
    TABLE,
  );
  const period = buildGlobalTimeSeriesPeriod(
    { ano_inicio: args.ano_inicio, ano_fim: args.ano_fim },
    {
      periodoConfig: {
        label: "2022–2024",
        anoInicio: 2022,
        anoFim: 2024,
        mesMin: null,
        mesMax: null,
        comparar: false,
      },
      direcao: "importacao",
    },
    2024,
  );
  const [first, last] = evolutionCase.series;
  const growth = calculateExactGrowth(
    { total_cx9l: first.total_cx9l },
    { total_cx9l: last.total_cx9l },
    "volume",
  );
  const growthLine = formatMarketEvolutionGrowthLine(
    { total_cx9l: first.total_cx9l },
    { total_cx9l: last.total_cx9l },
    `${last.ano} vs. ${first.ano}`,
  );
  const answer = [
    `• ${first.entity} (${first.ano}): ${first.total_cx9l} C9L`,
    `• ${last.entity} (${last.ano}): ${last.total_cx9l} C9L`,
    growthLine,
  ].filter(Boolean).join("\n");
  return { args, period, growth, growthLine, answer };
}

describe("IA de Mercado — evolução e escopo temporal", () => {
  it(`${evolutionCase.id} preserva escopo, período, métrica, entidade e números`, () => {
    const result = resolveEvolutionCase();
    const args = mergeValidatedTimeSeriesScope(
      evolutionCase.requestedArgs,
      evolutionCase.previous,
      TABLE,
    );
    expect(args).toMatchObject({
      dimension: evolutionCase.expected.scope.dimension,
      rank_by: evolutionCase.expected.scope.rankBy,
      filters: evolutionCase.expected.scope.filters,
      ano_inicio: evolutionCase.expected.scope.period.ano_inicio,
      ano_fim: evolutionCase.expected.scope.period.ano_fim,
    });
    expect(result.period).toEqual({ anoIni: 2022, anoFim: 2024, mesMin: null, mesMax: null });
    expect(result.growth).toBe(25);
    expect(result.answer).toContain(evolutionCase.expected.entity);
    for (const number of evolutionCase.expected.numbers) {
      expect(result.answer).toContain(number);
    }
  });

  it("usa os três últimos anos cobertos pela fonte quando a evolução não informa período", () => {
    expect(buildGlobalTimeSeriesPeriod(
      {},
      { direcao: "importacao" },
      2024,
    )).toEqual({ anoIni: 2022, anoFim: 2024, mesMin: null, mesMax: null });
  });
});

describe("IA de Mercado — evidência e comparação de modelos", () => {
  const scoringCases: MarketAiRegressionCaseForScoring[] = [
    ...rankingCases.map(regressionCase => ({
      id: regressionCase.id,
      expected: {
        evidence: regressionCase.rows.flatMap(row => {
          const rowEvidence = expectedRowEvidence(row);
          return [rowEvidence.entity, ...rowEvidence.values];
        }),
        boundEvidence: regressionCase.rows.map(expectedRowEvidence),
        contradictoryEvidence: [{
          entity: String(regressionCase.rows[0].entity),
          values: ["99.9%"],
        }],
        scope: expectedScope(regressionCase),
      },
    })),
    {
      id: evolutionCase.id,
      expected: {
        evidence: [evolutionCase.expected.entity, ...evolutionCase.expected.numbers],
        boundEvidence: [
          { entity: evolutionCase.expected.entity, values: ["2022", "80 C9L"] },
          { entity: evolutionCase.expected.entity, values: ["2024", "100 C9L"] },
          { entity: "2024 vs. 2022", values: ["volume C9L +25.0%"] },
        ],
        contradictoryEvidence: [{
          entity: "2024 vs. 2022",
          values: ["volume C9L -25.0%"],
        }],
        scope: evolutionCase.expected.scope,
      },
    },
  ];
  const currentOutputs = Object.fromEntries(rankingCases.map(regressionCase => {
    const result = resolveRankingCase(regressionCase);
    return [regressionCase.id, { answer: result.answer, scope: result.scope }];
  }));
  const evolutionResult = resolveEvolutionCase();
  currentOutputs[evolutionCase.id] = {
    answer: evolutionResult.answer,
    scope: evolutionCase.expected.scope,
  };

  it("mede respostas sem evidência e respostas contraditórias", () => {
    const score = scoreMarketAiRegression(scoringCases, {
      ...currentOutputs,
      [rankingCases[0].id]: {
        answer: "Não encontrei dados.",
        scope: currentOutputs[rankingCases[0].id].scope,
      },
      [rankingCases[1].id]: {
        ...currentOutputs[rankingCases[1].id],
        answer: `${currentOutputs[rankingCases[1].id].answer}\n`
          + "1. Casa do Douro — 99.9% do faturamento (valor FOB)",
      },
    });
    expect(score).toMatchObject({
      cases: scoringCases.length,
      answersWithoutEvidence: 1,
      contradictoryAnswers: 1,
    });
    expect(score.noEvidenceRate).toBeCloseTo(1 / scoringCases.length);
    expect(score.contradictionRate).toBeCloseTo(1 / scoringCases.length);
  });

  it("compara o modelo atual e um novo pela mesma função de interpretação usada em produção", async () => {
    const observedModels: string[] = [];
    const createCompletion = (
      modelOutputs: Record<string, RawMarketQueryIntent>,
    ): MarketIntentCompletion => async request => {
      observedModels.push(request.model);
      const userMessage = String(request.messages[1]?.content ?? "");
      const regressionCase = rankingCases.find(candidate =>
        userMessage.includes(candidate.question),
      );
      if (!regressionCase) throw new Error("question missing from immutable corpus");
      const raw = modelOutputs[regressionCase.id] ?? regressionCase.raw;
      return {
        choices: [{
          message: {
            tool_calls: [{
              function: { arguments: JSON.stringify(raw) },
            }],
          },
        }],
      } as never;
    };
    const runModel = async (
      model: string,
      modelOutputs: Record<string, RawMarketQueryIntent> = {},
    ) => {
      const outputs: typeof currentOutputs = { [evolutionCase.id]: currentOutputs[evolutionCase.id] };
      const completion = createCompletion(modelOutputs);
      for (const regressionCase of rankingCases) {
        const interpreted = await interpretMarketQueryWithCompletion(
          completion,
          regressionCase.question,
          [],
          TABLE,
          "pt",
          model,
        );
        const result = resolveRankingCase(regressionCase, interpreted);
        const scopeMatches = JSON.stringify({
          ...result.scope,
          filters: sortedFilters(result.scope.filters),
        }) === JSON.stringify({
          ...expectedScope(regressionCase),
          filters: sortedFilters(regressionCase.expected.filters),
        });
        outputs[regressionCase.id] = {
          answer: scopeMatches ? result.answer : "Sem dados para o recorte interpretado.",
          scope: result.scope,
        };
      }
      return outputs;
    };

    const currentRun = await runModel("gpt-4o-mini");
    const newRun = await runModel("candidate-model", {
      [rankingCases[0].id]: intent({
        dimension: "rotulo",
        filters: [{ dim: "pais_origem", val: "ESPANHA" }],
        rank_by: "value",
        ano: 2023,
      }),
    });
    const comparison = compareMarketAiRegressionRuns(scoringCases, [
      { model: "atual", outputs: currentRun },
      { model: "novo", outputs: newRun },
    ]);
    expect(observedModels).toEqual([
      ...Array(rankingCases.length).fill("gpt-4o-mini"),
      ...Array(rankingCases.length).fill("candidate-model"),
    ]);
    expect(comparison.atual).toMatchObject({
      cases: scoringCases.length,
      answersWithoutEvidence: 0,
      contradictoryAnswers: 0,
      passed: scoringCases.length,
    });
    expect(comparison.novo).toMatchObject({
      answersWithoutEvidence: 1,
      contradictoryAnswers: 1,
    });
  });
});
