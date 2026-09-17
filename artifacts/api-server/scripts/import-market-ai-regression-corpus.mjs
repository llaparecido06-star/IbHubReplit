#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
const { validateMarketAiHistoricalRegressionCorpus } =
  await import("../src/lib/marketAiRegressionCorpus.ts");

const args = process.argv.slice(2);
const input = args[0];
const output = args[1] ?? "market-ai-regression-corpus.normalized.json";
const schemaRevisionIndex = args.indexOf("--schema-revision");
const schemaRevision = schemaRevisionIndex >= 0 ? args[schemaRevisionIndex + 1] : undefined;
const manifestIndex = args.indexOf("--review-manifest");
const manifestPath = manifestIndex >= 0 ? args[manifestIndex + 1] : undefined;
const keyIndex = args.indexOf("--review-public-key-file");
const keyPath = keyIndex >= 0 ? args[keyIndex + 1] : undefined;
const explicitJsonlProvenance = extname(input ?? "").toLowerCase() === ".jsonl" && schemaRevision ? {
  source_type: "historical_export",
  sanitized: args.includes("--sanitized"),
  schema_revision: schemaRevision,
  no_person_user_ids: args.includes("--no-person-user-ids"),
} : undefined;
if (!input) {
  console.error("Usage: pnpm market-ai:import-corpus <sanitized-export.json|.jsonl> [output.json] --review-manifest manifest.json --review-public-key-file reviewer.pub");
  process.exit(2);
}
const text = await readFile(input, "utf8");
let cases;
let parsedJson;
try {
  cases = extname(input).toLowerCase() === ".jsonl"
    ? text.split(/\r?\n/).filter(Boolean).map((line, index) => {
      try { return JSON.parse(line); } catch { throw new Error(`line ${index + 1}: invalid JSON`); }
    })
    : (parsedJson = JSON.parse(text)).cases;
} catch (error) {
  console.error(`Cannot read sanitized Market AI corpus: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
if (!Array.isArray(cases)) {
  console.error("Corpus must contain a cases array or JSONL records");
  process.exit(1);
}
const provenance = extname(input).toLowerCase() === ".jsonl" ? explicitJsonlProvenance : parsedJson.provenance;
if (!manifestPath) throw new Error("A detached --review-manifest is required; the importer never generates or blesses review manifests");
if (!keyPath) throw new Error("A detached --review-public-key-file is required; private keys are never accepted");
const reviewManifest = JSON.parse(await readFile(manifestPath, "utf8"));
const publicKey = await readFile(keyPath, "utf8");
const corpus = validateMarketAiHistoricalRegressionCorpus({
  version: 1,
  expected_count: cases.length,
  ...(parsedJson?.source ? { source: parsedJson.source } : {}),
  provenance,
  cases,
}, reviewManifest, new Map([[reviewManifest.reviewer_key_id, publicKey]]));
await writeFile(output, `${JSON.stringify(corpus, null, 2)}\n`, "utf8");
console.log(`Validated and normalized ${cases.length} sanitized Market AI cases to ${output}`);