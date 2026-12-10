// Formatação dos resultados das consultas e regras de exibição de números absolutos.
import { isToolDataResult, emptyResultMsg } from "./marketAiQueryBasics.js";
import { type ValidatedRankingIntent } from "./marketAiIntent.js";
import { PARETO_COLUMNS } from "./marketAiRouter.js";
import { normalizePaisOrigem } from "./marketAiGeoNormalization.js";

/**
 * Mirrors the Global SQL data-quality rule for the direct fallback. A small
 * set of source CX9L values carries three extra decimal places and yields an
 * impossible sub-US$1/C9L customs price.
 */
export function normalizeGlobalCx9l(fob: number, cx9l: number): number {
  if (!Number.isFinite(cx9l) || cx9l <= 0) return 0;
  if (Number.isFinite(fob) && fob > 0 && fob / cx9l < 1) return cx9l / 1000;
  return cx9l;
}

/** @internal exported for absolute-number guard contract tests. */
export function containsAbsoluteNumbers(text: string): boolean {
  if (!text) return false;
  // Only block values that clearly represent absolute totals, NOT unit prices.
  // Unit prices (US$ 45,67/C9L, R$ 120,00/garrafa) must pass through freely.
  // Absolute totals have 2+ thousands-separator groups (millions+).
  const patterns = [
    // Monetary values in the millions: US$ 1.234.567 but NOT US$ 45.67 or US$ 1.234
    /US\$\s*\d{1,3}(?:[.,]\d{3}){2,}/i,
    /USD\s*\d{1,3}(?:[.,]\d{3}){2,}/i,
    /R\$\s*\d{1,3}(?:[.,]\d{3}){2,}/i,
    /\bFOB\s+\d{1,3}(?:[.,]\d{3}){2,}/i,
    // Plain large numbers with two thousands separators: 1.234.567 or 1,234,567
    /\b\d{1,3}[.,]\d{3}[.,]\d{3}\b/,
    // Physical quantity expressions
    /\b\d+[\s]?mil\s+caixas?\b/i,
    /\b\d+[\s]?milhões?\s+de\s+litros?\b/i,
  ];
  return patterns.some(p => p.test(text));
}

/** Formats an authorized Global aggregate without exposing its exact total. */
export function formatCompactAbsolute(value: number): string {
  if (!Number.isFinite(value)) return "indisponível";
  const absolute = Math.abs(value);
  if (absolute < 1_000) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }

  const units = [
    { divisor: 1_000_000_000_000, suffix: "T" },
    { divisor: 1_000_000_000, suffix: "B" },
    { divisor: 1_000_000, suffix: "M" },
    { divisor: 1_000, suffix: "K" },
  ];
  let unit = units.find(candidate => absolute >= candidate.divisor) ?? units[units.length - 1];
  let scaled = value / unit.divisor;
  // Avoid returning 1000K/1000M after rounding at a unit boundary.
  const nextUnit = units[units.indexOf(unit) - 1];
  if (nextUnit && Math.abs(scaled) >= 999.5) {
    unit = nextUnit;
    scaled = value / unit.divisor;
  }
  const fractionDigits = Math.abs(scaled) < 10 ? 1 : 0;
  return `${scaled.toLocaleString("en-US", {
    maximumFractionDigits: fractionDigits,
  })}${unit.suffix}`;
}

/** Formats the two authorized Global totals in the only user-facing form allowed. */
export function formatGlobalAbsoluteTotals(fob: number, volume: number): string {
  return `• Valor FOB (resumido): US$ ${formatCompactAbsolute(fob)}\n` +
    `• Volume (resumido): ${formatCompactAbsolute(volume)} C9L`;
}

const ABSOLUTE_METRIC_DIMENSIONS = new Set([
  "pais_origem", "pais_destino", "pais_procedencia", "pais_base",
  "regiao", "doc", "continente", "tipo", "descricao_ncm",
  "segmento", "seg", "uva", "distribuicao", "tipo_espumantes",
  "formato_garrafa", "categoria_hts", "codigo_hts", "estado", "porto", "cor",
]);

/** Regions, countries and market categories may display totals returned by a tool. */
export function canDisplayAbsoluteMetricsForDimension(dimension: string | null | undefined): boolean {
  return Boolean(dimension && ABSOLUTE_METRIC_DIMENSIONS.has(dimension));
}

/** An absolute aggregate is permitted only when every constraining dimension is public. */
export function canDisplayAbsoluteMetricsForScope(
  dimension: string | null | undefined,
  filters: Array<{ dim?: string | null }> = [],
): boolean {
  return canDisplayAbsoluteMetricsForDimension(dimension)
    && filters.every(filter => canDisplayAbsoluteMetricsForDimension(filter.dim));
}

