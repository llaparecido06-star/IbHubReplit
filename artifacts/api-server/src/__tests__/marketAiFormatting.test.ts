import { describe, expect, it } from "vitest";
import { formatGenericResult, formatParetoResult } from "../routes/marketAi.js";

describe("market AI ranking metric labels", () => {
  const rows = [{ entity: "Santa Carolina Reservado", share_pct: 24.5, avg_price_c9l: 17.1 }];

  it("identifies default value rankings as billing/value FOB", () => {
    const result = formatGenericResult(rows, "rotulo", "value");

    expect(result).toContain("participação do faturamento (valor FOB)");
    expect(result).toContain("24.5% do faturamento (valor FOB)");
    expect(result).not.toContain("24.5% do volume");
  });

  it("identifies volume rankings as C9L", () => {
    const result = formatGenericResult(rows, "rotulo", "volume");

    expect(result).toContain("participação do volume (C9L)");
    expect(result).toContain("24.5% do volume (C9L)");
  });

  it("keeps the metric label in the Pareto fallback formatter", () => {
    const result = formatParetoResult(
      [{ entity: "Santa Carolina Reservado", share_pct: 24.5, preco_medio_usd: 17.1 }],
      "market_brasil_imports",
      "value",
    );

    expect(result).toContain("Participação do faturamento (valor FOB)");
    expect(result).toContain("24.5% do faturamento (valor FOB)");
  });
});