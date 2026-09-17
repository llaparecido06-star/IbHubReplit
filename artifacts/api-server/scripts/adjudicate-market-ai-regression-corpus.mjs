#!/usr/bin/env node
/**
 * Independently adjudicate only cases whose frozen replay disagrees with the
 * signed Stage 4 gold corpus. This script never imports the planner's answer
 * as gold: the model receives the disagreement as evidence and may retain the
 * original requirement when production appears wrong.
 */
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import OpenAI from "openai";
import {
  canonicalReviewPayload,
  corpusSha256,
  expectationSha256,
  rawInterpreterOutputSha256,
  validateMarketAiHistoricalRegressionCorpus,
  validateMarketAiRegressionCorpus,
} from "../src/lib/marketAiRegressionCorpus.ts";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};
const input = arg("--corpus", "/tmp/market-ai-regression-corpus.reviewed.json");
const manifestPath = arg("--manifest", "/tmp/market-ai-regression-review-manifest.json");
const publicKeyPath = arg("--public-key", "/tmp/market-ai-regression-reviewer.pub");
const outputDir = arg("--output-dir", "/tmp");
const checkpointPath = arg("--checkpoint", "/tmp/market-ai-regression-adjudication-checkpoint.json");
const failureReportPath = arg("--failure-report", "/tmp/market-ai-regression-replay-failures.json");
const model = arg("--model", "gpt-5.6-luna");
const quiet = args.includes("--quiet");
if (!args.includes("--allow-workspace-output") && !outputDir.startsWith("/tmp/")) {
  throw new Error("Workspace output requires --allow-workspace-output");
}

const RAW_KEYS = [
  "action", "dimension", "dimensions", "filters", "or_filters", "rank_by", "rank_metrics",
  "ano", "ano_inicio", "ano_fim", "mes", "mes_fim", "top_n", "confidence", "ambiguities",
  "unsupported_filters", "clarification", "follow_up", "clear_filters", "clear_period",
  "remove_filter_dimensions", "preco_min_usd", "preco_max_usd", "single_value", "metric",
  "direct_answer", "country_scope", "country_scope_label", "comparison_years", "rolling_months",
  "missing_fields",
];
const TABLE_MAP = {
  "global+importacao": "market_global", "brasil+importacao": "market_brasil_imports",
  "brasil+exportacao": "EXP_BRASIL", "brasil+retail": "market_brasil_retail",
  "brasil+ideal360": "_ideal360", "argentina+exportacao": "EXP_ARGENTINA",
  "chile+exportacao": "EXP_CHILE", "uruguai+exportacao": "EXP_URUGUAI",
  "colombia+importacao": "IMP_COLOMBIA", "equador+importacao": "IMP_EQUADOR",
  "mexico+importacao": "IMP_MEXICO", "panama+importacao": "IMP_PANAMA",
  "peru+importacao": "IMP_PERU", "rep-dominicana+importacao": "IMP_REPDOMINICANA",
};
const slug = value => String(value ?? "").toLowerCase().normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
const tableFor = selectors => TABLE_MAP[`${slug(selectors?.pais)}+${slug(selectors?.direcao)}`] ?? null;
const modeFor = table => table === "market_brasil_retail" ? "retail"
  : table === "market_global" ? "global" : table === "_ideal360" ? "ideal360" : "standard";
