import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../routes/marketAi.ts", import.meta.url), "utf8");
const atomicCommitMigration = readFileSync(
  new URL("../../../../supabase/migrations/v181_market_ai_atomic_validated_paid_turn.sql", import.meta.url),
  "utf8",
);

describe("market-ai clarification and credit ordering", () => {
  it("returns a standard-mode clarification before the paid-query credit gate", () => {
    const standardIntentStart = source.indexOf("// ── Intenção validada server-side");
    const clarificationBranch = source.indexOf('if (validation.status === "clarify")', standardIntentStart);
    const paidGateComment = source.indexOf("A partir daqui qualquer caminho pode consultar dados", clarificationBranch);
    const paidGate = source.indexOf("credits.credits_remaining <= 0", paidGateComment);

    expect(standardIntentStart).toBeGreaterThan(-1);
    expect(clarificationBranch).toBeGreaterThan(standardIntentStart);
    expect(paidGateComment).toBeGreaterThan(clarificationBranch);
    expect(paidGate).toBeGreaterThan(paidGateComment);
  });

  it("reports model interpretation failures as free service errors, not fake clarifications", () => {
    const failureBranch = source.indexOf('logger.warn({ err, tableName }, "market-ai intent interpretation failed")');
    const paidGateComment = source.indexOf("A partir daqui qualquer caminho pode consultar dados", failureBranch);

    expect(failureBranch).toBeGreaterThan(-1);
    expect(source.indexOf('res.status(503).json({ error });', failureBranch)).toBeGreaterThan(failureBranch);
    expect(source.indexOf("rawIntent = looksLikeRankingQuestion(question)", failureBranch)).toBe(-1);
    expect(paidGateComment).toBeGreaterThan(failureBranch);
  });

  it("asks for a Região/DOC choice before the paid-query credit gate", () => {
    const standardIntentStart = source.indexOf("// ── Intenção validada server-side");
    const choiceBranch = source.indexOf("const sendGeographyChoice", standardIntentStart);
    const paidGateComment = source.indexOf("A partir daqui qualquer caminho pode consultar dados", choiceBranch);
    const paidGate = source.indexOf("credits.credits_remaining <= 0", paidGateComment);

    expect(choiceBranch).toBeGreaterThan(standardIntentStart);
    expect(paidGateComment).toBeGreaterThan(choiceBranch);
    expect(paidGate).toBeGreaterThan(paidGateComment);
  });

  it("returns complex-query confirmation before the paid-query credit gate", () => {
    const standardIntentStart = source.indexOf("// ── Intenção validada server-side");
    const confirmationBranch = source.indexOf("requiresMarketIntentConfirmation(validatedRankingIntent", standardIntentStart);
    const paidGateComment = source.indexOf("A partir daqui qualquer caminho pode consultar dados", confirmationBranch);
    const paidGate = source.indexOf("credits.credits_remaining <= 0", paidGateComment);

    expect(confirmationBranch).toBeGreaterThan(standardIntentStart);
    expect(paidGateComment).toBeGreaterThan(confirmationBranch);
    expect(paidGate).toBeGreaterThan(paidGateComment);
  });

  it("does not expose persisted intent metadata through session endpoints", () => {
    const helper = source.indexOf("function publicSessionFiltros");
    const sessionsRoute = source.indexOf('router.get("/market-ai/sessions"');
    const detailRoute = source.indexOf('router.get("/market-ai/sessions/:id"');

    expect(helper).toBeGreaterThan(-1);
    expect(source.indexOf("filtros: publicSessionFiltros(s.filtros)", sessionsRoute))
      .toBeGreaterThan(sessionsRoute);
    expect(source.indexOf("publicSessionFiltros((session as any).filtros)", detailRoute))
      .toBeGreaterThan(detailRoute);
  });

  it("routes market-wide annual average-price evolution before ranking interpretation", () => {
    const standardIntentStart = source.indexOf("// ── Intenção validada server-side");
    const deterministicAveragePriceBranch = source.indexOf(
      "if (marketWideAveragePriceEvolutionIntent)",
      standardIntentStart,
    );
    const rankingInterpreter = source.indexOf(
      "rawIntent = await interpretMarketQuery(",
      deterministicAveragePriceBranch,
    );
    const annualAveragePriceExecution = source.indexOf(
      "else if (isBrasilImportsAveragePriceSeries)",
      rankingInterpreter,
    );

    expect(deterministicAveragePriceBranch).toBeGreaterThan(standardIntentStart);
    expect(rankingInterpreter).toBeGreaterThan(deterministicAveragePriceBranch);
    expect(annualAveragePriceExecution).toBeGreaterThan(rankingInterpreter);
  });

  it("requires free confirmation when server enforcement restores an explicit constraint", () => {
    const enforcement = source.indexOf("explicitIntentConstraintConflicts = enforced.conflicts");
    const confirmation = source.indexOf(
      "explicitIntentConstraintConflicts.length > 0",
      enforcement,
    );
    const paidGate = source.indexOf(
      "A partir daqui qualquer caminho pode consultar dados",
      confirmation,
    );
    expect(enforcement).toBeGreaterThan(-1);
    expect(confirmation).toBeGreaterThan(enforcement);
    expect(paidGate).toBeGreaterThan(confirmation);
  });

  it("persists and suggests from the same scope used for execution", () => {
    const executedScope = source.indexOf(
      "const executedScopeIntent = executedPaidTurnIntent ?? exactIntent ?? temporalExecutionIntent",
    );
    const suggestions = source.indexOf(
      "prepareMarketAnswerSuggestions(aiAnswer, tableName, executedScopeIntent)",
      executedScope,
    );
    const paidPlan = source.indexOf(
      "intent: paidTurnIntent",
      suggestions,
    );
    expect(executedScope).toBeGreaterThan(-1);
    expect(suggestions).toBeGreaterThan(executedScope);
    expect(paidPlan).toBeGreaterThan(suggestions);
    expect(atomicCommitMigration).toContain("'{_validatedRankingIntent}'");
    expect(atomicCommitMigration).toContain("p_execution_plan -> 'intent'");
  });

  it("keeps a confirmed plan pending until the paid turn commits", () => {
    const confirmationRestore = source.indexOf("validatedRankingIntent = pendingConfirmation.intent");
    const creditCommit = source.indexOf("const { ok: creditConsumed", confirmationRestore);

    expect(confirmationRestore).toBeGreaterThan(-1);
    expect(creditCommit).toBeGreaterThan(confirmationRestore);
    expect(atomicCommitMigration).toContain("v_pending := v_filtros -> '_pendingMarketIntentConfirmation'");
    expect(atomicCommitMigration).toContain("Confirmed Market AI plan no longer matches the executed plan");
    expect(atomicCommitMigration).toContain("v_filtros := v_filtros - '_pendingMarketIntentConfirmation'");
  });

  it("rejects an expired confirmation button instead of interpreting it as a query", () => {
    const staleGuard = source.indexOf("isExplicitMarketIntentConfirmationSubmission(persistedQuestion)");
    const rankingInterpreter = source.indexOf("rawIntent = await interpretMarketQuery(", staleGuard);
    expect(staleGuard).toBeGreaterThan(-1);
    expect(rankingInterpreter).toBeGreaterThan(staleGuard);
  });

  it("preserves ranking metrics for a short dimension continuation", () => {
    const validation = source.indexOf("preserveBrasilImportsFollowUpRankingMetrics(");
    const assignment = source.indexOf(
      "validatedRankingIntent = preserveBrasilImportsFollowUpRankingMetrics(",
      validation,
    );
    const confirmation = source.indexOf("requiresMarketIntentConfirmation(validatedRankingIntent", assignment);
    expect(validation).toBeGreaterThan(-1);
    expect(assignment).toBeGreaterThan(validation);
    expect(confirmation).toBeGreaterThan(assignment);
  });

  it("materializes temporal plans through the before-dispatch callback", () => {
    expect(source).toContain("beforeDispatch?: (effectiveIntent: ValidatedRankingIntent");
    expect(source).toContain("input.beforeDispatch?.(finalPlan.effectiveIntent, finalPlan.manifest)");
    expect(source).toContain("materializeTemporalPlanBeforeDispatch");
    expect(source).toContain("confirmedPlanHash !== standardPreDispatchPlan.plan_hash");
  });

  it("hashes exact Retail calls and records one block per invocation", () => {
    expect(source).toContain('group_by: "marca"');
    expect(source).toContain("retailToolArgs.map(async (call, index)");
    expect(source).toContain("required_blocks: retailToolArgs.map((args, index)");
    expect(source).toContain("const immutableArgs = { ...call }");
  });

  it("uses available Ideal360 context without citation-format gating", () => {
    expect(source).toContain("toolReturnedData = Boolean(context && aiAnswer.trim())");
    expect(source).not.toContain("validateIdeal360Evidence(aiAnswer");
    expect(source).not.toContain("Não foi possível validar documentalmente esta resposta");
  });

  it("merges a pending field revision before progressive clarification", () => {
    const revisionMerge = source.indexOf("if (pendingIntentForRevision) {");
    const progressiveMerge = source.indexOf("else if (pendingProgressiveIntent)", revisionMerge);
    const progressiveClarification = source.indexOf(
      "requireProgressiveMarketIntentClarification(rawIntent",
      progressiveMerge,
    );
    expect(revisionMerge).toBeGreaterThan(-1);
    expect(progressiveMerge).toBeGreaterThan(revisionMerge);
    expect(progressiveClarification).toBeGreaterThan(progressiveMerge);
  });

  it("recaptures explicit constraints from the merged revision before enforcement", () => {
    const mergedIntent = source.indexOf(
      "const mergedIntent = mergeMarketQueryIntentWithPrevious(",
    );
    const revisionRecapture = source.indexOf(
      "if (pendingIntentForRevision) {",
      mergedIntent,
    );
    const enforcement = source.indexOf(
      "enforceBrasilImportsExplicitIntentConstraints(",
      revisionRecapture,
    );
    expect(mergedIntent).toBeGreaterThan(-1);
    expect(revisionRecapture).toBeGreaterThan(mergedIntent);
    expect(enforcement).toBeGreaterThan(revisionRecapture);
  });
});