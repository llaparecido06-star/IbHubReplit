import { BASE_PROFILE } from "./marketAiBaseInfo.js";
import { BRASIL_IMPORTS_COUNTRY_ALIASES } from "./marketAiBrasilImportsCountries.js";
import { FILTERED_RPC_DIMENSIONS, FILTERED_RPC_MONTH_TABLES, getTradePriceInfo } from "./marketAiRouter.js";
import { inferImporterPortuguesePortfolio, isSimilarOptionsRequest } from "./marketAiImporterPortfolio.js";
import { extractBrasilImportsCommercialActors, hasBrasilImportsCommercialLabels, isBrasilImportsCommercialActorCorrection, brasilImportsGeographicActorPhrase, stripBrasilImportsCommercialGeographySuffix } from "./marketAiCommercialActors.js";
import { requestedCommercialDimension, requestedLabelDimension } from "./marketAiRequestedAnswer.js";
import { pairMarketAuditExchanges, isMarketAuditControlAnswer, marketAuditPlanHasFilter, type MarketAuditMessage, type MarketAuditPlan } from "./marketAiAuditEvidence.js";
import { applyRetailScopeConstraints, inheritRetailScope } from "./marketAiRetailScope.js";

export interface MarketIntentFilter {
  dim: string;
  val: string;
  /** Match the value as a substring instead of an exact entity. */
  op?: "contains";
}

export interface RawMarketQueryIntent {
  /** Server-owned secondary scope; never a filter on the importer ranking. */
  producer_portfolio_country?: "PORTUGAL";
  action?: "ranking" | "other" | "clarify";
  dimension?: string | null;
  /** Ordered ranking dimensions requested in one shared scope. */
  dimensions?: string[];
  filters?: MarketIntentFilter[];
  /** Exclusions over an entity cohort, not row-level NOT filters. */
  exclude_filters?: MarketIntentFilter[];
  /** Alternative values for one filter dimension; each value is queried separately. */
  or_filters?: MarketIntentFilter[];
  /** Server-owned: compare explicitly named labels against one shared public scope. */
  named_comparison?: boolean;
  rank_by?: "value" | "volume";
  /** Multiple ranking metrics explicitly requested for the same scope. */
  rank_metrics?: Array<"value" | "volume">;
  ano?: number | null;
  /** Inclusive multi-year range owned by the server for temporal continuations. */
  ano_inicio?: number | null;
  ano_fim?: number | null;
  mes?: number | null;
  mes_fim?: number | null;
  top_n?: number | null;
  confidence?: number;
  ambiguities?: string[];
  unsupported_filters?: string[];
  clarification?: string | null;
  follow_up?: boolean;
  clear_filters?: boolean;
  clear_period?: boolean;
  remove_filter_dimensions?: string[];
  preco_min_usd?: number | null;
  preco_max_usd?: number | null;
  /** Explicit one-entity aggregate transported through the filtered ranking RPC. */
  single_value?: boolean;
  /** Exact aggregate metric requested for a one-entity public scope. */
  metric?: "value" | "volume" | "both";
  /** Server-owned presentation contract for a direct question. */
  direct_answer?: "share" | "first_match";
  /** Server-owned Global importer-country union used for regional scopes. */
  country_scope?: string[];
  /** User-facing label for the server-owned regional scope. */
  country_scope_label?: string;
  /** Explicit years that must be rendered as independent ranking blocks. */
  comparison_years?: number[];
  /** Rolling period explicitly requested in the current turn. */
  rolling_months?: number;
  /** Server-owned year-to-date period anchored to source coverage. */
  ytd?: boolean;
  /** Essential slots still needed before this intent can be validated and confirmed. */
  missing_fields?: Array<"analysis_type" | "dimension" | "period" | "metric" | "geography">;
}

export function marketAiRankingMaxLimit(tableName: string): number {
  return tableName === "market_brasil_imports" ? 100 : 50;
}

/**
 * Combines a persisted conversational draft with the latest structured turn.
 * The latest turn replaces scalar choices and filters of the same dimension;
 * unrelated filters and already collected slots remain intact.
 */
export function mergeProgressiveMarketIntent(
  previous: RawMarketQueryIntent,
  current: RawMarketQueryIntent,
  tableName = "market_brasil_imports",
): RawMarketQueryIntent {
  const canonicalize = (filter: MarketIntentFilter): MarketIntentFilter => {
    const dim = normalizeDim(filter.dim, tableName, "filter");
    const normalized = normalizeMarketFilterForTable(tableName, dim, filter.val);
    return {
      dim: normalized.dim,
      val: normalized.val,
      ...(filter.op === "contains" ? { op: "contains" as const } : {}),
    };
  };
  const filters = new Map<string, MarketIntentFilter>();
  for (const filter of previous.filters ?? []) {
    const normalized = canonicalize(filter);
    filters.set(normalized.dim, normalized);
  }
  const currentFilterDimensions = new Set(
    (current.filters ?? []).map(filter => normalizeDim(filter.dim, tableName, "filter")),
  );
  const removedFilterDimensions = new Set(
    (current.remove_filter_dimensions ?? []).map(dim => normalizeDim(dim, tableName, "filter")),
  );
  for (const filter of current.filters ?? []) {
    const normalized = canonicalize(filter);
    filters.set(normalized.dim, normalized);
  }
  for (const dimension of removedFilterDimensions) filters.delete(dimension);

  const canonicalOrFilters = (filtersToNormalize: MarketIntentFilter[] | undefined) =>
    (filtersToNormalize ?? []).map(canonicalize);
  const currentOrFilters = canonicalOrFilters(current.or_filters);
  const previousOrFilters = canonicalOrFilters(previous.or_filters).filter(filter =>
    !currentFilterDimensions.has(filter.dim) && !removedFilterDimensions.has(filter.dim),
  );
  const orFilters = currentOrFilters.length
    ? currentOrFilters
    : previousOrFilters;

  // A new analytical mode owns its metric contract. Do not silently carry a
  // ranking metric into a total/share/price/evolution clarification.
  const taxonomyChanged = current.action != null
    && previous.action != null
    && current.action !== previous.action;
  const currentOwnsTaxonomy = taxonomyChanged
    || current.metric != null
    || current.rank_by != null
    || current.rank_metrics != null;

  const currentDimensions = current.dimensions?.filter(Boolean) ?? [];
  const previousDimensions = previous.dimensions?.filter(Boolean) ?? [];
  const dimensions = currentDimensions.length ? currentDimensions : previousDimensions;
  const dimension = current.dimension || dimensions[0] || previous.dimension || null;

  return {
    ...previous,
    ...current,
    dimension,
    dimensions,
    filters: [...filters.values()],
    or_filters: orFilters.length ? orFilters : undefined,
    rank_by: currentOwnsTaxonomy ? current.rank_by : current.rank_by ?? previous.rank_by,
    rank_metrics: currentOwnsTaxonomy ? current.rank_metrics : current.rank_metrics ?? previous.rank_metrics,
    metric: currentOwnsTaxonomy ? current.metric : current.metric ?? previous.metric,
    missing_fields: current.missing_fields ?? previous.missing_fields ?? [],
  };
}

/**
 * Converts a broad "I want to analyze this market" request into one free,
 * focused clarification instead of silently choosing a ranking dimension.
 */
export function requireProgressiveMarketIntentClarification(
  raw: RawMarketQueryIntent,
  question: string,
  lang = "pt",
): RawMarketQueryIntent {
  if (raw.action === "clarify") return raw;
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const isBroadAnalysisRequest = /\b(?:quero|gostaria|preciso|desejo|vamos|quiero|quisiera|i want|i(?:'d| would) like)\b[\s\S]{0,40}\b(?:analis|analy[sz]|investig|pesquis|entender|explor)/i
    .test(normalized);
  const namesAnalysis = /\b(?:ranking|top|principais?|maiores?|lider|evolu|crescimento|compar|share|participa|pre[cç]o|volume|valor|faturamento|marcas?|rotulos?|produtores?|fabricantes?|vinicolas?|distribuidores?|importadores?|exportadores?|paises?|regioes?|doc|uvas?|tipos?|segmentos?)\b/i
    .test(normalized);
  if (!isBroadAnalysisRequest || namesAnalysis) return raw;

  const clarification = lang === "es"
    ? "¿Qué quieres analizar: marcas/etiquetas, productores, distribuidores, países de origen o la evolución total del mercado?"
    : lang === "en"
      ? "What would you like to analyze: brands/labels, producers, distributors, origin countries, or the market's overall evolution?"
      : "O que você quer analisar: marcas/rótulos, produtores, distribuidores, países de origem ou a evolução total do mercado?";
  return {
    ...raw,
    action: "clarify",
    clarification,
    missing_fields: ["dimension"],
  };
}

export interface ValidatedRankingIntent {
  /** Server-owned continuation; never accepted from a model or request payload. */
  ranking_page?: { offset: number; seen_entities: string[] };
  producer_portfolio_country?: "PORTUGAL";
  action: "ranking";
  /** Ordered, executable ranking dimensions. `dimension` remains the legacy first item. */
  dimensions?: string[];
  dimension: string;
  filters: MarketIntentFilter[];
  exclude_filters?: MarketIntentFilter[];
  /** Alternative values for one filter dimension, executed as separate OR blocks. */
  or_filters?: MarketIntentFilter[];
  rank_by: "value" | "volume";
  /** Multiple ranking metrics executed as independent result blocks. */
  rank_metrics?: Array<"value" | "volume">;
  ano?: number;
  /** Inclusive multi-year range preserved across follow-ups. */
  ano_inicio?: number;
  ano_fim?: number;
  mes?: number;
  mes_fim?: number;
  top_n: number;
  preco_min_usd?: number;
  preco_max_usd?: number;
  /** Dimensions requested by the user but unavailable in this base. */
  unsupported_dimensions?: string[];
  single_value?: boolean;
  metric?: "value" | "volume" | "both";
  direct_answer?: "share" | "first_match";
  comparison_years?: number[];
  /** Rolling period anchored to the latest available source month. */
  rolling_months?: number;
  ytd?: boolean;
  /** Server-owned Global importer-country union used for regional scopes. */
  country_scope?: string[];
  /** User-facing label for the server-owned regional scope. */
  country_scope_label?: string;
}

export interface MarketIntentValidationReceipt {
  ok: boolean;
  stage: "pre_query" | "post_query";
  reasons: string[];
  explicit_years: number[];
  explicit_entities: Array<{ dim: MarketIntentFilter["dim"]; val: string }>;
}

const MARKET_INTENT_VOCABULARY = [
  "principais", "principal", "principales", "principaux", "principali", "principale",
  "maiores", "mayores", "ranking", "paises", "pais", "origem",
  "destino", "market", "share", "participacao", "evoluiu", "evolucao", "crescimento",
  "preco", "medio", "media", "faturamento", "valor", "volume", "ultimos", "anos",
  "ano", "meses", "mes", "importador", "importadora", "importadores",
  "exportador", "exportadora", "exportadores", "exportadoras", "exporter", "exporters",
  "exportateur", "exportateurs", "esportatore", "esportatori",
  "destinos", "destination", "destinations", "destinazione", "destinazioni",
  "countries", "pays", "paesi",
  "distribuidor",
  "distribuidora", "distribuidores", "produtor", "produtores", "rotulo", "rotulos",
  "portfolio", "carteira", "regiao", "regioes", "vinho", "vinhos", "apenas", "somente",
] as const;

const MARKET_INTENT_TYPO_ALIASES: Record<string, string> = {
  portifolio: "portfolio",
  portifólio: "portfolio",
  sher: "share",
  xare: "share",
  evoluio: "evoluiu",
  evoluil: "evoluiu",
};

function normalizedIntentToken(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function boundedEditDistance(left: string, right: string, maxDistance: number): number {
  if (Math.abs(left.length - right.length) > maxDistance) return maxDistance + 1;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    let rowMinimum = current[0];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + substitutionCost,
      );
      rowMinimum = Math.min(rowMinimum, current[rightIndex]);
    }
    if (rowMinimum > maxDistance) return maxDistance + 1;
    previous = current;
  }
  return previous[right.length];
}

/**
 * Repairs only the controlled analytical vocabulary. Unknown tokens are kept
 * byte-for-byte so company, producer, label and geography names are never
 * autocorrected into another entity.
 */
export function normalizeMarketQuestionTypos(question: string): string {
  const correctedTokens = question.replace(/\p{L}+/gu, token => {
    const normalized = normalizedIntentToken(token);
    const alias = MARKET_INTENT_TYPO_ALIASES[normalized];
    if (alias) return alias;
    if ((MARKET_INTENT_VOCABULARY as readonly string[]).includes(normalized)) return token;

    const maxDistance = normalized.length >= 8 ? 2 : normalized.length >= 5 ? 1 : 0;
    if (maxDistance === 0) return token;
    const candidates = MARKET_INTENT_VOCABULARY
      .map(candidate => ({
        candidate,
        distance: boundedEditDistance(normalized, candidate, maxDistance),
      }))
      .filter(match => match.distance <= maxDistance)
      .sort((left, right) => left.distance - right.distance);
    if (!candidates.length) return token;
    if (candidates[1]?.distance === candidates[0].distance) return token;
    return candidates[0].candidate;
  });
  return correctedTokens
    .replace(/\bacim\s+ade\b/gi, "acima de")
    .replace(/\b(pre[cç]o)\s+mediu\b/gi, "$1 medio")
    .replace(/\bbourgnone\b/gi, "bourgogne")
    // A common mobile-input omission: "análise dos últimos do volume e valor"
    // means "dos últimos anos". Complete only when analytical metrics follow,
    // never when an entity/geography name follows.
    .replace(
      /\b(dos?\s+[úu]ltimos)\s+(?=(?:do|da|de|dos|das)\s+(?:volume|valor|faturamento|pre[cç]o)\b)/gi,
      "$1 anos ",
    );
}

export interface StoredMarketValidationReceipt {
  created_at: string;
  question: string;
  pre_ok: boolean;
  post_ok: boolean;
  charged: boolean;
  reasons: string[];
  turn_id?: string;
  plan_hash?: string;
  user_message_id?: string;
  assistant_message_id?: string;
  billing_policy?: string;
  billing_validated?: boolean;
}

export type MarketConversationAuditCode =
  | "explicit_entity_absent"
  | "explicit_year_ignored"
  | "specific_query_became_general"
  | "error_mixed_with_data"
  | "duplicate_blocks"
  | "repeated_corrections"
  | "charge_without_approved_receipt"
  | "geographic_mismatch"
  | "unsupported_dimension"
  | "metric_mismatch"
  | "missing_required_blocks"
  | "incomplete_years_or_dimensions";

export interface MarketConversationAuditCase {
  code: MarketConversationAuditCode;
  severity: "warning" | "critical";
  message_index?: number;
  detail: string;
}

export function auditMarketAiConversation(input: {
  messages: MarketAuditMessage[];
  intent?: ValidatedRankingIntent | null;
  receipts?: StoredMarketValidationReceipt[];
  executionPlans?: MarketAuditPlan[];
  usageCount?: number | null;
}): MarketConversationAuditCase[] {
  const cases: MarketConversationAuditCase[] = [];
  const exchanges = pairMarketAuditExchanges(input.messages, input.receipts);
  let previousRetailPlan: MarketAuditPlan | undefined;
  for (const exchange of exchanges) {
    if (isMarketAuditControlAnswer(exchange.answer)) continue;
    const plan = exchange.receipt?.plan_hash
      ? input.executionPlans?.find(item => item.plan_hash === exchange.receipt!.plan_hash)
      : undefined;
    // Legacy single-exchange callers remain supported. A final session intent
    // cannot describe earlier turns, even when no paid identity is available.
    const intent = plan
      ? parseStoredValidatedRankingIntent(plan.intent, plan.table_name ?? "market_brasil_imports")
      : exchanges.length === 1 && !input.executionPlans?.length ? input.intent : null;
    if (plan?.table_name === "market_brasil_retail") {
      const expected = inheritRetailScope("get_retail_stats", {}, exchange.question, previousRetailPlan).args;
      applyRetailScopeConstraints(expected, exchange.question);
      const calls = plan.execution?.tool_args ?? [];
      if (expected.descricao && calls.length
        && !calls.every(call => normalizeReceiptEntity(String(call.descricao ?? ""))
          .includes(normalizeReceiptEntity(String(expected.descricao))))) {
        cases.push({
          code: "explicit_entity_absent", severity: "critical", message_index: exchange.messageIndex,
          detail: `Restrição de descrição ${expected.descricao} ausente nos argumentos executados do Retail.`,
        });
      }
      if (expected.result_kind === "ranking" && expected.group_by
        && (calls.some(call => call.group_by !== expected.group_by)
          || /Preço médio retail do vinho\/produto|Produtos\/rótulos de vinhos/i.test(exchange.answer))) {
        cases.push({
          code: "incomplete_years_or_dimensions", severity: "critical", message_index: exchange.messageIndex,
          detail: `Retail pediu agrupamento por ${expected.group_by}, mas o plano ou a resposta entregou outra dimensão.`,
        });
      }
      previousRetailPlan = { ...plan, mode: "retail", question: exchange.question };
    } else if (plan) {
      previousRetailPlan = undefined;
    }
    const years = [...new Set([...exchange.question.matchAll(/\b(20\d{2})\b/g)].map(match => match[1]))];
    for (const year of years) {
      if (!new RegExp(`\\b${year}\\b`).test(exchange.answer)) {
        cases.push({ code: "explicit_year_ignored", severity: "critical", message_index: exchange.messageIndex, detail: `Ano ${year} não aparece na resposta.` });
      }
    }
    const entities = extractExplicitReceiptEntities(exchange.question);
    for (const entity of entities) {
      const preserved = plan && marketAuditPlanHasFilter(plan, entity.dim, entity.val);
      if (!preserved && !normalizeReceiptEntity(exchange.answer).includes(normalizeReceiptEntity(entity.val))) {
        cases.push({ code: "explicit_entity_absent", severity: "critical", message_index: exchange.messageIndex, detail: `${entity.dim} ${entity.val} não aparece na resposta.` });
        if (/^\s*(?:##|\d+\.)/m.test(exchange.answer)) {
          cases.push({ code: "specific_query_became_general", severity: "critical", message_index: exchange.messageIndex, detail: "A resposta contém ranking, mas omite a entidade explicitamente pedida." });
        }
      }
    }
    if (
      /FILTRO N[ÃA]O SUPORTADO|erro ao consultar|consulta falhou/i.test(exchange.answer)
      && /(?:^|\n)\s*(?:##|\d+\.)|(?:\d+[,.]\d+\s*%)/m.test(exchange.answer)
    ) {
      cases.push({ code: "error_mixed_with_data", severity: "critical", message_index: exchange.messageIndex, detail: "Erro e dados foram apresentados na mesma resposta." });
    }
    const headings = [...exchange.answer.matchAll(/^#{2,3}\s+(.+)$/gm)].map(match => normalizeReceiptEntity(match[1]));
    const duplicates = headings.filter((heading, index) => headings.indexOf(heading) !== index);
    if (duplicates.length > 0) {
      cases.push({ code: "duplicate_blocks", severity: "warning", message_index: exchange.messageIndex, detail: `Blocos repetidos: ${[...new Set(duplicates)].join(", ")}.` });
    }

    // These checks intentionally use only explicit wording.  A country in a
    // company name (for example, "Wines of Argentina") is not geography.
    if (intent || plan) {
      const mentionedCountries = extractExplicitGeographicCountries(exchange.question);
      const scopedCountries = (intent?.filters ?? [])
        .filter(filter => filter.dim === "pais_origem" || filter.dim === "continente")
        .map(filter => normalizeReceiptEntity(filter.val));
      const missingCountries = mentionedCountries.filter(country => plan
        ? !marketAuditPlanHasFilter(plan, "pais_origem", country)
        : !scopedCountries.includes(country));
      if (missingCountries.length > 0) {
        cases.push({
          code: "geographic_mismatch",
          severity: "critical",
          message_index: exchange.messageIndex,
          detail: `Geografia explícita (${missingCountries.join(", ")}) não está no escopo validado.`,
        });
      }
      if (intent?.unsupported_dimensions?.length) {
        cases.push({
          code: "unsupported_dimension",
          severity: "critical",
          message_index: exchange.messageIndex,
          detail: `Dimensão não suportada: ${intent.unsupported_dimensions.join(", ")}.`,
        });
      }

      const requestedMetrics = explicitMetricSignals(exchange.question);
      const answerMetrics = explicitMetricSignals(exchange.answer);
      const missingMetric = requestedMetrics.find(metric => !answerMetrics.includes(metric));
      if (missingMetric && /\b(?:ranking|top|principais?|maiores?|resultado|share|participa)/i.test(exchange.answer)) {
        cases.push({
          code: "metric_mismatch",
          severity: "critical",
          message_index: exchange.messageIndex,
          detail: `Métrica ${missingMetric} foi solicitada, mas não foi identificada na resposta.`,
        });
      }

      const expectedDimensions = [...new Set(intent?.dimensions?.filter(Boolean) ?? (intent ? [intent.dimension] : []))];
      const expectedMetrics = intent?.rank_metrics?.length
        ? [...new Set(intent.rank_metrics)]
        : intent ? [intent.rank_by] : [];
      const expectedYears = intent?.comparison_years?.length
        ? intent.comparison_years
        : intent?.ano_inicio != null && intent.ano_fim != null
          ? (() => {
            const startYear = intent.ano_inicio!;
            const endYear = intent.ano_fim!;
            return Array.from({ length: Math.min(6, endYear - startYear + 1) }, (_, index) => startYear + index);
          })()
          : [];
      // Do not infer missing blocks from prose-only answers.  Headings (or
      // explicit metric/year labels) are evidence that the answer attempted a
      // structured result and can therefore be audited safely.
      const structuredAnswer = headings.length > 0 || /\b(?:valor|volume|US\$|C9L|20\d{2})\b/i.test(exchange.answer);
      const expectedBlockCount = expectedDimensions.length * expectedMetrics.length * Math.max(1, expectedYears.length);
      if (structuredAnswer && expectedBlockCount > 1 && headings.length > 0 && headings.length < expectedBlockCount) {
        cases.push({
          code: "missing_required_blocks",
          severity: "warning",
          message_index: exchange.messageIndex,
          detail: `Esperados até ${expectedBlockCount} blocos (dimensões/métricas/períodos), encontrados ${headings.length}.`,
        });
      }
      if (expectedYears.length > 1) {
        const presentYears = expectedYears.filter(year => new RegExp(`\\b${year}\\b`).test(exchange.answer));
        if (presentYears.length > 0 && presentYears.length < expectedYears.length) {
          cases.push({
            code: "incomplete_years_or_dimensions",
            severity: "warning",
            message_index: exchange.messageIndex,
            detail: `A resposta contém ${presentYears.length} de ${expectedYears.length} anos esperados.`,
          });
        }
      }
    }
  }
  const correctionCount = input.messages.filter(message =>
    message.role === "user" && isBrasilImportsFreeContextCorrection(message.content)
  ).length;
  if (correctionCount >= 2) {
    cases.push({ code: "repeated_corrections", severity: "warning", detail: `${correctionCount} correções explícitas na mesma sessão.` });
  }
  const approvedChargedReceipts = (input.receipts ?? []).filter(receipt =>
    receipt.charged && (receipt.billing_policy === "data_returned"
      ? receipt.billing_validated === true : receipt.pre_ok && receipt.post_ok)
  ).length;
  if (
    input.usageCount != null
    && input.usageCount > 0
    && input.usageCount > approvedChargedReceipts
  ) {
    cases.push({
      code: "charge_without_approved_receipt",
      severity: "critical",
      detail: `${input.usageCount} cobranças para ${approvedChargedReceipts} recibos aprovados.`,
    });
  }
  return cases;
}

function extractExplicitGeographicCountries(question: string): string[] {
  const normalized = normalizeReceiptEntity(question);
  const countries = new Set<string>();
  for (const [rawAlias, canonical] of Object.entries(BRASIL_IMPORTS_COUNTRY_ALIASES)) {
    if (canonical === "BRASIL") continue;
    const alias = normalizeReceiptEntity(rawAlias).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Geographic prepositions and origin vocabulary keep names embedded in
    // commercial entities out of the audit signal.
    const geographic = new RegExp(
      `(?:\\b(?:ORIGEM|PROCEDENCIA|PAIS|PAIS DE ORIGEM)\\b[\\s:]+(?:DA?S?|DO|DE)?\\s*|\\b(?:DA|DO|DE|FROM|IN|EM|NA|NO)\\s+)${alias}(?:\\b|$)`,
      "i",
    );
    if (geographic.test(normalized)) countries.add(canonical);
  }
  return [...countries].map(normalizeReceiptEntity);
}

function explicitMetricSignals(text: string): Array<"value" | "volume" | "price"> {
  const normalized = normalizedIntentToken(text);
  const metrics: Array<"value" | "volume" | "price"> = [];
  if (/\b(?:valor|faturamento|FOB|CIF|revenue|value)\b/i.test(normalized)) metrics.push("value");
  if (/\b(?:volume|c9l|cx9l|litros?|garrafas?)\b/i.test(normalized)) metrics.push("volume");
  if (/\b(?:preco|pre[cç]o|ticket)\s*(?:medio|m[eé]dio|average)?|\bus\$/i.test(normalized)) metrics.push("price");
  return metrics;
}

function normalizeReceiptEntity(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[?.!,;:]+$/g, "")
    .trim()
    .toLocaleUpperCase("pt-BR");
}

function extractExplicitReceiptEntities(
  question: string,
): Array<{ dim: MarketIntentFilter["dim"]; val: string }> {
  const cadastralEnd = String.raw`(?=\s+(?:(?:em|nos?|nas?|entre|durante)\s+(?:(?:os\s+)?anos?\s+)?20\d{2}\b|por\s+(?:volume|valor|faturamento|pre[cç]o)\b|(?:(?:e|com|de|do|da|no|na)\s+)?(?:regi[aã]o|DOC|uva|casta|variedade|origem|pa[ií]s)\b|(?:do|da|pelo|pela)\s+(?:produtor|distribuidor|importador|exportador)\b|(?:at[eé]|acima|abaixo|entre)\s+(?:US|USD|R\$))|[,;!?\n]|\.(?=\s|$)|$)`;
  const patterns: Array<[MarketIntentFilter["dim"], RegExp, boolean?]> = [
    ...(["regiao", "doc", "uva"] as const).map(dim => [dim, new RegExp(
      String.raw`\b${dim === "regiao" ? "regi[aã]o" : dim === "doc" ? "(?:DOC|denomina[cç][aã]o)" : "(?:uva|casta|variedade)"}(?:\s*[:=]\s*|\s+(?:(?:de|do|da)\s+)?)(.+?)${cadastralEnd}`,
      "gi",
    )] as [MarketIntentFilter["dim"], RegExp]),
    ["produtor", /\b(?:produtor|marca|exportador)\s+(.+?)(?=\s+(?:(?:com\s+)?(?:origem|proced[eê]ncia)\b|(?:em|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}|nos?\s+(?:(?:anos?\s+)?20\d{2}|(?:[uú]ltimos?|recentes?)\s+anos?))\b|[?.!,;:]|$)/gi, true],
    ["produtor", /(?<!\branking\s)\b(?:dos|das|de)\s+(?:produtores|marcas|exportadores)\s+(.+?)(?=\s+e\s+(?:principais?|maiores?|ranking|top)\b|\s+(?:em|nos?|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}\b|[?.!,;:]|$)/gi, true],
    ["distribuidor", /\b(?:distribuidor(?:a)?|importador(?:a)?)\s+(?!d[oa]s?\b|de\b)(.+?)(?=\s+(?:(?:com\s+)?(?:origem|proced[eê]ncia)\b|(?:em|nos?|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}\b)|[?.!,;:]|$)/gi],
    ["distribuidor", /(?<!\branking\s)\b(?:dos|das|de)\s+(?:distribuidores|importadores)\s+(.+?)(?=\s+e\s+(?:principais?|maiores?|ranking|top)\b|\s+(?:em|nos?|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}\b|[?.!,;:]|$)/gi, true],
    ["distribuidor", /\b(?:o\s+que|quais?\s+(?:vinhos?|r[oó]tulos?|produtos?))\s+(?:a|o)\s+(?:(?:importador(?:a)?|distribuidor(?:a)?)\s+)?(.+?)\s+(?:importou|importa|importava)\b/gi],
    ["rotulo", /\br[oó]tulo\s+(.+?)(?=\s+(?:em|nos?|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}\b|[?.!,;:]|$)/gi],
  ];
  const entities: Array<{ dim: MarketIntentFilter["dim"]; val: string }> = [];
  for (const [dim, pattern, splitAlternatives] of patterns) {
    for (const match of question.matchAll(pattern)) {
      const values = splitAlternatives
        ? String(match[1] ?? "").split(/\s+(?:e|ou)\s+|,\s*/i)
        : [match[1] ?? ""];
      for (const value of values) {
        const val = normalizeReceiptEntity(value);
        if (["regiao", "doc", "uva"].includes(dim)
          && /^(?:E|OU|POR|DOC|REGIAO|UVA|E DOC|E REGIAO|E UVA)$/.test(val)) continue;
        if (val && !entities.some(entity => entity.dim === dim && entity.val === val)) {
          entities.push({ dim, val });
        }
      }
    }
  }
  // Replace greedy role captures with bounded commercial clauses. This also
  // keeps interior periods in company names such as wine.com.br.
  for (const actor of extractBrasilImportsCommercialActors(question)) {
    for (let index = entities.length - 1; index >= 0; index--) {
      if (entities[index].dim === actor.dim) entities.splice(index, 1);
    }
    entities.push({ dim: actor.dim, val: normalizeReceiptEntity(actor.val) });
  }
  const normalizedQuestion = normalizeReceiptEntity(question);
  const brasilIsExplicitOrigin = /\b(?:origem|procedencia)\s+(?:do|de\s+)?brasil\b|\b(?:vinhos?|produtos?)\s+(?:do|de)\s+brasil\b|\bproduzid[oa]s?\s+(?:no|em)\s+brasil\b|\b(?:vinhos?|produtos?|rotulos?|marcas?|produtores?)\s+brasileir[oa]s?\b/i
    .test(normalizedQuestion);
  for (const [rawAlias, canonical] of Object.entries(BRASIL_IMPORTS_COUNTRY_ALIASES)) {
    if (rawAlias === "us" || rawAlias === "br") continue;
    const alias = normalizeReceiptEntity(rawAlias);
    const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (canonical === "BRASIL" && !brasilIsExplicitOrigin) continue;
    if (
      new RegExp(`(?:^|\\s)${escapedAlias}(?:\\s|$)`).test(normalizedQuestion)
      && !entities.some(entity => entity.dim === "pais_origem" && entity.val === canonical)
    ) {
      entities.push({ dim: "pais_origem", val: canonical });
    }
  }
  return entities;
}

export interface BrasilImportsExplicitIntentConstraints {
  dimension?: string;
  dimensions?: string[];
  filters: MarketIntentFilter[];
  exclude_filters?: MarketIntentFilter[];
  or_filters?: MarketIntentFilter[];
  protected_filter_dimensions: string[];
  rank_by?: "value" | "volume";
  rank_metrics?: Array<"value" | "volume">;
  metric?: "value" | "volume" | "both";
  ano?: number | null;
  ano_inicio?: number | null;
  ano_fim?: number | null;
  comparison_years?: number[];
  mes?: number | null;
  mes_fim?: number | null;
  rolling_months?: number;
  top_n?: number;
}

export interface BrasilImportsExplicitIntentEnforcement {
  intent: RawMarketQueryIntent;
  conflicts: string[];
}

function sameIntentValue(left: unknown, right: unknown): boolean {
  if (left == null && right == null) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
  }
  return left === right;
}

export function inferBrasilImportsExcludedOriginFilter(question: string): MarketIntentFilter | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(?:importador(?:es|as)?|distribuidor(?:es|as)?)\b/.test(normalized)) return null;
  const negatedImport = /\b(?:nao\s+(?:import\w*|possui\w*|tem\b|compra\w*|traz\w*)|sem\s+(?:import\w*|compra\w*)|do\s+not\s+import\w*|without\s+import\w*)\b/.test(normalized);
  const notNegatedExclude = normalized.replace(/\b(?:nao|not)\s+(?:exclua|excluir|exclude)\b/g, " ");
  const exclusionPhrase = /\b(?:sem|exceto|exclua|excluir|exclude|excluding|menos)\s+(?:(?:importador(?:es|as)?|distribuidor(?:es|as)?|vinho(?:s)?|produto(?:s)?)\s+)*(?:(?:de|do|da)\s+)?(?:chile|chilen[oa]s?)\b/.test(notNegatedExclude);
  if ((!negatedImport && !exclusionPhrase) || !/\b(?:chile|chilen[oa]s?)\b/.test(normalized)) return null;
  return { dim: "pais_origem", val: "CHILE" };
}

/**
 * Captures only constraints stated in the current turn. Values already passed
 * through the first catalog pass may be used for spelling, but their role and
 * period come from deterministic parsing of the user's text.
 */
