import Anthropic from "@anthropic-ai/sdk";
import { isMarketEmptyResult } from "./marketAiBillingDecisions.js";
import {
  derivedPercentagePointDifferences,
  extractLanguagePilotNumbers,
} from "./marketAiLanguagePilot.js";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 650;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_ANALYSIS_LENGTH = 720;
const MIN_BASELINE_LENGTH = 40;

const SUGGESTION_HEADING_RE = /\n*(?=💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)\s*:)/iu;

const HEADING_BY_LANG: Record<string, string> = {
  pt: "Leitura dos dados",
  en: "Data reading",
  es: "Lectura de datos",
  fr: "Lecture des données",
  it: "Lettura dei dati",
};

const LANGUAGE_LABEL_BY_LANG: Record<string, string> = {
  pt: "português brasileiro",
  en: "English",
  es: "español",
  fr: "français",
  it: "italiano",
};

const LEADING_HEADING_RE = /^(?:leitura\s+dos\s+dados|data\s+reading|lectura\s+de\s+datos|lecture\s+des\s+donn[eé]es|lettura\s+dei\s+dati)\s*[:—-]\s*/iu;

export const DATA_READING_SECTION_RE = /\n{2,}---\n\*\*(Leitura dos dados|Data reading|Lectura de datos|Lecture des données|Lettura dei dati)\*\*\n([\s\S]+?)(?=\n{2,}💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)\s*:|$)/iu;

export interface MarketAiDataReadingClient {
  messages: {
    create: (params: {
      model: string;
      max_tokens: number;
      system: string;
      messages: Array<{ role: "user"; content: string }>;
      tools: Array<{
        name: string;
        description: string;
        input_schema: {
          type: "object";
          properties: Record<string, unknown>;
          required: string[];
          additionalProperties?: boolean;
        };
        strict?: boolean;
      }>;
      tool_choice: { type: "tool"; name: string; disable_parallel_tool_use?: boolean };
    }) => Promise<{
      content: Array<{ type: string; text?: string; name?: string; input?: unknown }>;
        stop_reason?: string | null;
      usage?: { input_tokens?: number; output_tokens?: number };
    }>;
  };
}

export interface MarketAiDataReadingLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
  info?: (obj: Record<string, unknown>, msg: string) => void;
}

function normalizeLangCode(lang?: string): "pt" | "en" | "es" | "fr" | "it" {
  const code = (lang ?? "pt").toLowerCase().slice(0, 2);
  if (code === "en" || code === "es" || code === "fr" || code === "it") return code;
  return "pt";
}

export function getMarketAiDataReadingHeading(lang?: string): string {
  return HEADING_BY_LANG[normalizeLangCode(lang)];
}

export function splitAnswerAndSuggestions(answer: string): { body: string; suggestionsBlock: string } {
  const match = SUGGESTION_HEADING_RE.exec(answer);
  if (!match || match.index < 0) {
    return { body: answer.trimEnd(), suggestionsBlock: "" };
  }
  const body = answer.slice(0, match.index).trimEnd();
  const suggestionsBlock = answer.slice(match.index).trimStart();
  return { body, suggestionsBlock };
}

function canonicalizeNumberClaim(value: string): string {
  const token = value.toLocaleLowerCase("pt-BR").replace(/\s+/g, "");
  const suffixMatch = token.match(/(%|p\.p\.?)$/u);
  const suffix = suffixMatch?.[1] === "%" ? "%" : suffixMatch ? "p.p." : "";
  let numeric = suffix ? token.slice(0, -suffixMatch![1].length) : token;
  const sign = numeric.startsWith("-") || numeric.startsWith("+") ? numeric[0] : "";
  numeric = sign ? numeric.slice(1) : numeric;
  const lastDot = numeric.lastIndexOf(".");
  const lastComma = numeric.lastIndexOf(",");
  const decimalIndex = Math.max(lastDot, lastComma);
  let integerPart = numeric;
  let fractionalPart = "";

  if (decimalIndex >= 0) {
    const afterDecimal = numeric.slice(decimalIndex + 1);
    const dotCount = [...numeric].filter(char => char === ".").length;
    const commaCount = [...numeric].filter(char => char === ",").length;
    const repeatedThousands = (dotCount > 1 && commaCount === 0 || commaCount > 1 && dotCount === 0)
      && afterDecimal.length === 3;
    if (!repeatedThousands) {
      integerPart = numeric.slice(0, decimalIndex).replace(/[.,]/gu, "");
      fractionalPart = afterDecimal.replace(/[.,]/gu, "");
    } else {
      integerPart = numeric.replace(/[.,]/gu, "");
    }
  }

  integerPart = integerPart.replace(/^0+(?=\d)/u, "") || "0";
  fractionalPart = fractionalPart.replace(/0+$/u, "");
  const normalized = fractionalPart ? `${integerPart}.${fractionalPart}` : integerPart;
  return `${sign}${normalized}${suffix}`;
}

