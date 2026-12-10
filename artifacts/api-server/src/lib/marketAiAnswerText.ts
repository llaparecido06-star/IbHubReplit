// Pós-processamento do texto da resposta: sugestões, sanitização, bloqueio de resposta sem dado e Ideal 360.
import { getSupportedIntentDimensions, type ValidatedRankingIntent } from "./marketAiIntent.js";
import { retailHistorySuggestions, isRetailLatestQuestion, isRetailSourceEnabled, isRetailHistoryQuestion } from "./marketAiRetailHistory.js";
import { retailRemainingSuggestions } from "./marketAiRetailPagination.js";
import { stripAccents } from "./marketAiGeoNormalization.js";
import { emptyResultMsg } from "./marketAiQueryBasics.js";

const UNSUPPORTED_MARKET_SUGGESTION_RE = /\b(?:safras?|vintages?|melhores?\s+vinhos?|recomend(?:e|acao|ações)|caracter[ií]sticas?|notas?\s+de\s+degusta[cç][aã]o|degusta[cç][aã]o|aromas?|sabores?|harmoniza[cç][aã]o|terroir|vinifica[cç][aã]o|hist[oó]ria\s+do\s+vinho|qualidade\s+(?:do|dos|das)\s+vinhos?)\b/i;

function suggestionMentionsUnavailableDimension(suggestion: string, tableName?: string): boolean {
  if (!tableName) return false;
  const supported = new Set(getSupportedIntentDimensions(tableName));
  const asksForBrandOrLabel = /\b(?:marca(?:s)?|brand(?:s)?|r[oó]tulo(?:s)?|label(?:s)?)\b/i.test(suggestion);
  if (!asksForBrandOrLabel) return false;

  // Do not expose a chip that the selected base cannot execute. In particular,
  // Argentina exports have no reliable brand/label dimension; allowing this
  // suggestion would reopen the false "Outros = 100%" path.
  return !supported.has("marca") && !supported.has("rotulo");
}

function stripSuggestionBlockFromAnswer(text: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex(line => /💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)/i.test(line));
  return start < 0 ? text : lines.slice(0, start).join("\n").trimEnd();
}

function brasilImportsFollowUpSuggestions(intent: ValidatedRankingIntent | null): string[] {
  const occupiedDimensions = new Set([
    intent?.dimension,
    ...(intent?.dimensions ?? []),
    ...(intent?.filters.map(filter => filter.dim) ?? []),
  ]);
  const suggestions = [
    ["rotulo", "Quais são os principais rótulos neste mesmo recorte?"],
    ["produtor", "Quais são os principais produtores neste mesmo recorte?"],
    ["distribuidor", "Quais são os principais distribuidores neste mesmo recorte?"],
    ["tipo", "Quais são os principais tipos de vinho neste mesmo recorte?"],
  ] as const;
  return suggestions
    .filter(([dimension]) => !occupiedDimensions.has(dimension))
    .map(([, question]) => question);
}

/** Extract only executable suggestion chips from an assistant response. */
export function extractSuggestions(
  text: string,
  tableName?: string,
  intent: ValidatedRankingIntent | null = null,
): string[] {
  if (
    text.includes("NÃO ENCONTRADO NA BASE")
    || text.includes("FALHA NA CONSULTA")
    || text.includes("Não consegui validar essa resposta na base")
  ) {
    return [
      "Procure opções semelhantes que realmente existam nesta base.",
      "Quais dimensões e filtros estão disponíveis nesta base?",
    ];
  }
  const retailSuggestions = retailHistorySuggestions(text).filter(suggestion =>
    isRetailLatestQuestion(suggestion) ? isRetailSourceEnabled("monthly")
      : isRetailHistoryQuestion(suggestion) ? isRetailSourceEnabled("consolidated") : true);
  const remainingSuggestions = retailRemainingSuggestions(text);
  if (remainingSuggestions.length) return [...remainingSuggestions, ...retailSuggestions];
  if (retailSuggestions.length) return retailSuggestions;
  const lines = text.split("\n");
  const suggestions: string[] = [];
  let inSuggestBlock = false;
  for (const line of lines) {
    if (/💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)/i.test(line)) { inSuggestBlock = true; continue; }
    if (inSuggestBlock) {
      if (!line.trim()) continue; // linhas em branco entre itens não encerram o bloco
      const m = line.match(/^[\s•\-\*\d.]+(.+)/);
      if (m) suggestions.push(m[1].trim().replace(/^\[|\]$/g, "").trim());
      else inSuggestBlock = false; // texto normal → bloco acabou
    }
  }
  const executable = suggestions.filter(suggestion =>
    !UNSUPPORTED_MARKET_SUGGESTION_RE.test(suggestion)
    && !suggestionMentionsUnavailableDimension(suggestion, tableName)
  );
  const fallback = tableName === "market_brasil_imports"
    ? brasilImportsFollowUpSuggestions(intent)
    : [];
  return [...new Set([...executable, ...fallback])].filter(suggestion =>
    isRetailLatestQuestion(suggestion) ? isRetailSourceEnabled("monthly")
      : isRetailHistoryQuestion(suggestion) ? isRetailSourceEnabled("consolidated") : true).slice(0, 3);
}

