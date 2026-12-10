// Decisões de cobrança, validação dos blocos executados e manifesto do turno pago.
import { isToolDataResult, type SessionFiltros } from "./marketAiQueryBasics.js";
import { createMarketAiExecutionPlan, type MarketAiExecutionPlan, type MarketAiPaidTurnReceipt, buildMarketAiPaidTurnReceipt } from "./marketAiPaidTurn.js";
import { type ValidatedRankingIntent, buildValidatedToolArgsForEachDimension } from "./marketAiIntent.js";

export function isMarketEmptyResult(answer: string): boolean {
  return answer.includes("NÃO ENCONTRADO NA BASE")
    || answer.includes("Não há registros disponíveis para esta dimensão")
    || /sem dados globais para os filtros selecionados/i.test(answer);
}

export function shouldChargeMarketAiResponse(input: {
  tableName: string;
  answer: string;
  usedTools: boolean;
  toolReturnedData: boolean;
  isFreeContextCorrection: boolean;
  preQueryOk?: boolean;
  postQueryOk?: boolean;
}): boolean {
  if (!input.usedTools || !input.toolReturnedData) return false;
  if (isMarketEmptyResult(input.answer)) return false;
  if (input.answer.includes("CONSULTA NÃO DISPONÍVEL") || input.answer.includes("FALHA NA CONSULTA")) return false;
  // Semantic validation is audited separately. Returned data is billable even
  // when the understanding is wrong; absence and technical failures stay free.
  return true;
}

export function shouldPersistMarketAiIntent(input: {
  tableName: string;
  answer: string;
  usedTools: boolean;
  toolReturnedData: boolean;
  positionLookupHandled: boolean;
  preQueryOk?: boolean;
  postQueryOk?: boolean;
}): boolean {
  if (
    input.positionLookupHandled
    || !input.usedTools
    || !input.toolReturnedData
    || isMarketEmptyResult(input.answer)
  ) return false;
  if (
    input.tableName === "market_brasil_imports"
    && (input.preQueryOk !== true || input.postQueryOk !== true)
  ) return false;
  return true;
}

export function allRequiredMarketBlocksHaveData(results: string[]): boolean {
  return results.length > 0 && results.every(result => {
    const body = result.replace(/^##[^\n]*\n/, "").trim();
    return isToolDataResult(body)
      && !/^Não encontrei/i.test(body)
      && !/⚠️ (?:FALHA NA CONSULTA|FILTRO NÃO SUPORTADO|CONSULTA NÃO DISPONÍVEL)|ℹ️ NÃO ENCONTRADO NA BASE/i.test(body);
  });
}

export function validateExecutedMarketBlocks(
  requiredBlocks: string[],
  executedBlocks: string[],
  results: string[],
): boolean {
  if (
    requiredBlocks.length === 0
    || requiredBlocks.length !== executedBlocks.length
    || requiredBlocks.length !== results.length
    || new Set(requiredBlocks).size !== requiredBlocks.length
    || new Set(executedBlocks).size !== executedBlocks.length
  ) {
    return false;
  }
  return requiredBlocks.every((block, index) => executedBlocks[index] === block)
    && allRequiredMarketBlocksHaveData(results);
}

/** A paid turn must execute the manifest committed by the validated plan. */
export function matchesPlannedMarketExecution(
  plannedExecution: unknown,
  actualExecution: unknown,
  executedBlocks: string[],
  results: string[],
): boolean {
  const canonical = (execution: unknown) => createMarketAiExecutionPlan({
    tableName: "scope-check",
    mode: "standard",
    question: "scope-check",
    execution,
  }).execution;
  const actual = actualExecution as { required_blocks?: string[] } | null;
  return Boolean(actual && Array.isArray(actual.required_blocks))
    && JSON.stringify(canonical(plannedExecution)) === JSON.stringify(canonical(actualExecution))
    && validateExecutedMarketBlocks(actual!.required_blocks!, executedBlocks, results);
}

export type MarketAnalysisType = "total" | "ranking" | "share" | "average_price" | "evolution";

export function classifyMarketAnalysisType(
  question: string,
  intent: Pick<ValidatedRankingIntent, "single_value" | "direct_answer" | "metric" | "ano_inicio" | "ano_fim">,
): MarketAnalysisType {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\bpreco\s+medio\b/.test(normalized)) {
    return /\b(?:evolu\w*|serie|histor\w*|crescimento|ano\s+a\s+ano)\b/.test(normalized)
      ? "evolution"
      : "average_price";
  }
  if (
    intent.ano_inicio != null
    || intent.ano_fim != null
    || /\b(?:evolu\w*|crescimento|variacao|tendencia|ano\s+a\s+ano|yoy)\b/.test(normalized)
  ) {
    return "evolution";
  }
  if (intent.single_value && intent.direct_answer === "share") return "share";
  if (intent.single_value && intent.metric) return "total";
  return "ranking";
}

