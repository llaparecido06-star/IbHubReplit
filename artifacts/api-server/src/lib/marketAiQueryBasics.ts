// Peças comuns das consultas: filtros de período, colunas, escopo por DOC e mensagens padrão para o modelo.
import { stripAccents } from "./marketAiGeoNormalization.js";
import { logger } from "./logger.js";
import { PRODUCT_COLUMN } from "./marketAiRouter.js";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PeriodoConfig {
  label:       string;
  anoInicio:   number | null;
  anoFim:      number | null;
  mesMin:      number | null;
  mesMax:      number | null;
  comparar:    boolean;
  anoInicioB?: number | null;
  anoFimB?:    number | null;
  mesMinB?:    number | null;
  mesMaxB?:    number | null;
}

export interface SessionFiltros {
  produtos?:      string[];
  pais?:          string;
  direcao?:       string;
  periodo?:       string;
  periodoConfig?: PeriodoConfig | null;
  source?:        "brasil" | "global";
}

/** Explicit validated tool periods always override the broader session period. */
export function buildExactDenominationPeriod(
  filtros: SessionFiltros,
  scope?: { ano?: unknown; mes?: unknown; mes_fim?: unknown },
): { anoMin: number | null; anoMax: number | null; mesMin: number | null; mesMax: number | null } {
  const sessionPeriod = buildPeriodFilter(filtros);
  const year = Number(scope?.ano);
  const month = Number(scope?.mes);
  const monthEnd = Number(scope?.mes_fim);
  const hasYear = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const hasMonth = Number.isInteger(month) && month >= 1 && month <= 12;
  const hasMonthEnd = Number.isInteger(monthEnd) && monthEnd >= 1 && monthEnd <= 12;
  return {
    anoMin: hasYear ? year : sessionPeriod.anoMin ?? null,
    anoMax: hasYear ? year : sessionPeriod.anoMax ?? null,
    mesMin: hasMonth ? month : sessionPeriod.mesMin ?? null,
    mesMax: hasMonthEnd ? monthEnd : hasMonth ? month : sessionPeriod.mesMax ?? null,
  };
}

/** Build period filter for Supabase queries */
export function buildPeriodFilter(filtros: SessionFiltros): { anoMin?: number; anoMax?: number; mesMin?: number; mesMax?: number } {
  if (filtros.periodoConfig) {
    const pc = filtros.periodoConfig;
    return {
      anoMin: pc.anoInicio ?? undefined,
      anoMax: pc.anoFim ?? undefined,
      mesMin: pc.mesMin ?? undefined,
      mesMax: pc.mesMax ?? undefined,
    };
  }
  // Legacy periodo string: "1", "3", "5", "10" years
  if (filtros.periodo) {
    const anos = parseInt(filtros.periodo, 10);
    if (!isNaN(anos)) {
      const now = new Date();
      return { anoMin: now.getFullYear() - anos + 1 };
    }
  }
  return {};
}

export function brasilImportsMonthNumber(raw: unknown): number | null {
  const text = String(raw ?? "").toUpperCase();
  const numeric = text.match(/(?:^|\D)(1[0-2]|0?[1-9])(?:\D|$)/)?.[1];
  if (numeric) return Number(numeric);
  const byName: Record<string, number> = {
    JAN: 1, FEV: 2, FEB: 2, MAR: 3, ABR: 4, APR: 4, MAI: 5, MAY: 5,
    JUN: 6, JUL: 7, AGO: 8, AUG: 8, SET: 9, SEP: 9, OUT: 10, OCT: 10,
    NOV: 11, DEZ: 12, DEC: 12,
  };
  return Object.entries(byName).find(([token]) => new RegExp(`\\b${token}\\b`).test(text))?.[1] ?? null;
}

export function normalizeMarketRankByForRpc(
  rankBy: unknown,
  tableName: string,
): "fob" | "value" | "volume" {
  if (String(rankBy ?? "").toLowerCase() === "volume") return "volume";
  return tableName === "market_brasil_imports" ? "fob" : "value";
}

const BRASIL_IMPORTS_PRICE_SEGMENTS = [
  { prefix: "A", min: 0, max: 18.99 },
  { prefix: "B", min: 19, max: 24.99 },
  { prefix: "C", min: 25, max: 34.99 },
  { prefix: "D", min: 35, max: 49.99 },
  { prefix: "E", min: 50, max: 69.99 },
  { prefix: "F", min: 70, max: 99.99 },
  { prefix: "G", min: 100, max: 149.99 },
  { prefix: "H", min: 150, max: 199.99 },
  { prefix: "I", min: 200, max: Number.POSITIVE_INFINITY },
] as const;

/** Segments that can contain a requested exact FOB USD/C9L price range. */
export function getBrasilImportsPriceSegmentPrefixes(min: number, max: number): string[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return [];
  return BRASIL_IMPORTS_PRICE_SEGMENTS
    .filter(segment => max >= segment.min && min <= segment.max)
    .map(segment => segment.prefix);
}

export function isSplitChablisDoc(value: string): boolean {
  const normalized = stripAccents(value).toUpperCase().trim();
  return normalized === "CHABLIS" || normalized === "PETIT CHABLIS";
}

export function logicalBrasilImportsDoc(physicalDoc: string, description: string): string {
  const physical = physicalDoc.trim().toUpperCase();
  if (physical === "CHABLIS" && /\bPETIT\s+CHABLIS\b/i.test(description)) {
    return "PETIT CHABLIS";
  }
  return physical;
}

