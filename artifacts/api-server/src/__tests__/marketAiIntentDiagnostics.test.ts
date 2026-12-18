import { describe, expect, it } from "vitest";
import { summarizeMarketAiIntentTrace } from "../lib/marketAiIntentDiagnostics.js";

describe("market AI intent diagnostics", () => {
  it("keeps field names and state flags while excluding filter values", () => {
    const summary = summarizeMarketAiIntentTrace({
      stage: "pre_validation",
      source: "model",
      intent: {
        action: "ranking",
        dimension: "produtor",
        dimensions: ["produtor"],
        filters: [
          { dim: "tipo", val: "BRANCO" },
          { dim: "produtor", val: "PRIVATE PRODUCER NAME" },
        ],
        preco_min_usd: 40,
        ano: 2025,
        rank_by: "value",
        missing_fields: [],
        unsupported_filters: [],
      },
      validationStatus: "ready",
      previousIntentPresent: true,
      previousIntentMergeAttempted: true,
      pendingRevisionPresent: false,
      pendingClarificationPresent: false,
    });

    expect(summary).toMatchObject({
      stage: "pre_validation",
      source: "model",
      action: "ranking",
      dimensions: ["produtor"],
      filterDimensions: ["tipo", "produtor"],
      filterCount: 2,
      hasPriceRange: true,
      hasPeriod: true,
      hasMetric: true,
      validationStatus: "ready",
      previousIntentPresent: true,
      previousIntentMergeAttempted: true,
    });
    expect(JSON.stringify(summary)).not.toContain("BRANCO");
    expect(JSON.stringify(summary)).not.toContain("PRIVATE PRODUCER NAME");
    expect(JSON.stringify(summary)).not.toContain("40");
    expect(JSON.stringify(summary)).not.toContain("2025");
  });
});
