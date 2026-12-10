import Anthropic from "@anthropic-ai/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  scoreLanguagePilotAnswer,
  type MarketAiLanguagePilotCase,
} from "../src/lib/marketAiLanguagePilot.ts";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 45_000;
const INPUT_PRICE_PER_MILLION = 0.10;
const OUTPUT_PRICE_PER_MILLION = 0.50;
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = resolve(SCRIPT_DIR, "fixtures/market-ai-language-pilot.synthetic.json");
const OUTPUT_DIR = resolve(SCRIPT_DIR, "../../../generated-artifacts/market-ai-language-pilot");

interface PilotFixture {
  version: number;
  source: "synthetic_only";
  cases: MarketAiLanguagePilotCase[];
}

interface PilotResult {
  id: string;
  question: string;
  baselineAnswer: string;
  claudeAnswer: string;
  score: ReturnType<typeof scoreLanguagePilotAnswer>;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolveSleep => setTimeout(resolveSleep, ms));
}

function isRetryable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = "status" in error ? Number(error.status) : 0;
  const name = "name" in error ? String(error.name) : "";
  return status === 429 || status >= 500
    || name === "APIConnectionError"
    || name === "APIConnectionTimeoutError";
}

async function createAnswerWithRetry(
  client: Anthropic,
  testCase: MarketAiLanguagePilotCase,
): Promise<{ answer: string; inputTokens: number; outputTokens: number }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [
          "Você revisa a redação de uma resposta da IA de Mercado já conferida pelo servidor.",
          "Escreva em português brasileiro, com tom natural, direto e prestativo.",
          "Use somente os fatos da resposta aprovada. Preserve todos os nomes, valores, datas, métricas, unidades e ressalvas exatamente.",
          "Não acrescente nomes, números, países, recomendações ou conclusões que não estejam na resposta aprovada.",
          "Não transforme uma ausência dentro do recorte em uma afirmação geral.",
          "Se for uma pergunta de esclarecimento, preserve a dúvida e as opções.",
          "Retorne apenas a resposta final, sem explicar as instruções.",
        ].join(" "),
        messages: [{
          role: "user",
          content: JSON.stringify({
            question: testCase.question,
            approved_answer: testCase.baselineAnswer,
            facts_that_must_remain: testCase.requiredFacts,
          }),
        }],
      });
      const answer = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map(block => block.text)
        .join("\n")
        .trim();
      if (!answer) throw new Error("Claude returned an empty text answer");
      return {
        answer,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === 2) break;
      await sleep(800 * (2 ** attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Claude request failed");
}

function money(value: number): string {
  return `$${value.toFixed(6)}`;
}

function markdownReport(results: PilotResult[], totals: {
  averageLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}): string {
  const passed = results.filter(result => result.score.passed).length;
  const sections = results.map(result => [
    `## ${result.id} — ${result.score.passed ? "automated checks passed" : "review required"}`,
    "",
    `**Question:** ${result.question}`,
    "",
    "**A — Server-formatted baseline**",
    "",
    result.baselineAnswer,
    "",
    "**B — Claude Haiku 5.5**",
    "",
    result.claudeAnswer,
    "",
    `Automated fact check: ${result.score.passed ? "passed" : "failed"}; `
      + `missing facts: ${result.score.missingFacts.join(", ") || "none"}; `
      + `unexpected numbers: ${result.score.unexpectedNumbers.join(", ") || "none"}.`,
    "",
  ].join("\n"));
  return [
    "# IA de Mercado — language pilot",
    "",
    "- Source: synthetic fixtures only; no live user conversations or database records were sent.",
    `- Model: ${MODEL} via the direct Anthropic API.`,
    `- Cases passing automated checks: ${passed}/${results.length}.`,
    `- Average latency: ${totals.averageLatencyMs} ms.`,
    `- Tokens: ${totals.inputTokens} input / ${totals.outputTokens} output.`,
    `- Estimated API cost: ${money(totals.estimatedCostUsd)} USD, using the published rates for prompts under 100k tokens.`,
    "- The automated check flags missing required phrases and numbers not present in the baseline; it does not prove that every free-form claim is grounded.",
    "- This report does not change production behavior. Review each pair before considering a user-facing trial.",
    "",
    "## Manual review",
    "",
    "- [ ] Claude wording is more natural and still clear.",
    "- [ ] Every answer preserves the intended scope and all caveats.",
    "- [ ] No unsupported claim appears in the Claude answers.",
    "",
    ...sections,
  ].join("\n");
}

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("ANTHROPIC_API_KEY is required; add it through the project's secret manager.");
  }

  const fixture = JSON.parse(await readFile(FIXTURE_PATH, "utf8")) as PilotFixture;
  if (fixture.version !== 1 || fixture.source !== "synthetic_only" || !fixture.cases.length) {
    throw new Error("The language pilot fixture must be version 1 and synthetic-only.");
  }
  const requestedLimit = Number(process.env.MARKET_AI_LANGUAGE_PILOT_LIMIT ?? fixture.cases.length);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
    throw new Error("MARKET_AI_LANGUAGE_PILOT_LIMIT must be a positive integer.");
  }
  const cases = fixture.cases.slice(0, Math.min(requestedLimit, fixture.cases.length));
  const client = new Anthropic({
    apiKey,
    maxRetries: 0,
    timeout: REQUEST_TIMEOUT_MS,
  });
  const results: PilotResult[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let totalLatencyMs = 0;

  for (const [index, testCase] of cases.entries()) {
    if (index > 0) await sleep(800);
    const startedAt = Date.now();
    const response = await createAnswerWithRetry(client, testCase);
    const latencyMs = Date.now() - startedAt;
    const score = scoreLanguagePilotAnswer(testCase, response.answer);
    inputTokens += response.inputTokens;
    outputTokens += response.outputTokens;
    totalLatencyMs += latencyMs;
    results.push({
      id: testCase.id,
      question: testCase.question,
      baselineAnswer: testCase.baselineAnswer,
      claudeAnswer: response.answer,
      score,
      latencyMs,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
    });
    console.log(`${testCase.id}: ${score.passed ? "PASS" : "REVIEW"} (${latencyMs}ms)`);
  }

  const estimatedCostUsd = inputTokens / 1_000_000 * INPUT_PRICE_PER_MILLION
    + outputTokens / 1_000_000 * OUTPUT_PRICE_PER_MILLION;
  const report = {
    createdAt: new Date().toISOString(),
    source: "synthetic_only",
    model: MODEL,
    results,
    summary: {
      cases: results.length,
      automatedChecksPassed: results.filter(result => result.score.passed).length,
      averageLatencyMs: Math.round(totalLatencyMs / Math.max(results.length, 1)),
      inputTokens,
      outputTokens,
      estimatedCostUsd,
      rates: {
        inputUsdPerMillion: INPUT_PRICE_PER_MILLION,
        outputUsdPerMillion: OUTPUT_PRICE_PER_MILLION,
        note: "Estimate for prompts under 100k tokens; final amount is billed by Anthropic.",
      },
    },
  };
  await mkdir(OUTPUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = resolve(OUTPUT_DIR, `pilot-${stamp}.json`);
  const markdownPath = resolve(OUTPUT_DIR, `pilot-${stamp}.md`);
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await writeFile(markdownPath, markdownReport(results, report.summary), "utf8");
  console.log(`Report: ${markdownPath}`);
  console.log(`Estimated Anthropic API cost: ${money(estimatedCostUsd)} USD`);
}

await main();