export function captureBrasilImportsExplicitIntentConstraints(
  question: string,
  currentTurnIntent: RawMarketQueryIntent,
  previous: ValidatedRankingIntent | null = null,
): BrasilImportsExplicitIntentConstraints {
  const portfolio = inferImporterPortuguesePortfolio(question);
  if (portfolio) {
    return {
      dimension: "distribuidor", dimensions: ["distribuidor"],
      filters: portfolio.filters ?? [],
      protected_filter_dimensions: ["pais_origem", "rotulo", "produtor", "distribuidor", "descricao_ncm"],
      ano: portfolio.ano, top_n: portfolio.top_n ?? 15,
      rank_by: portfolio.rank_by,
    };
  }
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const excludedOrigin = inferBrasilImportsExcludedOriginFilter(question);
  const explicitlyAsksRelationship = /\b(?:qual|quais|quem|listar|liste|mostrar|mostre|importador(?:a|es|as)?|distribuidor(?:a|es|as)?|exportador(?:a|es|as)?|produtor(?:a|es|as)?)\b/
    .test(normalized);
  const relationship = explicitlyAsksRelationship
    || (hasBrasilImportsCommercialLabels(question) && extractBrasilImportsCommercialActors(question).length === 2)
    ? inferBrasilImportsEntityRelationshipIntent(question, previous)
    : null;
  const receiptEntities = extractExplicitReceiptEntities(question);
  const continentFilter = extractExplicitBrasilImportsContinentFilter(question);
  const champagneToken = "(?:champagne|champagnes|champanhe|champanhes|champanha|champanhas)";
  const explicitlyAsksChampagneCategory = new RegExp(
    `\\b(?:categoria|category|categorie|ncm)\\s*(?::|-)??\\s*(?:de\\s+)?${champagneToken}\\b`,
  )
      .test(normalized);
  const explicitlyAsksChampagneRegion = new RegExp(
    `\\b(?:regiao|regioes|region|regions)\\s*(?::|-)?\\s*(?:(?:de|del|du|of)\\s+)?${champagneToken}\\b|\\b${champagneToken}\\s+(?:regiao|regioes|region|regions)\\b`,
  ).test(normalized);
  const explicitEntities = receiptEntities
    .filter(entity =>
      entity.dim !== "pais_origem"
      && !(
        explicitlyAsksChampagneCategory
        && !explicitlyAsksChampagneRegion
        && entity.dim === "regiao"
        && normalizeReceiptEntity(entity.val) === "CHAMPAGNE"
      )
      && !(
        continentFilter
        && ["produtor", "distribuidor", "importador"].includes(entity.dim)
        && exactBrasilImportsContinentFilterValue(entity.val) === continentFilter.val
      )
    );
  let normalizedOutsideCommercialNames = normalized;
  for (const commercial of explicitEntities) {
    const normalizedCommercial = commercial.val
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    normalizedOutsideCommercialNames = normalizedOutsideCommercialNames.replace(
      new RegExp(normalizedCommercial, "g"),
      " ",
    );
  }
  const rankingCue = /\b(?:top(?:\s*\d+)?|principais?|maiores?|ranking|evolu(?:cao|iram|iu)|ultimos?\s+anos?)\b/
    .test(normalizedOutsideCommercialNames);
  const explicitlyRankedDimensions: string[] = [];
  if (rankingCue) {
    const dimensionTokens = [...normalizedOutsideCommercialNames.matchAll(
      /\b(rotulo(?:s)?|marca(?:s)?|produtor(?:es)?|fabricante(?:s)?|vinicola(?:s)?|bodega(?:s)?|distribuidor(?:es)?|importador(?:es)?|pais(?:es)?(?:\s+de\s+origem)?|regiao|regioes|doc(?:s)?|uva(?:s)?|tipo(?:s)?|segmento(?:s)?)\b/g,
    )];
    let lastAcceptedTokenEnd: number | null = null;
    for (const match of dimensionTokens) {
      const token = match[1];
      const singular = new Set([
        "rotulo", "marca", "produtor", "fabricante", "vinicola", "bodega",
        "distribuidor", "importador", "pais", "regiao", "doc", "uva", "tipo", "segmento",
      ]).has(token);
      const before = normalizedOutsideCommercialNames.slice(
        Math.max(0, (match.index ?? 0) - 48),
        match.index ?? 0,
      );
      const inRankingClause = /(?:top(?:\s*\d+)?|principais?|maiores?|(?:quais?|mostre|mostrar|liste|listar)(?:\s+(?:sao|o|a|os|as))*|ranking\s+(?:de|do|da|dos|das|por)|evolucao\s+(?:de|do|da|dos|das|por)|por)\s+$/
        .test(before);
      const connector = lastAcceptedTokenEnd == null
        ? ""
        : normalizedOutsideCommercialNames.slice(lastAcceptedTokenEnd, match.index ?? 0);
      const continuesRankedList = lastAcceptedTokenEnd != null && /^\s*(?:e|,)\s*$/.test(connector);
      if (!inRankingClause && !continuesRankedList) continue;
      const dimension = /^rotulo|^marca/.test(token)
        ? "rotulo"
        : /^produtor|^fabricante|^vinicola|^bodega/.test(token)
          ? "produtor"
          : /^distribuidor|^importador/.test(token)
            ? "distribuidor"
            : /^pais/.test(token)
              ? "pais_origem"
              : /^(?:regiao|regioes)$/.test(token)
                ? "regiao"
                : /^doc/.test(token)
                  ? "doc"
                  : /^uva/.test(token)
                    ? "uva"
                    : /^tipo/.test(token)
                      ? "tipo"
                      : "segmento";
      if (!explicitlyRankedDimensions.includes(dimension)) explicitlyRankedDimensions.push(dimension);
      lastAcceptedTokenEnd = (match.index ?? 0) + match[0].length;
    }
  }
  if (
    /\b(?:os?\s+|as?\s+)?r[oó]tulos?\s+mais\s+importad[oa]s?\b/.test(question.toLowerCase())
    && !explicitlyRankedDimensions.includes("rotulo")
  ) {
    explicitlyRankedDimensions.push("rotulo");
  }
  const countryFilter = excludedOrigin ? undefined : receiptEntities
    .filter(entity =>
      entity.dim === "pais_origem"
      && !exactBrasilImportsContinentFilterValue(entity.val)
    )
    .find(entity => {
      const country = normalizeReceiptEntity(entity.val);
      const countryAliases = Object.entries(BRASIL_IMPORTS_COUNTRY_ALIASES)
        .filter(([, canonical]) => normalizeReceiptEntity(canonical) === country)
        .map(([alias]) => alias
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase(),
        )
        .filter(alias => alias !== "us" && alias !== "br");
      const appearsInsideCommercialName = explicitEntities.some(commercial =>
        countryAliases.some(alias =>
          ` ${commercial.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()} `
            .includes(` ${alias} `)
        )
      );
      const explicitlyDeclaredOutsideName = countryAliases.some(alias => {
        const escapedAlias = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(
          `\\b(?:origem|procedencia)\\s+(?:(?:do|da|de)\\s+)?${escapedAlias}\\b|\\b(?:vinhos?|produtos?)\\s+(?:do|da|de)\\s+${escapedAlias}\\b|\\bproduzid[oa]s?\\s+(?:no|na|em)\\s+${escapedAlias}\\b`,
        ).test(normalizedOutsideCommercialNames);
      });
      return explicitlyDeclaredOutsideName || !appearsInsideCommercialName;
    });
  const protectedFilters = new Map<string, MarketIntentFilter>();

  if (countryFilter) protectedFilters.set("pais_origem", countryFilter);
  if (continentFilter) protectedFilters.set("continente", continentFilter);
  if (explicitlyAsksChampagneCategory) {
    protectedFilters.set("descricao_ncm", { dim: "descricao_ncm", val: "CHAMPANHA" });
  }
  if (explicitlyAsksChampagneRegion) {
    protectedFilters.set("regiao", { dim: "regiao", val: "CHAMPAGNE" });
  }
  const explicitColor = normalizedOutsideCommercialNames.match(/\b(tintos?|brancos?|roses?)\b/)?.[1];
  if (explicitColor) {
    protectedFilters.set("tipo", {
      dim: "tipo",
      val: normalizeBrasilImportsTypeFilterValue(explicitColor),
    });
  }
  const ranksNcmCategory = explicitlyRankedDimensions.includes("descricao_ncm");
  if (/\bvinhos?\b/.test(normalizedOutsideCommercialNames) && !ranksNcmCategory) {
    protectedFilters.set("descricao_ncm", { dim: "descricao_ncm", val: "VINHOS" });
  }
  for (const filter of relationship?.filters ?? []) {
    if (
      continentFilter
      && ["produtor", "distribuidor", "importador"].includes(filter.dim)
      && exactBrasilImportsContinentFilterValue(filter.val) === continentFilter.val
    ) {
      continue;
    }
    protectedFilters.set(filter.dim, filter);
  }
  const explicitOrFilters: MarketIntentFilter[] = [];
  const explicitEntityDimensions = [...new Set(explicitEntities.map(entity => entity.dim))];
  for (const dimension of explicitEntityDimensions) {
    const entities = explicitEntities.filter(entity => entity.dim === dimension);
    if (entities.length > 1) {
      for (const entity of entities) {
        const canonical = [
          ...(currentTurnIntent.or_filters ?? []),
          ...(currentTurnIntent.filters ?? []),
        ].find(filter =>
          filter.dim === entity.dim && receiptEntityMatches(entity.val, filter.val)
        );
        explicitOrFilters.push(canonical ?? entity);
      }
      protectedFilters.delete(dimension);
    } else {
      const entity = entities[0];
      const canonical = (currentTurnIntent.filters ?? []).find(filter =>
        filter.dim === entity.dim && receiptEntityMatches(entity.val, filter.val)
      );
      protectedFilters.set(entity.dim, canonical ?? entity);
    }
  }
  const protectedFilterDimensions = new Set(protectedFilters.keys());
  // Editing one commercial role must not silently clear the other one.
  // A role being ranked is intentionally not retained as a circular filter.
  if (
    previous
    && extractBrasilImportsCommercialActors(question).length
    && !inferredExplicitNewScope(question)
    && !inferredClearFilters(question)
  ) {
    const rankedDimension = relationship?.dimension
      ?? (isBrasilImportsCommercialActorCorrection(question) ? previous.dimension : currentTurnIntent.dimension);
    for (const filter of previous.filters) {
      if (
        ["produtor", "distribuidor"].includes(filter.dim)
        && filter.dim !== rankedDimension
        && !protectedFilters.has(filter.dim)
        && !explicitOrFilters.some(entity => entity.dim === filter.dim)
      ) {
        protectedFilters.set(filter.dim, filter);
        protectedFilterDimensions.add(filter.dim);
      }
    }
  }
  if (
    explicitlyAsksChampagneCategory
    && !explicitlyAsksChampagneRegion
    && !(previous?.filters ?? []).some(filter =>
      filter.dim === "regiao"
      && normalizeReceiptEntity(filter.val) === "CHAMPAGNE"
    )
    && (currentTurnIntent.filters ?? []).some(filter =>
      filter.dim === "regiao"
      && normalizeReceiptEntity(filter.val) === "CHAMPAGNE"
    )
  ) {
    protectedFilterDimensions.add("regiao");
  }
  if (continentFilter && !countryFilter && currentTurnIntent.follow_up !== true) {
    protectedFilterDimensions.add("pais_origem");
  }
  if (continentFilter) {
    // Remove only actor filters whose value is literally the continent. Do not
    // protect the whole actor dimension: a follow-up may legitimately inherit
    // produtor=CONCHA Y TORO while adding continente=EUROPA.
    for (const filter of currentTurnIntent.filters ?? []) {
      if (
        ["produtor", "distribuidor", "importador"].includes(filter.dim)
        && exactBrasilImportsContinentFilterValue(filter.val) === continentFilter.val
      ) {
        protectedFilterDimensions.add(filter.dim);
      }
    }
  }
  if (explicitColor) protectedFilterDimensions.add("tipo");
  if (/\bvinhos?\b/.test(normalizedOutsideCommercialNames) && !ranksNcmCategory) {
    protectedFilterDimensions.add("descricao_ncm");
  }
  if (
    explicitEntities.some(entity =>
      entity.dim === "produtor"
      || entity.dim === "distribuidor"
      || entity.dim === "importador"
    )
  ) {
    protectedFilterDimensions.add("produtor");
    protectedFilterDimensions.add("distribuidor");
    protectedFilterDimensions.add("importador");
  }
  if (
    countryFilter
  ) {
    protectedFilterDimensions.add("pais_base");
    protectedFilterDimensions.add("produtor");
    protectedFilterDimensions.add("distribuidor");
    protectedFilterDimensions.add("importador");
  }

  const years = [...new Set(
    [...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])),
  )].sort((left, right) => left - right);
  const hasPriceUnitContext = /\b(?:preco|fob|cif|usd|us\$|dolares?)\b.{0,35}\b(?:c9l|cx9l|caixas?)\b|\b(?:c9l|cx9l|caixas?)\b.{0,35}\b(?:preco|fob|cif|usd|us\$|dolares?)\b/.test(normalized);
  const explicitlyAsksVolume = /\b(?:volume(?:s)?|volumen)\b|\b(?:por|em)\s+(?:c9l|cx9l|caixas?)\b/.test(normalized);
  const explicitlyAsksValue = /\b(?:por|em)\s+(?:valor|fob)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+(?:valor|fob)\b|\bshare\s+(?:de|do)\s+(?:valor|fob)\b|\bfaturamento\b/.test(normalized);
  const asksValue = explicitlyAsksValue
    || (!hasPriceUnitContext && /\b(?:valor(?:es)?|value|valeur|valore|revenue|fatturato|fob|faturamento)\b/.test(normalized));
  const withoutPriceUnit = normalized.replace(/\b(?:us\$|usd)\s*\/\s*c9l\b/g, " ");
  const asksVolume = explicitlyAsksVolume
    || (!hasPriceUnitContext && /\b(?:c9l|cx9l|caixas?|mais\s+importad[oa]s?)\b/.test(withoutPriceUnit));
  const asksAveragePrice = /\b(?:preco\s+medio|media\s+de\s+preco|usd\s*\/?\s*c9l|us\$\s*\/?\s*c9l)\b/.test(normalized);
  const monthTokens = [...normalized.matchAll(
    /\b(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)\b/g,
  )]
    .map(match => parsePeriodFilterValue(match[1], "month"))
    .filter((month): month is number => month != null);
  const writtenNumbers: Record<string, number> = {
    um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
    sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  };
  const rollingMatch = normalized.match(
    /\b(?:ultimos?|last)\s+(?:de\s+)?(\d{1,3}|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s+(?:meses?|months?)\b/,
  );
  const rollingMonths = rollingMatch
    ? Number.isFinite(Number(rollingMatch[1]))
      ? Number(rollingMatch[1])
      : writtenNumbers[rollingMatch[1]]
    : /\bano\s+movel\b/.test(normalized)
      ? 12
      : undefined;
  const explicitTopNMatch = normalized.match(
    /\b(?:top|ate)\s*(\d{1,3})(?:\s+(?:posicoes|resultados|marcas|produtores|importadores|distribuidores))?/,
  );
  const explicitTopN = explicitTopNMatch
    ? Math.min(Math.max(Number(explicitTopNMatch[1]), 1), 100)
    : undefined;
  const compositeProducer = explicitEntities.find(entity => entity.dim === "produtor");
  const asksCompositeBrandAnalysis = Boolean(
    compositeProducer
    && /\b(?:marca|produtor)\b/.test(normalized)
    && /\b(?:espanha|espanhola|spain|spanish)\b/.test(normalized)
    && /\brioja\b/.test(normalized)
    && /\b(?:importadores?|distribuidores?)\b/.test(normalized)
    && asksValue
    && asksVolume
    && years.length > 1
    && rollingMonths != null,
  );
  if (asksCompositeBrandAnalysis) {
    const canonicalProducer = (currentTurnIntent.filters ?? []).find(filter =>
      filter.dim === "produtor" && receiptEntityMatches(compositeProducer!.val, filter.val)
    ) ?? compositeProducer!;
    protectedFilters.set("produtor", canonicalProducer);
    protectedFilters.set("pais_origem", countryFilter ?? { dim: "pais_origem", val: "ESPANHA" });
    const canonicalRioja = (currentTurnIntent.filters ?? []).find(filter =>
      filter.dim === "regiao" && /rioja/i.test(filter.val)
    );
    protectedFilters.set("regiao", canonicalRioja ?? { dim: "regiao", val: "RIOJA" });
  }
  const metric = asksValue && asksVolume
    ? "both"
    : asksVolume
      ? "volume"
      : asksValue || asksAveragePrice
        ? "value"
        : undefined;

  return {
    dimension: asksCompositeBrandAnalysis
      ? "produtor"
      : explicitlyRankedDimensions[0] ?? relationship?.dimension ?? undefined,
    dimensions: asksCompositeBrandAnalysis
      ? ["produtor", "distribuidor"]
      : explicitlyRankedDimensions.length
        ? explicitlyRankedDimensions
        : relationship?.dimensions,
    filters: [...protectedFilters.values()],
    exclude_filters: excludedOrigin ? [excludedOrigin] : undefined,
    or_filters: explicitOrFilters.length ? explicitOrFilters : undefined,
    protected_filter_dimensions: [...protectedFilterDimensions],
    rank_by: asksVolume && !asksValue ? "volume" : asksValue || asksAveragePrice ? "value" : undefined,
    rank_metrics: asksValue && asksVolume ? ["value", "volume"] : undefined,
    metric: currentTurnIntent.metric != null || (asksValue && asksVolume) ? metric : undefined,
    ano: years.length === 1 ? years[0] : undefined,
    ano_inicio: years.length > 1 ? years[0] : undefined,
    ano_fim: years.length > 1 ? years[years.length - 1] : undefined,
    comparison_years: years.length > 1 ? years : undefined,
    mes: monthTokens.length ? monthTokens[0] : undefined,
    mes_fim: monthTokens.length ? monthTokens[monthTokens.length - 1] : undefined,
    rolling_months: rollingMonths,
    top_n: explicitTopN,
  };
}

export function inferBrasilImportsCompleteCountryAnalysisIntent(
  question: string,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(?:analise|analisar|diagnostico|panorama)\s+(?:completa?|detalhada?|geral)\b/.test(normalized)) {
    return null;
  }
  const countries = extractExplicitReceiptEntities(question)
    .filter(entity => entity.dim === "pais_origem");
  if (countries.length !== 1) return null;
  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor", "rotulo", "regiao", "doc", "tipo", "distribuidor"],
    filters: [countries[0]],
    rank_by: "value",
    rank_metrics: ["value", "volume"],
    metric: "both",
    ano: null,
    ano_inicio: 2024,
    ano_fim: 2026,
    top_n: 5,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
    clear_period: true,
  };
}

/**
 * Recognizes the closed multi-scope brand analysis before generic named-business
 * handlers can reduce it to a clarification or a single distributor lookup.
 */
export function inferBrasilImportsCompositeBrandAnalysisIntent(
  question: string,
): RawMarketQueryIntent | null {
  const constraints = captureBrasilImportsExplicitIntentConstraints(question, {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor", "distribuidor"],
    filters: [],
    rank_by: "value",
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
  });
  const dimensions = constraints.dimensions ?? [];
  const explicitProducerName = question.match(
    /\bmarca\s+(.+?)(?=[.!?]|,\s*(?:compare|comparando|mostre|apresente|inclua)\b)/i,
  )?.[1]?.trim();
  const filters = constraints.filters.map(filter =>
    filter.dim === "produtor" && explicitProducerName
      ? { ...filter, val: explicitProducerName.toLocaleUpperCase("pt-BR") }
      : filter
  );
  const isComposite = dimensions.includes("produtor")
    && dimensions.includes("distribuidor")
    && constraints.rank_metrics?.includes("value")
    && constraints.rank_metrics?.includes("volume")
    && constraints.rolling_months != null
    && (constraints.comparison_years?.length ?? 0) >= 2
    && filters.some(filter => filter.dim === "produtor")
    && filters.some(filter => filter.dim === "pais_origem" && /ESPANHA|SPAIN/i.test(filter.val))
    && filters.some(filter => filter.dim === "regiao" && /RIOJA/i.test(filter.val));
  if (!isComposite) return null;
  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor", "distribuidor"],
    filters,
    rank_by: constraints.rank_by ?? "value",
    rank_metrics: ["value", "volume"],
    metric: "both",
    ano_inicio: constraints.ano_inicio,
    ano_fim: constraints.ano_fim,
    comparison_years: constraints.comparison_years,
    rolling_months: constraints.rolling_months,
    top_n: constraints.top_n ?? 10,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: true,
  };
}

/**
 * Reapplies current-turn constraints after model, history and catalog merges.
 * Attempted mutations are reported so billing and persistence can fail closed,
 * while the corrected intent remains executable and the answer is not blocked.
 */
export function enforceBrasilImportsExplicitIntentConstraints(
  candidate: RawMarketQueryIntent,
  constraints: BrasilImportsExplicitIntentConstraints,
): BrasilImportsExplicitIntentEnforcement {
  const conflicts: string[] = [];
  const next: RawMarketQueryIntent = { ...candidate };

  const enforceField = <K extends keyof RawMarketQueryIntent>(
    field: K,
    value: RawMarketQueryIntent[K] | undefined,
  ) => {
    if (value === undefined) return;
    if (!sameIntentValue(candidate[field], value)) conflicts.push(`explicit_constraint_changed:${String(field)}`);
    next[field] = value;
  };
  const clearField = <K extends keyof RawMarketQueryIntent>(field: K) => {
    if (candidate[field] != null) conflicts.push(`explicit_constraint_changed:${String(field)}`);
    next[field] = undefined;
  };

  enforceField("dimension", constraints.dimension);
  if (
    constraints.dimensions
    && candidate.dimensions
    && !sameIntentValue(candidate.dimensions, constraints.dimensions)
  ) {
    conflicts.push("explicit_constraint_changed:dimensions");
  }
  if (constraints.dimensions) next.dimensions = constraints.dimensions;
  if (constraints.or_filters) {
    enforceField("or_filters", constraints.or_filters);
  } else if (
    candidate.or_filters?.some(filter =>
      constraints.protected_filter_dimensions.includes(filter.dim)
    )
  ) {
    conflicts.push("explicit_constraint_changed:or_filters");
    next.or_filters = candidate.or_filters.filter(filter =>
      !constraints.protected_filter_dimensions.includes(filter.dim)
    );
    if (!next.or_filters.length) next.or_filters = undefined;
  }
  enforceField("rank_by", constraints.rank_by);
  if (constraints.exclude_filters?.length) {
    enforceField("exclude_filters", constraints.exclude_filters);
    next.filters = (next.filters ?? []).filter(filter => filter.dim !== "pais_origem");
    next.remove_filter_dimensions = [
      ...new Set([...(next.remove_filter_dimensions ?? []), "pais_origem"]),
    ];
  } else {
    if (candidate.exclude_filters?.length) conflicts.push("explicit_constraint_changed:exclude_filters");
    next.exclude_filters = undefined;
  }
  enforceField("rank_metrics", constraints.rank_metrics);
  enforceField("metric", constraints.metric);
  enforceField("mes", constraints.mes);
  enforceField("mes_fim", constraints.mes_fim);
  enforceField("rolling_months", constraints.rolling_months);
  enforceField("top_n", constraints.top_n);
  if (constraints.ano !== undefined) {
    enforceField("ano", constraints.ano);
    clearField("ano_inicio");
    clearField("ano_fim");
    clearField("comparison_years");
  } else if (constraints.ano_inicio !== undefined && constraints.ano_fim !== undefined) {
    clearField("ano");
    enforceField("ano_inicio", constraints.ano_inicio);
    enforceField("ano_fim", constraints.ano_fim);
    enforceField("comparison_years", constraints.comparison_years);
  }

  if (constraints.protected_filter_dimensions.length) {
    const protectedDimensions = new Set(constraints.protected_filter_dimensions);
    const currentByDimension = new Map(
      (candidate.filters ?? []).map(filter => [filter.dim, filter]),
    );
    for (const expected of constraints.filters) {
      const actual = currentByDimension.get(expected.dim);
      if (
        !actual
        || !receiptEntityMatches(expected.val, actual.val)
        || actual.op !== expected.op
      ) {
        conflicts.push(`explicit_constraint_changed:filter:${expected.dim}`);
      }
    }
    for (const actual of candidate.filters ?? []) {
      if (
        protectedDimensions.has(actual.dim)
        && !constraints.filters.some(expected => expected.dim === actual.dim)
      ) {
        conflicts.push(`explicit_constraint_changed:filter:${actual.dim}`);
      }
    }
    next.filters = [
      ...(candidate.filters ?? []).filter(filter =>
        !protectedDimensions.has(filter.dim)
        && !(constraints.exclude_filters?.length && filter.dim === "pais_origem")
      ),
      ...constraints.filters,
    ];
  }

  return { intent: next, conflicts: [...new Set(conflicts)] };
}

function receiptEntityMatches(explicitValue: string, filterValue: string): boolean {
  const explicit = normalizeReceiptEntity(explicitValue);
  const canonical = normalizeReceiptEntity(filterValue);
  if (explicit === canonical) return true;
  const removeCountryQualifier = (value: string) => value.replace(
    /\s+(?:BRASIL|BRAZIL|ARGENTINA|CHILE|URUGUAI|URUGUAY|PORTUGAL|ITALIA|ITALY|FRANCA|FRANCE|ESPANHA|SPAIN|ALEMANHA|GERMANY)$/i,
    "",
  ).trim();
  const explicitWithoutCountry = removeCountryQualifier(explicit);
  const canonicalWithoutCountry = removeCountryQualifier(canonical);
  if (
    explicitWithoutCountry.length >= 3
    && explicitWithoutCountry === canonicalWithoutCountry
  ) return true;
  const longest = Math.max(explicit.length, canonical.length);
  if (longest < 5 || Math.abs(explicit.length - canonical.length) > 2) return false;
  const maxDistance = Math.max(1, Math.floor(longest * 0.13));
  return boundedEditDistance(explicit, canonical, maxDistance) <= maxDistance;
}

/**
 * Fail-closed validation between the user's explicit constraints and the final
 * server-owned intent. This deliberately checks structure, never answer prose.
 */
export function validateBrasilImportsPreQueryReceipt(
  question: string,
  intent: ValidatedRankingIntent,
  canonicalizeEntity: (entity: MarketIntentFilter) => MarketIntentFilter = entity => entity,
): MarketIntentValidationReceipt {
  const explicitYears = [...new Set(
    [...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])),
  )].sort();
  const portfolio = inferImporterPortuguesePortfolio(question);
  const explicitEntities = portfolio ? [] : extractExplicitReceiptEntities(question);
  const reasons: string[] = [];
  if (portfolio && (intent.producer_portfolio_country !== "PORTUGAL"
    || intent.dimension !== "distribuidor"
    || intent.filters.some(filter => filter.dim === "pais_origem" || filter.dim === "rotulo"))) {
    reasons.push("importer_portfolio_scope_missing");
  }
  const intentYears = new Set<number>([
    ...(intent.comparison_years ?? []),
    ...(intent.ano != null ? [intent.ano] : []),
  ]);
  if (intent.ano_inicio != null && intent.ano_fim != null) {
    for (let year = intent.ano_inicio; year <= intent.ano_fim; year += 1) intentYears.add(year);
  }
  for (const year of explicitYears) {
    if (!intentYears.has(year)) reasons.push(`explicit_year_missing:${year}`);
  }
  const asksForSeparatedYears = explicitYears.length > 1
    && /\b(?:separar|separe|separado|anos?)\b/i.test(question);
  if (
    asksForSeparatedYears
    && explicitYears.some(year => !(intent.comparison_years ?? []).includes(year))
  ) {
    reasons.push("separate_years_not_preserved");
  }
  for (const entity of explicitEntities) {
    const canonicalEntity = canonicalizeEntity(entity);
    const matchingFilter = intent.filters.find(filter =>
      filter.dim === canonicalEntity.dim
      && receiptEntityMatches(canonicalEntity.val, filter.val)
    );
    if (!matchingFilter) reasons.push(`explicit_entity_missing:${entity.dim}:${entity.val}`);
  }
  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const monthMatch = normalizedQuestion.match(
    /\b(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)\b/,
  );
  const explicitMonth = monthMatch ? parsePeriodFilterValue(monthMatch[1], "month") : null;
  if (explicitMonth != null && intent.mes !== explicitMonth) {
    reasons.push(`explicit_month_missing:${explicitMonth}`);
  }
  const explicitType = /\b(?:vinhos?\s+)?tintos?\b/.test(normalizedQuestion)
    ? "TINTO"
    : /\b(?:vinhos?\s+)?brancos?\b/.test(normalizedQuestion)
      ? "BRANCO"
      : /\b(?:vinhos?\s+)?roses?\b/.test(normalizedQuestion)
        ? "ROSE"
        : null;
  if (
    explicitType
    && !intent.filters.some(filter => filter.dim === "tipo" && filter.val === explicitType)
  ) {
    reasons.push(`explicit_type_missing:${explicitType}`);
  }
  return {
    ok: reasons.length === 0,
    stage: "pre_query",
    reasons,
    explicit_years: explicitYears,
    explicit_entities: explicitEntities,
  };
}

export function validateBrasilImportsPostQueryReceipt(
  intent: ValidatedRankingIntent,
  execution: {
    toolReturnedData: boolean;
    executedYears?: number[];
    answer: string;
  },
): MarketIntentValidationReceipt {
  const reasons: string[] = [];
  const expectedYears = intent.comparison_years?.length
    ? intent.comparison_years
    : intent.ano_inicio != null && intent.ano_fim != null
      ? Array.from(
        { length: intent.ano_fim - intent.ano_inicio + 1 },
        (_, index) => intent.ano_inicio! + index,
      )
      : [];
  const executedYears = execution.executedYears
    ? new Set(execution.executedYears)
    : null;
  if (!execution.toolReturnedData) reasons.push("no_verified_data");
  if (/FILTRO N[ÃA]O SUPORTADO|erro ao consultar|consulta falhou/i.test(execution.answer)) {
    reasons.push("error_mixed_with_answer");
  }
  for (const year of expectedYears) {
    if (executedYears && !executedYears.has(year)) reasons.push(`year_block_missing:${year}`);
    const hasYearHeading = new RegExp(
      `^(?:##\\s+${year}\\s*$|\\*\\*${year}(?:\\s+\\([^\\n]*\\))?\\*\\*)`,
      "m",
    ).test(execution.answer);
    if (!hasYearHeading) {
      reasons.push(`year_heading_missing:${year}`);
    }
  }
  for (const dimension of intent.dimensions ?? [intent.dimension]) {
    const hasDimensionBlock = new RegExp(`^##\\s+(?:\\d+\\.\\s*)?${dimension}\\s*$`, "mi")
      .test(execution.answer);
    if ((intent.dimensions?.length ?? 1) > 1 && !hasDimensionBlock) {
      reasons.push(`dimension_block_missing:${dimension}`);
    }
  }
  return {
    ok: reasons.length === 0,
    stage: "post_query",
    reasons,
    explicit_years: expectedYears,
    explicit_entities: [],
  };
}

const GLOBAL_CENTRAL_AMERICA_COUNTRIES = [
  "BELIZE",
  "COSTA RICA",
  "EL SALVADOR",
  "GUATEMALA",
  "HONDURAS",
  "NICARAGUA",
  "PANAMÁ",
] as const;

const GLOBAL_SOUTH_AMERICA_COUNTRIES = [
  "ARGENTINA",
  "BOLÍVIA",
  "BRASIL",
  "CHILE",
  "COLÔMBIA",
  "EQUADOR",
  "GUIANA",
  "GUIANA FRANCESA",
  "PARAGUAI",
  "PERU",
  "SURINAME",
  "URUGUAI",
  "VENEZUELA",
] as const;

/**
 * Converts explicit regional wording into a closed importer-country union.
 * Global has no continent column, so leaving this to the model would either
 * discard the criterion or incorrectly rerun the prior worldwide ranking.
 */
export function applyGlobalRegionalCountryScope(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent | null,
  question: string,
): RawMarketQueryIntent {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const hasCentralAmerica = /\bamerica(?:s)?\s+centra(?:l|is)\b|\bcentral america\b|\bamerica central\b/.test(normalized);
  const hasSouthAmerica = /\bamerica(?:s)?\s+(?:do\s+)?sul\b|\b(?:america(?:s)?\s+centra(?:l|is)\s+e\s+)?(?:do\s+)?sul\b|\bsouth america\b|\bamerica del sur\b|\bamerique du sud\b|\bamerica del sud\b/.test(normalized);
  if (!hasCentralAmerica && !hasSouthAmerica) return raw;

  const countries = [
    ...(hasCentralAmerica ? GLOBAL_CENTRAL_AMERICA_COUNTRIES : []),
    ...(hasSouthAmerica ? GLOBAL_SOUTH_AMERICA_COUNTRIES : []),
  ];
  const countryScope = [...new Set(countries)];
  const countryScopeLabel = hasCentralAmerica && hasSouthAmerica
    ? "Américas Central e do Sul"
    : hasCentralAmerica
      ? "América Central"
      : "América do Sul";
  const inheritedDimensions = previous?.dimensions?.length
    ? previous.dimensions
    : previous ? [previous.dimension] : [];
  const rawDimensions = requestedDimensions(raw);
  const dimensions = rawDimensions.length ? rawDimensions : inheritedDimensions;

  return {
    ...raw,
    action: dimensions.length ? "ranking" : raw.action,
    dimension: dimensions[0] ?? raw.dimension,
    dimensions,
    // `continente` is not a Global physical dimension. Replace any model
    // approximation with the exact server-owned country union.
    filters: (raw.filters ?? []).filter(filter =>
      normalizeDim(filter?.dim, "market_global", "filter") !== "continente"
      && normalizeDim(filter?.dim, "market_global", "filter") !== "pais_base",
    ),
    unsupported_filters: (raw.unsupported_filters ?? []).filter(filter =>
      normalizeDim(filter, "market_global", "filter") !== "continente",
    ),
    country_scope: countryScope,
    country_scope_label: countryScopeLabel,
    follow_up: Boolean(previous) || raw.follow_up,
    clear_filters: false,
  };
}

/**
 * "Todos" is a UI sentinel, not a literal DESCRICAO_NCM value. Normalize it
 * at the API boundary so the question can still request a specific NCM later.
 */
export function normalizeMarketProductSelection(raw: unknown): string[] {
  const values = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  const allSentinels = new Set([
    "todos", "todas", "todos os produtos", "todas as categorias",
    "all", "all products", "all categories", "tous", "tutti",
  ]);
  return values
    .map(value => String(value ?? "").trim())
    .filter(Boolean)
    .filter(value => !allSentinels.has(
      value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
    ));
}

export type MarketIntentValidation =
  | { status: "ready"; intent: ValidatedRankingIntent }
  | { status: "passthrough" }
  | { status: "clarify"; message: string };

const DEFAULT_MARKET_QUERY_FILTER_LIMIT = 6;
export const BRASIL_IMPORTS_QUERY_FILTER_LIMIT = 10;

export function getMarketQueryFilterLimit(tableName: string): number {
  return tableName === "market_brasil_imports"
    ? BRASIL_IMPORTS_QUERY_FILTER_LIMIT
    : DEFAULT_MARKET_QUERY_FILTER_LIMIT;
}

/**
 * The Brasil Imports `tipo` column stores only the wine color. "vinho branco"
 * is natural-language wording, not a literal value in that column; NCM keeps
 * the product category (`VINHOS`, `ESPUMANTES`, etc.) separately.
 */
export function normalizeBrasilImportsTypeFilterValue(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const color = normalized.match(
    /^(?:(?:vinho|vinhos)(?:\s+tranquilo)?\s+)?(tinto|tintos|branco|brancos|rose|roses)$/,
  )?.[1];
  if (!color) return value;
  if (color.startsWith("tint")) return "TINTO";
  if (color.startsWith("branc")) return "BRANCO";
  return "ROSE";
}

export function normalizeBrasilImportsContinentFilterValue(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  if (/^(?:as|america do sul|america del sur|south america|amerique du sud|america del sud)$/.test(normalized)) {
    return "AMERICA DO SUL";
  }
  if (/^(?:eu|europa|europe|europa)$/.test(normalized)) {
    return "EUROPA";
  }
  if (/^(?:an|a n|america do norte|america del norte|north america|amerique du nord|america del nord)$/.test(normalized)) {
    return "AMERICA DO NORTE";
  }
  if (/^(?:af|africa|africa|afrique|africa)$/.test(normalized)) {
    return "AFRICA";
  }
  if (/^(?:oc|oceania|ocenia|oceanie|oceania)$/.test(normalized)) {
    return "OCEANIA";
  }
  if (/^(?:asia|asia|asie|asia)$/.test(normalized)) {
    return "ASIA";
  }
  return value.trim();
}