interface MarketRankedRow {
  rank: number;
  label: string;
  share: number;
  sharePrecision: number;
  averageFobPrice?: number;
  pricePrecision?: number;
}

interface MarketRankedBlock {
  heading?: string;
  rows: MarketRankedRow[];
}

export interface MarketAiDataReadingFacts {
  heading?: string;
  rankedEntries: number;
  cumulativeFobShare: Record<string, string>;
  outsideDisplayedRankingShare?: string;
  averageFobPriceRange?: {
    lowest: { label: string; value: string };
    highest: { label: string; value: string };
  };
  highestAverageFobPrices?: Array<{ label: string; value: string }>;
}

function formatMarketMetric(value: number, precision: number): string {
  return value.toFixed(precision);
}

function collectMarketRankedBlocks(answer: string): MarketRankedBlock[] {
  const blocks: MarketRankedBlock[] = [];
  let heading: string | undefined;
  let rows: MarketRankedRow[] = [];
  const flush = () => {
    if (rows.length > 0) blocks.push({ heading, rows });
    rows = [];
  };

  for (const line of answer.split(/\r?\n/u)) {
    const match = line.match(/^\s*(\d+)[.)]\s+(.+?)\s+[—–-]\s*([+-]?\d+(?:[.,]\d+)?)\s*%(.*)$/u);
    if (match) {
      const rank = Number(match[1]);
      if (rows.length > 0 && rank !== rows[rows.length - 1].rank + 1) flush();
      const label = match[2].trim();
      const rawShare = match[3];
      const tail = match[4];
      const rawPrice = tail.match(/US\$\s*([+-]?\d+(?:[.,]\d+)*)\s*\/\s*C9L/iu)?.[1];
      rows.push({
        rank,
        label,
        share: Number(rawShare.replace(",", ".")),
        sharePrecision: (rawShare.split(/[.,]/u)[1] ?? "").length,
        ...(rawPrice ? {
          averageFobPrice: Number(rawPrice.replace(",", ".")),
          pricePrecision: (rawPrice.split(/[.,]/u)[1] ?? "").length,
        } : {}),
      });
      continue;
    }

    // Formatting often puts blank lines between ranked entries; keep those
    // entries together while still separating headings and other sections.
    if (!line.trim()) continue;
    flush();
    const headingMatch = line.match(/^\s*#{1,4}\s+(.+?)\s*$/u);
    if (headingMatch) heading = headingMatch[1];
  }
  flush();
  return blocks;
}

function deriveRankedShareConcentrations(answer: string): Set<string> {
  const concentrations = new Set<string>();
  for (const block of collectMarketRankedBlocks(answer)) {
    if (block.rows[0]?.rank !== 1) continue;
    let total = 0;
    let precision = 0;
    for (const [index, row] of block.rows.entries()) {
      total += row.share;
      precision = Math.max(precision, row.sharePrecision);
      if (index >= 1) {
        concentrations.add(`${total.toFixed(precision).replace(".", ",")}%`);
      }
    }
    if (block.rows[0]?.rank === 1 && block.rows.every((row, index) => row.rank === index + 1)) {
      concentrations.add(`${(100 - total).toFixed(precision).replace(".", ",")}%`);
    }
  }
  return concentrations;
}

