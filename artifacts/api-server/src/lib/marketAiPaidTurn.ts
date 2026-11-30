import { createHash, randomUUID } from "node:crypto";
import { RETAIL_PRODUCT_SOURCE_POLICY, retailExecutionUsesProductSources, type RetailSourceAttempt } from "./marketAiRetailSources.js";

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
    execution: normalizeJson(input.mode === "retail" && retailExecutionUsesProductSources(input.execution)
      ? { ...input.execution as object, product_source_policy: (input.execution as any)?.retail_data_policy
        ? (input.execution as any).retail_data_policy.preferred === "ytd"
          ? { ...RETAIL_PRODUCT_SOURCE_POLICY, sources: ["YTD"], availability: "ytd_only", merge_periods: false }
          : { ...RETAIL_PRODUCT_SOURCE_POLICY, sources: ["MENSAL", ...RETAIL_PRODUCT_SOURCE_POLICY.sources],
            availability: "monthly_then_consolidated_on_empty", merge_periods: false }
        : RETAIL_PRODUCT_SOURCE_POLICY }
      : input.execution ?? null),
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
  /** Filled by the transactional v6 commit, not supplied by the model. */
  user_message_id?: string;
  assistant_message_id?: string;
  usage_log_id?: string;
  created_at: string;
  question: string;
  table_name: string;
  plan_version: typeof MARKET_AI_EXECUTION_PLAN_VERSION;
  plan_hash: string;
  answer_hash: string;
  pre_ok: boolean;
  post_ok: boolean;
  charged: boolean;
  /** Billing eligibility is independent of semantic correctness. */
  billing_policy?: "data_returned";
  billing_validated?: boolean;
  reasons: string[];
  evidence: {
    used_tools: boolean;
    tool_returned_data: boolean;
    executed_blocks: string[];
    retail_source_attempts?: RetailSourceAttempt[];
    retail_scope_checks?: Array<{ block: number; pre_query_ok: boolean; post_query_ok: boolean; reasons: string[] }>;
    retail_temporal_attempts?: Array<{ block: number; source: string; year?: number; month?: number; status: string }>;
  };
  confirmation_plan_hash?: string;
  confirmation_required?: boolean;
}

export function isNonChargeableMarketAiAnswer(answer: string): boolean {
  const normalized = answer.trim();
  if (!normalized) return true;
  if (/NÃO ENCONTRADO NA BASE|Não há registros disponíveis para esta dimensão|sem dados globais para os filtros selecionados|CONSULTA NÃO DISPONÍVEL|FALHA NA CONSULTA|INCONSISTÊNCIA TÉCNICA|Não consegui gerar uma resposta|Não consegui validar essa resposta|Não consigo divulgar volumes ou valores absolutos/i
    .test(normalized)) return true;

  // Retrieved documents can be relevant to the topic without containing the
  // requested fact. A standalone "not found in the documents" answer is not
  // a successful paid answer, even when the retrieval returned other chunks.
  // Keep this narrow: a partial answer with actual findings is still billable.
  const plain = normalized.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(?:mas|porem|contudo|entretanto|no entanto|however|but)\b/.test(plain)) return false;
  return /^(?:desculpe[,!.]?\s*)?(?:(?:nao\s+(?:encontrei|localizei|ha|existem)\s+(?:informacoes?|dados|registros?)\b)|(?:i\s+(?:couldn't|could not|didn't|did not)\s+find\s+(?:information|data|records)\b)|(?:there\s+(?:is|are)\s+no\s+(?:information|data|records)\b))[^.!?\n]*[.!?]?\s*$/i
    .test(plain);
}

/**
 * Retrieval is not a finding: a document answer consisting only of
 * "not found" plus another absence statement or an offer to help is free.
 * Every clause must qualify, so partial answers with actual findings remain paid.
 */
