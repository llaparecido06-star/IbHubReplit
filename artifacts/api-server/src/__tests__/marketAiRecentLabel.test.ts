import { describe, expect, it } from "vitest";
import { formatRecentLabelResult, parseRecentLabelQuestion } from "../lib/marketAiRecentLabel.js";

describe("named-label monthly questions", () => {
  it("keeps the latest-price question about a single label, not a ranking", () => {
    expect(parseRecentLabelQuestion("Qual o preço médio da última importação do rótulo Don Melchor?", 2026))
      .toEqual({ kind: "latest_price", label: "Don Melchor" });
    expect(parseRecentLabelQuestion("Preço médio da última importação do rótulo Almaviva.", 2026))
      .toEqual({ kind: "latest_price", label: "Almaviva" });
  });

  it("does not include 'nesse ano' in the label", () => {
    expect(parseRecentLabelQuestion("Quando foram as importações de Don Melchor nesse ano?", 2026))
      .toEqual({ kind: "year_months", label: "Don Melchor", year: 2026 });
    expect(parseRecentLabelQuestion("Quando foram as importações do rótulo Almaviva neste ano?", 2026))
      .toEqual({ kind: "year_months", label: "Almaviva", year: 2026 });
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