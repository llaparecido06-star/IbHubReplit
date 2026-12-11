import Anthropic from "@anthropic-ai/sdk";
import { isMarketEmptyResult } from "./marketAiBillingDecisions.js";
import {
  derivedPercentagePointDifferences,
  extractLanguagePilotNumbers,
} from "./marketAiLanguagePilot.js";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 400;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_ANALYSIS_LENGTH = 420;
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
    }) => Promise<{
      content: Array<{ type: string; text?: string }>;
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
  const allowedNumbers = new Set(extractLanguagePilotNumbers(approvedAnswerBody));
  for (const derived of derivedPercentagePointDifferences(approvedAnswerBody)) {
    allowedNumbers.add(derived);
  }
  const unexpectedNumbers = extractLanguagePilotNumbers(cleaned)
    .filter(value => !allowedNumbers.has(value));
  if (unexpectedNumbers.length > 0) {
    return { ok: false, cleaned, unexpectedNumbers, reason: "unexpected_numbers" };
  }
  return { ok: true, cleaned, unexpectedNumbers: [] };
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
  if (!toolReturnedData) return answer;
  if (process.env.MARKET_AI_CLAUDE_READING_ENABLED === "false") return answer;
  if (process.env.VITEST && !input.client) return answer;

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim() ?? "";
  if (!input.client && !apiKey) return answer;

  const { body } = splitAnswerAndSuggestions(answer);
  if (body.length < MIN_BASELINE_LENGTH || isMarketEmptyResult(body) || DATA_READING_SECTION_RE.test(answer)) {
    return answer;
  }

  let isAdmin = false;
  try {
    isAdmin = await checkIsAdmin(userId);
  } catch (err) {
    logger?.warn({ err, userId }, "market-ai data reading admin check failed; skipping");
    return answer;
  }
  if (!isAdmin) return answer;

  const langCode = normalizeLangCode(lang);
  const langLabel = LANGUAGE_LABEL_BY_LANG[langCode];
  const client = input.client ?? getAnthropicClient(apiKey);
  const startedAt = Date.now();

  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        "Você acrescenta uma análise curta a uma resposta da IA de Mercado que já foi produzida e conferida pelo servidor.",
        "Use exclusivamente o conteúdo de `approved_answer` como fonte. Não use internet, busca, conhecimento externo ou fatos lembrados.",
        "A resposta aprovada será exibida sem alterações; produza somente um parágrafo curto de interpretação.",
        "Pode apontar ordem, liderança ou concentração visível e calcular diferença em pontos percentuais entre percentuais exibidos; não invente causas, previsões ou recomendações.",
        "Não introduza nomes, países, datas, métricas ou unidades ausentes. Qualquer diferença numérica calculada precisa resultar diretamente dos percentuais da resposta aprovada.",
        "Não deixe a análise vazia quando a resposta trouxer vários itens, uma ordenação ou uma comparação direta.",
        "Devolva análise vazia somente para pergunta de esclarecimento, ausência de dados ou quando a resposta aprovada não sustentar nenhuma leitura adicional.",
        `Escreva em ${langLabel}, com tom natural, claro e conciso, em no máximo duas frases.`,
        "Não escreva um título como 'Leitura dos dados' dentro de `analysis`; a interface acrescentará o título.",
        'Retorne somente JSON válido no formato {"analysis":"texto ou string vazia"}.',
      ].join(" "),
      messages: [{
        role: "user",
        content: JSON.stringify({
          question,
          approved_answer: body,
        }),
      }],
    });

    const responseText = response.content
      .filter((block): block is { type: "text"; text: string } => block.type === "text" && typeof block.text === "string")
      .map(block => block.text)
      .join("\n")
      .trim();
    const jsonText = responseText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "");
    const parsed = JSON.parse(jsonText) as { analysis?: unknown };
    if (typeof parsed.analysis !== "string") {
      logger?.warn({ latencyMs: Date.now() - startedAt }, "market-ai data reading returned non-string analysis");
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