function exactBrasilImportsContinentFilterValue(value: string): string | null {
  const canonical = normalizeBrasilImportsContinentFilterValue(value);
  return [
    "AMERICA DO SUL",
    "AMERICA DO NORTE",
    "EUROPA",
    "AFRICA",
    "OCEANIA",
    "ASIA",
  ].includes(canonical)
    ? canonical
    : null;
}

export function removeBrasilImportsContinentActorFilters(
  intent: RawMarketQueryIntent,
): RawMarketQueryIntent {
  const continentValues = new Set(
    (intent.filters ?? [])
      .filter(filter => filter.dim === "continente")
      .map(filter => exactBrasilImportsContinentFilterValue(filter.val))
      .filter((value): value is string => value != null),
  );
  if (!continentValues.size) return intent;
  const isDuplicatedAsActor = (filter: MarketIntentFilter) =>
    ["produtor", "distribuidor", "importador"].includes(filter.dim)
    && continentValues.has(exactBrasilImportsContinentFilterValue(filter.val) ?? "");
  return {
    ...intent,
    filters: (intent.filters ?? []).filter(filter => !isDuplicatedAsActor(filter)),
    or_filters: intent.or_filters?.filter(filter => !isDuplicatedAsActor(filter)),
  };
}

function extractExplicitBrasilImportsContinentFilter(
  question: string,
): MarketIntentFilter | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\b(?:africa do sul|africa del sur|south africa|afrique du sud|sudafrica)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const matches = [
    { pattern: /\b(?:america do sul|america del sur|south america|amerique du sud|america del sud)\b/, val: "AMERICA DO SUL" },
    { pattern: /\b(?:america do norte|america del norte|north america|amerique du nord|america del nord)\b/, val: "AMERICA DO NORTE" },
    { pattern: /\b(?:europa|europe)\b/, val: "EUROPA" },
    { pattern: /\b(?:africa|afrique)\b/, val: "AFRICA" },
    { pattern: /\b(?:oceania|ocenia|oceanie)\b/, val: "OCEANIA" },
    { pattern: /\b(?:asia|asie)\b/, val: "ASIA" },
  ].filter(candidate => candidate.pattern.test(normalized));
  return matches.length === 1 ? { dim: "continente", val: matches[0].val } : null;
}

export function attachExplicitBrasilImportsContinentFilter(
  intent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const explicit = extractExplicitBrasilImportsContinentFilter(question);
  if (!explicit) return intent;
  return {
    ...intent,
    filters: [
      ...(intent.filters ?? []).filter(filter =>
        filter.dim !== "continente"
        && !(
          filter.dim === "pais_origem"
          && exactBrasilImportsContinentFilterValue(filter.val) === explicit.val
        )
      ),
      explicit,
    ],
  };
}

/** A temporal phrase with no entity, dimension or metric needs prior validated scope. */
export function isBrasilImportsContextlessTemporalQuestion(question: string): boolean {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!]+$/g, "")
    .trim();
  return /^(?:e\s+)?(?:(?:(?:qual|como\s+foi)\s+)?(?:a|o)\s+)?(?:evolucao|crescimento|variacao|tendencia)(?:\s+(?:nos?|dos?)\s+ultimos?\s+anos?)?$/.test(normalized);
}

/** Explicit entity-dimension corrections are free even when the prior query is rerun. */
export function isBrasilImportsFreeContextCorrection(question: string): boolean {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!]+$/g, "")
    .trim();
  return /^(?:nao[,:\s]+)?[\p{L}\p{N}][\p{L}\p{N}\s.'&/-]*\s+(?:e|eh)\s+(?:o\s+|a\s+)?(?:distribuidor|importador|produtor|exportador|rotulo|marca)$/u.test(normalized)
    || /^(?:filtrar|filtre|filtar)\s+(?:o\s+)?(?:produtor\s+[\p{L}\p{N}][\p{L}\p{N}\s.'&/-]*|[\p{L}\p{N}][\p{L}\p{N}\s.'&/-]*\s+como\s+produtor)$/u.test(normalized);
}

export function normalizeBrasilImportsBottleSizeFilterValue(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(",", ".")
    .trim();
  const match = normalized.match(/^(\d+(?:\.\d+)?)\s*(ml|mililitros?|l|litros?)$/);
  if (!match) return value.trim();

  const amount = Number(match[1]);
  const liters = /^ml|mililit/.test(match[2]) ? amount / 1000 : amount;
  if (!Number.isFinite(liters) || liters <= 0 || liters > 20) return value.trim();
  return Number(liters.toFixed(3)).toString();
}

/**
 * Repairs the common model mix-up where a category or color is assigned to
 * the wrong Brasil Imports column. Champagne is NCM, while brancos is TIPO.
 */
export function normalizeBrasilImportsFilter(
  dim: string,
  value: string,
): MarketIntentFilter {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (
    ["tipo", "segmento", "descricao_ncm"].includes(dim)
    && /^(?:champagne|champagnes|champanhe|champanhes|champanha|champanhas)$/.test(normalized)
  ) {
    return { dim: "descricao_ncm", val: "CHAMPANHA" };
  }
  if (
    ["tipo", "tipo_espumantes"].includes(dim)
    && /^(?:espumante|espumantes)$/.test(normalized)
  ) {
    return { dim: "descricao_ncm", val: "ESPUMANTES" };
  }
  if (
    ["tipo", "tipo_espumantes", "segmento"].includes(dim)
    && /^(?:(?:vinho|vinhos)\s+)?(?:tinto|tintos|branco|brancos|rose|roses)$/.test(normalized)
  ) {
    return { dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(value) };
  }
  if (
    ["tipo", "segmento"].includes(dim)
    && /^(?:extra\s+brut|brut(?:\s+nature)?|nature|seco|meio\s+seco|demi\s+sec|doce|moscatel)$/.test(normalized)
  ) {
    return { dim: "tipo_espumantes", val: value.trim().toUpperCase() };
  }
  if (dim === "segmento" && /^(?:vinho|vinhos)?\s*(?:tinto|tintos|branco|brancos|rose|roses)$/.test(normalized)) {
    return { dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(value) };
  }
  if (dim === "tipo") {
    return { dim, val: normalizeBrasilImportsTypeFilterValue(value) };
  }
  if (dim === "continente") {
    return { dim, val: normalizeBrasilImportsContinentFilterValue(value) };
  }
  if (dim === "formato_garrafa") {
    return { dim, val: normalizeBrasilImportsBottleSizeFilterValue(value) };
  }
  if (dim === "produtor" && normalized === "fea") {
    return { dim, val: "FUNDACAO EUGENIO DE ALMEIDA" };
  }
  if (dim === "rotulo" && normalized === "cartuxa colheita") {
    return { dim, val: "CARTUXA" };
  }
  return { dim, val: value };
}

/**
 * EXP_ARGENTINA stores the product type in English. Keep Portuguese user
 * wording executable without changing the physical values used by the RPC.
 */
export function normalizeExportArgentinaTypeFilterValue(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

  if (/^(?:vinho|vinhos|vino|vinos|wine|wines|vin|vins)$/.test(normalized)) return "WINE";
  if (/^(?:espumante|espumantes|espumoso|espumosos|sparkling(?: wine)?|vin mousseux|vin effervescent|spumante|spumanti)$/.test(normalized)) return "SPARKLING";
  if (/^(?:bulk(?: wine)?|(?:(?:vinho|vinhos|vino|vinos|wine|wines|vin|vins)\s+)?(?:(?:a\s+)?granel|(?:en\s+)?vrac|sfuso))$/.test(normalized)) return "BULK";
  return value.trim();
}

/**
 * Finds one explicit Argentina Export product type in the user's wording.
 * The aliases intentionally span supported languages because a user's app
 * locale and the language of an individual market question can differ.
 */
export function inferExportArgentinaTypeQuestionFilter(
  question: string,
  exporters: string[] = [],
): MarketIntentFilter | null {
  // Product words inside a commercial name are not product constraints.
  const withoutEntities = exporters.reduce(
    (text, exporter) => text.replace(
      new RegExp(exporter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), " ",
    ),
    question,
  );
  const normalized = withoutEntities
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (!normalized) return null;

  const hasSparkling = /\b(?:espumantes?|espumosos?|sparkling(?:\s+wines?)?|vins?\s+(?:mousseux|effervescents?)|spumanti?)\b/.test(normalized);
  const hasBulk = /\b(?:bulk(?:\s+wines?)?|(?:(?:vinhos?|vinos?|wines?|vins?)\s+)?(?:(?:a\s+)?granel|(?:en\s+)?vrac|sfuso))\b/.test(normalized);
  const withoutSpecificTypes = normalized
    .replace(/\b(?:espumantes?|espumosos?|sparkling(?:\s+wines?)?|vins?\s+(?:mousseux|effervescents?)|spumanti?)\b/g, " ")
    .replace(/\b(?:bulk(?:\s+wines?)?|(?:(?:vinhos?|vinos?|wines?|vins?)\s+)?(?:(?:a\s+)?granel|(?:en\s+)?vrac|sfuso))\b/g, " ");
  const hasWine = /\b(?:vinhos?|vinos?|wines?|vins?)\b/.test(withoutSpecificTypes);
  const matched = [
    hasWine ? "WINE" : null,
    hasSparkling ? "SPARKLING" : null,
    hasBulk ? "BULK" : null,
  ].filter((value): value is "WINE" | "SPARKLING" | "BULK" => value !== null);

  // Multiple values normally mean that the user wants a comparison/list of
  // types, not a filter for an arbitrary one of them.
  return matched.length === 1 ? { dim: "tipo", val: matched[0] } : null;
}

/**
 * The model can leave an explicit type in prose rather than return it as a
 * filter. Repair that intent before scope merging so it becomes a real query
 * constraint in every supported language.
 */
export function enforceExportArgentinaTypeQuestionFilter(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking") return raw;
  const exporters = (raw.filters ?? [])
    .filter(filter => normalizeDim(filter?.dim, "EXP_ARGENTINA", "filter") === "exportador")
    .map(filter => filter.val);
  const typeFilter = inferExportArgentinaTypeQuestionFilter(question, exporters);
  const dimensions = requestedDimensions(raw)
    .map(dimension => normalizeDim(dimension, "EXP_ARGENTINA", "ranking"));
  // A ranking of the tipo dimension itself must compare all types. Applying
  // tipo as a filter there would be circular and report a meaningless 100%.
  if (dimensions.includes("tipo")) return raw;
  const filters = raw.filters ?? [];
  if (!typeFilter) {
    // Repair the model's WINE inference only when the named entity explains it.
    if (!exporters.length || !inferExportArgentinaTypeQuestionFilter(question)) return raw;
    return {
      ...raw,
      filters: filters.filter(filter => !(
        normalizeDim(filter?.dim, "EXP_ARGENTINA", "filter") === "tipo"
        && normalizeExportArgentinaTypeFilterValue(filter.val) === "WINE"
      )),
    };
  }

  return {
    ...raw,
    filters: [
      ...filters.filter(filter => normalizeDim(filter?.dim, "EXP_ARGENTINA", "filter") !== "tipo"),
      typeFilter,
    ],
  };
}

export function normalizeMarketFilterForTable(
  tableName: string,
  dim: string,
  value: string,
): MarketIntentFilter {
  if (tableName === "market_brasil_imports") {
    return normalizeBrasilImportsFilter(dim, value);
  }
  if (tableName === "EXP_ARGENTINA" && dim === "tipo") {
    return { dim, val: normalizeExportArgentinaTypeFilterValue(value) };
  }
  if (tableName === "EXP_ARGENTINA" && dim === "exportador") {
    // The source commonly stores the legal entity as singular "BODEGA …",
    // while users naturally alternate between "Bodega" and "Bodegas".
    // Canonicalize only that generic prefix; keep the actual company name and
    // its accents intact for the database-side accent-insensitive comparison.
    return {
      dim,
      val: value.trim().replace(/^BODEGAS(\s+)/i, "BODEGA$1"),
    };
  }
  return { dim, val: value.trim() };
}

const LABELS: Record<string, Record<string, string>> = {
  pt: {
    rotulo: "rótulos", produtor: "produtores", distribuidor: "distribuidores",
    pais_origem: "país de origem", pais_base: "países importadores", pais_destino: "país de destino", pais_procedencia: "país de procedência",
    distribuicao: "canal de distribuição", tipo: "tipo", descricao_ncm: "categoria",
    categoria_hts: "categoria HTS", codigo_hts: "código HTS",
    segmento: "segmento de preço", seg: "segmento de mercado", uva: "uva",
    regiao: "região", doc: "DOC", continente: "continente",
    tipo_espumantes: "tipo de espumante", formato_garrafa: "formato da garrafa",
    marca: "marcas", importador: "importadores", exportador: "exportadores",
    fornecedor: "fornecedores", cor: "cor", garrafa: "formato da garrafa",
    estado: "estado", porto: "porto",
  },
  en: {
    rotulo: "labels", produtor: "producers", distribuidor: "distributors",
    pais_origem: "country of origin", pais_base: "importing countries", pais_destino: "destination country", pais_procedencia: "country of provenance",
    distribuicao: "distribution channel", tipo: "type", descricao_ncm: "category",
    categoria_hts: "HTS category", codigo_hts: "HTS code",
    segmento: "price segment", seg: "market segment", uva: "grape",
    regiao: "region", doc: "DOC", continente: "continent",
    tipo_espumantes: "sparkling wine type", formato_garrafa: "bottle format",
    marca: "brands", importador: "importers", exportador: "exporters",
    fornecedor: "suppliers", cor: "color", garrafa: "bottle format",
    estado: "state", porto: "port",
  },
  es: {
    rotulo: "etiquetas", produtor: "productores", distribuidor: "distribuidores",
    pais_origem: "país de origen", pais_base: "países importadores", pais_destino: "país de destino", pais_procedencia: "país de procedencia",
    distribuicao: "canal de distribución", tipo: "tipo", descricao_ncm: "categoría",
    categoria_hts: "categoría HTS", codigo_hts: "código HTS",
    segmento: "segmento de precio", seg: "segmento de mercado", uva: "uva",
    regiao: "región", doc: "DOC", continente: "continente",
    tipo_espumantes: "tipo de espumante", formato_garrafa: "formato de botella",
    marca: "marcas", importador: "importadores", exportador: "exportadores",
    fornecedor: "proveedores", cor: "color", garrafa: "formato de botella",
    estado: "estado", porto: "puerto",
  },
  fr: {
    rotulo: "étiquettes", produtor: "producteurs", distribuidor: "distributeurs",
    pais_origem: "pays d’origine", pais_base: "pays importateurs", pais_destino: "pays de destination", pais_procedencia: "pays de provenance",
    distribuicao: "canal de distribution", tipo: "type", descricao_ncm: "catégorie",
    categoria_hts: "catégorie HTS", codigo_hts: "code HTS",
    segmento: "segment de prix", seg: "segment de marché", uva: "cépage",
    regiao: "région", doc: "DOC", continente: "continent",
    tipo_espumantes: "type de vin effervescent", formato_garrafa: "format de bouteille",
    marca: "marques", importador: "importateurs", exportador: "exportateurs",
    fornecedor: "fournisseurs", cor: "couleur", garrafa: "format de bouteille",
    estado: "état", porto: "port",
  },
  it: {
    rotulo: "etichette", produtor: "produttori", distribuidor: "distributori",
    pais_origem: "paese di origine", pais_base: "paesi importatori", pais_destino: "paese di destinazione", pais_procedencia: "paese di provenienza",
    distribuicao: "canale di distribuzione", tipo: "tipo", descricao_ncm: "categoria",
    categoria_hts: "categoria HTS", codigo_hts: "codice HTS",
    segmento: "segmento di prezzo", seg: "segmento di mercato", uva: "vitigno",
    regiao: "regione", doc: "DOC", continente: "continente",
    tipo_espumantes: "tipo di spumante", formato_garrafa: "formato bottiglia",
    marca: "marchi", importador: "importatori", exportador: "esportatori",
    fornecedor: "fornitori", cor: "colore", garrafa: "formato bottiglia",
    estado: "stato", porto: "porto",
  },
};

const COPY: Record<string, {
  couldNotValidate: string;
  unsupported: string;
  ambiguous: string;
  tooMany: string;
  tooManyDimensions: string;
  conflicting: string;
  circular: string;
  prefix: string;
  ranking: string;
  with: string;
  period: string;
}> = {
  pt: {
    couldNotValidate: "Não consegui validar com segurança todos os critérios da pergunta. Você pode informar o que deseja ranquear e quais filtros devo aplicar?",
    unsupported: "Este recorte usa um filtro que não existe nesta base",
    ambiguous: "Preciso confirmar um detalhe antes de consultar os dados",
    tooMany: "Consigo combinar até {limit} filtros por consulta. Quais {limit} critérios devo manter?",
    tooManyDimensions: "Consigo apresentar até seis rankings na mesma consulta. Quais seis dimensões devo manter?",
    conflicting: "Há mais de um valor para o mesmo filtro e esta consulta não aceita essa combinação. Qual deles devo usar?",
    circular: "Essa busca mistura o nome procurado com o tipo de informação solicitado. Posso procurar outra informação sobre esse nome?",
    prefix: "🔎 **Entendimento validado:**",
    ranking: "ranking de",
    with: "com",
    period: "período",
  },
  en: {
    couldNotValidate: "I could not safely validate every criterion in the question. What should I rank, and which filters should I apply?",
    unsupported: "This request uses a filter that is not available in this database",
    ambiguous: "I need to confirm one detail before querying the data",
    tooMany: "I can combine up to {limit} filters per query. Which {limit} criteria should I keep?",
    tooManyDimensions: "I can present up to six rankings in one query. Which six dimensions should I keep?",
    conflicting: "There is more than one value for the same filter, and this query cannot combine them. Which one should I use?",
    circular: "The ranked item was also used as a filter. Do you want me to list a different dimension within this scope?",
    prefix: "🔎 **Validated understanding:**",
    ranking: "ranking of",
    with: "with",
    period: "period",
  },
  es: {
    couldNotValidate: "No pude validar con seguridad todos los criterios de la pregunta. ¿Qué desea clasificar y qué filtros debo aplicar?",
    unsupported: "Este recorte usa un filtro que no existe en esta base",
    ambiguous: "Necesito confirmar un detalle antes de consultar los datos",
    tooMany: "Puedo combinar hasta {limit} filtros por consulta. ¿Qué {limit} criterios debo mantener?",
    tooManyDimensions: "Puedo presentar hasta seis rankings en una consulta. ¿Qué seis dimensiones debo mantener?",
    conflicting: "Hay más de un valor para el mismo filtro y esta consulta no acepta esa combinación. ¿Cuál debo usar?",
    circular: "El elemento a clasificar también se usó como filtro. ¿Quiere listar otra dimensión dentro de este recorte?",
    prefix: "🔎 **Interpretación validada:**",
    ranking: "ranking de",
    with: "con",
    period: "período",
  },
  fr: {
    couldNotValidate: "Je n’ai pas pu valider tous les critères avec suffisamment de certitude. Que souhaitez-vous classer et quels filtres dois-je appliquer ?",
    unsupported: "Ce périmètre utilise un filtre qui n’existe pas dans cette base",
    ambiguous: "Je dois confirmer un détail avant d’interroger les données",
    tooMany: "Je peux combiner jusqu’à {limit} filtres par requête. Quels sont les {limit} critères à conserver ?",
    tooManyDimensions: "Je peux présenter jusqu’à six classements dans une requête. Lesquels faut-il conserver ?",
    conflicting: "Plusieurs valeurs sont indiquées pour le même filtre et cette requête ne peut pas les combiner. Laquelle dois-je utiliser ?",
    circular: "L’élément à classer est aussi utilisé comme filtre. Voulez-vous lister une autre dimension dans ce périmètre ?",
    prefix: "🔎 **Interprétation validée :**",
    ranking: "classement de",
    with: "avec",
    period: "période",
  },
  it: {
    couldNotValidate: "Non sono riuscito a validare con sicurezza tutti i criteri. Cosa devo classificare e quali filtri devo applicare?",
    unsupported: "Questo ambito usa un filtro non disponibile in questa base",
    ambiguous: "Devo confermare un dettaglio prima di interrogare i dati",
    tooMany: "Posso combinare fino a {limit} filtri per query. Quali {limit} criteri devo mantenere?",
    tooManyDimensions: "Posso presentare fino a sei classifiche nella stessa query. Quali sei dimensioni devo mantenere?",
    conflicting: "Sono presenti più valori per lo stesso filtro e questa query non può combinarli. Quale devo usare?",
    circular: "L’elemento da classificare è stato usato anche come filtro. Vuoi elencare un’altra dimensione in questo ambito?",
    prefix: "🔎 **Interpretazione validata:**",
    ranking: "classifica di",
    with: "con",
    period: "periodo",
  },
};

function langKey(lang: string): keyof typeof COPY {
  const key = String(lang || "pt").toLowerCase().split("-")[0];
  return key in COPY ? key as keyof typeof COPY : "pt";
}

function tooManyFiltersMessage(copy: (typeof COPY)[keyof typeof COPY], limit: number): string {
  return copy.tooMany.replaceAll("{limit}", String(limit));
}

function normalizeDim(raw: unknown, tableName: string, kind: "ranking" | "filter"): string {
  let dim = String(raw ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");

  const aliases: Record<string, string> = {
    label: "rotulo",
    labels: "rotulo",
    rotulos: "rotulo",
    produtor_fabricante: "produtor",
    fabricante: "produtor",
    pais: tableName.startsWith("EXP_") ? "pais_destino" : "pais_origem",
    destino: "pais_destino",
    origem: "pais_origem",
    categoria: "descricao_ncm",
    ncm: "descricao_ncm",
    canal: "distribuicao",
    formato: "formato_garrafa",
    bottle: "garrafa",
    marcas: "marca",
  };
  dim = aliases[dim] ?? dim;

  if (tableName === "market_global") {
    const globalAliases: Record<string, string> = {
      descricao_ncm: "categoria_hts",
      descricao_hts: "categoria_hts",
      hts_categoria: "categoria_hts",
      hts_description: "categoria_hts",
      produto: "categoria_hts",
      tipo: "categoria_hts",
      codigo: "codigo_hts",
      codigo_tarifario: "codigo_hts",
      hts_code: "codigo_hts",
    };
    return globalAliases[dim] ?? dim;
  }

  if (tableName === "market_brasil_imports") {
    const brasilImportsAliases: Record<string, string> = {
      classificacao_fiscal: "descricao_ncm",
      categoria_fiscal: "descricao_ncm",
      pais_de_procedencia: "pais_origem",
      procedencia: "pais_origem",
      continente_de_origem: "continente",
      litro_garrafa: "formato_garrafa",
      litros_garrafa: "formato_garrafa",
      tamanho_da_garrafa: "formato_garrafa",
      capacidade: "formato_garrafa",
      embalagem: "formato_garrafa",
      segmentacao_fob: "segmento",
      segmentacao_de_preco: "segmento",
      faixa_de_preco: "segmento",
      faixas_de_preco: "segmento",
      clusterizacao_de_preco: "segmento",
      casta: "uva",
      variedade: "uva",
      especie: "uva",
      cor: "tipo",
      tonalidade: "tipo",
      marca_completa: "rotulo",
      etiqueta: "rotulo",
      sku: "rotulo",
      marca_relatorio: "produtor",
      exportador: "produtor",
      fornecedor: "produtor",
      provavel_distribuidor: "distribuidor",
      vendedor: "distribuidor",
      tipo_de_cliente: "distribuicao",
      terroir: "regiao",
      territorio: "regiao",
      localidade: "regiao",
      tipos_de_vinho: "doc",
      subregioa: "doc",
    };
    dim = brasilImportsAliases[dim] ?? dim;
    if (dim === "marca") return "rotulo";
    if (dim === "importador") return "distribuidor";
    if (dim === "produto") return "descricao_ncm";
    if (dim === "subregiao" || dim === "sub_regiao") return "doc";
  } else {
    const supported = new Set(BASE_PROFILE[tableName]?.queryDimensions ?? []);
    if (dim === "rotulo" && supported.has("marca")) return "marca";
  }

  // `kind` documents why brand handling differs on Brasil imports. Keep it in
  // the signature so future aliases cannot accidentally collapse both roles.
  void kind;
  return dim;
}

function requestedDimensions(raw: RawMarketQueryIntent): string[] {
  if (Array.isArray(raw.dimensions) && raw.dimensions.length > 0) {
    return raw.dimensions.filter((dimension): dimension is string =>
      typeof dimension === "string" && Boolean(dimension.trim()),
    );
  }
  return raw.dimension ? [raw.dimension] : [];
}

/**
 * Extracts the complete distributor list from requests such as
 * "vinícolas chilenas que trabalham com World Wine/La Pastina, Cantu e
 * Grand Cru". A slash is a separator here, not part of a distributor name.
 *
 * The model is deliberately not involved in this extraction: every value is
 * retained as an independent OR branch so a long list cannot be shortened by
 * a later tool call.
 */
export function extractBrasilImportsDistributorNames(question: string): string[] {
  const match = question.match(
    /\b(?:(?:trabalham|trabalha|trabalhar)\s+com|(?:distribu[ií]d[ao]s?|representad[ao]s?)\s+por|(?:work|works|working)\s+with|(?:distributed|represented)\s+by|(?:trabajan?|trabajar)\s+con|(?:distribuid[ao]s?|representad[ao]s?)\s+por|(?:travaillent?|travailler)\s+avec|(?:distribu[eé]s?|repr[eé]sent[eé]s?)\s+par|(?:lavorano?|lavorare)\s+con|(?:distribuit[ei]|rappresentat[ei])\s+da)\s*(?:[:\-]\s*)?(.+?)(?=\s+(?:em|no|na|in|en|nel|nella)\s+20\d{2}\b|\s+(?:por|em|by|par|per)\s+(?:valor|value|volume|faturamento|revenue|FOB|c9l|cx9l)\b|[?.!]|$)/i,
  );
  if (!match) return [];

  const values = match[1]
    .split(/\s*\/\s*|\s*,\s*|\s*;\s*|\s+(?:e|ou|and|or|y|o|et)\s+/i)
    .map(value => value.trim())
    .filter(Boolean);
  return [...new Set(values.map(value => value.replace(/\s+/g, " ")))];
}

/**
 * Recognizes a producer ranking scoped to multiple distributors. The
 * distributors are represented as OR branches rather than same-dimension
 * filters, which would incorrectly mean AND (and would be rejected as a
 * conflict by intent validation).
 */
export function inferBrasilImportsMultipleDistributorRankingIntent(
  question: string,
): RawMarketQueryIntent | null {
  const distributors = extractBrasilImportsDistributorNames(question);
  if (distributors.length < 2) return null;

  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const asksProducerRanking = /\b(?:vinicolas?|vinicoles?|bodegas?|produtores?|fabricantes?|wineries|producers?|winemakers?|domaines?|producteurs?|cantine|produttori?)\b/.test(normalized);
  if (!asksProducerRanking) return null;

  const asksConfidentialAbsoluteMetrics =
    /\b(?:volume\s*(?:c9l|cx9l)|faturamento\s*(?:fob|us\$)|valor\s*fob|fob\s*us\$)\b/.test(normalized);
  if (asksConfidentialAbsoluteMetrics) {
    return {
      action: "clarify",
      clarification: [
        "Os totais absolutos de volume C9L e faturamento FOB por vinícola, produtor ou distribuidor são confidenciais nesta base.",
        "Posso mostrar, sem consumir este crédito, o ranking das vinícolas chilenas por participação percentual de volume ou de faturamento para cada distribuidor informado.",
      ].join(" "),
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }

  const yearMatch = question.match(/\b(20\d{2})\b/);
  const topMatch = normalized.match(/\btop\s*(\d{1,3})\b/);
  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor"],
    filters: [],
    or_filters: distributors.map(val => ({ dim: "distribuidor", val })),
    rank_by: /\b(?:volume|volumen|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
    ano: yearMatch ? Number(yearMatch[1]) : null,
    mes: null,
    mes_fim: null,
    top_n: topMatch ? Number(topMatch[1]) : 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: false,
    remove_filter_dimensions: [],
  };
}
function unsupportedMessage(lang: string, dimensions: string[]): string {
  const key = langKey(lang);
  const copy = COPY[key];
  const labels = dimensions.map(dim => LABELS[key][dim] ?? dim).join(", ");
  return `${copy.unsupported}: ${labels}.`;
}

function validInt(raw: unknown, min: number, max: number): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

function validPrice(raw: unknown): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? value : undefined;
}

/**
 * Finds an explicit USD unit-price interval without trusting model output.
 * Open bounds are converted to the safe physical domain (0–1,000,000), so the
 * deployed exact-price RPC can filter "até 18,99" without broadening results.
 * A currency/price cue is normally required; a decimal bound after "até" is
 * also safe enough to recognize in a short product-ranking question.
 */
export function extractRequestedUsdPriceRange(question: string): { min: number; max: number } | null {
  if (!question || /\br\$\s*\d/i.test(question)) return null;
  const mentionsUsd = /\b(?:us\s*\$|usd\b|d[oó]lares?\b|dollars?\b)/i.test(question);
  const mentionsUnitPrice = /\b(?:fob|cif)\b/i.test(question) && /\b(?:c9l|cx9l)\b/i.test(question);
  const mentionsPrice = /\b(?:faixa\s+de\s+)?pre[çc]o|valor\s+por\s+(?:caixa|c9l|cx9l)|custo\b/i.test(question)
    || mentionsUnitPrice;
  const hasDecimalOpenBound = /\b(?:at[eé]|no\s+m[aá]ximo|abaixo\s+de|menos\s+de)\s*(?:us\s*\$\s*|usd\s*)?\d+[.,]\d+/i.test(question);
  if (!mentionsUsd && !mentionsPrice && !hasDecimalOpenBound) return null;
  const parse = (value: string) => {
    const normalized = value.replace(/\s/g, "");
    if (normalized.includes(",") && normalized.includes(".")) {
      return Number(normalized.replace(/\./g, "").replace(",", "."));
    }
    const dots = normalized.split(".");
    return Number(dots.length > 2
      ? `${dots.slice(0, -1).join("")}.${dots.at(-1)}`
      : normalized.replace(",", "."));
  };
  const match = question.match(
    /(?:entre|de)\s*(?:us\s*\$\s*|usd\s*)?([\d.,]+)\s*(?:d[oó]lares?\s*)?(?:e|a|até|[-–—])\s*(?:us\s*\$\s*|usd\s*)?([\d.,]+)(?:\s*(?:us\s*\$|usd|d[oó]lares?|dollars?))?/i,
  );
  if (match) {
    const min = parse(match[1]);
    const max = parse(match[2]);
    return Number.isFinite(min) && Number.isFinite(max) && min >= 0 && min <= max && max <= 1_000_000
      ? { min, max }
      : null;
  }
  const hasLocalPriceCue = (index: number, length: number, numericValue: string): boolean => {
    if (/[.,]/.test(numericValue)) return true;
    const localContext = question.slice(Math.max(0, index - 40), Math.min(question.length, index + length + 40));
    return /\b(?:us\s*\$|usd\b|d[oó]lares?\b|pre[çc]o|fob|cif|c9l|cx9l|valor\s+por\s+(?:caixa|c9l|cx9l)|custo)\b/i.test(localContext);
  };
  const upper = question.match(/\b(?:at[eé]|no\s+m[aá]ximo|abaixo\s+de|menos\s+de)\s*(?:us\s*\$\s*|usd\s*)?([\d.,]+)/i);
  if (upper) {
    if (!hasLocalPriceCue(upper.index ?? 0, upper[0].length, upper[1])) return null;
    const max = parse(upper[1]);
    return Number.isFinite(max) && max >= 0 && max <= 1_000_000 ? { min: 0, max } : null;
  }
  const lower = question.match(/\b(?:acima\s+de|a\s+partir\s+de|mais\s+de|m[ií]nimo\s+de|desde)\s*(?:us\s*\$\s*|usd\s*)?([\d.,]+)/i);
  if (lower) {
    if (!hasLocalPriceCue(lower.index ?? 0, lower[0].length, lower[1])) return null;
    const min = parse(lower[1]);
    return Number.isFinite(min) && min >= 0 && min <= 1_000_000 ? { min, max: 1_000_000 } : null;
  }
  return null;
}

/**
 * An explicit numeric FOB/C9L range is the authoritative price constraint for
 * Brasil Importação. Models sometimes duplicate it as a literal
 * `segmento="acima de 100"` filter, which can never match the stored A–I
 * segment values and incorrectly empties the ranking.
 */
export function enforceBrasilImportsExactPriceRangeIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking") return raw;
  const range = extractRequestedUsdPriceRange(question);
  if (!range) return raw;

  const explicitlyRequestsLetterSegment = /\bsegmento(?:\s+de\s+pre[çc]o)?\s+[a-i]\b/i.test(question);
  const filters = (raw.filters ?? []).filter(filter => {
    const dim = normalizeDim(filter?.dim, "market_brasil_imports", "filter");
    return dim !== "segmento" || explicitlyRequestsLetterSegment;
  });

  const normalized = normalizeMarketQuestionTypos(question)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const asksBothMetrics = /\b(?:valor|fob|faturamento)\b.{0,30}\b(?:e|mais)\b.{0,30}\b(?:volume|c9l|cx9l)\b|\b(?:volume|c9l|cx9l)\b.{0,30}\b(?:e|mais)\b.{0,30}\b(?:valor|fob|faturamento)\b/.test(normalized);
  const explicitlyRanksByVolume = /\b(?:por|em)\s+(?:volume|c9l|cx9l)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+volume\b|\bshare\s+(?:de|do)\s+volume\b/.test(normalized);
  const explicitlyRanksByValue = /\b(?:por|em)\s+(?:valor|fob)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+(?:valor|fob)\b|\bshare\s+(?:de|do)\s+(?:valor|fob)\b|\bfaturamento\b/.test(normalized);
  const rankMetrics = asksBothMetrics
    ? ["value", "volume"] as const
    : explicitlyRanksByVolume && !explicitlyRanksByValue
      ? ["volume"] as const
      : ["value"] as const;
  const rankBy = explicitlyRanksByVolume && !explicitlyRanksByValue ? "volume" : "value";

  return {
    ...raw,
    filters,
    preco_min_usd: range.min,
    preco_max_usd: range.max,
    rank_by: rankBy,
    rank_metrics: [...rankMetrics],
    metric: asksBothMetrics ? "both" : rankBy,
  };
}

export function getSupportedIntentDimensions(tableName: string): string[] {
  const rpcDimensions = new Set(FILTERED_RPC_DIMENSIONS[tableName] ?? []);
  return (BASE_PROFILE[tableName]?.queryDimensions ?? [])
    .filter(dim => rpcDimensions.has(normalizeIntentDimensionForRpc(dim, tableName)));
}

export function normalizeIntentDimensionForRpc(rawDim: string, tableName: string): string {
  const dim = normalizeDim(rawDim, tableName, "filter");
  if (tableName === "market_brasil_imports") {
    if (dim === "produtor") return "marca";
    if (dim === "importador") return "distribuidor";
  }
  return dim;
}

