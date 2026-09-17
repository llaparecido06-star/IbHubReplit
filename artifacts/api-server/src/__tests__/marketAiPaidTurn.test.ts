import { describe, expect, it } from "vitest";
import {
  buildMarketAiPaidTurnReceipt,
  createMarketAiExecutionPlan,
  isNonChargeableMarketAiAnswer,
} from "../lib/marketAiPaidTurn.js";

describe("Market AI validated paid turns", () => {
  const makePlan = () => createMarketAiExecutionPlan({
    tableName: "market_brasil_imports",
    mode: "standard",
    question: "Ranking da França em 2025",
    filtros: {
      pais: "Brasil",
      direcao: "importacao",
      _pendingMarketIntentConfirmation: { mutable: true },
    },
    intent: {
      action: "ranking",
      dimension: "pais_origem",
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      ano: 2025,
    },
    execution: {
      required_blocks: ["1:pais_origem"],
      tool_args: [{ dimension: "pais_origem", ano: 2025 }],
    },
  });

  it("creates the same immutable hash regardless of internal session metadata", () => {
    const first = makePlan();
    const second = createMarketAiExecutionPlan({
      tableName: "market_brasil_imports",
      mode: "standard",
      question: "Ranking da França em 2025",
      filtros: {
        direcao: "importacao",
        pais: "Brasil",
        _marketAiValidationReceipts: [{ old: true }],
      },
      intent: {
        filters: [{ val: "FRANÇA", dim: "pais_origem" }],
        dimension: "pais_origem",
        action: "ranking",
        ano: 2025,
      },
      execution: {
        required_blocks: ["1:pais_origem"],
        tool_args: [{ dimension: "pais_origem", ano: 2025 }],
      },
    });
    expect(first.plan_hash).toBe(second.plan_hash);
    expect(first.filters).not.toHaveProperty("_pendingMarketIntentConfirmation");
  });

  it("changes the hash when the executed tool arguments change", () => {
    const first = makePlan();
    const changed = createMarketAiExecutionPlan({
      tableName: "market_brasil_imports",
      mode: "standard",
      question: "Ranking da França em 2025",
      filtros: { pais: "Brasil", direcao: "importacao" },
      intent: first.intent,
      execution: {
        required_blocks: ["1:pais_origem"],
        tool_args: [{ dimension: "pais_origem", ano: 2026 }],
      },
    });
    expect(changed.plan_hash).not.toBe(first.plan_hash);
  });

  it("changes the hash when an executable filter changes", () => {
    const first = makePlan();
    const changed = createMarketAiExecutionPlan({
      tableName: "market_brasil_imports",
      mode: "standard",
      question: "Ranking da França em 2025",
      filtros: { pais: "Brasil", direcao: "importacao" },
      intent: {
        action: "ranking",
        dimension: "pais_origem",
        filters: [{ dim: "pais_origem", val: "ITÁLIA" }],
        ano: 2025,
      },
    });
    expect(changed.plan_hash).not.toBe(first.plan_hash);
  });

  it("approves only a verified non-empty answer", () => {
    const receipt = buildMarketAiPaidTurnReceipt({
      plan: makePlan(),
      answer: "1. FRANÇA — 18,2% do faturamento",
      usedTools: true,
      toolReturnedData: true,
      preQueryOk: true,
      postQueryOk: true,
      executedBlocks: ["1:pais_origem"],
    });
    expect(receipt).toMatchObject({
      pre_ok: true,
      post_ok: true,
      charged: true,
      reasons: [],
    });
    expect(receipt.turn_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each([
    ["missing tool execution", false, true, "1. FRANÇA — 18,2%"],
    ["empty tool result", true, false, "1. FRANÇA — 18,2%"],
    ["empty answer", true, true, ""],
    ["query failure", true, true, "⚠️ FALHA NA CONSULTA. Tente novamente."],
    ["technical inconsistency", true, true, "⚠️ INCONSISTÊNCIA TÉCNICA NA CONSULTA."],
  ])("keeps %s free", (_label, usedTools, toolReturnedData, answer) => {
    const receipt = buildMarketAiPaidTurnReceipt({
      plan: makePlan(),
      answer,
      usedTools,
      toolReturnedData,
      preQueryOk: true,
      postQueryOk: true,
      executedBlocks: toolReturnedData ? ["1:pais_origem"] : [],
    });
    expect(receipt.charged).toBe(false);
    expect(receipt.post_ok).toBe(false);
  });

  it("recognizes every standard non-chargeable answer", () => {
    expect(isNonChargeableMarketAiAnswer("ℹ️ NÃO ENCONTRADO NA BASE.")).toBe(true);
    expect(isNonChargeableMarketAiAnswer("Não consegui gerar uma resposta para essa pergunta.")).toBe(true);
    expect(isNonChargeableMarketAiAnswer("1. FRANÇA — 18,2%")).toBe(false);
  });
});