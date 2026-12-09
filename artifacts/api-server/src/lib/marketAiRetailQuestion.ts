// Leitura e restrições de perguntas sobre o varejo (marca, produto, preço, follow-up).
import { stripAccents, GEO_NAMES } from "./marketAiGeoNormalization.js";
import { applyRetailScopeConstraints, matchesRetailType, retailHasSkuIntent, retailHasExplicitVolume } from "./marketAiRetailScope.js";
import OpenAI from "openai";

function parseRetailPrice(value: string): number | null {
  const parsed = Number(value.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Retail shorthand used by users and sales teams for Concha y Toro. */
export function normalizeRetailBrandAlias(value: unknown): string {
  return stripAccents(String(value ?? ""))
    .replace(/\bRESERVADO\s+CYT\b/gi, "Concha y Toro Reservado")
    .replace(/\bCYT\s+RESERVADO\b/gi, "Concha y Toro Reservado")
    .replace(/\bCYT\b/gi, "Concha y Toro");
}

/** Compares Retail brand names by words, ignoring accents on either side. */
export function matchesRetailBrandName(value: unknown, query: unknown): boolean {
  const normalize = (input: unknown) => stripAccents(String(input ?? ""))
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const haystack = normalize(value);
  const needle = normalize(query);
  return Boolean(haystack && needle && ` ${haystack} `.includes(` ${needle} `));
}

/** Extracts an explicit named-brand average-price request without model inference. */
export function inferRetailNamedBrandPriceQuery(question: string): string | null {
  if (!/\bpre[cç]o\s+m[eé]dio(?:\s+de\s+venda)?\b/i.test(question)) return null;
  const match = question.match(
    /\bmarca\s+(.+?)(?=\s+(?:no|na|em|entre|durante)\s+(?:retail|varejo|brasil|mercado|20\d{2})\b|[?.!]|$)/i,
  );
  const brand = normalizeRetailBrandAlias(match?.[1]?.trim());
  return brand || null;
}

/**
 * The user's explicit Retail constraints are authoritative. Tool calls are
 * model-generated, so fill omitted constraints before querying rather than
 * silently broadening a ranking.
 */
export function applyRetailQuestionConstraints(
  toolArgs: Record<string, unknown>,
  question?: string,
): void {
  if (typeof toolArgs.marca === "string") {
    toolArgs.marca = normalizeRetailBrandAlias(toolArgs.marca);
  }
  if (typeof toolArgs.fabricante === "string") {
    toolArgs.fabricante = normalizeRetailBrandAlias(toolArgs.fabricante);
  }
  if (typeof toolArgs.descricao === "string") {
    toolArgs.descricao = normalizeRetailBrandAlias(toolArgs.descricao);
  }
  if (!question) return;
  if (!toolArgs.marca) {
    const retailBrandAlias = question.match(/\b(?:reservado\s+)?cyt(?:\s+reservado)?\b/i);
    if (retailBrandAlias) {
      toolArgs.marca = normalizeRetailBrandAlias(retailBrandAlias[0]);
    }
  }
  const range = question.match(
    /(?:entre|de)\s*(?:r\$\s*)?([\d.,]+)\s*(?:reais?\s*)?(?:e|a|até|[-–—])\s*(?:r\$\s*)?([\d.,]+)/i,
  );
  if (range) {
    const min = parseRetailPrice(range[1]);
    const max = parseRetailPrice(range[2]);
    if (min != null && max != null && min <= max) {
      toolArgs.preco_min = min;
      toolArgs.preco_max = max;
    }
  }
  if (!toolArgs.pais_origem) {
    const normalizedQuestion = ` ${stripAccents(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
    const country = GEO_NAMES.find(geo => geo.aliases.some(alias => {
      const normalizedAlias = stripAccents(alias).toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim();
      return normalizedAlias && normalizedQuestion.includes(` ${normalizedAlias} `);
    }));
    if (country) {
      toolArgs.pais_origem = country.pt;
    } else if (/\bbrasil(?:eiro|eira|eiros|eiras)?\b/i.test(question)) {
      toolArgs.pais_origem = "BRASIL";
    }
  }
  if (!toolArgs.fino_mesa && /\bvinhos?\s+finos?\b/i.test(question)) {
    toolArgs.fino_mesa = "Vinho Fino";
  }
  if (!toolArgs.tipo && /\bros[eé]s?\b/i.test(question)) {
    toolArgs.tipo = "VINHO ROSE";
  }
  // "Vitis" identifies the wine/product in this wording; Casa Perini is its
  // producer. Keep both source-column filters separate even if the model sends
  // the entire phrase as one MARCA value.
  if (/\bvitis(?:\s+vin[ií]fera)?\b/i.test(question)) {
    toolArgs.descricao = "VITIS";
    if (/\bcasa\s+perini\b/i.test(question)) {
      toolArgs.fabricante = "CASA PERINI";
    }
    if (typeof toolArgs.marca === "string" && /\bvitis\b/i.test(toolArgs.marca)) {
      delete toolArgs.marca;
    }
  }
  applyRetailScopeConstraints(toolArgs, question);
}

/** Match a product query as complete normalized words, not arbitrary substrings. */
export function matchesRetailProductDescription(value: unknown, query: unknown): boolean {
  const normalize = (input: unknown) => stripAccents(String(input ?? ""))
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const haystack = normalize(value);
  const needle = normalize(query);
  return Boolean(haystack && needle && ` ${haystack} `.includes(` ${needle} `));
}

export interface RetailNamedProductQuery {
  label: string;
  descricao?: string;
  marca?: string;
  tipo?: "VINHO TINTO" | "VINHO BRANCO" | "VINHO OUTROS";
  tam_garrafa?: number;
}

/** Parse explicit multi-wine average-price questions without relying on the model. */
export function inferRetailNamedProductPriceQueries(question: string): RetailNamedProductQuery[] {
  if (!/\bpre[cç]o\s+m[eé]dio\b/i.test(question) || !/\bvinhos?\b/i.test(question)) return [];
  const firstWine = question.search(/\bvinhos?\b/i);
  if (firstWine < 0) return [];
  const parts = question.slice(firstWine)
    .replace(/[?!.]+$/g, "")
    .split(/\s+e\s+(?:(?:do|da|de)\s+)?vinho\s+/i);
  if (parts.length < 2) return [];

  return parts.map((part, index): RetailNamedProductQuery => {
    const text = part.replace(index === 0 ? /^\s*vinhos?\s+/i : /^\s*/, "").trim();
    const sizeMatch = text.match(/\b(\d{3,4})\s*ml\b/i);
    const tipo = /\btinto\b/i.test(text) ? "VINHO TINTO" as const
      : /\bbranco\b/i.test(text) ? "VINHO BRANCO" as const
        : /\b(?:ros[eé]|rose)\b/i.test(text) ? "VINHO OUTROS" as const
          : undefined;
    const descricao = text
      .replace(/\b\d{3,4}\s*ml\b/ig, " ")
      .replace(/\b(?:tinto|branco|ros[eé]|rose)\b/ig, " ")
      .replace(/\s+/g, " ")
      .trim();
    const isEaBrand = /^EA$/i.test(descricao);
    return {
      label: text,
      ...(isEaBrand ? { marca: "EA" } : { descricao }),
      ...(tipo ? { tipo } : {}),
      ...(sizeMatch ? { tam_garrafa: Number(sizeMatch[1]) } : {}),
    };
  }).filter(item => item.descricao || item.marca);
}

/** Retail snapshots mix values such as "VINHO TINTO" and legacy "TINTO". */
export function matchesRetailWineType(value: unknown, requested: unknown): boolean {
  return matchesRetailType(value, requested);
}

export interface RetailStructuredFollowUp {
  group_by: "marca" | "pais_origem";
  rank_by: "value" | "volume";
  top_n: number;
  tipo?: "VINHO ROSE";
  descricao?: string;
  display_entity?: string;
}

/**
 * Executes the two choices offered by the unsupported-Provence clarification
 * without sending them back to the free-form tool selector.
 */
export function inferRetailStructuredFollowUp(
  question: string,
  history: OpenAI.Chat.ChatCompletionMessageParam[] = [],
): RetailStructuredFollowUp | null {
  const normalized = stripAccents(question).toLowerCase();
  const recentContext = history
    .filter(message => typeof message.content === "string")
    .slice(-4)
    .map(message => stripAccents(String(message.content)).toLowerCase())
    .join(" ");
  const roseContext = /\broses?\b/.test(`${recentContext} ${normalized}`);

  if (
    /\bprovence\b/.test(normalized)
    && /\b(?:marcas?|principais?|contenham?|contendo|consultar)\b/.test(normalized)
  ) {
    return {
      group_by: "marca",
      rank_by: "volume",
      top_n: 20,
      ...(roseContext ? { tipo: "VINHO ROSE" as const } : {}),
      descricao: "PROVENCE",
    };
  }
  if (
    roseContext
    && /\bfranca\b/.test(normalized)
    && /\b(?:origem|pais|frances|franceses|francesa|francesas)\b/.test(normalized)
  ) {
    return {
      group_by: "pais_origem",
      rank_by: "value",
      top_n: 50,
      tipo: "VINHO ROSE",
      display_entity: "FRANCA",
    };
  }
  return null;
}

export function isRetailMarginQuestion(question: string): boolean {
  return /\bmargem\b/i.test(question)
    && /\b(?:importa[cç][aã]o|importado|fob|custo)\b/i.test(question);
}

/**
 * Compatibility export: the standardized snapshots now expose physical
 * region/DOC columns. No place-specific refusal or substitution remains.
 */
export function inferRetailUnsupportedRegionClarification(question: string): string | null {
  return null;
}

export function inferBrazilExportForeignOriginMismatch(
  question: string,
  history: OpenAI.Chat.ChatCompletionMessageParam[] = [],
  lang = "pt",
): string | null {
  const isMismatchQuestion = (text: string): boolean => {
    const normalized = stripAccents(text).toLowerCase();
    const asksForeignExporter = /\bexportadores?\s+(?:espanhois?|estrangeiros?)\b/.test(normalized)
      || /\b(?:espanhois?|estrangeiros?)\s+exportadores?\b/.test(normalized);
    const targetsBrazilianMarket = /\b(?:mercado\s+brasileiro|no\s+brasil|para\s+o\s+brasil)\b/.test(normalized);
    return asksForeignExporter && targetsBrazilianMarket;
  };
  const originalMismatch = history.some(message =>
    message.role === "user"
    && typeof message.content === "string"
    && isMismatchQuestion(message.content),
  );
  if (!isMismatchQuestion(question) && !originalMismatch) return null;

  const messages: Record<string, string> = {
    pt: "A base selecionada, Brasil · Exportação, acompanha produtos exportados pelo Brasil. Ela não possui país de origem estrangeiro nem exportadores espanhóis individuais. Sua pergunta corresponde à base Brasil · Importação, onde é possível consultar produtores/exportadores com país de origem Espanha presentes no mercado brasileiro. Troque para Brasil → Importação e refaça a pergunta; este esclarecimento não consome crédito.",
    en: "The selected database, Brazil · Exports, covers products exported by Brazil. It does not contain a foreign country of origin or individual Spanish exporters. Your question belongs in Brazil · Imports, where producers/exporters from Spain present in the Brazilian market can be queried. Switch to Brazil → Imports and ask the question again; this clarification does not use a credit.",
    es: "La base seleccionada, Brasil · Exportación, contiene productos exportados por Brasil. No incluye un país de origen extranjero ni exportadores españoles individuales. La consulta corresponde a Brasil · Importación, donde se pueden consultar productores/exportadores con origen España presentes en el mercado brasileño. Cambia a Brasil → Importación y repite la pregunta; esta aclaración no consume crédito.",
    fr: "La base sélectionnée, Brésil · Exportation, couvre les produits exportés par le Brésil. Elle ne contient ni pays d’origine étranger ni exportateurs espagnols individuels. Votre question relève de Brésil · Importation, où les producteurs/exportateurs originaires d’Espagne présents sur le marché brésilien peuvent être consultés. Passez à Brésil → Importation et reposez la question ; cette clarification ne consomme aucun crédit.",
    it: "La base selezionata, Brasile · Esportazione, contiene i prodotti esportati dal Brasile. Non include un paese d’origine estero né singoli esportatori spagnoli. La domanda appartiene alla base Brasile · Importazione, dove si possono consultare produttori/esportatori con origine Spagna presenti nel mercato brasiliano. Passa a Brasile → Importazione e ripeti la domanda; questo chiarimento non consuma crediti.",
  };
  return messages[lang] ?? messages.pt;
}

export function retailMarginUnavailableMsg(): string {
  return "⚠️ **Não é possível calcular uma margem real com segurança nesta base.** "
    + "O Retail informa o preço médio de aquisição pelo varejista, não o preço final ao consumidor. "
    + "Já o preço de importação é FOB em US$/caixa de 9 litros e não inclui câmbio da operação, impostos, frete, seguro, armazenagem nem outros custos de internalização. "
    + "Além disso, as bases não possuem uma chave única de SKU que permita ligar automaticamente o mesmo vinho entre importação e varejo. "
    + "Por isso, não vou estimar uma margem nem substituir a pergunta por um ranking geral.";
}

export function isBrasilImportsMarginQuestion(question: string): boolean {
  return /\bmargem\b/i.test(question);
}

export function brasilImportsMarginUnavailableMsg(): string {
  return "⚠️ **Não é possível calcular uma margem real apenas com a Base Brasil — Importação.** "
    + "Ela informa valor FOB e volume C9L, mas não contém preço final de venda nem todos os custos de internalização, como câmbio, impostos, frete, seguro e armazenagem. "
    + "Por isso, não vou estimar uma margem nem substituir o vinho informado por um ranking geral.";
}

/** Price columns are text, so exact bounds and price ordering require paging. */
export function shouldScanRetailProductRows(args: {
  preco_min?: unknown;
  preco_max?: unknown;
  order_by?: unknown;
}): boolean {
  return args.preco_min != null || args.preco_max != null
    || args.order_by === "preco_asc" || args.order_by === "preco_desc"
    || args.order_by === "value_desc" || args.order_by === "volume_desc";
}

/** SKU requests default to volume; explicit price/revenue choices still win. */
export function enforceRetailSkuVolumeOrder(
  toolArgs: Record<string, unknown>,
  question?: string,
): void {
  const hasProductLookup = Boolean(
    toolArgs.descricao || toolArgs.codigo_barra || toolArgs.marca
    || toolArgs.order_by === "value_desc" || toolArgs.order_by === "volume_desc"
  ) || retailHasSkuIntent(question ?? "")
    || /\b(?:sku|ean|r[oó]tulos?|produtos?|vinhos?|c[oó]digo\s+de\s+barras|detalh(?:ar|e|amento))\b/i.test(question ?? "");
  const wantsMostExpensive = /\b(?:mais\s+caros?|ordene?\s+(?:por\s+)?pre[cç]o\s+(?:decrescente|maior))\b/i.test(question ?? "");
  const wantsCheapest = /\b(?:mais\s+baratos?|ordene?\s+(?:por\s+)?pre[cç]o\s+(?:crescente|menor))\b/i.test(question ?? "");
  const wantsVolume = retailHasExplicitVolume(question ?? "");
  const wantsRevenue = /\b(?:faturamento|receita|valor(?:\s+(?:de\s+)?vend(?:as|ido))?|revenue)\b/i.test(question ?? "");
  if (hasProductLookup && wantsMostExpensive) {
    toolArgs.order_by = "preco_desc";
  } else if (hasProductLookup && wantsCheapest) {
    toolArgs.order_by = "preco_asc";
  } else if (hasProductLookup && wantsVolume) {
    toolArgs.order_by = "volume_desc";
  } else if (hasProductLookup && retailHasSkuIntent(question ?? "") && !wantsRevenue) {
    toolArgs.order_by = "volume_desc";
  } else if (hasProductLookup) {
    toolArgs.order_by = "value_desc";
  }
}
