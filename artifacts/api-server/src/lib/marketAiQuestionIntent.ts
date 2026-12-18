// Heurísticas determinísticas que leem a pergunta e montam ou ajustam a intenção da consulta.
import { stripAccents, GEO_NAMES } from "./marketAiGeoNormalization.js";
import { type RawMarketQueryIntent, inferBrasilImportsExcludedOriginFilter, extractBrasilImportsDistributorNames, type ValidatedRankingIntent, extractRequestedUsdPriceRange, normalizeBrasilImportsTypeFilterValue, normalizeIntentDimensionForRpc, normalizeMarketQuestionTypos, buildValidatedToolArgs } from "./marketAiIntent.js";
import OpenAI from "openai";
import { requestedCommercialDimension, requestedLabelDimension } from "./marketAiRequestedAnswer.js";
import { DEDICATED_IMPORT_MARKET_ALIASES } from "./marketAiPrompts.js";
import { getTradePriceInfo, toSlug } from "./marketAiRouter.js";

/** Whether a time-series request requires exact absolute source totals. */
export function requiresExactAbsoluteMetrics(args: { metric?: unknown; growth?: unknown }, sourceQuestion?: string): boolean {
  return args.metric === "value" || args.metric === "volume" || args.metric === "both"
    || Boolean(args.growth)
    || /\b(?:valor(?:es)?|fob|cif|volume(?:s)?|quantidade|quanto\s+foi\s+(?:importado|exportado)|crescimento|cresceu|crescer|caiu|aumentou|diminuiu|ano\s+a\s+ano|yoy|year[-\s]?over[-\s]?year)\b/i.test(sourceQuestion ?? "");
}

/** Public regional evolution questions are executable exact-total series, not confidential entity lookups. */
export function isBrasilImportsPublicAggregateEvolutionQuestion(question: string): boolean {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return (/\b(?:regiao|doc|italia|franca|portugal|espanha|alemanha|espumantes?|champanhas?|categoria\s+ncm)\b/.test(normalized)
      || /\b(?:evolucao|crescimento|variacao|tendencia)\s+(?:do|de)\s+mercado\b/.test(normalized))
    && /\b(?:evolucao|evoluiu|crescimento|cresceu|crescer|tendencia|variacao|ano\s+a\s+ano)\b/.test(normalized);
}

/** Extracts the inclusive year range explicitly written by the user. */
export function extractEvolutionYearRangeFromQuestion(
  question: string,
): { anoInicio: number; anoFim: number } | null {
  const years = [...question.matchAll(/\b(20\d{2})\b/g)]
    .map(match => Number(match[1]))
    .filter(year => Number.isInteger(year));
  if (!years.length) return null;
  return { anoInicio: Math.min(...years), anoFim: Math.max(...years) };
}

/** Defaults a generic growth request to both source metrics instead of blocking it. */
export function inferPublicAggregateEvolutionMetric(
  question: string,
): "value" | "volume" | "both" {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const wantsVolume = /\b(?:volume|quantidade|c9l|cx9l)\b/.test(normalized);
  const wantsValue = /\b(?:valor|fob|faturamento)\b/.test(normalized);
  if (wantsValue && !wantsVolume) return "value";
  if (wantsVolume && !wantsValue) return "volume";
  return "both";
}

/**
 * Default for evolution questions without an explicit period: use the latest
 * three years available in the selected base. An explicit start year means one
 * year; an explicit end year gets the two preceding years for context.
 */
export function resolveDefaultEvolutionYearRange(
  rawStart: unknown,
  rawEnd: unknown,
  latestAvailableYear: number | null,
  currentYear = new Date().getFullYear(),
): { anoIni: number; anoFim: number } {
  const parseYear = (value: unknown): number | null => {
    if (value == null || value === "") return null;
    const year = Number(value);
    return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
  };
  let anoIni = parseYear(rawStart);
  let anoFim = parseYear(rawEnd);
  if (anoIni == null && anoFim == null) {
    anoFim = latestAvailableYear ?? currentYear;
    anoIni = anoFim - 2;
  } else if (anoIni == null) {
    anoIni = anoFim! - 2;
  } else if (anoFim == null) {
    anoFim = anoIni;
  }
  // The branches above always resolve both bounds.
  if (anoIni == null || anoFim == null) {
    throw new Error("Could not resolve evolution year range");
  }
  if (anoFim - anoIni > 7) anoIni = anoFim - 7;
  return { anoIni, anoFim };
}

export function requestedRankingLimit(
  question: string | undefined,
  fallback: unknown,
  maxLimit = 50,
): number {
  const explicit = question?.match(
    /\b(?:top\s*)?(\d{1,3})\s+(?:principais?\s+|maiores?\s+)?(?:produtores?|exportadores?|importadores?|distribuidores?|empresas?|marcas?|r[oó]tulos?|vinhos?|pa[ií]ses?|regi[oõ]es?|docs?|tipos?|uvas?)\b/i,
  )?.[1];
  const parsedFallback = Number(fallback);
  const value = explicit == null
    ? Number.isInteger(parsedFallback) && parsedFallback > 0 ? parsedFallback : 15
    : Number(explicit);
  return Math.min(Math.max(Number.isInteger(value) && value > 0 ? value : 15, 1), maxLimit);
}

export function applyBrasilImportsOriginExclusion(
  params: Record<string, unknown>,
  args: Record<string, unknown>,
  tableName: string,
): void {
  if (tableName !== "market_brasil_imports") return;
  if (!["distribuidor", "importador"].includes(String(args.dimension ?? ""))) return;
  const exclusions = args.exclude_filters;
  if (!Array.isArray(exclusions) || exclusions.length !== 1) return;
  const filter = exclusions[0] as { dim?: unknown; val?: unknown } | null;
  if (filter?.dim !== "pais_origem" || typeof filter.val !== "string") return;
  if (stripAccents(filter.val).trim().toUpperCase() === "CHILE") {
    params.p_exclude_origin = "CHILE";
  }
}

export function hasExplicitRankingLimit(question: string | undefined): boolean {
  return /\b(?:top\s*)?\d{1,2}\s+(?:principais?\s+|maiores?\s+)?(?:produtores?|exportadores?|importadores?|distribuidores?|empresas?|marcas?|r[oó]tulos?|vinhos?|pa[ií]ses?|regi[oõ]es?|docs?|tipos?|uvas?)\b/i
    .test(String(question ?? ""));
}

export const MAX_ROLLING_MONTHS = 120;