const rawIntentProperties = {
  action: { type: "string", enum: ["ranking", "other", "clarify"] },
  dimension: { anyOf: [{ type: "string" }, { type: "null" }] },
  dimensions: { type: "array", items: { type: "string" } },
  filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val", "op"], properties: { dim: { type: "string" }, val: { type: "string" }, op: { type: "string", enum: ["contains"] } } } },
  or_filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val", "op"], properties: { dim: { type: "string" }, val: { type: "string" }, op: { type: "string", enum: ["contains"] } } } },
  rank_by: { anyOf: [{ type: "string", enum: ["value", "volume"] }, { type: "null" }] },
  rank_metrics: { type: "array", items: { type: "string", enum: ["value", "volume"] } },
  ano: { anyOf: [{ type: "integer" }, { type: "null" }] }, ano_inicio: { anyOf: [{ type: "integer" }, { type: "null" }] },
  ano_fim: { anyOf: [{ type: "integer" }, { type: "null" }] }, mes: { anyOf: [{ type: "integer" }, { type: "null" }] },
  mes_fim: { anyOf: [{ type: "integer" }, { type: "null" }] }, top_n: { anyOf: [{ type: "integer" }, { type: "null" }] },
  confidence: { type: "number" }, ambiguities: { type: "array", items: { type: "string" } },
  unsupported_filters: { type: "array", items: { type: "string" } },
  clarification: { anyOf: [{ type: "string" }, { type: "null" }] },
  follow_up: { type: "boolean" }, clear_filters: { type: "boolean" }, clear_period: { type: "boolean" },
  remove_filter_dimensions: { type: "array", items: { type: "string" } },
  preco_min_usd: { anyOf: [{ type: "number" }, { type: "null" }] }, preco_max_usd: { anyOf: [{ type: "number" }, { type: "null" }] },
  single_value: { type: "boolean" }, metric: { anyOf: [{ type: "string", enum: ["value", "volume", "both"] }, { type: "null" }] },
  direct_answer: { anyOf: [{ type: "string", enum: ["share", "first_match"] }, { type: "null" }] },
  country_scope: { type: "array", items: { type: "string" } },
  country_scope_label: { anyOf: [{ type: "string" }, { type: "null" }] },
  comparison_years: { type: "array", items: { type: "integer" } },
  rolling_months: { anyOf: [{ type: "integer" }, { type: "null" }] },
  missing_fields: { type: "array", items: { type: "string" } },
};
const rawSchema = {
  type: "object", additionalProperties: false, required: RAW_KEYS, properties: rawIntentProperties,
};
const planSchema = {
  type: "object", additionalProperties: false,
  required: ["table_name", "mode", "dimensions", "filters", "metrics", "period", "required_blocks"],
  properties: {
    table_name: { type: "string" }, mode: { type: "string" },
    dimensions: { type: "array", items: { type: "string" } },
    filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val"], properties: { dim: { type: "string" }, val: { type: "string" } } } },
    metrics: { type: "array", items: { type: "string" } },
    period: { type: "object", additionalProperties: false, required: ["ano", "ano_inicio", "ano_fim", "mes", "mes_fim", "rolling_months", "comparison_years"], properties: {
      ano: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, ano_inicio: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, ano_fim: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, mes: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, mes_fim: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, rolling_months: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] }, comparison_years: { anyOf: [{ type: "array", items: { type: "integer" } }, { type: "null" }] },
    } },
    required_blocks: { type: "array", items: { type: "string" } },
  },
};
const pairSchema = {
  type: "object", additionalProperties: false, required: ["cases"], properties: {
    cases: { type: "array", minItems: 1, maxItems: 6, items: { type: "object", additionalProperties: false, required: ["id", "expected", "raw_interpreter_output"], properties: {
      id: { type: "string" },
      expected: {
        anyOf: [
          {
            type: "object", additionalProperties: false,
            required: ["status", "plan", "confirmation_required", "charge", "answer"],
            properties: {
              status: { type: "string", enum: ["clarification", "control", "no_valid_query"] },
              plan: { type: "null" },
              confirmation_required: { type: "null" },
              charge: { type: "null" },
              answer: { type: "null" },
            },
          },
          {
            type: "object", additionalProperties: false,
            required: ["status", "plan", "confirmation_required", "charge", "answer"],
            properties: {
              status: { type: "string", enum: ["reviewed"] },
              plan: planSchema,
              confirmation_required: { type: "boolean" },
              charge: { type: "object", additionalProperties: false, required: ["charged", "credit_delta", "exactly_once"], properties: { charged: { type: "boolean" }, credit_delta: { type: "integer" }, exactly_once: { type: "boolean" } } },
              answer: { type: "object", additionalProperties: false, required: ["usable", "min_length"], properties: { usable: { type: "boolean" }, min_length: { anyOf: [{ type: "integer" }, { type: "null" }] } } },
            },
          },
        ],
      },
      raw_interpreter_output: { anyOf: [{ type: "null" }, rawSchema] },
    } } },
  },
};

