import { describe, expect, it } from "vitest";
import {
  revisePendingMarketIntent,
  mergeMarketQueryIntentWithPrevious,
  sameMarketIntentScope,
  validateMarketQueryIntent,
  type RawMarketQueryIntent,
  type ValidatedRankingIntent,
} from "../lib/marketAiIntent.js";
import { formatMarketIntentConfirmation, getMarketIntentConfirmationAction, matchesPlannedMarketExecution } from "../routes/marketAi.js";

const pending: ValidatedRankingIntent = {
  action: "ranking",
  dimension: "rotulo",
  dimensions: ["rotulo"],
  filters: [{ dim: "pais_origem", val: "CHILE" }, { dim: "tipo", val: "TINTO" }],
  rank_by: "value",
  ano: 2024,
  top_n: 10,
};
const hallucinated: RawMarketQueryIntent = {
  action: "ranking",
  dimension: "distribuidor",
  dimensions: ["distribuidor"],
  filters: [{ dim: "pais_origem", val: "FRANÇA" }],
  rank_by: "value",
  ano: 2023,
};
const revise = (question: string) => {
  const revised = revisePendingMarketIntent(hallucinated, pending, question, "market_brasil_imports");
  const validated = validateMarketQueryIntent(revised, "market_brasil_imports", "pt");
  expect(validated.status).toBe("ready");
  if (validated.status !== "ready") throw new Error("unexpected clarification");
  return validated.intent;
};

describe("pending Market AI scope corrections", () => {
  it("treats sim as approval and não as a free request for correction", () => {
    expect(getMarketIntentConfirmationAction("sim")).toBe("confirm");
    expect(getMarketIntentConfirmationAction("não")).toBe("revise");
    expect(getMarketIntentConfirmationAction("Cancelar pesquisa")).toBe("cancel");
  });

  it("changes only the metric, preserving year, origin, dimension and other filters", () => {
    const intent = revise("Por volume");
    expect(intent).toMatchObject({
      dimension: "rotulo", rank_by: "volume", ano: 2024, top_n: 10,
      filters: pending.filters,
    });
    const preview = formatMarketIntentConfirmation(intent, "pt").answer;
    expect(preview).toContain("2024");
    expect(preview).toContain("CHILE");
    expect(preview).toContain("volume C9L");
  });

  it("replaces a single year without moving the other scope slots", () => {
    const intent = revise("Não, em 2025");
    expect(intent).toMatchObject({
      dimension: "rotulo", rank_by: "value", ano: 2025, filters: pending.filters,
    });
    expect(formatMarketIntentConfirmation(intent, "pt").answer).toContain("2025");
  });

  it("replaces a prior range with the requested year on a short follow-up", () => {
    const priorRange = { ...pending, ano: undefined, ano_inicio: 2023, ano_fim: 2024 };
    const updated = mergeMarketQueryIntentWithPrevious(
      { ...hallucinated, ano: 2025, filters: [], follow_up: true },
      priorRange,
      "E em 2025?",
      "market_brasil_imports",
    );
    expect(updated).toMatchObject({
      dimension: "rotulo", rank_by: "value", ano: 2025,
      ano_inicio: null, ano_fim: null, filters: pending.filters,
    });
  });

  it("replaces only the origin country, retaining the wine type", () => {
    const intent = revise("Origem Argentina");
    expect(intent).toMatchObject({ dimension: "rotulo", rank_by: "value", ano: 2024 });
    expect(intent.filters).toContainEqual({ dim: "tipo", val: "TINTO" });
    expect(intent.filters).toContainEqual({ dim: "pais_origem", val: "ARGENTINA" });
    expect(intent.filters).not.toContainEqual({ dim: "pais_origem", val: "FRANÇA" });
  });

  it("does not guess which country was intended when the correction names two", () => {
    const revised = revisePendingMarketIntent(hallucinated, pending, "Não Chile, Argentina", "market_brasil_imports");
    expect(validateMarketQueryIntent(revised, "market_brasil_imports", "pt").status).toBe("clarify");
  });

  it("rejects billing when the execution changes a confirmed slot", () => {
    const intended = revise("Em 2025");
    expect(sameMarketIntentScope(intended, intended)).toBe(true);
    expect(sameMarketIntentScope(intended, { ...intended, ano: 2024 })).toBe(false);
    expect(sameMarketIntentScope(intended, { ...intended, dimension: "distribuidor", dimensions: ["distribuidor"] })).toBe(false);
    expect(sameMarketIntentScope(intended, { ...intended, filters: hallucinated.filters! })).toBe(false);
    expect(sameMarketIntentScope(intended, { ...intended, rank_by: "volume" })).toBe(false);
  });

  it("requires the dispatched manifest and returned blocks to match the approved plan", () => {
    const planned = { analysis_type: "ranking", required_blocks: ["1:rotulo:value:2025"], tool_args: [{ dimension: "rotulo", ano: 2025, rank_by: "value" }] };
    const result = ["## rotulo\n• Dado: 42"];
    expect(matchesPlannedMarketExecution(planned, planned, planned.required_blocks, result)).toBe(true);
    const otherYear = { ...planned, tool_args: [{ dimension: "rotulo", ano: 2024, rank_by: "value" }] };
    expect(matchesPlannedMarketExecution(planned, otherYear, planned.required_blocks, result)).toBe(false);
    expect(matchesPlannedMarketExecution(planned, planned, ["1:rotulo:volume:2025"], result)).toBe(false);
  });
});