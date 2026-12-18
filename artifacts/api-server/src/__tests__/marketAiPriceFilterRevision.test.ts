import { describe, expect, it } from "vitest";
import {
  enforceBrasilImportsExactPriceRangeIntent,
  extractRequestedUsdPriceRange,
  normalizeMarketQuestionTypos,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";
import {
  inferBrasilImportsExplicitPriceProducerRankingIntent,
  inferBrasilImportsPriceFilterRevisionIntent,
} from "../lib/marketAiQuestionIntent.js";

const previousIntent: ValidatedRankingIntent = {
  action: "ranking",
  dimension: "produtor",
  dimensions: ["produtor"],
  filters: [
    { dim: "tipo", val: "BRANCO" },
    { dim: "descricao_ncm", val: "VINHOS" },
  ],
  rank_by: "volume",
  rank_metrics: ["volume"],
  top_n: 15,
};

describe("Brasil Importação price filter revisions", () => {
  it("normalizes a split typo and reads dollars per case as FOB/C9L", () => {
    const question = normalizeMarketQuestionTypos("Preço acim ade 40 dolares a caixa");

    expect(question).toMatch(/Preço acima de 40/);
    expect(extractRequestedUsdPriceRange(question)).toEqual({
      min: 40,
      max: 1_000_000,
    });
  });

  it("reads FOB above 40 CX9L as a price bound, not a volume metric", () => {
    const question = "Quem são os 15 principais produtores de vinho branco FOB acima de 40 CX9L";
    const revised = enforceBrasilImportsExactPriceRangeIntent({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "segmento", val: "acima de 40" }],
      rank_by: "volume",
      rank_metrics: ["value", "volume"],
      metric: "both",
    }, question);

    expect(revised).toMatchObject({
      rank_by: "value",
      rank_metrics: ["value"],
      metric: "value",
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
      filters: [],
    });
  });

  it("preserves the prior ranking and filters for a price-only correction", () => {
    expect(inferBrasilImportsPriceFilterRevisionIntent(
      "Preço acima de 40 dólares a caixa",
      previousIntent,
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: previousIntent.filters,
      rank_by: "value",
      rank_metrics: ["value"],
      top_n: 15,
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
      follow_up: true,
      clear_filters: false,
    });
  });

  it("builds a complete producer ranking when a model could misread dollars per case", () => {
    expect(inferBrasilImportsExplicitPriceProducerRankingIntent(
      "Quem são os 15 principais produtores de vinho branco com preço acima de 40 dólares a caixa?",
    )).toMatchObject({
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [
        { dim: "descricao_ncm", val: "VINHOS" },
        { dim: "tipo", val: "BRANCO" },
      ],
      rank_by: "value",
      rank_metrics: ["value"],
      top_n: 15,
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
    });
  });

  it("preserves an explicit year in a price-per-case producer ranking", () => {
    expect(inferBrasilImportsExplicitPriceProducerRankingIntent(
      "Quem são os 15 principais produtores de vinho branco com preço acima de 40 dólares a caixa em 2025?",
    )).toMatchObject({
      dimension: "produtor",
      ano: 2025,
      clear_period: true,
      preco_min_usd: 40,
      preco_max_usd: 1_000_000,
    });
  });

  it("keeps an explicitly requested volume ranking alongside the price filter", () => {
    const revised = enforceBrasilImportsExactPriceRangeIntent({
      action: "ranking",
      dimension: "produtor",
      filters: [],
      rank_by: "value",
    }, "Principais produtores por volume, com FOB acima de 40 CX9L");

    expect(revised.rank_by).toBe("volume");
    expect(revised.rank_metrics).toEqual(["volume"]);
    expect(revised.preco_min_usd).toBe(40);
  });
});