export function confidentialAbsoluteMetricsMsg(): string {
  return "⚠️ CONSULTA NÃO DISPONÍVEL. Totais absolutos, valores e volumes por empresas, marcas, rótulos, produtores ou distribuidores são confidenciais nesta base. Posso mostrar participação percentual ou uma dimensão de mercado permitida.";
}

/** Identifies each grounded result block when the query is scoped by distributor. */
export function formatBrasilImportsDistributorScope(toolArgs: Record<string, any>): string {
  const filters: Array<{ dim?: unknown; val?: unknown }> = Array.isArray(toolArgs.filters)
    ? toolArgs.filters
    : [];
  const legacyDim = String(toolArgs.filter_dim ?? toolArgs.p_filter1_dim ?? "");
  const legacyVal = String(toolArgs.filter_val ?? toolArgs.p_filter1_val ?? "");
  if (legacyDim && legacyVal) filters.push({ dim: legacyDim, val: legacyVal });
  const distributor = filters.find(filter =>
    /^(?:distribuidor|importador)$/i.test(String(filter.dim ?? "").trim())
    && String(filter.val ?? "").trim(),
  );
  return distributor
    ? `**Distribuidor consultado: ${String(distributor.val).trim()}**\n`
    : "";
}

/**
 * Multi-dimension temporal queries may have data for one dimension and none for
 * another. Label each series and avoid turning one empty dimension into the
 * false claim that the entire validated scope has no records.
 */
export function formatTemporalDimensionResults(
  results: Array<{ dimension: string; result: string }>,
): string[] {
  const hasAnyData = results.some(item => isToolDataResult(item.result));
  if (!hasAnyData) return [emptyResultMsg()];
  return results.map(({ dimension, result }) => {
    if (isToolDataResult(result)) return `## ${dimension}\n${result}`;
    return `## ${dimension}\nℹ️ Não há registros disponíveis para esta dimensão no recorte e nos períodos consultados. As demais dimensões apresentadas continuam válidas.`;
  });
}

export function formatAnnualRankingsUnderstanding(
  intent: ValidatedRankingIntent,
  dimensions: string[],
): string {
  const filterScope = intent.filters.length
    ? `, com ${intent.filters.map(filter => `${filter.dim} = ${filter.val}`).join("; ")}`
    : "";
  return `🔎 **Entendimento validado:** rankings anuais dos ${intent.top_n} maiores ${dimensions.join(" e ")}${filterScope}.`;
}

export function formatBrasilImportsScopeFilter(
  filter: { dim: string; val: string },
): string {
  const labels: Record<string, string> = {
    pais_origem: "país de origem",
    continente: "continente",
    regiao: "região",
    doc: "DOC",
    rotulo: "rótulo",
    produtor: "produtor",
    distribuidor: "distribuidor",
    tipo: "tipo",
    uva: "uva",
  };
  return `${labels[filter.dim] ?? filter.dim} = ${filter.val}`;
}

// As bases dedicadas usam a RPC de ranking para séries: uma chamada por ano ou
// por mês, preservando a mesma dimensão, filtros e escopo em cada ponto.
export function formatMarketTimeSeriesEntityName(
  entity: unknown,
  displayDimension: string,
): string {
  const rawName = String(entity ?? "").trim();
  if (rawName && !/^(?:-|null|n\/a|nao informado|não informado)$/i.test(rawName)) {
    return rawName;
  }
  return displayDimension === "doc"
    ? "SEM DOC INFORMADO"
    : `SEM ${displayDimension.toLocaleUpperCase("pt-BR")} INFORMADO`;
}

/** Never reveal the source-row totals used to order a named comparison. */
export function formatFourNamedWineShares(
  totals: Array<{ name: string; total: number }>,
  denominator: number,
  rankBy: "value" | "volume",
): { answer: string; blocks: string[] } {
  const rows = totals.map(row => ({
    ...row, share: Number.isFinite(row.total) ? row.total / denominator * 100 : NaN,
  }));
  const metricLabel = rankBy === "volume" ? "volume C9L" : "valor FOB";
  const blocks = rows.map(row =>
    row.total > 0 && Number.isFinite(row.share)
      ? `${row.name}: ${row.share.toFixed(1)}% de ${metricLabel} no recorte regional.`
      : emptyResultMsg()
  );
  const found = rows.filter(row => row.total > 0 && Number.isFinite(row.share))
    .sort((left, right) => right.total - left.total);
  if (!found.length) return { answer: emptyResultMsg(), blocks };
  const missing = rows.filter(row => !(row.total > 0 && Number.isFinite(row.share)));
  const answer = [
    `Ranking somente dos ${totals.length} rótulos informados — participação no ${metricLabel} dos vinhos de Bordeaux no recorte consultado (não são volumes ou valores absolutos):`,
    ...found.map((row, index) => `${index + 1}. ${row.name} — ${row.share.toFixed(1)}%`),
    ...(missing.length
      ? [`ℹ️ NÃO ENCONTRADO NA BASE para: ${missing.map(row => row.name).join(", ")}. A comparação parcial não será cobrada.`]
      : []),
  ].join("\n");
  return { answer, blocks };
}

