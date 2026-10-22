import { describe, expect, it } from "vitest";
import { extractBrasilImportsCommercialActors } from "../lib/marketAiCommercialActors.js";
import {
  inferDimensionOnlyRankingFollowUp,
  buildValidatedToolArgs,
  captureBrasilImportsExplicitIntentConstraints,
  enforceBrasilImportsExplicitIntentConstraints,
  inferBrasilImportsEntityRelationshipIntent,
  mergeMarketQueryIntentWithPrevious,
  revisePendingMarketIntent,
  validateMarketQueryIntent,
  type RawMarketQueryIntent,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";
import {
  applyBrasilImportsEntityCatalog,
  applyConfirmedBrasilImportsQuestionMatches,
  resolveBrasilImportsQuestionAgainstCatalog,
  resolveBrasilImportsEntityFilter,
  type BrasilImportsEntityCatalogTerm,
} from "../lib/marketAiEntityCatalog.js";

const TABLE = "market_brasil_imports";

describe("Brasil Importação: regiões não são segmentos de preço", () => {
  it.each([
    "Quais as principais regiões da França?",
    "Quais são as principais regiões da Franca em 2025 por volume?",
    "Top 10 regiões de vinhos franceses",
    "Ranking de regiões da França",
    "Quais as principais regiões da Itália?",
    "Quais as principais regiões da Espanha?",
  ])("protects geographic ranking despite a wrong model dimension: %s", question => {
    const wrong: RawMarketQueryIntent = {
      action: "ranking", dimension: "segmento", dimensions: ["segmento"],
      filters: [], rank_by: "volume", ano: 2025,
    };
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, wrong);
    const { intent } = enforceBrasilImportsExplicitIntentConstraints(wrong, constraints);
    expect(intent.dimension).toBe("regiao");
    expect(intent.dimensions).toEqual(["regiao"]);
    expect(intent.ano).toBe(2025);
    expect(intent.rank_by).toBe("volume");
  });
  it.each(["E por regiões?", "Por região", "Quais as regiões?", "Regiões"])(
    "corrects a dimension-only follow-up without dropping the country: %s", question => {
      const result = inferDimensionOnlyRankingFollowUp({
        action: "ranking", dimension: "segmento", ano: 2025, rank_by: "volume",
        filters: [{ dim: "pais_origem", val: "FRANCA" }],
      }, question, TABLE);
      expect(result).toMatchObject({
        dimension: "regiao", dimensions: ["regiao"], ano: 2025, rank_by: "volume",
        filters: [{ dim: "pais_origem", val: "FRANCA" }], follow_up: true,
      });
    },
  );
  it("keeps explicitly requested price segmentation", () => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(
      "Quais os principais segmentos de preço dos vinhos franceses?",
      { action: "ranking", dimension: "regiao", filters: [] },
    );
    expect(constraints.dimension).toBe("segmento");
  });
});
const terms: BrasilImportsEntityCatalogTerm[] = [
  { dimension: "distribuidor", display_value: "CASA FLORA", normalized_value: "casa flora" },
  { dimension: "distribuidor", display_value: "WINE", normalized_value: "wine" },
  { dimension: "produtor", display_value: "SANTA CAROLINA", normalized_value: "santa carolina" },
  { dimension: "produtor", display_value: "UNDURRAGA", normalized_value: "undurraga" },
];

function ready(raw: RawMarketQueryIntent): ValidatedRankingIntent {
  const result = validateMarketQueryIntent(raw, TABLE);
  if (result.status !== "ready") throw new Error(JSON.stringify(result));
  return result.intent;
}

