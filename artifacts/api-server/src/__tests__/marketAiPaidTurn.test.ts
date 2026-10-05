import { describe, expect, it } from "vitest";
import {
  buildMarketAiPaidTurnReceipt,
  createMarketAiExecutionPlan,
  isNonChargeableMarketAiAnswer,
  isIdeal360AbsenceOnlyAnswer,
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
  it.each([[false, false], [false, true], [true, false], [true, true]])(
    "bills delivered data with semantic pre=%s post=%s and preserves both checks",
    (preQueryOk, postQueryOk) => {
      const receipt = buildMarketAiPaidTurnReceipt({
        plan: makePlan(), answer: "FRANÇA — 25% de participação",
        usedTools: true, toolReturnedData: true, preQueryOk, postQueryOk,
        executedBlocks: ["1:pais_origem"], billingPolicy: "data_returned",
      });
      expect(receipt).toMatchObject({ charged: true, billing_validated: true,
        billing_policy: "data_returned", pre_ok: preQueryOk, post_ok: postQueryOk });
    },
  );
  it.each([
    { answer: "NÃO ENCONTRADO NA BASE", toolReturnedData: false },
    { answer: "FALHA NA CONSULTA", toolReturnedData: false },
    { answer: "", toolReturnedData: true },
  ])("keeps missing data and technical errors free under the delivery policy", input => {
    expect(buildMarketAiPaidTurnReceipt({
      plan: makePlan(), ...input, usedTools: true, preQueryOk: false, postQueryOk: false,
      executedBlocks: ["1:pais_origem"], billingPolicy: "data_returned",
    }).charged).toBe(false);
  });
  it("never bills unrecorded delivery or a mismatching confirmation", () => {
    const input = { plan: makePlan(), answer: "FRANÇA — 25%", usedTools: true,
      toolReturnedData: true, preQueryOk: true, postQueryOk: true,
      executedBlocks: ["wrong:block"], billingPolicy: "data_returned" as const };
    expect(buildMarketAiPaidTurnReceipt(input).charged).toBe(false);
    expect(buildMarketAiPaidTurnReceipt({ ...input, executedBlocks: ["1:pais_origem"],
      confirmationRequired: true, confirmationPlanHash: "not-approved" }).charged).toBe(false);
  });
  it("bills findings when another block has no data, but not a technical failure", () => {
    const input = { plan: makePlan(), usedTools: true, toolReturnedData: true,
      preQueryOk: true, postQueryOk: false, executedBlocks: ["1:pais_origem"],
      billingPolicy: "data_returned" as const };
    expect(buildMarketAiPaidTurnReceipt({ ...input,
      answer: "FRANÇA — 25%. Outro recorte: NÃO ENCONTRADO NA BASE." }).charged).toBe(true);
    expect(buildMarketAiPaidTurnReceipt({ ...input,
      answer: "FALHA NA CONSULTA. Resultado incompleto: FRANÇA — 25%." }).charged).toBe(false);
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

  const idealPlan = createMarketAiExecutionPlan({
    tableName: "_ideal360",
    mode: "ideal360",
    question: "Qual o volume de produção e faturamento da vinícola Salton?",
    filtros: { pais: "Brasil", direcao: "ideal360" },
    execution: { required_blocks: ["knowledge_answer"], tool_args: [{ tool: "knowledge_context", match_count: 20 }] },
  });

  it.each([
    "Não encontrei informações sobre o volume de produção e faturamento da vinícola Salton nos documentos disponíveis.",
    "Não há dados sobre o faturamento dessa vinícola nos materiais disponíveis.",
    "Não localizei registros de produção da empresa nos documentos.",
    "I couldn't find information about the winery's production in the available documents.",
  ])("does not charge an Ideal 360° answer that only says information is absent: %s", answer => {
    const receipt = buildMarketAiPaidTurnReceipt({
      plan: idealPlan,
      answer,
      usedTools: true,
      toolReturnedData: true,
      preQueryOk: true,
      postQueryOk: true,
      executedBlocks: ["knowledge_answer"],
    });
    expect(receipt).toMatchObject({
      charged: false,
      post_ok: false,
      reasons: ["non_chargeable_answer"],
    });
  });

  it.each([
    "No contexto apresentado, não encontrei informações específicas sobre os principais produtores brasileiros de vinhos. A base de dados disponível não fornece uma lista ou identificação dos produtores. Se você precisar de detalhes sobre distribuidoras ou importadores, posso ajudar com essa informação.",
    "Não encontrei informações sobre os principais fabricantes brasileiros de vinhos nos documentos disponíveis. Eles não fornecem uma lista ou identificação específica dos fabricantes. Para obter dados sobre importadores ou distribuidores, por favor, avise-me.",
    "Não encontrei uma lista de produtores, mas posso ajudar a buscar importadores.",
  ])("does not charge a multi-sentence Ideal 360° absence answer: %s", answer => {
    expect(isIdeal360AbsenceOnlyAnswer(answer)).toBe(true);
    const receipt = buildMarketAiPaidTurnReceipt({
      plan: idealPlan, answer, usedTools: true, toolReturnedData: true,
      preQueryOk: true, postQueryOk: true, executedBlocks: ["knowledge_answer"],
    });
    expect(receipt).toMatchObject({
      charged: false, post_ok: false, reasons: ["non_chargeable_answer"],
    });
  });

  it("still charges findings even when a document answer begins with an absence", () => {
    for (const answer of [
      "Não encontrei a lista completa de produtores. O relatório identifica três produtores brasileiros e seus perfis.",
      "Não encontrei o volume, mas o documento informa o faturamento de R$ 250 milhões.",
    ]) {
      expect(isIdeal360AbsenceOnlyAnswer(answer)).toBe(false);
      expect(buildMarketAiPaidTurnReceipt({
        plan: idealPlan, answer, usedTools: true, toolReturnedData: true,
        preQueryOk: true, postQueryOk: true, executedBlocks: ["knowledge_answer"],
      }).charged).toBe(true);
    }
  });

  it("still charges an Ideal 360° answer with findings, including a partial answer", () => {
    for (const answer of [
      "Os documentos indicam faturamento de R$ 9,8 bilhões no mercado brasileiro.",
      "Não encontrei o volume de produção da vinícola, mas o documento informa faturamento de R$ 250 milhões.",
    ]) {
      const receipt = buildMarketAiPaidTurnReceipt({
        plan: idealPlan,
        answer,
        usedTools: true,
        toolReturnedData: true,
        preQueryOk: true,
        postQueryOk: true,
        executedBlocks: ["knowledge_answer"],
      });
      expect(receipt.charged).toBe(true);
    }
  });
});