/** @internal exported for formatter contract tests. */
export function formatDirectFirstMatchResult(result: string, dimension: string): string {
  const firstResult = result.split("\n").find(line => /^1\.\s+/.test(line.trim()));
  if (!firstResult) return result;
  const value = firstResult.trim().replace(/^1\.\s+/, "");
  return `**Principal ${dimension} no recorte:** ${value}`;
}

/**
 * Calculates growth from the exact source-row totals returned by the totals
 * RPC. Keeping this separate from formatting makes it difficult for a future
 * ranking path to accidentally use rounded share or average-price values.
 */
export function calculateExactGrowth(
  previous: { total_fob?: unknown; total_cx9l?: unknown },
  current: { total_fob?: unknown; total_cx9l?: unknown },
  metric: "value" | "volume",
): number | null {
  const previousValue = Number(metric === "volume" ? previous.total_cx9l : previous.total_fob);
  const currentValue = Number(metric === "volume" ? current.total_cx9l : current.total_fob);
  if (!Number.isFinite(previousValue) || !Number.isFinite(currentValue) || previousValue <= 0) return null;
  return (currentValue / previousValue - 1) * 100;
}

/** Formats the exact source-total growth line used by time-series answers. */
export function formatMarketEvolutionGrowthLine(
  previous: { total_fob?: unknown; total_cx9l?: unknown },
  current: { total_fob?: unknown; total_cx9l?: unknown },
  comparisonLabel: string,
): string | null {
  const valueGrowth = calculateExactGrowth(previous, current, "value");
  const volumeGrowth = calculateExactGrowth(previous, current, "volume");
  const growthParts = [
    valueGrowth != null ? `valor FOB ${valueGrowth >= 0 ? "+" : ""}${valueGrowth.toFixed(1)}%` : null,
    volumeGrowth != null ? `volume C9L ${volumeGrowth >= 0 ? "+" : ""}${volumeGrowth.toFixed(1)}%` : null,
  ].filter((part): part is string => Boolean(part));
  return growthParts.length
    ? `• ${comparisonLabel}: ${growthParts.join("; ")}`
    : null;
}

/** Percentage change between two already calculated annual average prices. */
export function calculatePriceEvolutionPercent(previousPrice: unknown, currentPrice: unknown): number | null {
  const previous = Number(previousPrice);
  const current = Number(currentPrice);
  if (!Number.isFinite(previous) || previous <= 0 || !Number.isFinite(current)) return null;
  return (current / previous - 1) * 100;
}

/** Formats one exact entity period without mixing it with market-share rankings. */
export function formatFocusedAggregatePeriod(input: {
  periodLabel: string;
  entity: string;
  fob: number;
  volume: number;
  averagePrice: number | null;
}): string {
  const averagePrice = input.averagePrice != null && Number.isFinite(input.averagePrice)
    ? `\n• Preço médio de ${input.entity}: US$ ${input.averagePrice.toFixed(1)}/C9L`
    : "";
  return `**${input.periodLabel}:**\n• Valor FOB de ${input.entity}: US$ ${formatCompactAbsolute(input.fob)}\n• Volume de ${input.entity}: ${formatCompactAbsolute(input.volume)} C9L${averagePrice}`;
}

export function exactTotalsUnavailableMsg(error: unknown): string {
  const detail = String((error as { message?: unknown } | null)?.message ?? error ?? "").trim();
  return `⚠️ CONSULTA NÃO DISPONÍVEL. O total absoluto exige a agregação direta dos registros de origem${
    detail ? ` (${detail})` : ""
  }. Não estime valor ou volume a partir de preço médio, share ou ranking.`;
}

