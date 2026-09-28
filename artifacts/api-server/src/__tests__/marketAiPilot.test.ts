import { describe, expect, it } from "vitest";
import { focusedPilotQuestion, pilotArm, pilotComplexity } from "../lib/marketAiPilot.js";

describe("limited focused pilot", () => {
  it("is off without an explicit seed and accepts at most ten percent", () => {
    expect(pilotArm("person", "", 10)).toBeNull();
    expect(pilotArm("person", "seed", 0)).toBeNull();
    expect(pilotArm("person", "seed", 11)).toBeNull();
    expect(pilotArm("person", "seed", 2.5)).toBeNull();
    expect(pilotArm("person", "seed", 10)).toBe(pilotArm("person", "seed", 10));
  });

  it("only asks about an explicit essential field still missing", () => {
    expect(focusedPilotQuestion({ action: "clarify", missing_fields: ["metric"], filters: [] }, "pt")?.field).toBe("metric");
    expect(focusedPilotQuestion({ action: "clarify", rank_by: "value", missing_fields: ["metric"] }, "pt")).toBeNull();
    expect(focusedPilotQuestion({ action: "ranking", missing_fields: ["metric"] }, "pt")).toBeNull();
    expect(focusedPilotQuestion({ action: "other", missing_fields: ["dimension"] }, "pt")).toBeNull();
    expect(focusedPilotQuestion({ action: "clarify", missing_fields: ["dimension"], unsupported_filters: ["brand"] }, "pt")).toBeNull();
    expect(focusedPilotQuestion({ action: "clarify", missing_fields: ["geography"], filters: [{ dim: "pais_origem", val: "Chile" }] }, "pt")).toBeNull();
    expect(focusedPilotQuestion({ action: "clarify", missing_fields: ["metric"] }, "es")?.text).toContain("créditos");
  });

  it("stratifies short, constrained and compound questions", () => {
    expect(pilotComplexity("Top produtores")).toBe("simple");
    expect(pilotComplexity("Top produtores somente do Chile")).toBe("multi_filter");
    expect(pilotComplexity("Comparar produtores versus distribuidores")).toBe("composite");
  });
});