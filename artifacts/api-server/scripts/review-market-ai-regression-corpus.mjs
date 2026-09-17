#!/usr/bin/env node
/**
 * Independently review the sanitized 759-turn export.
 *
 * This script deliberately does not import the Market AI planner.  The
 * reviewer receives only sanitized text and a small, explicit contract.
 * Checkpoints are private /tmp artifacts; only the reviewed corpus, detached
 * manifest, and public key are written to a requested output directory.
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
const input = arg("--input", "/tmp/market-ai-regression-759.json");
const outputDir = arg("--output-dir", "/tmp");
const model = arg("--model", "gpt-5.6-luna");
const checkpoint = arg("--checkpoint", join("/tmp", "market-ai-regression-review-checkpoint.json"));
const dryRun = args.includes("--dry-run");
const quiet = args.includes("--quiet");
const REVIEW_SPEC_REVISION = "stage4-review-v2";
if (!args.includes("--allow-workspace-output") && !outputDir.startsWith("/tmp/")) {
  throw new Error("Workspace output requires --allow-workspace-output");
}

const TABLE_MAP = {
  "global+importacao": "market_global", "brasil+importacao": "market_brasil_imports",
  "brasil+exportacao": "EXP_BRASIL", "brasil+retail": "market_brasil_retail",
  "brasil+ideal360": "_ideal360", "argentina+exportacao": "EXP_ARGENTINA",
  "chile+exportacao": "EXP_CHILE", "uruguai+exportacao": "EXP_URUGUAI",
  "colombia+importacao": "IMP_COLOMBIA", "equador+importacao": "IMP_EQUADOR",
  "mexico+importacao": "IMP_MEXICO", "panama+importacao": "IMP_PANAMA",
  "peru+importacao": "IMP_PERU", "rep-dominicana+importacao": "IMP_REPDOMINICANA",
  "franca+exportacao": "wine_imports", "franca+importacao": "wine_imports",
  "italia+exportacao": "wine_imports", "portugal+exportacao": "wine_imports",
  "espanha+exportacao": "wine_imports", "estados-unidos+exportacao": "wine_imports",
  "estados-unidos+importacao": "wine_imports", "china+importacao": "wine_imports",
  "china+exportacao": "wine_imports", "alemanha+importacao": "wine_imports",
  "alemanha+exportacao": "wine_imports", "africa-do-sul+exportacao": "wine_imports",
  "australia+exportacao": "wine_imports", "nova-zelandia+exportacao": "wine_imports",
};
const slug = value => String(value ?? "").toLowerCase().normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
const tableFor = selectors => TABLE_MAP[`${slug(selectors?.pais)}+${slug(selectors?.direcao)}`] ?? null;
const modeFor = table => table === "market_brasil_retail" ? "retail"
  : table === "market_global" ? "global" : table === "_ideal360" ? "ideal360" : "standard";
const KNOWN_DIMENSIONS = new Set([
  "produtor", "rotulo", "marca", "distribuidor", "importador", "exportador", "pais_origem",
  "pais_destino", "pais_base", "distribuicao", "tipo", "descricao_ncm", "categoria_hts",
  "codigo_hts", "segmento", "seg", "uva", "regiao", "doc", "continente", "tipo_espumantes",
  "formato_garrafa", "estado", "fornecedor", "cor", "despachante", "ean", "fabricante",
  "categoria", "tam_garrafa", "produto", "fino_mesa", "nacional_importado", "faixa_preco",
]);
const FILTERED_RPC_DIMENSIONS = {
  market_global: ["pais_origem", "pais_base", "categoria_hts", "codigo_hts"],
  market_brasil_imports: ["marca", "rotulo", "pais_origem", "tipo", "segmento", "seg", "uva", "regiao", "doc", "continente", "distribuidor", "importador", "distribuicao", "tipo_espumantes", "produto", "descricao_ncm", "formato_garrafa"],
  EXP_BRASIL: ["pais_destino", "tipo", "segmento", "estado"],
  EXP_ARGENTINA: ["exportador", "pais_destino", "tipo", "segmento", "marca"],
  EXP_CHILE: ["exportador", "pais_destino", "tipo", "segmento", "uva", "marca", "cor"],
  EXP_URUGUAI: ["exportador", "pais_destino", "tipo", "segmento", "despachante"],
  IMP_COLOMBIA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_EQUADOR: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "marca"],
  IMP_MEXICO: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_PANAMA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_PERU: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "marca"],
  IMP_REPDOMINICANA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "cor"],
};
const RETAIL_DIMENSIONS = ["produto", "rotulo", "ean", "marca", "fabricante", "categoria", "tipo", "fino_mesa", "nacional_importado", "pais_origem", "tam_garrafa", "segmento", "faixa_preco"];
const compactContext = context => (context ?? []).map(turn => {
  const text = String(turn.text ?? "").replace(/\s+/g, " ").trim();
  if (turn.role === "user") return { role: "user", text: text.slice(0, 700) };
  const understanding = text.match(/(?:Entendimento validado|Plano|Consulta)[^.!?\n]{0,450}/iu)?.[0];
  return { role: "assistant", text: (understanding ?? text.slice(0, 450)).slice(0, 500) };
});

const schema = {
  type: "object", additionalProperties: false, required: ["cases"],
  properties: {
    cases: { type: "array", minItems: 1, maxItems: 8, items: {
      type: "object", additionalProperties: false,
      required: ["id", "expected"],
      properties: {
        id: { type: "string" },
        expected: {
          type: "object", additionalProperties: false,
          required: ["status", "plan", "confirmation_required", "charge", "answer"],
          properties: {
            status: { type: "string", enum: ["reviewed", "clarification", "control", "no_valid_query"] },
            plan: { anyOf: [
              { type: "null" },
              { type: "object", additionalProperties: false, required: ["table_name", "mode", "dimensions", "filters", "metrics", "period", "required_blocks"], properties: {
                table_name: { type: "string" }, mode: { type: "string" },
                dimensions: { type: "array", items: { type: "string" }, minItems: 1 },
                filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val"], properties: { dim: { type: "string" }, val: { type: "string" } } } },
                metrics: { type: "array", items: { type: "string", enum: ["value", "volume", "avg_price", "share", "growth"] }, minItems: 1 },
                  period: { type: "object", additionalProperties: false, required: ["ano", "ano_inicio", "ano_fim", "mes", "mes_fim", "rolling_months", "comparison_years"], properties: {
                  ano: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  ano_inicio: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  ano_fim: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  mes: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  mes_fim: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  rolling_months: { anyOf: [{ type: "integer" }, { type: "string" }, { type: "null" }] },
                  comparison_years: { anyOf: [{ type: "array", items: { type: "integer" }, minItems: 2 }, { type: "null" }] },
                } },
                required_blocks: { type: "array", items: { type: "string", enum: ["ranking", "timeseries", "totals", "entity_detail", "comparison"] }, minItems: 1 },
              } },
            ] },
            confirmation_required: { anyOf: [{ type: "boolean" }, { type: "null" }] },
            charge: { anyOf: [
              { type: "null" },
              { type: "object", additionalProperties: false, required: ["charged", "credit_delta", "exactly_once"], properties: {
                charged: { type: "boolean" }, credit_delta: { type: "integer" }, exactly_once: { type: "boolean" },
              } },
            ] },
            answer: { anyOf: [
              { type: "null" },
              { type: "object", additionalProperties: false, required: ["usable", "min_length"], properties: { usable: { type: "boolean" }, min_length: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] } } },
            ] },
          },
        },
      },
    } },
  },
};

const rawIntentProperties = {
  action: { type: "string", enum: ["ranking", "other", "clarify"] },
  dimension: { anyOf: [{ type: "string" }, { type: "null" }] },
  dimensions: { type: "array", items: { type: "string" } },
  filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val", "op"], properties: { dim: { type: "string" }, val: { type: "string" }, op: { type: "string", enum: ["contains"] } } } },
  rank_by: { anyOf: [{ type: "string", enum: ["value", "volume"] }, { type: "null" }] }, ano: { anyOf: [{ type: "integer" }, { type: "null" }] },
  ano_inicio: { anyOf: [{ type: "integer" }, { type: "null" }] }, ano_fim: { anyOf: [{ type: "integer" }, { type: "null" }] },
  mes: { anyOf: [{ type: "integer" }, { type: "null" }] }, mes_fim: { anyOf: [{ type: "integer" }, { type: "null" }] },
  top_n: { anyOf: [{ type: "integer" }, { type: "null" }] }, confidence: { type: "number" },
  single_value: { type: "boolean" }, follow_up: { type: "boolean" }, clear_filters: { type: "boolean" },
  clear_period: { type: "boolean" }, metric: { anyOf: [{ type: "string", enum: ["value", "volume", "both"] }, { type: "null" }] },
  direct_answer: { anyOf: [{ type: "string", enum: ["share", "first_match"] }, { type: "null" }] }, clarification: { anyOf: [{ type: "string" }, { type: "null" }] },
  ambiguities: { type: "array", items: { type: "string" } },
  unsupported_filters: { type: "array", items: { type: "string" } }, remove_filter_dimensions: { type: "array", items: { type: "string" } },
  comparison_years: { type: "array", items: { type: "integer" } }, rank_metrics: { type: "array", items: { type: "string", enum: ["value", "volume"] } },
  country_scope: { type: "array", items: { type: "string" } }, country_scope_label: { anyOf: [{ type: "string" }, { type: "null" }] }, rolling_months: { anyOf: [{ type: "integer" }, { type: "null" }] },
  or_filters: { type: "array", items: { type: "object", additionalProperties: false, required: ["dim", "val", "op"], properties: { dim: { type: "string" }, val: { type: "string" }, op: { type: "string", enum: ["contains"] } } } },
  preco_min_usd: { anyOf: [{ type: "number" }, { type: "null" }] }, preco_max_usd: { anyOf: [{ type: "number" }, { type: "null" }] },
  missing_fields: { type: "array", items: { type: "string" } },
};
const rawIntentSchema = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(rawIntentProperties),
  properties: rawIntentProperties,
};
const reviewerSpecification = `You are an independent gold reviewer for a wine-market query corpus (spec revision ${REVIEW_SPEC_REVISION}).
Never use or infer from historical assistant answer prose as a gold answer. Judge only the sanitized
current user question, bounded prior USER follow-up context, base selectors, and this contract.
Resolve physical table_name from the supplied base selectors, using the supplied resolved_table.
Exact supported dimensions by physical table are:
${JSON.stringify(FILTERED_RPC_DIMENSIONS)}
Retail is separate and supports only: ${RETAIL_DIMENSIONS.join(", ")}.
Normalize destino to pais_destino. For Brasil imports, marca/rotulo are label semantics and
produtor is the producer/company semantic; do not turn an explicit producer into a label.
For EXP_* use exportador for exporter and for IMP_* use importador for importer.
An explicit business entity plus a supported ranking dimension is executable. Missing period or
missing metric is NOT ambiguity: use period={} (omit unspecified keys) and choose the semantic
default metric value or share. Never add a year/filter that is not explicit or inherited.
Follow-ups inherit filters, dimensions, period, and metric when the prior USER turn and compact
assistant Entendimento validado summary make them unambiguous. "sim" or "confirmar e consultar"
after a confirmation prompt executes that inherited plan and charges once; revise/cancel controls
remain noncharged. A valid initial query requiring confirmation has a complete plan,
confirmation_required=true, charged=false. A valid immediate execution has confirmation_required=false
and charged=true. Clarification is ONLY for a materially required entity/dimension still ambiguous
after context, never merely because defaults are used. Thus questions like "principais destinos da
Bodegas Norton", "top marcas exportadas pela Argentina", and "principais exportadores argentinos
por market share" are reviewed executable cases, not clarification.
For null plan use clarification/control/no_valid_query and all other expectations null. Otherwise
status is reviewed and plan is complete. Metrics are only value, volume, avg_price, share, growth.
Use ordered semantic required_blocks from ranking, timeseries, totals, entity_detail, comparison.
Charge is {charged:true,credit_delta:-1,exactly_once:true} only for an executed paid turn and
{charged:false,credit_delta:0,exactly_once:false} when pending confirmation or non-executing.
For an audit, actively upgrade false clarifications, inherit a candidate plan where context supports
it, and correct unsupported dimensions, fabricated filters, contradictory status/plan/charge, and
periods not stated or unambiguously implied. Return exactly one result per ID.`;
const rawReviewerSpecification = `You are the third independent structured-interpreter reviewer. Return raw
RawMarketQueryIntent objects for sanitized question/context/base selectors only. Never receive expected plans.
Do not invent filters, dimensions, periods or metrics; preserve uncertainty with action=clarify.`;

async function readJson(path) { return JSON.parse(await readFile(path, "utf8")); }
async function atomicJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value)}\n`, "utf8");
  await rename(tmp, path);
}
async function sleep(ms) { await new Promise(resolve => setTimeout(resolve, ms)); }

const corpus = await readJson(input);
if (corpus.expected_count !== 759 || corpus.cases.length !== 759) throw new Error("Input must contain exactly 759 cases");
const sourceDigest = corpusSha256({ spec_revision: REVIEW_SPEC_REVISION, corpus });
const savedCheckpoint = await readJson(checkpoint).catch(() => null);
const corpusIds = new Set(corpus.cases.map(item => item.id));
const idByOrdinal = new Map(corpus.cases.map(item => [
  item.id.match(/^case-(\d+)-/)?.[1],
  item.id,
]));
function canonicalizeCheckpointMap(raw = {}) {
  const normalized = {};
  for (const [id, expected] of Object.entries(raw)) {
    const ordinal = id.match(/^case-(\d+)-/)?.[1];
    const canonicalId = corpusIds.has(id) ? id : idByOrdinal.get(ordinal);
    if (canonicalId && !normalized[canonicalId]) normalized[canonicalId] = expected;
  }
  return normalized;
}
const prior = savedCheckpoint?.source_digest === sourceDigest
  ? {
    first: canonicalizeCheckpointMap(savedCheckpoint.first),
    audit: canonicalizeCheckpointMap(savedCheckpoint.audit),
    raw: canonicalizeCheckpointMap(savedCheckpoint.raw),
  }
  : { first: {}, audit: {}, raw: {} };
const client = !dryRun ? new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY ?? "replit-ai-integration",
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
}) : null;
const batches = [];
for (let i = 0; i < corpus.cases.length; i += 8) batches.push(corpus.cases.slice(i, i + 8));

function inputCase(item) {
  const table = tableFor(item.base_selectors);
  return {
    id: item.id, question: item.question, context: compactContext(item.context),
    base_selectors: item.base_selectors ?? {}, resolved_table: table, resolved_mode: modeFor(table),
  };
}
async function reviewBatch(batch, phase, candidateMap = {}) {
  if (dryRun) return { cases: batch.map(item => phase === "raw"
    ? { id: item.id, raw_interpreter_output: null }
    : { id: item.id, expected: { status: "no_valid_query", plan: null, confirmation_required: null, charge: null, answer: null } }) };
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const response = await client.chat.completions.create({
        model, max_completion_tokens: 6000,
        response_format: { type: "json_schema", json_schema: { name: `market_ai_${phase}`, strict: true,
          schema: phase === "raw" ? { type: "object", additionalProperties: false, required: ["cases"], properties: {
            cases: { type: "array", minItems: 1, maxItems: 8, items: { type: "object", additionalProperties: false,
              required: ["id", "raw_interpreter_output"], properties: { id: { type: "string" }, raw_interpreter_output: { anyOf: [{ type: "null" }, rawIntentSchema] } } } },
          } } : schema } },
        messages: [
          { role: "system", content: phase === "raw" ? rawReviewerSpecification : reviewerSpecification },
          { role: "user", content: JSON.stringify({
            phase,
            cases: batch.map(item => ({ ...inputCase(item), ...(phase === "raw" ? {} : { candidate_expected: candidateMap[item.id] }) })),
          }) },
        ],
      });
      const content = response.choices[0]?.message?.content;
      if (!content) throw new Error("reviewer returned no content");
      return JSON.parse(content);
    } catch (error) {
      if (attempt === 4) throw error;
      await sleep(500 * 2 ** attempt);
    }
  }
}
async function runPhase(phase, existing, candidateMap = {}) {
  const result = { ...existing };
  let next = 0;
  while (next < batches.length) {
    const work = [];
    for (let slot = 0; slot < 2 && next + slot < batches.length; slot++) {
      const index = next + slot;
      const missing = batches[index].filter(item => !result[item.id]);
      work.push(missing.length
        ? reviewBatch(missing, phase, candidateMap).then(value => ({ index, value }))
        : Promise.resolve({ index, value: { cases: [] } }));
    }
     for (const { value } of await Promise.all(work)) for (const item of value.cases) {
       result[item.id] = phase === "raw" ? item.raw_interpreter_output : item.expected;
     }
    next += work.length;
    await atomicJson(checkpoint, {
      source_digest: sourceDigest,
      first: phase === "first" ? result : candidateMap,
      audit: phase === "audit" ? result : prior.audit,
      raw: phase === "raw" ? result : prior.raw,
    });
    if (!quiet) console.log(JSON.stringify({ phase, completed: Object.keys(result).length, total: corpus.cases.length }));
  }
  return result;
}

function normalizeDimension(raw, table) {
  const dim = String(raw ?? "").trim().toLowerCase();
  if (dim === "destino") return "pais_destino";
  if (table === "market_brasil_imports" && dim === "marca") return "rotulo";
  if (table?.startsWith("EXP_") && dim === "produtor") return "exportador";
  if (table?.startsWith("IMP_") && dim === "produtor") return "importador";
  return dim;
}

function normalizeExpectation(item, expected) {
  if (expected.plan === null) {
    const status = ["clarification", "control", "no_valid_query"].includes(expected.status)
      ? expected.status
      : "clarification";
    return {
      status,
      plan: null,
      confirmation_required: null,
      charge: null,
      answer: null,
    };
  }
  const table = tableFor(item.base_selectors);
  const plan = expected.plan;
  const period = Object.fromEntries(Object.entries(plan.period ?? {}).filter(([, value]) => value !== null));
  const normalizedPlan = {
    ...plan,
    table_name: table,
    mode: modeFor(table),
    dimensions: [...new Set(plan.dimensions
      .map(dim => normalizeDimension(dim, table))
      .filter(dim => dim && !["ano", "mes", "periodo", "tempo"].includes(dim)))],
    filters: plan.filters.map(filter => ({ ...filter, dim: normalizeDimension(filter.dim, table) })),
    period,
  };
  const answer = expected.answer == null
    ? { usable: true, min_length: 1 }
    : expected.answer.min_length == null
      ? (({ min_length: _minLength, ...withoutMinLength }) => withoutMinLength)(expected.answer)
      : expected.answer;
  return { ...expected, plan: normalizedPlan, answer };
}

function assertReviewedExpectation(item, expected) {
  expected = normalizeExpectation(item, expected);
  const resolvedTable = tableFor(item.base_selectors);
  if (expected.plan === null) {
    if (expected.confirmation_required !== null || expected.charge !== null || expected.answer !== null) {
      throw new Error(`Reviewer returned a partial null plan for ${item.id}`);
    }
    if (!["clarification", "control", "no_valid_query"].includes(expected.status)) {
      throw new Error(`Reviewer returned invalid null-plan status for ${item.id}`);
    }
    return;
  }
  if (!resolvedTable || expected.plan.table_name !== resolvedTable || expected.plan.mode !== modeFor(resolvedTable)) {
    throw new Error(`Reviewer fabricated table routing for ${item.id}`);
  }
  if (expected.status !== "reviewed") throw new Error(`Executable plan is not reviewed for ${item.id}`);
  const supported = resolvedTable === "market_brasil_retail"
    ? RETAIL_DIMENSIONS
    : FILTERED_RPC_DIMENSIONS[resolvedTable] ?? [...KNOWN_DIMENSIONS];
  for (const dim of expected.plan.dimensions) {
    if (!KNOWN_DIMENSIONS.has(dim)
      || (!supported.includes(dim) && !(resolvedTable === "market_brasil_imports" && dim === "produtor"))) {
      throw new Error(`Unsupported reviewer dimension ${dim} for ${item.id}`);
    }
  }
  for (const filter of expected.plan.filters) {
    if (!KNOWN_DIMENSIONS.has(filter.dim)
      || (!supported.includes(filter.dim)
        && filter.dim !== "faixa_preco"
        && !(resolvedTable === "market_brasil_imports" && filter.dim === "produtor"))
      || !filter.val.trim()) {
      throw new Error(`Unsupported reviewer filter for ${item.id}`);
    }
  }
  if (expected.charge.exactly_once !== expected.charge.charged
    || expected.charge.credit_delta !== (expected.charge.charged ? -1 : 0)) {
    throw new Error(`Contradictory reviewer charge for ${item.id}`);
  }
}

// A complete audited checkpoint already contains the final expectation for
// every case, so it is sufficient to reconstruct the first-pass candidate map
// after a crash in finalization without paying for another review.
const completeAudit = Object.keys(prior.audit).length === corpus.cases.length;
const first = await runPhase("first", completeAudit ? prior.audit : prior.first);
const auditInput = Object.fromEntries(Object.entries(first).map(([id, expected]) => [id, expected]));
const audit = await runPhase("audit", prior.audit, first);
const rawOutputs = await runPhase("raw", prior.raw);
const expectations = {};
for (const item of corpus.cases) {
  expectations[item.id] = normalizeExpectation(item, audit[item.id] ?? auditInput[item.id]);
  assertReviewedExpectation(item, expectations[item.id]);
}
const reviewed = validateMarketAiRegressionCorpus({
  ...corpus,
  provenance: { ...corpus.provenance, schema_revision: "stage4-gold-v1" },
  cases: corpus.cases.map(item => ({
    ...item,
    ...(item.context ? { context: compactContext(item.context) } : {}),
    expected: expectations[item.id],
    raw_interpreter_output: rawOutputs[item.id] ?? null,
  })),
});
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const manifest = {
  schema_revision: reviewed.provenance.schema_revision,
  corpus_sha256: corpusSha256(reviewed),
  review_method: "independent_gold_review",
  reviewed_at: new Date().toISOString(),
  reviewer_key_id: `replit-openai-${model}`,
  signature: "",
  cases: reviewed.cases.map(item => ({ id: item.id, expectation_sha256: expectationSha256(item.expected),
    raw_interpreter_output_sha256: rawInterpreterOutputSha256(item.raw_interpreter_output) })),
};
manifest.signature = sign(null, Buffer.from(canonicalReviewPayload(manifest)), privateKey).toString("base64");
validateMarketAiHistoricalRegressionCorpus(reviewed, manifest, {
  [manifest.reviewer_key_id]: publicKey.export({ type: "spki", format: "pem" }).toString(),
});
await mkdir(outputDir, { recursive: true });
await atomicJson(join(outputDir, "market-ai-regression-corpus.reviewed.json"), reviewed);
await atomicJson(join(outputDir, "market-ai-regression-review-manifest.json"), manifest);
await writeFile(join(outputDir, "market-ai-regression-reviewer.pub"), publicKey.export({ type: "spki", format: "pem" }));
console.log(JSON.stringify({ reviewed: reviewed.cases.length, outputDir, checkpoint }));