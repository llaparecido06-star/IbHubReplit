import { describe, expect, it } from "vitest";
import {
  extractLanguagePilotNumbers,
  scoreLanguagePilotAnswer,
  type MarketAiLanguagePilotCase,
} from "../lib/marketAiLanguagePilot.js";

const testCase: MarketAiLanguagePilotCase = {
  id: "synthetic-ranking",
  question: "Quais foram os principais destinos?",
  baselineAnswer: "Ranking 2026: Itália 42,5%; Japão 31,0%.",
  requiredFacts: ["2026", "destinos", "Itália", "42,5%", "Japão", "31,0%"],
};

describe("market AI language pilot scoring", () => {
  it("accepts natural phrasing when approved facts and numbers stay intact", () => {
    expect(scoreLanguagePilotAnswer(
      testCase,
      "Veja os destinos do ranking de 2026: Itália, 42,5%; e Japão, 31,0%.",
    )).toEqual({ passed: true, missingFacts: [], unexpectedNumbers: [] });
  });

  it("flags missing facts and changed numeric claims", () => {
    expect(scoreLanguagePilotAnswer(testCase, "Em 2026, Itália ficou em 42,5%.")).toEqual({
      passed: false,
      missingFacts: ["destinos", "Japão", "31,0%"],
      unexpectedNumbers: [],
    });
    expect(scoreLanguagePilotAnswer(
      testCase,
      "Em 2026, Itália ficou em 42,5% e Japão em 32,0%.",
    ).unexpectedNumbers).toContain("32,0%");
  });

  it("extracts percentages, years, signed changes, and list positions", () => {
    expect(extractLanguagePilotNumbers("1. Itália — 42,5%; 2026: +3,2 p.p."))
      .toEqual(["1", "42,5%", "2026", "+3,2p.p."]);
  });
});
