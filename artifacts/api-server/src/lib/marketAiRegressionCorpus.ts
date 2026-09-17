import { readFile } from "node:fs/promises";
import { createHash, verify as verifySignature, createPublicKey } from "node:crypto";
import type { RawMarketQueryIntent } from "./marketAiIntent.js";

export const MARKET_AI_REGRESSION_CORPUS_VERSION = 1 as const;
export const MARKET_AI_HISTORICAL_INTERACTION_COUNT = 759 as const;

export type MarketAiPeriodValue = string | number | number[] | null;

export interface MarketAiExpectedPlan {
  table_name: string;
  mode: string;
  dimensions: string[];
  filters: Array<{ dim: string; val: string }>;
  metrics: string[];
  period: Record<string, MarketAiPeriodValue>;
  required_blocks: string[];
}

export interface MarketAiRegressionCase {
  id: string;
  question: string;
  context?: Array<{ role: "user" | "assistant"; text: string }>;
  base_selectors?: Record<string, unknown>;
  sanitization: { sanitized: true; removed_fields: string[] };
  raw_interpreter_output?: RawMarketQueryIntent | null;
  expected: {
    status?: "reviewed" | "clarification" | "control" | "no_valid_query" | "unreviewed";
    plan: MarketAiExpectedPlan | null;
    confirmation_required: boolean | null;
    charge: { charged: boolean; credit_delta: number; exactly_once: boolean } | null;
    answer: { usable: boolean; min_length?: number } | null;
  };
}

export interface MarketAiRegressionCorpus {
  version: typeof MARKET_AI_REGRESSION_CORPUS_VERSION;
  expected_count: number;
  source?: {
    selected_count: number;
    source_role: "user";
    newest_created_at: string;
    oldest_created_at: string;
  };
  provenance: {
    source_type: "historical_export";
    sanitized: true;
    schema_revision: string;
    no_person_user_ids: true;
  };
  cases: MarketAiRegressionCase[];
}

export interface MarketAiReviewManifest {
  schema_revision: string;
  corpus_sha256: string;
  review_method: "independent_gold_review" | "independent_adjudication";
  reviewed_at: string;
  reviewer_key_id: string;
  signature: string;
  cases: Array<{ id: string; expectation_sha256: string; raw_interpreter_output_sha256?: string }>;
}

export interface MarketAiRegressionExecution {
  plan: Partial<MarketAiExpectedPlan> & { plan_hash?: string };
  confirmation_required?: boolean;
  charged: boolean;
  credit_delta: number;
  charge_count?: number;
  answer: string;
}