export function createMarketAiPaidTurnArtifacts(input: {
  tableName: string;
  mode: string;
  question: string;
  filtros: SessionFiltros;
  intent?: ValidatedRankingIntent | null;
  execution?: unknown;
  answer: string;
  usedTools: boolean;
  toolReturnedData: boolean;
  preQueryOk?: boolean;
  postQueryOk?: boolean;
  extraReasons?: string[];
  turnId?: string;
  confirmationPlanHash?: string | null;
  confirmationRequired?: boolean;
  executedBlocks?: string[];
  plan?: MarketAiExecutionPlan;
}): { plan: MarketAiExecutionPlan; receipt: MarketAiPaidTurnReceipt } {
  let plan = input.plan ?? createMarketAiExecutionPlan({
    tableName: input.tableName,
    mode: input.mode,
    question: input.question,
    filtros: input.filtros,
    intent: input.intent,
    execution: input.execution,
  });
  let executedBlocks = input.executedBlocks ?? [];
  const sourceExecution = plan.execution as { required_blocks?: unknown } | null;
  if (input.usedTools && input.toolReturnedData && !input.confirmationRequired
    && !input.confirmationPlanHash
    && (!Array.isArray(sourceExecution?.required_blocks) || sourceExecution.required_blocks.length === 0
      || executedBlocks.length === 0)) {
    // Legacy/dynamic paths may return real data without a validated ranking.
    // Record delivery honestly, keeping the original source execution for
    // review, instead of pretending its semantic intent passed validation.
    executedBlocks = ["1:source_data_delivery"];
    plan = createMarketAiExecutionPlan({
      tableName: input.tableName, mode: input.mode, question: input.question,
      filtros: input.filtros, intent: input.intent,
      execution: { analysis_type: "data_delivery", required_blocks: executedBlocks,
        tool_args: [{ operation: "source_data_delivery", source: input.tableName }],
        source_execution: plan.execution },
    });
  }
  return {
    plan,
    receipt: buildMarketAiPaidTurnReceipt({
      plan,
      answer: input.answer,
      usedTools: input.usedTools,
      toolReturnedData: input.toolReturnedData,
      preQueryOk: input.preQueryOk === true,
      postQueryOk: input.postQueryOk === true,
      extraReasons: input.extraReasons,
      turnId: input.turnId,
      confirmationPlanHash: input.confirmationPlanHash,
      confirmationRequired: input.confirmationRequired,
      executedBlocks,
      billingPolicy: "data_returned",
    }),
  };
}

export function buildValidatedIntentExecutionManifest(
  intent: ValidatedRankingIntent,
  tableName: string,
  question: string,
): {
  analysis_type: MarketAnalysisType;
  required_blocks: string[];
  tool_args: Array<Record<string, unknown>>;
} {
  const baseToolArgs = buildValidatedToolArgsForEachDimension(intent, tableName)
    .map(args => ({ ...args }));
  if (intent.producer_portfolio_country) {
    return {
      analysis_type: "ranking",
      required_blocks: [
        `1:distribuidor:${intent.rank_by}:${intent.ano ?? "all"}`,
        `portfolio:${intent.producer_portfolio_country}:complete`,
      ],
      tool_args: [
        { ...baseToolArgs[0], operation: "importer_ranking" },
        { ...baseToolArgs[0], operation: "complete_distinct_producers_by_importer",
          dimension: "produtor", top_n: null,
          filters: [...intent.filters, { dim: "pais_origem", val: intent.producer_portfolio_country }],
          distinct_by: ["distribuidor", "produtor"], complete: true },
      ],
    };
  }
  const toolArgs: Array<Record<string, unknown>> = intent.comparison_years?.length
    ? intent.comparison_years.flatMap(year =>
      baseToolArgs.map(args => ({
        ...args,
        ano: year,
        ano_inicio: undefined,
        ano_fim: undefined,
      }))
    )
    : baseToolArgs;
  return {
    analysis_type: classifyMarketAnalysisType(question, intent),
    required_blocks: toolArgs.map((args, index) =>
      `${index + 1}:${String(args.dimension ?? intent.dimension)}:${String(args.rank_by ?? intent.rank_by)}:${String(args.ano ?? "all")}`,
    ),
    tool_args: toolArgs,
  };
}

export function materializeValidatedTemporalPlan(input: {
  intent: ValidatedRankingIntent;
  question: string;
  dimensions: string[];
  yearStart: number;
  yearEnd: number;
  metricMode: "share" | "value" | "volume" | "both";
  metricModeByDimension?: Record<string, "share" | "value" | "volume" | "both">;
  compact?: boolean;
}): {
  effectiveIntent: ValidatedRankingIntent;
  manifest: { analysis_type: "evolution"; required_blocks: string[]; tool_args: Array<Record<string, unknown>> };
} {
  const metrics = input.metricMode === "both"
    ? ["value", "volume"] as const
    : input.intent.rank_metrics?.length ? input.intent.rank_metrics : [input.intent.rank_by];
  const effectiveIntent = {
    ...input.intent,
    dimension: input.dimensions[0] ?? input.intent.dimension,
    dimensions: input.dimensions,
    rank_metrics: [...metrics],
    ano: undefined,
    ano_inicio: input.yearStart,
    ano_fim: input.yearEnd,
    comparison_years: undefined,
  };
  const base = buildValidatedIntentExecutionManifest(effectiveIntent, "market_brasil_imports", input.question);
  const tool_args = base.tool_args.map(args => {
    const dimension = String(args.dimension ?? effectiveIntent.dimension);
    const rank_by = args.rank_by === "volume" ? "volume" : "value";
    const mode = input.metricModeByDimension?.[dimension] ?? input.metricMode;
    return { ...args, dimension, ano: undefined, ano_inicio: input.yearStart, ano_fim: input.yearEnd,
      metric: mode === "share" ? "share" : rank_by, growth: true, rank_by,
      ...(input.compact ? { compact: true } : {}) };
  });
  return {
    effectiveIntent,
    manifest: {
      analysis_type: "evolution",
      required_blocks: tool_args.map((args, index) =>
        `${index + 1}:${String(args.dimension)}:${String(args.rank_by)}:${String(args.metric)}:${input.yearStart}-${input.yearEnd}`),
      tool_args,
    },
  };
}