export function deriveMarketAiDataReadingFacts(answer: string): MarketAiDataReadingFacts[] {
  const targets = [2, 5, 10, 15];
  return collectMarketRankedBlocks(answer).map(block => {
    const cumulativeFobShare: Record<string, string> = {};
    let total = 0;
    let precision = 0;
    const prices: Array<{ label: string; value: number; precision: number }> = [];

    for (const [index, row] of block.rows.entries()) {
      total += row.share;
      precision = Math.max(precision, row.sharePrecision);
      const count = index + 1;
      if (block.rows[0]?.rank === 1 && targets.includes(count)) {
        cumulativeFobShare[`top${count}`] = `${total.toFixed(precision)}%`;
      }
      if (row.averageFobPrice != null && row.pricePrecision != null) {
        prices.push({
          label: row.label,
          value: row.averageFobPrice,
          precision: row.pricePrecision,
        });
      }
    }

    const isCompleteRankedPrefix = block.rows[0]?.rank === 1
      && block.rows.every((row, index) => row.rank === index + 1);
    const sortedPrices = [...prices].sort((a, b) => a.value - b.value);
    const highestAverageFobPrices = [...prices]
      .sort((a, b) => b.value - a.value)
      .slice(0, 3)
      .map(price => ({ label: price.label, value: formatMarketMetric(price.value, price.precision) }));
    const lowestPrice = sortedPrices[0];
    const highestPrice = sortedPrices.at(-1);

    return {
      ...(block.heading ? { heading: block.heading } : {}),
      rankedEntries: block.rows.length,
      cumulativeFobShare,
      ...(isCompleteRankedPrefix
        ? { outsideDisplayedRankingShare: `${(100 - total).toFixed(precision)}%` }
        : {}),
      ...(lowestPrice && highestPrice
        ? {
          averageFobPriceRange: {
            lowest: { label: lowestPrice.label, value: formatMarketMetric(lowestPrice.value, lowestPrice.precision) },
            highest: { label: highestPrice.label, value: formatMarketMetric(highestPrice.value, highestPrice.precision) },
          },
          highestAverageFobPrices,
        }
        : {}),
    };
  });
}

export function appendMarketAiDataReading(answer: string, analysis: string, lang?: string): string {
  const cleanAnalysis = analysis.trim().replace(LEADING_HEADING_RE, "").trim();
  if (!cleanAnalysis) return answer;
  if (DATA_READING_SECTION_RE.test(answer)) return answer;
  const heading = getMarketAiDataReadingHeading(lang);
  const { body, suggestionsBlock } = splitAnswerAndSuggestions(answer);
  const readingBlock = `---\n**${heading}**\n${cleanAnalysis}`;
  if (!suggestionsBlock) {
    return `${body}\n\n${readingBlock}`;
  }
  return `${body}\n\n${readingBlock}\n\n${suggestionsBlock}`;
}

export function validateMarketAiDataReading(
  approvedAnswerBody: string,
  rawAnalysis: string,
): { ok: boolean; cleaned: string; unexpectedNumbers: string[]; reason?: string } {
  const cleaned = rawAnalysis.trim().replace(LEADING_HEADING_RE, "").replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return { ok: false, cleaned: "", unexpectedNumbers: [], reason: "empty" };
  }
  if (cleaned.length > MAX_ANALYSIS_LENGTH) {
    return { ok: false, cleaned, unexpectedNumbers: [], reason: "too_long" };
  }
  const allowedNumbers = new Set(
    extractLanguagePilotNumbers(approvedAnswerBody).map(canonicalizeNumberClaim),
  );
  for (const derived of derivedPercentagePointDifferences(approvedAnswerBody)) {
    allowedNumbers.add(canonicalizeNumberClaim(derived));
    allowedNumbers.add(canonicalizeNumberClaim(`${derived}p.p.`));
  }
  for (const concentration of deriveRankedShareConcentrations(approvedAnswerBody)) {
    allowedNumbers.add(canonicalizeNumberClaim(concentration));
  }
  const unexpectedNumbers = extractLanguagePilotNumbers(cleaned)
    .filter(value => !allowedNumbers.has(canonicalizeNumberClaim(value)));
  if (unexpectedNumbers.length > 0) {
    return { ok: false, cleaned, unexpectedNumbers, reason: "unexpected_numbers" };
  }
  return { ok: true, cleaned, unexpectedNumbers: [] };
}

