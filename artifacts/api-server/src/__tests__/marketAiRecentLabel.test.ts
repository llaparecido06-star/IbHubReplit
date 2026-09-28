import { describe, expect, it } from "vitest";
import { formatRecentLabelResult, parseRecentLabelQuestion } from "../lib/marketAiRecentLabel.js";

describe("named-label monthly questions", () => {
  it("keeps the latest-price question about a single label, not a ranking", () => {
    expect(parseRecentLabelQuestion("Qual o preço médio da última importação do rótulo Don Melchor?", 2026))
      .toEqual({ kind: "latest_price", label: "Don Melchor" });
    expect(parseRecentLabelQuestion("Preço médio da última importação do rótulo Almaviva.", 2026))
      .toEqual({ kind: "latest_price", label: "Almaviva" });
    expect(parseRecentLabelQuestion("Quando e Qual foi o PREÇO MÉDIO da última importação de Chilano?", 2026))
      .toEqual({ kind: "latest_price", label: "Chilano" });
  });

  it("recognizes a request for the latest import's month without assuming value or price", () => {
    expect(parseRecentLabelQuestion("Quando foi a última importação de Chilano?", 2026))
      .toEqual({ kind: "latest_month", label: "Chilano" });
    expect(parseRecentLabelQuestion("Quando foi a última importação do rotulo Chilano?", 2026))
      .toEqual({ kind: "latest_month", label: "Chilano" });
    expect(parseRecentLabelQuestion("Quando foi a última importação do rotulo de Toro Centenario?", 2026))
      .toEqual({ kind: "latest_month", label: "Toro Centenario" });
    expect(parseRecentLabelQuestion("Quando ocorreu a importacao mais recente do rotulo Don Melchor em 2025?", 2026))
      .toEqual({ kind: "latest_month", label: "Don Melchor", year: 2025 });
  });

  it("does not include 'nesse ano' in the label", () => {
    expect(parseRecentLabelQuestion("Quando foram as importações de Don Melchor nesse ano?", 2026))
      .toEqual({ kind: "year_months", label: "Don Melchor", year: 2026 });
    expect(parseRecentLabelQuestion("Quando foram as importações do rótulo Almaviva neste ano?", 2026))
      .toEqual({ kind: "year_months", label: "Almaviva", year: 2026 });
    expect(parseRecentLabelQuestion("Em quais meses o rótulo Don Melchor entrou em 2025?", 2026))
      .toEqual({ kind: "year_months", label: "Don Melchor", year: 2025 });
    expect(parseRecentLabelQuestion("Quando foram as importacoes de Château Belle em 2025?", 2026))
      .toEqual({ kind: "year_months", label: "Château Belle", year: 2025 });
    expect(parseRecentLabelQuestion("quais meses Don Melchor foi importado em 2024?", 2026))
      .toEqual({ kind: "year_months", label: "Don Melchor", year: 2024 });
    expect(parseRecentLabelQuestion("Quando foram as importações de Don Melchor no ano de 2025?", 2026))
      .toEqual({ kind: "year_months", label: "Don Melchor", year: 2025 });
  });

  it("recognizes price variants, including accent-free spelling and a bounded year", () => {
    expect(parseRecentLabelQuestion("preco no mes mais recente de Don Melchor", 2026))
      .toEqual({ kind: "latest_price", label: "Don Melchor" });
    expect(parseRecentLabelQuestion("Qual foi o preço médio da importação mais recente do rótulo Don Melchor em 2025?", 2026))
      .toEqual({ kind: "latest_price", label: "Don Melchor", year: 2025 });
    expect(parseRecentLabelQuestion("preco medio da ultima importacao do rotulo Château Belle", 2026))
      .toEqual({ kind: "latest_price", label: "Château Belle" });
  });

  it("separates the absolute value of a latest import from the permitted average price", () => {
    expect(parseRecentLabelQuestion("Qual foi o valor da última importação de CYT Sweet?", 2026))
      .toEqual({ kind: "latest_value", label: "CYT Sweet" });
    expect(parseRecentLabelQuestion("Quando e Qual foi o valor da última importação de Chilano?", 2026))
      .toEqual({ kind: "latest_value", label: "Chilano" });
    expect(parseRecentLabelQuestion("valor fob da importacao mais recente do rotulo Château Belle em 2025", 2026))
      .toEqual({ kind: "latest_value", label: "Château Belle", year: 2025 });
  });

  it("does not intercept rankings or unrelated price questions", () => {
    expect(parseRecentLabelQuestion("Ranking de rótulos mais importados neste ano", 2026)).toBeNull();
    expect(parseRecentLabelQuestion("Qual o preço médio de Don Melchor em 2025?", 2026)).toBeNull();
  });

  it("states the month granularity and weighted unit without exposing absolute totals", () => {
    const price = formatRecentLabelResult(
      { kind: "latest_price", label: "Don Melchor" }, "DON MELCHOR", [5], 909, 2026,
    );
    expect(price).toContain("maio de 2026");
    expect(price).toContain("US$ 909.00/C9L");
    expect(price).not.toContain("share");
    expect(price).toContain("não informa a data");
    const months = formatRecentLabelResult(
      { kind: "year_months", label: "Don Melchor", year: 2026 }, "DON MELCHOR", [5, 1, 5],
    );
    expect(months).toContain("janeiro, maio");
    expect(months).not.toContain("distribuidor");
  });
});