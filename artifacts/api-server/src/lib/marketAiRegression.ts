/**
 * Reusable scoring helpers for the Market AI regression corpus.
 *
 * The corpus deliberately scores captured model answers against immutable,
 * synthetic evidence. It never reads or mutates production data, so the same
 * questions can be replayed against two model versions.
 */

export interface MarketAiRegressionExpectation {
  /** Facts that must be present in the final answer. */
  evidence: string[];
  /** Entity and values that must occur together in one result line. */
  boundEvidence?: Array<{ entity: string; values: string[] }>;
  /** Expected server-owned query scope for this answer. */
  scope?: MarketAiRegressionScope;
  /** Entity and values that must never occur together in one result line. */
  contradictoryEvidence?: Array<{ entity: string; values: string[] }>;
}

export interface MarketAiRegressionOutput {
  answer: string;
  scope?: MarketAiRegressionScope;
}

export interface MarketAiRegressionScope {
  dimension: string;
  filters: Array<{ dim: string; val: string }>;
  rankBy: "value" | "volume";
  period: {
    ano?: number;
    mes?: number;
    mes_fim?: number;
    ano_inicio?: number;
    ano_fim?: number;
  };
}

export interface MarketAiRegressionScore {
  cases: number;
  answersWithoutEvidence: number;
  contradictoryAnswers: number;
  noEvidenceRate: number;
  contradictionRate: number;
  passed: number;
}

export interface MarketAiRegressionRun {
  model: string;
  outputs: Record<string, MarketAiRegressionOutput>;
}

export interface MarketAiRegressionCaseForScoring {
  id: string;
  expected: MarketAiRegressionExpectation;
}

function includesFact(answer: string, fact: string): boolean {
  return answer.toLocaleLowerCase().includes(fact.toLocaleLowerCase());
}

function hasBoundEvidence(
  answer: string,
  expectation: { entity: string; values: string[] },
): boolean {
  return answer.split("\n").some(line =>
    includesFact(line, expectation.entity)
    && expectation.values.every(value => includesFact(line, value)),
  );
}

function canonicalScope(scope: MarketAiRegressionScope): string {
  return JSON.stringify({
    ...scope,
    filters: [...scope.filters].sort((a, b) =>
      a.dim.localeCompare(b.dim) || a.val.localeCompare(b.val),
    ),
  });
}

/**
 * Scores grounded-evidence regressions without calling a model or a database.
 * A missing-evidence answer is one where at least one required fact is absent.
 * A contradiction is independently counted when a forbidden fact is present.
 */
export function scoreMarketAiRegression(
  cases: readonly MarketAiRegressionCaseForScoring[],
  outputs: Record<string, MarketAiRegressionOutput>,
): MarketAiRegressionScore {
  let answersWithoutEvidence = 0;
  let contradictoryAnswers = 0;
  let passed = 0;

  for (const regressionCase of cases) {
    const answer = outputs[regressionCase.id]?.answer ?? "";
    const hasAllEvidence = regressionCase.expected.evidence.length > 0
      && regressionCase.expected.evidence.every(fact => includesFact(answer, fact))
      && (regressionCase.expected.boundEvidence ?? [])
        .every(expectation => hasBoundEvidence(answer, expectation));
    const hasContradictoryEvidence = (regressionCase.expected.contradictoryEvidence ?? [])
      .some(expectation => hasBoundEvidence(answer, expectation));
    const hasContradictoryScope = Boolean(
      regressionCase.expected.scope
      && outputs[regressionCase.id]?.scope
      && canonicalScope(regressionCase.expected.scope) !== canonicalScope(outputs[regressionCase.id].scope!),
    );
    const isContradictory = hasContradictoryEvidence || hasContradictoryScope;

    if (!hasAllEvidence) answersWithoutEvidence++;
    if (isContradictory) contradictoryAnswers++;
    if (hasAllEvidence && !isContradictory) passed++;
  }

  const casesCount = cases.length;
  return {
    cases: casesCount,
    answersWithoutEvidence,
    contradictoryAnswers,
    noEvidenceRate: casesCount ? answersWithoutEvidence / casesCount : 0,
    contradictionRate: casesCount ? contradictoryAnswers / casesCount : 0,
    passed,
  };
}

/** Compare two model runs using exactly the same immutable regression cases. */
export function compareMarketAiRegressionRuns(
  cases: readonly MarketAiRegressionCaseForScoring[],
  runs: readonly MarketAiRegressionRun[],
): Record<string, MarketAiRegressionScore> {
  return Object.fromEntries(runs.map(run => [
    run.model,
    scoreMarketAiRegression(cases, run.outputs),
  ]));
}
