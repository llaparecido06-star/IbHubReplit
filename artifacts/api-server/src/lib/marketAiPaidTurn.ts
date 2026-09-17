import { createHash, randomUUID } from "node:crypto";

export const MARKET_AI_EXECUTION_PLAN_VERSION = 1 as const;

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

function normalizeJson(value: unknown): JsonValue {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(normalizeJson);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key, item]) => !key.startsWith("_") && item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, normalizeJson(item)]),
    );
  }
  return String(value);
}

function stableJson(value: unknown): string {
  return JSON.stringify(normalizeJson(value));
}

export interface MarketAiExecutionPlan {
  version: typeof MARKET_AI_EXECUTION_PLAN_VERSION;
  plan_hash: string;
  canonical_payload: string;
  table_name: string;
  mode: string;
  question: string;
  filters: JsonValue;
  intent: JsonValue;
  execution: JsonValue;
}

export function createMarketAiExecutionPlan(input: {
  tableName: string;
  mode: string;
  question: string;
  filtros?: unknown;
  intent?: unknown;
  execution?: unknown;
}): MarketAiExecutionPlan {
  const payload = {
    version: MARKET_AI_EXECUTION_PLAN_VERSION,
    table_name: input.tableName,
    mode: input.mode,
    question: input.question.trim(),
    filters: normalizeJson(input.filtros ?? {}),
    intent: normalizeJson(input.intent ?? null),
    execution: normalizeJson(input.execution ?? null),
  };
  const canonicalPayload = stableJson(payload);
  return {
    ...payload,
    canonical_payload: canonicalPayload,
    plan_hash: createHash("sha256").update(canonicalPayload).digest("hex"),
  };
}

export interface MarketAiPaidTurnReceipt {
  turn_id: string;
  created_at: string;
  question: string;
  table_name: string;
  plan_version: typeof MARKET_AI_EXECUTION_PLAN_VERSION;
  plan_hash: string;
  answer_hash: string;
  pre_ok: boolean;
  post_ok: boolean;
  charged: boolean;
  reasons: string[];
  evidence: {
    used_tools: boolean;
    tool_returned_data: boolean;
    executed_blocks: string[];
  };
  confirmation_plan_hash?: string;
  confirmation_required?: boolean;
}

export function isNonChargeableMarketAiAnswer(answer: string): boolean {
  const normalized = answer.trim();
  if (!normalized) return true;
  return /NÃO ENCONTRADO NA BASE|Não há registros disponíveis para esta dimensão|sem dados globais para os filtros selecionados|CONSULTA NÃO DISPONÍVEL|FALHA NA CONSULTA|INCONSISTÊNCIA TÉCNICA|Não consegui gerar uma resposta|Não consegui validar essa resposta|Não consigo divulgar volumes ou valores absolutos/i
    .test(normalized);
}

export function buildMarketAiPaidTurnReceipt(input: {
  plan: MarketAiExecutionPlan;
  answer: string;
  usedTools: boolean;
  toolReturnedData: boolean;
  preQueryOk: boolean;
  postQueryOk: boolean;
  extraReasons?: string[];
  turnId?: string;
  confirmationPlanHash?: string | null;
  confirmationRequired?: boolean;
  executedBlocks: string[];
}): MarketAiPaidTurnReceipt {
  const reasons = new Set(input.extraReasons ?? []);
  const preOk = input.preQueryOk;
  const usableAnswer = !isNonChargeableMarketAiAnswer(input.answer);
  const postOk = input.postQueryOk
    && input.usedTools
    && input.toolReturnedData
    && usableAnswer;

  if (!preOk) reasons.add("pre_query_validation_failed");
  if (!input.usedTools) reasons.add("no_tool_execution");
  if (!input.toolReturnedData) reasons.add("no_verified_data");
  if (!input.answer.trim()) reasons.add("empty_answer");
  else if (!usableAnswer) reasons.add("non_chargeable_answer");
  if (!input.postQueryOk) reasons.add("post_query_validation_failed");

  return {
    turn_id: input.turnId ?? randomUUID(),
    created_at: new Date().toISOString(),
    question: input.plan.question,
    table_name: input.plan.table_name,
    plan_version: input.plan.version,
    plan_hash: input.plan.plan_hash,
    answer_hash: createHash("sha256").update(input.answer).digest("hex"),
    pre_ok: preOk,
    post_ok: postOk,
    charged: preOk && postOk,
    reasons: [...reasons],
    evidence: {
      used_tools: input.usedTools,
      tool_returned_data: input.toolReturnedData,
      executed_blocks: input.executedBlocks,
    },
    ...(input.confirmationPlanHash
      ? { confirmation_plan_hash: input.confirmationPlanHash }
      : {}),
    ...(input.confirmationRequired ? { confirmation_required: true } : {}),
  };
}