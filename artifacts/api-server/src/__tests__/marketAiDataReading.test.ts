import { describe, expect, it, vi } from "vitest";
import {
  appendMarketAiDataReading,
  maybeAttachMarketAiDataReading,
  parseMarketAiDataReadingResponse,
  validateMarketAiDataReading,
  type MarketAiDataReadingClient,
} from "../lib/marketAiDataReading.js";

const BASELINE_WITH_SUGGESTIONS = [
  "Importações brasileiras de vinho por país de origem, participação no valor FOB, 2026:",
  "1. Chile — 34,2%",
  "2. Argentina — 27,6%",
  "3. Portugal — 14,8%",
  "",
  "💡 Explore também:",
  "• Ver mais 15 origens",
  "• Filtrar por vinho tinto",
].join("\n");

function mockClient(text: string): MarketAiDataReadingClient {
  return {
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{ type: "text", text }],
        usage: { input_tokens: 180, output_tokens: 60 },
      }),
    },
  };
}

describe("marketAiDataReading", () => {
  it("never calls Anthropic for non-admin users", async () => {
    const client = mockClient('{"analysis":"O Chile lidera com 34,2%."}');
    const result = await maybeAttachMarketAiDataReading({
      userId: "user-1",
      question: "Top países",
      answer: BASELINE_WITH_SUGGESTIONS,
      lang: "pt",
      toolReturnedData: true,
      checkIsAdmin: async () => false,
      client,
    });
    expect(result).toBe(BASELINE_WITH_SUGGESTIONS);
    expect(client.messages.create).not.toHaveBeenCalled();
  });

  it("never calls Anthropic when no tool data was returned or answer is empty", async () => {
    const client = mockClient('{"analysis":"Sem dados."}');
    const noTools = await maybeAttachMarketAiDataReading({
      userId: "admin-1",
      question: "Confirmação",
      answer: BASELINE_WITH_SUGGESTIONS,
      toolReturnedData: false,
      checkIsAdmin: async () => true,
      client,
    });
    const emptyAnswer = await maybeAttachMarketAiDataReading({
      userId: "admin-1",
      question: "Top países",
      answer: "ℹ️ Não há registros disponíveis para esta dimensão no recorte.",
      toolReturnedData: true,
      checkIsAdmin: async () => true,
      client,
    });
    expect(noTools).toBe(BASELINE_WITH_SUGGESTIONS);
    expect(emptyAnswer).toContain("Não há registros");
    expect(client.messages.create).not.toHaveBeenCalled();
  });

  it("inserts validated reading before suggestions for admin users", async () => {
    const client = mockClient(
      '{"analysis":"O Chile lidera com 34,2% do valor FOB, 6,6 pontos percentuais à frente da Argentina (27,6%)."}',
    );
    const result = await maybeAttachMarketAiDataReading({
      userId: "admin-1",
      question: "Quais países lideraram?",
      answer: BASELINE_WITH_SUGGESTIONS,
      lang: "pt",
      toolReturnedData: true,
      checkIsAdmin: async () => true,
      client,
    });
    expect(result).toContain("3. Portugal — 14,8%\n\n---\n**Leitura dos dados**\nO Chile lidera com 34,2%");
    expect(result).toContain("6,6 pontos percentuais");
    expect(result).toContain("\n\n💡 Explore também:\n• Ver mais 15 origens");
    expect(client.messages.create).toHaveBeenCalledTimes(1);
  });

  it("discards reading with invented numbers and falls back to deterministic answer", async () => {
    const warn = vi.fn();
    const client = mockClient(
      '{"analysis":"O Chile cresceu 18,9% e lidera com 34,2% do valor FOB."}',
    );
    const result = await maybeAttachMarketAiDataReading({
      userId: "admin-1",
      question: "Quais países lideraram?",
      answer: BASELINE_WITH_SUGGESTIONS,
      lang: "pt",
      toolReturnedData: true,
      checkIsAdmin: async () => true,
      client,
      logger: { warn },
    });
    expect(result).toBe(BASELINE_WITH_SUGGESTIONS);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("allows only ranking share sums and percentage-point differences derived from the answer", () => {
    const rankedAnswer = [
      "1. VCT BRASIL — 8.4% do faturamento (valor FOB)",
      "2. WINE.COM.BR — 7.0% do faturamento (valor FOB)",
      "3. CANTU IMPORTADORA — 4.6% do faturamento (valor FOB)",
    ].join("\n");
    expect(validateMarketAiDataReading(
      rankedAnswer,
      "Os dois primeiros somam 15,4% do faturamento, com diferença de 1,4 p.p.",
    ).ok).toBe(true);
    expect(validateMarketAiDataReading(
      rankedAnswer,
      "Os dois primeiros somam 16,4% do faturamento.",
    ).reason).toBe("unexpected_numbers");
    expect(validateMarketAiDataReading(
      rankedAnswer,
      "A WINE.COM.BR representa 7,0% do faturamento.",
    ).ok).toBe(true);
  });

  it("falls back silently when Anthropic errors or times out", async () => {
    const warn = vi.fn();
    const client: MarketAiDataReadingClient = {
      messages: {
        create: vi.fn().mockRejectedValue(new Error("timeout")),
      },
    };
    const result = await maybeAttachMarketAiDataReading({
      userId: "admin-1",
      question: "Quais países lideraram?",
      answer: BASELINE_WITH_SUGGESTIONS,
      lang: "pt",
      toolReturnedData: true,
      checkIsAdmin: async () => true,
      client,
      logger: { warn },
    });
    expect(result).toBe(BASELINE_WITH_SUGGESTIONS);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("accepts plain-text output but rejects truncated JSON", () => {
    expect(parseMarketAiDataReadingResponse([
      {
        type: "tool_use",
        name: "submit_market_ai_data_reading",
        input: { analysis: "O Chile lidera com 34,2% do valor FOB." },
      },
    ], "tool_use")).toEqual({
      analysis: "O Chile lidera com 34,2% do valor FOB.",
    });
    expect(parseMarketAiDataReadingResponse([
      { type: "text", text: "O Chile lidera com 34,2% do valor FOB." },
    ], "end_turn")).toEqual({
      analysis: "O Chile lidera com 34,2% do valor FOB.",
      reason: "plain_text",
    });
    expect(parseMarketAiDataReadingResponse([
      { type: "text", text: "{\"analysis\":\"O Chile lidera com 34,2%" },
    ], "max_tokens")).toEqual({
      analysis: null,
      reason: "malformed_json",
    });
  });

  it("localizes heading and strips redundant heading prefix from analysis", () => {
    const appended = appendMarketAiDataReading(
      "Top origins:\n1. Chile — 34.2%\n2. Argentina — 27.6%",
      "Data reading: Chile leads with 34.2%.",
      "en",
    );
    expect(appended).toContain("---\n**Data reading**\nChile leads with 34.2%.");
    expect(validateMarketAiDataReading("1. Chile — 34,2%\n2. Argentina — 27,6%", "Diferença de 6,6 pontos percentuais.").ok).toBe(true);
  });
});