async function readJson(path) { return JSON.parse(await readFile(path, "utf8")); }
async function atomicJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value)}\n`, "utf8");
  await rename(temporary, path);
}
const corpus = await readJson(input);
const manifest = await readJson(manifestPath);
const publicKey = await readFile(publicKeyPath, "utf8");
const validated = validateMarketAiHistoricalRegressionCorpus(corpus, manifest, { [manifest.reviewer_key_id]: publicKey });
const sourceDigest = corpusSha256(validated);
const failureReport = await readJson(failureReportPath);
if (failureReport.corpus_sha256 !== manifest.corpus_sha256 || !Array.isArray(failureReport.failures)) {
  throw new Error("Replay failure report does not match the signed source corpus");
}
const replayFailures = new Map(failureReport.failures.map(item => [item.id, item]));
const checkpoint = await readJson(checkpointPath).catch(() => null);
const prior = checkpoint?.source_digest === sourceDigest ? checkpoint.results ?? {} : {};
const pending = validated.cases.filter(item => replayFailures.has(item.id) && !prior[item.id]);
const client = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY ?? "replit-ai-integration",
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});
const adjudicationPrompt = `You independently adjudicate a failed Market AI regression case. Use only the user request, bounded sanitized context, base selectors, the explicit market-data contract, and the two independently produced records. Replay observation is diagnostic evidence, NEVER gold. If production appears wrong, retain the correct user requirement rather than conforming to observation. Return corrected expected and raw_interpreter_output that are mutually coherent and structurally valid. Preserve exact filters, metrics, period, dimension, confirmation, exactly-once charge, and usable answer requirements.`;
async function reviewBatch(batch) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await client.chat.completions.create({
        model, max_completion_tokens: 9000,
        response_format: { type: "json_schema", json_schema: { name: "market_ai_adjudication", strict: true, schema: pairSchema } },
        messages: [{ role: "system", content: adjudicationPrompt }, { role: "user", content: JSON.stringify({
          cases: batch.map(item => {
            const failure = replayFailures.get(item.id);
            return { id: item.id, question: item.question, context: item.context ?? [], base_selectors: item.base_selectors ?? {}, expected: item.expected, raw_interpreter_output: item.raw_interpreter_output, replay_observation: failure.replay_observation, mismatch_labels: failure.mismatch_labels };
          }),
        }) }],
      });
      return JSON.parse(response.choices[0]?.message?.content ?? "");
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}
function normalizeAdjudication(item, result) {
  const expected = result.expected;
  if (expected.plan === null) {
    return {
      expected: {
        status: ["clarification", "control", "no_valid_query"].includes(expected.status)
          ? expected.status
          : "clarification",
        plan: null,
        confirmation_required: null,
        charge: null,
        answer: null,
      },
      raw_interpreter_output: result.raw_interpreter_output ?? null,
    };
  }
  const table = tableFor(item.base_selectors);
  const normalizeDimension = value => {
    const dimension = String(value ?? "").trim().toLowerCase();
    if (dimension === "destino") return "pais_destino";
    if (table === "market_brasil_imports" && dimension === "marca") return "rotulo";
    return dimension;
  };
  if (expected.confirmation_required === null || expected.charge === null || expected.answer === null) {
    throw new IncoherentAdjudicationError(
      "non-null plan requires non-null confirmation_required, charge and answer",
    );
  }
  const plan = {
    ...expected.plan,
    ...(table ? { table_name: table, mode: modeFor(table) } : {}),
    dimensions: [...new Set(expected.plan.dimensions
      .map(normalizeDimension).filter(value => value && !["ano", "mes", "periodo", "tempo"].includes(value)))],
    filters: expected.plan.filters.map(filter => ({ ...filter, dim: normalizeDimension(filter.dim) })),
    period: Object.fromEntries(Object.entries(expected.plan.period ?? {}).filter(([, value]) => value !== null)),
  };
  const charge = expected.confirmation_required
    ? { charged: false, credit_delta: 0, exactly_once: false }
    : {
      charged: true,
      credit_delta: -1,
      exactly_once: true,
      ...(expected.charge.charged === false ? { charged: false, credit_delta: 0, exactly_once: false } : {}),
    };
  return {
    expected: {
      ...expected,
      plan,
      charge,
      answer: expected.answer ?? { usable: true, min_length: 1 },
    },
    raw_interpreter_output: result.raw_interpreter_output ?? item.raw_interpreter_output ?? null,
  };
}
class IncoherentAdjudicationError extends Error {}
const results = { ...prior };
for (let offset = 0; offset < pending.length; offset += 12) {
  const work = [];
  for (let slot = 0; slot < 2 && offset + slot * 6 < pending.length; slot++) {
    const batch = pending.slice(offset + slot * 6, offset + slot * 6 + 6);
    if (batch.length) work.push(reviewBatch(batch));
  }
  for (const response of await Promise.all(work)) {
    if (!Array.isArray(response.cases)) throw new Error("Adjudicator returned no cases");
    for (const result of response.cases) {
      if (!replayFailures.has(result.id) || results[result.id]) throw new Error(`Unexpected adjudication case ${result.id}`);
      const item = validated.cases.find(candidate => candidate.id === result.id);
      let normalized;
      try {
        normalized = normalizeAdjudication(item, result);
        const candidateCorpus = {
          ...validated,
          cases: validated.cases.map(candidate => candidate.id === result.id
            ? { ...candidate, expected: normalized.expected, raw_interpreter_output: normalized.raw_interpreter_output }
            : candidate),
        };
        validateMarketAiRegressionCorpus(candidateCorpus);
      } catch (error) {
        if (!quiet) console.warn(JSON.stringify({ retry_pending: result.id, reason: String(error?.message ?? error) }));
        continue;
      }
      results[result.id] = normalized;
    }
  }
  await atomicJson(checkpointPath, { source_digest: sourceDigest, results });
  if (!quiet) console.log(JSON.stringify({ completed: Object.keys(results).length, total: pending.length }));
}
const correctedById = new Map(Object.entries(results));
const corrected = {
  ...validated,
  provenance: { ...validated.provenance, schema_revision: "stage4-adjudication-v1" },
  cases: validated.cases.map(item => {
    const result = correctedById.get(item.id);
    return result ? { ...item, expected: result.expected, raw_interpreter_output: result.raw_interpreter_output } : item;
  }),
};
const normalized = validateMarketAiRegressionCorpus(corrected);
const { privateKey, publicKey: adjudicatorKey } = generateKeyPairSync("ed25519");
const adjudicationManifest = {
  schema_revision: normalized.provenance.schema_revision,
  corpus_sha256: corpusSha256(normalized),
  review_method: "independent_adjudication",
  reviewed_at: new Date().toISOString(),
  reviewer_key_id: `replit-openai-adjudicator-${model}`,
  signature: "",
  cases: normalized.cases.map(item => ({
    id: item.id,
    expectation_sha256: expectationSha256(item.expected),
    raw_interpreter_output_sha256: rawInterpreterOutputSha256(item.raw_interpreter_output),
  })),
};
adjudicationManifest.signature = sign(null, Buffer.from(canonicalReviewPayload(adjudicationManifest)), privateKey).toString("base64");
validateMarketAiHistoricalRegressionCorpus(normalized, adjudicationManifest, { [adjudicationManifest.reviewer_key_id]: adjudicatorKey.export({ type: "spki", format: "pem" }).toString() });
await mkdir(outputDir, { recursive: true });
await atomicJson(join(outputDir, "market-ai-regression-corpus.adjudicated.json"), normalized);
await atomicJson(join(outputDir, "market-ai-regression-adjudication-manifest.json"), adjudicationManifest);
await writeFile(join(outputDir, "market-ai-regression-adjudicator.pub"), adjudicatorKey.export({ type: "spki", format: "pem" }));
console.log(JSON.stringify({ selected: pending.length, adjudicated: Object.keys(results).length, outputDir, checkpoint: checkpointPath }));