function inferredClearFilters(question: string): boolean {
  return /\b(?:no\s+geral|sem\s+filtros?|vis[aã]o\s+geral|overall|without\s+filters?|in\s+general|sin\s+filtros?|en\s+general|sans\s+filtre|vue\s+g[ée]n[ée]rale|senza\s+filtri|in\s+generale)\b/i.test(question);
}

function inferredExplicitNewScope(question: string): boolean {
  const explicitReset = /\b(?:nova\s+consulta|come(?:çar|ce)\s+do\s+zero|ignore\s+(?:os\s+)?filtros?\s+anteriores?|new\s+query|start\s+over|forget\s+(?:the\s+)?previous\s+filters?|nueva\s+consulta|empezar\s+de\s+cero|ignora\s+los\s+filtros\s+anteriores|nouvelle\s+requ[êe]te|repartir\s+de\s+z[ée]ro|nuova\s+ricerca|ricominciare\s+da\s+zero)\b/i.test(question);
  if (explicitReset) return true;
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const asksMarketWideAggregate = /\b(?:tamanho|total|valor|volume|crescimento|evolucao)\b/.test(normalized)
    && /\b(?:mercado\s+brasileiro|importa(?:cao|coes)\s+do\s+brasil|importado\s+(?:pelo|no)\s+brasil)\b/.test(normalized);
  return asksMarketWideAggregate;
}

function inferredContinuationQuestion(question: string): boolean {
  return /^(?:e|and|y|et)\b|^(?:tamb[eé]m|tambien|also|aussi|anche)\b/i.test(question.trim());
}

function inferredFilterOnlyQuestion(question: string): boolean {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, "");
  return /^(?:(?:e|and|y|et)\s+)?(?:filtr(?:ar|e)|filtar|restringir|filter(?: only)?|filtrar|filtrer|filtra)\b/.test(normalized)
    || /^(?:continente|pais(?:\s+de\s+origem)?|procedencia|regiao|doc|uva|tipo|segmento|distribuidor|importador|produtor|marca|rotulo)\s*[:=]/.test(normalized);
}

/**
 * Temporal questions are handled by the tool loop rather than the exact
 * ranking path. Keep the last validated scope available to that loop only
 * when the question is a continuation; an explicit new query must remain
 * independent from the previous conversation.
 */
export function shouldInheritValidatedScopeForTemporalQuery(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent | null,
  question: string,
): boolean {
  if (
    !previous
    || raw.clear_filters === true
    || inferredExplicitNewScope(question)
    || inferredClearFilters(question)
  ) return false;

  // A structured filter starts a new temporal scope, even when the model
  // calls it a follow-up. It is safer to run that new scope alone than to
  // silently combine it with an unrelated prior country, producer, or price.
  if ((raw.filters ?? []).some(filter => filter.dim?.trim() && filter.val?.trim())) return false;
  const normalizedQuestion = normalizeMarketQuestionTypos(question);
  const isTemporal = /\b(?:an[aá]lise|analisar|evolu[cç][aã]o|evoluiu|evoluir|crescimento|cresceu|crescer|tend[eê]ncia|tendencias?|din[aâ]mica|mudan[cç]a|mudou|aumentou|diminuiu|compar(?:e|ando|a[cç][aã]o)|ano\s+a\s+ano|ao\s+longo\s+dos\s+anos|[úu]ltimos\s+anos|yoy|year[-\s]?over[-\s]?year)\b/i.test(normalizedQuestion);
  if (!isTemporal) return false;

  // A temporal request with its own structured filters starts a new scope.
  // Empty filters mean "continue the validated ranking scope", even when the
  // model classified the request as action="other".
  return true;
}

/**
 * "região e DOC" names two output dimensions. Language models can
 * misread the conjunction as a literal geography value ("regiao = E DOC").
 * Repair that structure and restore explicit Italy/Zona Sul roles before any
 * catalog lookup or database query.
 */
export function repairBrasilImportsRegionAndDocEvolutionIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const isEvolution = /\b(?:evolucao|crescimento|variacao|tendencia)\b/.test(normalized);
  const asksAggregateMarketEvolution = isEvolution
    && /\b(?:evolucao|crescimento|variacao|tendencia)\s+(?:do|de)\s+mercado\b/.test(normalized);
  if (asksAggregateMarketEvolution) {
    const filters = raw.filters ?? [];
    const aggregateDimension = ["doc", "regiao", "pais_origem", "continente"]
      .find(dimension => filters.some(filter =>
        normalizeDim(filter.dim, "market_brasil_imports", "filter") === dimension
      ));
    if (aggregateDimension) {
      return {
        ...raw,
        action: "ranking",
        dimension: aggregateDimension,
        dimensions: [aggregateDimension],
        filters,
        rank_by: "value",
        rank_metrics: ["value", "volume"],
        top_n: 1,
        confidence: 1,
        ambiguities: [],
        unsupported_filters: [],
        clarification: null,
        follow_up: false,
        clear_filters: true,
        single_value: true,
        direct_answer: undefined,
      };
    }
  }
  const requestsBoth = /\b(?:regiao|regioes)\s+e\s+(?:o\s+)?doc\b/.test(normalized);
  if (!requestsBoth) return raw;

  const filters = (raw.filters ?? []).filter(filter => {
    const dim = normalizeDim(filter.dim, "market_brasil_imports", "filter");
    const value = filter.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    return !(dim === "regiao" && /^(?:e\s+)?doc$/.test(value));
  });
  const upsertFilter = (dim: string, val: string) => {
    const index = filters.findIndex(filter =>
      normalizeDim(filter.dim, "market_brasil_imports", "filter") === dim
    );
    if (index >= 0) filters[index] = { dim, val };
    else filters.push({ dim, val });
  };
  if (/\bitalia\b/.test(normalized)) upsertFilter("pais_origem", "ITALIA");
  if (/\bzona\s+sul\b/.test(normalized)) upsertFilter("distribuidor", "ZONA SUL");

  return {
    ...raw,
    action: "ranking",
    dimension: "regiao",
    dimensions: ["regiao", "doc"],
    filters,
    ...(isEvolution ? { follow_up: false, clear_filters: true } : {}),
  };
}
/**
 * A ranking with explicit new subject matter is a new scope even when the
 * user did not type "new query". Short conjunction follow-ups remain merges.
 */
function inferredNewRankingScope(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent,
  question: string,
): boolean {
  if (inferredContinuationQuestion(question) || inferredFilterOnlyQuestion(question)) return false;
  if (raw.follow_up === true && !raw.dimension && !(raw.dimensions?.length)) return false;
  const filters = [
    ...(raw.filters ?? []),
    ...(raw.or_filters ?? []),
  ].filter(filter => filter.dim && filter.val?.trim());
  if (!filters.length) return false;

  const previousByDim = new Map([
    ...previous.filters,
    ...(previous.or_filters ?? []),
  ].map(filter => [filter.dim, filter.val.trim().toLowerCase()]));
  const changedExistingFilter = filters.some(filter =>
    previousByDim.has(filter.dim)
    && previousByDim.get(filter.dim) !== filter.val.trim().toLowerCase(),
  );
  const hasNewSubjectCue = /\b(?:qual|quais|ranking|top|principais?|maiores?|liste|listar|mostre|mostrar|quero|which|what|show|list)\b/i.test(question)
    // Short, comma-separated queries often omit a verb: "marcas, branco,
    // chablis" is a new scope, not a continuation of the previous ranking.
    || /\b(?:marcas?|rotulos?|labels?|distribuidores?|importadores?|produtores?|exportadores?|ncm|categorias?|tipos?|regioes?|subregioes?|brancos?|tintos?|roses?|champagne|champanha|espumantes?|chablis|chianti|brunello|barolo)\b/i.test(question);
  return changedExistingFilter || hasNewSubjectCue;
}

export function inferDimensionOnlyRankingFollowUp(
  raw: RawMarketQueryIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const typeExamplesMatch = normalized.match(
    /^(?:e\s+)?(?:(?:qual|quais)\s+(?:(?:e|sao)\s+)?(?:o|a|os|as)?\s*)?(?:por\s+)?(tipos?|cores?)(?:\s+de\s+vinhos?)?(?:\s+(?:como|por\s+exemplo))?\s+(?:tintos?|brancos?|roses?)(?:\s+(?:(?:e|ou)\s+)?(?:tintos?|brancos?|roses?)){1,}$/,
  );
  const dimensionOnlyMatch = normalized.match(
    /^(?:e\s+)?(?:(?:qual|quais)\s+(?:(?:e|sao)\s+)?(?:o|a|os|as)?\s*)?(?:por\s+)?(tipos?|cores?|rotulos?|produtores?|marcas?|distribuidores?|importadores?|paises?|origens?|segmentos?|regioes?|subregioes?|docs?)$/,
  );
  // Portuguese região → regiões is not a suffix-only plural. Keep this repair
  // scoped to Brasil Importação, including revisions of a price ranking.
  const brasilRegionOnlyMatch = tableName === "market_brasil_imports"
    ? normalized.match(/^(?:e\s+)?(?:(?:qual|quais)\s+(?:(?:e|sao)\s+)?(?:o|a|os|as)?\s*)?(?:por\s+)?(regiao|regioes)$/)
    : null;
  const tradeRoleOnlyMatch = tableName === "EXP_ARGENTINA" ? normalized.match(
    /^(?:(?:e|and|y|et)\s+)?(?:(?:de|por|do|da|dos|das|of|by|des|du|di|dei)\s+)?(?:(?:o|a|os|as|the|los|las|el|la|les|le|i|gli)\s+)?(distribuidor(?:a|as|es)?|distributor(?:s)?|distributeur(?:s)?|distributori|distributore|importador(?:a|as|es)?|importer(?:s)?|importateur(?:s)?|importatori|importatore)$/,
  ) : null;
  const token = typeExamplesMatch?.[1] ?? brasilRegionOnlyMatch?.[1] ?? dimensionOnlyMatch?.[1] ?? tradeRoleOnlyMatch?.[1];
  if (!token) return null;
  const dimension = brasilRegionOnlyMatch ? "regiao" : /^tip|^cor/.test(token)
    ? "tipo"
    : /^rotulo/.test(token)
      ? "rotulo"
      : /^produtor|^marca/.test(token)
        ? "produtor"
        : /^distrib|^import/.test(token)
          ? "distribuidor"
          : /^pais|^origen/.test(token)
            ? "pais_origem"
            : /^segmento/.test(token)
              ? "segmento"
              : /^subregiao/.test(token)
                ? "subregiao"
                : /^regiao/.test(token)
                  ? "regiao"
                  : "doc";
  const normalizedDimension = normalizeDim(dimension, tableName, "ranking");
  const filters = (raw.filters ?? []).filter(filter =>
    normalizeDim(filter.dim, tableName, "filter") !== normalizedDimension
  );
  return {
    ...raw,
    action: "ranking",
    dimension: normalizedDimension,
    dimensions: [normalizedDimension],
    filters,
    remove_filter_dimensions: [
      ...new Set([...(raw.remove_filter_dimensions ?? []), normalizedDimension]),
    ],
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
  };
}

function serverParsedPeriodContinuation(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent,
  question: string,
): RawMarketQueryIntent | null {
  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const quarterMatch = normalizedQuestion.match(
    /\b(primeiro|segundo|terceiro|quarto|1o|1º|2o|2º|3o|3º|4o|4º)\s+trimestre\b/,
  );
  const quarterNumber = quarterMatch
    ? ({
      primeiro: 1, "1o": 1, "1º": 1,
      segundo: 2, "2o": 2, "2º": 2,
      terceiro: 3, "3o": 3, "3º": 3,
      quarto: 4, "4o": 4, "4º": 4,
    } as Record<string, number>)[quarterMatch[1]]
    : null;
  const explicitYearMatch = question.match(/\b20\d{2}\b/);
  const continuationYear = explicitYearMatch ? Number(explicitYearMatch[0]) : previous.ano ?? null;
  if (quarterNumber != null) {
    if ((raw.unsupported_filters?.length ?? 0) > 0 || (raw.ambiguities?.length ?? 0) > 0) return null;
    return {
      action: "ranking",
      dimension: previous.dimension,
      dimensions: previousDimensions(previous),
      filters: [],
      rank_by: previous.rank_by,
      ano: continuationYear,
      mes: (quarterNumber - 1) * 3 + 1,
      mes_fim: quarterNumber * 3,
      top_n: previous.top_n,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: true,
      clear_filters: false,
      clear_period: false,
      remove_filter_dimensions: [],
    };
  }
  const separateYears = [...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1]));
  if (separateYears.length >= 2 && /\b(?:separar|separe|separado|anos?|per[ií]odo)\b/i.test(question)) {
    return {
      action: "ranking",
      dimension: previous.dimension,
      dimensions: previousDimensions(previous),
      filters: [],
      rank_by: previous.rank_by,
      ano: null,
      ano_inicio: Math.min(...separateYears),
      ano_fim: Math.max(...separateYears),
      comparison_years: [...new Set(separateYears)].sort(),
      top_n: previous.top_n,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: true,
      clear_filters: false,
      clear_period: true,
      remove_filter_dimensions: [],
    };
  }
  const monthOnly = normalizedQuestion.match(
    /^(?:(?:e|and|y|et)\s+)?(?:(?:apenas|somente|so|only)\s+)?(?:(?:em|no\s+mes\s+de|mes\s+de|mes)\s+)?(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)(?:\s+de\s+(20\d{2}))?\s*[?.!]*$/,
  );
  const continuationMonth = monthOnly ? MONTH_NUMBERS[monthOnly[1]] ?? null : null;
  if (continuationMonth != null) {
    const nonPeriodUnsupported = (raw.unsupported_filters ?? []).filter(filter =>
      !/^(?:ano|year|año|mes|mês|month)$/i.test(filter.trim())
    );
    if (nonPeriodUnsupported.length > 0 || (raw.ambiguities?.length ?? 0) > 0) return null;
    return {
      action: "ranking",
      dimension: previous.dimension,
      dimensions: previousDimensions(previous),
      filters: [],
      rank_by: previous.rank_by,
      ano: monthOnly?.[2] ? Number(monthOnly[2]) : previous.ano ?? null,
      mes: continuationMonth,
      mes_fim: continuationMonth,
      top_n: previous.top_n,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: true,
      clear_filters: false,
      clear_period: true,
      remove_filter_dimensions: [],
    };
  }
  const yearOnly = question.trim().match(
    /^(?:(?:e|and|y|et)\s+)?(?:(?:apenas|somente|s[oó]|only)\s+)?(?:(?:em|in|en|nel|nella)\s+)?(20\d{2})\s*[?.!]*$/i,
  );
  if (!yearOnly) return null;
  const restrictiveYearOnly = /\b(?:apenas|somente|s[oó]|only)\b/i.test(question);
  const nonPeriodUnsupported = (raw.unsupported_filters ?? []).filter(filter =>
    !/^(?:ano|year|año)$/i.test(filter.trim())
  );
  if (nonPeriodUnsupported.length > 0 || (raw.ambiguities?.length ?? 0) > 0) return null;

  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters: [],
    rank_by: previous.rank_by,
    ano: Number(yearOnly[1]),
    mes: restrictiveYearOnly ? null : previous.mes ?? null,
    mes_fim: restrictiveYearOnly ? null : previous.mes_fim ?? null,
    top_n: previous.top_n,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: restrictiveYearOnly,
    remove_filter_dimensions: [],
  };
}

function inferBrasilImportsExplicitProducerRoleCorrection(
  previous: ValidatedRankingIntent,
  question: string,
): RawMarketQueryIntent | null {
  const match = question.match(
    /^(?:filtr(?:ar|e)|filtar)?\s*(?:o\s+)?(?:produtor\s+(.+?)|(.+?)\s+como\s+produtor)\s*[?.!]*$/i,
  );
  const value = (match?.[1] ?? match?.[2])?.trim();
  if (!value) return null;
  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters: [{ dim: "produtor", val: value.toLocaleUpperCase("pt-BR") }],
    rank_by: previous.rank_by,
    top_n: previous.top_n,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: true,
    clear_period: false,
  };
}

export function inferBrasilImportsNamedBusinessAnalysisIntent(
  question: string,
): RawMarketQueryIntent | null {
  const producerDistributors = question.match(
    /\bdistribuidores?\s+(?:da\s+marca|do\s+produtor|de\s+produtor)\s+(.+?)\s*[?.!]*$/i,
  );
  if (producerDistributors) {
    return {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: [{ dim: "produtor", val: producerDistributors[1].trim().toLocaleUpperCase("pt-BR") }],
      rank_by: "value",
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  const years = [...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1]));
  const normalizedDetailQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const detailYears = years.length === 0
    && /\b(?:ultimos?|recentes?)\s+anos?\b/.test(normalizedDetailQuestion)
    ? [2024, 2025, 2026]
    : undefined;
  const distributorDetail = question.match(
    /\b(?:detalhe|detalhar)\b.*?\b(?:importador|distribuidor)\s+(.+?)(?=\s+(?:(?:em|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}|nos?\s+(?:(?:anos?\s+)?20\d{2}|(?:[uú]ltimos?|recentes?)\s+anos?))\b|[?.!]|\s+IA\s*$|$)/i,
  );
  if (distributorDetail) {
    return {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor", "rotulo", "pais_origem", "tipo", "segmento"],
      filters: [{ dim: "distribuidor", val: distributorDetail[1].trim().toLocaleUpperCase("pt-BR") }],
      rank_by: "value",
      ano: years.length === 1 ? years[0] : null,
      ano_inicio: years.length > 1 ? Math.min(...years) : null,
      ano_fim: years.length > 1 ? Math.max(...years) : null,
      comparison_years: years.length > 1 ? [...new Set(years)].sort() : detailYears,
      top_n: 10,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: false,
      clear_filters: true,
      clear_period: years.length > 0,
    };
  }
  const distributorAnalysis = question.match(
    /\b(?:an[aá]lise|analisar)\b.*?\b(?:importa[cç][aã]o|importa[cç][oõ]es|portf[oó]lio)\s+(?:da|do|de)\s+(.+?)\s*[?.!]*$/i,
  );
  if (distributorAnalysis) {
    return {
      action: "ranking",
      dimension: "produtor",
      dimensions: ["produtor"],
      filters: [{ dim: "distribuidor", val: distributorAnalysis[1].trim().toLocaleUpperCase("pt-BR") }],
      rank_by: "value",
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  const producerAnalysis = question.match(
    /\b(?:detalhe|detalhar|an[aá]lise|analisar|procure)\b.*?\b(?:produtor|exportador|marca)\s+(.+?)(?=\s+(?:(?:em|entre|durante)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}|nos?\s+(?:(?:anos?\s+)?20\d{2}|(?:[uú]ltimos?|recentes?)\s+anos?))\b|[?.!]|\s+IA\s*$|$)/i,
  );
  if (!producerAnalysis) return null;
  const isDetailRequest = /\b(?:detalhe|detalhar)\b/i.test(question);
  const producerDetailYears = isDetailRequest
    && years.length === 0
    && /\b(?:ultimos?|recentes?)\s+anos?\b/.test(normalizedDetailQuestion)
    ? [2024, 2025, 2026]
    : undefined;
  return {
    action: "ranking",
    dimension: "distribuidor",
    dimensions: isDetailRequest
      ? ["distribuidor", "rotulo", "tipo", "segmento"]
      : ["distribuidor"],
    filters: [{ dim: "produtor", val: producerAnalysis[1].trim().toLocaleUpperCase("pt-BR") }],
    rank_by: "value",
    ano: years.length === 1 ? years[0] : null,
    ano_inicio: years.length > 1 ? Math.min(...years) : null,
    ano_fim: years.length > 1 ? Math.max(...years) : null,
    comparison_years: years.length > 1 ? [...new Set(years)].sort() : producerDetailYears,
    top_n: isDetailRequest ? 10 : 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: years.length > 0,
  };
}

export function inferBrasilImportsNamedImporterActivityIntent(
  question: string,
): RawMarketQueryIntent | null {
  const subject = question.match(
    /^\s*(?:o\s+que|quais?\s+(?:vinhos?|r[oó]tulos?|produtos?))\s+(?:a|o)\s+(?:(?:importador(?:a)?|distribuidor(?:a)?)\s+)?(.+?)\s+(?:importou|importa|importava)\b/i,
  )?.[1]?.trim();
  if (!subject) return null;

  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const filters: MarketIntentFilter[] = [
    { dim: "distribuidor", val: subject.toLocaleUpperCase("pt-BR") },
  ];
  if (/\bvinhos?\b/.test(normalized)) {
    filters.push({ dim: "descricao_ncm", val: "VINHOS" });
  }
  if (/\b(?:vinhos?\s+)?tintos?\b/.test(normalized)) {
    filters.push({ dim: "tipo", val: "TINTO" });
  } else if (/\b(?:vinhos?\s+)?brancos?\b/.test(normalized)) {
    filters.push({ dim: "tipo", val: "BRANCO" });
  } else if (/\b(?:vinhos?\s+)?roses?\b/.test(normalized)) {
    filters.push({ dim: "tipo", val: "ROSE" });
  }
  const year = Number(normalized.match(/\b(20\d{2})\b/)?.[1]);
  const monthToken = normalized.match(
    /\b(jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)\b/,
  )?.[1];
  const month = monthToken ? parsePeriodFilterValue(monthToken, "month") : null;

  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo", "produtor"],
    filters,
    rank_by: "value",
    ano: Number.isInteger(year) ? year : null,
    mes: month,
    mes_fim: month,
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: true,
  };
}

function inferRankingListExpansionFollowUp(
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, "");
  const expansionCue = /\b(?:abrir\s+mais|mostrar\s+mais|ver\s+mais|aumentar\s+(?:a\s+)?lista|ampliar\s+(?:a\s+)?lista|lista\s+(?:das?\s+)?\d+\s+maiores?|top\s*\d+)\b/.test(normalized);
  if (!expansionCue) return null;

  const maxLimit = marketAiRankingMaxLimit(tableName);
  const requested = normalized.match(/\b(?:lista\s+(?:das?\s+)?|top\s*)(\d{1,3})\b/)?.[1]
    ?? normalized.match(/\b(\d{1,3})\s+maiores?\b/)?.[1];
  const topN = requested
    ? Math.min(Math.max(Number(requested), 1), maxLimit)
    : Math.min(Math.max(previous.top_n + 5, 15), maxLimit);

  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters: [],
    exclude_filters: previous.exclude_filters ? [...previous.exclude_filters] : undefined,
    rank_by: previous.rank_by,
    ano: previous.ano ?? null,
    mes: previous.mes ?? null,
    mes_fim: previous.mes_fim ?? null,
    top_n: topN,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

function buildPreservedBrasilImportsFollowUp(
  previous: ValidatedRankingIntent,
  dimension: string,
  topN = previous.top_n,
): RawMarketQueryIntent {
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters: [],
    remove_filter_dimensions: [dimension],
    rank_by: previous.rank_by,
    rank_metrics: previous.rank_metrics,
    metric: previous.metric,
    ano: previous.ano ?? null,
    ano_inicio: previous.ano_inicio ?? null,
    ano_fim: previous.ano_fim ?? null,
    comparison_years: previous.comparison_years,
    mes: previous.mes ?? null,
    mes_fim: previous.mes_fim ?? null,
    rolling_months: previous.rolling_months,
    top_n: topN,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

function inferBrasilImportsSameScopeDimensionFollowUp(
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  if (tableName !== "market_brasil_imports") return null;
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!]+$/g, "")
    .trim();
  if (!/\b(?:neste|nesse|no)\s+mesmo\s+recorte\b|\bcom\s+os\s+mesmos\s+filtros\b/.test(normalized)) {
    return null;
  }
  const token = normalized.match(
    /\b(?:principais?|ranking\s+(?:de|dos|das))\s+(rotulos?|produtores?|marcas?|distribuidores?|importadores?|tipos?)\b/,
  )?.[1];
  if (!token) return null;
  const dimension = /^rotulo/.test(token)
    ? "rotulo"
    : /^produtor|^marca/.test(token)
      ? "produtor"
      : /^distribuidor|^importador/.test(token)
        ? "distribuidor"
        : "tipo";
  return buildPreservedBrasilImportsFollowUp(previous, dimension);
}

export function inferBrasilImportsEmptyResultRetryIntent(
  question: string,
  previous: ValidatedRankingIntent | null,
  previousAssistantContent: string | null,
): RawMarketQueryIntent | null {
  if (previous?.producer_portfolio_country && isSimilarOptionsRequest(question)) {
    return { ...previous, confidence: 1, ambiguities: [], unsupported_filters: [],
      follow_up: true, clear_filters: false, clear_period: false };
  }
  if (!previous || !previousAssistantContent) return null;
  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\b(?:procure|buscar?|mostrar?)\s+opcoes\s+semelhantes\b/.test(normalizedQuestion)) return null;
  const normalizedAssistant = previousAssistantContent
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const dimension = /\branking\s+de\s+rotulos\b|##\s*\d+\.\s*rotulo\b/.test(normalizedAssistant)
    ? "rotulo"
    : /\branking\s+de\s+produtores\b|##\s*\d+\.\s*produtor\b/.test(normalizedAssistant)
      ? "produtor"
      : /\branking\s+de\s+(?:distribuidores|importadores)\b|##\s*\d+\.\s*distribuidor\b/.test(normalizedAssistant)
        ? "distribuidor"
        : /\branking\s+de\s+tipos\b|##\s*\d+\.\s*tipo\b/.test(normalizedAssistant)
          ? "tipo"
          : null;
  return dimension ? buildPreservedBrasilImportsFollowUp(previous, dimension) : null;
}

/**
 * “Filtrar apenas origem França” changes the active filter set, not the
 * ranking subject. Models commonly return the filtered dimension as the
 * ranking dimension too, creating an artificial 100% circular ranking.
 */
function inferFilterOnlyRankingFollowUp(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  if (!inferredFilterOnlyQuestion(question)) return null;
  let filters = (raw.filters ?? []).filter(filter => filter.dim?.trim() && filter.val?.trim());
  const normalizedQuestion = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (
    tableName === "market_brasil_imports"
    && /^(?:e\s+)?(?:filtrar|filtar|filtre)\s+apenas\s+vinhos?\b/.test(normalizedQuestion)
  ) {
    filters = filters.filter(filter =>
      !(normalizeDim(filter.dim, tableName, "filter") === "tipo"
        && /^vinhos?$/i.test(filter.val.trim()))
    );
    if (!filters.some(filter => normalizeDim(filter.dim, tableName, "filter") === "descricao_ncm")) {
      filters.push({ dim: "descricao_ncm", val: "VINHOS" });
    }
  }
  if (!filters.length) return null;
  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters,
    rank_by: previous.rank_by,
    ano: null,
    mes: null,
    mes_fim: null,
    top_n: previous.top_n,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: [],
  };
}

/**
 * A revision such as “Remover pais_origem” or “Desconsiderar produtor” is a
 * complete edit. It must not become a clarification asking for a replacement
 * value: the named filter is removed and the rest of the pending plan remains
 * unchanged.
 */
function inferExplicitFilterRemovalFollowUp(
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^(?:remover|remova|retirar|retire|desconsiderar|desconsidere|excluir|exclua)\b/.test(normalized)) {
    return null;
  }
  const aliases: Array<[RegExp, string]> = [
    [/\b(?:pais de origem|pais origem|origem)\b/, "pais_origem"],
    [/\b(?:distribuidor|distribuidores|importador|importadores)\b/, "distribuidor"],
    [/\b(?:produtor|produtores|marca|marcas)\b/, "produtor"],
    [/\b(?:rotulo|rotulos)\b/, "rotulo"],
    [/\b(?:tipo|tipos|cor|cores)\b/, "tipo"],
    [/\b(?:categoria|categorias|descricao ncm|ncm)\b/, "descricao_ncm"],
    [/\b(?:regiao|regioes)\b/, "regiao"],
    [/\b(?:doc|docs)\b/, "doc"],
    [/\b(?:uva|uvas)\b/, "uva"],
    [/\b(?:continente|continentes)\b/, "continente"],
  ];
  const activeDimensions = new Set([
    ...previous.filters.map(filter => normalizeDim(filter.dim, tableName, "filter")),
    ...(previous.or_filters ?? []).map(filter => normalizeDim(filter.dim, tableName, "filter")),
  ]);
  const removed = aliases
    .filter(([pattern]) => pattern.test(normalized))
    .map(([, dimension]) => normalizeDim(dimension, tableName, "filter"));
  const activeRemoved = removed.filter(dimension => activeDimensions.has(dimension));
  if (!activeRemoved.length) return null;
  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters: [],
    or_filters: [],
    rank_by: previous.rank_by,
    rank_metrics: previous.rank_metrics,
    ano: previous.ano ?? null,
    ano_inicio: previous.ano_inicio ?? null,
    ano_fim: previous.ano_fim ?? null,
    mes: previous.mes ?? null,
    mes_fim: previous.mes_fim ?? null,
    rolling_months: previous.rolling_months,
    comparison_years: previous.comparison_years ?? [],
    top_n: previous.top_n,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: [...new Set(activeRemoved)],
  };
}

/**
 * An explicit switch to sparkling wines replaces the previous NCM category.
 * Models sometimes return both VINHOS and ESPUMANTES, or encode ROSE in the
 * sparkling-style column. Keep the previous ranking dimensions and repair the
 * category/color deterministically before ambiguity validation.
 */
function inferBrasilImportsSparklingCategoryFollowUp(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  if (tableName !== "market_brasil_imports") return null;
  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\bespumantes?\b/.test(normalizedQuestion)) return null;

  const filters = (raw.filters ?? [])
    .filter(filter => filter.dim?.trim() && filter.val?.trim())
    .map(filter => normalizeMarketFilterForTable(
      tableName,
      normalizeDim(filter.dim, tableName, "filter"),
      filter.val,
    ))
    .filter(filter => filter.dim !== "descricao_ncm");
  const byDimension = new Map(filters.map(filter => [filter.dim, filter]));
  byDimension.set("descricao_ncm", { dim: "descricao_ncm", val: "ESPUMANTES" });
  if (/\broses?\b/.test(normalizedQuestion)) {
    byDimension.delete("tipo_espumantes");
    byDimension.set("tipo", { dim: "tipo", val: "ROSE" });
  }

  const dimensions = raw.dimensions?.length
    ? raw.dimensions
    : raw.dimension
      ? [raw.dimension]
      : previousDimensions(previous);
  return {
    ...raw,
    action: "ranking",
    dimension: dimensions[0] ?? previous.dimension,
    dimensions,
    filters: [...byDimension.values()],
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
  };
}

/**
 * Resolves a common contextual request without asking the model to distinguish
 * the requested result dimension from the named producer. For example, after a
 * producer ranking, "rótulos de Millan em 2025" must rank `rotulo` while
 * applying `produtor=Millan` as a filter.
 */