/** @deprecated Kept temporarily for server consumers compiled against pre-DOC names. */
export const logicalBrasilImportsSubregion = logicalBrasilImportsDoc;

/**
 * The source stores both Chablis appellations as DOC=CHABLIS. The
 * detailed customs description is therefore the authoritative discriminator
 * that lets the product answer separately for Chablis and Petit Chablis.
 */
export function applyBrasilImportsDocConstraint(query: any, dim: string, value: string, column: string): any {
  if (dim !== "doc" || !isSplitChablisDoc(value)) {
    return query.ilike(`"${column}"`, `%${value}%`);
  }
  if (stripAccents(value).toUpperCase().trim() === "PETIT CHABLIS") {
    return query
      .ilike(`"${column}"`, "%CHABLIS%")
      .ilike('"DESCRICAO DETALHADA DO PRODUTO"', "%PETIT CHABLIS%");
  }
  return query
    .ilike(`"${column}"`, "%CHABLIS%")
    .not('"DESCRICAO DETALHADA DO PRODUTO"', "ilike", "%PETIT CHABLIS%");
}

// Parser de número brasileiro ("9690,3" e "1.234,56") — mesma semântica da
// função SQL _retail_num da migração v147.
export function retailNum(v: unknown): number {
  const s = String(v ?? "").trim();
  if (!s || s === "-") return NaN;
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = parseFloat(norm);
  return isNaN(n) ? NaN : n;
}

// ── Mensagens padronizadas de falha/vazio para o modelo ───────────────────────
// Instruem explicitamente o modelo a NÃO inventar números quando não há dado.
export function toolFailureMsg(detail: string): string {
  logger.warn({ detail }, "marketAi: tool failure returned to model");
  return `⚠️ FALHA NA CONSULTA. Não foi possível consultar esse dado no momento. ` +
    `Nenhum número, percentual, ranking ou nome foi estimado, e nenhum crédito será descontado por esta tentativa. ` +
    `Você prefere tentar novamente ou reformular a pergunta?`;
}

export function emptyResultMsg(): string {
  return `ℹ️ NÃO ENCONTRADO NA BASE. Não há registros para o recorte solicitado; nenhum número ou nome foi estimado e nenhum crédito será descontado por esta tentativa. ` +
    `Você quer que eu procure opções semelhantes que realmente existam nesta base ou prefere reformular a pergunta?`;
}

export function brasilImportsQueryInconsistencyMsg(): string {
  return "⚠️ INCONSISTÊNCIA TÉCNICA NA CONSULTA. A fonte confirma registros para o país, distribuidor, dimensão e período solicitados, mas a consulta analítica não retornou esses dados. Nenhum número foi estimado e nenhum crédito será descontado por esta tentativa.";
}

export function unsupportedToolFilterMsg(dimensions: string[]): string {
  return `⚠️ FILTRO NÃO SUPORTADO. A consulta não foi executada porque a base não aceita: ${dimensions.join(", ")}. ` +
    `Peça ao usuário para escolher um filtro disponível. É PROIBIDO executar ou apresentar um ranking geral como alternativa.`;
}

// Returns true when a tool result contains real queryable data — not a failure
// or empty response. Used to decide whether to charge a credit.
export function isToolDataResult(result: string): boolean {
  if (result.startsWith("⚠️ FALHA NA CONSULTA")) return false;
  if (result.startsWith("⚠️ FILTRO NÃO SUPORTADO")) return false;
  if (result.startsWith("⚠️ CONSULTA NÃO DISPONÍVEL")) return false;
  if (result.startsWith("ℹ️ NÃO ENCONTRADO NA BASE")) return false;
  if (result.startsWith("Sem dados para os filtros")) return false;
  if (result === "Sem resultados.") return false;
  return true;
}

// ── Dimension → Column mapping ────────────────────────────────────────────────

export function mapDimToColumn(dim: string, tableName: string): string | null {
  const isBrasil = tableName === "market_brasil_imports";
  const MAP: Record<string, string> = {
    // Brasil Importação separates commercial brands from consumer labels.
    marca:          isBrasil ? "MARCA RELATORIO"       : "marca_completa",
    rotulo:         isBrasil ? "MARCA COMPLETA"        : "marca_completa",
    produtor:       isBrasil ? "MARCA RELATORIO"       : "marca_completa",
    tipo:           isBrasil ? "TIPO" : PRODUCT_COLUMN[tableName] ?? "tipo",
    descricao_ncm:   isBrasil ? "DESCRICAO_NCM"        : "tipo",
    pais_origem:    isBrasil ? "PAIS ORIGEM"           : "pais_de_origem",
    importador:     "IMPORTADOR",
    exportador:     "Exportador",
    distribuidor:   "PROVÁVEL DISTRIBUIDOR",
    distribuicao:   isBrasil ? "DISTRIBUIÇÃO"          : "DISTRIBUIÇÃO",
    segmento:       isBrasil ? "SEG PREÇO FOB / C9L"  : "SEGMENTO",
    seg:            "SEG",           // texto: low price / entry level / premium / super premium
    uva:            "UVA",           // só disponível em vinhos da América do Sul
    regiao:         "REGIAO",        // só disponível em vinhos da Europa
    doc:             "DOC",
    continente:     "CONTINENTE",
    tipo_espumantes:"TIPO ESPUMANTES",
    formato_garrafa:"LITRO / GF",
  };
  return MAP[dim] ?? null;
}