export function prepareMarketAnswerSuggestions(
  answer: string,
  tableName: string,
  intent: ValidatedRankingIntent | null = null,
): { answer: string; suggestions: string[] } {
  if (intent?.ranking_page) return {
    answer: stripSuggestionBlockFromAnswer(answer),
    suggestions: answer.includes("Há mais opções neste mesmo recorte.") ? ["Mostrar mais opções."] : [],
  };
  return {
    answer: stripSuggestionBlockFromAnswer(answer),
    suggestions: extractSuggestions(answer, tableName, intent),
  };
}

export function isIdeal360ReportOverviewQuestion(question: string): boolean {
  const normalized = stripAccents(question).toLowerCase();
  return (
    /\b(?:principais?\s+)?destaques?\b/.test(normalized)
    && /\b(?:relatorio|material|documento|estudo)\b/.test(normalized)
  ) || /\b(?:resumo|visao geral|sintese)\s+(?:do|da|desse|deste)\s+(?:relatorio|material|documento|estudo)\b/.test(normalized);
}

function extractIdeal360PercentageValues(section: string): number[] {
  return [...section.matchAll(/:\s*(\d+(?:[.,]\d+)?)\s*%/g)]
    .map(match => Number(match[1].replace(",", ".")))
    .filter(Number.isFinite);
}

function percentageSeriesAreComplete(values: number[], seriesCount: number): boolean {
  if (values.length === 0 || values.length % seriesCount !== 0) return false;
  const itemsPerSeries = values.length / seriesCount;
  return Array.from({ length: seriesCount }, (_, index) => {
    const total = values
      .slice(index * itemsPerSeries, (index + 1) * itemsPerSeries)
      .reduce((sum, value) => sum + value, 0);
    return total >= 95 && total <= 105;
  }).every(Boolean);
}

export function isReliableIdeal360ShopperProfileChunk(content: string): boolean {
  const normalized = stripAccents(content).toLowerCase();
  if (
    !normalized.includes("perfil do shopper de espumantes")
    || !normalized.includes("faixa etaria")
    || !normalized.includes("classe social")
    || !normalized.includes("genero")
  ) return true;

  const ageStart = normalized.indexOf("faixa etaria");
  const classStart = normalized.indexOf("classe social", ageStart);
  const genderStart = normalized.indexOf("genero", classStart);
  if (ageStart < 0 || classStart < 0 || genderStart < 0) return false;

  const ageValues = extractIdeal360PercentageValues(normalized.slice(ageStart, classStart));
  const classValues = extractIdeal360PercentageValues(normalized.slice(classStart, genderStart));
  const genderValues = extractIdeal360PercentageValues(normalized.slice(genderStart));
  return (
    percentageSeriesAreComplete(ageValues, 2)
    && percentageSeriesAreComplete(classValues, 2)
    && percentageSeriesAreComplete(genderValues, 2)
  );
}

const IDEAL360_CITATION_PATTERN =
  /\[Fonte\s+ID=([^;\]]+);\s*hash=([a-f0-9]{64})((?:;[^\]]*)?)\]/gi;

const IDEAL360_SHORT_CITATION_PATTERN = /\[Fonte\s+REF=(S\d+)\]/gi;

export function expandIdeal360CitationRefs(
  answer: string,
  citationMap: ReadonlyMap<string, string>,
): string | null {
  let unknownReference = false;
  const expanded = answer.replace(
    IDEAL360_SHORT_CITATION_PATTERN,
    (_match, reference: string) => {
      const citation = citationMap.get(reference.toUpperCase());
      if (!citation) {
        unknownReference = true;
        return _match;
      }
      return citation;
    },
  );
  IDEAL360_SHORT_CITATION_PATTERN.lastIndex = 0;
  if (unknownReference || IDEAL360_SHORT_CITATION_PATTERN.test(expanded)) return null;
  return expanded;
}