function prior(): ValidatedRankingIntent {
  return ready({
    action: "ranking", dimension: "rotulo", confidence: 1,
    filters: [
      { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "produtor", val: "SANTA CAROLINA" },
      { dim: "pais_origem", val: "CHILE" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ],
    ano: 2025, mes: 9, mes_fim: 12, rank_by: "volume", top_n: 15,
  });
}

/** Mirrors interpretation, merge, canonicalization and constraint enforcement. */
function plan(question: string, previous: ValidatedRankingIntent | null = null, raw?: RawMarketQueryIntent) {
  const interpreted = raw ?? inferBrasilImportsEntityRelationshipIntent(question, previous);
  if (!interpreted) throw new Error("Relationship not recognized");
  const constraints = captureBrasilImportsExplicitIntentConstraints(question, interpreted, previous);
  const matched = applyConfirmedBrasilImportsQuestionMatches(
    interpreted, resolveBrasilImportsQuestionAgainstCatalog(question, terms),
  );
  const merged = applyBrasilImportsEntityCatalog(
    mergeMarketQueryIntentWithPrevious(matched, previous, question, TABLE), terms,
  );
  return ready(enforceBrasilImportsExplicitIntentConstraints(merged, {
    ...constraints,
    filters: applyBrasilImportsEntityCatalog({ filters: constraints.filters }, terms).filters ?? [],
  }).intent);
}

describe("Brasil Importação: producer AND distributor", () => {
  it("does not infer a producer from the region after a distributor ranking", () => {
    const result = inferBrasilImportsEntityRelationshipIntent("Quais os distribuidores da Região de Bordeaux?");
    expect(result?.filters?.some(filter => filter.dim === "produtor")).not.toBe(true);
  });
  it("separates an explicit geographical suffix from both legitimate commercial actors", () => {
    const result = extractBrasilImportsCommercialActors(
      "Quais rótulos do produtor Bordeaux Trading importados pelo distribuidor Casa Flora da região de Bordeaux?",
    );
    expect(result).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "Bordeaux Trading" }, { dim: "distribuidor", val: "Casa Flora" },
    ]));
  });
  it("does not reinterpret a French role word inside a producer explicitly named in Portuguese", () => {
    expect(extractBrasilImportsCommercialActors(
      "Quais distribuidores do produtor Domaine Exemple da região de Bordeaux em 2025 por volume?",
    )).toContainEqual({ dim: "produtor", val: "Domaine Exemple" });
  });
  it.each([
    "Quais rótulos que a Casa Flora importa de Santa Carolina?",
    "Quais são os rótulos da Santa Carolina que a Casa Flora importa?",
    "Quais rótulos do produtor Santa Carolina são importados pelo distribuidor Casa Flora?",
    "Quais os rótulos de Santa Carolina importados pela Casa Flora?",
    "Quais rótulos? Produtor: Santa Carolina; distribuidor: Casa Flora",
  ])("preserves both actors in %s", question => {
    const intent = plan(question);
    expect(intent.dimension).toBe("rotulo");
    expect(intent.filters).toEqual(expect.arrayContaining([
      { dim: "distribuidor", val: "CASA FLORA" },
      { dim: "produtor", val: "SANTA CAROLINA" },
    ]));
    expect(intent.filters).toHaveLength(2);
    const args = buildValidatedToolArgs(intent, TABLE);
    expect(JSON.stringify(args)).toContain("CASA FLORA");
    expect(JSON.stringify(args)).toContain("SANTA CAROLINA");
  });

  it.each([
    "Quais os rótulos da Undurraga que a wine.com.br importa?",
    "Quais rótulos que a wine.com.br importa da Undurraga?",
    "Quais rótulos do produtor Undurraga são importados pelo distribuidor wine.com.br?",
    "Quais rótulos da Undurraga importados pela WINE.COM.BR?",
    "Quais rótulos da Undurraga a wine.com.br importa?",
  ])("keeps domain punctuation and resolves the catalog entity: %s", question => {
    expect(extractBrasilImportsCommercialActors(question)).toContainEqual({
      dim: "distribuidor", val: expect.stringMatching(/^wine\.com\.br$/i),
    });
    expect(plan(question).filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "UNDURRAGA" },
      { dim: "distribuidor", val: "WINE" },
    ]));
  });

  it.each([
    ["Corrija o distribuidor para wine.com.br", "distribuidor", "WINE", "produtor", "SANTA CAROLINA"],
    ["O distribuidor é wine.com.br", "distribuidor", "WINE", "produtor", "SANTA CAROLINA"],
    ["Não, o produtor é Undurraga", "produtor", "UNDURRAGA", "distribuidor", "CASA FLORA"],
  ])("changes only the named role: %s", (question, changed, value, kept, oldValue) => {
    const previous = prior();
    // Deliberately broken interpreter fragment: drops the opposite role,
    // changes the year/metric and tries to remove all existing filters.
    const fragment: RawMarketQueryIntent = {
      action: "ranking", dimension: "distribuidor", confidence: 1,
      filters: [{ dim: changed, val: value }], clear_filters: true,
      remove_filter_dimensions: ["produtor", "distribuidor"], ano: 2024, rank_by: "value",
    };
    const revised = revisePendingMarketIntent(fragment, previous, question, TABLE);
    const final = plan(question, previous, revised);
    for (const intent of [final, plan(question, previous, fragment)]) {
      expect(intent.filters).toEqual(expect.arrayContaining([
        { dim: changed, val: value }, { dim: kept, val: oldValue },
        { dim: "pais_origem", val: "CHILE" }, { dim: "descricao_ncm", val: "VINHOS" },
      ]));
      expect(intent).toMatchObject({
        dimension: "rotulo", ano: 2025, mes: 9, mes_fim: 12, rank_by: "volume",
      });
    }
  });

  it("keeps the crossing on subsequent metric and period follow-ups", () => {
    const first = plan("Quais rótulos da Undurraga que a wine.com.br importa?", prior());
    const second = ready(mergeMarketQueryIntentWithPrevious({
      action: "ranking", dimension: "rotulo", confidence: 1,
      filters: [], clear_filters: true, rank_by: "value",
    }, first, "E por valor?", TABLE));
    const third = ready(mergeMarketQueryIntentWithPrevious({
      action: "ranking", dimension: "rotulo", confidence: 1, filters: [], ano: 2026,
    }, second, "E em 2026?", TABLE));
    for (const intent of [first, second, third]) {
      expect(intent.filters).toEqual(expect.arrayContaining([
        { dim: "produtor", val: "UNDURRAGA" }, { dim: "distribuidor", val: "WINE" },
      ]));
    }
    expect(third.ano).toBe(2026);
  });

  it("replaces the year without carrying old months into the new period", () => {
    const intent = plan(
      "Quais rótulos do produtor Undurraga são importados pelo distribuidor wine.com.br em 2026?",
      prior(),
    );
    expect(intent.ano).toBe(2026);
    expect(intent.mes ?? null).toBeNull();
    expect(intent.mes_fim ?? null).toBeNull();
    expect(intent.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: "UNDURRAGA" }, { dim: "distribuidor", val: "WINE" },
    ]));
  });

  it("does not resurrect the opposite role after explicit removal/reset", () => {
    const previous = prior();
    const removed = mergeMarketQueryIntentWithPrevious({
      action: "ranking", dimension: "rotulo", confidence: 1,
    }, previous, "Remova o filtro de distribuidor", TABLE);
    expect(removed.filters?.some(filter => filter.dim === "distribuidor")).toBe(false);
    const reset = plan("Nova consulta: quais rótulos do produtor Undurraga?", previous);
    expect(reset.filters).not.toEqual(expect.arrayContaining([
      { dim: "distribuidor", val: "CASA FLORA" },
    ]));
  });

  it("preserves OR requests instead of inventing one concatenated producer", () => {
    const actors = extractBrasilImportsCommercialActors(
      "Quais rótulos do produtor Santa Carolina ou Undurraga?",
    );
    expect(actors).toEqual([]);
  });

  it("prefers an exact domain catalog entry and rejects ambiguous/unknown brands", () => {
    const filter = { dim: "distribuidor", val: "wine.com.br" };
    const exact = { dimension: "distribuidor" as const, display_value: "WINE.COM.BR", normalized_value: "wine com br" };
    expect(resolveBrasilImportsEntityFilter(filter, [...terms, exact]).val).toBe("WINE.COM.BR");
    expect(resolveBrasilImportsEntityFilter(filter, [
      ...terms, { dimension: "distribuidor", display_value: "OUTRA", normalized_value: "outra", match_values: ["wine"] },
    ]).val).toBe("wine.com.br");
    expect(resolveBrasilImportsEntityFilter({ ...filter, val: "unknown.com.br" }, terms).val).toBe("unknown.com.br");
  });
});

