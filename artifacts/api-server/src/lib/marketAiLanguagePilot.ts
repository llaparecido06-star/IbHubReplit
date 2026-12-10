export interface MarketAiLanguagePilotCase {
  id: string;
  question: string;
  baselineAnswer: string;
  requiredFacts: string[];
}

export interface MarketAiLanguagePilotScore {
  passed: boolean;
  missingFacts: string[];
  unexpectedNumbers: string[];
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

/**
 * Flags missing approved facts and numeric claims not present in the server answer.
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
