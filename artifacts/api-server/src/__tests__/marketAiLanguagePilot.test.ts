import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  extractLanguagePilotNumbers,
  findUncoveredLanguagePilotBases,
  scoreLanguagePilotAnalysis,
  scoreLanguagePilotAnswer,
  type MarketAiLanguagePilotCase,
} from "../lib/marketAiLanguagePilot.js";
import { TABLE_MAP } from "../lib/marketAiRouter.js";

const testCase: MarketAiLanguagePilotCase = {
  id: "synthetic-ranking",
  base: "market_brasil_imports",
  baseLabel: "Brasil · Importação",
  question: "Quais foram os principais destinos?",
  baselineAnswer: "Ranking 2026: Itália 42,5%; Japão 31,0%.",
  requiredFacts: ["2026", "destinos", "Itália", "42,5%", "Japão", "31,0%"],
  analysisInstruction: "Destaque o primeiro colocado sem inferir causas.",
  analysisMarkers: [["lidera", "primeira posição"]],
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

  it("accepts an analysis derived from the answer and flags unsupported numbers", () => {
    expect(scoreLanguagePilotAnalysis(
      testCase,
      "Itália lidera o recorte, seguida pelo Japão.",
    ).passed).toBe(true);
    expect(scoreLanguagePilotAnalysis(
      testCase,
      "Itália lidera com 50% e isso ocorreu por uma mudança de mercado.",
    )).toMatchObject({
      passed: false,
      unexpectedNumbers: ["50%"],
    });
  });

  it("allows only percentage-point differences that can be recalculated from the answer", () => {
    const comparisonCase: MarketAiLanguagePilotCase = {
      ...testCase,
      baselineAnswer: "2025: 27,2%; 2026: 23,5%.",
      analysisMarkers: [],
    };
    expect(scoreLanguagePilotAnalysis(
      comparisonCase,
      "A participação caiu 3,7 pontos percentuais entre os períodos.",
    ).passed).toBe(true);
    expect(scoreLanguagePilotAnalysis(
      comparisonCase,
      "A participação caiu 4,0 pontos percentuais entre os períodos.",
    ).unexpectedNumbers).toContain("4,0");
  });

  it("requires every distinct physical source table to have a pilot case", () => {
    const requiredBases = [...new Set(Object.values(TABLE_MAP))];
    expect(requiredBases).toHaveLength(15);
    expect(findUncoveredLanguagePilotBases(requiredBases, [
      { base: "market_brasil_imports" },
      { base: "EXP_ARGENTINA" },
    ])).toContain("market_brasil_retail");
    expect(findUncoveredLanguagePilotBases(requiredBases, requiredBases.map(base => ({ base }))))
      .toEqual([]);
  });

  it("includes a synthetic case for every routed table in the real pilot fixture", async () => {
    const fixturePath = resolve(process.cwd(), "scripts/fixtures/market-ai-language-pilot.synthetic.json");
    const fixture = JSON.parse(await readFile(fixturePath, "utf8")) as {
      cases: MarketAiLanguagePilotCase[];
      coveredSources: string[];
    };
    const requiredBases = [...new Set(Object.values(TABLE_MAP))].sort();
    expect(findUncoveredLanguagePilotBases(requiredBases, fixture.cases)).toEqual([]);
    expect([...new Set(fixture.coveredSources)].sort()).toEqual(requiredBases);
    for (const item of fixture.cases) {
      expect(scoreLanguagePilotAnswer(item, item.baselineAnswer).passed, item.id).toBe(true);
    }
  });
});
