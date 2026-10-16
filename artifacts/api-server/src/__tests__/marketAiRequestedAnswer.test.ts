import { describe, expect, it } from "vitest";
import { enforceRequestedCommercialDimension, requestedAnswerLimitation, requestedCommercialDimension } from "../lib/marketAiRequestedAnswer.js";
import { inferBrasilImportsEntityRelationshipIntent } from "../lib/marketAiIntent.js";

describe("requested output is distinct from actors used as filters", () => {
  it.each([
    ["Quais os principais exportadores?", "produtor"],
    ["Quais as maiores importadoras de vinho português nos últimos 18 meses?", "distribuidor"],
    ["E de distribuidores?", "distribuidor"],
    ["Quais rótulos a Casa Flora importa de Santa Carolina?", null],
    ["Quais rótulos do produtor Undurraga são importados pelo distribuidor wine.com.br?", null],
    ["Quais produtores e distribuidores?", null],
  ])("%s", (question, expected) => {
    expect(requestedCommercialDimension(question)).toBe(expected);
  });
  it("preserves unrelated constraints and does not change other databases", () => {
    const raw = {
      action: "ranking" as const, dimension: "rotulo", dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "PORTUGAL" }], rolling_months: 18,
      rank_by: "volume" as const, top_n: 50,
    };
    expect(enforceRequestedCommercialDimension(raw, "Quais as maiores importadoras?", "market_brasil_imports"))
      .toEqual({ ...raw, dimension: "distribuidor", dimensions: ["distribuidor"] });
    expect(enforceRequestedCommercialDimension(raw, "Quais as maiores importadoras?", "IMP_EQUADOR")).toBe(raw);
    expect(raw.dimension).toBe("rotulo");
  });
  it("does not block supported Argentina exporters or FOB segmentation", () => {
    expect(requestedAnswerLimitation("Quais os maiores exportadores?", "EXP_ARGENTINA")).toBeNull();
    expect(requestedAnswerLimitation("Participação nas importações por segmento FOB", "market_brasil_imports")).toBeNull();
    expect(requestedAnswerLimitation("Sell-out por segmento", "market_brasil_retail")).toBeNull();
  });
  it.each(["português", "portugueses", "portuguesa", "portuguesas"])("understands Portuguese origin without inventing a label: %s", adjective => {
    const intent = inferBrasilImportsEntityRelationshipIntent(`Quais as maiores importadoras de vinho ${adjective} nos últimos 18 meses?`);
    expect(intent).toMatchObject({
      dimension: "distribuidor", filters: [{ dim: "pais_origem", val: "PORTUGAL" }],
    });
  });
  it("does not turn a label request into a ranking of producers just because producers are mentioned", () => {
    const intent = inferBrasilImportsEntityRelationshipIntent("Quais os rótulos de produtores portugueses?");
    expect(intent?.dimension).not.toBe("produtor");
  });
});
