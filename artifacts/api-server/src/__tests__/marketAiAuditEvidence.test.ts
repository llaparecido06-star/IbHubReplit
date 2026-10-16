import { describe, expect, it } from "vitest";
import { auditMarketAiConversation, type StoredMarketValidationReceipt } from "../lib/marketAiIntent.js";
import { pairMarketAuditExchanges, type MarketAuditMessage, type MarketAuditPlan } from "../lib/marketAiAuditEvidence.js";

const message = (id: string, role: string, content: string, turn?: string): MarketAuditMessage =>
  ({ id, role, content, paid_turn_id: turn, created_at: "2026-10-16T12:00:00.000001Z" });
const receipt = (turn: string, hash: string, question: string): StoredMarketValidationReceipt => ({
  turn_id: turn, plan_hash: hash, question, pre_ok: true, post_ok: true, charged: true,
  reasons: [], created_at: "2026-10-16T12:00:00Z",
  user_message_id: `u${turn}`, assistant_message_id: `a${turn}`,
});
const plan = (hash: string, country: string): MarketAuditPlan => ({
  plan_hash: hash, table_name: "market_brasil_retail",
  execution: { tool_args: [{ tool: "get_retail_stats", group_by: "marca", pais_origem: country }] },
});

describe("Market AI audit uses turn-specific evidence, not lexical guesses", () => {
  it("pairs shuffled, equal-timestamp messages by paid turn and message identity", () => {
    const messages = [
      message("a2", "assistant", "Resposta dois", "2"), message("u1", "user", "Pergunta um", "1"),
      message("a1", "assistant", "Resposta um", "1"), message("u2", "user", "Pergunta dois", "2"),
    ];
    const pairs = pairMarketAuditExchanges(messages, [receipt("1", "h1", "Pergunta um"), receipt("2", "h2", "Pergunta dois")]);
    expect(pairs.map(p => [p.question, p.answer, p.receipt?.plan_hash])).toEqual([
      ["Pergunta um", "Resposta um", "h1"], ["Pergunta dois", "Resposta dois", "h2"],
    ]);
  });
  it("pairs legacy unique timestamps without relying on row order", () => {
    expect(pairMarketAuditExchanges([
      message("a", "assistant", "Resposta"), message("u", "user", "Pergunta"),
    ])).toMatchObject([{ question: "Pergunta", answer: "Resposta" }]);
    expect(pairMarketAuditExchanges([
      message("a", "assistant", "Resposta"), message("u1", "user", "Um"), message("u2", "user", "Dois"),
    ])).toHaveLength(0);
  });
  it.each(["PORTUGAL", "CHILE"])("does not accuse loss of %s when the executed Retail plan preserves it", country => {
    const question = `quais as principais marcas de ${country}`;
    expect(auditMarketAiConversation({
      messages: [message("u1", "user", question, "1"), message("a1", "assistant", "## Ranking por marcas\n1. EXEMPLO — 10% valor", "1")],
      receipts: [receipt("1", "h1", question)], executionPlans: [plan("h1", country)], usageCount: 1,
    })).toEqual([]);
  });
  it("normalizes accented country names on both sides of the lexical check", () => {
    expect(auditMarketAiConversation({ messages: [
      { role: "user", content: "Quais os principais distribuidores de vinho francês da região de Bordeaux" },
      { role: "assistant", content: "## Distribuidores\nOrigem: FRANÇA. Região: BORDEAUX.\n1. EXEMPLO — 10% valor" },
    ] })).toEqual([]);
  });
  it("does not apply the later company's scope to an earlier country ranking", () => {
    const first = "quais as marcas do Chile", second = "qual o portfolio da Epice?";
    expect(auditMarketAiConversation({
      messages: [
        message("a1", "assistant", "## Rótulos\n1. EXEMPLO — 10% valor", "1"), message("u1", "user", first, "1"),
        message("u2", "user", second, "2"), message("a2", "assistant", "## Rótulos\nDistribuidor: EPICE\n1. EXEMPLO — 10% valor", "2"),
      ],
      intent: { action: "ranking", dimension: "rotulo", filters: [{ dim: "distribuidor", val: "EPICE" }], rank_by: "value", top_n: 15 },
      receipts: [receipt("1", "h1", first), receipt("2", "h2", second)],
      executionPlans: [plan("h1", "CHILE"), {
        plan_hash: "h2", table_name: "market_brasil_imports",
        execution: { tool_args: [{ filters: [{ dim: "distribuidor", val: "EPICE" }] }] },
      }], usageCount: 2,
    })).toEqual([]);
  });
  it("does not use a mismatched receipt/hash to excuse a missing filter", () => {
    const question = "quais as principais marcas de Portugal";
    const findings = auditMarketAiConversation({
      messages: [message("u1", "user", question, "1"), message("a1", "assistant", "## Ranking\n1. EXEMPLO — 10%", "1")],
      receipts: [receipt("1", "wrong-hash", question)], executionPlans: [plan("h1", "PORTUGAL")],
    });
    expect(findings.map(f => f.code)).toContain("explicit_entity_absent");
  });
  it("still detects a real geographic mismatch even when the intended country appears in the prose", () => {
    const question = "Quais as marcas da França?";
    const findings = auditMarketAiConversation({
      messages: [message("u1", "user", question, "1"), message("a1", "assistant", "## Ranking da França\n1. EXEMPLO — 10% valor", "1")],
      receipts: [receipt("1", "h1", question)], executionPlans: [plan("h1", "CHILE")],
    });
    expect(findings.map(f => f.code)).toContain("geographic_mismatch");
  });
  it.each([
    "**Confira sua pesquisa antes de consultar os dados**\nAinda não consultei os dados nem descontei créditos. Esse entendimento está correto?",
    "Pesquisa cancelada. Nenhum dado foi consultado e nenhum crédito foi descontado.",
  ])("does not audit confirmation/cancellation as an incomplete paid answer", answer => {
    expect(auditMarketAiConversation({ messages: [
      { role: "user", content: "Principais produtores da França em 2026" }, { role: "assistant", content: answer },
    ] })).toEqual([]);
  });
  it("does not hide a data-bearing answer merely because it also contains a confirmation phrase", () => {
    expect(auditMarketAiConversation({ messages: [
      { role: "user", content: "Produtores da França em 2026" },
      { role: "assistant", content: "Ainda não consultei os dados nem descontei créditos.\n## Ranking\n1. OUTRO — 10%" },
    ] }).map(f => f.code)).toContain("explicit_year_ignored");
  });
  it("recognizes billing evidence independently of quality approval under the existing data-returned policy", () => {
    expect(auditMarketAiConversation({
      messages: [], usageCount: 1,
      receipts: [{ ...receipt("1", "h1", "Pergunta"), post_ok: false, billing_policy: "data_returned", billing_validated: true }],
    })).toEqual([]);
    expect(auditMarketAiConversation({
      messages: [], usageCount: 1,
      receipts: [{ ...receipt("1", "h1", "Pergunta"), billing_policy: "data_returned", billing_validated: false }],
    }).map(f => f.code)).toContain("charge_without_approved_receipt");
  });
  it("keeps real Gran Reserva shape/context defects visible instead of hiding all historical alerts", () => {
    const first = "quais as marcas Gran Reserva?", second = "apenas Chile";
    const findings = auditMarketAiConversation({
      messages: [
        message("u1", "user", first, "1"),
        message("a1", "assistant", "**Preço médio retail do vinho/produto:**\n1. VINHO EXEMPLO GRAN RESERVA — R$ 150", "1"),
        message("u2", "user", second, "2"),
        message("a2", "assistant", "## Ranking retail por marcas\n1. EXEMPLO — 10% valor", "2"),
      ],
      receipts: [receipt("1", "h1", first), receipt("2", "h2", second)],
      executionPlans: [
        { ...plan("h1", "CHILE"), execution: { tool_args: [{ tool: "get_retail_stats", group_by: "marca", descricao: "Gran Reserva" }] } },
        { ...plan("h2", "CHILE"), execution: { tool_args: [{ tool: "get_retail_stats", group_by: "marca", segmento: "Gran Reserva", pais_origem: "CHILE" }] } },
      ],
    });
    expect(findings).toContainEqual(expect.objectContaining({
      message_index: 0, code: "incomplete_years_or_dimensions", severity: "critical",
    }));
    expect(findings).toContainEqual(expect.objectContaining({
      message_index: 2, code: "explicit_entity_absent", detail: expect.stringContaining("Gran Reserva"),
    }));
    expect(findings.some(f => f.code === "geographic_mismatch")).toBe(false);
    expect(findings.filter(f => f.code === "explicit_entity_absent")).toHaveLength(1);
  });
});
