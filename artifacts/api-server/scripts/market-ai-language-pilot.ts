import Anthropic from "@anthropic-ai/sdk";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  findUncoveredLanguagePilotBases,
  scoreLanguagePilotAnalysis,
  scoreLanguagePilotAnswer,
  type MarketAiLanguagePilotCase,
} from "../src/lib/marketAiLanguagePilot.ts";
import { TABLE_MAP } from "../src/lib/marketAiRouter.ts";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 45_000;
const INPUT_PRICE_PER_MILLION = 0.10;
const OUTPUT_PRICE_PER_MILLION = 0.50;
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = resolve(SCRIPT_DIR, "fixtures/market-ai-language-pilot.synthetic.json");
const OUTPUT_DIR = resolve(SCRIPT_DIR, "../../../generated-artifacts/market-ai-language-pilot");

interface PilotFixture {
  version: 2;
  source: "synthetic_only";
  coveredSources: string[];
  cases: MarketAiLanguagePilotCase[];
}

interface PilotResult {
  id: string;
  base: string;
  baseLabel: string;
  question: string;
  baselineAnswer: string;
  analysis: string;
  baselineScore: ReturnType<typeof scoreLanguagePilotAnswer>;
  analysisScore: ReturnType<typeof scoreLanguagePilotAnalysis>;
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

async function createAnalysisWithRetry(
  client: Anthropic,
  testCase: MarketAiLanguagePilotCase,
): Promise<{ analysis: string; inputTokens: number; outputTokens: number }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [
          "Você acrescenta uma análise curta a uma resposta da IA de Mercado que já foi produzida e conferida pelo servidor.",
          "Use exclusivamente o conteúdo de `approved_answer` como fonte. Não use internet, busca, conhecimento externo ou fatos lembrados.",
          "A resposta aprovada será exibida sem alterações; produza somente um parágrafo chamado Leitura dos dados.",
          "Pode apontar uma ordem ou liderança visível e calcular diferença em pontos percentuais entre percentuais exibidos; não invente causas, previsões ou recomendações.",
          "Não introduza nomes, países, datas, métricas ou unidades ausentes. Qualquer diferença numérica calculada precisa resultar diretamente dos percentuais da resposta aprovada.",
          "Não deixe a análise vazia quando a resposta trouxer vários itens, uma ordenação ou uma comparação direta.",
          "Devolva análise vazia somente para pergunta de esclarecimento, ausência de dados ou quando a resposta aprovada não sustentar nenhuma leitura adicional.",
          "Escreva em português brasileiro, com tom natural, claro e conciso, em no máximo duas frases.",
          "Não escreva um título como 'Leitura dos dados' dentro de `analysis`; a interface acrescentará o título.",
          "Retorne somente JSON válido no formato {\"analysis\":\"texto ou string vazia\"}.",
        ].join(" "),
        messages: [{
          role: "user",
          content: JSON.stringify({
            question: testCase.question,
            approved_answer: testCase.baselineAnswer,
            instruction: testCase.analysisInstruction,
          }),
        }],
      });
      const responseText = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map(block => block.text)
        .join("\n")
        .trim();
      const jsonText = responseText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const parsed = JSON.parse(jsonText) as { analysis?: unknown };
      if (typeof parsed.analysis !== "string") {
        throw new Error("Claude response must contain a string analysis field");
      }
      return {
        analysis: parsed.analysis.trim(),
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
  coveredBases: string[];
  averageLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}): string {
  const passed = results.filter(result => result.analysisScore.passed).length;
  const sections = results.map(result => [
    `## ${result.baseLabel} · ${result.id} — ${result.analysisScore.passed ? "verificação automática passou" : "revisar"}`,
    "",
    `**Pergunta:** ${result.question}`,
    "",
    "**A — Resposta determinística do servidor**",
    "",
    result.baselineAnswer,
    "",
    "**B — Resposta do servidor + análise Claude Haiku 5.5**",
    "",
    result.baselineAnswer,
    result.analysis ? `\n**Leitura dos dados:** ${result.analysis}` : "\n**Leitura dos dados:** (sem análise adicional)",
    "",
    `Verificação automática da análise: ${result.analysisScore.passed ? "passou" : "revisar"}; `
      + `conceitos esperados ausentes: ${result.analysisScore.missingAnalysisMarkers.join(", ") || "nenhum"}; `
      + `números novos: ${result.analysisScore.unexpectedNumbers.join(", ") || "nenhum"}; `
      + `comprimento acima do limite: ${result.analysisScore.tooLong ? "sim" : "não"}.`,
    "",
  ].join("\n"));
  return [
    "# IA de Mercado — piloto de análise baseada na resposta",
    "",
    "- Fonte: casos sintéticos; nenhuma conversa real, consulta ao banco ou dado de usuário foi enviado.",
    `- Modelo: ${MODEL}, pela API direta da Anthropic, sem ferramenta de internet ou busca.`,
    "- Tratamento B: mantém intacta a resposta determinística e acrescenta apenas uma seção curta de análise.",
    `- Cobertura de bases: ${totals.coveredBases.length} tabelas físicas — ${totals.coveredBases.join(", ")}.`,
    `- Casos aprovados nas verificações automáticas: ${passed}/${results.length}.`,
    `- Latência média: ${totals.averageLatencyMs} ms.`,
    `- Tokens: ${totals.inputTokens} de entrada / ${totals.outputTokens} de saída.`,
    `- Custo estimado na API: ${money(totals.estimatedCostUsd)} USD, com a tarifa publicada para prompts abaixo de 100 mil tokens.`,
    "- A validação aponta números novos (exceto diferenças em pontos percentuais recalculáveis), conceitos ausentes e análises longas; não prova que toda afirmação livre está fundamentada.",
    "- Este piloto não altera a IA em produção. Revise cada análise antes de considerar um teste com usuários.",
    "",
    "## Revisão manual",
    "",
    "- [ ] A análise é útil e decorre apenas da resposta aprovada.",
    "- [ ] A análise preserva recorte, período, métrica e ressalvas.",
    "- [ ] Não há causa, previsão ou dado externo apresentado como fato.",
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
  if (fixture.version !== 2 || fixture.source !== "synthetic_only" || !fixture.cases.length) {
    throw new Error("The language pilot fixture must be version 2 and synthetic-only.");
  }
  const requiredBases = [...new Set(Object.values(TABLE_MAP))].sort();
  const missingBases = findUncoveredLanguagePilotBases(requiredBases, fixture.cases);
  const declaredBases = [...new Set(fixture.coveredSources)].sort();
  if (missingBases.length || JSON.stringify(declaredBases) !== JSON.stringify(requiredBases)) {
    throw new Error(`Pilot fixture does not cover every routed source. Missing: ${missingBases.join(", ") || "none"}; declared coverage must match TABLE_MAP.`);
  }
  for (const testCase of fixture.cases) {
    const baselineScore = scoreLanguagePilotAnswer(testCase, testCase.baselineAnswer);
    if (!baselineScore.passed) {
      throw new Error(`Synthetic baseline is incomplete for ${testCase.id}: ${baselineScore.missingFacts.join(", ")}`);
    }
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
    const response = await createAnalysisWithRetry(client, testCase);
    const latencyMs = Date.now() - startedAt;
    const baselineScore = scoreLanguagePilotAnswer(testCase, testCase.baselineAnswer);
    const analysisScore = scoreLanguagePilotAnalysis(testCase, response.analysis);
    inputTokens += response.inputTokens;
    outputTokens += response.outputTokens;
    totalLatencyMs += latencyMs;
    results.push({
      id: testCase.id,
      base: testCase.base,
      baseLabel: testCase.baseLabel,
      question: testCase.question,
      baselineAnswer: testCase.baselineAnswer,
      analysis: response.analysis,
      baselineScore,
      analysisScore,
      latencyMs,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
    });
    console.log(`${testCase.baseLabel}: ${analysisScore.passed ? "PASS" : "REVIEW"} (${latencyMs}ms)`);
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
      automatedChecksPassed: results.filter(result => result.analysisScore.passed).length,
      coveredBases: requiredBases,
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