export function parseMarketAiDataReadingResponse(
  content: Array<{ type: string; text?: string; name?: string; input?: unknown }>,
  stopReason?: string | null,
): { analysis: string | null; reason?: string } {
  const toolBlock = content.find(block =>
    block.type === "tool_use" && block.name === "submit_market_ai_data_reading",
  );
  if (toolBlock) {
    const input = toolBlock.input;
    if (input && typeof input === "object" && "analysis" in input && typeof input.analysis === "string") {
      return { analysis: input.analysis };
    }
    return { analysis: null, reason: "invalid_tool_input" };
  }

  const text = content
    .filter(block => block.type === "text" && typeof block.text === "string")
    .map(block => block.text ?? "")
    .join("\n")
    .trim();
  if (!text) return { analysis: null, reason: "empty_content" };

  const unwrapped = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  const firstBrace = unwrapped.indexOf("{");
  const lastBrace = unwrapped.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(unwrapped.slice(firstBrace, lastBrace + 1)) as { analysis?: unknown };
      if (typeof parsed.analysis === "string") {
        return { analysis: parsed.analysis };
      }
      return { analysis: null, reason: "invalid_json_shape" };
    } catch {
      return { analysis: null, reason: "malformed_json" };
    }
  }

  if (unwrapped.startsWith("{")) {
    return { analysis: null, reason: "malformed_json" };
  }

  // Do not surface an incomplete response when the model hit its output cap.
  if (stopReason === "max_tokens") {
    return { analysis: null, reason: "truncated_at_max_tokens" };
  }

  // Some valid responses ignore the JSON-only instruction. The caller still
  // applies the same length and numeric-grounding checks before display.
  return { analysis: unwrapped, reason: "plain_text" };
}

let cachedClient: Anthropic | null = null;
let cachedApiKey: string | null = null;

function getAnthropicClient(apiKey: string): Anthropic {
  if (cachedClient && cachedApiKey === apiKey) return cachedClient;
  cachedClient = new Anthropic({
    apiKey,
    maxRetries: 0,
    timeout: REQUEST_TIMEOUT_MS,
  });
  cachedApiKey = apiKey;
  return cachedClient;
}