const FORBIDDEN_KEYS = /^(?:raw[_-]?(?:message|content)|user|session|conversation|message|auth|access|refresh|api|customer|person|full|address|street|cep|zip|postal|phone|mobile)[_-]?(?:id|token|key|secret|email|name|number)?$/i;
const SENSITIVE_STRING = /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d(?:[\s().-]\d){7,})\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b|\beyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\b|\b(?:sk|rk|pk)[-_][a-zA-Z0-9_-]{12,}\b|\b(?:cpf|cnpj)\s*[:#-]?\s*\d[\d./ -]{8,}\d|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|(?:customer|person|full)\s+(?:name|nome)|(?:nome\s+(?:completo|da\s+pessoa))|\b(?:user|session|message|conversation)[_-]?id\s*[:=]|\b(?:meu\s+nome\s+[ée]|cliente|usu[aá]rio|consumidor|pessoa)\s*[:=-]?\s*[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ][\p{L}'-]+(?:\s+[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ][\p{L}'-]+)+|\b(?:rua|avenida|av\.?|alameda|travessa|estrada|rodovia|praça)\s+[\p{L}0-9][\p{L}0-9 .'-]{2,}\s*,?\s*\d+\b|\bCEP\s*[:=-]?\s*\d{5}-?\d{3}\b)/iu;
const DIMENSION_RE = /^[a-z][a-z0-9_]{1,63}$/;
const ROOT_KEYS = new Set(["version", "expected_count", "source", "provenance", "cases"]);
const CASE_KEYS = new Set(["id", "question", "context", "base_selectors", "sanitization", "raw_interpreter_output", "expected"]);
const EXPECTED_KEYS = new Set(["status", "plan", "confirmation_required", "charge", "answer"]);
const PLAN_KEYS = new Set(["table_name", "mode", "dimensions", "filters", "metrics", "period", "required_blocks"]);
const PROVENANCE_KEYS = new Set(["source_type", "sanitized", "schema_revision", "no_person_user_ids"]);
const MANIFEST_KEYS = new Set(["schema_revision", "corpus_sha256", "review_method", "reviewed_at", "reviewer_key_id", "signature", "cases"]);
const RAW_INTENT_KEYS = new Set([
  "action", "dimension", "dimensions", "filters", "or_filters", "rank_by", "rank_metrics",
  "ano", "ano_inicio", "ano_fim", "mes", "mes_fim", "top_n", "confidence", "ambiguities",
  "unsupported_filters", "clarification", "follow_up", "clear_filters", "clear_period",
  "remove_filter_dimensions", "preco_min_usd", "preco_max_usd", "single_value", "metric",
  "direct_answer", "country_scope", "country_scope_label", "comparison_years", "rolling_months",
  "missing_fields",
]);
const PERIOD_KEYS = new Set(["ano", "ano_inicio", "ano_fim", "mes", "mes_fim", "rolling_months", "comparison_years"]);
const EAN_TOKEN = /\b(?:\d{8}|\d{12,14})\b/g;

function fail(path: string, message: string): never {
  throw new Error(`Invalid Market AI regression corpus at ${path}: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertKeys(value: Record<string, unknown>, allowed: Set<string>, path: string): void {
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail(`${path}.${key}`, "unknown field is not allowed");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function sha256(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function validEan(value: string): boolean {
  if (![8, 12, 13, 14].includes(value.length)) return false;
  const digits = [...value].map(Number);
  const check = digits.pop()!;
  const sum = digits.reduce((total, digit, index) =>
    total + digit * ((digits.length - index) % 2 === 1 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export function canonicalReviewPayload(manifest: MarketAiReviewManifest): string {
  const { signature: _signature, ...payload } = manifest;
  return canonical(payload);
}

export function corpusSha256(corpus: MarketAiRegressionCorpus): string {
  return sha256(corpus);
}

export function expectationSha256(expected: MarketAiRegressionCase["expected"]): string {
  return sha256(normalizedExpectation(expected));
}

export function rawInterpreterOutputSha256(raw: unknown): string {
  return sha256(raw ?? null);
}

function normalizedExpectation(expected: MarketAiRegressionCase["expected"]): unknown {
  if (expected.plan === null) return expected;
  return {
    ...expected,
    plan: {
      ...expected.plan,
      dimensions: [...expected.plan.dimensions].sort(),
      metrics: [...expected.plan.metrics].sort(),
      filters: [...expected.plan.filters].sort((a, b) => `${a.dim}\u0000${a.val}`.localeCompare(`${b.dim}\u0000${b.val}`)),
    },
  };
}

function scanForbiddenKeys(value: unknown, path: string): void {
  if (typeof value === "string" && SENSITIVE_STRING.test(value)) {
    fail(path, "sensitive identifier/token pattern is not allowed");
  }
  if (typeof value === "string" && !path.endsWith(".id")) {
    for (const token of value.match(EAN_TOKEN) ?? []) {
      if (!validEan(token)) fail(path, "invalid raw numeric identifier is not allowed");
    }
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanForbiddenKeys(item, `${path}[${index}]`));
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.test(key)) fail(`${path}.${key}`, "raw identity/auth fields are not allowed");
    scanForbiddenKeys(child, `${path}.${key}`);
  }
}

function stringArray(value: unknown, path: string, allowEmpty = false): string[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)
    || value.some(item => typeof item !== "string" || !item.trim())) {
    fail(path, allowEmpty ? "expected a string array" : "expected a non-empty string array");
  }
  return value as string[];
}

function validateCase(raw: unknown, index: number): MarketAiRegressionCase {
  const path = `cases[${index}]`;
  if (!isRecord(raw)) fail(path, "expected an object");
  assertKeys(raw, CASE_KEYS, path);
  if (typeof raw.id !== "string" || !/^[a-z0-9][a-z0-9._-]{2,127}$/i.test(raw.id)) fail(`${path}.id`, "stable case ID is required");
  if (typeof raw.question !== "string" || raw.question.trim().length < 3) fail(`${path}.question`, "sanitized question is required");
  if (raw.context != null) {
    if (!Array.isArray(raw.context) || raw.context.length > 4) fail(`${path}.context`, "up to four sanitized context turns are required");
    for (const [contextIndex, turn] of raw.context.entries()) {
      if (!isRecord(turn) || (turn.role !== "user" && turn.role !== "assistant") || typeof turn.text !== "string" || !turn.text.trim()) {
        fail(`${path}.context[${contextIndex}]`, "role and sanitized text are required");
      }
      assertKeys(turn, new Set(["role", "text"]), `${path}.context[${contextIndex}]`);
    }
  }
  if (raw.base_selectors != null && !isRecord(raw.base_selectors)) fail(`${path}.base_selectors`, "sanitized selector object required");
  if (raw.raw_interpreter_output != null && !isRecord(raw.raw_interpreter_output)) {
    fail(`${path}.raw_interpreter_output`, "raw interpreter output must be an object or null");
  }
  if (isRecord(raw.raw_interpreter_output)) {
    assertKeys(raw.raw_interpreter_output, RAW_INTENT_KEYS, `${path}.raw_interpreter_output`);
    const intent = raw.raw_interpreter_output;
    if (intent.action != null && !["ranking", "other", "clarify"].includes(String(intent.action))) fail(`${path}.raw_interpreter_output.action`, "invalid action");
    for (const key of ["dimension", "clarification", "country_scope_label"]) {
      if (intent[key] != null && typeof intent[key] !== "string") fail(`${path}.raw_interpreter_output.${key}`, "string required");
    }
    for (const key of ["dimensions", "ambiguities", "unsupported_filters", "remove_filter_dimensions", "missing_fields"]) {
      if (intent[key] != null && (!Array.isArray(intent[key]) || (intent[key] as unknown[]).some(item => typeof item !== "string"))) {
        fail(`${path}.raw_interpreter_output.${key}`, "string array required");
      }
    }
    for (const key of ["filters", "or_filters"]) {
      if (intent[key] != null && (!Array.isArray(intent[key]) || (intent[key] as unknown[]).some(item =>
        !isRecord(item) || typeof item.dim !== "string" || typeof item.val !== "string"
        || (item.op != null && item.op !== "contains")))) {
        fail(`${path}.raw_interpreter_output.${key}`, "filter objects required");
      }
    }
    if (intent.comparison_years != null && (!Array.isArray(intent.comparison_years)
      || (intent.comparison_years as unknown[]).some(year => !Number.isInteger(year)))) {
      fail(`${path}.raw_interpreter_output.comparison_years`, "integer array required");
    }
    if (intent.country_scope != null && (!Array.isArray(intent.country_scope)
      || (intent.country_scope as unknown[]).some(country => typeof country !== "string"))) {
      fail(`${path}.raw_interpreter_output.country_scope`, "string array required");
    }
  }
  if (!isRecord(raw.sanitization) || raw.sanitization.sanitized !== true || !Array.isArray(raw.sanitization.removed_fields)) {
    fail(`${path}.sanitization`, "case sanitization metadata is required");
  }
  assertKeys(raw.sanitization, new Set(["sanitized", "removed_fields"]), `${path}.sanitization`);
  if (raw.sanitization.removed_fields.some(item => typeof item !== "string" || !item.trim())) {
    fail(`${path}.sanitization.removed_fields`, "string values required");
  }
  if (!isRecord(raw.expected)) fail(`${path}.expected`, "expected contract is required");
  const expected = raw.expected;
  assertKeys(expected, EXPECTED_KEYS, `${path}.expected`);
  if (expected.status != null && !["reviewed", "clarification", "control", "no_valid_query", "unreviewed"].includes(String(expected.status))) {
    fail(`${path}.expected.status`, "invalid expectation status");
  }
  if (expected.plan === null) {
    if (expected.confirmation_required !== null || expected.charge !== null || expected.answer !== null) {
      fail(`${path}.expected`, "null plans require null confirmation, charge and answer expectations");
    }
    return {
      id: raw.id,
      question: raw.question.trim(),
      ...(raw.context ? { context: raw.context as MarketAiRegressionCase["context"] } : {}),
      ...(raw.base_selectors ? { base_selectors: raw.base_selectors as Record<string, unknown> } : {}),
      sanitization: { sanitized: true, removed_fields: raw.sanitization.removed_fields as string[] },
      ...(raw.raw_interpreter_output !== undefined
        ? { raw_interpreter_output: raw.raw_interpreter_output as RawMarketQueryIntent | null }
        : {}),
      expected: {
        status: (expected.status as MarketAiRegressionCase["expected"]["status"]) ?? "unreviewed",
        plan: null,
        confirmation_required: null,
        charge: null,
        answer: null,
      },
    };
  }
  if (!isRecord(expected.plan)) fail(`${path}.expected.plan`, "immutable plan expectation is required");
  const plan = expected.plan;
  assertKeys(plan, PLAN_KEYS, `${path}.expected.plan`);
  if (typeof plan.table_name !== "string" || !plan.table_name.trim()) fail(`${path}.expected.plan.table_name`, "required");
  if (typeof plan.mode !== "string" || !plan.mode.trim()) fail(`${path}.expected.plan.mode`, "required");
  const dimensions = stringArray(plan.dimensions, `${path}.expected.plan.dimensions`, true);
  if (dimensions.some(dim => !DIMENSION_RE.test(dim))) fail(`${path}.expected.plan.dimensions`, "invalid dimension");
  if (!Array.isArray(plan.filters) || plan.filters.some(filter =>
    !isRecord(filter) || typeof filter.dim !== "string" || !DIMENSION_RE.test(filter.dim)
    || typeof filter.val !== "string" || !filter.val.trim(),
  )) fail(`${path}.expected.plan.filters`, "expected dim/val filter objects");
  for (const [filterIndex, filter] of (plan.filters as unknown[]).entries()) {
    if (isRecord(filter)) assertKeys(filter, new Set(["dim", "val"]), `${path}.expected.plan.filters[${filterIndex}]`);
  }
  const metrics = stringArray(plan.metrics, `${path}.expected.plan.metrics`);
  if (!isRecord(plan.period)) fail(`${path}.expected.plan.period`, "expected period object");
  assertKeys(plan.period, PERIOD_KEYS, `${path}.expected.plan.period`);
  for (const [key, value] of Object.entries(plan.period)) {
    if (key === "comparison_years") {
      if (!Array.isArray(value) || value.length < 2
        || value.some(year => !Number.isInteger(year))) {
        fail(`${path}.expected.plan.period.${key}`, "integer year array required");
      }
    } else if (!(value === null || typeof value === "string"
      || (typeof value === "number" && Number.isFinite(value)))) {
      fail(`${path}.expected.plan.period.${key}`, "string, finite number or null required");
    }
  }
  const requiredBlocks = stringArray(plan.required_blocks, `${path}.expected.plan.required_blocks`);
  if (dimensions.length === 0
    && requiredBlocks.some(block => !["totals", "timeseries", "comparison"].includes(block))) {
    fail(`${path}.expected.plan.dimensions`, "ranking and entity detail plans require a dimension");
  }
  if (typeof expected.confirmation_required !== "boolean") fail(`${path}.expected.confirmation_required`, "boolean required");
  if (!isRecord(expected.charge)) fail(`${path}.expected.charge`, "required");
  assertKeys(expected.charge, new Set(["charged", "credit_delta", "exactly_once"]), `${path}.expected.charge`);
  if (!isRecord(expected.charge) || typeof expected.charge.charged !== "boolean"
    || typeof expected.charge.credit_delta !== "number" || !Number.isInteger(expected.charge.credit_delta)
    || typeof expected.charge.exactly_once !== "boolean") {
    fail(`${path}.expected.charge`, "charged, integer credit_delta and exactly_once are required");
  }
  if (!isRecord(expected.answer)) fail(`${path}.expected.answer`, "required");
  assertKeys(expected.answer, new Set(["usable", "min_length"]), `${path}.expected.answer`);
  if (typeof expected.answer.usable !== "boolean"
    || (expected.answer.min_length != null && (!Number.isInteger(expected.answer.min_length)
      || Number(expected.answer.min_length) < 0))) {
    fail(`${path}.expected.answer`, "usable and optional non-negative min_length are required");
  }
  if (expected.charge.exactly_once !== expected.charge.charged
    || expected.charge.charged !== (expected.charge.credit_delta === -1)
    || (!expected.charge.charged && (expected.charge.credit_delta !== 0 || expected.charge.exactly_once))) {
    fail(`${path}.expected.charge`, "contradictory charge invariants");
  }
  return {
    id: raw.id,
    question: raw.question.trim(),
    ...(raw.context ? { context: raw.context as MarketAiRegressionCase["context"] } : {}),
    ...(raw.base_selectors ? { base_selectors: raw.base_selectors as Record<string, unknown> } : {}),
    sanitization: { sanitized: true, removed_fields: raw.sanitization.removed_fields as string[] },
    ...(raw.raw_interpreter_output !== undefined
      ? { raw_interpreter_output: raw.raw_interpreter_output as RawMarketQueryIntent }
      : {}),
    expected: {
      status: "reviewed",
      plan: {
        table_name: plan.table_name,
        mode: plan.mode,
        dimensions,
        filters: plan.filters as Array<{ dim: string; val: string }>,
        metrics,
        period: plan.period as Record<string, MarketAiPeriodValue>,
        required_blocks: requiredBlocks,
      },
      confirmation_required: expected.confirmation_required,
      charge: expected.charge as MarketAiRegressionCase["expected"]["charge"],
      answer: expected.answer as MarketAiRegressionCase["expected"]["answer"],
    },
  };
}

export function validateMarketAiRegressionCorpus(raw: unknown): MarketAiRegressionCorpus {
  scanForbiddenKeys(raw, "$");
  if (!isRecord(raw)) fail("$", "expected a corpus object");
  assertKeys(raw, ROOT_KEYS, "$");
  if (raw.source != null) {
    if (!isRecord(raw.source)) fail("$.source", "source metadata object required");
    assertKeys(raw.source, new Set(["selected_count", "source_role", "newest_created_at", "oldest_created_at"]), "$.source");
    if (typeof raw.source.selected_count !== "number" || !Number.isInteger(raw.source.selected_count) || raw.source.selected_count < 0
      || raw.source.source_role !== "user"
      || typeof raw.source.newest_created_at !== "string"
      || typeof raw.source.oldest_created_at !== "string") {
      fail("$.source", "selected count, user role and timestamps are required");
    }
  }
  if (raw.version !== MARKET_AI_REGRESSION_CORPUS_VERSION) fail("$.version", `expected ${MARKET_AI_REGRESSION_CORPUS_VERSION}`);
  if (!isRecord(raw.provenance)
    || raw.provenance.source_type !== "historical_export"
    || raw.provenance.sanitized !== true
    || raw.provenance.no_person_user_ids !== true
    || typeof raw.provenance.schema_revision !== "string"
    || !raw.provenance.schema_revision.trim()) {
    fail("$.provenance", "historical sanitized provenance is required");
  }
  assertKeys(raw.provenance, PROVENANCE_KEYS, "$.provenance");
  if (!Number.isInteger(raw.expected_count) || Number(raw.expected_count) < 1) fail("$.expected_count", "positive integer required");
  if (!Array.isArray(raw.cases)) fail("$.cases", "array required");
  if (raw.cases.length !== raw.expected_count) fail("$.cases", `count mismatch: expected ${raw.expected_count}, received ${raw.cases.length}`);
  const ids = new Set<string>();
  const cases = raw.cases.map((item, index) => {
    const parsed = validateCase(item, index);
    if (ids.has(parsed.id)) fail(`cases[${index}].id`, `duplicate case ID ${parsed.id}`);
    ids.add(parsed.id);
    return parsed;
  });
  const normalized = {
    version: MARKET_AI_REGRESSION_CORPUS_VERSION,
    expected_count: raw.expected_count,
    provenance: raw.provenance as MarketAiRegressionCorpus["provenance"],
    cases,
  };
  if (raw.source !== undefined) (normalized as MarketAiRegressionCorpus).source = raw.source as MarketAiRegressionCorpus["source"];
  return normalized as MarketAiRegressionCorpus;
}

export function validateMarketAiHistoricalRegressionCorpus(
  raw: unknown,
  manifest: MarketAiReviewManifest,
  trustedPublicKeys: Map<string, string> | Record<string, string>,
): MarketAiRegressionCorpus {
  const corpus = validateMarketAiRegressionCorpus(raw);
  if (corpus.expected_count !== MARKET_AI_HISTORICAL_INTERACTION_COUNT) {
    fail("$.expected_count", `historical corpus must contain exactly ${MARKET_AI_HISTORICAL_INTERACTION_COUNT} cases`);
  }
  validateMarketAiReviewManifest(manifest, corpus, trustedPublicKeys);
  return corpus;
}

export function validateMarketAiReviewManifest(
  manifest: unknown,
  corpus: MarketAiRegressionCorpus,
  trustedPublicKeys: Map<string, string> | Record<string, string> = {},
): asserts manifest is MarketAiReviewManifest {
  if (!isRecord(manifest)) fail("$.review_manifest", "detached review manifest is required");
  assertKeys(manifest, MANIFEST_KEYS, "$.review_manifest");
  if (manifest.review_method !== "independent_gold_review"
    && manifest.review_method !== "independent_adjudication"
    || typeof manifest.schema_revision !== "string"
    || typeof manifest.reviewed_at !== "string"
    || typeof manifest.reviewer_key_id !== "string"
    || typeof manifest.signature !== "string"
    || typeof manifest.corpus_sha256 !== "string"
    || !/^[a-f0-9]{64}$/.test(manifest.corpus_sha256)
    || !Array.isArray(manifest.cases)) fail("$.review_manifest", "malformed detached review manifest");
  if (manifest.schema_revision !== corpus.provenance.schema_revision) fail("$.review_manifest.schema_revision", "schema revision mismatch");
  const corpusDigest = sha256(corpus);
  if (manifest.corpus_sha256 !== corpusDigest) fail("$.review_manifest.corpus_sha256", "corpus digest mismatch");
  if (manifest.cases.length !== corpus.cases.length) fail("$.review_manifest.cases", "case digest count mismatch");
  const trusted = trustedPublicKeys instanceof Map ? trustedPublicKeys.get(manifest.reviewer_key_id) : trustedPublicKeys[manifest.reviewer_key_id];
  if (!trusted) fail("$.review_manifest.reviewer_key_id", "untrusted reviewer key");
  let publicKey: ReturnType<typeof createPublicKey>;
  try { publicKey = createPublicKey(trusted); } catch { fail("$.review_manifest.reviewer_key_id", "invalid reviewer public key"); }
  if (!verifySignature(null, Buffer.from(canonicalReviewPayload(manifest as unknown as MarketAiReviewManifest)), publicKey, Buffer.from(manifest.signature, "base64"))) {
    fail("$.review_manifest.signature", "invalid Ed25519 signature");
  }
  const expected = new Map(corpus.cases.map(item => [item.id, expectationSha256(item.expected)]));
  const seen = new Set<string>();
  for (const [index, item] of manifest.cases.entries()) {
    if (!isRecord(item)) fail(`$.review_manifest.cases[${index}]`, "case digest must be an object");
     assertKeys(item, new Set(["id", "expectation_sha256", "raw_interpreter_output_sha256"]), `$.review_manifest.cases[${index}]`);
    if (typeof item.id !== "string" || typeof item.expectation_sha256 !== "string"
      || !/^[a-f0-9]{64}$/.test(item.expectation_sha256)
       || seen.has(item.id) || expected.get(item.id) !== item.expectation_sha256
       || (item.raw_interpreter_output_sha256 != null
         && (typeof item.raw_interpreter_output_sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.raw_interpreter_output_sha256)
           || item.raw_interpreter_output_sha256 !== rawInterpreterOutputSha256(corpus.cases.find(item2 => item2.id === item.id)?.raw_interpreter_output)))) {
      fail(`$.review_manifest.cases[${index}]`, "case expectation digest mismatch");
    }
    seen.add(item.id);
  }
}

function sameUnordered(actual: string[] = [], expected: string[]): boolean {
  return actual.length === expected.length
    && [...actual].sort().every((value, index) => value === [...expected].sort()[index]);
}

function sameFilters(actual: Array<{ dim: string; val: string }> = [], expected: Array<{ dim: string; val: string }>): boolean {
  const normalize = (filters: Array<{ dim: string; val: string }>) =>
    filters.map(filter => `${filter.dim}\u0000${filter.val}`).sort();
  return JSON.stringify(normalize(actual)) === JSON.stringify(normalize(expected));
}

function samePeriod(actual: Record<string, unknown> = {}, expected: Record<string, MarketAiPeriodValue>): boolean {
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  return JSON.stringify(actualKeys) === JSON.stringify(expectedKeys)
    && expectedKeys.every(key => canonical(actual[key]) === canonical(expected[key]));
}

export function validateMarketAiRegressionExecution(
  regressionCase: MarketAiRegressionCase,
  execution: MarketAiRegressionExecution,
): string[] {
  const errors: string[] = [];
  const expected = regressionCase.expected;
  if (expected.plan === null || expected.confirmation_required === null || expected.charge === null || expected.answer === null) {
    if (execution.confirmation_required === true || execution.charged === true || (execution.credit_delta ?? 0) !== 0
      || (execution.charge_count ?? 0) !== 0 || Object.keys(execution.plan ?? {}).length > 0) {
      errors.push("null plan must not execute or charge");
    }
    return errors;
  }
  const plan = execution.plan;
  if (plan.table_name !== expected.plan.table_name || plan.mode !== expected.plan.mode) errors.push("plan identity mismatch");
  if (!sameUnordered(plan.dimensions, expected.plan.dimensions)) errors.push("dimensions mismatch");
  if (!sameUnordered(plan.metrics, expected.plan.metrics)) errors.push("metrics mismatch");
  if (JSON.stringify(plan.required_blocks ?? []) !== JSON.stringify(expected.plan.required_blocks)) errors.push("blocks mismatch");
  if (!sameFilters(plan.filters, expected.plan.filters)) errors.push("filters mismatch");
  if (!samePeriod(plan.period, expected.plan.period)) errors.push("period mismatch");
  if (execution.confirmation_required !== expected.confirmation_required) errors.push("confirmation requirement mismatch");
  if (execution.charged !== expected.charge.charged) errors.push("charge expectation mismatch");
  if (execution.credit_delta !== expected.charge.credit_delta) errors.push("credit delta mismatch");
  if (execution.charged !== (execution.credit_delta === -1)) errors.push("execution charge invariant mismatch");
  if (execution.charged && execution.charge_count !== 1) errors.push("expected exactly one charge");
  if (!execution.charged && execution.charge_count !== 0) errors.push("uncharged execution must have zero charges");
  const answer = execution.answer.trim();
  const unusableAnswer = /(?:não\s+(?:encontrei|foi possível|consegui)|nao\s+(?:encontrei|foi possivel|consegui)|sem dados|erro|error|falha na consulta|nenhum dado|stack trace|undefined|null)/i.test(answer)
    || /^```[\s\S]*```$/.test(answer)
    || /^\s*(?:\{[\s\S]*\}|\[[\s\S]*\])\s*$/.test(answer);
  if (expected.answer.usable
    && (answer.length < (expected.answer.min_length ?? 1) || unusableAnswer)) {
    errors.push("answer is not usable");
  } else if (!expected.answer.usable && answer.length >= (expected.answer.min_length ?? 1) && !unusableAnswer) {
    errors.push("answer expected to be unusable");
  }
  return errors;
}

export async function loadMarketAiRegressionCorpus(
  path: string,
  options: {
    historical?: boolean;
    provenance?: MarketAiRegressionCorpus["provenance"];
    reviewManifest?: MarketAiReviewManifest;
    trustedPublicKeys?: Map<string, string> | Record<string, string>;
  } = {},
): Promise<MarketAiRegressionCorpus> {
  const text = await readFile(path, "utf8");
  const raw = path.toLowerCase().endsWith(".jsonl")
    ? {
      version: MARKET_AI_REGRESSION_CORPUS_VERSION,
      expected_count: text.split(/\r?\n/).filter(Boolean).length,
      provenance: options.provenance,
      cases: text.split(/\r?\n/).filter(Boolean).map((line, index) => {
        try { return JSON.parse(line); } catch { fail(`line ${index + 1}`, "invalid JSON"); }
      }),
    }
    : JSON.parse(text);
  return options.historical === false
    ? validateMarketAiRegressionCorpus(raw)
    : validateMarketAiHistoricalRegressionCorpus(
      raw,
      options.reviewManifest as MarketAiReviewManifest,
      options.trustedPublicKeys ?? {},
    );
}

export async function loadMarketAiReviewManifest(path: string): Promise<MarketAiReviewManifest> {
  return JSON.parse(await readFile(path, "utf8")) as MarketAiReviewManifest;
}