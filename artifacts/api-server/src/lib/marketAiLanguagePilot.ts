export interface MarketAiLanguagePilotCase {
  id: string;
  base: string;
  baseLabel: string;
  question: string;
  baselineAnswer: string;
  requiredFacts: string[];
  analysisInstruction: string;
  analysisMarkers: string[][];
  analysisMayBeEmpty?: boolean;
}

export interface MarketAiLanguagePilotScore {
  passed: boolean;
  missingFacts: string[];
  unexpectedNumbers: string[];
}

export interface MarketAiLanguageAnalysisScore {
  passed: boolean;
  missingAnalysisMarkers: string[];
  unexpectedNumbers: string[];
  tooLong: boolean;
}

const NUMBER_TOKEN = /(?<![\p{L}\p{N}])[+-]?\d+(?:[.,]\d+)*(?:\s*(?:%|p\.p\.?))?/giu;

function normalizeText(value: string): string {
  return value.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}

function normalizeNumber(value: string): string {
  return value.replace(/\s+/g, "").toLocaleLowerCase("pt-BR");
}

export function extractLanguagePilotNumbers(value: string): string[] {
  return [...new Set(
    [...value.matchAll(NUMBER_TOKEN)].map(match => normalizeNumber(match[0])),
  )];
}

export function derivedPercentagePointDifferences(value: string): Set<string> {
  const matches = [...value.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*%/gu)];
  const percentages = matches.map(match => ({
    value: Number(match[1].replace(",", ".")),
    precision: (match[1].split(/[.,]/)[1] ?? "").length,
  }));
  const differences = new Set<string>();
  for (let left = 0; left < percentages.length; left++) {
    for (let right = left + 1; right < percentages.length; right++) {
      const precision = Math.max(percentages[left].precision, percentages[right].precision);
      const difference = Math.abs(percentages[left].value - percentages[right].value);
      differences.add(difference.toFixed(precision).replace(".", ","));
    }
  }
  return differences;
}

/**
 * Flags missing analysis markers and numeric claims not present or derivable
 * as a percentage-point difference from the server answer.
 * This is a review aid for synthetic cases, not proof that free-form prose is factual.
 */
export function scoreLanguagePilotAnswer(
  testCase: MarketAiLanguagePilotCase,
  candidate: string,
): MarketAiLanguagePilotScore {
  const normalizedCandidate = normalizeText(candidate);
  const missingFacts = testCase.requiredFacts.filter(
    fact => !normalizedCandidate.includes(normalizeText(fact)),
  );
  const allowedNumbers = new Set(extractLanguagePilotNumbers(testCase.baselineAnswer));
  const unexpectedNumbers = extractLanguagePilotNumbers(candidate)
    .filter(value => !allowedNumbers.has(value));

  return {
    passed: missingFacts.length === 0 && unexpectedNumbers.length === 0,
    missingFacts,
    unexpectedNumbers,
  };
}

export function scoreLanguagePilotAnalysis(
  testCase: MarketAiLanguagePilotCase,
  analysis: string,
): MarketAiLanguageAnalysisScore {
  const normalizedAnalysis = normalizeText(analysis);
  const missingAnalysisMarkers = testCase.analysisMarkers
    .filter(alternatives => !alternatives.some(marker => normalizedAnalysis.includes(normalizeText(marker))))
    .map(alternatives => alternatives.join(" / "));
  const allowedNumbers = new Set(extractLanguagePilotNumbers(testCase.baselineAnswer));
  for (const derived of derivedPercentagePointDifferences(testCase.baselineAnswer)) {
    allowedNumbers.add(derived);
  }
  const unexpectedNumbers = extractLanguagePilotNumbers(analysis)
    .filter(value => !allowedNumbers.has(value));
  const tooLong = analysis.trim().length > 360;
  const emptyNotAllowed = !analysis.trim() && !testCase.analysisMayBeEmpty;

  return {
    passed: !emptyNotAllowed && !tooLong
      && unexpectedNumbers.length === 0
      && (testCase.analysisMayBeEmpty && !analysis.trim() || missingAnalysisMarkers.length === 0),
    missingAnalysisMarkers,
    unexpectedNumbers,
    tooLong,
  };
}

export function findUncoveredLanguagePilotBases(
  requiredBases: readonly string[],
  cases: readonly Pick<MarketAiLanguagePilotCase, "base">[],
): string[] {
  const coveredBases = new Set(cases.map(testCase => testCase.base));
  return [...new Set(requiredBases)].filter(base => !coveredBases.has(base)).sort();
}