export function formatAggregatesBlock(rows: any[]): string {
  // Expected shape: { tipo/type/descricao, preco_medio_usd, volume_c9l? }
  const lines: string[] = [];
  for (const r of rows.slice(0, 15)) {
    const tipo  = r.tipo ?? r.type ?? r.descricao ?? r.TIPO ?? r.TYPE ?? r.DESCRICAO_NCM ?? null;
    const preco = r.preco_medio_usd != null ? Number(r.preco_medio_usd) : null;
    const vol   = r.volume_c9l != null ? Number(r.volume_c9l) : null;
    if (!tipo || preco == null) continue;
    const volStr = vol != null ? ` | ${vol.toFixed(0)} C9L` : "";
    lines.push(`- ${tipo}: US$ ${preco.toFixed(2)}/C9L${volStr}`);
  }
  if (!lines.length) return "";
  return `**Preços médios por tipo (ponderado por volume):**\n${lines.join("\n")}`;
}

/** @internal exported for formatter contract tests. */
export function formatParetoResult(rows: any[], tableName: string, rankBy: unknown = "value"): string {
  const paretoCol = PARETO_COLUMNS[tableName];
  if (!paretoCol) return JSON.stringify(rows.slice(0, 15));
  const shareLabel = /^(?:volume|cx9l|vol)$/i.test(String(rankBy))
    ? "do volume (C9L)"
    : "do faturamento (valor FOB)";

  const lines = rows.slice(0, 20).map((r: any, i: number) => {
    const entity  = normalizePaisOrigem(String(r[paretoCol.entityCol] ?? r.entity ?? "?"));
    const share   = typeof r.share_pct === "number" ? `${r.share_pct.toFixed(1)}%` : (r.share ?? "");
    const price   = r.preco_medio_usd ? `US$ ${Number(r.preco_medio_usd).toFixed(2)}/C9L` : "";
    return `${i + 1}. ${entity}${share ? ` — ${share} ${shareLabel}` : ""}${price ? ` | ${price}` : ""}`;
  });

  return `**Participação ${shareLabel}:**\n**Denominador: total ${shareLabel} no recorte consultado.**\n${lines.join("\n")}`;
}

function formatBrasilImportsContinent(value: string): string {
  const key = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "");
  const labels: Record<string, string> = {
    AMERICADOSUL: "América do Sul",
    EU: "EU — Europa",
    EUROPA: "EU — Europa",
    AN: "AN — América do Norte",
    AMERICADONORTE: "América do Norte",
    AF: "AF — África",
    AFRICA: "África",
    OCEANIA: "OCEANIA — Oceania",
    OCENIA: "OCEANIA — Oceania",
    ASIA: "ASIA — Ásia",
  };
  return labels[key] ?? value;
}