const languages = [
  {
    lang: "en",
    questions: [
      "Which labels from producer Santa Carolina are imported by distributor Casa Flora?",
      "Which labels does distributor Casa Flora import from producer Santa Carolina?",
      "Which labels from Undurraga does wine.com.br import?",
      "Which labels from Undurraga that wine.com.br imports?",
      "Which labels does wine.com.br import from Undurraga?",
      "Which labels from Undurraga are imported by wine.com.br?",
    ],
    distributor: "Change the distributor to wine.com.br",
    producer: "The producer is Undurraga",
    scoped: "Which labels from producer Undurraga are imported by distributor wine.com.br in 2026 by value?",
  },
  {
    lang: "es",
    questions: [
      "Qué etiquetas del productor Santa Carolina son importadas por el distribuidor Casa Flora?",
      "Qué etiquetas el distribuidor Casa Flora importa del productor Santa Carolina?",
      "Qué etiquetas de Undurraga que wine.com.br importa?",
      "Qué etiquetas que wine.com.br importa de Undurraga?",
      "Qué etiquetas de Undurraga importadas por wine.com.br?",
    ],
    distributor: "El distribuidor es wine.com.br",
    producer: "Corrige el productor a Undurraga",
    scoped: "Qué etiquetas del productor Undurraga son importadas por el distribuidor wine.com.br en 2026 por valor?",
  },
  {
    lang: "fr",
    questions: [
      "Quelles étiquettes du producteur Santa Carolina sont importées par le distributeur Casa Flora ?",
      "Quelles étiquettes le distributeur Casa Flora importe du producteur Santa Carolina ?",
      "Quelles étiquettes de Undurraga que wine.com.br importe ?",
      "Quelles étiquettes que wine.com.br importe de Undurraga ?",
      "Quelles étiquettes de Undurraga importées par wine.com.br ?",
    ],
    distributor: "Le distributeur est wine.com.br",
    producer: "Corrigez le producteur par Undurraga",
    scoped: "Quelles étiquettes du producteur Undurraga sont importées par le distributeur wine.com.br en 2026 par valeur ?",
  },
  {
    lang: "it",
    questions: [
      "Quali etichette del produttore Santa Carolina sono importate dal distributore Casa Flora?",
      "Quali etichette il distributore Casa Flora importa dal produttore Santa Carolina?",
      "Quali etichette di Undurraga che wine.com.br importa?",
      "Quali etichette che wine.com.br importa da Undurraga?",
      "Quali etichette di Undurraga importate da wine.com.br?",
    ],
    distributor: "Il distributore è wine.com.br",
    producer: "Correggi il produttore con Undurraga",
    scoped: "Quali etichette del produttore Undurraga sono importate dal distributore wine.com.br nel 2026 per valore?",
  },
];

