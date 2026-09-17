import { resolveTable } from "./marketAiRouter.js";
import {
  mergeMarketQueryIntentWithPrevious,
  normalizeStructuredPeriodFilters,
  validateMarketQueryIntent,
  type RawMarketQueryIntent,
  type ValidatedRankingIntent,
} from "./marketAiIntent.js";
import { requiresMarketIntentConfirmation } from "../routes/marketAi.js";
import { classifyMarketAnalysisType } from "../routes/marketAi.js";
import type { MarketAiRegressionCase, MarketAiRegressionExecution } from "./marketAiRegressionCorpus.js";

export interface MarketAiReplayObservation extends MarketAiRegressionExecution {
  executed: boolean;
  required_blocks: string[];
  evidence: { intent_valid: boolean; used_tools: boolean; tool_returned_data: boolean };
}

function blocks(question: string, intent: ValidatedRankingIntent): string[] {
  const text = question.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const result: string[] = [];
  const add = (value: string) => { if (!result.includes(value)) result.push(value); };
  const analysis = classifyMarketAnalysisType(question, intent);
  if (analysis === "ranking") add("ranking");
  if (analysis === "evolution" || intent.ano_inicio != null || intent.ano_fim != null || intent.comparison_years?.length
    || /\b(?:evolu|crescimento|por ano|anual)\w*/.test(text)) add("timeseries");
  if (analysis === "total") add("totals");
  if (intent.single_value) add("entity_detail");
  if ((intent.comparison_years?.length ?? 0) > 1) add("comparison");
  return result;
}

/** Pure replay seam: no model, database, network, or expected-plan input. */
export function replayMarketAiRegressionCase(item: MarketAiRegressionCase): MarketAiReplayObservation {
  const raw = item.raw_interpreter_output;
  if (!raw) {
    return {
      plan: {}, confirmation_required: false, charged: false, credit_delta: 0, charge_count: 0,
      answer: "Consulta não executada: intenção ausente.",
      executed: false, required_blocks: [], evidence: { intent_valid: false, used_tools: false, tool_returned_data: false },
    };
  }
  const selectors = item.base_selectors ?? {};
  const table = resolveTable(String(selectors.pais ?? "Brasil"), String(selectors.direcao ?? "importacao"));
  if (!table || raw.action !== "ranking") {
    return {
      plan: {}, confirmation_required: false, charged: false, credit_delta: 0, charge_count: 0,
      answer: raw.action === "clarify" ? "Consulta não executada: esclarecimento necessário." : "Consulta não executada.",
      executed: false, required_blocks: [], evidence: { intent_valid: false, used_tools: false, tool_returned_data: false },
    };
  }
  const normalized = normalizeStructuredPeriodFilters(raw);
  const merged = mergeMarketQueryIntentWithPrevious(normalized, null, item.question, table);
  const validation = validateMarketQueryIntent(merged, table, "pt");
  if (validation.status !== "ready") {
    return {
      plan: {}, confirmation_required: false, charged: false, credit_delta: 0, charge_count: 0,
      answer: "Consulta não executada: intenção não validada.",
      executed: false, required_blocks: [], evidence: { intent_valid: false, used_tools: false, tool_returned_data: false },
    };
  }
  const intent = validation.intent;
  const required = blocks(item.question, intent);
  const confirmation = requiresMarketIntentConfirmation(intent, item.question, null);
  const executed = !confirmation;
  const plan = {
    table_name: table, mode: table === "market_brasil_retail" ? "retail" : table === "market_global" ? "global" : "standard",
    dimensions: intent.dimensions ?? [intent.dimension],
    filters: intent.filters.map(filter => ({ dim: filter.dim, val: filter.val })),
    metrics: (() => {
      const analysis = classifyMarketAnalysisType(item.question, intent);
      if (analysis === "share") return ["share"];
      if (analysis === "average_price") return ["avg_price"];
      if (analysis === "evolution") {
        if (intent.metric === "both") return ["volume", "value", "growth"];
        return ["growth"];
      }
      return intent.rank_metrics ?? [intent.rank_by];
    })(),
    period: Object.fromEntries(Object.entries({
      ano: intent.ano, ano_inicio: intent.ano_inicio, ano_fim: intent.ano_fim, mes: intent.mes,
      mes_fim: intent.mes_fim, rolling_months: intent.rolling_months, comparison_years: intent.comparison_years,
    }).filter(([, value]) => value != null && (!Array.isArray(value) || value.length > 0))) as Record<string, string | number | number[] | null>,
    required_blocks: required,
  };
  return {
    plan, confirmation_required: confirmation, charged: executed, credit_delta: executed ? -1 : 0,
    charge_count: executed ? 1 : 0,
    answer: executed ? "Resposta validada com dados estruturados." : "Confirmação necessária antes da consulta.",
    executed, required_blocks: required,
    evidence: { intent_valid: true, used_tools: executed, tool_returned_data: executed },
  };
}