export async function maybeAttachMarketAiDataReading(input: {
  userId: string;
  question: string;
  answer: string;
  lang?: string;
  toolReturnedData: boolean;
  checkIsAdmin: (userId: string) => Promise<boolean>;
  client?: MarketAiDataReadingClient;
  logger?: MarketAiDataReadingLogger;
}): Promise<string> {
  const { userId, question, answer, lang, toolReturnedData, checkIsAdmin, logger } = input;
  const skip = (reason: string): string => {
    logger?.info?.({ reason }, "market-ai data reading skipped");
    return answer;
  };
  if (!toolReturnedData) return answer;
  if (process.env.MARKET_AI_CLAUDE_READING_ENABLED === "false") return skip("feature_disabled");
  if (process.env.VITEST && !input.client) return skip("test_without_client");

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim() ?? "";
  if (!input.client && !apiKey) return skip("anthropic_key_missing");

  const { body } = splitAnswerAndSuggestions(answer);
  if (body.length < MIN_BASELINE_LENGTH) return skip("answer_too_short");
  if (isMarketEmptyResult(body)) return skip("empty_result");
  if (DATA_READING_SECTION_RE.test(answer)) return skip("analysis_already_present");

  let isAdmin = false;
  try {
    isAdmin = await checkIsAdmin(userId);
  } catch (err) {
    logger?.warn({ err, userId }, "market-ai data reading admin check failed; skipping");
    return answer;
  }
  if (!isAdmin) return skip("admin_check_denied");

  const langCode = normalizeLangCode(lang);
  const langLabel = LANGUAGE_LABEL_BY_LANG[langCode];
  const client = input.client ?? getAnthropicClient(apiKey);
  const startedAt = Date.now();

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        "Você acrescenta uma análise curta de mercado a uma resposta da IA de Mercado já produzida e conferida pelo servidor.",
        "Use exclusivamente `approved_answer` e `derived_market_facts`, que são fatos calculados pelo servidor a partir da resposta. Não use internet, conhecimento externo ou lembranças.",
        "A resposta aprovada será exibida sem alterações; a análise deve interpretar a estrutura do ranking, a participação acumulada, os principais degraus e a dispersão dos preços FOB/C9L quando disponíveis.",
        "Use os indicadores cumulativos fornecidos para falar de concentração; não classifique o mercado como concentrado sem base suficiente e informe quando os dados cobrem apenas o ranking exibido.",
        "Compare preço médio somente como valor unitário FOB/C9L; não o trate como preço de varejo, margem, qualidade ou popularidade.",
        "Não invente causas, tendências, previsões ou recomendações. Não introduza nomes, períodos, métricas ou unidades ausentes; qualquer número deve aparecer na resposta aprovada ou nos fatos derivados.",
        "Não deixe a análise vazia quando a resposta trouxer dados suficientes para uma leitura do mercado.",
        "Devolva análise vazia somente para pergunta de esclarecimento, ausência de dados ou quando a resposta não sustentar nenhuma leitura.",
        `Escreva em ${langLabel}, com tom natural, claro e conciso, em três ou quatro frases com no máximo ${MAX_ANALYSIS_LENGTH} caracteres.`,
        "Não escreva um título como 'Leitura dos dados' dentro de `analysis`; a interface acrescentará o título.",
        "Retorne a análise usando exclusivamente a ferramenta submit_market_ai_data_reading, preenchendo somente o campo analysis.",
      ].join(" "),
      messages: [{
        role: "user",
        content: JSON.stringify({
          question,
          approved_answer: body,
          derived_market_facts: deriveMarketAiDataReadingFacts(body),
        }),
      }],
      tools: [{
        name: "submit_market_ai_data_reading",
        description: "Retorna a análise curta e fundamentada da resposta aprovada.",
        input_schema: {
          type: "object",
          properties: {
            analysis: { type: "string" },
          },
          required: ["analysis"],
          additionalProperties: false,
        },
        strict: true,
      }],
      tool_choice: {
        type: "tool",
        name: "submit_market_ai_data_reading",
        disable_parallel_tool_use: true,
      },
    });

    const parsed = parseMarketAiDataReadingResponse(response.content, response.stop_reason);
    if (parsed.analysis == null) {
      logger?.warn({
        reason: parsed.reason,
        stopReason: response.stop_reason,
        contentTypes: response.content.map(block => block.type),
        textLength: response.content.reduce((sum, block) =>
          sum + ("text" in block && typeof block.text === "string" ? block.text.length : 0), 0),
        outputTokens: response.usage?.output_tokens ?? 0,
        latencyMs: Date.now() - startedAt,
      }, "market-ai data reading returned unusable response");
      return answer;
    }

    const validation = validateMarketAiDataReading(body, parsed.analysis);
    if (!validation.ok) {
      if (validation.reason !== "empty") {
        logger?.warn({
          reason: validation.reason,
          unexpectedNumbers: validation.unexpectedNumbers,
          latencyMs: Date.now() - startedAt,
        }, "market-ai data reading discarded by grounding validation");
      }
      return answer;
    }

    logger?.info?.({
      model: MODEL,
      latencyMs: Date.now() - startedAt,
      inputTokens: response.usage?.input_tokens ?? 0,
      outputTokens: response.usage?.output_tokens ?? 0,
    }, "market-ai data reading attached");

    return appendMarketAiDataReading(answer, validation.cleaned, langCode);
  } catch (err) {
    logger?.warn({ err, latencyMs: Date.now() - startedAt }, "market-ai data reading failed; using deterministic answer");
    return answer;
  }
}
