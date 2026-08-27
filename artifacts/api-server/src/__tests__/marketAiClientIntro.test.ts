import { describe, expect, it } from "vitest";
import {
  buildMarketAiBaseInfoRequest,
  buildMarketAiIntroSuggestionItems,
  parseMarketAiBaseIntroPayload,
  shouldApplyMarketAiIntroResult,
} from "@workspace/api-zod";

describe("Market AI mobile intro contract", () => {
  it.each([
    [{ pais: "Global", direcao: "importacao", source: "global" as const }, "source=global", "global:importacao"],
    [{ pais: "Brasil", direcao: "retail", source: "brasil" as const }, "pais=Brasil&direcao=retail", "brasil:retail"],
    [{ pais: "Brasil", direcao: "ideal360", source: "brasil" as const }, "pais=Brasil&direcao=ideal360", "brasil:ideal360"],
    [{ pais: "Argentina", direcao: "exportacao", source: "brasil" as const }, "pais=Argentina&direcao=exportacao", "argentina:exportacao"],
    [{ pais: "Colômbia", direcao: "importacao", source: "brasil" as const }, "pais=Col%C3%B4mbia&direcao=importacao", "colombia:importacao"],
  ])("builds the expected base-info request for %o", (filters, expectedQuery, expectedKey) => {
    const request = buildMarketAiBaseInfoRequest(filters, "pt-BR");
    expect(request.query).toContain(expectedQuery);
    expect(request.query).toContain("lang=pt-BR");
    expect(request.requestKey).toBe(expectedKey);
  });

  it("accepts the new suggestions contract and creates one chip per example", () => {
    const payload = parseMarketAiBaseIntroPayload({
      base: "market_brasil_retail",
      label: "Brasil — Preço Retail",
      intro: "Introdução específica",
      suggestions: ["Pergunta 1", "Pergunta 2", "Pergunta 3"],
    });

    expect(buildMarketAiIntroSuggestionItems(payload.suggestions)).toEqual([
      { key: "0:Pergunta 1", label: "Pergunta 1" },
      { key: "1:Pergunta 2", label: "Pergunta 2" },
      { key: "2:Pergunta 3", label: "Pergunta 3" },
    ]);
  });

  it("keeps compatibility with the previous sugestoes response field", () => {
    expect(parseMarketAiBaseIntroPayload({
      base: "EXP_BRASIL",
      label: "Brasil — Exportações",
      intro: "Introdução específica",
      sugestoes: ["Quais os principais destinos?"],
    }).suggestions).toEqual(["Quais os principais destinos?"]);
  });

  it("rejects a delayed result after the user selects another base", () => {
    expect(shouldApplyMarketAiIntroResult(4, 5, "brasil:retail", "global:importacao")).toBe(false);
    expect(shouldApplyMarketAiIntroResult(5, 5, "global:importacao", "global:importacao")).toBe(true);
  });
});