export function formatGenericResult(
  rows: any[],
  dimension: string,
  rankBy: unknown = "value",
  options: { limit?: number; maxLimit?: number; showMoreLabelsHint?: boolean; offset?: number } = {},
): string {
  if (!rows.length) return emptyResultMsg();
  const isVolumeRanking = /^(?:volume|cx9l|vol)$/i.test(String(rankBy));
  const shareLabel = isVolumeRanking
    ? "do volume (C9L)"
    : "do faturamento (valor FOB)";
  let unlabeled = 0;
  const METRIC_KEYS = new Set(["rank", "share_pct", "avg_price_c9l", "preco_medio_usd", "volume_cx9l", "fob_usd", "total_fob", "total_cx9l", "pct_acumulado"]);

  // Purely-numeric strings (e.g. "180687") are customs registration codes
  // stored in MARCA RELATORIO when the brand name was not declared — discard them.
  const NUMERIC_CODE_RE = /^\d+$/;
  const INTERNAL_ROW_ID_RE = /^(?:ARGENTINA|BRASIL|CHILE|URUGUAI|COLOMBIA|EQUADOR|MEXICO|PANAMA|PERU|REPDOMINICANA)0*\d+$/i;
  const preferredEntityKeys: Record<string, string[]> = {
    pais_destino: ["País de Destino", "Pais de Destino", "DESTINATION", "DESTINO"],
    pais_origem: ["PAIS ORIGEM", "País de Origem", "Pais de Origem", "COUNTRY OF ORIGIN"],
    exportador: ["Exportador", "EXPORTER"],
    importador: ["IMPORTADOR", "Importador"],
  };
  const nameKeyOf = (row: any): string => {
    if ("entity" in row) return "entity";
    const preferred = preferredEntityKeys[dimension]?.find(key => key in row);
    if (preferred) return preferred;
    const keys = Object.keys(row);
    return keys.find(key => !METRIC_KEYS.has(key) && key !== "Identificador" && key !== "ID") ?? keys[0];
  };

  const validRows = rows.filter((r: any) => {
    const nameKey = nameKeyOf(r);
    const str = (r[nameKey] == null ? "" : String(r[nameKey])).trim();
    return !NUMERIC_CODE_RE.test(str) && !INTERNAL_ROW_ID_RE.test(str);
  });

  // If every row was a numeric code, signal that this dimension has no named data
  if (!validRows.length) {
    return emptyResultMsg();
  }

  const maxLimit = Math.min(Math.max(Number(options.maxLimit ?? 50), 1), 100);
  const limit = Math.min(Math.max(Number(options.limit) || 50, 1), maxLimit);
  const lines = validRows.slice(0, limit).map((r: any, i: number) => {
    // Nome da entidade: coluna "entity" quando existir; senão a primeira coluna
    // que não é métrica/rank (RPCs dedicadas retornam rank primeiro!).
    const nameKey = nameKeyOf(r);
    const raw   = r[nameKey];
    // Valores nulos/vazios/placeholder viram "Outros" — NUNCA deixar "?" ou
    // vazio, senão o modelo inventa nomes ("Região 1", "Região 2", …).
    const str = raw == null ? "" : String(raw).trim();
    const isBlank = !str || str === "-" || /^sem especifica/i.test(str) || str === "?";
    if (isBlank) unlabeled++;
    const main  = isBlank
      ? "Outros (sem especificação na base)"
      : dimension === "continente" ? formatBrasilImportsContinent(str) : str;
    const share = r.share_pct     != null ? `${Number(r.share_pct).toFixed(1)}%` : "";
    // Preço: campo direto → fallback calculado (FOB US$ ÷ C9L)
    const rawPrice = r.avg_price_c9l  != null ? Number(r.avg_price_c9l)  :
                     r.preco_medio_usd != null ? Number(r.preco_medio_usd) :
                     (r.fob_usd != null && r.volume_cx9l != null && Number(r.volume_cx9l) > 0)
                       ? Number(r.fob_usd) / Number(r.volume_cx9l)
                       : (r.total_fob != null && r.total_cx9l != null && Number(r.total_cx9l) > 0)
                         ? Number(r.total_fob) / Number(r.total_cx9l)
                         : null;
    const price  = rawPrice != null ? `US$ ${rawPrice.toFixed(2)}/C9L` : "";
    const labeledShare = share ? `${share} ${shareLabel}` : "";
    const extras = [labeledShare, price].filter(Boolean).join(" | ");
    return `${(options.offset ?? 0) + i + 1}. ${main}${extras ? ` — ${extras}` : ""}`;
  });
  const shown = Math.min(validRows.length, limit);
  // Se a maioria das linhas não tem nome, a dimensão não está preenchida na base
  if (unlabeled >= Math.ceil(shown / 2)) {
    return `⚠️ A dimensão "${dimension}" não está preenchida para metade ou mais dos registros retornados — os nomes reais não estão disponíveis. As posições sem nome aparecem como registros sem especificação; nenhum nome foi estimado.\n**Denominador: total ${shareLabel} no recorte consultado.**\n${lines.join("\n")}`;
  }
  const note = unlabeled > 0
    ? `\n(Posições "Outros" = registros sem especificação na base — não invente nomes para elas.)`
    : "";
  const moreLabelsHint = options.showMoreLabelsHint
    && dimension === "rotulo"
    && validRows.length >= limit
    ? "\n\nHá mais rótulos disponíveis neste recorte. Se quiser, peça para ver mais."
    : "";
  return `**${dimension} — participação ${shareLabel}:**\n**Denominador: total ${shareLabel} no recorte consultado.**\n${lines.join("\n")}${note}${moreLabelsHint}`;
}

// Returns true when every entity in an RPC result is a purely-numeric customs
// code (e.g. "180687") — meaning the brand name column has no real data.
function allNumericCodes(rows: any[]): boolean {
  if (!rows.length) return false;
  const NUMERIC_CODE_RE = /^\d+$/;
  const METRIC_KEYS = new Set(["rank", "share_pct", "avg_price_c9l", "preco_medio_usd", "volume_cx9l", "fob_usd", "total_fob", "total_cx9l", "pct_acumulado"]);
  return rows.every((r: any) => {
    const keys = Object.keys(r);
    const nameKey = "entity" in r ? "entity" : keys.find(k => !METRIC_KEYS.has(k)) ?? keys[0];
    const str = (r[nameKey] == null ? "" : String(r[nameKey])).trim();
    return NUMERIC_CODE_RE.test(str);
  });
}