export function isIdeal360AbsenceOnlyAnswer(answer: string): boolean {
  const plain = answer.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (!plain) return true;
  const clauses = plain.split(/[.!?\n]+\s*|\s*[,;]?\s+\b(?:mas|porem|contudo|entretanto|however|but)\b\s+/)
    .map(clause => clause.trim().replace(/^[,;:\s]+|[,;:\s]+$/g, ""))
    .filter(Boolean);
  let foundAbsence = false;
  for (const clause of clauses) {
    const absence = /\b(?:nao\s+(?:encontrei|localizei|achei|ha|existem|constam|fornece|fornecem|contem|inclui|incluem|apresenta|apresentam)\b|sem\s+(?:informacoes?|dados|registros?|lista|identificacao)\b|(?:nenhum|nenhuma)\s+(?:informacao|dado|registro|lista)\b|(?:could(?:n'?t| not)|did(?:n'?t| not))\s+find\b|there\s+(?:is|are)\s+no\s+(?:information|data|records)\b)/.test(clause);
    const offer = /^(?:se\s+.*\b(?:posso|podemos|pode|avise|informe)\b|para\s+(?:obter|consultar|saber)\b.*\b(?:avise|informe|pergunte|posso|podemos)\b|(?:posso|podemos)\s+(?:ajudar|consultar|buscar)\b|if\s+.*\b(?:can|could)\s+help\b)/.test(clause);
    if (!absence && !offer) return false;
    if (absence) foundAbsence = true;
  }
  return foundAbsence;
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
  billingPolicy?: "data_returned";
}): MarketAiPaidTurnReceipt {
  const reasons = new Set(input.extraReasons ?? []);
  const preOk = input.preQueryOk;
  const usableAnswer = !isNonChargeableMarketAiAnswer(input.answer)
    && !(input.plan.mode === "ideal360" && isIdeal360AbsenceOnlyAnswer(input.answer));
  const partialDataAnswer = input.billingPolicy === "data_returned" && input.toolReturnedData
    && /(?:\d+(?:[.,]\d+)?\s*%|US\$\s*\d|\*\*\d+(?:[.,]\d+)?\*\*)/.test(input.answer)
    && !/CONSULTA NÃO DISPONÍVEL|FALHA NA CONSULTA|INCONSISTÊNCIA TÉCNICA|Não consegui gerar uma resposta|Não consigo divulgar volumes ou valores absolutos/i.test(input.answer)
    && !(input.plan.mode === "ideal360" && isIdeal360AbsenceOnlyAnswer(input.answer));
  const postOk = input.postQueryOk
    && input.usedTools
    && input.toolReturnedData
    && usableAnswer;

  if (!preOk) reasons.add("pre_query_validation_failed");
  if (!input.usedTools) reasons.add("no_tool_execution");
  if (!input.toolReturnedData) reasons.add("no_verified_data");
  if (!input.answer.trim()) reasons.add("empty_answer");
  else if (!usableAnswer && !partialDataAnswer) reasons.add("non_chargeable_answer");
  if (!usableAnswer && partialDataAnswer) reasons.add("data_delivered_with_missing_findings");
  if (!input.postQueryOk) reasons.add("post_query_validation_failed");
  const requiredBlocks = (input.plan.execution as { required_blocks?: unknown } | null)?.required_blocks;
  const executionRecorded = Array.isArray(requiredBlocks) && requiredBlocks.length > 0
    && new Set(requiredBlocks).size === requiredBlocks.length
    && JSON.stringify(requiredBlocks) === JSON.stringify(input.executedBlocks);
  const confirmationMatches = (!input.confirmationRequired || input.confirmationPlanHash === input.plan.plan_hash)
    && (!input.confirmationPlanHash || input.confirmationPlanHash === input.plan.plan_hash);
  const billingValidated = input.usedTools && input.toolReturnedData && (usableAnswer || partialDataAnswer)
    && executionRecorded && confirmationMatches;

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
    charged: input.billingPolicy === "data_returned" ? billingValidated : preOk && postOk,
    ...(input.billingPolicy === "data_returned"
      ? { billing_policy: "data_returned" as const, billing_validated: billingValidated } : {}),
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