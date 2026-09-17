import { describe, expect, it } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  loadMarketAiRegressionCorpus,
  validateMarketAiHistoricalRegressionCorpus,
  validateMarketAiRegressionCorpus,
  validateMarketAiRegressionExecution,
  canonicalReviewPayload,
  corpusSha256,
  expectationSha256,
  type MarketAiRegressionCase,
} from "../lib/marketAiRegressionCorpus.js";

const execFileAsync = promisify(execFile);

const validCase = (id = "case-001"): MarketAiRegressionCase => ({
  id,
  question: "Ranking por volume em 2024",
  sanitization: { sanitized: true, removed_fields: ["identity_fields"] },
  expected: {
    plan: {
      table_name: "market_brasil_imports",
      mode: "standard",
      dimensions: ["rotulo"],
      filters: [{ dim: "pais_origem", val: "FRANÇA" }],
      metrics: ["volume"],
      period: { ano: 2024 },
      required_blocks: ["1:get_filtered_data"],
    },
    confirmation_required: true,
    charge: { charged: true, credit_delta: -1, exactly_once: true },
    answer: { usable: true, min_length: 20 },
  },
});

const corpus = (cases = [validCase()]) => ({
  version: 1,
  expected_count: cases.length,
  provenance: {
    source_type: "historical_export",
    sanitized: true,
    schema_revision: "stage4-v1",
    no_person_user_ids: true,
  } as const,
  cases,
});

