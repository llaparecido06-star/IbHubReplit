import { describe, expect, it } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  validateMarketAiHistoricalRegressionCorpus,
  validateMarketAiRegressionExecution,
  type MarketAiReviewManifest,
} from "../lib/marketAiRegressionCorpus.js";
import { replayMarketAiRegressionCase } from "../lib/marketAiRegressionReplay.js";

const fixtureDir = join(process.cwd(), "src/__fixtures__/market-ai-stage4");

describe("Market AI signed 759-case historical fixture", () => {
  it("verifies provenance and detects unreviewed changes in the limited replay adapter", async () => {
    const corpus = JSON.parse(await readFile(join(fixtureDir, "market-ai-regression-corpus.reviewed.json"), "utf8"));
    const manifest = JSON.parse(await readFile(join(fixtureDir, "market-ai-regression-review-manifest.json"), "utf8")) as MarketAiReviewManifest;
    const publicKey = await readFile(join(fixtureDir, "market-ai-regression-reviewer.pub"), "utf8");
    const validated = validateMarketAiHistoricalRegressionCorpus(corpus, manifest, {
      [manifest.reviewer_key_id]: publicKey,
    });
    expect(validated.cases).toHaveLength(759);
    expect(validated.cases.every(item => item.raw_interpreter_output != null)).toBe(true);

    const failures: string[] = [];
    const failureDetails: Array<{ id: string; mismatch_labels: string[]; replay_observation: unknown }> = [];
    for (const item of validated.cases) {
      const observation = replayMarketAiRegressionCase(item);
      const errors = validateMarketAiRegressionExecution(item, observation);
      if (errors.length) {
        failures.push(`${item.id}: ${errors.join(", ")}`);
        failureDetails.push({ id: item.id, mismatch_labels: errors, replay_observation: observation });
      }
    }
    if (process.env.MARKET_AI_REPLAY_FAILURE_REPORT) {
      await writeFile(process.env.MARKET_AI_REPLAY_FAILURE_REPORT, JSON.stringify({
        corpus_sha256: manifest.corpus_sha256,
        failures: failureDetails,
      }), "utf8");
    }
    // This pure adapter does not replay the historical model/context, query
    // results or paid receipts. These known differences against independently
    // signed expectations are NOT passing production answers. Freeze the
    // mismatch inventory so any change requires deliberate review; never
    // regenerate or rewrite the signed gold corpus to make this test green.
    const driftDigest = createHash("sha256").update(JSON.stringify(failureDetails.map(
      ({ id, mismatch_labels }) => ({ id, mismatch_labels }),
    ))).digest("hex");
    expect(failures, `Historical replay drift changed (${failures.length} cases, SHA-256 ${driftDigest}):\n${failures.slice(0, 20).join("\n")}`)
      .toHaveLength(443);
    expect(driftDigest).toBe("04c197a2c361c29f8d2a2bae0aaf18026f3dfc9e066a0783e65679c096501b3c");
  });
});