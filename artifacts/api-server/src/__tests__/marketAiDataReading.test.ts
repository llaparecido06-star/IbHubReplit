import { describe, expect, it, vi } from "vitest";
import {
  appendMarketAiDataReading,
  deriveMarketAiDataReadingFacts,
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
    const info = vi.fn();
    const result = await maybeAttachMarketAiDataReading({
      userId: "user-1",
      question: "Top países",
      answer: BASELINE_WITH_SUGGESTIONS,
      lang: "pt",
      toolReturnedData: true,
      checkIsAdmin: async () => false,
      client,
      logger: { warn: vi.fn(), info },
    });
    expect(result).toBe(BASELINE_WITH_SUGGESTIONS);
    expect(client.messages.create).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith(
      { reason: "admin_check_denied" },
      "market-ai data reading skipped",
    );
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
    expect(client.messages.create).toHaveBeenCalledWith(expect.objectContaining({
      tool_choice: expect.objectContaining({
        type: "tool",
        name: "submit_market_ai_data_reading",
      }),
      messages: expect.arrayContaining([
        expect.objectContaining({
          content: expect.stringContaining('"top2":"61.8%"'),
        }),
      ]),
    }));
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
      "",
      "2. WINE.COM.BR — 7.0% do faturamento (valor FOB)",
      "",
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

  it("derives market-level share and FOB unit-price facts from ranked rows", () => {
    const rankedAnswer = [
      "## 1. distribuidor",
      "1. VCT BRASIL — 8.4% do faturamento | US$ 21.90/C9L",
      "",
      "2. WINE.COM.BR — 7.0% do faturamento | US$ 22.60/C9L",
      "",
      "3. CANTU IMPORTADORA — 4.6% do faturamento | US$ 23.60/C9L",
    ].join("\n");
    expect(deriveMarketAiDataReadingFacts(rankedAnswer)).toEqual([{
      heading: "1. distribuidor",
      rankedEntries: 3,
      cumulativeFobShare: { top2: "15.4%" },
      outsideDisplayedRankingShare: "80.0%",
      averageFobPriceRange: {
        lowest: { label: "VCT BRASIL", value: "21.90" },
        highest: { label: "CANTU IMPORTADORA", value: "23.60" },
      },
      highestAverageFobPrices: [
        { label: "CANTU IMPORTADORA", value: "23.60" },
        { label: "WINE.COM.BR", value: "22.60" },
        { label: "VCT BRASIL", value: "21.90" },
      ],
    }]);
  });

  it("derives Top 2, Top 5, Top 10, Top 15 and remainder from the full ranking", () => {
    const entries = [
      ["VCT BRASIL", "8.4", "21.90"],
      ["WINE.COM.BR", "7.0", "22.60"],
      ["CANTU IMPORTADORA", "4.6", "23.60"],
      ["CASA FLORA / PORTO A PORTO", "4.2", "23.20"],
      ["INTERFOOD", "4.2", "27.00"],
      ["GRUPO VISSIMO", "3.8", "28.00"],
      ["GRUPO PAO DE ACUCAR", "3.6", "32.80"],
      ["WORLD WINE / LA PASTINA", "2.9", "58.70"],
      ["MOET HENNESSY DO BRASIL", "2.9", "167.30"],
      ["MISTRAL/VINCI", "2.8", "72.60"],
      ["ADEGA ALENTEJANA", "2.1", "41.50"],
      ["MEGA VEST CASA", "2.1", "27.20"],
      ["GRUPO ZAFFARI", "2.0", "28.50"],
      ["CIA BEAL DE ALIMENTOS", "1.8", "35.80"],
      ["EPICE IMPORTADORA", "1.7", "29.10"],
    ];
    const answer = entries
      .map(([name, share, price], index) =>
        `${index + 1}. ${name} — ${share}% do faturamento | US$ ${price}/C9L`,
      )
      .join("\n\n");
    const facts = deriveMarketAiDataReadingFacts(answer)[0];
    expect(facts.cumulativeFobShare).toEqual({
      top2: "15.4%",
      top5: "28.4%",
      top10: "44.4%",
      top15: "54.1%",
    });
    expect(facts.outsideDisplayedRankingShare).toBe("45.9%");
    expect(facts.averageFobPriceRange).toEqual({
      lowest: { label: "VCT BRASIL", value: "21.90" },
      highest: { label: "MOET HENNESSY DO BRASIL", value: "167.30" },
    });
    expect(validateMarketAiDataReading(
      answer,
      "Os Top 2 somam 15,4%, o Top 5 28,4%, o Top 10 44,4% e o Top 15 54,1%; os demais somam 45,9%.",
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