describe("Market AI Stage 4 regression corpus", () => {
  it("enforces the historical 759-case boundary on generated structural cases", () => {
    const cases = Array.from({ length: 759 }, (_, index) => validCase(`historical-${String(index + 1).padStart(3, "0")}`));
    expect(() => validateMarketAiHistoricalRegressionCorpus(corpus(cases), {} as any, {}))
      .toThrow("detached review manifest");
    expect(() => validateMarketAiHistoricalRegressionCorpus(corpus(cases.slice(0, 758)), {} as any, {}))
      .toThrow("historical corpus must contain exactly 759");
  });

  it("accepts a signed detached 759-case review and rejects tampering", () => {
    const cases = Array.from({ length: 759 }, (_, index) => validCase(`signed-${String(index + 1).padStart(3, "0")}`));
    const signedCorpus = corpus(cases);
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const normalizedCases = validateMarketAiRegressionCorpus(signedCorpus).cases;
    const manifest = {
      schema_revision: "stage4-v1",
      corpus_sha256: corpusSha256(validateMarketAiRegressionCorpus(signedCorpus) as any),
      review_method: "independent_gold_review" as const,
      reviewed_at: "2026-01-01T00:00:00Z",
      reviewer_key_id: "test-reviewer",
      signature: "",
      cases: normalizedCases.map(item => ({ id: item.id, expectation_sha256: expectationSha256(item.expected) })),
    };
    manifest.signature = sign(null, Buffer.from(canonicalReviewPayload(manifest)), privateKey).toString("base64");
    expect(validateMarketAiHistoricalRegressionCorpus(signedCorpus, manifest, {
      "test-reviewer": publicKey.export({ type: "spki", format: "pem" }).toString(),
    }).cases).toHaveLength(759);
    expect(() => validateMarketAiHistoricalRegressionCorpus(
      { ...signedCorpus, cases: [{ ...signedCorpus.cases[0], question: "tampered" }, ...signedCorpus.cases.slice(1)] },
      manifest,
      { "test-reviewer": publicKey.export({ type: "spki", format: "pem" }).toString() },
    )).toThrow("corpus digest mismatch");
  });

  it("imports signed historical JSONL in a real subprocess and rejects altered input", async () => {
    const cases = Array.from({ length: 759 }, (_, index) => validCase(`cli-${String(index + 1).padStart(3, "0")}`));
    const signedCorpus = corpus(cases);
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const normalizedCases = validateMarketAiRegressionCorpus(signedCorpus).cases;
    const manifest = {
      schema_revision: "stage4-v1",
      corpus_sha256: corpusSha256(validateMarketAiRegressionCorpus(signedCorpus) as any),
      review_method: "independent_gold_review" as const,
      reviewed_at: "2026-01-01T00:00:00Z",
      reviewer_key_id: "cli-reviewer",
      signature: "",
      cases: normalizedCases.map(item => ({ id: item.id, expectation_sha256: expectationSha256(item.expected) })),
    };
    manifest.signature = sign(null, Buffer.from(canonicalReviewPayload(manifest)), privateKey).toString("base64");
    const directory = await mkdtemp(join(tmpdir(), "market-ai-corpus-"));
    const jsonl = join(directory, "cases.jsonl");
    const manifestPath = join(directory, "review-manifest.json");
    const publicKeyPath = join(directory, "reviewer.pub");
    const output = join(directory, "normalized.json");
    await writeFile(jsonl, `${cases.map(item => JSON.stringify(item)).join("\n")}\n`);
    await writeFile(manifestPath, JSON.stringify(manifest));
    await writeFile(publicKeyPath, publicKey.export({ type: "spki", format: "pem" }));
    const script = join(process.cwd(), "scripts/import-market-ai-regression-corpus.mjs");
    const args = [
      "--experimental-strip-types", script, jsonl, output,
      "--review-manifest", manifestPath, "--review-public-key-file", publicKeyPath,
      "--schema-revision", "stage4-v1", "--sanitized", "--no-person-user-ids",
    ];
    await execFileAsync("node", args);
    const normalized = JSON.parse(await readFile(output, "utf8"));
    expect(normalized.expected_count).toBe(759);
    expect(normalized.cases).toHaveLength(759);
    await writeFile(jsonl, `${JSON.stringify({ ...cases[0], question: "altered" })}\n${cases.slice(1).map(item => JSON.stringify(item)).join("\n")}\n`);
    await expect(execFileAsync("node", args)).rejects.toThrow();
  });

  it.each(["contato@example.com", "550.123.456-00", "55.123.456/0001-00", "550e8400-e29b-41d4-a716-446655440000"])(
    "rejects embedded sensitive identifier pattern: %s", value => {
      expect(() => validateMarketAiRegressionCorpus({
        ...corpus(),
        cases: [{ ...validCase(), question: `Ranking para ${value}` }],
      })).toThrow("sensitive identifier/token");
    },
  );

  it("accepts legitimate company, product and country names", () => {
    expect(validateMarketAiRegressionCorpus({
      ...corpus(),
      cases: [{ ...validCase(), question: "Cantu Importadora de VINHOS da FRANÇA" }],
    }).cases).toHaveLength(1);
  });

  it.each(["Rua das Flores, 123", "CEP: 01001-000", "nome completo: João da Silva"])(
    "rejects contextual address/personal phrase: %s", phrase => {
      expect(() => validateMarketAiRegressionCorpus({
        ...corpus(),
        cases: [{ ...validCase(), question: `Ranking para ${phrase}` }],
      })).toThrow("sensitive identifier/token");
    },
  );

  it("accepts a valid checksum EAN", () => {
    expect(validateMarketAiRegressionCorpus({
      ...corpus(),
      cases: [{ ...validCase(), expected: {
        ...validCase().expected,
        plan: { ...validCase().expected.plan, filters: [{ dim: "ean", val: "4006381333931" }] },
      } }],
    }).cases).toHaveLength(1);
  });

  it("validates comparison_years as an integer array and rejects booleans", () => {
    const withYears = {
      ...corpus(),
      cases: [{ ...validCase(), expected: {
        ...validCase().expected,
        plan: { ...validCase().expected.plan, period: { comparison_years: [2023, 2024] } },
      } }],
    };
    expect(validateMarketAiRegressionCorpus(withYears).cases).toHaveLength(1);
    expect(() => validateMarketAiRegressionCorpus({
      ...corpus(),
      cases: [{ ...validCase(), expected: {
        ...validCase().expected,
        plan: { ...validCase().expected.plan, period: { ano: true } },
      } }],
    })).toThrow("string, finite number or null");
  });

  it("rejects extra canonical plan material", () => {
    const errors = validateMarketAiRegressionExecution(validCase(), {
      plan: {
        table_name: "market_brasil_imports", mode: "standard",
        dimensions: ["rotulo", "produtor"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        metrics: ["volume"], period: { ano: 2024 },
        required_blocks: ["1:get_filtered_data"],
      },
      confirmation_required: true, charged: true, credit_delta: -1, charge_count: 1,
      answer: "Resposta validada com dados estruturados.",
    });
    expect(errors).toContain("dimensions mismatch");
  });

  it("rejects unknown case fields instead of silently normalizing them", () => {
    expect(() => validateMarketAiRegressionCorpus({
      ...corpus(),
      cases: [{ ...validCase(), unexpected: "must-reject" }],
    })).toThrow("unknown field");
  });

  it("accepts structural expectations without requiring exact answer phrases", () => {
    expect(validateMarketAiRegressionCorpus(corpus()).cases).toHaveLength(1);
    expect(validateMarketAiRegressionExecution(validCase(), {
      plan: {
        table_name: "market_brasil_imports",
        mode: "standard",
        dimensions: ["rotulo"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }],
        metrics: ["volume"],
        period: { ano: 2024 },
        required_blocks: ["1:get_filtered_data"],
      },
      confirmation_required: true,
      charged: true,
      credit_delta: -1,
      charge_count: 1,
      answer: "Resposta validada com dados estruturados.",
    })).toEqual([]);
  });

  it("accepts an explicitly null plan for an unreviewed control/clarification case", () => {
    const input = {
      ...corpus(),
      cases: [{
        id: "clarification-001",
        question: "Qual período você quer consultar?",
        context: [
          { role: "user" as const, text: "Quero comparar importações" },
          { role: "assistant" as const, text: "Qual período você quer consultar?" },
        ],
        base_selectors: { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
        sanitization: { sanitized: true as const, removed_fields: [] },
        expected: {
          status: "clarification" as const,
          plan: null,
          confirmation_required: null,
          charge: null,
          answer: null,
        },
      }],
    };
    expect(validateMarketAiRegressionCorpus(input).cases[0].expected.plan).toBeNull();
    expect(validateMarketAiRegressionExecution(validateMarketAiRegressionCorpus(input).cases[0], {} as any))
      .toEqual([]);
  });

  it("rejects context identity and raw database identifiers", () => {
    expect(() => validateMarketAiRegressionCorpus({
      ...corpus(),
      cases: [{ ...validCase(), context: [{ role: "user", text: "session_id=abc" }] }],
    })).toThrow("sensitive identifier/token");
  });

  it.each([
    ["duplicate IDs", corpus([validCase(), validCase()]), "duplicate case ID"],
    ["count mismatch", { ...corpus(), expected_count: 759 }, "count mismatch"],
    ["malformed plan", { ...corpus(), cases: [{ ...validCase(), expected: { ...validCase().expected, plan: { ...validCase().expected.plan, dimensions: [] } } }] }, "ranking and entity detail plans require a dimension"],
    ["forbidden identity", { ...corpus(), cases: [{ ...validCase(), session_id: "must-not-ship" }] }, "raw identity/auth"],
  ])("rejects %s clearly", (_label, input, message) => {
    expect(() => validateMarketAiRegressionCorpus(input)).toThrow(message);
  });

  it("loads JSONL exports with a deterministic count", async () => {
    const path = "/tmp/market-ai-stage4-fixture.jsonl";
    await import("node:fs/promises").then(fs => fs.writeFile(path, `${JSON.stringify(validCase())}\n`, "utf8"));
    const loaded = await loadMarketAiRegressionCorpus(path, {
      historical: false,
      provenance: corpus().provenance,
    });
    expect(loaded.expected_count).toBe(1);
    expect(loaded.cases[0].id).toBe("case-001");
  });

  it("runs the reviewer dry-run pipeline without making model calls", async () => {
    const directory = await mkdtemp(join(tmpdir(), "market-ai-review-dry-"));
    const input = join(directory, "unreviewed.json");
    const outputDir = join(directory, "out");
    const checkpoint = join(directory, "checkpoint.json");
    const cases = Array.from({ length: 759 }, (_, index) => ({
      id: `dry-${String(index + 1).padStart(3, "0")}`,
      question: "texto de controle sanitizado",
      sanitization: { sanitized: true, removed_fields: [] },
      expected: { status: "unreviewed", plan: null, confirmation_required: null, charge: null, answer: null },
    }));
    await writeFile(input, JSON.stringify({
      version: 1, expected_count: 759, source: {
        selected_count: 759, source_role: "user",
        newest_created_at: "2026-09-17T00:00:00Z", oldest_created_at: "2026-09-02T00:00:00Z",
      }, provenance: corpus().provenance, cases,
    }));
    const script = join(process.cwd(), "scripts/review-market-ai-regression-corpus.mjs");
    await execFileAsync("node", [
      "--experimental-strip-types", script, "--input", input, "--output-dir", outputDir,
      "--checkpoint", checkpoint, "--dry-run", "--quiet",
    ]);
    const reviewed = JSON.parse(await readFile(join(outputDir, "market-ai-regression-corpus.reviewed.json"), "utf8"));
    expect(reviewed.expected_count).toBe(759);
    expect(reviewed.cases.every((item: any) => item.expected.status === "no_valid_query")).toBe(true);
    expect(await readFile(join(outputDir, "market-ai-regression-reviewer.pub"), "utf8")).toContain("PUBLIC KEY");
    const checkpointData = JSON.parse(await readFile(checkpoint, "utf8"));
    expect(Object.keys(checkpointData.raw)).toHaveLength(759);
  });

  it("imports signed JSON while preserving source metadata and its digest", async () => {
    const cases = Array.from({ length: 759 }, (_, index) => validCase(`source-${String(index + 1).padStart(3, "0")}`));
    const signedCorpus = { ...corpus(cases), source: {
      selected_count: 759, source_role: "user" as const,
      newest_created_at: "2026-09-17T18:31:10.719066Z", oldest_created_at: "2026-09-02T16:08:00.535033Z",
    } };
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const normalizedCases = validateMarketAiRegressionCorpus(signedCorpus).cases;
    const manifest = {
      schema_revision: "stage4-v1", corpus_sha256: corpusSha256(validateMarketAiRegressionCorpus(signedCorpus) as any),
      review_method: "independent_gold_review" as const, reviewed_at: "2026-01-01T00:00:00Z",
      reviewer_key_id: "source-reviewer", signature: "",
      cases: normalizedCases.map(item => ({ id: item.id, expectation_sha256: expectationSha256(item.expected) })),
    };
    manifest.signature = sign(null, Buffer.from(canonicalReviewPayload(manifest)), privateKey).toString("base64");
    const directory = await mkdtemp(join(tmpdir(), "market-ai-source-"));
    const input = join(directory, "corpus.json");
    const output = join(directory, "normalized.json");
    const manifestPath = join(directory, "manifest.json");
    const publicKeyPath = join(directory, "reviewer.pub");
    await writeFile(input, JSON.stringify(signedCorpus));
    await writeFile(manifestPath, JSON.stringify(manifest));
    await writeFile(publicKeyPath, publicKey.export({ type: "spki", format: "pem" }));
    await execFileAsync("node", [
      "--experimental-strip-types", join(process.cwd(), "scripts/import-market-ai-regression-corpus.mjs"),
      input, output, "--review-manifest", manifestPath, "--review-public-key-file", publicKeyPath,
    ]);
    const normalized = JSON.parse(await readFile(output, "utf8"));
    expect(normalized.source).toEqual(signedCorpus.source);
    expect(corpusSha256(normalized)).toBe(manifest.corpus_sha256);
  });

  it("reports structural execution regressions without comparing prose", () => {
    const errors = validateMarketAiRegressionExecution(validCase(), {
      plan: {
        table_name: "market_brasil_imports",
        mode: "standard",
        dimensions: ["produtor"],
        filters: [],
        metrics: ["value"],
        period: { ano: 2023 },
        required_blocks: [],
      },
      confirmation_required: false,
      charged: false,
      credit_delta: 0,
      charge_count: 0,
      answer: "",
    });
    expect(errors).toEqual(expect.arrayContaining([
      "dimensions mismatch",
      "metrics mismatch",
      "filters mismatch",
      "period mismatch",
      "confirmation requirement mismatch",
      "charge expectation mismatch",
      "credit delta mismatch",
      "answer is not usable",
    ]));
  });

  it.each([
    "Não encontrei dados para este recorte.",
    "Falha na consulta: timeout.",
    "```json\n{\"answer\":\"ok\"}\n```",
    "{\"answer\":\"ok\"}",
  ])("rejects unsafe usable answer payloads: %s", answer => {
    expect(validateMarketAiRegressionExecution(validCase(), {
      plan: {
        table_name: "market_brasil_imports", mode: "standard", dimensions: ["rotulo"],
        filters: [{ dim: "pais_origem", val: "FRANÇA" }], metrics: ["volume"],
        period: { ano: 2024 }, required_blocks: ["1:get_filtered_data"],
      },
      confirmation_required: true, charged: true, credit_delta: -1, charge_count: 1, answer,
    })).toContain("answer is not usable");
  });
});