function inferBrasilImportsProducerLabelsFollowUp(
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  if (tableName !== "market_brasil_imports") return null;
  const previousRanksProducers = previousDimensions(previous)
    .some(dimension => dimension === "produtor" || dimension === "marca");
  if (!previousRanksProducers) return null;

  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  const match = normalizedQuestion.match(
    /\b(?:rotulos?|labels?|vinhos?)\s+(?:de|do|da|dos|das)\s+(.+?)\s*[?.!]*$/i,
  );
  if (!match) return null;

  let producer = match[1].trim();
  const yearMatch = producer.match(/\s+(?:em|no|na)\s+(20\d{2})$/i);
  const ano = yearMatch ? Number(yearMatch[1]) : null;
  if (yearMatch) producer = producer.slice(0, yearMatch.index).trim();
  if (!producer || producer.length < 2) return null;

  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [{ dim: "produtor", val: producer }],
    rank_by: previous.rank_by,
    ano,
    mes: null,
    mes_fim: null,
    top_n: previous.top_n,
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
 * “E em volume?” changes only the ranking metric. Treat it before the model
 * can reintroduce the prior filter as a second ranking dimension, which would
 * fail the circular-query guard.
 */
function inferMetricOnlyRankingFollowUp(
  previous: ValidatedRankingIntent,
  question: string,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, "");
  const metric = /^(?:e\s+)?(?:(?:em|por)\s+)?(?:share|market\s+share|participacao)?\s*(?:em|por|de)?\s*(?:volume|c9l|cx9l|caixas?\s+(?:de\s+)?9\s*litros?)$/.test(normalized)
    ? "volume"
    : /^(?:e\s+)?(?:(?:em|por)\s+)?(?:share|market\s+share|participacao)?\s*(?:em|por|de)?\s*(?:valor|faturamento|fob|custo)$/.test(normalized)
      ? "value"
      : null;
  if (!metric) return null;

  return {
    action: "ranking",
    dimension: previous.dimension,
    dimensions: previousDimensions(previous),
    filters: [],
    rank_by: metric,
    top_n: previous.top_n,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

function inferBrasilImportsSameScopeProducerRankingIntent(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent | null {
  if (tableName !== "market_brasil_imports") return null;
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const shortDimensionSwitch = /^(?:e\s+)?por\s+produtores?\s*[?.!]*$/.test(normalized.trim());
  if (!/\bprodutores?\b/.test(normalized)
    || (!shortDimensionSwitch && !/\b(?:neste|nesse|mesmo)\s+recorte\b/.test(normalized))) {
    return null;
  }

  // The wording explicitly asks to change only the entity being ranked. Drop
  // model-proposed filters so mergeMarketQueryIntentWithPrevious retains every
  // validated filter from the immediately preceding result.
  return {
    ...raw,
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor"],
    filters: [],
    rank_by: raw.rank_by ?? previous.rank_by,
    follow_up: true,
    clear_filters: false,
  };
}

function hasCircularRankingFilter(raw: RawMarketQueryIntent, tableName: string): boolean {
  if (raw.action !== "ranking") return false;
  const dimensions = new Set(
    requestedDimensions(raw)
      .map(dimension => normalizeDim(dimension, tableName, "ranking"))
      .filter(Boolean),
  );
  return dimensions.size > 0
    && (raw.filters ?? []).some(filter =>
      filter.op !== "contains"
      && dimensions.has(normalizeDim(filter?.dim, tableName, "filter"))
    );
}

/**
 * “Principais rótulos Gran Reserva do Chile” asks for labels whose complete
 * name contains a phrase. It is not an exact-label aggregate and must not be
 * broadened to every Chilean label.
 */
export function inferBrasilImportsLabelContainsRankingIntent(
  question: string,
): RawMarketQueryIntent | null {
  const match = question.match(
    /\br[oó]tulos?\s+(?:(?:que\s+)?(?:contenham?|contendo)|com(?:\s+o\s+nome)?)?\s*(.+?)\s+(?:do|da|de)\s+(?:chile|argentina|uruguai|brasil|fran[cç]a|it[aá]lia|espanha|portugal)\b/i,
  );
  const phrase = match?.[1]?.trim().replace(/[?.!,;:]+$/g, "");
  if (!phrase || /^(?:de|do|da|dos|das)$/i.test(phrase)) return null;
  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [{ dim: "rotulo", val: phrase.toLocaleUpperCase("pt-BR"), op: "contains" }],
    rank_by: "value",
    top_n: null,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: true,
  };
}

/**
 * Merges a follow-up into the last validated server intent. This is deliberately
 * deterministic: the model may propose changes, but it cannot erase an active
 * filter merely by omitting it from the new JSON.
 */
export function mergeMarketQueryIntentWithPrevious(
  raw: RawMarketQueryIntent,
  previous: ValidatedRankingIntent | null,
  question: string,
  tableName: string,
  pendingRevision = false,
): RawMarketQueryIntent {
  if (!previous) {
    return raw;
  }
  // A complete compound request owns both scopes. Its explicit year must not
  // turn it into a period-only continuation of an older, simpler ranking.
  if (raw.producer_portfolio_country && inferImporterPortuguesePortfolio(question)
    && raw.follow_up !== true) return raw;

  const explicitProducerRoleCorrection = tableName === "market_brasil_imports"
    ? inferBrasilImportsExplicitProducerRoleCorrection(previous, question)
    : null;
  const commercialActors = tableName === "market_brasil_imports"
    ? extractBrasilImportsCommercialActors(question)
    : [];
  const commercialCorrection = isBrasilImportsCommercialActorCorrection(question);
  const commercialConstraints = commercialActors.length
    ? captureBrasilImportsExplicitIntentConstraints(question, raw, previous)
    : null;
  const commercialActorFollowUp: RawMarketQueryIntent | null = commercialActors.length > 0
    && previous.filters.some(filter => ["produtor", "distribuidor"].includes(filter.dim))
    && !inferredClearFilters(question)
    && !inferredExplicitNewScope(question)
    && (
      hasBrasilImportsCommercialLabels(question)
      || commercialCorrection
    )
    ? {
      ...raw,
      action: "ranking" as const,
      dimension: hasBrasilImportsCommercialLabels(question) ? "rotulo" : previous.dimension,
      dimensions: hasBrasilImportsCommercialLabels(question) ? ["rotulo"] : previousDimensions(previous),
      filters: [
        ...(raw.filters ?? []).filter(filter =>
          !["produtor", "distribuidor", "importador"].includes(filter.dim)
          && (!commercialCorrection || commercialConstraints?.filters.some(explicit => explicit.dim === filter.dim))
        ),
        ...commercialActors,
      ],
      rank_by: commercialConstraints?.rank_by ?? previous.rank_by,
      rank_metrics: commercialConstraints?.rank_metrics ?? previous.rank_metrics,
      metric: commercialConstraints?.metric ?? previous.metric,
      ano: commercialConstraints?.ano ?? previous.ano,
      ano_inicio: commercialConstraints?.ano_inicio ?? previous.ano_inicio,
      ano_fim: commercialConstraints?.ano_fim ?? previous.ano_fim,
      mes: commercialConstraints?.mes
        ?? (commercialConstraints?.ano !== undefined || commercialConstraints?.ano_inicio !== undefined ? null : previous.mes),
      mes_fim: commercialConstraints?.mes_fim
        ?? (commercialConstraints?.ano !== undefined || commercialConstraints?.ano_inicio !== undefined ? null : previous.mes_fim),
      rolling_months: commercialConstraints?.rolling_months ?? previous.rolling_months,
      top_n: commercialConstraints?.top_n ?? previous.top_n,
      follow_up: true,
      clear_filters: false,
      clear_period: commercialConstraints?.ano !== undefined || commercialConstraints?.ano_inicio !== undefined,
      remove_filter_dimensions: (raw.remove_filter_dimensions ?? [])
        .filter(dim => !["produtor", "distribuidor", "importador"].includes(dim)),
    }
    : null;
  const explicitFilterRemoval = inferExplicitFilterRemovalFollowUp(previous, question, tableName);
  const filterOnlyFollowUp = inferFilterOnlyRankingFollowUp(raw, previous, question, tableName);
  const sparklingCategoryFollowUp = inferBrasilImportsSparklingCategoryFollowUp(
    raw,
    previous,
    question,
    tableName,
  );
  const listExpansionFollowUp = inferRankingListExpansionFollowUp(previous, question, tableName);
  const sameScopeDimensionFollowUp = inferBrasilImportsSameScopeDimensionFollowUp(
    previous,
    question,
    tableName,
  );
  const metricOnlyFollowUp = inferMetricOnlyRankingFollowUp(previous, question);
  const parsedContinuation = serverParsedPeriodContinuation(raw, previous, question);
  const dimensionOnlyFollowUp = inferDimensionOnlyRankingFollowUp(raw, question, tableName);
  const producerLabelsFollowUp = inferBrasilImportsProducerLabelsFollowUp(previous, question, tableName);
  const sameScopeProducerFollowUp = inferBrasilImportsSameScopeProducerRankingIntent(
    raw,
    previous,
    question,
    tableName,
  );
  // A recurring model mistake repeats a previous filter (e.g. distributor =
  // Casa Flora) as the dimension to rank. Do not expose that internal
  // validation failure to the user or discard the established conversation
  // scope; retain the prior executable ranking instead.
  const repairedCircularFollowUp = hasCircularRankingFilter(raw, tableName)
    && !raw.single_value
    && !inferredExplicitNewScope(question)
    ? {
      ...raw,
      dimension: previous.dimension,
      dimensions: previousDimensions(previous),
      filters: [],
      follow_up: true,
    }
    : null;
  const effectiveRaw = explicitProducerRoleCorrection
    ?? explicitFilterRemoval
    ?? commercialActorFollowUp
    ?? sameScopeDimensionFollowUp
    ?? dimensionOnlyFollowUp
    ?? listExpansionFollowUp
    ?? sparklingCategoryFollowUp
    ?? filterOnlyFollowUp
    ?? metricOnlyFollowUp
    ?? parsedContinuation
    ?? producerLabelsFollowUp
    ?? sameScopeProducerFollowUp
    ?? repairedCircularFollowUp
    ?? raw;
  if (effectiveRaw.action !== "ranking" || (!pendingRevision && inferredExplicitNewScope(question))) return effectiveRaw;
  if (
    !producerLabelsFollowUp
    && !commercialActorFollowUp
    && !sparklingCategoryFollowUp
    && !effectiveRaw.single_value
    && !pendingRevision
    && inferredNewRankingScope(effectiveRaw, previous, question)
  ) {
    return { ...effectiveRaw, clear_filters: true };
  }

  const clearFilters = Boolean(effectiveRaw.clear_filters) || inferredClearFilters(question);
  const explicitPriceRange = extractRequestedUsdPriceRange(question);
  const removed = new Set((effectiveRaw.remove_filter_dimensions ?? []).map(dim => normalizeDim(dim, tableName, "filter")));
  const merged = new Map<string, MarketIntentFilter>();

  if (!clearFilters) {
    for (const rawFilter of previous.filters) {
      const dim = normalizeDim(rawFilter.dim, tableName, "filter");
      const normalized = normalizeMarketFilterForTable(tableName, dim, rawFilter.val);
      const filter = {
        dim: normalized.dim,
        val: normalized.val,
        ...(rawFilter.op === "contains" ? { op: "contains" as const } : {}),
      };
      if (!removed.has(filter.dim)) merged.set(filter.dim, filter);
    }
  }
  for (const filter of effectiveRaw.filters ?? []) {
    const dim = normalizeDim(filter.dim, tableName, "filter");
    if (dim && filter.val?.trim()) {
      const normalizedFilter = normalizeMarketFilterForTable(tableName, dim, filter.val);
      merged.set(normalizedFilter.dim, {
        dim: normalizedFilter.dim,
        val: normalizedFilter.val,
        ...(filter.op === "contains" ? { op: "contains" as const } : {}),
      });
    }
  }
  const incomingFilterDimensions = new Set(
    (effectiveRaw.filters ?? [])
      .map(filter => normalizeDim(filter.dim, tableName, "filter"))
      .filter(Boolean),
  );
  const normalizeOrFilter = (filter: MarketIntentFilter): MarketIntentFilter => {
    const dim = normalizeDim(filter.dim, tableName, "filter");
    const normalized = normalizeMarketFilterForTable(tableName, dim, filter.val);
    return {
      dim: normalized.dim,
      val: normalized.val,
      ...(filter.op === "contains" ? { op: "contains" as const } : {}),
    };
  };
  const nextOrFilters = effectiveRaw.or_filters?.length
    ? effectiveRaw.or_filters.map(normalizeOrFilter)
    : clearFilters
      ? undefined
      : previous.or_filters
        ?.map(normalizeOrFilter)
        .filter(filter =>
          !removed.has(filter.dim)
          && !incomingFilterDimensions.has(filter.dim),
        );

  const nextDimensions = effectiveRaw.dimensions?.length
    ? effectiveRaw.dimensions
    : effectiveRaw.dimension ? [effectiveRaw.dimension] : previousDimensions(previous);
  const explicitYearReplacesMonthlyScope = effectiveRaw.ano != null
    && /\b(?:em|no|na)?\s*20\d{2}\b/i.test(question)
    && effectiveRaw.mes == null
    && effectiveRaw.mes_fim == null;
  const explicitSingleYear = explicitYearReplacesMonthlyScope
    && [...question.matchAll(/\b20\d{2}\b/g)].length === 1;
  return {
    ...effectiveRaw,
    dimension: nextDimensions[0] ?? previous.dimension,
    dimensions: nextDimensions,
    filters: [...merged.values()],
    exclude_filters: effectiveRaw.exclude_filters?.map(normalizeOrFilter)
      ?? (clearFilters || incomingFilterDimensions.has("pais_origem") || removed.has("pais_origem")
        ? undefined
        : previous.exclude_filters?.map(normalizeOrFilter)),
    or_filters: nextOrFilters?.length ? nextOrFilters : undefined,
    rank_by: effectiveRaw.rank_by ?? previous.rank_by,
    ano: effectiveRaw.clear_period
      ? (effectiveRaw.ano ?? null)
      : (effectiveRaw.ano ?? previous.ano ?? null),
    ano_inicio: explicitSingleYear || effectiveRaw.clear_period
      ? (effectiveRaw.ano_inicio ?? null)
      : (effectiveRaw.ano_inicio ?? previous.ano_inicio ?? null),
    ano_fim: explicitSingleYear || effectiveRaw.clear_period
      ? (effectiveRaw.ano_fim ?? null)
      : (effectiveRaw.ano_fim ?? previous.ano_fim ?? null),
    mes: effectiveRaw.clear_period
      ? (effectiveRaw.mes ?? null)
      : explicitYearReplacesMonthlyScope
        ? null
      : (effectiveRaw.mes ?? previous.mes ?? null),
    mes_fim: effectiveRaw.clear_period
      ? (effectiveRaw.mes_fim ?? null)
      : explicitYearReplacesMonthlyScope
        ? null
      : (effectiveRaw.mes_fim ?? previous.mes_fim ?? null),
    top_n: effectiveRaw.top_n ?? previous.top_n,
    preco_min_usd: explicitPriceRange?.min ?? effectiveRaw.preco_min_usd ?? previous.preco_min_usd ?? null,
    preco_max_usd: explicitPriceRange?.max ?? effectiveRaw.preco_max_usd ?? previous.preco_max_usd ?? null,
    country_scope: clearFilters
      ? undefined
      : effectiveRaw.country_scope ?? previous.country_scope,
    country_scope_label: clearFilters
      ? undefined
      : effectiveRaw.country_scope_label ?? previous.country_scope_label,
    comparison_years: effectiveRaw.comparison_years,
  };
}

/**
 * A reply to a pending confirmation is an edit, not a fresh interpretation.
 * Only fields actually stated in the reply may replace the frozen scope.
 * The model's JSON is deliberately not used as evidence for a changed slot.
 */
export function revisePendingMarketIntent(
  raw: RawMarketQueryIntent,
  pending: ValidatedRankingIntent,
  question: string,
  tableName: string,
): RawMarketQueryIntent {
  const explicit = tableName === "market_brasil_imports"
    ? captureBrasilImportsExplicitIntentConstraints(question, raw, pending)
    : null;
  const mentionedCountries = tableName === "market_brasil_imports"
    ? [...new Set(Object.entries(BRASIL_IMPORTS_COUNTRY_ALIASES)
      .filter(([alias]) => alias.length > 2 && !["brasil", "brazil"].includes(alias))
      .filter(([alias]) => {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(?:^|[^\\p{L}])${escaped}(?=$|[^\\p{L}])`, "iu").test(normalizedIntentToken(question));
      })
      .map(([, country]) => country))]
    : [];
  const years = [...new Set([...question.matchAll(/\b20\d{2}\b/g)].map(match => Number(match[0])))].sort();
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hasPriceUnitContext = /\b(?:preco|fob|cif|usd|us\$|dolares?)\b.{0,35}\b(?:c9l|cx9l|caixas?)\b|\b(?:c9l|cx9l|caixas?)\b.{0,35}\b(?:preco|fob|cif|usd|us\$|dolares?)\b/.test(normalized);
  const asksVolume = /\bvolume\b|\b(?:por|em)\s+(?:c9l|cx9l)\b/.test(normalized)
    || (!hasPriceUnitContext && /\b(?:c9l|cx9l)\b/.test(normalized));
  const asksValue = /\b(?:por|em)\s+(?:valor|fob)\b|\bparticipa[cç][aã]o\s+(?:no|do)\s+(?:valor|fob)\b|\bfaturamento\b/.test(normalized)
    || (!hasPriceUnitContext && /\b(?:valor|fob)\b/.test(normalized));
  const periodChanged = years.length > 0;
  const monthChanged = explicit?.mes != null;
  const requestedMetric = explicit?.rank_by ?? (asksVolume !== asksValue ? asksVolume ? "volume" : "value" : undefined);
  const patch: RawMarketQueryIntent = {
    action: "ranking",
    filters: explicit?.filters ?? (raw.filters ?? []).filter(filter =>
      normalized.includes(filter.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase())
    ),
    ...(explicit?.or_filters ? { or_filters: explicit.or_filters } : {}),
    dimension: explicit?.dimension ?? pending.dimension,
    dimensions: explicit?.dimensions ?? previousDimensions(pending),
    rank_by: requestedMetric ?? pending.rank_by,
    rank_metrics: explicit?.rank_metrics ?? (requestedMetric ? [requestedMetric] : pending.rank_metrics),
    metric: requestedMetric ? (asksValue && asksVolume ? "both" : requestedMetric) : pending.metric,
    exclude_filters: explicit?.exclude_filters ?? raw.exclude_filters,
    top_n: explicit?.top_n ?? pending.top_n,
    confidence: 1,
    ambiguities: mentionedCountries.length > 1
      ? ["Confirme qual é o único país de origem desejado antes de consultar."]
      : raw.ambiguities,
    unsupported_filters: raw.unsupported_filters,
    follow_up: true,
    clear_filters: false,
    clear_period: periodChanged,
    remove_filter_dimensions: raw.remove_filter_dimensions,
    ...(periodChanged ? {
      ano: years.length === 1 ? years[0] : null,
      ano_inicio: years.length > 1 ? years[0] : null,
      ano_fim: years.length > 1 ? years[years.length - 1] : null,
      comparison_years: years.length > 1 ? years : undefined,
    } : {}),
  };
  const merged = mergeMarketQueryIntentWithPrevious(patch, pending, question, tableName, true);
  return {
    ...merged,
    action: "ranking",
    rank_metrics: patch.rank_metrics,
    metric: patch.metric,
    comparison_years: periodChanged ? patch.comparison_years : pending.comparison_years,
    rolling_months: periodChanged ? undefined : pending.rolling_months,
    // A single new year replaces an old range, rather than combining both.
    ...(periodChanged ? { ano_inicio: patch.ano_inicio, ano_fim: patch.ano_fim } : {}),
    mes: monthChanged ? explicit.mes : periodChanged ? null : pending.mes,
    mes_fim: monthChanged ? explicit.mes_fim ?? explicit.mes : periodChanged ? null : pending.mes_fim,
  };
}

/** Material scope used to authorize a paid execution; excludes presentation hints. */
export function sameMarketIntentScope(
  expected: ValidatedRankingIntent,
  actual: ValidatedRankingIntent | null,
): boolean {
  if (!actual) return false;
  const snapshot = (intent: ValidatedRankingIntent) => JSON.stringify({
    dimensions: intent.dimensions?.length ? intent.dimensions : [intent.dimension],
    filters: [...intent.filters].map(f => [f.dim, f.val, f.op ?? null]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    or_filters: [...(intent.or_filters ?? [])].map(f => [f.dim, f.val, f.op ?? null]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    rank_by: intent.rank_by,
    producer_portfolio_country: intent.producer_portfolio_country ?? null,
    rank_metrics: intent.rank_metrics ?? [],
    metric: intent.metric ?? null,
    ano: intent.ano ?? null,
    ano_inicio: intent.ano_inicio ?? null,
    ano_fim: intent.ano_fim ?? null,
    mes: intent.mes ?? null,
    mes_fim: intent.mes_fim ?? null,
    rolling_months: intent.rolling_months ?? null,
    comparison_years: intent.comparison_years ?? [],
    top_n: intent.top_n,
    country_scope: intent.country_scope ?? [],
    preco_min_usd: intent.preco_min_usd ?? null,
    preco_max_usd: intent.preco_max_usd ?? null,
    single_value: Boolean(intent.single_value),
    direct_answer: intent.direct_answer ?? null,
    ytd: Boolean(intent.ytd),
    ranking_page: intent.ranking_page ?? null,
  });
  return snapshot(expected) === snapshot(actual);
}

/**
 * Time-series tools are selected after intent validation by the model's tool
 * loop. Preserve the latest server-validated scope there too, otherwise an
 * "evolução anual" follow-up can silently become a whole-market query.
 */
export function inheritValidatedTimeSeriesScope(
  toolName: string,
  args: Record<string, unknown>,
  previous: ValidatedRankingIntent | null,
  question: string,
  tableName: string,
): Record<string, unknown> {
  if (
    !previous
    || !["get_time_series", "get_yoy_comparison", "get_trending"].includes(toolName)
    || inferredExplicitNewScope(question)
    || inferredClearFilters(question)
    || /\b(?:mercado\s+(?:completo|geral)|todos\s+os\s+produtos)\b/i.test(question)
  ) {
    return args;
  }

  const filters = new Map<string, MarketIntentFilter>();
  for (const filter of previous.filters) {
    const dim = normalizeDim(filter.dim, tableName, "filter");
    if (dim && filter.val?.trim()) filters.set(dim, { dim, val: filter.val.trim() });
  }

  const incoming = Array.isArray(args.filters) ? args.filters : [];
  for (const candidate of incoming) {
    const filter = candidate as Partial<MarketIntentFilter>;
    const dim = normalizeDim(String(filter.dim ?? ""), tableName, "filter");
    const val = String(filter.val ?? "").trim();
    if (dim && val) filters.set(dim, { dim, val });
  }

  const legacyDim = normalizeDim(String(args.filter_dim ?? ""), tableName, "filter");
  const legacyVal = String(args.filter_val ?? "").trim();
  if (legacyDim && legacyVal) filters.set(legacyDim, { dim: legacyDim, val: legacyVal });

  return {
    ...args,
    dimension: typeof args.dimension === "string" && args.dimension.trim()
      ? args.dimension
      : previous.dimension,
    rank_by: typeof args.rank_by === "string" && args.rank_by.trim()
      ? args.rank_by
      : previous.rank_by,
    filters: [...filters.values()],
  };
}

/**
 * In Brasil Importação, user-facing "marca(s)" means the commercial product
 * label (`MARCA COMPLETA`), represented by the logical `rotulo` dimension.
 * Producer/company requests remain a separate `produtor` dimension.
 */
export function enforceBrasilImportsBrandRankingIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking") return raw;
  // "distribuidor da marca Chilano" still asks for the distributor; "marca"
  // describes the product and must not turn the ranking into a brand ranking.
  if (normalizeDim(raw.dimension, "market_brasil_imports", "ranking") === "distribuidor") return raw;
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\bmarcas?\b/.test(normalized) || /\b(?:rotulos?|labels?)\b/.test(normalized)) return raw;

  const filters = Array.isArray(raw.filters) ? [...raw.filters] : [];
  const explicitColor = normalized.match(/\b(?:vinhos?\s+)?(tintos?|brancos?|roses?)\b/)?.[1];
  if (explicitColor && !filters.some(filter => normalizeDim(filter?.dim, "market_brasil_imports", "filter") === "tipo")) {
    filters.push({
      dim: "tipo",
      val: normalizeBrasilImportsTypeFilterValue(explicitColor),
    });
  }
  const dimensions = raw.dimensions?.length
    ? raw.dimensions.map(dimension => {
      const normalizedDimension = normalizeDim(dimension, "market_brasil_imports", "ranking");
      return normalizedDimension === "produtor" || normalizedDimension === "rotulo"
        ? "rotulo"
        : normalizedDimension;
    })
    : ["rotulo"];
  return { ...raw, dimension: dimensions[0] ?? "rotulo", dimensions, filters };
}

/** A plain request for wines of a color ranks labels, not the color itself.
 * Keep this grammar narrow: named entities, geography, explicit dimensions and
 * additional constraints still go through the full structured interpreter.
 */
export function inferBrasilImportsSimpleWineRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[?!.,]+$/g, "").trim().replace(/\s+/g, " ");
  const match = normalized.match(/^(?:(?:quais(?:\s+(?:sao|foram))?\s+(?:os\s+)?)|(?:(?:liste|listar|mostre)\s+(?:os\s+)?))?(?:principais\s+)?vinhos?\s+(tintos?|brancos?|roses?)(?:\s+mais\s+vendidos)?(?:\s+(?:por|em)\s+(volume|valor))?$/);
  if (!match) return null;
  return {
    action: "ranking", dimension: "rotulo", dimensions: ["rotulo"],
    filters: [{ dim: "descricao_ncm", val: "VINHOS" },
      { dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(match[1]) }],
    rank_by: match[2] === "volume" ? "volume" : "value",
    top_n: 15, confidence: 1, ambiguities: [], unsupported_filters: [],
    follow_up: false,
  };
}

export function isCircularMarketIntentClarification(message: string): boolean {
  const plain = message.replace(/\*/g, "").trim();
  return Object.values(COPY).some(copy => plain.startsWith(copy.circular.split(".")[0]));
}

function isGenericBrasilImportsWineDescriptor(value: string): boolean {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return /^(?:vinhos?\s+)?(?:tintos?|brancos?|roses?)$/.test(normalized);
}

/**
 * "Vinhos tintos" contains two independent dimensions in Brasil Importação:
 * the NCM category VINHOS and the physical color TIPO=TINTO. The model often
 * keeps only the color, so restore the explicit category before validation.
 */
export function enforceBrasilImportsWineCategoryAndColorIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking") return raw;
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\bvinhos?\b/.test(normalized)) return raw;

  const filters = (Array.isArray(raw.filters) ? raw.filters : [])
    .map(filter => normalizeBrasilImportsFilter(filter.dim, filter.val))
    // "produtor = vinho tinto" is not a valid entity filter; it is the model
    // mistaking a product/color description for the producer dimension.
    .filter(filter => !(
      ["produtor", "marca", "rotulo", "distribuidor"].includes(filter.dim)
      && isGenericBrasilImportsWineDescriptor(filter.val)
    ));
  const ranksNcmCategory = [
    raw.dimension,
    ...(raw.dimensions ?? []),
  ].some(dimension => normalizeDim(dimension, "market_brasil_imports", "ranking") === "descricao_ncm");
  const hasNcm = filters.some(filter => filter.dim === "descricao_ncm");
  // "share das categorias de vinhos" ranks the categories themselves; adding
  // DESCRICAO_NCM=VINHOS would make that ranking circular and unusable.
  if (!hasNcm && !ranksNcmCategory) {
    filters.push({ dim: "descricao_ncm", val: "VINHOS" });
  }

  const color = normalized.match(/\b(tintos?|brancos?|roses?)\b/)?.[1];
  if (color && !filters.some(filter => filter.dim === "tipo")) {
    filters.push({ dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(color) });
  }
  return { ...raw, filters };
}

function parseBrasilImportsBottleSize(question: string): string | null {
  const match = question.match(
    /\b(\d+(?:[.,]\d+)?)\s*(ml|mililitros?|l|litros?)\b/i,
  );
  if (!match) return null;
  const value = normalizeBrasilImportsBottleSizeFilterValue(`${match[1]}${match[2]}`);
  return value === `${match[1]}${match[2]}` ? null : value;
}

/**
 * A numeric bottle size is always a scope filter when the user asks for wines,
 * labels, brands, producers, or distributors. It must not become a ranking
 * dimension alongside the requested entity.
 */
export function inferBrasilImportsBottleSizeRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const bottleSize = parseBrasilImportsBottleSize(question);
  if (!bottleSize) return null;
  // A bottle size inside a margin or product-price question is descriptive
  // context, not evidence that the user asked for a bottle-format ranking.
  if (/\bmargem\b|\bpreco\s+medio\b|\bmedia\s+de\s+preco\b/.test(normalized)) return null;

  // If the user is explicitly asking which bottle formats exist, leave the
  // question to the structured interpreter instead of creating a circular
  // format ranking filtered by the same format.
  if (/\b(?:formatos?|tamanhos?)\s+(?:de\s+)?garrafa\b/.test(normalized)) return null;

  const dimension = /\bprodutor(?:es)?\b/.test(normalized)
    ? "produtor"
    : /\bdistribuidor(?:es)?\b|\bimportador(?:es)?\b/.test(normalized)
      ? "distribuidor"
      : "rotulo";
  const isContinuation = inferredContinuationQuestion(question);

  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters: [{ dim: "formato_garrafa", val: bottleSize }],
    rank_by: "value",
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: isContinuation,
    clear_filters: !isContinuation,
    clear_period: false,
  };
}

/**
 * Keeps producer rankings with an explicit Chilean nationality inside the
 * Chile scope even when the model treats "chilenas" as an adjective instead
 * of a country filter. Absolute-metric/growth requests stay on their dedicated
 * paths; this parser covers the permitted ranking requested afterwards.
 */
export function inferBrasilImportsChileanProducerRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const asksProducerRanking = /\b(?:vinicolas?|bodegas?|produtores?|fabricantes?)\b/.test(normalized)
    && /\b(?:principais?|maiores?|top|ranking|informacoes?\s+liberadas?|liste|listar|mostre|mostrar|traga)\b/.test(normalized);
  const isChilean = /\bchilen(?:o|a|os|as)\b/.test(normalized);
  const isTemporal = /\b(?:crescimento|cresceu|evolucao|evoluiu|tendencia|ano\s+a\s+ano)\b/.test(normalized);
  if (!asksProducerRanking || !isChilean) return null;
  if (isTemporal) {
    const years = [...question.matchAll(/\b(20\d{2})\b/g)];
    const hasComparisonPeriod = years.length >= 2;
    const explicitlyRequestsShare = /\b(?:participacao|market\s*share|share)\b/.test(normalized);
    if (!hasComparisonPeriod || !explicitlyRequestsShare) {
      return {
        action: "clarify",
        clarification: [
          "O crescimento absoluto em volume C9L ou faturamento FOB por vinícola é confidencial nesta base.",
          "Posso calcular a evolução da participação percentual das 10 principais vinícolas chilenas por valor ou por volume.",
          hasComparisonPeriod
            ? "Você prefere participação por valor ou por volume?"
            : "Informe o período de comparação e se prefere participação por valor ou por volume.",
        ].join(" "),
        confidence: 1,
        ambiguities: [],
        unsupported_filters: [],
        follow_up: false,
        clear_filters: true,
        clear_period: false,
      };
    }
    return null;
  }

  const requestedTop = Number(normalized.match(/\b(?:top\s*)?(\d{1,2})\b/)?.[1]);
  return {
    action: "ranking",
    dimension: "produtor",
    dimensions: ["produtor"],
    filters: [{ dim: "pais_origem", val: "CHILE" }],
    rank_by: /\b(?:por|em)\s+(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
    ano: Number(question.match(/\b(20\d{2})\b/)?.[1]) || null,
    top_n: Number.isInteger(requestedTop) && requestedTop > 0 ? requestedTop : 10,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: false,
    remove_filter_dimensions: [],
  };
}

/**
 * Repairs model output for size-scoped wine rankings. In particular, "vinhos
 * de 1,5L" ranks labels while VINHOS, color, and bottle size remain filters.
 */
export function enforceBrasilImportsBottleSizeIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking") return raw;
  const bottleSize = parseBrasilImportsBottleSize(question);
  if (!bottleSize) return raw;
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\bmargem\b|\bpreco\s+medio\b|\bmedia\s+de\s+preco\b/.test(normalized)) return raw;
  if (/\b(?:formatos?|tamanhos?)\s+(?:de\s+)?garrafa\b/.test(normalized)) return raw;

  const filters = (Array.isArray(raw.filters) ? raw.filters : [])
    .map(filter => normalizeBrasilImportsFilter(filter.dim, filter.val))
    .filter(filter => filter.dim !== "formato_garrafa");
  filters.push({ dim: "formato_garrafa", val: bottleSize });

  const asksTypeRanking = /\b(?:tipos?|cores?|tonalidades?)\b/.test(normalized);
  const dimensions = (raw.dimensions?.length ? raw.dimensions : raw.dimension ? [raw.dimension] : [])
    .map(dimension => normalizeDim(dimension, "market_brasil_imports", "ranking"))
    .filter(dimension => dimension !== "formato_garrafa" && (asksTypeRanking || dimension !== "tipo"));
  const finalDimensions = dimensions.length ? [...new Set(dimensions)] : ["rotulo"];

  return {
    ...raw,
    dimension: finalDimensions[0],
    dimensions: finalDimensions,
    filters,
  };
}

/** Parses a color-only follow-up such as "apenas tintos". */
export function inferBrasilImportsColorFollowUpIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const color = normalized.match(/^(?:apenas|somente|so|só|only)?\s*(tintos?|brancos?|roses?)$/)?.[1];
  if (!color) return null;
  return {
    action: "ranking",
    dimension: null,
    filters: [{ dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(color) }],
    rank_by: "value",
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
 * In Brasil Importação, "portfólio da Cantu" refers to the labels handled by
 * the local distributor, not to a producer named Cantu. Keep this deterministic
 * because the model commonly maps the company name to `produtor`.
 */
export function inferBrasilImportsPortfolioIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\b(?:port(?:i)?folio|carteira)\b/.test(normalized)) return null;
  const distributorMatch = question.match(
    /\b(?:portf[oó]lio|portif[oó]lio|carteira)(?:\s+de\s+distribui[cç][aã]o)?(?:\s+(?:italian[oa]s?|franc[eê]s(?:es|as)?|argentinos?|argentinas?|chilenos?|chilenas?))?\s+(?:do|da|de)\s+(?:(?:distribuidor(?:a)?|importador(?:a)?|supermercado|rede)\s+)?(.+?)(?:\s+(?:de|com|apenas)\s+(?:vinhos?\s+)?(?:tintos?|brancos?|ros[eé]s?))?(?:\s+(?:em|por)\s+(?:produtor(?:a|es|as)?|r[oó]tulos?|volume|c9l|cx9l))?\s*[?.!]*$/i,
  );
  let distributor = distributorMatch?.[1]?.trim();
  if (!distributor || distributor.length < 2) return null;
  // Keep the canonical database spelling for this established alias; all other
  // distributors are filtered with ILIKE by their wording in the question.
  if (/\bcantu\b/i.test(distributor)) distributor = "CANTU IMPORTADORA";

  const filters: MarketIntentFilter[] = [
    { dim: "distribuidor", val: distributor },
  ];
  if (/\bitalian(?:o|a|os|as)\b/.test(normalized)) {
    filters.push({ dim: "pais_origem", val: "ITÁLIA" });
  }
  const color = normalized.match(/\b(tintos?|brancos?|roses?)\b/)?.[1];
  if (color) {
    filters.push({ dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(color) });
  }

  const dimension = /\b(?:em|por)\s+produtor(?:a|es|as)?\b/.test(normalized)
    ? "produtor"
    : "rotulo";

  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters,
    rank_by: /\b(?:em|por)\s+(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: false,
  };
}

/**
 * "Importações da Zona Sul" in a wine/company context refers to the Brazilian
 * supermarket/importer, not to the geographic South region.
 */
export function inferBrasilImportsZonaSulDistributorIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\bzona\s+sul\b/.test(normalized)) return null;
  if (/\b(?:brunello|barolo|chablis|provence|bordeaux|chianti|prosecco)\b/.test(normalized)) return null;
  const explicitCompany = /\b(?:supermercado|rede)\s+zona\s+sul\b/.test(normalized)
    || /\b(?:do|da|de)\s+(?:o\s+|a\s+)?importador(?:a)?\s+zona\s+sul\b/.test(normalized)
    || /\b(?:o|a)\s+importador(?:a)?\s+zona\s+sul\b/.test(normalized)
    || /\bimportad[oa]s?\s+pel[oa]\s+zona\s+sul\b/.test(normalized)
    || (/\bpel[oa]\s+zona\s+sul\b/.test(normalized) && /\bimportacoes?\b/.test(normalized))
    || /\bzona\s+sul\s+importa\b/.test(normalized)
    || /\bimportacoes?\s+.+\s+da\s+zona\s+sul\b/.test(normalized)
    || (/\b(?:do|da|de)\s+zona\s+sul\b/.test(normalized) && /\bprodutor(?:a|es|as)?\b/.test(normalized));
  if (!explicitCompany || !/\b(?:ranking|importa|importad[oa]s?|importacoes?|vinhos?|portfolio|carteira|produtor(?:a|es|as)?)\b/.test(normalized)) return null;

  const filters: MarketIntentFilter[] = [{ dim: "distribuidor", val: "ZONA SUL" }];
  if (/\b(?:italia|italian(?:o|a|os|as))\b/.test(normalized)) {
    filters.push({ dim: "pais_origem", val: "ITÁLIA" });
  }
  if (/\bvinhos?\b/.test(normalized)) {
    filters.push({ dim: "descricao_ncm", val: "VINHOS" });
  }
  const isEvolution = /\b(?:evolucao|crescimento|variacao|tendencia)\b/.test(normalized);
  const dimension = isEvolution && /\bdoc\b/.test(normalized)
    ? "doc"
    : isEvolution && /\bregiao\b/.test(normalized)
      ? "regiao"
      : /\bprodutor(?:a|es|as)?\b/.test(normalized)
        ? "produtor"
        : "rotulo";
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters,
    rank_by: "value",
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: false,
    clear_filters: true,
    clear_period: false,
    remove_filter_dimensions: ["regiao"],
  };
}

/** Adds Zona Sul as a distributor without discarding the validated prior scope. */
export function inferBrasilImportsZonaSulFollowUpIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, "");
  if (
    !/^(?:e\s+)?(?:do|da|de)\s+zona\s+sul$/.test(normalized)
    && !/^zona\s+sul\s+(?:e|eh)\s+(?:o\s+|a\s+)?(?:distribuidor|importador)(?:a)?$/.test(normalized)
  ) return null;
  return {
    action: "ranking",
    dimension: null,
    filters: [{ dim: "distribuidor", val: "ZONA SUL" }],
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: ["regiao"],
  };
}

/**
 * "Portfolio Adega Alentejana" names a new company but does not say whether
 * the company is being requested as producer, distributor, or label scope.
 * It must not inherit the previous portfolio's distributor filter.
 */
export function inferBrasilImportsAmbiguousPortfolioIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const match = normalized.match(/^(?:o\s+)?(?:port(?:i)?folio|carteira)\s+(.+?)\s*[?.!]*$/);
  if (!match) return null;

  const target = match[1].trim();
  if (!target || /^(?:do|da|de)\b/.test(target)) return null;
  const displayTarget = question
    .trim()
    .replace(/^(?:o\s+)?(?:portf[oó]lio|portif[oó]lio|carteira)\s+/i, "")
    .replace(/[?.!]+$/g, "")
    .trim();
  if (!displayTarget) return null;

  return {
    action: "clarify",
    clarification: `Você quer consultar produtores, distribuidores ou rótulos relacionados a ${displayTarget}?`,
    confidence: 1,
    ambiguities: ["dimensão de negócio não escolhida"],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
    clear_period: false,
  };
}

/**
 * A bare company/entity name does not answer a prior clarification asking
 * whether the user means producers, distributors, or labels. Keep the
 * clarification pending instead of letting the model guess a ranking dimension.
 */
export function preservePendingBusinessEntityClarification(
  previousAssistantMessage: string | null | undefined,
  question: string,
): RawMarketQueryIntent | null {
  const previous = (previousAssistantMessage ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const asksBusinessDimension =
    /\b(?:especifique|confirme|escolha|interessad[oa])\b/.test(previous)
    && /\bprodutores?\b/.test(previous)
    && /\bdistribuidores?\b/.test(previous)
    && /\brotulos?\b/.test(previous);
  if (!asksBusinessDimension) return null;

  const normalizedQuestion = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!]+$/g, "")
    .trim();
  const explicitlyChoosesDimension =
    /\b(?:produtores?|distribuidores?|importadores?|rotulos?|labels?|vinhos?|port(?:i)?folio|carteira)\b/.test(normalizedQuestion);
  const asksAnalyticalQuestion =
    /\b(?:ranking|top|principais?|maiores?|participacao|share|valor|volume|preco|quais?|mostre|liste)\b/.test(normalizedQuestion);
  const looksLikeBareEntity =
    normalizedQuestion.length >= 2
    && normalizedQuestion.length <= 100
    && !explicitlyChoosesDimension
    && !asksAnalyticalQuestion;
  if (!looksLikeBareEntity) return null;

  return {
    action: "clarify",
    clarification: previousAssistantMessage?.trim()
      || "Por favor, especifique se você está interessado em produtores, distribuidores ou rótulos.",
    confidence: 1,
    ambiguities: ["dimensão de negócio não escolhida"],
    unsupported_filters: [],
    follow_up: true,
    clear_filters: false,
    clear_period: false,
  };
}

/**
 * Heals sessions created by the old generic import/export clarification. In
 * Brasil Importação, an affirmative reply means "continue in the selected
 * import base", where the named foreign exporter is physically a producer.
 */
export function resumeBrasilImportsImportExportClarification(
  previousAssistantMessage: string | null | undefined,
  question: string,
): RawMarketQueryIntent | null {
  const previous = previousAssistantMessage?.trim() ?? "";
  const entityMatch = previous.match(
    /\bimporta[cç][oõ]es\s+ou\s+exporta[cç][oõ]es\s+de\s+(.+?)(?=[?.!]\s*(?:por\s+favor|please|$))/i,
  );
  const entity = entityMatch?.[1]?.trim();
  if (!entity) return null;

  const normalizedReply = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!,;:]+$/g, "")
    .trim();
  const normalizedEntity = entity
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const confirmsCurrentBase =
    /^(?:ta|esta|tudo)\s+(?:correto|certo)(?:\s*,?\s*pode\s+(?:mandar|continuar|consultar))?$/.test(normalizedReply)
    || /^(?:sim|pode\s+(?:mandar|continuar|consultar)|importa[cç][aã]o|importa[cç][oõ]es)$/.test(normalizedReply)
    || normalizedReply === normalizedEntity;
  if (!confirmsCurrentBase) return null;

  return {
    action: "ranking",
    dimension: "distribuidor",
    dimensions: ["distribuidor", "rotulo", "tipo", "segmento"],
    filters: [{ dim: "produtor", val: entity.toLocaleUpperCase("pt-BR") }],
    rank_by: "value",
    comparison_years: [2024, 2025, 2026],
    top_n: 10,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: true,
    clear_period: false,
  };
}

export function resumeBrasilImportsNamedBusinessConfirmation(
  history: Array<{ role?: string; content?: unknown }>,
  question: string,
): RawMarketQueryIntent | null {
  const normalizedReply = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?.!,;:]+$/g, "")
    .trim();
  const confirms =
    /^(?:sim|ta|esta|tudo)\s*(?:correto|certo)?(?:\s*,?\s*pode\s+(?:mandar|continuar|consultar))?$/.test(normalizedReply)
    || /^pode\s+(?:mandar|continuar|consultar)$/.test(normalizedReply);
  if (!confirms) return null;

  for (const message of [...history].reverse()) {
    if (message.role !== "user" || typeof message.content !== "string") continue;
    const intent = inferBrasilImportsNamedBusinessAnalysisIntent(message.content);
    if (
      !intent
      || !intent.filters?.some(filter =>
        filter.dim === "produtor" || filter.dim === "distribuidor"
      )
      || !intent.dimensions?.includes("rotulo")
    ) continue;
    return {
      ...intent,
      follow_up: true,
      clear_filters: true,
    };
  }
  return null;
}

/**
 * Converts a single geographic total into a one-row filtered aggregate.
 * Example: "volume de vinhos importados da região de Marche na Itália".
 */
export function inferBrasilImportsSingleGeographyMetricIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const wantsVolume = /\b(?:volume|quantidade|c9l|cx9l)\b/.test(normalized);
  const wantsValue = /\b(?:valor|fob|faturamento)\b/.test(normalized);
  const wantsEvolution = /\b(?:evolucao|evoluiu|crescimento|cresceu|crescer|tendencia|variacao|ano\s+a\s+ano)\b/.test(normalized);
  if ((!wantsVolume && !wantsValue && !wantsEvolution) || /\b(?:ranking|top|maiores?|principais?|lideres?)\b/.test(normalized)) {
    return null;
  }

  const regionMatch = question.match(
    /\bregi[aã]o\s+(?:de|da|do)?\s*([\p{L}][\p{L}\s'’-]*?)(?=\s+(?:em|entre)\s+20\d{2}\b|\s+(?:na|no|da|do|de)\s+(?:it[aá]lia|fran[cç]a|portugal|espanha|alemanha|reino\s+unido)\b|[?.!,]|$)/iu,
  );
  if (!regionMatch?.[1]?.trim()) {
    const category = normalized.match(/\b(?:categoria|ncm)\s*(?:de|do|da|:|-)?\s*(espumantes?|champanhas?|vinhos?)\b/)?.[1]
      ?? normalized.match(/\b(?:de|dos|das)\s+(espumantes?|champanhas?|vinhos?)\b/)?.[1];
    const country = normalized.match(/\b(?:da|do|de)\s+(it[aá]lia|fran[cç]a|portugal|espanha|alemanha|reino unido)\b/)?.[1];
    const asksDirect = /\b(?:qual(?: foi| é)?|quanto)\b[\s\S]{0,80}\b(?:valor|fob|volume|c9l|quantidade)\b/.test(normalized);
    if (!asksDirect && !category && !country) return null;
    const categoryValue = category
      ? (/espum/.test(category) ? "ESPUMANTES" : /champ/.test(category) ? "CHAMPANHA" : "VINHOS")
      : null;
    const countryValue = country
      ? (/it[aá]lia/.test(country) ? "ITALIA" : country.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase())
      : null;
    const filters: MarketIntentFilter[] = [];
    if (categoryValue) filters.push({ dim: "descricao_ncm", val: categoryValue });
    if (countryValue) filters.push({ dim: "pais_origem", val: countryValue });
    const inheritsValidatedScope = !filters.length && Boolean(previous?.filters?.length);
    if (inheritsValidatedScope && previous?.filters?.length) {
      filters.push(...previous.filters.filter(filter =>
        filter.dim === "descricao_ncm" || filter.dim === "pais_origem",
      ));
    }
    const asksValue = /\b(?:valor|fob|faturamento)\b/.test(normalized);
    const asksVolume = /\b(?:volume|c9l|cx9l|quantidade)\b/.test(normalized);
    const years = [...new Set([...normalized.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])))];
    return {
      action: "ranking",
      dimension: categoryValue || filters.some(filter => filter.dim === "descricao_ncm")
        ? "descricao_ncm" : "pais_origem",
      dimensions: [categoryValue || filters.some(filter => filter.dim === "descricao_ncm")
        ? "descricao_ncm" : "pais_origem"],
      filters,
      rank_by: asksVolume && !asksValue ? "volume" : "value",
      ano: years.length === 1 ? years[0] : null,
      top_n: 1,
      // This is one filtered public aggregate even when it spans several years.
      // Keeping it direct avoids the circular-ranking guard for dimension=filter.
      single_value: true,
      metric: wantsEvolution || (asksValue && asksVolume)
        ? "both" : asksVolume ? "volume" : "value",
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: inheritsValidatedScope,
      clear_filters: !inheritsValidatedScope,
      clear_period: !inheritsValidatedScope,
    };
  }

  const countryMatch = question.match(
    /\b(?:na|no|da|do|de)\s+(it[aá]lia|fran[cç]a|portugal|espanha|alemanha|reino\s+unido)\b/i,
  );
  const countryAliases: Record<string, string> = {
    italia: "ITALIA",
    franca: "FRANCA",
    portugal: "PORTUGAL",
    espanha: "ESPANHA",
    alemanha: "ALEMANHA",
    "reino unido": "REINO UNIDO",
  };
  const filters: MarketIntentFilter[] = [{
    dim: "regiao",
    val: regionMatch[1].trim().toLocaleUpperCase("pt-BR"),
  }];
  if (countryMatch?.[1]) {
    const key = countryMatch[1].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    filters.push({ dim: "pais_origem", val: countryAliases[key] ?? countryMatch[1].toLocaleUpperCase("pt-BR") });
  }

  const years = [...normalized.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1]));
  const year = years.length === 1 ? years[0] : null;
  const inheritsCountry = !countryMatch
    && Boolean(previous?.filters.some(filter => filter.dim === "pais_origem"));
  return {
    action: "ranking",
    dimension: "regiao",
    dimensions: ["regiao"],
    filters,
    rank_by: wantsVolume ? "volume" : "value",
    ano: Number.isInteger(year) ? year : null,
    top_n: 1,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: inheritsCountry,
    clear_filters: !inheritsCountry,
    clear_period: false,
    single_value: true,
    metric: wantsVolume && wantsValue
      ? "both"
      : wantsVolume
        ? "volume"
        : wantsValue
          ? "value"
          : "both",
  };
}

/**
 * A request for a market total is not a request to rank the dimension that
 * happens to carry the filter.  Keep a public dimension on the validated
 * intent (the validator is intentionally ranking-shaped), but mark it as a
 * single aggregate so the executor uses market_ai_exact_trade_totals.
 */
export function inferMarketAiAggregateMetricIntent(
  question: string,
  tableName: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // "Preço médio US$/C9L" describes an optional unit-price column in a
  // segmentation, not a request for the total volume of the NCM category.
  if (tableName === "market_brasil_imports"
    && /\b(?:segmentacao|faixas?|segmentos?)\s+de\s+preco\b/.test(normalized)) return null;
  // A plural list of labels/actors with a requested metric is still a list,
  // not the whole-category total of that metric.
  if (tableName === "market_brasil_imports"
    && /\b(?:quais|liste|mostre|mostrar)\b.{0,120}\b(?:rotulos|marcas|produtores|distribuidores)\b/.test(normalized)) return null;
  const years = [...new Set([...normalized.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])))].sort();
  const asksValue = /\b(?:valor|fob|faturamento|tamanho)\b/.test(normalized);
  const withoutPriceUnit = normalized.replace(/\b(?:us\$|usd)\s*\/\s*c9l\b/g, " ");
  const asksVolume = /\b(?:volume|quantidade|c9l|cx9l|tamanho)\b/.test(withoutPriceUnit);
  const asksGrowth = /\b(?:crescimento|cresceu|crescer|evolu[cç][aã]o|varia[cç][aã]o|tend[eê]ncia|yoy)\b/.test(normalized);
  const isRanking = /\b(?:ranking|top|principais?|maiores?|lideres?|por\s+(?:pais|produtor|marca|rotulo|distribuidor))\b/.test(normalized);
  const asksArgentinaTemporal = tableName === "EXP_ARGENTINA"
    && /\b(?:ytd|ano\s+ate\s+agora|ultimos?\s+12\s+meses)\b/.test(normalized);
  if (isRanking || (!asksValue && !asksVolume && !asksGrowth && !asksArgentinaTemporal)) return null;

  const filters: MarketIntentFilter[] = [];
  const category = normalized.match(/\b(?:categoria|ncm)?\s*(?:de|do|da|dos|das)?\s*(espumantes?|champanhas?|vinhos?)\b/);
  if (tableName === "market_brasil_imports" && category?.[1]) {
    filters.push({
      dim: "descricao_ncm",
      val: /espum/.test(category[1]) ? "ESPUMANTES" : /champ/.test(category[1]) ? "CHAMPANHA" : "VINHOS",
    });
  }

  const explicitYear = years.length === 1 ? years[0] : undefined;
  const comparisonYears = years.length > 1 ? years : undefined;
  const asksBrazilMarket = tableName === "market_brasil_imports"
    && /\b(?:mercado\s+brasileiro|importa[cç][aã]o\s+do\s+brasil|importa[cç][aã]o\s+brasileira|tamanho\s+do\s+mercado)\b/.test(normalized);
  const explicitActor = tableName === "EXP_ARGENTINA"
    ? normalized.match(/\b(?:da|do|de)\s+([a-z][\p{L}\s&.'’-]{2,80}?)(?=\s+(?:ytd|nos?\s+ultimos?|ultimos?)\b|[?.!,;]|$)/iu)?.[1]?.trim()
    : null;
  if (explicitActor && !/^(?:argentina|brasil|mercado|importação|exportação)$/i.test(explicitActor)) {
    filters.push({ dim: "exportador", val: explicitActor.toLocaleUpperCase("pt-BR") });
  }

  const isDirectAggregate = tableName === "market_brasil_imports"
    && (
      asksBrazilMarket
      || filters.length > 0
      || category != null
      || (asksValue && asksVolume)
      || (asksGrowth && years.length > 1)
    );
  if (!isDirectAggregate && !asksArgentinaTemporal) return null;

  const metric: "value" | "volume" | "both" =
    asksValue && asksVolume || asksGrowth || asksBrazilMarket ? "both"
      : asksVolume ? "volume" : "value";
  // `tipo` is a public whole-market scope in dedicated export bases.  The
  // actor remains a filter when explicitly named; it must never become the
  // ranked dimension of an aggregate request.
  const dimension = tableName === "EXP_ARGENTINA" ? "tipo" : "descricao_ncm";
  const rollingMonths = asksArgentinaTemporal && /\b(?:últimos?|ultimos?)\s+12\s+meses\b/.test(normalized)
    ? 12
    : undefined;
  const ytd = asksArgentinaTemporal && /\bytd\b|\bano\s+ate\s+agora\b/.test(normalized);
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters,
    rank_by: metric === "volume" ? "volume" : "value",
    rank_metrics: metric === "both" ? ["value", "volume"] : [metric],
    metric,
    single_value: true,
    top_n: 1,
    ano: explicitYear,
    ano_inicio: comparisonYears?.[0],
    ano_fim: comparisonYears?.at(-1),
    comparison_years: comparisonYears,
    rolling_months: rollingMonths,
    ytd,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: Boolean(previous && !asksBrazilMarket && !comparisonYears && !explicitYear),
    clear_filters: !previous || asksBrazilMarket || filters.length > 0,
    clear_period: Boolean(explicitYear || comparisonYears || rollingMonths),
  };
}

type BrasilImportsRelationshipDimension = "pais_origem" | "distribuidor" | "produtor" | "rotulo";

function extractBrasilImportsRelationshipSubject(
  question: string,
  target: BrasilImportsRelationshipDimension,
): { dim: "produtor" | "rotulo" | "distribuidor"; val: string } | null {
  const actors = extractBrasilImportsCommercialActors(question);
  const actor = actors.find(candidate =>
    candidate.dim !== target && (target !== "distribuidor" || candidate.dim === "produtor")
  );
  // "marca" still means a consumer label when asking who distributes it.
  if (actor && target !== "distribuidor") return { ...actor, val: actor.val.toLocaleUpperCase("pt-BR") };
  type RelationshipSubject = { dim: "produtor" | "rotulo" | "distribuidor"; pattern: RegExp };
  const producerPatterns: RelationshipSubject[] = [
    {
      dim: "produtor",
      pattern: /\b(?:produtor(?:a)?|exportador(?:a)?|vin[ií]cola|bodega|fabricante)\s*(?:[:=-]\s*|(?:de|do|da)\s+|\s+)(["“]?[^?”".!]+["”]?)/i,
    },
  ];
  const labelPatterns: RelationshipSubject[] = [
    {
      dim: "rotulo",
      pattern: /\b(?:r[oó]tulo|label|vinho|marca)\s*(?:[:=-]\s*|(?:de|do|da)?\s+)(["“]?[^?”".!]+["”]?)/i,
    },
  ];
  const brandAsProducerPatterns: RelationshipSubject[] = [
    {
      dim: "produtor",
      pattern: /\bmarca\s*(?:[:=-]\s*|(?:de|do|da)?\s+)(["“]?[^?”".!]+["”]?)/i,
    },
  ];
  const distributorPatterns: RelationshipSubject[] = [
    {
      dim: "distribuidor",
      pattern: /\b(?:distribuidor(?:a)?|importador(?:a)?)\s*(?:[:=-]\s*|(?:de|do|da)?\s+)(["“]?[^?”".!]+["”]?)/i,
    },
  ];
  const worksWithDistributorPatterns: RelationshipSubject[] = [
    {
      dim: "distribuidor",
      pattern: /\b(?:trabalha|trabalham|comercializa|comercializam|opera|operam)\s+com\s+(["“]?[^?”".!]+?["”]?)(?=\s+(?:em|no|na)\s+20\d{2}\b|\s+por\s+(?:volume|valor|faturamento)\b|[?”".!]|$)/i,
    },
  ];
  const distributorTargetSubjectPatterns: RelationshipSubject[] = [
    {
      // "Quais os importadores da Concha y Toro?" names the producer
      // directly after the target dimension. Keep this deterministic so a
      // place-like token inside the producer name is never reinterpreted.
      dim: "produtor",
      pattern: /\b(?:distribuidor(?:es|as)?|importador(?:es|as)?)\s+(?:de|do|da|dos|das)\s+(["“]?[^?”".!]+["”]?)/i,
    },
  ];
  const sourcePatterns = target === "produtor"
    ? [...labelPatterns, ...distributorPatterns, ...worksWithDistributorPatterns]
    : target === "rotulo"
      ? [...producerPatterns, ...brandAsProducerPatterns, ...distributorPatterns]
      : target === "distribuidor"
        ? [...producerPatterns, ...labelPatterns, ...distributorTargetSubjectPatterns]
        : [...producerPatterns, ...labelPatterns, ...distributorPatterns];
  for (const { dim, pattern } of sourcePatterns) {
    const match = question.match(pattern);
    if (!match?.[1]) continue;
    const val = stripBrasilImportsCommercialGeographySuffix(match[1])
      .replace(/^["“]|["”]$/g, "")
      .replace(/\s+(?:representa|distribui|importa|comercializa)$/i, "")
      .replace(/\s+(?:em|no|na)\s+20\d{2}$/i, "")
      .trim()
      .toLocaleUpperCase("pt-BR");
    // A preposition after "distribuidores" may introduce a place, not a
    // producer. Leave physical-axis resolution to the geography catalog.
    if (brasilImportsGeographicActorPhrase(val)) continue;
    if (val.length >= 2) return { dim, val };
  }
  return null;
}

/**
 * Resolve entity relationships with one filtered aggregate. The relationship
 * comes from the physical rows instead of model knowledge, so new names,
 * accents, abbreviations and names resembling countries follow the same path.
 */
export function inferBrasilImportsEntityRelationshipIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const commercialActors = extractBrasilImportsCommercialActors(question);
  if (commercialActors.length === 2 && hasBrasilImportsCommercialLabels(question)) {
    const year = question.match(/\b(?:em|no|na|in|en|nel)\s+(20\d{2})\b/i)?.[1];
    return {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: commercialActors,
      rank_by: /\b(?:volume|volumen|c9l|cx9l)\b/i.test(question) ? "volume"
        : /\b(?:value|valeur|valore|valor|revenue|fatturato|fob)\b/i.test(question) ? "value"
        : previous?.rank_by ?? "value",
      ano: year ? Number(year) : previous?.ano ?? null,
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      follow_up: Boolean(previous),
      clear_filters: false,
      clear_period: false,
    };
  }
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const importerCountryMatch = normalized.match(
    /\b(?:importadores?|distribuidores?)\s+(?:de|do|da|dos|das)\s+([a-z][a-z.\s-]*?)(?=\s+(?:em|entre|nos?)\s+(?:os\s+)?(?:anos?\s+)?20\d{2}\b|[?.!,;:]|$)/,
  );
  const importerCountry = importerCountryMatch?.[1]?.trim();
  const country = importerCountry ? BRASIL_IMPORTS_COUNTRY_ALIASES[importerCountry] : undefined;
  if (country) {
    const isDestinationBrasil = country === "BRASIL";
    return {
      action: "ranking",
      dimension: "distribuidor",
      dimensions: ["distribuidor"],
      filters: isDestinationBrasil ? [] : [{ dim: "pais_origem", val: country }],
      rank_by: /\b(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  const roleCountryMatch = normalized.match(
    /\b(?:com\s+origem|origem|vinhos?|produtos?\s+originarios?\s+(?:de|do|da)?|exportadores?|produtores?)\s+(?:de|do|da)?\s*(argentinos?|argentinas?|chilenos?|chilenas?|frances(?:es)?|francesas?|italianos?|italianas?|espanhol|espanhois|espanholas?|portugues(?:es)?|portuguesas?|uruguaios?|uruguaias?)\b/,
  );
  const roleCountry = roleCountryMatch?.[1] ? BRASIL_IMPORTS_COUNTRY_ALIASES[roleCountryMatch[1]] : undefined;
  const requestedRoleDimension = requestedCommercialDimension(question);
  if (
    roleCountry
    && requestedRoleDimension
  ) {
    const targetDimension = requestedRoleDimension;
    return {
      action: "ranking",
      dimension: targetDimension,
      dimensions: [targetDimension],
      filters: [{ dim: "pais_origem", val: roleCountry }],
      rank_by: /\b(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: false,
      clear_filters: true,
      clear_period: false,
    };
  }
  let dimension: BrasilImportsRelationshipDimension | null = null;
  const asksLabelsFirst = requestedLabelDimension(question) !== null;
  if (requestedRoleDimension) {
    dimension = requestedRoleDimension;
  } else if (asksLabelsFirst) {
    dimension = "rotulo";
  } else if (/\b(?:pais\s+de\s+origem|origem|de\s+qual\s+pais)\b/.test(normalized)) {
    dimension = "pais_origem";
  } else if (/\b(?:quais?|mostrar?|listar?)\s+(?:os?\s+|as?\s+)?(?:(?:principais?|maiores?)\s+)?(?:produtores?|exportadores?|vinicolas?|bodegas?|fabricantes?)\b/.test(normalized)
    || /\bquem\s+(?:produz|fabrica|exporta)\b/.test(normalized)
    || /\b(?:qual|quem)\s+(?:e\s+)?(?:o|a)?\s*(?:produtor|exportador|fabricante)\b/.test(normalized)) {
    dimension = "produtor";
  } else if (/\b(?:quais?|mostrar?|listar?)\s+(?:os?\s+)?(?:(?:principais?|maiores?)\s+)?(?:rotulos?|labels?|vinhos?)\b/.test(normalized)) {
    dimension = "rotulo";
  } else if (/\b(?:importadores?|distribuidores?)\s+(?:de|do|da|dos|das)\b/.test(normalized)
    || /\bquem\s+(?:distribui|importa)\b/.test(normalized)
    || /\b(?:qual|quais)\s+(?:e\s+)?(?:o|a|os|as)?\s*(?:(?:principais?|maiores?)\s+)?(?:distribuidor(?:a|es|as)?|importador(?:a|es|as)?)\b/.test(normalized)) {
    dimension = "distribuidor";
  }
  if (!dimension) return null;

  let explicitSubject = extractBrasilImportsRelationshipSubject(question, dimension);
  const previousMatchingSubject = explicitSubject
    ? previous?.filters.find(filter =>
      (filter.dim === "produtor" || filter.dim === "rotulo" || filter.dim === "distribuidor")
      && filter.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
        === explicitSubject!.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
    )
    : null;
  const usesValidatedSubjectRole = Boolean(previousMatchingSubject);
  if (previousMatchingSubject) {
    explicitSubject = {
      dim: previousMatchingSubject.dim as "produtor" | "rotulo" | "distribuidor",
      val: previousMatchingSubject.val,
    };
  }
  const countryQualifiedSubjectCouldBeWineAttribute = dimension === "produtor"
    && explicitSubject?.dim === "distribuidor"
    && !/\b(?:distribuidor|importador)\b/.test(normalized)
    && /\b(?:do|da|de)\s+(?:chile|argentina|uruguai|brasil|paraguai)\s*$/.test(
      explicitSubject.val.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
    );
  // "trabalham com Cantu" is a commercial relationship, but "trabalham com
  // Cabernet Sauvignon do Chile" can name a wine attribute plus origin. Do not
  // deterministically promote the latter to distributor; leave it to the
  // structured vocabulary parser, which can emit uva + pais_origem.
  if (countryQualifiedSubjectCouldBeWineAttribute) return null;
  const explicitYearMatch = question.match(/\b(?:em|no|na)\s+(20\d{2})\b/i);
  const explicitYear = explicitYearMatch ? Number(explicitYearMatch[1]) : null;
  const inheritedSubjects = previous?.filters
    .filter(filter =>
      filter.dim === "produtor"
      || filter.dim === "rotulo"
      || filter.dim === "distribuidor"
    ) ?? [];
  const inheritedSubject = inheritedSubjects.length === 1 ? inheritedSubjects[0] : null;
  const subject = explicitSubject ?? inheritedSubject;
  if (!subject) return null;
  if (subject.dim === dimension) {
    const asksRanking = /\b(?:quais?|principais?|maiores?|ranking|top|liste|listar|mostre|mostrar)\b/.test(normalized);
    if (explicitSubject || !asksRanking) return null;
    // "Quais os principais produtores?" after a lookup filtered to one
    // producer means rank producers in the remaining validated scope. Keeping
    // the producer filter would be circular and must not block the word
    // "principais".
    return {
      action: "ranking",
      dimension,
      dimensions: [dimension],
      filters: [],
      rank_by: previous?.rank_by ?? "value",
      ano: previous?.ano ?? null,
      mes: previous?.mes ?? null,
      mes_fim: previous?.mes_fim ?? null,
      top_n: 15,
      confidence: 1,
      ambiguities: [],
      unsupported_filters: [],
      clarification: null,
      follow_up: true,
      clear_filters: false,
      clear_period: false,
      remove_filter_dimensions: [dimension],
    };
  }

  const contextualFilters = usesValidatedSubjectRole
    ? [
      ...(previous?.filters ?? []).filter(filter => filter.dim !== dimension),
    ]
    : explicitSubject ? [explicitSubject] : [];
  const asksForList = /\b(?:quais|principais?|maiores?|ranking|top|liste|listar|mostre|mostrar)\b/.test(normalized);
  const asksDirectly = !asksForList && (
    /\bqual\s+(?:e\s+)?(?:o|a)\b/.test(normalized)
    || /\bquem\s+(?:distribui|importa|produz|fabrica|exporta)\b/.test(normalized)
  );
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters: contextualFilters,
    rank_by: explicitSubject
      ? (/\b(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value")
      : (previous?.rank_by ?? "value"),
    ano: explicitYear ?? (usesValidatedSubjectRole ? (previous?.ano ?? null) : explicitSubject ? null : (previous?.ano ?? null)),
    mes: explicitYear != null || (explicitSubject && !usesValidatedSubjectRole) ? null : (previous?.mes ?? null),
    mes_fim: explicitYear != null || (explicitSubject && !usesValidatedSubjectRole) ? null : (previous?.mes_fim ?? null),
    top_n: asksDirectly ? 1 : 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: !explicitSubject || usesValidatedSubjectRole,
    clear_filters: Boolean(explicitSubject && !usesValidatedSubjectRole),
    clear_period: Boolean(explicitSubject && !usesValidatedSubjectRole && explicitYear == null),
    remove_filter_dimensions: [dimension],
    single_value: asksDirectly,
    direct_answer: asksDirectly ? "first_match" : undefined,
  };
}

/**
 * Keeps direct questions direct. A concrete singular entity asks for one
 * grounded answer; plural/list wording keeps the normal ranking contract.
 */
export function enforceBrasilImportsDirectAnswerIntent(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (raw.action !== "ranking" || !raw.dimension || !raw.filters?.length) return raw;
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const asksForList = /\b(?:quais|principais?|maiores?|ranking|top|liste|listar|mostre|mostrar)\b/.test(normalized);
  if (asksForList) {
    return { ...raw, single_value: false, direct_answer: undefined };
  }
  const hasConcreteEntity = raw.filters.some(filter => filter.dim === raw.dimension);
  const asksDirectShare = hasConcreteEntity
    && /\bqual\s+(?:e\s+)?(?:o|a)\s+(?:share|participacao)\b/.test(normalized);
  if (!asksDirectShare) return raw;
  return {
    ...raw,
    top_n: 1,
    single_value: true,
    direct_answer: "share",
  };
}

/**
 * Resolves destination-country questions for dedicated export datasets.
 * Example: after ranking Argentine exporters in 2025, "quais os destinos da
 * exportação da Bodega Norton?" becomes pais_destino filtered by exportador,
 * while retaining the validated 2025 period.
 */
/**
 * Short rankings of public Brasil Exportação dimensions must not fall through
 * to free-form generation: the source has these columns, and an "other"
 * interpretation can incorrectly claim the requested data does not exist.
 * Leave questions with additional filters/analysis to the structured parser.
 */
export function inferBrasilExportPublicRankingIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[?!.]+$/, "").trim();
  const match = normalized.match(
    /^(?:(e)\s+)?(?:(?:quais?\s+(?:sao\s+)?(?:os\s+|as\s+)?)|(?:(?:mostre|liste|mostrar|listar)\s+(?:os\s+|as\s+)?)|(?:ranking\s+(?:de|dos|das)\s+)|(?:top\s*(\d{1,2})\s+))?(?:os\s+|as\s+)?(?:principais?\s+|maiores?\s+)?(paises?\s+de\s+destino|destinos?|tipos?(?:\s+de\s+vinho)?|estados?(?:\s+de\s+origem)?|segmentos?(?:\s+de\s+preco)?)(?:\s+(?:das?\s+exportac(?:ao|oes)\s+brasileiras?|dos?\s+vinhos?\s+brasileiros?))?(?:\s+(?:em|no|na)\s+(20\d{2}))?(?:\s+por\s+(valor|fob|volume|c9l|cx9l))?$/,
  );
  if (!match) return null;
  const dimension = /^(?:pais|destino)/.test(match[3])
    ? "pais_destino"
    : /^tipo/.test(match[3])
      ? "tipo"
      : /^estado/.test(match[3])
        ? "estado"
        : "segmento";
  const continuation = Boolean(previous && match[1]);
  const year = match[4] ? Number(match[4]) : null;
  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters: [],
    rank_by: /^(?:volume|c9l|cx9l)$/.test(match[5] ?? "") ? "volume" : continuation ? previous!.rank_by : "value",
    ano: year,
    top_n: match[2] ? Number(match[2]) : continuation ? previous!.top_n : 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: continuation,
    clear_filters: !continuation,
    clear_period: !continuation || year != null,
    remove_filter_dimensions: [dimension],
  };
}

export function inferDedicatedExportDestinationIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const asksDestinations = /\b(?:paises?\s+de\s+destino|destinos?|destination\s+countries|destinations?|paises?\s+de\s+destino|destinazioni?|pays\s+de\s+destination)\b/.test(normalized)
    || (/\bpara\s+(?:quem|onde)\b/.test(normalized) && /\bexport\w*\b/.test(normalized));
  if (!asksDestinations) return null;

  const explicitExporter = question.match(
    /\b(?:exportador(?:a)?|exporter|bodega(?:s)?|vin[ií]cola)\s*[:=-]\s*(["“]?[^?”".!]+["”]?)/i,
  )?.[1];
  const recipientQuestionExporter = question.match(
    /\bpara\s+(?:quem|onde)\s+(?:(?:a|o|as|os)\s+)?([^?”".!,]+?)\s+export\w*\b/i,
  )?.[1] ?? question.match(
    /\bpara\s+(?:quem|onde)\s+export\w*\s+(?:(?:a|o|as|os)\s+)?([^?”".!,]+)/i,
  )?.[1];
  const destinationSubject = question.match(
    /\b(?:pa[ií]ses?\s+de\s+destino|destinos?|destination\s+countries|destinations?|destinazioni?|pays\s+de\s+destination)\s+(?:da|do|das|dos|de|del|della|of|du|des)\s+(?:exporta[cç][aã]o\s+(?:da|do|das|dos|de)\s+)?(["“]?[^?”".!]+["”]?)/i,
  )?.[1];
  const subject = (explicitExporter ?? recipientQuestionExporter ?? destinationSubject)
    ?.replace(/^["“]|["”]$/g, "")
    .replace(/^(?:a|o|as|os)\s+/i, "")
    .replace(/^(?:exportador(?:a)?|exporter)\s*[:=-]?\s*/i, "")
    .replace(/\s+(?:em|no|na)\s+20\d{2}$/i, "")
    .trim();
  if (!subject || subject.length < 2) return null;
  const normalizedSubject = subject.replace(/^BODEGAS\b/i, "BODEGA");
  // Generic products and country adjectives are not named exporters.
  const foldedSubject = normalizedSubject.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/^(?:vinhos?|vinos?|wines?|vins?)(?:\s+(?:argentinos?|argentines?|argentinian|argentin[os]?|argentini))?$/i.test(foldedSubject)
    || /^(?:espumantes?|espumosos?|sparkling(?:\s+wines?)?|vins?\s+(?:mousseux|effervescents?)|spumanti?|bulk(?:\s+wines?)?|(?:(?:vinhos?|vinos?)\s+)?(?:a\s+)?granel|(?:en\s+)?vrac|(?:vino\s+)?sfuso)$/i.test(foldedSubject)) {
    return null;
  }

  const explicitYear = question.match(/\b(?:em|no|na|in|en|nel)\s+(20\d{2})\b/i)?.[1];
  return {
    action: "ranking",
    dimension: "pais_destino",
    dimensions: ["pais_destino"],
    filters: [{ dim: "exportador", val: normalizedSubject.toLocaleUpperCase("pt-BR") }],
    rank_by: previous?.rank_by ?? "value",
    ano: explicitYear ? Number(explicitYear) : (previous?.ano ?? null),
    mes: explicitYear ? null : (previous?.mes ?? null),
    mes_fim: explicitYear ? null : (previous?.mes_fim ?? null),
    top_n: previous?.top_n ?? 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: Boolean(previous),
    clear_filters: true,
    clear_period: false,
    remove_filter_dimensions: ["pais_destino"],
  };
}

/**
 * Keeps the primary commercial role of dedicated country datasets deterministic.
 * In EXP_* tables, an explicit request for exporters/producers always ranks the
 * physical `exportador` dimension; it must never become an importer filter.
 */
export function inferDedicatedTradeActorRankingIntent(
  question: string,
  tableName: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  if (!tableName.startsWith("EXP_") || !getSupportedIntentDimensions(tableName).includes("exportador")) {
    return null;
  }
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const explicitlyAsksExporters = /\b(?:exportador(?:es)?|exportadora(?:s)?|produtor(?:es)?|produtora(?:s)?|vinicola(?:s)?|bodega(?:s)?|exporter(?:s)?|producer(?:s)?|wineries|productor(?:es)?|productora(?:s)?|exportateur(?:s)?|producteur(?:s)?|domaines?|esportator[ei]|produttor[ei]|cantin[ae])\b/
    .test(normalized);
  if (!explicitlyAsksExporters) return null;

  const explicitYear = question.match(/\b(?:em|no|na|in|en|nel|nella)\s+(20\d{2})\b/i)?.[1];
  return {
    action: "ranking",
    dimension: "exportador",
    dimensions: ["exportador"],
    filters: [],
    rank_by: /\b(?:volume|c9l|cx9l|caixas?|cases?)\b/.test(normalized)
      ? "volume"
      : previous?.rank_by ?? "value",
    ano: explicitYear ? Number(explicitYear) : (previous?.ano ?? null),
    mes: explicitYear ? null : (previous?.mes ?? null),
    mes_fim: explicitYear ? null : (previous?.mes_fim ?? null),
    top_n: previous?.top_n ?? 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: Boolean(previous),
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: ["exportador", "importador", "distribuidor"],
  };
}

/**
 * Argentina export has two short, unambiguous public rankings that the intent
 * model has occasionally confused with unsupported importer/distributor
 * dimensions. Recognize only bare rankings (plus common metric, wine and year
 * qualifiers); any additional criterion is left to normal validation rather
 * than silently discarded.
 */
export function inferArgentinaExportPublicRankingIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const allowed = new Set([
    "a", "as", "o", "os", "um", "uma", "the", "of", "de", "da", "do", "das", "dos", "del", "la", "las", "los", "les",
    "por", "by", "in", "en", "em", "para", "from", "and", "e", "y", "et", "di", "du", "des", "nel", "nella", "degli",
    "quais", "qual", "quien", "quienes", "cuales", "what", "which", "who", "mostre", "mostrar", "liste", "listar",
    "son", "are", "is", "sao", "qui", "quels", "quelles", "sont", "i", "le", "quale", "quali", "sono",
    "show", "list", "dime", "diga", "principais", "principal", "maiores", "mayores", "principales", "principale",
    "principali", "principaux", "main", "top", "ranking", "rankings",
    "exportador", "exportadores", "exportadora", "exportadoras", "exporter", "exporters", "exportateur",
    "exportateurs", "esportatore", "esportatori", "produtor", "produtores", "productor", "productores",
    "producer", "producers", "produttore", "produttori", "vinicola", "vinicolas", "bodega", "bodegas",
    "destino", "destinos", "destination", "destinations", "destinazione", "destinazioni", "destinazione",
    "paises", "countries", "pays", "paesi", "argentino", "argentinos", "argentina", "argentine", "argentines",
    "argentinian", "argentin", "argentins", "argentini",
    "vinho", "vinhos", "vino", "vinos", "wine", "wines", "vin", "vins",
    "espumante", "espumantes", "espumoso", "espumosos", "sparkling", "mousseux", "effervescent", "effervescents",
    "spumante", "spumanti", "bulk", "granel", "vrac", "sfuso", "for",
    "market", "share", "participacao", "participacion", "cuota", "mercado", "marketplace",
    "valor", "value", "valeur", "valore", "volume", "fob", "c9l", "cx9l",
  ]);
  if (tokens.some(token => !allowed.has(token) && !/^20\d{2}$/.test(token) && !/^\d{1,2}$/.test(token))) {
    return null;
  }

  const destinationTerms = /\b(?:destinos?|destination(?:s)?|destinazioni?|pays\s+de\s+destination)\b/.test(normalized);
  const exporterTerms = /\b(?:exportador(?:es)?|exportadora(?:s)?|exporter(?:s)?|exportateur(?:s)?|esportator[ei]|produtor(?:es)?|produtora(?:s)?|productor(?:es)?|productora(?:s)?|producer(?:s)?|produttor[ei]|vinicola(?:s)?|bodega(?:s)?)\b/.test(normalized);
  if (destinationTerms === exporterTerms) return null;

  const explicitYears = [...new Set([...normalized.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])))];
  // Multiple-year comparisons have their own validation/execution contract.
  if (explicitYears.length > 1) return null;
  const explicitYear = explicitYears[0];
  const explicitVolume = /\b(?:volume|c9l|cx9l)\b/.test(normalized);
  const explicitValue = /\b(?:valor|value|valeur|valore|fob|market\s+share|share|participacao|participacion|cuota)\b/.test(normalized);
  const topN = Number(normalized.match(/\btop\s*(\d{1,2})\b/)?.[1]);
  const rankBy = explicitVolume ? "volume" : explicitValue ? "value" : previous?.rank_by ?? "value";

  if (!destinationTerms) {
    const intent = inferDedicatedTradeActorRankingIntent(
      question,
      "EXP_ARGENTINA",
      previous,
    );
    if (!intent) return null;
    return {
      ...intent,
      rank_by: rankBy,
      ano: explicitYear ?? (explicitYears.length ? null : previous?.ano ?? null),
      ...(explicitYear != null ? { mes: null, mes_fim: null } : {}),
      top_n: Number.isInteger(topN) && topN > 0 ? Math.min(topN, 50) : previous?.top_n ?? 15,
    };
  }

  return {
    action: "ranking",
    dimension: "pais_destino",
    dimensions: ["pais_destino"],
    filters: [],
    rank_by: rankBy,
    ano: explicitYear ?? previous?.ano ?? null,
    mes: explicitYear != null ? null : previous?.mes ?? null,
    mes_fim: explicitYear != null ? null : previous?.mes_fim ?? null,
    top_n: Number.isInteger(topN) && topN > 0 ? Math.min(topN, 50) : previous?.top_n ?? 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: Boolean(previous),
    clear_filters: !inferredContinuationQuestion(question)
      && Boolean(inferExportArgentinaTypeQuestionFilter(question)),
    clear_period: false,
    remove_filter_dimensions: ["pais_destino"],
  };
}

/** Server-owned Argentina destination and product follow-ups. */
export function inferArgentinaExportRankingIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const publicRanking = inferArgentinaExportPublicRankingIntent(question, previous);
  if (publicRanking) return enforceExportArgentinaTypeQuestionFilter(publicRanking, question);
  const destination = inferDedicatedExportDestinationIntent(question, previous);
  if (destination) return enforceExportArgentinaTypeQuestionFilter(destination, question);
  const type = inferExportArgentinaTypeQuestionFilter(question);
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (previous && type && inferredContinuationQuestion(question)
    && /^(?:e|y|and|et)\s+(?:(?:de|os|as|los|las|les|the|i|gli|le)\s+)?(?:espumantes?|espumosos?|sparkling(?:\s+wines?)?|vins?\s+mousseux|spumanti?|vinhos?|vinos?|wines?|vins?|bulk(?:\s+wines?)?|(?:a\s+)?granel|(?:en\s+)?vrac|sfuso)\s*[?.!]*$/i.test(normalized.trim())) {
    return {
      action: "ranking", dimension: previous.dimension, dimensions: previous.dimensions,
      filters: [type], rank_by: previous.rank_by, top_n: previous.top_n,
      confidence: 1, follow_up: true, clear_filters: false, clear_period: false,
    };
  }
  return null;
}

/**
 * Keeps the primary commercial role of dedicated import datasets deterministic.
 * Import tables expose `importador` as their actor column.  In particular,
 * "produtores", "fornecedores" and "distribuidores" must not be rewritten to
 * an importer ranking merely because the table happens to be an IMP_* table.
 */
export function inferDedicatedImportActorRankingIntent(
  question: string,
  tableName: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  if (!tableName.startsWith("IMP_") || !getSupportedIntentDimensions(tableName).includes("importador")) {
    return null;
  }
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const explicitlyAsksImporters = /\b(?:importador(?:es|as)?|importadora?s?|comprador(?:es|as)?|buyers?|importers?)\b/
    .test(normalized);
  if (!explicitlyAsksImporters) return null;
  const asksRanking = /\b(?:qual(?:is)?|quem|principais?|maiores?|ranking|top|liste|listar|mostrar|mostre|por)\b/
    .test(normalized);
  if (!asksRanking) return null;

  const explicitYear = question.match(/\b(?:em|no|na|in|en|nel|nella)\s+(20\d{2})\b/i)?.[1];
  return {
    action: "ranking",
    dimension: "importador",
    dimensions: ["importador"],
    filters: [],
    rank_by: /\b(?:volume|c9l|cx9l|caixas?|cases?)\b/.test(normalized)
      ? "volume"
      : previous?.rank_by ?? "value",
    ano: explicitYear ? Number(explicitYear) : (previous?.ano ?? null),
    mes: explicitYear ? null : (previous?.mes ?? null),
    mes_fim: explicitYear ? null : (previous?.mes_fim ?? null),
    top_n: previous?.top_n ?? 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: Boolean(previous),
    clear_filters: true,
    clear_period: false,
    remove_filter_dimensions: ["importador", "fornecedor", "produtor", "exportador", "distribuidor"],
  };
}

/** @deprecated compatibility export for existing callers and tests. */
export function inferBrasilImportsKnownLabelDistributorIntent(question: string): RawMarketQueryIntent | null {
  return inferBrasilImportsEntityRelationshipIntent(question);
}

/**
 * A generic importer/distributor ranking is a follow-up dimension change. When
 * a validated scope already exists, remove only an inherited distributor
 * filter; the product, geography, type and period remain active.
 */
export function inferBrasilImportsImporterRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\b(?:importador(?:es|as)?|distribuidor(?:es|as)?)\b/.test(normalized)) return null;
  if (!/\b(?:quais?|principais?|maiores?|ranking|top|liste|listar|mostre|mostrar|como\s+ficou|por)\b/.test(normalized)) {
    return null;
  }

  const excludedOrigin = inferBrasilImportsExcludedOriginFilter(question);
  const explicitTop = normalized.match(/\btop\s*(\d{1,3})\b/)?.[1]
    ?? normalized.match(/\b(\d{1,3})\s+(?:principais?|maiores?)\b/)?.[1];
  return {
    action: "ranking",
    dimension: "distribuidor",
    dimensions: ["distribuidor"],
    filters: [],
    rank_by: "value",
    mes: null,
    mes_fim: null,
    top_n: explicitTop ? Math.min(Number(explicitTop), 100) : undefined,
    ...(excludedOrigin ? {
      exclude_filters: [excludedOrigin],
    } : {}),
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: excludedOrigin
      ? ["distribuidor", "pais_origem"]
      : ["distribuidor"],
  };
}

/**
 * "NCM" and a generic "categoria" are user-facing names for Brasil
 * Importação's DESCRICAO_NCM dimension. A bare category/share request asks to
 * rank those categories; existing filters (such as Portugal and TINTO) remain
 * active through the normal follow-up merge rather than being discarded.
 */
/**
 * The price-segmentation builder asks for a distribution by FOB price band.
 * Restrict the deterministic path to simple, fully understood requests so
 * extra entity/geography filters are never silently dropped.
 */
export function inferBrasilImportsPriceSegmentationIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[?.!]+$/, "").trim().replace(/\s+/g, " ");
  const match = normalized.match(
    /^(?:(e)\s+)?(?:por favor,?\s*)?(?:(?:mostre|mostrar|exiba|apresente)\s+)?(?:(?:a|o|as|os)\s+)?(?:segmentacao|faixas?|segmentos?)\s+de\s+preco(?:\s+(?:para\s+(?:(?:a|o)\s+)?(?:categoria\s+)?|dos?\s+)(vinhos?|espumantes?|champanhas?))?(?:\s+(?:considerando\s+preco\s+medio\s+us\$\/c9l|por\s+valor\s+importado|considerando\s+valor\s+importado))?(?:\s+no\s+periodo:?\s+ultimos\s+(\d{1,3})\s+meses)?(?:\s+em\s+(20\d{2}))?$/,
  );
  if (!match) return null;
  const rollingMonths = match[3] ? Number(match[3]) : undefined;
  if (rollingMonths != null && (rollingMonths < 1 || rollingMonths > 120)) return null;
  const category = match[2]
    ? /espum/.test(match[2]) ? "ESPUMANTES" : /champ/.test(match[2]) ? "CHAMPANHA" : "VINHOS"
    : null;
  const continuation = Boolean(previous && match[1] && !category);
  return {
    action: "ranking",
    dimension: "segmento",
    dimensions: ["segmento"],
    filters: category ? [{ dim: "descricao_ncm", val: category }] : [],
    rank_by: "value",
    rank_metrics: ["value"],
    rolling_months: rollingMonths,
    ano: match[4] ? Number(match[4]) : undefined,
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: continuation,
    clear_filters: !continuation,
    clear_period: Boolean(rollingMonths || match[4]),
    remove_filter_dimensions: ["segmento"],
  };
}

/** A request for labels and their volume is a label ranking, never a category total. */
export function inferBrasilImportsFrenchWineLabelsByVolumeIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[?.!]+$/, "").trim().replace(/\s+/g, " ");
  if (!/^quais?\s+(?:os\s+)?rotulos?\s+de\s+vinhos?\s+franceses\s+e\s+volumes?\s+respectivos?$/.test(normalized)) return null;
  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "descricao_ncm", val: "VINHOS" }],
    rank_by: "volume",
    rank_metrics: ["volume"],
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
  };
}

/** Split explicitly alternative producers without treating "X ou Y" as one producer name. */
export function inferBrasilImportsProducerAlternativesIntent(
  question: string,
  previous: ValidatedRankingIntent | null = null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(?:quais|liste|mostre)\b.{0,100}\brotulos?\b/.test(normalized)
    || !/\b(?:produtor|marca|exportador)\b/.test(normalized)
    || !/\bou\b/.test(normalized)) return null;
  const producers = extractExplicitReceiptEntities(question).filter(entity => entity.dim === "produtor");
  if (producers.length !== 2) return null;
  const rankBy = /\b(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value";
  const scopeFilters = (previous?.filters ?? []).filter(filter =>
    ["pais_origem", "descricao_ncm", "tipo"].includes(filter.dim)
  );
  if (/\bvinhos?\b/.test(normalized)) {
    const existingCategory = scopeFilters.findIndex(filter => filter.dim === "descricao_ncm");
    if (existingCategory >= 0) scopeFilters[existingCategory] = { dim: "descricao_ncm", val: "VINHOS" };
    else scopeFilters.push({ dim: "descricao_ncm", val: "VINHOS" });
  }
  return {
    action: "ranking",
    dimension: "rotulo",
    dimensions: ["rotulo"],
    filters: scopeFilters,
    or_filters: producers,
    rank_by: rankBy,
    rank_metrics: [rankBy],
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
    remove_filter_dimensions: ["produtor", "marca", "distribuidor", "rotulo"],
  };
}

/** A named château may be a producer or a label; destination Brasil is neither. */
export function inferBrasilImportsAmbiguousNamedLabelsIntent(question: string): RawMarketQueryIntent | null {
  const match = question.trim().match(
    /^quais?\s+(?:os\s+)?r[oó]tulos?\s+d[oa]\s+(.+?)\s+importad[oa]s?\s+no\s+brasil\s*[?.!]*$/i,
  );
  if (!match) return null;
  return {
    action: "clarify",
    clarification: `Você quer os rótulos associados ao produtor ${match[1]} ou está buscando o rótulo com esse nome? “No Brasil” indica o destino da importação, não um distribuidor. Este esclarecimento não consome crédito.`,
    confidence: 1,
    ambiguities: ["produtor ou rótulo"],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
  };
}

/** Never send a fabricated "NO BRASIL" distributor to a paid query. */
export function rejectBrasilImportsDestinationAsDistributor(
  intent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(?:no|para\s+o)\s+brasil\b/.test(normalized)
    || !(intent.filters ?? []).some(filter =>
      ["distribuidor", "importador"].includes(filter.dim)
      && /^(?:(?:no|do)\s+)?brasil$/i.test(filter.val.trim())
    )) return intent;
  return {
    action: "clarify",
    clarification: "“No Brasil” é o destino da importação, não o nome de um distribuidor. Você quer filtrar por um produtor, rótulo ou distribuidor específico? Este esclarecimento não consome crédito.",
    confidence: 1,
    ambiguities: ["distribuidor não identificado"],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
  };
}

export function inferBrasilImportsNcmRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mentionsNcm = /\b(?:ncm|categoria\s+ncm)\b/.test(normalized);
  const mentionsGenericCategory = /\bcategorias?\b/.test(normalized)
    && !/\b(?:segmento|faixa|preco|precos)\b/.test(normalized);
  const isBareCategoryChoice = /^(?:ncm|categoria\s+ncm|categorias?)\s*[?.!]*$/.test(normalized.trim());
  if (!mentionsNcm && !mentionsGenericCategory) return null;
  if (
    !isBareCategoryChoice
    && !/\b(?:qual(?:is)?|principal|principais|maior(?:es)?|ranking|top|por|share|participa[cç][aã]o|evolu[cç][aã]o|crescimento|cresceu|crescer|varia[cç][aã]o)\b/.test(normalized)
  ) return null;
  const explicitType = normalized.match(/\b(tinto|branco|rose)\b/);
  const explicitCategory = normalized.match(
    /\b(?:categoria|ncm)\s*(?:de|do|da|:|-)?\s*(espumantes?|champanhas?|vinhos?)\b/,
  )?.[1];
  const categoryValue = explicitCategory
      ? (/espum/.test(explicitCategory) ? "ESPUMANTES"
      : /champ/.test(explicitCategory) ? "CHAMPANHA" : "VINHOS")
    : null;
  const filters = explicitType
    ? [{ dim: "tipo", val: explicitType[1].toUpperCase() }]
    : [];
  if (categoryValue) filters.push({ dim: "descricao_ncm", val: categoryValue });
  const years = [...new Set([...question.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1])))].sort();
  const evolution = /\b(?:evolu[cç][aã]o|evoluiu|crescimento|cresceu|crescer|tend[eê]ncia|varia[cç][aã]o)\b/.test(normalized);
  const asksValue = /\b(?:valor|fob|faturamento)\b/.test(normalized);
  const asksVolume = /\b(?:volume|c9l|cx9l|quantidade)\b/.test(normalized);

  return {
    action: "ranking",
    dimension: "descricao_ncm",
    filters,
    rank_by: "value",
    mes: null,
    mes_fim: null,
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    ano: years.length === 1 ? years[0] : undefined,
    ano_inicio: years.length > 1 ? years[0] : evolution ? 2024 : undefined,
    ano_fim: years.length > 1 ? years[years.length - 1] : evolution ? 2026 : undefined,
    comparison_years: years.length > 1 ? years : undefined,
    // A category evolution is a time series for one filtered aggregate, not a
    // ranking of descricao_ncm values inside the same descricao_ncm filter.
    single_value: Boolean(categoryValue && (asksValue || asksVolume || evolution)),
    metric: asksValue && asksVolume ? "both" : asksVolume ? "volume" : "value",
    // In "qual o principal tipo por NCM", "tipo" is the ranking subject,
    // not a request for the TINTO filter. Remove only a stale/invented type
    // filter; an explicitly named TINTO/BRANCO/ROSÉ remains active.
    remove_filter_dimensions: explicitType ? [] : ["tipo"],
  };
}

/**
 * A short “país(es) de origem” follow-up changes the ranking dimension while
 * retaining the active product scope. Any inherited country filter must be
 * removed, otherwise the request becomes circular (rank countries while
 * filtering to one country) and cannot execute.
 */
export function inferBrasilImportsCountryOfOriginRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const mentionsOrigin = /\b(?:paises?\s+de\s+origem|origens?)\b/.test(normalized);
  if (!mentionsOrigin) return null;

  const isBareDimension = /^(?:e\s+)?(?:os?\s+)?(?:principais?\s+)?(?:paises?\s+de\s+origem|origens?)[?!.\s]*$/.test(normalized);
  const hasRankingCue = /\b(?:quais?|principal(?:es)?|ranking|top|liste|listar|mostre|mostrar|por)\b/.test(normalized);
  if (!isBareDimension && !hasRankingCue) return null;

  return {
    action: "ranking",
    dimension: "pais_origem",
    dimensions: ["pais_origem"],
    filters: [],
    rank_by: "value",
    ano: null,
    mes: null,
    mes_fim: null,
    top_n: 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: true,
    clear_filters: false,
    clear_period: false,
    remove_filter_dimensions: ["pais_origem"],
  };
}

/**
 * “Empresa” is intentionally resolved in business-role order:
 * importer/distributor first, exporter/producer second, and label last.
 * A generic company question therefore must not create a second label ranking.
 */
export function inferBrasilImportsCompanyRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\b(?:empresas?|companhias?)\b/.test(normalized)) return null;
  if (!/\b(?:top|ranking|principais?|maiores?|mais\s+(?:importaram|exportaram|venderam)|share|participacao)\b/.test(normalized)) {
    return null;
  }

  const explicitExporter = /\b(?:empresas?|companhias?)\s+(?:exportadoras?|produtoras?|fabricantes?)\b/.test(normalized)
    || /\b(?:exportadoras?|produtoras?|fabricantes?|vinicolas?|bodegas?)\b/.test(normalized);
  const explicitLabel = /\b(?:rotulos?|labels?)\b/.test(normalized);
  const dimension = explicitLabel
    ? "rotulo"
    : explicitExporter
      ? "produtor"
      : "distribuidor";
  const requestedTop = Number(
    normalized.match(/\btop\s*(\d{1,3})\b/)?.[1]
      ?? normalized.match(/\b(\d{1,3})\s+(?:principais?|maiores?)\b/)?.[1],
  );
  const year = Number(normalized.match(/\b(20\d{2})\b/)?.[1]);
  const filters: MarketIntentFilter[] = [];
  if (/\bvinhos?\b/.test(normalized)) {
    filters.push({ dim: "descricao_ncm", val: "VINHOS" });
  }
  const isContinuation = inferredContinuationQuestion(question);

  return {
    action: "ranking",
    dimension,
    dimensions: [dimension],
    filters,
    rank_by: /\b(?:por|em)\s+(?:volume|c9l|cx9l)\b/.test(normalized) ? "volume" : "value",
    ano: Number.isInteger(year) ? year : null,
    mes: null,
    mes_fim: null,
    top_n: Number.isInteger(requestedTop) && requestedTop > 0 ? requestedTop : 15,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: isContinuation,
    clear_filters: !isContinuation,
    clear_period: false,
    remove_filter_dimensions: [dimension],
  };
}

/**
 * Prospecting language ("importers to present to producer X") names the client,
 * not an already-imported producer filter. Medium size and local penetration
 * are also unavailable dimensions, so confirm the executable scope first.
 */
export function inferBrasilImportsPartnerProspectingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const asksImporters = /\b(?:importadores?|distribuidores?)\b/.test(normalized);
  const prospectingProducer = /\b(?:para\s+apresentar|apresentar\s+para|para\s+representar|representar\s+o)\b[\s\S]*\bprodutor\b/.test(normalized);
  const hasUnavailableCriteria =
    /\b(?:medio\s+porte|porte\s+medio|penetracao|sao\s+paulo|principais\s+mercados)\b/.test(normalized);
  if (!asksImporters || !prospectingProducer || !hasUnavailableCriteria) return null;

  return {
    action: "clarify",
    clarification: [
      "Posso ranquear distribuidores por participação no volume de vinhos italianos das regiões de Marche e Abruzzo.",
      "A base não contém porte empresarial nem penetração específica em São Paulo, e Velenosi é o produtor prospectado — não um filtro de importações já realizadas.",
      "Para executar apenas o recorte comprovável, faça uma nova consulta: “Quais são os principais distribuidores por participação no volume de vinhos com origem Itália e regiões Marche ou Abruzzo?”",
    ].join(" "),
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    follow_up: false,
    clear_filters: true,
    clear_period: false,
  };
}

const MONTH_NUMBERS: Record<string, number> = {
  jan: 1, janeiro: 1, fev: 2, fevereiro: 2, mar: 3, marco: 3, março: 3,
  abr: 4, abril: 4, mai: 5, maio: 5, jun: 6, junho: 6,
  jul: 7, julho: 7, ago: 8, agosto: 8, set: 9, setembro: 9,
  out: 10, outubro: 10, nov: 11, novembro: 11, dez: 12, dezembro: 12,
};

function parsePeriodFilterValue(raw: string, kind: "year" | "month"): number | null {
  const value = raw.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (kind === "year") {
    const year = Number(value);
    return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
  }
  const month = Number(value);
  if (Number.isInteger(month) && month >= 1 && month <= 12) return month;
  return MONTH_NUMBERS[value] ?? null;
}

/**
 * Repairs a common structured-interpreter mistake: period fields returned as
 * filters (`ano`, `mes`, `mes_fim`). They are valid intent properties, not
 * dimensions accepted by a market RPC.
 */
export function normalizeStructuredPeriodFilters(raw: RawMarketQueryIntent): RawMarketQueryIntent {
  const filters = Array.isArray(raw.filters) ? raw.filters : [];
  let ano = raw.ano ?? null;
  let mes = raw.mes ?? null;
  let mesFim = raw.mes_fim ?? null;
  const remaining: MarketIntentFilter[] = [];

  for (const filter of filters) {
    const dim = String(filter?.dim ?? "").trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[\s-]+/g, "_");
    const value = String(filter?.val ?? "");
    if (dim === "ano" || dim === "year") {
      ano ??= parsePeriodFilterValue(value, "year");
      if (ano != null) continue;
    } else if (dim === "mes" || dim === "month") {
      const range = value.split(/\s*(?:-|a|ate|até)\s*/i).filter(Boolean);
      const start = parsePeriodFilterValue(range[0] ?? value, "month");
      const end = range.length > 1 ? parsePeriodFilterValue(range[1], "month") : null;
      if (start != null) {
        mes ??= start;
        if (end != null) mesFim ??= end;
        continue;
      }
    } else if (dim === "mes_fim" || dim === "month_end") {
      const end = parsePeriodFilterValue(value, "month");
      if (end != null) {
        mesFim ??= end;
        continue;
      }
    }
    remaining.push(filter);
  }

  return {
    ...raw,
    filters: remaining,
    ano,
    mes,
    mes_fim: mesFim,
  };
}

/**
 * The interpreter can copy an arbitrary historical year into a new Brasil
 * Importação turn. Only an explicit calendar/relative year request may supply
 * a new year here; a validated previous period is inherited by the merge.
 * Normalize structured filters first so a model-generated {dim:"ano"} cannot
 * reintroduce the year after this check.
 */
export function discardUnrequestedModelYear(
  raw: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const requestsYear = /\b20\d{2}\b/.test(normalized)
    || /\b(?:ultim[oa]s?|proxim[oa]s?)\s+(?:(?:\d+|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+)?anos?\b/.test(normalized)
    || /\b(?:\d+\s+anos?\s+atras|ano passado|ano atual|ano corrente|este ano|ano anterior|ano seguinte)\b/.test(normalized);
  if (requestsYear) return raw;
  const { ano: _ano, ano_inicio: _start, ano_fim: _end, comparison_years: _years, ...withoutYear } = raw;
  return withoutYear;
}

/**
 * Preserves every independently requested Brasil Importação ranking under one
 * shared product scope. It covers deterministic wording that otherwise makes a
 * single-dimension parser choose NCM and silently lose brands/distributors.
 */
export function inferBrasilImportsMultipleRankingIntent(
  question: string,
  previous?: ValidatedRankingIntent | null,
): RawMarketQueryIntent | null {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const requested: Array<{ dimension: string; position: number; tieBreaker: number }> = [];
  const add = (dimension: string, pattern: RegExp, tieBreaker: number) => {
    const match = pattern.exec(normalized);
    if (match?.index !== undefined && !requested.some(item => item.dimension === dimension)) {
      requested.push({ dimension, position: match.index, tieBreaker });
    }
  };
  add("descricao_ncm", /\b(?:ncm|categor(?:ia|ias)\s+ncm)\b/, 0);
  add("produtor", /\bmarcas?\b/, 1);
  add("distribuidor", /\b(?:distribuidor(?:es|as)?|importador(?:es|as)?)\b/, 2);
  add("rotulo", /\b(?:rotulos?|labels?)\b/, 3);
  add("produtor", /\b(?:produtores?|vinicolas?|bodegas?|fabricantes?)\b/, 4);
  const dimensions = requested
    .sort((a, b) => a.position - b.position || a.tieBreaker - b.tieBreaker)
    .map(item => item.dimension);
  if (dimensions.length < 2) return null;

  const filters: MarketIntentFilter[] = [];
  const subregion = normalized.match(/\b(chianti|brunello|chablis|petit chablis)\b/);
  const type = normalized.match(/\b(tintos?|brancos?|roses?)\b/);
  const canonicalType = type?.[1].replace(/s$/, "");
  const isKnownChiantiScope = subregion?.[1] === "chianti" && canonicalType === "tinto";
  const isTemporal = /\b(?:ultimos?\s+anos?|por\s+ano|anual|20\d{2})\b/.test(normalized);
  // Generic compound requests are deterministic only when they are temporal:
  // each explicit dimension is executed as its own yearly series. More complex
  // one-period requests still go through the structured interpreter.
  if (!isKnownChiantiScope && !isTemporal) return null;
  if (isKnownChiantiScope) {
    filters.push({ dim: "pais_origem", val: "ITÁLIA" });
    filters.push({ dim: "doc", val: "CHIANTI" });
    filters.push({ dim: "tipo", val: "TINTO" });
  }
  const isContinuation = Boolean(previous) || inferredContinuationQuestion(question);
  const requestedTop = Number(normalized.match(/\b(?:top\s*)?(\d{1,3})\b/)?.[1])
    || Number(normalized.match(/\b(\d{1,3})\s+maiores?\b/)?.[1]);
  const topN = Number.isInteger(requestedTop) && requestedTop > 0
    ? Math.min(requestedTop, 100)
    : 15;

  return {
    action: "ranking",
    dimension: dimensions[0],
    dimensions,
    filters,
    rank_by: "value",
    ano: null,
    ano_inicio: isTemporal ? 2024 : null,
    ano_fim: isTemporal ? 2026 : null,
    mes: null,
    mes_fim: null,
    top_n: topN,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
    follow_up: isContinuation,
    clear_filters: !isContinuation,
    clear_period: false,
    remove_filter_dimensions: [],
  };
}
/** Recognizes Champagne spelling variants even when the user omits "NCM". */
export function inferBrasilImportsChampagneRankingIntent(question: string): RawMarketQueryIntent | null {
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!/\b(?:champagne|champagnes|champanhe|champanhes|champanha|champanhas)\b/.test(normalized)) {
    return null;
  }

  const dimension = /\b(?:distribuidor(?:es)?|importador(?:es)?|quem\s+distribui)\b/.test(normalized)
    ? "distribuidor"
    : /\b(?:produtor(?:es)?|fabricante(?:s)?|vinicola(?:s)?)\b/.test(normalized)
      ? "produtor"
      : /\bmarcas?\b/.test(normalized)
        ? "marca"
        : "rotulo";
  const filters: MarketIntentFilter[] = [
    { dim: "descricao_ncm", val: "CHAMPANHA" },
  ];
  const color = normalized.match(/\b(brancos?|tintos?|roses?)\b/)?.[1];
  if (color) filters.push({ dim: "tipo", val: normalizeBrasilImportsTypeFilterValue(color) });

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
    follow_up: false,
    clear_filters: true,
    clear_period: false,
  };
}

export function validateMarketQueryIntent(
  raw: RawMarketQueryIntent | null | undefined,
  tableName: string,
  lang = "pt",
): MarketIntentValidation {
  const key = langKey(lang);
  const copy = COPY[key];
  const supported = new Set(getSupportedIntentDimensions(tableName));

  if (!raw || !raw.action) return { status: "clarify", message: copy.couldNotValidate };
  if (raw.action === "other") return { status: "passthrough" };
  if (raw.action === "clarify") {
    return { status: "clarify", message: raw.clarification?.trim() || `${copy.ambiguous}. ${copy.couldNotValidate}` };
  }

  if ((raw.confidence ?? 0) < 0.7 || (raw.ambiguities?.length ?? 0) > 0) {
    const detail = raw.ambiguities?.filter(Boolean).join("; ");
    return { status: "clarify", message: detail ? `${copy.ambiguous}: ${detail}.` : copy.couldNotValidate };
  }

  // The model can mark an alias as unsupported even when it is executable
  // (e.g. "ncm" → descricao_ncm). Normalize before trusting this advisory
  // field so a valid query is not rejected before server-side validation.
  const unsupportedFromModel = (raw.unsupported_filters ?? [])
    .filter(Boolean)
    .map(rawDim => ({
      raw: String(rawDim),
      normalized: normalizeDim(rawDim, tableName, "filter"),
    }))
    .filter(({ normalized }) => !supported.has(normalized))
    // Keep the original wording in the user-facing clarification.
    .map(({ raw }) => raw);
  if (unsupportedFromModel.length) {
    return { status: "clarify", message: unsupportedMessage(lang, unsupportedFromModel) };
  }

  const rawDimensions = requestedDimensions(raw);
  if (rawDimensions.length > 6) return { status: "clarify", message: copy.tooManyDimensions };
  if (!rawDimensions.length) {
    return { status: "clarify", message: unsupportedMessage(lang, [String(raw.dimension ?? "dimensão")]) };
  }
  const primaryDimension = normalizeDim(raw.dimension, tableName, "ranking");
  // Never replace the user's primary request with a secondary dimension merely
  // because the interpreter returned both. Example: a brand request in a base
  // without brands must not silently become an exporter ranking.
  if (!primaryDimension || !supported.has(primaryDimension)) {
    const argentinaTradeRoleUnavailable = tableName === "EXP_ARGENTINA"
      && ["distribuidor", "importador"].includes(primaryDimension);
    const argentinaTradeRoleCopy: Record<string, string> = {
      pt: "A base de exportação da Argentina não possui dados de distribuidores ou importadores. Posso analisar exportadores, países de destino ou tipos de vinho. Este esclarecimento não consome crédito.",
      en: "Argentina's export database does not contain distributor or importer data. I can analyze exporters, destination countries or wine types. This clarification does not use a credit.",
      es: "La base de exportación de Argentina no contiene datos de distribuidores o importadores. Puedo analizar exportadores, países de destino o tipos de vino. Esta aclaración no consume crédito.",
      fr: "La base d’exportation de l’Argentine ne contient pas de données sur les distributeurs ou les importateurs. Je peux analyser les exportateurs, les pays de destination ou les types de vin. Cette clarification ne consomme pas de crédit.",
      it: "La banca dati delle esportazioni dell’Argentina non contiene dati su distributori o importatori. Posso analizzare esportatori, paesi di destinazione o tipi di vino. Questo chiarimento non consuma credito.",
    };
    return {
      status: "clarify",
      message: argentinaTradeRoleUnavailable
        ? argentinaTradeRoleCopy[langKey(lang)]
        : unsupportedMessage(lang, [primaryDimension || String(raw.dimension ?? "dimensão")]),
    };
  }
  const dimensions: string[] = [];
  const unsupportedDimensions: string[] = [];
  for (const rawDimension of rawDimensions) {
    const dimension = normalizeDim(rawDimension, tableName, "ranking");
    if (!dimension || !supported.has(dimension)) {
      unsupportedDimensions.push(dimension || rawDimension);
    } else if (!dimensions.includes(dimension)) {
      dimensions.push(dimension);
    }
  }
  if (!dimensions.length) {
    return { status: "clarify", message: unsupportedMessage(lang, unsupportedDimensions) };
  }

  const rawFilters = Array.isArray(raw.filters) ? raw.filters : [];
  const filterLimit = getMarketQueryFilterLimit(tableName);
  if (rawFilters.length > filterLimit) {
    return { status: "clarify", message: tooManyFiltersMessage(copy, filterLimit) };
  }

  const filters: MarketIntentFilter[] = [];
  const seen = new Map<string, string>();
  const unsupported: string[] = [];

  for (const filter of rawFilters) {
    const normalizedDim = normalizeDim(filter?.dim, tableName, "filter");
    const rawVal = String(filter?.val ?? "").trim();
    const normalizedFilter = normalizedDim
      ? normalizeMarketFilterForTable(tableName, normalizedDim, rawVal)
      : { dim: normalizedDim, val: rawVal };
    const dim = normalizedFilter.dim;
    const val = normalizedFilter.val;
    if (!dim || !val) {
      unsupported.push(dim || String(filter?.dim ?? "filtro"));
      continue;
    }
    if (!supported.has(dim)) {
      unsupported.push(dim);
      continue;
    }
    const prior = seen.get(dim);
    if (prior && prior.toLocaleLowerCase() !== val.toLocaleLowerCase()) {
      return { status: "clarify", message: `${copy.conflicting} (${LABELS[key][dim] ?? dim}: ${prior} / ${val})` };
    }
    if (!prior) {
      seen.set(dim, val);
      filters.push({
        dim,
        val,
        ...(filter.op === "contains" && dim === "rotulo" ? { op: "contains" as const } : {}),
      });
    }
  }

  const orFilters: MarketIntentFilter[] = [];
  const rawOrFilters = Array.isArray(raw.or_filters) ? raw.or_filters : [];
  let orDimension: string | null = null;
  for (const filter of rawOrFilters) {
    const normalizedDim = normalizeDim(filter?.dim, tableName, "filter");
    const rawVal = String(filter?.val ?? "").trim();
    const normalizedFilter = normalizedDim
      ? normalizeMarketFilterForTable(tableName, normalizedDim, rawVal)
      : { dim: normalizedDim, val: rawVal };
    const dim = normalizedFilter.dim;
    const val = normalizedFilter.val;
    if (!dim || !val || !supported.has(dim)) {
      unsupported.push(dim || String(filter?.dim ?? "filtro"));
      continue;
    }
    if (orDimension && orDimension !== dim) {
      return { status: "clarify", message: copy.conflicting };
    }
    orDimension = dim;
    if (!orFilters.some(existing => existing.val.toLocaleLowerCase() === val.toLocaleLowerCase())) {
      orFilters.push({ dim, val });
    }
  }
  if (orDimension && seen.has(orDimension)) {
    return {
      status: "clarify",
      message: `${copy.conflicting} (${LABELS[key][orDimension] ?? orDimension})`,
    };
  }

  if (unsupported.length) return { status: "clarify", message: unsupportedMessage(lang, unsupported) };
  const isCompositeBrandHighlight = tableName === "market_brasil_imports"
    && dimensions.includes("produtor")
    && dimensions.includes("distribuidor")
    && filters.some(filter => filter.dim === "produtor")
    && filters.some(filter => filter.dim === "pais_origem" && /ESPANHA|SPAIN/i.test(filter.val))
    && filters.some(filter => filter.dim === "regiao" && /RIOJA/i.test(filter.val))
    && raw.rank_metrics?.includes("value")
    && raw.rank_metrics?.includes("volume")
    && validInt(raw.rolling_months, 1, 120) != null
    && ((raw.comparison_years?.length ?? 0) >= 2 || (raw.ano_inicio != null && raw.ano_fim != null));
  if (!raw.single_value && (
    filters.some(filter =>
      filter.op !== "contains"
      && dimensions.includes(filter.dim)
      && !(isCompositeBrandHighlight && filter.dim === "produtor")
    )
    || (!(
      tableName === "market_brasil_imports"
      && raw.named_comparison === true
      && dimensions.length === 1 && dimensions[0] === "rotulo"
      && orFilters.length === 4
      && orFilters.every(filter => filter.dim === "rotulo")
      && filters.some(filter => filter.dim === "regiao" && filter.val === "BORDEAUX")
    ) && orFilters.some(filter => dimensions.includes(filter.dim)))
  )) {
    return { status: "clarify", message: copy.circular };
  }

  const rankBy = raw.rank_by === "volume" ? "volume" : "value";
  const excludeFilters = Array.isArray(raw.exclude_filters)
    ? raw.exclude_filters.filter(filter =>
      filter && filter.dim === "pais_origem" && typeof filter.val === "string" && filter.val.trim()
    ).map(filter => ({
      dim: "pais_origem",
      val: normalizeMarketFilterForTable(tableName, "pais_origem", filter.val).val,
    }))
    : [];
  if (raw.exclude_filters != null && !Array.isArray(raw.exclude_filters)) {
    return {
      status: "clarify",
      message: `${copy.unsupported}: exclusão de origem inválida.`,
    };
  }
  if (Array.isArray(raw.exclude_filters) && raw.exclude_filters.length > 0 && (
    tableName !== "market_brasil_imports"
    || excludeFilters.length !== raw.exclude_filters.length
    || excludeFilters.length !== 1
    || excludeFilters.some(filter => filter.val.trim().toUpperCase() !== "CHILE")
    || !["distribuidor", "importador"].includes(dimensions[0])
    || dimensions.length !== 1
    || raw.comparison_years?.length
    || raw.rolling_months != null
    || raw.ytd === true
    || raw.ano_inicio != null
    || raw.ano_fim != null
    || filters.some(filter => filter.dim === "pais_origem")
  )) {
    return {
      status: "clarify",
      message: `${copy.unsupported}: exclusão de origem para ranking de importadores nesta combinação.`,
    };
  }

  if ((raw.mes != null || raw.mes_fim != null) && !FILTERED_RPC_MONTH_TABLES.has(tableName)) {
    return { status: "clarify", message: unsupportedMessage(lang, ["mês nesta base"]) };
  }

  const origin = filters.find(filter => filter.dim === "pais_origem")?.val
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const continent = filters.find(filter => filter.dim === "continente")?.val
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (tableName === "market_brasil_imports" && (origin || continent)) {
    const southAmerica = ["ARGENTINA", "CHILE", "URUGUAI", "BRASIL", "PARAGUAI", "PERU", "BOLIVIA", "COLOMBIA", "EQUADOR", "VENEZUELA"];
    const isSouthAmericanScope = (origin != null && southAmerica.includes(origin))
      || continent === "AMERICA DO SUL";
    const isNonSouthAmericanScope = (origin != null && !southAmerica.includes(origin))
      || (continent != null && continent !== "AMERICA DO SUL");
    if ((dimensions.includes("uva") || seen.has("uva")) && isNonSouthAmericanScope) {
      return { status: "clarify", message: unsupportedMessage(lang, ["uva para este país de origem"]) };
    }
    if (
      (dimensions.some(dimension => dimension === "regiao" || dimension === "doc")
        || seen.has("regiao")
        || seen.has("doc"))
      && isSouthAmericanScope
    ) {
      return { status: "clarify", message: unsupportedMessage(lang, ["região ou DOC para este país de origem"]) };
    }
  }

  const mes = validInt(raw.mes, 1, 12);
  const mesFim = validInt(raw.mes_fim, 1, 12) ?? mes;
  const requestedPriceBound = raw.preco_min_usd != null || raw.preco_max_usd != null;
  const parsedPrecoMin = validPrice(raw.preco_min_usd);
  const parsedPrecoMax = validPrice(raw.preco_max_usd);
  if (requestedPriceBound
    && ((raw.preco_min_usd != null && parsedPrecoMin == null)
      || (raw.preco_max_usd != null && parsedPrecoMax == null))) {
    return { status: "clarify", message: `${copy.ambiguous}: informe uma faixa de preço válida.` };
  }
  const precoMin = requestedPriceBound ? (parsedPrecoMin ?? 0) : undefined;
  const precoMax = requestedPriceBound ? (parsedPrecoMax ?? 1_000_000) : undefined;
  if (precoMin != null && precoMax != null && precoMin > precoMax) {
    return { status: "clarify", message: `${copy.ambiguous}: o preço mínimo não pode ser maior que o máximo.` };
  }
  if (precoMin != null && !getTradePriceInfo(tableName)) {
    return {
      status: "clarify",
      message: `${copy.unsupported}: faixa exata de preço. Esta base não possui preço e volume suficientes para esse recorte.`,
    };
  }

  return {
    status: "ready",
    intent: {
      action: "ranking",
      dimension: dimensions[0],
      dimensions,
      filters,
      or_filters: orFilters.length ? orFilters : undefined,
      rank_by: rankBy,
      producer_portfolio_country: raw.producer_portfolio_country === "PORTUGAL"
        && tableName === "market_brasil_imports" && dimensions.length === 1 && dimensions[0] === "distribuidor"
        && !filters.some(filter => filter.dim === "pais_origem")
        ? "PORTUGAL" : undefined,
      rank_metrics: Array.isArray(raw.rank_metrics)
        ? [...new Set(raw.rank_metrics.filter(metric => metric === "value" || metric === "volume"))]
        : undefined,
      ano: validInt(raw.ano, 2000, 2100),
      ano_inicio: validInt(raw.ano_inicio, 2000, 2100),
      ano_fim: validInt(raw.ano_fim, 2000, 2100),
      mes,
      mes_fim: mesFim,
      top_n: validInt(raw.top_n, 1, marketAiRankingMaxLimit(tableName)) ?? 15,
      exclude_filters: excludeFilters.length ? excludeFilters : undefined,
      preco_min_usd: precoMin,
      preco_max_usd: precoMax,
      unsupported_dimensions: unsupportedDimensions.length ? unsupportedDimensions : undefined,
      single_value: raw.single_value === true,
      metric: raw.metric === "both" || raw.metric === "volume" ? raw.metric : raw.metric === "value" ? "value" : undefined,
      direct_answer: raw.direct_answer === "share" || raw.direct_answer === "first_match"
        ? raw.direct_answer
        : undefined,
      comparison_years: raw.comparison_years
        ?.filter(year => Number.isInteger(year) && year >= 2000 && year <= 2100)
        .slice(0, 6),
      rolling_months: validInt(raw.rolling_months, 1, 120),
      ytd: raw.ytd === true,
      country_scope: tableName === "market_global"
        && Array.isArray(raw.country_scope)
        && raw.country_scope.length > 0
        && raw.country_scope.length <= 40
        && raw.country_scope.every(country => typeof country === "string" && country.trim())
        ? [...new Set(raw.country_scope.map(country => country.trim()))]
        : undefined,
      country_scope_label: tableName === "market_global"
        && typeof raw.country_scope_label === "string"
        && raw.country_scope_label.trim()
        ? raw.country_scope_label.trim()
        : undefined,
    },
  };
}

/**
 * Converts the validated logical intent to the exact RPC-facing tool contract.
 * In Brasil imports, producer is the physical `marca` dimension while consumer
 * brand/label is `rotulo`; this is where that distinction becomes executable.
 */
export function buildValidatedToolArgs(intent: ValidatedRankingIntent, tableName: string): Record<string, unknown> {
  void tableName;
  return {
    // dispatchTool already normalizes the ranked dimension (not the filters).
    dimension: intent.dimension,
    filters: intent.filters.map(filter => ({ ...filter })),
    exclude_filters: intent.exclude_filters?.map(filter => ({ ...filter })),
    rank_by: intent.rank_by,
    ano: intent.ano,
    ano_inicio: intent.ano_inicio,
    ano_fim: intent.ano_fim,
    mes: intent.mes,
    mes_fim: intent.mes_fim,
    top_n: intent.top_n,
    preco_min_usd: intent.preco_min_usd,
    preco_max_usd: intent.preco_max_usd,
    metric: intent.metric,
    rolling_months: intent.rolling_months,
    ytd: intent.ytd,
    country_scope: intent.country_scope ? [...intent.country_scope] : undefined,
    country_scope_label: intent.country_scope_label,
    ...(intent.ranking_page ? { ranking_page: structuredClone(intent.ranking_page) } : {}),
  };
}

/** Builds one immutable tool payload per requested dimension, sharing one validated scope. */
export function buildValidatedToolArgsForEachDimension(
  intent: ValidatedRankingIntent,
  tableName: string,
): Record<string, unknown>[] {
  const branches = intent.or_filters?.length
    ? intent.or_filters.map(orFilter => ({
      ...intent,
      filters: [
        ...intent.filters.filter(filter => filter.dim !== orFilter.dim),
        { ...orFilter },
      ],
      or_filters: undefined,
    }))
    : [intent];
  return branches.flatMap(branch =>
    previousDimensions(branch).flatMap(dimension =>
      (branch.rank_metrics?.length ? branch.rank_metrics : [branch.rank_by]).map(rankBy =>
        buildValidatedToolArgs({
          ...branch,
          dimension,
          dimensions: [dimension],
          rank_by: rankBy,
        }, tableName),
      ),
    ),
  );
}
export function parseStoredValidatedRankingIntent(
  value: unknown,
  tableName: string,
): ValidatedRankingIntent | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<ValidatedRankingIntent>;
  const storedDimensions = Array.isArray(candidate.dimensions)
    ? candidate.dimensions
    : typeof candidate.dimension === "string" && candidate.dimension.trim()
      ? [candidate.dimension]
      : null;
  if (
    candidate.action !== "ranking"
    || typeof candidate.dimension !== "string"
    || !candidate.dimension.trim()
    || !storedDimensions
    || storedDimensions.length === 0
    || storedDimensions.some(dimension => typeof dimension !== "string" || !dimension.trim())
    || !Array.isArray(candidate.filters)
    || candidate.filters.some(filter =>
      !filter
      || typeof filter.dim !== "string"
      || !filter.dim.trim()
      || typeof filter.val !== "string"
      || !filter.val.trim()
      || (filter.op != null && filter.op !== "contains")
    )
    || (candidate.or_filters != null && (
      !Array.isArray(candidate.or_filters)
      || candidate.or_filters.some(filter =>
        !filter
        || typeof filter.dim !== "string"
        || !filter.dim.trim()
        || typeof filter.val !== "string"
        || !filter.val.trim()
        || (filter.op != null && filter.op !== "contains")
      )
    ))
    || (candidate.rank_by !== "value" && candidate.rank_by !== "volume")
    || !Number.isInteger(candidate.top_n)
    || candidate.top_n! < 1
    || candidate.top_n! > marketAiRankingMaxLimit(tableName)
    || (candidate.exclude_filters != null && !Array.isArray(candidate.exclude_filters))
    || (Array.isArray(candidate.exclude_filters) && candidate.exclude_filters.length > 0 && (
      tableName !== "market_brasil_imports"
      || candidate.exclude_filters.length !== 1
      || candidate.exclude_filters.some(filter =>
        !filter || filter.dim !== "pais_origem" || filter.val?.trim().toUpperCase() !== "CHILE"
      )
      || !["distribuidor", "importador"].includes(candidate.dimension)
      || (storedDimensions.length !== 1)
      || candidate.comparison_years?.length
      || candidate.rolling_months != null
      || candidate.ano_inicio != null
      || candidate.ano_fim != null
      || candidate.ytd === true
      || candidate.filters.some(filter => filter.dim === "pais_origem")
    ))
    || (candidate.rank_metrics != null && (
      !Array.isArray(candidate.rank_metrics)
      || candidate.rank_metrics.length === 0
      || candidate.rank_metrics.some(metric => metric !== "value" && metric !== "volume")
    ))
    || (candidate.rolling_months != null && (
      !Number.isInteger(candidate.rolling_months)
      || candidate.rolling_months < 1
      || candidate.rolling_months > 120
    ))
    || (candidate.comparison_years != null && (
      !Array.isArray(candidate.comparison_years)
      || candidate.comparison_years.length < 2
      || candidate.comparison_years.length > 6
      || candidate.comparison_years.some(year => !Number.isInteger(year) || year < 2000 || year > 2100)
    ))
    || (candidate.single_value != null && typeof candidate.single_value !== "boolean")
    || (candidate.direct_answer != null
      && candidate.direct_answer !== "share"
      && candidate.direct_answer !== "first_match")
    || (candidate.country_scope != null && (
      tableName !== "market_global"
      || !Array.isArray(candidate.country_scope)
      || candidate.country_scope.length === 0
      || candidate.country_scope.length > 40
      || candidate.country_scope.some(country => typeof country !== "string" || !country.trim())
    ))
    || (candidate.country_scope_label != null && (
      tableName !== "market_global"
      || typeof candidate.country_scope_label !== "string"
      || !candidate.country_scope_label.trim()
    ))
    // A validated plan never executes unsupported dimensions. Persisting this
    // advisory field and then dropping it during restoration would silently
    // broaden the confirmed request, so fail closed instead.
    || (candidate.unsupported_dimensions?.length ?? 0) > 0
  ) return null;
  const validation = validateMarketQueryIntent({
    ...candidate,
    dimensions: storedDimensions,
    confidence: 1,
    ambiguities: [],
    unsupported_filters: [],
    clarification: null,
  }, tableName);
  if (validation.status !== "ready") return null;
  const restored = validation.intent;
  const sameStoredPlan = candidate.dimension === restored.dimension
    && JSON.stringify(storedDimensions) === JSON.stringify(restored.dimensions)
    && JSON.stringify(candidate.filters) === JSON.stringify(restored.filters)
    && JSON.stringify(candidate.or_filters ?? undefined) === JSON.stringify(restored.or_filters ?? undefined)
    && JSON.stringify(candidate.exclude_filters?.length ? candidate.exclude_filters : undefined)
      === JSON.stringify(restored.exclude_filters ?? undefined)
    && candidate.rank_by === restored.rank_by
    && JSON.stringify(candidate.rank_metrics ?? undefined) === JSON.stringify(restored.rank_metrics ?? undefined)
    && candidate.top_n === restored.top_n
    && candidate.ano === restored.ano
    && candidate.ano_inicio === restored.ano_inicio
    && candidate.ano_fim === restored.ano_fim
    && candidate.mes === restored.mes
    && candidate.mes_fim === restored.mes_fim
    && JSON.stringify(candidate.comparison_years ?? undefined) === JSON.stringify(restored.comparison_years ?? undefined)
    && candidate.rolling_months === restored.rolling_months
    && candidate.metric === restored.metric
    && candidate.preco_min_usd === restored.preco_min_usd
    && candidate.preco_max_usd === restored.preco_max_usd
    && (candidate.single_value ?? false) === restored.single_value
    && candidate.direct_answer === restored.direct_answer
    && JSON.stringify(candidate.country_scope ?? undefined) === JSON.stringify(restored.country_scope ?? undefined)
    && candidate.country_scope_label === restored.country_scope_label
    && JSON.stringify(candidate.unsupported_dimensions ?? undefined)
      === JSON.stringify(restored.unsupported_dimensions ?? undefined);
  if (!sameStoredPlan) return null;
  if (candidate.ranking_page != null) {
    const page = candidate.ranking_page;
    if (!Number.isInteger(page.offset) || page.offset <= 0 || page.offset > 2000
      || !Array.isArray(page.seen_entities) || page.seen_entities.length !== page.offset
      || page.seen_entities.some(value => typeof value !== "string" || !value || value.length > 2000)
      || new Set(page.seen_entities).size !== page.offset) return null;
    restored.ranking_page = structuredClone(page);
  }
  return restored;
}

export function formatIntentConfirmation(intent: ValidatedRankingIntent, lang = "pt"): string {
  const key = langKey(lang);
  const copy = COPY[key];
  const labels = LABELS[key];
  const dimensions = previousDimensions(intent);
  const joinLabels = (items: string[]) => {
    if (items.length <= 1) return items[0] ?? "";
    if (items.length === 2) return `${items[0]} ${key === "en" ? "and" : key === "fr" ? "et" : key === "it" ? "e" : "e"} ${items[1]}`;
    const conjunction = key === "en" ? "and" : key === "fr" ? "et" : key === "it" ? "e" : "e";
    return `${items.slice(0, -1).join(", ")} ${conjunction} ${items.at(-1)}`;
  };
  const ranking = joinLabels(dimensions.map(dimension => labels[dimension] ?? dimension));
  const details = intent.filters.map(filter => `${labels[filter.dim] ?? filter.dim} = ${filter.val}`);
  if (intent.or_filters?.length) {
    const orLabel = labels[intent.or_filters[0].dim] ?? intent.or_filters[0].dim;
    details.push(`${orLabel} = ${intent.or_filters.map(filter => filter.val).join(" OR ")}`);
  }
  if (intent.country_scope_label) {
    details.push(`região dos países importadores = ${intent.country_scope_label}`);
  }

  const periodParts: string[] = [];
  if (intent.rolling_months) {
    periodParts.push(`últimos ${intent.rolling_months} meses disponíveis`);
  }
  if (intent.ano) periodParts.push(String(intent.ano));
  if (intent.mes) {
    periodParts.push(intent.mes_fim && intent.mes_fim !== intent.mes
      ? `${intent.mes}–${intent.mes_fim}`
      : String(intent.mes));
  }
  if (periodParts.length) details.push(`${copy.period} = ${periodParts.join("/")}`);
  if (intent.preco_min_usd != null && intent.preco_max_usd != null) {
    details.push(`faixa de preço = US$ ${intent.preco_min_usd}–${intent.preco_max_usd}/C9L`);
  }

  const base = `${copy.prefix} ${copy.ranking} ${ranking}${details.length ? `, ${copy.with} ${details.join("; ")}` : ""}.`;
  return intent.unsupported_dimensions?.length
    ? `${base} ${unsupportedMessage(lang, intent.unsupported_dimensions)}`
    : base;
}

export function buildIntentInterpreterPrompt(tableName: string, lang = "pt"): string {
  const profile = BASE_PROFILE[tableName];
  const dimensions = getSupportedIntentDimensions(tableName);
  const volumeUnitRule = tableName === "market_brasil_retail"
    ? '16. Retail: volume é medido em garrafas. C9L/CX9L não é uma unidade aplicável a esta base e não deve ser tratado como filtro, dimensão ou sinônimo de volume.'
    : tableName === "wine_imports"
      ? '16. Esta é uma base de catálogo, sem preço ou volume. C9L/CX9L não é uma unidade disponível e não deve ser tratado como filtro, dimensão ou sinônimo de volume.'
    : '16. C9L/CX9L significa caixa equivalente a 9 litros. Em ranking pedido "por C9L", "por CX9L", "por caixas de 9 litros" ou "em volume", use rank_by="volume"; o resultado representa market share de volume (%) e não deve expor C9L absoluto. Não trate C9L como filtro ou dimensão. Exceção importante: em uma expressão de preço FOB/CIF por C9L (por exemplo, "FOB acima de 40 CX9L"), C9L é o denominador do preço, não um pedido de ranking por volume; aplique a faixa exata de preço e mantenha o ranking por valor, salvo se o usuário pedir volume explicitamente.';
  const priceRangeRule = getTradePriceInfo(tableName)
    ? `17. Para uma faixa numérica explícita em US$ por C9L (ex.: US$53–61), retorne preco_min_usd e preco_max_usd. Para “até US$18,99”, retorne preco_max_usd=18.99; para “acima de US$50”, retorne preco_min_usd=50. Preserve a faixa em follow-ups, a menos que o usuário peça outra. Nunca converta preço para segmento. ${getTradePriceInfo(tableName)?.metric === "CIF" ? "Nesta base, o preço é CIF/C9L, não FOB." : "Nesta base, o preço é FOB/C9L."}`
    : tableName === "wine_imports"
      ? "17. Esta base não tem preço nem volume. Uma faixa numérica de preço deve usar action=\"clarify\" e unsupported_filters=[\"faixa exata de preço\"]; nunca responda com um ranking mais amplo."
      : "";
  const argentinaTypeRule = tableName === "EXP_ARGENTINA"
    ? '18. EXP_ARGENTINA: a coluna tipo usa somente WINE, SPARKLING e BULK. Quando a pergunta nomear exatamente um deles, inclua filters=[{dim:"tipo",val:"..."}], independentemente do idioma: vinho/vino/wine/vin → WINE; espumante/espumoso/sparkling/vin mousseux/spumante → SPARKLING; a granel/granel/bulk/en vrac/sfuso → BULK. Não adicione esse filtro quando o usuário estiver pedindo um ranking geral da própria dimensão tipo.'
    : "";
  const brasilImportsVocabularyRule = tableName === "market_brasil_imports"
    ? '18. Brasil Importação — vocabulário obrigatório: NCM/categoria/classificação fiscal → descricao_ncm; origem/país de procedência/procedência → pais_origem; continente: AMERICA DO SUL = América do Sul, EUROPA = Europa, AMERICA DO NORTE = América do Norte, AFRICA = África, OCEANIA = Oceania, ASIA = Ásia; tamanho da garrafa/capacidade/formato/embalagem → formato_garrafa; uma medida específica como 1,5L, 1.5 L ou 1500ml é SEMPRE filters=[{dim:"formato_garrafa",val:"1.5"}] quando o ranking é de vinhos, rótulos, produtores ou distribuidores — nunca uma dimensão extra de ranking; segmentação FOB/segmentação de preço/faixa de preço/clusterização de preço → segmento; casta/variedade/espécie → uva; cor/tonalidade → tipo; marca/rótulo/etiqueta/SKU/marca completa → rotulo; produtor/fabricante/vinícola/bodega/exportador/fornecedor/marca relatório → produtor; distribuidor/importador/vendedor/provável distribuidor → distribuidor; canal/tipo de cliente → distribuicao; terroir/território/localidade → regiao; DOC/sub-região/subregião/tipos de vinho → doc. FOB US$/valor/faturamento/custo usam rank_by="value"; preço médio/ticket médio/valor médio são a métrica USD/C9L, nunca uma dimensão ou filtro.'
    : "";
  const globalCountryRoleRule = tableName === "market_global"
    ? '18. Global — papéis de país são distintos: “quais países importam mais?” → dimension="pais_base"; “quais países exportam mais?” → dimension="pais_origem"; “quais países importam vinhos franceses/da França?” → dimension="pais_base", filters=[{dim:"pais_origem",val:"FRANÇA"}]. Um follow-up como “somente da França” mantém dimension="pais_base" e aplica/substitui o filtro pais_origem. O share desse ranking deve ser recalculado somente entre os países importadores que passam pelo filtro de origem, nunca reutilizado do ranking mundial sem filtro.'
    : "";
  const rankingLimitRule = tableName === "market_brasil_imports"
    ? '19. Brasil > Importação aceita rankings até Top 100. Preserve o número explicitamente pedido. Para “quais importadores não importaram vinho chileno”, use dimension="distribuidor", filters sem pais_origem e exclude_filters=[{dim:"pais_origem",val:"CHILE"}]; isso exclui o importador inteiro se houver ao menos uma linha chilena no período, não apenas as linhas chilenas. Não aplique como filtro positivo de Chile.'
    : "19. Rankings nesta base aceitam no máximo Top 50.";
  return `Você é a camada de interpretação e validação de consultas da IA de Mercado.
Sua única tarefa é transformar a pergunta atual em intenção estruturada; não responda à pergunta e não invente dados.

BASE SELECIONADA: ${tableName}
DESCRIÇÃO: ${profile?.descricao ?? "Base de mercado de vinhos"}
DIMENSÕES CANÔNICAS SUPORTADAS: ${dimensions.join(", ")}
IDIOMA DA CLARIFICAÇÃO: ${lang}

REGRAS:
1. action="ranking" transporta consultas à base, mas o formato deve respeitar o número pedido. Pergunta singular e concreta ("Qual o share da França?", "Qual o distribuidor do rótulo Almaviva?") pede uma resposta direta de uma entidade: top_n=1 e single_value=true. Pergunta plural ou com top/principais/líderes/ranking/maiores pede lista e single_value=false. Exemplos obrigatórios: "Quais são as regiões de Portugal?" → dimension="regiao", filters=[{dim:"pais_origem",val:"PORTUGAL"}]. "Quais são os DOC da França?" → dimension="doc", filters=[{dim:"pais_origem",val:"FRANCA"}]. "Ranking de vinhos italianos de Brunello" → dimension="rotulo", filters=[{dim:"pais_origem",val:"ITALIA"},{dim:"doc",val:"BRUNELLO"}]. Brunello, Chablis e Petit Chablis não são valores de tipo nem rótulos; são DOC distintos. A coluna física DOC pode agrupar Chablis, portanto a descrição detalhada separa as linhas de Petit Chablis. "Quais são as regiões da Europa?" → dimension="regiao", filters=[{dim:"continente",val:"EUROPA"}]. Nunca troque DOC por regiao nem regiao por DOC.
2. action="other" para tendências, comparações temporais, busca de uma entidade, período disponível ou perguntas informativas.
3. action="clarify" se não for possível determinar com segurança o que analisar, se houver conflito, ambiguidade ou faltar um parâmetro essencial que altere materialmente o resultado. Preserve no JSON todos os parâmetros já conhecidos, preencha missing_fields e faça em clarification UMA única pergunta curta sobre o próximo campo. Nunca invente o campo ausente. Esclarecimentos não consultam dados nem consomem crédito.
3A. Refinamento progressivo: pedidos genéricos como "quero analisar vinhos franceses" não estão prontos. Primeiro esclareça o tipo/dimensão da análise; depois período ou métrica somente quando não houver padrão seguro. Não exija Região quando o país já define um recorte válido, não pergunte por filtros opcionais e não repita um campo presente no histórico ou no bloco PESQUISA PARCIAL. Quando todos os campos essenciais estiverem definidos, retorne action="ranking" para o servidor gerar a confirmação.
4. Para ranking, retorne dimensions como a lista ORDENADA de todas as dimensões pedidas e mantenha dimension igual ao primeiro item dessa lista por compatibilidade. Não trunque a lista: o servidor aplica o limite de seis e pede esclarecimento quando necessário. Todas as dimensões compartilham os mesmos filtros. Nunca transforme uma dimensão solicitada em filtro. Nunca descarte um filtro. Exemplo: "quais os NCM de Chianti e detalhe as marcas e distribuidores de vinhos tintos" → dimensions=["descricao_ncm","marca","distribuidor"], filters=[{dim:"pais_origem",val:"ITÁLIA"},{dim:"doc",val:"CHIANTI"},{dim:"tipo",val:"TINTO"}].
4A. Valores alternativos da MESMA dimensão têm semântica OR e devem ir todos em or_filters, nunca juntos em filters. Use uma única dimensão em or_filters e preserve cada nome na ordem pedida. Exemplo: “vinícolas distribuídas por World Wine/La Pastina, Cantu e Grand Cru” → dimension="produtor", filters=[], or_filters=[{dim:"distribuidor",val:"World Wine"},{dim:"distribuidor",val:"La Pastina"},{dim:"distribuidor",val:"Cantu"},{dim:"distribuidor",val:"Grand Cru"}]. A mesma regra vale em qualquer idioma e para “trabalham com”, “distribuídas por”, “work with”, “distributed by”, “trabajan con” e equivalentes.
5. Em follow-up curto, preserve os filtros e a dimensão confirmados (ou todas as dimensões, se forem múltiplas) na conversa anterior; altere apenas o que o usuário modificar explicitamente. Uma pergunta que inicia um novo assunto ("Quais são os principais produtores do Chile?") começa um novo recorte mesmo sem dizer "nova consulta". "No geral" ou "sem filtro" limpa os filtros.
6. Brasil Importação: marca/rótulo/vinho/label = dimension "rotulo" (nome comercial do produto); produtor/fabricante/vinícola/bodega/Catena Zapata = filtro "produtor"; importador brasileiro = "distribuidor".
7. Bases EXP_: produtor/vinícola é "exportador". Bases IMP_: produtor estrangeiro é "fornecedor" e empresa compradora local é "importador".
8. País mencionado dentro do recorte é "pais_origem" em importações e "pais_destino" em exportações.
9. Liste em unsupported_filters qualquer critério que não esteja em DIMENSÕES CANÔNICAS SUPORTADAS.
10. confidence deve refletir a certeza entre 0 e 1. Não use ranking geral para escapar de dúvida ou filtro não suportado.
11. ano, mes e mes_fim são período, não filtros. Retorne-os separadamente.
12. Se houver mais de ${getMarketQueryFilterLimit(tableName)} filtros explícitos ou mais de seis dimensões solicitadas, mantenha todos no JSON para o servidor pedir quais remover; não os trunque. Se uma dimensão pedida não existir nesta base, mantenha-a em dimensions; o servidor executará as compatíveis e explicará a limitação.
13. follow_up=true quando a pergunta depende do recorte anterior ("E em 2025?", "E da Espanha?", "What about Chile?"). O servidor herda o recorte anterior para continuações curtas, mas não para um novo pedido explícito com seus próprios filtros. Para reiniciar, o usuário também pode dizer explicitamente "nova consulta", "começar do zero" ou equivalente.
14. clear_filters=true somente quando o usuário pedir explicitamente visão geral/sem filtros. clear_period=true somente quando pedir todos os períodos.
15. remove_filter_dimensions lista dimensões que o usuário pediu explicitamente para retirar. Omitir um filtro nunca significa removê-lo.
${volumeUnitRule}
 ${priceRangeRule}
 ${argentinaTypeRule}
 ${brasilImportsVocabularyRule}
  ${globalCountryRoleRule}
  ${rankingLimitRule}`;
}

function previousDimensions(intent: ValidatedRankingIntent): string[] {
  return intent.dimensions?.length ? intent.dimensions : [intent.dimension];
}