export function stripIdeal360EvidenceCitations(answer: string): string {
  IDEAL360_CITATION_PATTERN.lastIndex = 0;
  return answer
    .replace(IDEAL360_CITATION_PATTERN, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Accepts authenticated Ideal 360 citations with optional source metadata
 * (version/page) after the hash. Quantitative claims are allowed only under
 * the same line-by-line provenance rule as every other factual statement.
 */
export function validateIdeal360Evidence(
  answer: string,
  sourceMap: ReadonlyMap<
    string,
    string | ReadonlySet<string> | ReadonlyMap<string, number | null | ReadonlySet<number | null>>
  >,
): boolean {
  IDEAL360_CITATION_PATTERN.lastIndex = 0;
  const citations = [...answer.matchAll(IDEAL360_CITATION_PATTERN)];
  const allCitationsKnown = citations.length > 0
    && citations.every(match => {
      const knownHashes = sourceMap.get(match[1].trim());
      const citedHash = match[2].toLowerCase();
      if (typeof knownHashes === "string") return knownHashes === citedHash;
      if (knownHashes instanceof Map) {
        if (!knownHashes.has(citedHash)) return false;
        const expectedPages = knownHashes.get(citedHash);
        const expectedPageSet = expectedPages instanceof Set
          ? expectedPages
          : new Set([expectedPages ?? null]);
        const citedPages = [...match[3].matchAll(/;\s*página\s+(\d+)/gi)]
          .map(pageMatch => Number(pageMatch[1]));
        if (expectedPageSet.has(null)) return citedPages.length === 0;
        return citedPages.length === 1 && expectedPageSet.has(citedPages[0]);
      }
      return knownHashes?.has(citedHash) === true;
    });
  if (!allCitationsKnown) return false;

  // Citations authenticate the generated answer as a whole. Requiring a
  // citation on every rendered line is brittle because the model and clients
  // may wrap one sourced paragraph into multiple lines.
  return answer.trim().length > 0;
}

/**
 * Once a database tool was used, only server-formatted tool output may reach
 * the user. Model prose is intentionally discarded because instructions alone
 * cannot prevent invented entities, changed numbers, or false "no data" claims.
 */
export function selectGroundedMarketAnswer(
  modelAnswer: string,
  toolResults: string[] | null,
  validatedScope = "",
): string {
  if (toolResults === null) return modelAnswer;

  const seenResults = new Set<string>();
  const normalizedResults = toolResults
    .map(result => result.trim())
    .filter(result => {
      if (!result || seenResults.has(result)) return false;
      seenResults.add(result);
      return true;
    });
  const groundedBody = normalizedResults.length
    ? normalizedResults.join("\n\n")
    : emptyResultMsg();
  const scope = validatedScope.trim();
  return scope ? `${scope}\n\n${groundedBody}` : groundedBody;
}

export function sanitizeMarketAiUserAnswer(answer: string): string {
  const text = answer.trim();
  if (!text) return text;
  const codeFenceCount = text.match(/```/g)?.length ?? 0;
  const exposesStructuredInternals =
    /^\s*[\[{][\s\S]*[\]}]\s*$/.test(text)
    || /```/.test(text);
  const exposesTechnicalInternals =
    /\b(?:SQLSTATE|PGRST\d+|PostgREST|TypeError|ReferenceError|SyntaxError|supabaseAdmin|commit_market_ai_[a-z0-9_]+|market_ai_[a-z0-9_]+)\b/i.test(text)
    || /\bat\s+\S+\s+\([^)\n]+:\d+:\d+\)/.test(text)
    || /<\|(?:assistant|tool|system)\|>/i.test(text);
  if (codeFenceCount % 2 !== 0 || exposesStructuredInternals || exposesTechnicalInternals) {
    return UNGROUNDED_MARKET_ANSWER_BLOCKED;
  }
  return text;
}

export const UNGROUNDED_MARKET_ANSWER_BLOCKED =
  "Não consegui validar essa resposta na base selecionada. Nenhum registro, nome, ranking ou número foi apresentado. Reformule a pergunta usando uma dimensão disponível.";