export function getBrasilImportsRollingMonths(question: string | undefined): number | null {
  const normalized = String(question ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\bano\s+movel\b/.test(normalized)) return 12;
  const writtenNumbers: Record<string, number> = {
    um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
    sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  };
  const match = normalized.match(
    /\b(?:ultimos?|last|derniers?|ultimi?)\s+(?:de\s+)?(\d{1,3}|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s+(?:meses?|months?|mois|mesi)\b/,
  );
  if (!match) return null;
  const months = Number.isFinite(Number(match[1]))
    ? Number(match[1])
    : writtenNumbers[match[1]];
  return Number.isInteger(months) && months >= 1 && months <= MAX_ROLLING_MONTHS
    ? months
    : null;
}

export function isBrasilImportsRollingYearQuestion(question: string | undefined): boolean {
  return getBrasilImportsRollingMonths(question) != null;
}

export function inferBrasilImportsPositionEntity(question: string): string | null {
  const namedBordeauxRank = question.match(
    /\b(?:qual\s+(?:[eé]\s+)?o\s+ranking|em\s+que\s+posi[cç][aã]o)\s+d[oa]\s+(.+?)\s+nos?\s+vinhos?\s+de\s+bordeaux\b/i,
  );
  if (namedBordeauxRank) return namedBordeauxRank[1].trim();
  if (!/\bposi[cç][aã]o\b/i.test(question)) return null;
  const match = question.match(
    /\bposi[cç][aã]o\s+(?:de|do|da|dos|das)?\s*[\"“']?(.+?)[\"”']?\s*[?.!]*$/i,
  );
  const entity = match?.[1]?.trim().replace(/^[\"“']|[\"”']$/g, "").trim();
  return entity && entity.length >= 2 ? entity : null;
}

function normalizedEntityName(value: string): string {
  return stripAccents(value).toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function entityNameEditDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex++) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex++) {
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[right.length];
}

/** Resolves a position lookup only against entities that actually exist in the queried ranking. */
export function findBrasilImportsRankedEntityMatch(
  rankedNames: string[],
  requestedName: string,
): { index: number; name: string; approximate: boolean } | null {
  const target = normalizedEntityName(requestedName);
  if (!target) return null;
  const normalizedRows = rankedNames.map((name, index) => ({
    index,
    name,
    normalized: normalizedEntityName(name),
  }));
  const exact = normalizedRows.find(row => row.normalized === target)
    ?? normalizedRows.find(row => row.normalized.includes(target) || target.includes(row.normalized));
  if (exact) return { index: exact.index, name: exact.name, approximate: false };
  if (target.length < 6) return null;

  const threshold = Math.max(2, Math.floor(target.length * 0.15));
  const candidates = normalizedRows
    .map(row => ({ ...row, distance: entityNameEditDistance(row.normalized, target) }))
    .filter(row => row.distance <= threshold)
    .sort((left, right) => left.distance - right.distance || left.index - right.index);
  if (!candidates.length || candidates[1]?.distance === candidates[0].distance) return null;
  return {
    index: candidates[0].index,
    name: candidates[0].name,
    approximate: true,
  };
}

/** Adds a country explicitly written in a deterministic Brasil Imports query. */
export function attachExplicitBrasilImportsCountryFilter(
  intent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const normalizedQuestion = ` ${stripAccents(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const excludedOrigin = inferBrasilImportsExcludedOriginFilter(question);
  if (excludedOrigin && ["distribuidor", "importador"].includes(String(intent.dimension ?? ""))) {
    return {
      ...intent,
      filters: (intent.filters ?? []).filter(filter => filter.dim !== "pais_origem"),
      exclude_filters: [excludedOrigin],
      remove_filter_dimensions: [
        ...new Set([...(intent.remove_filter_dimensions ?? []), "pais_origem"]),
      ],
    };
  }
  const commercialEntityValues = (intent.filters ?? [])
    .filter(filter => ["rotulo", "marca", "produtor", "distribuidor", "importador"].includes(filter.dim))
    .map(filter => ` ${stripAccents(filter.val).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `);
  const mentionsBrasilAsDestination =
    /\b(?:no|para\s+o|ao|pelo)\s+brasil\b/.test(normalizedQuestion)
    && !/\b(?:origem|procedencia)\s+(?:do|de\s+)?brasil\b/.test(normalizedQuestion)
    && !/\b(?:vinhos?|produtos?)\s+(?:do|de)\s+brasil\b/.test(normalizedQuestion)
    && !/\bbrasileir[oa]s?\b/.test(normalizedQuestion)
    && !/\bproduzid[oa]s?\s+no\s+brasil\b/.test(normalizedQuestion);
  const filters = (intent.filters ?? []).filter(filter =>
    !(mentionsBrasilAsDestination
      && filter.dim === "pais_origem"
      && stripAccents(filter.val).toUpperCase() === "BRASIL"),
  );
  const sanitizedIntent = filters.length === (intent.filters ?? []).length
    ? intent
    : { ...intent, filters };
  if (filters.some(filter => filter.dim === "pais_origem")) return sanitizedIntent;
  const country = GEO_NAMES.find(geo => geo.aliases.some(alias => {
    const normalizedAlias = stripAccents(alias).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return normalizedAlias
      && normalizedQuestion.includes(` ${normalizedAlias} `)
      && !commercialEntityValues.some(entity => entity.includes(` ${normalizedAlias} `));
  }) && !(mentionsBrasilAsDestination && geo.pt === "BRASIL"));
  if (!country) return sanitizedIntent;
  return {
    ...sanitizedIntent,
    filters: [...filters, { dim: "pais_origem", val: country.pt }],
  };
}

/**
 * Builds a server-owned intent for a named origin country's direct metric or
 * evolution. These constraints must not depend on the model preserving them.
 */
export function inferBrasilImportsCountryMetricIntent(
  question: string,
): RawMarketQueryIntent | null {
  const normalized = stripAccents(question).toLowerCase();
  const asksEvolution = /\b(?:evolu[cç][aã]o|evoluiu|crescimento|cresceu|varia[cç][aã]o|tend[eê]ncia|entre\s+20\d{2}|20\d{2}\s*[x×-]\s*20\d{2})\b/i.test(question);
  const asksDirectMetric = /\b(?:qual(?: foi| é)?|quanto)\b[\s\S]{0,80}\b(?:valor|fob|volume|c9l|quantidade)\b/i.test(question);
  const asksAveragePrice = /\b(?:pre[cç]o\s+m[eé]dio|m[eé]dia\s+de\s+pre[cç]o|usd\s*\/?\s*c9l|us\$\s*\/?\s*c9l)\b/i.test(question);
  if (!asksEvolution && !asksAveragePrice && !asksDirectMetric) return null;

  const withCountry = attachExplicitBrasilImportsCountryFilter({
    action: "ranking",
    dimension: "pais_origem",
    dimensions: ["pais_origem"],
    filters: [],
    rank_by: /\b(?:volume|c9l|cx9l|caixas?)\b/.test(normalized) ? "volume" : "value",
    top_n: 1,
  }, question);
  const countryFilter = withCountry.filters?.find(filter => filter.dim === "pais_origem");
  if (!countryFilter) return null;

  const years = [...new Set(
    [...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])),
  )].sort((left, right) => left - right);
  const asksValue = /\b(?:valor|fob|faturamento)\b/.test(normalized);
  const asksVolume = /\b(?:volume|c9l|cx9l|caixas?)\b/.test(normalized);
  return {
    ...withCountry,
    filters: [countryFilter],
    ano: years.length === 1 ? years[0] : undefined,
    ano_inicio: years.length > 1 ? years[0] : asksEvolution ? 2024 : undefined,
    ano_fim: years.length > 1 ? years[years.length - 1] : asksEvolution ? 2026 : undefined,
    comparison_years: years.length > 1 ? years : undefined,
    rank_metrics: asksValue && asksVolume || (asksEvolution && !asksValue && !asksVolume)
      ? ["value", "volume"] : undefined,
    // Country evolution remains one public aggregate across several periods.
    // This also prevents the country filter from being rejected as circular.
    single_value: asksAveragePrice || asksDirectMetric || asksEvolution,
    metric: asksEvolution
      ? asksValue && asksVolume || (!asksValue && !asksVolume)
        ? "both"
        : asksVolume
          ? "volume"
          : "value"
      : "value",
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    clear_filters: true,
    clear_period: true,
  };
}

export function removeCountryFiltersDerivedFromCommercialNames(
  intent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const normalizedQuestion = stripAccents(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const commercialEntityValues = (intent.filters ?? [])
    .filter(filter => ["rotulo", "marca", "produtor", "distribuidor", "importador"].includes(filter.dim))
    .map(filter => stripAccents(filter.val).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim())
    .filter(Boolean);
  if (!commercialEntityValues.length) return intent;

  const filters = (intent.filters ?? []).filter(filter => {
    if (filter.dim !== "pais_origem") return true;
    const country = stripAccents(filter.val).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!country || !commercialEntityValues.some(entity => ` ${entity} `.includes(` ${country} `))) {
      return true;
    }
    const escapedCountry = country.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const explicitOrigin = new RegExp(
      `(?:origem|procedencia)\\s+(?:do|da|de\\s+)?${escapedCountry}\\b|(?:vinhos?|produtos?)\\s+(?:do|da|de)\\s+${escapedCountry}\\b|produzid[oa]s?\\s+(?:no|na|em)\\s+${escapedCountry}\\b`,
    ).test(normalizedQuestion);
    const explicitNationality = country === "brasil" && /\bbrasileir[oa]s?\b/.test(normalizedQuestion);
    return explicitOrigin || explicitNationality;
  });
  return filters.length === (intent.filters ?? []).length ? intent : { ...intent, filters };
}

/** Adds an explicit country adjective/name to free-form tool calls as well. */
export function attachExplicitBrasilImportsCountryToToolArgs(
  toolArgs: Record<string, any>,
  question: string,
): Record<string, any> {
  const existingFilters: Array<{ dim: string; val: string }> = Array.isArray(toolArgs.filters)
    ? toolArgs.filters.map((filter: any) => ({ dim: String(filter.dim ?? ""), val: String(filter.val ?? "") }))
    : [];
  const legacyDim = String(toolArgs.filter_dim ?? toolArgs.p_filter1_dim ?? "").trim();
  const legacyVal = String(toolArgs.filter_val ?? toolArgs.p_filter1_val ?? "").trim();
  if (
    legacyDim
    && legacyVal
    && !existingFilters.some(filter =>
      filter.dim.toLocaleLowerCase() === legacyDim.toLocaleLowerCase()
      && filter.val.toLocaleLowerCase() === legacyVal.toLocaleLowerCase()
    )
  ) {
    existingFilters.push({ dim: legacyDim, val: legacyVal });
  }
  const repaired = attachExplicitBrasilImportsCountryFilter(
    { action: "ranking", filters: existingFilters },
    question,
  );
  const repairedFilters = repaired.filters ?? existingFilters;
  const originalFilters = Array.isArray(toolArgs.filters) ? toolArgs.filters : [];
  if (
    repairedFilters.length === originalFilters.length
    && repairedFilters.every((filter, index) =>
      filter.dim === originalFilters[index]?.dim && filter.val === originalFilters[index]?.val
    )
  ) {
    return toolArgs;
  }
  return { ...toolArgs, filters: repairedFilters };
}

/**
 * Resumes a confidential absolute-metric request when the user accepts the
 * offered percentage rankings. The original question remains the source of
 * truth for country, year, and every distributor name.
 */
export function inferBrasilImportsConfidentialRankingFollowUp(
  question: string,
  history: OpenAI.Chat.ChatCompletionMessageParam[],
): RawMarketQueryIntent | null {
  const normalized = stripAccents(question).toLowerCase();
  const asksForRanking = /\branking\b/.test(normalized);
  const recentUserText = history
    .filter(message => message.role === "user" && typeof message.content === "string")
    .slice(-2)
    .map(message => String(message.content))
    .join(" ");
  const metricText = `${recentUserText} ${question}`;
  const wantsValue = /\b(?:valor|faturamento|fob)\b/i.test(metricText);
  const wantsVolume = /\b(?:volume|c9l|cx9l)\b/i.test(metricText);
  if (!asksForRanking || (!wantsValue && !wantsVolume)) return null;

  let confidentialAssistantIndex = -1;
  for (let index = history.length - 1; index >= 0; index--) {
    const message = history[index];
    if (
      message.role === "assistant"
      && typeof message.content === "string"
      && /totais absolutos de volume c9l e faturamento fob.*confidenciais/i.test(
        stripAccents(String(message.content)).toLowerCase(),
      )
    ) {
      confidentialAssistantIndex = index;
      break;
    }
  }
  if (confidentialAssistantIndex < 0) return null;

  const originalQuestion = history
    .slice(0, confidentialAssistantIndex)
    .reverse()
    .find(message => message.role === "user" && typeof message.content === "string")
    ?.content;
  if (typeof originalQuestion !== "string") return null;
  const distributors = extractBrasilImportsDistributorNames(originalQuestion);
  if (distributors.length < 2) return null;

  const originalNormalized = stripAccents(originalQuestion).toLowerCase();
  const countryFilter = /\bchilen(?:o|a|os|as)\b/.test(originalNormalized)
    ? [{ dim: "pais_origem", val: "CHILE" }]
    : [];
  const year = Number(originalQuestion.match(/\b(20\d{2})\b/)?.[1]);
  const rankMetrics: Array<"value" | "volume"> = [
    ...(wantsValue ? ["value" as const] : []),
    ...(wantsVolume ? ["volume" as const] : []),
  ];

  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor"],
    filters: countryFilter,
    or_filters: distributors.map(val => ({ dim: "distribuidor", val })),
    rank_by: rankMetrics[0] ?? "value",
    rank_metrics: rankMetrics,
    ano: Number.isInteger(year) ? year : null,
    mes: null,
    mes_fim: null,
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: true,
    clear_period: false,
  };
}

/** Reinterpret the offered percentage after an absolute label volume was refused. */
export function inferBrasilImportsLabelShareAfterAbsoluteRefusal(
  question: string,
  history: OpenAI.Chat.ChatCompletionMessageParam[],
  previous: ValidatedRankingIntent | null,
): RawMarketQueryIntent | null {
  const normalize = (text: string) => stripAccents(text).toUpperCase()
    .trim().replace(/[?.!]+$/, "").trim().replace(/\s+/g, " ");
  const shareMatch = stripAccents(question).trim().match(
    /^qual\s+a\s+participacao\s+(?:em\s+)?%?\s+de\s+(.+?)\s*[?.!]*$/i,
  );
  if (!shareMatch) return null;
  const reverseIndices = [...history.keys()].reverse();
  const lastAssistantIndex = reverseIndices.find(index =>
    history[index].role === "assistant" && typeof history[index].content === "string"
  ) ?? -1;
  if (lastAssistantIndex < 0) return null;
  const lastAnswer = stripAccents(String(history[lastAssistantIndex].content));
  const refusalPattern = /totais absolutos.*confidenciais/i;
  const isCircularRetry = /essa busca mistura o nome procurado/i.test(lastAnswer);
  if (!refusalPattern.test(lastAnswer) && !isCircularRetry) return null;
  const refusalIndex = refusalPattern.test(lastAnswer)
    ? lastAssistantIndex
    : reverseIndices.find(index =>
      index < lastAssistantIndex && index >= lastAssistantIndex - 3
      && history[index].role === "assistant" && typeof history[index].content === "string"
      && refusalPattern.test(stripAccents(String(history[index].content)))
    ) ?? -1;
  if (refusalIndex < 0) return null;
  const lastQuestion = [...history.slice(0, refusalIndex)].reverse().find(message =>
    message.role === "user" && typeof message.content === "string"
  )?.content;
  if (typeof lastQuestion !== "string") return null;
  const labelMatch = stripAccents(lastQuestion).match(/\brotulo\s+(.+?)\s*[?.!]*$/i);
  if (!labelMatch || normalize(labelMatch[1]) !== normalize(shareMatch[1])) return null;

  const filters = new Map<string, { dim: string; val: string }>();
  for (const filter of previous?.filters ?? []) {
    if (["pais_origem", "descricao_ncm", "tipo"].includes(filter.dim)) filters.set(filter.dim, filter);
  }
  filters.set("rotulo", { dim: "rotulo", val: normalize(labelMatch[1]) });
  const explicitOrigin = attachExplicitBrasilImportsCountryFilter(
    { action: "ranking", filters: [filters.get("rotulo")!] },
    lastQuestion,
  ).filters?.find(filter => filter.dim === "pais_origem");
  if (explicitOrigin) filters.set("pais_origem", explicitOrigin);
  const rankBy = /\b(?:volume|c9l|cx9l)\b/i.test(lastQuestion) ? "volume" : previous?.rank_by ?? "value";
  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [...filters.values()],
    rank_by: rankBy,
    rank_metrics: [rankBy],
    single_value: true,
    direct_answer: "share",
    top_n: 1,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
    clear_period: false,
  };
}

/**
 * Converts an explicit "which wine regions" question into a validated ranking.
 * These questions request a list, rather than saying "top" or "ranking", so
 * relying on the model's free-form path can otherwise skip the data tool.
 */
export function inferBrasilImportsRegionListingIntent(question: string): RawMarketQueryIntent | null {
  const normalizedQuestion = ` ${stripAccents(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const asksForList = /\b(?:quais?|liste|listar|mostre|mostrar)\b/.test(normalizedQuestion);
  // Legacy "sub-região" wording remains a DOC alias only in Brasil Importação.
  const asksForLegacySubregions = normalizedQuestion.includes(" subregiao ")
    || normalizedQuestion.includes(" subregioes ")
    || /\bsub\s+regi(?:ao|oes)\b/.test(normalizedQuestion);
  const asksForDoc = asksForLegacySubregions
    || /\b(?:doc|docs|denominacoes?\s+de\s+origem)\b/.test(normalizedQuestion);
  const asksForRegions = asksForDoc || /\bregi(?:ao|oes)\b/.test(normalizedQuestion);
  if (!asksForList || !asksForRegions) return null;
  const dimension = asksForDoc ? "doc" : "regiao";

  const filters: Array<{ dim: string; val: string }> = [];
  if (/\beuropa\b/.test(normalizedQuestion)) {
    filters.push({ dim: "continente", val: "EUROPA" });
  } else {
    const country = GEO_NAMES.find(geo => geo.aliases.some(alias => {
      const normalizedAlias = stripAccents(alias).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      return normalizedAlias && normalizedQuestion.includes(` ${normalizedAlias} `);
    }));
    if (!country) return null;
    filters.push({ dim: "pais_origem", val: country.pt });
  }

  return {
    action: "ranking",
    dimension,
    filters,
    rank_by: "value",
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
  };
}

const BRASIL_IMPORTS_WINE_REGION_TERMS: Array<{
  pattern: RegExp;
  value: string;
  country: string;
  filterDimension: "regiao" | "doc";
}> = [
  { pattern: /\bbordeaux\b/i, value: "BORDEAUX", country: "FRANÇA", filterDimension: "regiao" },
  { pattern: /\blanguedoc\b/i, value: "LANGUEDOC", country: "FRANÇA", filterDimension: "regiao" },
  { pattern: /\bprovence\b/i, value: "PROVENCE", country: "FRANÇA", filterDimension: "regiao" },
  { pattern: /\bribera\s+del\s+duero\b/i, value: "RIBERA DEL DUERO", country: "ESPANHA", filterDimension: "regiao" },
  // The physical DOC column is broad; the detailed product description
  // distinguishes Petit Chablis from the broader Chablis appellation.
  { pattern: /\bpetit\s+chablis\b/i, value: "PETIT CHABLIS", country: "FRANÇA", filterDimension: "doc" },
  { pattern: /\bbrunello\b/i, value: "BRUNELLO", country: "ITÁLIA", filterDimension: "doc" },
  { pattern: /\bchablis\b/i, value: "CHABLIS", country: "FRANÇA", filterDimension: "doc" },
  { pattern: /\bbarolo\b/i, value: "BAROLO", country: "ITÁLIA", filterDimension: "doc" },
  { pattern: /\bchianti\b/i, value: "CHIANTI", country: "ITÁLIA", filterDimension: "doc" },
  { pattern: /\bprosecco\b/i, value: "PROSECCO", country: "ITÁLIA", filterDimension: "doc" },
  { pattern: /\bmeursault\b/i, value: "MEURSAULT", country: "FRANÇA", filterDimension: "doc" },
  { pattern: /\bbourgogne\b/i, value: "BOURGOGNE", country: "FRANÇA", filterDimension: "doc" },
];

export function extractBrasilImportsFourNamedWines(question: string): string[] {
  const list = question.match(/\b(?:destes|desses)\s+4\s+vinhos\b[^:]*:\s*(.+?)\s*[?.!]*$/i)?.[1];
  if (!list) return [];
  const names = list.split(/\s*,\s*/).map(name => name.trim()).filter(Boolean);
  return names.length === 4 && new Set(names.map(normalizedEntityName)).size === 4
    && names.every(name => name.length >= 5) ? names : [];
}

export function inferBrasilImportsFourNamedBordeauxIntent(question: string): RawMarketQueryIntent | null {
  const names = extractBrasilImportsFourNamedWines(question);
  if (names.length !== 4 || !/\branking\b/i.test(question) || !/\bbordeaux\b/i.test(question)) return null;
  const year = Number(question.match(/\b(20\d{2})\b/)?.[1]);
  const rankBy = /\b(?:volume|c9l)\b/i.test(question) ? "volume" : "value";
  return {
    action: "ranking", dimension: "rotulo", dimensions: ["rotulo"],
    named_comparison: true,
    filters: [
      { dim: "pais_origem", val: "FRANÇA" },
      { dim: "regiao", val: "BORDEAUX" },
      { dim: "descricao_ncm", val: "VINHOS" },
    ],
    or_filters: names.map(val => ({ dim: "rotulo", val })),
    rank_by: rankBy, rank_metrics: [rankBy],
    top_n: 4,
    ano: Number.isInteger(year) && year >= 2000 ? year : null,
    confidence: 1, ambiguities: [], unsupported_filters: [],
    follow_up: false, clear_filters: true, clear_period: true,
  };
}

/** Do not silently deliver a capped ranking as larger than this base supports. */
export function inferBrasilImportsOversizedBordeauxRanking(question: string): string | null {
  const requested = question.match(/\b(?:ranking\s+dos?\s+|top\s*)(\d{3,})\s+bordeaux\b/i)?.[1];
  if (!requested || Number(requested) <= 100) return null;
  return `Brasil > Importação permite no máximo 100 posições por pesquisa. Você pediu ${requested}; reformule para Top 100 ou menos. Nenhum crédito foi descontado.`;
}

export function inferBrasilImportsNamedWineAbsoluteRefusal(question: string): string | null {
  const normalized = stripAccents(question).toLowerCase();
  if (!/\b(?:volume|valor|fob)\b/.test(normalized)
    || !/\b(?:chateau|relais\s+de\s+la\s+dominique)\b/.test(normalized)
    || !/\b(?:vinicolas?|vinhos?|bordeaux)\b/.test(normalized)) return null;
  return "Totais absolutos de valor FOB e volume C9L por vinícola, produtor ou rótulo são confidenciais nesta base. Posso apresentar participações percentuais no valor ou no volume para os nomes solicitados, preservando os anos e o recorte geográfico. Nenhum dado foi consultado e nenhum crédito foi descontado.";
}

/**
 * Named European wine places map to their physical Brasil Importação region
 * column, never to `tipo` (which only holds TINTO, BRANCO and ROSE).
 */
export function inferBrasilImportsWineRegionRankingIntent(question: string): RawMarketQueryIntent | null {
  const term = BRASIL_IMPORTS_WINE_REGION_TERMS.find(candidate => candidate.pattern.test(question));
  if (!term) return null;

  const normalizedQuestion = ` ${stripAccents(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const requestsUnavailableProvenceSubdivision = term.value === "PROVENCE"
    && /\b(?:aop|aops|igp|igps|cotes?\s+de\s+provence|coteaux\s+d\s+aix\s+en\s+provence|coteaux\s+varois\s+en\s+provence)\b/.test(normalizedQuestion);
  if (requestsUnavailableProvenceSubdivision) {
    return {
      action: "clarify",
      clarification: "A base Brasil Importação registra esses vinhos somente como Região = PROVENCE; o campo DOC está vazio e não permite separar Côtes de Provence, Coteaux d’Aix-en-Provence, Coteaux Varois-en-Provence ou IGPs. Posso apresentar o ranking agregado da Região Provence, preservando o período, as entidades e a métrica solicitados, mas sem atribuir os registros a uma AOP ou IGP específica.",
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  const brasilIsExplicitOrigin = /\b(?:origem|procedencia)\s+(?:do|de\s+)?brasil\b|\b(?:vinhos?|produtos?)\s+(?:do|de)\s+brasil\b|\bproduzid[oa]s?\s+(?:no|em)\s+brasil\b/i
    .test(normalizedQuestion);
  const explicitlyNamedCountry = GEO_NAMES.find(geo => (geo.pt !== "BRASIL" || brasilIsExplicitOrigin) && geo.aliases.some(alias => {
    const normalizedAlias = stripAccents(alias).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return normalizedAlias && normalizedQuestion.includes(` ${normalizedAlias} `);
  }));
  if (
    explicitlyNamedCountry
    && stripAccents(explicitlyNamedCountry.pt).toUpperCase() !== stripAccents(term.country).toUpperCase()
  ) {
    return {
      action: "clarify",
      clarification: `${term.value} pertence à ${term.country}, não à ${explicitlyNamedCountry.pt}. Escolha uma opção: produtores de ${term.value}, ${term.country}; ou produtores da ${explicitlyNamedCountry.pt}, informando a região italiana desejada. Este esclarecimento não consome crédito.`,
      confidence: 1,
      ambiguities: ["country_region_conflict"],
      unsupported_filters: [],
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  const country = explicitlyNamedCountry ?? GEO_NAMES.find(geo => geo.pt === term.country);
  if (!country) return null;
  const dimension = /\b(?:importadores?|distribuidores?)\b/.test(normalizedQuestion)
    ? "distribuidor"
    : /\b(?:produtores?|fabricantes?|vinicolas?)\b/.test(normalizedQuestion)
      ? "produtor"
      : /\bmarcas?\b/.test(normalizedQuestion)
        ? "rotulo"
      : /\b(?:rotulos?|labels?)\b/.test(normalizedQuestion)
        ? "rotulo"
        : "rotulo";
  const explicitZonaSulDistributor = /\bimportad[oa]s?\s+pela\s+zona\s+sul\b/.test(normalizedQuestion)
    || /\b(?:supermercado|rede)\s+zona\s+sul\b/.test(normalizedQuestion)
    || /\bzona\s+sul\s+importa\b/.test(normalizedQuestion)
    || (
      /\bzona\s+sul\b/.test(normalizedQuestion)
      && /\borigem\b/.test(normalizedQuestion)
      && /\bdoc\b/.test(normalizedQuestion)
    );

  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters: [
      { dim: "pais_origem", val: country.pt },
      { dim: term.filterDimension, val: term.value },
      ...(/\bvinhos?\s+de\s+bordeaux\b/.test(normalizedQuestion) ? [{ dim: "descricao_ncm", val: "VINHOS" }] : []),
      ...(explicitZonaSulDistributor ? [{ dim: "distribuidor", val: "ZONA SUL" }] : []),
    ],
    rank_by: "value",
    top_n: 50,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    // A previous model interpretation may have persisted a named wine place in
    // `tipo` or the opposite geography column; the physical wine-place filter
    // above replaces that invalid state.
    remove_filter_dimensions: ["tipo", term.filterDimension === "regiao" ? "doc" : "regiao"],
  };
}

/** Keeps a country/region conflict open when the user replies only "sim". */
export function preservePendingCountryRegionConflict(
  previousAssistantContent: string | null | undefined,
  question: string,
): RawMarketQueryIntent | null {
  if (!previousAssistantContent || getMarketIntentConfirmationAction(question) !== "confirm") return null;
  if (!/\bpertence\s+(?:à|a)\s/i.test(previousAssistantContent) || !/\bescolha\s+uma\s+op[cç][aã]o\b/i.test(previousAssistantContent)) {
    return null;
  }
  return {
    action: "clarify",
    clarification: `${previousAssistantContent}\n\nPara continuar, escreva qual das duas opções deseja. “Sim” não identifica o país e a região.`,
    confidence: 1,
    ambiguities: ["country_region_conflict_choice_required"],
    unsupported_filters: [],
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

/** True when a named European denomination requires annual value/growth data. */
export function isBrasilImportsDenominationYearSeriesQuestion(question: string): boolean {
  // A named geography is the scope of a commercial ranking, not its output
  // dimension. "Distribuidores de Bordeaux por volume" must not become an
  // absolute annual-volume request after the user confirms that ranking.
  if (requestedCommercialDimension(question) || requestedLabelDimension(question)) return false;
  return Boolean(inferBrasilImportsWineRegionRankingIntent(question))
    && /\b(?:valor(?:\s+importado)?|volume|c9l|caixas?|por\s+ano|ano\s+a\s+ano|crescimento|cresceu|evolu[cç][aã]o|varia[cç][aã]o)\b/i.test(question);
}

/** True for a volume follow-up that refers to a prior denomination query. */
export function isBrasilImportsDenominationVolumeQuestion(question: string): boolean {
  return /\b(?:volume|caixas?|c9l|litros?)\b/i.test(question);
}

/**
 * A market-wide price evolution is a closed calculation, not a ranking. Route
 * it around the model tool loop so a missing ranking dimension can never be
 * misread as "there were no imports".
 */
export function isBrasilImportsAveragePriceAnnualSeriesQuestion(question: string): boolean {
  const asksAveragePrice = /\b(?:pre[cç]o\s+m[eé]dio|m[eé]dia\s+de\s+pre[cç]o|pre[cç]o\s+(?:do|da|de)\s+(?:r[oó]tulo|produtor|fornecedor|exportador)|(?:us\$|usd)\s*\/?\s*(?:c9l|cx9l))\b/i.test(question);
  const asksTimeSeries = /\b(?:evolu[cç][aã]o|evoluiu|ao\s+longo\s+dos\s+anos|[uú]ltimos?\s+anos?|por\s+ano|anual|ano\s+a\s+ano)\b/i.test(question);
  const asksMonthly = /\b(?:mensal(?:mente)?|por\s+m[eê]s|m[eê]s\s+a\s+m[eê]s|cada\s+m[eê]s)\b/i.test(question);
  // The closed average-price series is only valid for a price-only question.
  // A composite request that also names volume, rankings or business
  // relationships must continue through the validated multi-query executor.
  const asksCompositeAnalysis = /\bvolume\b/i.test(question)
    || /\b(?:ranking|rankings|top\s*\d*|principais|maiores)\b/i.test(question)
    || /\b(?:importadores?|distribuidores?)\b/i.test(question)
    || /\b(?:compare|comparar|compara[cç][aã]o)\b[\s\S]*\b(?:marcas?|produtores?|regi[aã]o|regi[oõ]es)\b/i.test(question);
  return asksAveragePrice && asksTimeSeries && !asksMonthly && !asksCompositeAnalysis;
}

export function getBrasilImportsUnsupportedPriceClarification(
  question: string,
  lang: string,
): { answer: string; suggestions: string[] } | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const asksPrice = /\b(?:precio|preco|price)\b/.test(normalized)
    && /\b(?:promedio|medio|average|fob)\b/.test(normalized);
  if (!asksPrice) return null;

  const asksGranReserva = /\bgran[\s-]+reserva\b/.test(normalized);
  const mentionsBottle = /\b(?:botella|garrafa|bottle)\b/.test(normalized);
  const hasExplicitBottleSize = /\b(?:\d+(?:[.,]\d+)?\s*l|\d{3,4}\s*ml)\b/.test(normalized);
  const asksUnspecifiedBottlePrice = mentionsBottle && !hasExplicitBottleSize;
  if (!asksGranReserva && !asksUnspecifiedBottlePrice) return null;

  const copy = lang === "es"
    ? {
        answer: [
          "Antes de consultar, necesito aclarar dos puntos para no ampliar la pregunta ni cobrar por una respuesta imprecisa.",
          asksGranReserva
            ? "• La base Brasil · Importación no tiene una clasificación estructurada de calidad llamada «Gran Reserva». Puedo buscar rótulos cuyo nombre contenga esas palabras, pero eso no equivale a clasificar todos los vinos Gran Reserva."
            : null,
          asksUnspecifiedBottlePrice
            ? "• El precio disponible es FOB en US$/C9L. Para filtrar por formato de botella necesito una capacidad explícita, por ejemplo 750 ml."
            : null,
          "Mantendré los filtros de vino tinto y origen Argentina. Esta aclaración no consume crédito.",
        ].filter(Boolean).join("\n"),
        suggestions: [
          "Buscar rótulos argentinos tintos cuyo nombre contenga Gran Reserva",
          "Precio FOB promedio US$/C9L de tintos argentinos en botellas de 750 ml",
          "Principales rótulos tintos de Argentina por valor FOB",
        ],
      }
    : {
        answer: [
          "Antes de consultar, preciso esclarecer dois pontos para não ampliar a pergunta nem cobrar por uma resposta imprecisa.",
          asksGranReserva
            ? "• A base Brasil · Importação não possui uma classificação estruturada de qualidade chamada “Gran Reserva”. Posso buscar rótulos cujo nome contenha essas palavras, mas isso não equivale a classificar todos os vinhos Gran Reserva."
            : null,
          asksUnspecifiedBottlePrice
            ? "• O preço disponível é FOB em US$/C9L. Para filtrar pelo formato da garrafa, preciso de uma capacidade explícita, como 750 ml."
            : null,
          "Vou preservar os filtros de vinho tinto e origem Argentina. Este esclarecimento não consome crédito.",
        ].filter(Boolean).join("\n"),
        suggestions: [
          "Buscar rótulos argentinos tintos cujo nome contenha Gran Reserva",
          "Preço FOB médio US$/C9L de tintos argentinos em garrafas de 750 ml",
          "Principais rótulos tintos da Argentina por valor FOB",
        ],
      };
  return copy;
}

export function resolveBrasilImportsReceiptIntent(
  tableName: string,
  question: string,
  exactIntent: ValidatedRankingIntent | null,
  temporalContinuationIntent: ValidatedRankingIntent | null,
): ValidatedRankingIntent | null {
  if (tableName !== "market_brasil_imports") return null;
  if (exactIntent) return exactIntent;
  if (temporalContinuationIntent) return temporalContinuationIntent;
  if (!isBrasilImportsAveragePriceAnnualSeriesQuestion(question)) return null;
  return {
    action: "ranking",
    dimension: "tipo",
    dimensions: ["tipo"],
    filters: [],
    rank_by: "value",
    top_n: 10,
  };
}

/**
 * The selected country in a dedicated import base is the fixed destination
 * market. Remove a model-generated origin equal to that market unless the user
 * explicitly describes products as originating there.
 */
export function removeImplicitDedicatedImportMarketOrigin(
  intent: RawMarketQueryIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent {
  const aliases = DEDICATED_IMPORT_MARKET_ALIASES[tableName];
  if (!aliases) return intent;
  const normalize = (value: unknown) => stripAccents(String(value ?? ""))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const normalizedQuestion = ` ${normalize(question)} `;
  const mentionedAliases = aliases.filter(alias =>
    normalizedQuestion.includes(` ${normalize(alias)} `),
  );
  if (!mentionedAliases.length) return intent;

  const explicitOrigin = mentionedAliases.some(alias => {
    const token = normalize(alias).replace(/\s+/g, "\\s+");
    return new RegExp(
      `(?:origem|procedente|procedentes|proveniente|provenientes|vindo|vindos|vinda|vindas|exportado|exportados|exportada|exportadas|fornecedor|fornecedores)\\s+(?:do|da|de|dos|das)?\\s*${token}(?:$|\\s)`
      + `|(?:vinho|vinhos|produto|produtos)\\s+${token}(?:$|\\s)`
      + `|${token}\\s+(?:de\\s+origem|como\\s+origem|fornecedor|fornecedores|exportador|exportadores)(?:$|\\s)`,
    ).test(normalizedQuestion.trim());
  });
  if (explicitOrigin) return intent;

  const isMarketCountryValue = (value: unknown) => {
    const normalizedValue = normalize(value);
    return aliases.some(alias => normalize(alias) === normalizedValue);
  };
  const isMarketOriginFilter = (filter: { dim?: unknown; val?: unknown }) =>
    normalize(filter.dim).replace(/\s+/g, "_") === "pais_origem"
    && isMarketCountryValue(filter.val);
  const filters = (intent.filters ?? []).filter(filter => !isMarketOriginFilter(filter));
  const orFilters = (intent.or_filters ?? []).filter(filter => !isMarketOriginFilter(filter));
  if (filters.length === (intent.filters ?? []).length && orFilters.length === (intent.or_filters ?? []).length) {
    return intent;
  }
  return { ...intent, filters, or_filters: orFilters };
}

export function inferBrasilImportsProducerAveragePriceEvolutionIntent(
  question: string,
): RawMarketQueryIntent | null {
  if (!isBrasilImportsAveragePriceAnnualSeriesQuestion(question)) return null;
  const producerMatch = question.match(
    /\bvinhos?\s+(?:da|do|de)\s+(.+?)(?=\s+em\s+compara[cç][aã]o\s+com\s+(?:o\s+)?mercado\b|[?.!]|$)/i,
  );
  const namedProducerMatch = question.match(
    /\bpre[cç]o(?:\s+m[eé]dio)?\s+(?:do|da|de)\s+(?:produtor|fornecedor|exportador)\s*:?\s*(.+?)(?=\s+(?:em\s+compara[cç][aã]o|evolu[cç][aã]o|nos?\s+[uú]ltimos?)\b|[?.!]|$)/i,
  );
  const labelMatch = question.match(
    /\b(?:pre[cç]o(?:\s+m[eé]dio)?\s+(?:do|da|de)\s+)?r[oó]tulo\s*:?\s*(.+?)(?=\s+(?:tinto|branco|ros[eé]|\d{3,4}\s*ml|e\s+evolu[cç][aã]o|evolu[cç][aã]o|nos?\s+[uú]ltimos?)\b|[?.!]|$)/i,
  );
  const dimension = labelMatch ? "rotulo" : "produtor";
  const entity = (labelMatch?.[1] ?? namedProducerMatch?.[1] ?? producerMatch?.[1])?.trim();
  if (!entity) return null;
  const filters: Array<{ dim: string; val: string }> = [{ dim: dimension, val: entity }];
  if (labelMatch) {
    if (/\btinto\b/i.test(question)) filters.push({ dim: "tipo", val: "TINTO" });
    else if (/\bbranco\b/i.test(question)) filters.push({ dim: "tipo", val: "BRANCO" });
    const size = question.match(/\b(\d{3,4})\s*ml\b/i);
    if (size) filters.push({ dim: "formato_garrafa", val: `${size[1]}ml` });
  }
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters,
    rank_by: "value",
    top_n: 10,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: true,
    remove_filter_dimensions: [],
  };
}

export function extractRequestedRecentYears(question: string): number | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const match = normalized.match(/(?:^|\s)(?:ultimos?|recentes?)\s+(\d{1,3})\s+anos?\b/);
  if (!match) return null;
  const count = Number(match[1]);
  return Number.isInteger(count) && count >= 1 && count <= 120 ? count : null;
}

/** Chooses the Global ranking dimension when the model omits an explicit choice. */
export function applyGlobalRankingDimensionConstraint(
  toolArgs: Record<string, unknown>,
  question?: string,
): void {
  if (!question || toolArgs.dimension) return;
  if (/\b(?:c[oó]digos?\s+hts|hts\s+code|c[oó]digo\s+tarif[aá]rio)\b/i.test(question)) {
    toolArgs.dimension = "codigo_hts";
    return;
  }
  if (/\b(?:categorias?|descri[cç][aã]o\s+hts|hts\s+categor(?:y|ia)|espumantes?|mosto|bag[-\s]?in[-\s]?box|granel)\b/i.test(question)) {
    toolArgs.dimension = "categoria_hts";
    return;
  }
  if (/\b(?:quem|quais?)\s+(?:pa[ií]ses?\s+)?(?:mais\s+)?importa(?:m|dor(?:es)?)?\b|\bmaiores?\s+importadores?\b|\bpa[ií]s(?:es)?[-\s]?base\b|\bimporta[cç][aã]o\b/i.test(question)) {
    toolArgs.dimension = "pais_base";
    return;
  }
  if (/\b(?:quem|quais?)\s+(?:pa[ií]ses?\s+)?(?:mais\s+)?exporta(?:m|dor(?:es)?)?\b|\bprincipais?\s+origens?\b|\bpa[ií]s(?:es)?\s+de\s+origem\b|\bexporta[cç][aã]o\b/i.test(question)) {
    toolArgs.dimension = "pais_origem";
  }
}

/**
 * In Brasil Importação, price means the FOB unit price in USD/C9L. Keep an
 * explicit range from the user's wording authoritative rather than relying on
 * the model to reduce it to a broad A–I segment.
 */
export function applyBrasilImportsPriceRangeConstraints(
  toolArgs: Record<string, unknown>,
  question?: string,
): void {
  const range = question ? extractRequestedUsdPriceRange(question) : null;
  if (!range) return;
  toolArgs.preco_min_usd = range.min;
  toolArgs.preco_max_usd = range.max;

  const filters = Array.isArray(toolArgs.filters)
    ? toolArgs.filters as Array<{ dim?: string; val?: string }>
    : [];
  const explicitlyRequestsLetterSegment = question
    ? /\bsegmento(?:\s+de\s+pre[çc]o)?\s+[a-i]\b/i.test(question)
    : false;
  toolArgs.filters = filters.filter(filter =>
    normalizeIntentDimensionForRpc(String(filter?.dim ?? ""), "market_brasil_imports") !== "segmento"
    || explicitlyRequestsLetterSegment,
  );
  if (
    question && /\bchile\b/i.test(question) &&
    !filters.some(filter => String(filter?.dim ?? "").toLowerCase() === "pais_origem")
  ) {
    (toolArgs.filters as Array<{ dim?: string; val?: string }>).push({ dim: "pais_origem", val: "CHILE" });
  }
}

/**
 * A short price-only edit after a ranking confirmation changes the price
 * constraint, not the ranking dimension or the wine filters already approved.
 * This deterministic path avoids asking for the dimension again or dropping
 * the previous scope when the model treats the edit as a new incomplete query.
 */
export function inferBrasilImportsPriceFilterRevisionIntent(
  question: string,
  previous: ValidatedRankingIntent | null,
): RawMarketQueryIntent | null {
  if (!previous) return null;
  const normalized = normalizeMarketQuestionTypos(question)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, "")
    .replace(/\s+/g, " ");
  const priceOnlyCorrection = /^(?:e\s+)?(?:(?:o\s+)?preco(?:\s+(?:fob|cif))?|(?:fob|cif)(?:\s*\/\s*c9l)?)?\s*(?:acima\s+de|mais\s+de|maior(?:\s+que)?|superior\s+a|a\s+partir\s+de|desde|abaixo\s+de|ate|no\s+maximo)\s*(?:us\s*\$|usd|dolares?)?\s*[\d.,]+\s*(?:us\s*\$|usd|dolares?)?(?:\s+(?:a|por|cada)\s+(?:caixas?(?:\s+(?:de\s+)?9\s*litros?)?|c9l|cx9l))?$/.test(normalized);
  const range = priceOnlyCorrection ? extractRequestedUsdPriceRange(question) : null;
  if (!range) return null;

  const explicitlyRanksByVolume = /\b(?:por|em)\s+(?:volume|c9l|cx9l)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+volume\b|\bshare\s+(?:de|do)\s+volume\b/.test(normalized);
  const rankBy = explicitlyRanksByVolume ? "volume" : "value";
  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previous.dimensions?.length ? [...previous.dimensions] : [previous.dimension],
    filters: structuredClone(previous.filters),
    or_filters: previous.or_filters ? structuredClone(previous.or_filters) : undefined,
    exclude_filters: previous.exclude_filters ? structuredClone(previous.exclude_filters) : undefined,
    rank_by: rankBy,
    rank_metrics: [rankBy],
    metric: rankBy,
    ano: previous.ano,
    ano_inicio: previous.ano_inicio,
    ano_fim: previous.ano_fim,
    mes: previous.mes,
    mes_fim: previous.mes_fim,
    rolling_months: previous.rolling_months,
    top_n: previous.top_n,
    preco_min_usd: range.min,
    preco_max_usd: range.max,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

/**
 * A complete producer ranking with a numeric price bound is executable even
 * when the interpreter mistakes "dollars per case" for an unclear unit. Keep
 * this narrow to explicit producer + colored-wine requests; other price
 * questions still go through the general interpreter.
 */
export function inferBrasilImportsExplicitPriceProducerRankingIntent(
  question: string,
): RawMarketQueryIntent | null {
  const normalized = normalizeMarketQuestionTypos(question)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
  const range = extractRequestedUsdPriceRange(question);
  const years = [...normalized.matchAll(/\b(20\d{2})\b/g)]
    .map(match => Number(match[1]));
  if (
    !range
    || years.length > 1
    || years.some(year => year < 2000 || year > 2100)
    || /\b(?:champagnes?|espumantes?)\b/.test(normalized)
    || !/\b(?:quem|quais|top|principais|maiores|ranking|liste|listar|mostre)\b/.test(normalized)
    || !/\bprodutores?\b/.test(normalized)
    || !/\bvinhos?\s+(?:tintos?|brancos?|roses?)\b/.test(normalized)
  ) return null;

  const color = normalized.match(/\b(tintos?|brancos?|roses?)\b/)?.[1];
  if (!color) return null;
  const explicitVolumeRanking = /\b(?:por|em)\s+(?:volume|c9l|cx9l)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+volume\b/.test(normalized);
  const rankBy = explicitVolumeRanking ? "volume" : "value";
  const requestedLimit = normalized.match(/\btop\s*(\d{1,3})\b|\b(\d{1,3})\s+principais\s+produtores?\b/);
  const topN = Number(requestedLimit?.[1] ?? requestedLimit?.[2] ?? 15);

  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor"],
    filters: [
      { dim: "descricao_ncm", val: "VINHOS" },
      { dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(color) },
    ],
    rank_by: rankBy,
    rank_metrics: [rankBy],
    metric: rankBy,
    top_n: Number.isInteger(topN) && topN > 0 && topN <= 100 ? topN : 15,
    ...(years.length === 1 ? { ano: years[0] } : {}),
    preco_min_usd: range.min,
    preco_max_usd: range.max,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    ...(years.length === 1 ? { clear_period: true } : {}),
  };
}

/** Applies an explicit free USD/C9L interval to any financial trade base. */
export function applyTradePriceRangeConstraints(
  toolArgs: Record<string, unknown>,
  tableName: string,
  question?: string,
): void {
  if (!getTradePriceInfo(tableName) || !question) return;
  if (tableName === "market_brasil_imports") {
    applyBrasilImportsPriceRangeConstraints(toolArgs, question);
    return;
  }
  const range = extractRequestedUsdPriceRange(question);
  if (range) {
    toolArgs.preco_min_usd = range.min;
    toolArgs.preco_max_usd = range.max;
  }
}

const GLOBAL_EVOLUTION_WORDS_RE = /\b(?:evolu[cç][aã]o|evoluiu|evoluir|crescimento|cresceu|crescer|caiu|tend[eê]ncia|tendencias?|din[aâ]mica|mudan[cç]a|mudou|aumentou|diminuiu|ganhou\s+mercado|perdeu\s+mercado|ao\s+longo\s+dos\s+anos|[úu]ltimos\s+(?:\d+\s+)?anos|comparando\s+anos|vem\s+crescendo|yoy|year[-\s]?over[-\s]?year)\b/i;

/** Global evolution words must use the annual time-series tool, not a snapshot ranking. */
export function isGlobalEvolutionQuestion(question: string): boolean {
  const normalized = normalizeMarketQuestionTypos(question)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return GLOBAL_EVOLUTION_WORDS_RE.test(normalized);
}

export function applyBrasilImportsDefaultEvolutionPeriod(
  intent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (!isGlobalEvolutionQuestion(question) || extractEvolutionYearRangeFromQuestion(question)) {
    return intent;
  }
  const recentYearCount = extractRequestedRecentYears(question);
  const anoFim = 2026;
  const anoInicio = recentYearCount
    ? Math.max(2024, anoFim - recentYearCount + 1)
    : 2024;
  return {
    ...intent,
    ano: null,
    ano_inicio: anoInicio,
    ano_fim: anoFim,
  };
}

export function resolveBrasilImportsEvolutionYearArgs(
  question: string,
  intent: Pick<ValidatedRankingIntent, "ano_inicio" | "ano_fim">,
): { ano_inicio?: number; ano_fim?: number } {
  const explicit = extractEvolutionYearRangeFromQuestion(question);
  return {
    ano_inicio: explicit?.anoInicio ?? intent.ano_inicio,
    ano_fim: explicit?.anoFim ?? intent.ano_fim,
  };
}

/** Keeps a validated Global scope in one multi-year call so growth is calculable. */
export function buildGlobalGrowthContinuationArgs(
  previous: ValidatedRankingIntent,
  previousQuestion = "",
  currentQuestion = "",
): Record<string, unknown> {
  const requestedRange = extractEvolutionYearRangeFromQuestion(currentQuestion)
    ?? extractEvolutionYearRangeFromQuestion(previousQuestion);
  return {
    ...buildValidatedToolArgs(previous, "market_global"),
    ano_inicio: requestedRange?.anoInicio ?? previous.ano ?? undefined,
    ano_fim: requestedRange?.anoFim ?? previous.ano ?? undefined,
    metric: "both",
    growth: true,
  };
}

/** Keeps a validated Brasil Importação scope in one comparable multi-year call. */
export function buildBrasilImportsGrowthContinuationArgs(
  previous: ValidatedRankingIntent,
  previousQuestion = "",
  currentQuestion = "",
): Record<string, unknown> {
  const requestedRange = extractEvolutionYearRangeFromQuestion(currentQuestion)
    ?? extractEvolutionYearRangeFromQuestion(previousQuestion);
  const defaultRange = isGlobalEvolutionQuestion(currentQuestion) && !requestedRange
    ? { anoInicio: 2024, anoFim: 2026 }
    : null;
  return {
    ...buildValidatedToolArgs(previous, "market_brasil_imports"),
    ano_inicio: requestedRange?.anoInicio ?? previous.ano_inicio ?? defaultRange?.anoInicio ?? previous.ano ?? undefined,
    ano_fim: requestedRange?.anoFim ?? previous.ano_fim ?? defaultRange?.anoFim ?? previous.ano ?? undefined,
    metric: "both",
    growth: true,
  };
}

export function materializeBrasilImportsTemporalExecutionIntent(
  previous: ValidatedRankingIntent,
  question: string,
  targetDimension: string | null = null,
  previousQuestion = "",
): ValidatedRankingIntent {
  const args = buildBrasilImportsGrowthContinuationArgs(previous, previousQuestion, question);
  const dimensions = targetDimension
    ? [targetDimension]
    : getTemporalContinuationDimensions(previous);
  return {
    ...previous,
    dimension: dimensions[0] ?? previous.dimension,
    dimensions,
    ano: undefined,
    ano_inicio: typeof args.ano_inicio === "number" ? args.ano_inicio : previous.ano_inicio,
    ano_fim: typeof args.ano_fim === "number" ? args.ano_fim : previous.ano_fim,
    comparison_years: undefined,
    metric: args.metric === "both" ? "both" : previous.metric,
  };
}

/** Runs every explicitly requested ranking dimension as its own comparable series. */
export function getTemporalContinuationDimensions(
  intent: ValidatedRankingIntent,
): string[] {
  const candidates = intent.dimensions?.length ? intent.dimensions : [intent.dimension];
  return [...new Set(candidates.filter(Boolean))];
}

export function isBrasilImportsNamedBusinessDetailEvolutionIntent(
  tableName: string,
  intent: ValidatedRankingIntent | null,
  question: string,
): boolean {
  const isProducerDetail = Boolean(intent?.filters.some(filter => filter.dim === "produtor"))
    && Boolean(intent?.dimensions?.includes("distribuidor"));
  const isDistributorDetail = Boolean(intent?.filters.some(filter => filter.dim === "distribuidor"))
    && Boolean(intent?.dimensions?.includes("produtor"));
  return tableName === "market_brasil_imports"
    && (isProducerDetail || isDistributorDetail)
    && Boolean(intent?.dimensions?.includes("rotulo"))
    && isGlobalEvolutionQuestion(question);
}

export function getMarketIntentConfirmationAction(question: string): "confirm" | "revise" | "cancel" | null {
  const normalized = toSlug(question).replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:confirmar e consultar(?: 1 credito)?|confirmar y consultar(?: 1 credito)?|confirmar|sim consultar dados|si consultar datos|sim|si)$/.test(normalized)) return "confirm";
  if (/^(?:alterar pesquisa|modificar investigacion|quero corrigir|corrigir|editar pesquisa|nao|no)$/.test(normalized)) return "revise";
  if (/^(?:cancelar|cancelar pesquisa)$/.test(normalized)) return "cancel";
  return null;
}

export function isExplicitMarketIntentConfirmationSubmission(question: string): boolean {
  const normalized = toSlug(question).replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:confirmar e consultar|confirmar y consultar)(?: 1 credito)?$/.test(normalized);
}