describe.each(languages)("commercial role parity ($lang)", language => {
  it.each(language.questions)("recognizes both roles: %s", question => {
    const wine = question.toLowerCase().includes("wine.com.br");
    const intent = plan(question);
    expect(intent.dimension).toBe("rotulo");
    expect(intent.filters).toHaveLength(2);
    expect(intent.filters).toEqual(expect.arrayContaining([
      { dim: "produtor", val: wine ? "UNDURRAGA" : "SANTA CAROLINA" },
      { dim: "distribuidor", val: wine ? "WINE" : "CASA FLORA" },
    ]));
  });

  it.each(["distributor", "producer"] as const)("preserves the counterpart and scope on %s corrections", role => {
    const question = language[role];
    const fragment: RawMarketQueryIntent = {
      action: "ranking", dimension: "distribuidor", filters: [], clear_filters: true,
      remove_filter_dimensions: ["produtor", "distribuidor"], ano: 2024, rank_by: "value", confidence: 1,
    };
    for (const raw of [fragment, revisePendingMarketIntent(fragment, prior(), question, TABLE)]) {
      const intent = plan(question, prior(), raw);
      expect(intent.filters).toEqual(expect.arrayContaining([
        { dim: "produtor", val: role === "producer" ? "UNDURRAGA" : "SANTA CAROLINA" },
        { dim: "distribuidor", val: role === "distributor" ? "WINE" : "CASA FLORA" },
        { dim: "pais_origem", val: "CHILE" },
      ]));
      expect(intent).toMatchObject({ dimension: "rotulo", ano: 2025, mes: 9, mes_fim: 12, rank_by: "volume" });
    }
  });

  it("honors an explicitly changed period and metric", () => {
    const intent = plan(language.scoped, prior());
    expect(intent).toMatchObject({ ano: 2026, rank_by: "value" });
    expect(intent.mes ?? null).toBeNull();
  });

  it("does not activate commercial merging in other databases", () => {
    const raw: RawMarketQueryIntent = { action: "other" };
    for (const table of ["market_brasil_retail", "market_global", "EXP_ARGENTINA"]) {
      expect(mergeMarketQueryIntentWithPrevious(raw, null, language.questions[0], table)).toEqual(raw);
    }
  });
});
