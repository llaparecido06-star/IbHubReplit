import { RetailRowQuery, type RetailRow } from "./retailRowQuery.js";
import { normalizeRetailAlcoholEdit } from "./marketAiRetailAlcohol.js";
import type { RetailComparisonPeriod, RetailComparisonSnapshot } from "./marketAiRetailMonthlyComparison.js";

export const RETAIL_MONTHLY_TABLE = "market_ai_brasil_retail_mensal";
export const RETAIL_YTD_TABLE = "market_ai_brasil_retail_ytd";
const MONTH_ALIASES = [
  ["JANEIRO","JANUARY","ENERO","JANVIER","GENNAIO"], ["FEVEREIRO","FEBRUARY","FEBRERO","FEVRIER","FEBBRAIO"],
  ["MARCO","MARCH","MARZO","MARS"], ["ABRIL","APRIL","AVRIL","APRILE"], ["MAIO","MAY","MAYO","MAI","MAGGIO"],
  ["JUNHO","JUNE","JUNIO","JUIN","GIUGNO"], ["JULHO","JULY","JULIO","JUILLET","LUGLIO"],
  ["AGOSTO","AUGUST","AOUT"], ["SETEMBRO","SEPTEMBER","SEPTIEMBRE","SEPTEMBRE","SETTEMBRE"],
  ["OUTUBRO","OCTOBER","OCTUBRE","OCTOBRE","OTTOBRE"], ["NOVEMBRO","NOVEMBER","NOVIEMBRE","NOVEMBRE"],
  ["DEZEMBRO","DECEMBER","DICIEMBRE","DECEMBRE","DICEMBRE"],
];
const normalize = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().trim().replace(/\s+/g, " ");
export function retailMonth(value: unknown): number {
  const text = normalize(value);
  return MONTH_ALIASES.findIndex(names => names.includes(text)) + 1
    || (/^(?:0?[1-9]|1[0-2])$/.test(text) ? Number(text) : 0);
}
export function monthlyNumber(value: unknown): number {
  const text = String(value ?? "").trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(text)) return NaN;
  return Number(text.replace(",", "."));
}
export type RetailPeriod = { year: number; month: number; labels: string[] };
import { isRetailLatestQuestion } from "./marketAiRetailHistory.js";
import { retailScopeEdit } from "./marketAiRetailEdits.js";
import { isRetailRemainingQuestion } from "./marketAiRetailPagination.js";

export type RetailYtdPeriod = { year: number; label: "JAN-NOV"; data: string };
export type RetailTemporalSelection = { source: "monthly" | "ytd" | "consolidated"; year?: number; month?: number; comparison: boolean; comparisonPeriods?: RetailComparisonPeriod[] };
/** Two explicit month/year observations, never a synthetic 24-month series. */
export function retailComparisonPeriods(question: string): RetailComparisonPeriod[] {
  const q = normalize(question);
  const tokens = [...q.matchAll(/\b(20\d{2})-(0?[1-9]|1[0-2])\b|\b(0?[1-9]|1[0-2])[/-](20\d{2})\b/g)]
    .map(m => ({ index: m.index!, year: Number(m[1] ?? m[4]), month: Number(m[2] ?? m[3]) }));
  const allNames = MONTH_ALIASES.flat().join("|");
  const named = [...q.matchAll(new RegExp(`\\b(${allNames})\\b(?:\\s+(?:DE\\s+)?(20\\d{2}))?`, "g"))];
  const sharedYear = named.map(m => Number(m[2])).find(Number.isFinite)
    ?? Number(q.match(/\b(?:ANO|YEAR|ANNEE|ANNO)\s+(20\d{2})\b/)?.[1]);
  for (const m of named) tokens.push({ index: m.index!, year: Number(m[2]) || sharedYear, month: retailMonth(m[1]) });
  const periods = tokens.sort((a, b) => a.index - b.index).map(({ year, month }) => ({ year, month }));
  if (periods.length !== 2 || periods.some(p => !Number.isInteger(p.year))
    || periods[0].year === periods[1].year && periods[0].month === periods[1].month) return [];
  return periods.sort((a, b) => a.year - b.year || a.month - b.month);
}
/** A period-only edit must reuse the frozen product/filter scope, not ask the
 * model to guess it again. Full questions with named products are not edits.
 */
export function isRetailLatestPriceRevision(question: string): boolean {
  const q = normalize(question).replace(/[.!?]+$/, "").trim();
  return /^(?:(?:O|E O|QUERO O|APENAS O|SOMENTE O)\s+)?(?:ULTIMO PRECO|PRECO MAIS RECENTE|PRECO ATUAL)$/.test(q)
    || /^(?:THE\s+)?(?:LATEST|LAST|CURRENT)\s+PRICE$/.test(q)
    || /^(?:EL\s+)?(?:ULTIMO PRECIO|PRECIO MAS RECIENTE|PRECIO ACTUAL)$/.test(q)
    || /^(?:LE\s+)?(?:DERNIER PRIX|PRIX LE PLUS RECENT|PRIX ACTUEL)$/.test(q)
    || /^(?:L[' ]?)?(?:ULTIMO PREZZO|PREZZO PIU RECENTE|PREZZO ATTUALE)$/.test(q);
}

export function selectRetailTemporalSource(question: string, previous?: unknown): RetailTemporalSelection {
  const q = normalize(normalizeRetailAlcoholEdit(question) ?? question);
  const consolidated = /\b(?:CONSOLIDAD[OA]|CONSOLIDATED|CONSOLIDE|CONSOLIDAT[OA]|BASE MAE|BASE MADRE|MOTHER BASE|24 (?:MESES|MONTHS|MOIS|MESI))\b/.test(q);
  const explicitYtd = /\b(?:YTD|YEAR TO DATE|ACUMULADO DO ANO|ACUMULADO JAN-NOV|ANO ATE HOJE|JANEIRO A NOVEMBRO|JAN(?:EIRO)?\s*[-/]\s*NOV(?:EMBRO)?)\b/.test(q);
  const monthCandidates = MONTH_ALIASES.flatMap((names,index) =>
    names.some(name => [...q.matchAll(new RegExp(`\\b${name}\\b`,"g"))].some(match =>
      !/\b(?:MARCA|BRAND|PRODUTOR|FABRICANTE|BODEGA|VINICOLA|SKU)\s*[:=]?\s*$/.test(q.slice(0,match.index))))
      ? [{month:index+1,names}] : []);
  const temporalComparison = /\b(?:MES A MES|ANO A ANO|COMPAR\w*|MONTH OVER MONTH|YEAR OVER YEAR|MESE SU MESE|ANNO SU ANNO)\b/.test(q);
  const namedMonths = monthCandidates.filter(({names}) => monthCandidates.length>1 && temporalComparison
    || names.some(name => new RegExp(`\\b${name}\\s+(?:DE\\s+)?20\\d{2}\\b`).test(q)
      || new RegExp(`\\b(?:EM|IN|EN|DURING|MES DE|MESE DI|MOIS DE|MONTH OF)\\s+${name}\\b`).test(q)
      || new RegExp(`^(?:(?:E|AND|Y|ET)\\s+)?${name}\\s*[?.!]*$`).test(q)));
  const month = namedMonths[0]?.month ?? 0;
  const numeric = q.match(/\b(0?[1-9]|1[0-2])[/-](20\d{2})\b/);
  const iso = q.match(/\b(20\d{2})-(0?[1-9]|1[0-2])\b/);
  // A bare year inside a product name/safra is not a monthly observation date.
  const monthYears = namedMonths.flatMap(({names}) => names.flatMap(name =>
    [...q.matchAll(new RegExp(`\\b${name}\\s+(?:DE\\s+)?(20\\d{2})\\b`,"g"))].map(m=>Number(m[1]))));
  const years = [...monthYears, ...[...q.matchAll(/\b(?:ANO(?: DE)?|YEAR|ANNEE|ANNO|EM|IN|EN|NEL)\s+(20\d{2})\b/g)].map(m=>Number(m[1]))];
  if (explicitYtd) years.push(...[...q.matchAll(/\b(?:YTD|YEAR TO DATE|ACUMULADO DO ANO|ACUMULADO JAN-NOV|ANO ATE HOJE|JAN(?:EIRO)?\s*[-/]\s*NOV(?:EMBRO)?|JANEIRO A NOVEMBRO)\s+(20\d{2})\b/g)].map(m => Number(m[1])));
  const previousPolicy = (previous as any)?.execution?.retail_data_policy;
  const explicitMonthly = /\b(?:MENSAL|MONTHLY|MENSUAL|MENSUEL|MENSILE)\b/.test(q);
  const edit = retailScopeEdit(question);
  const inherit = Boolean(edit && edit.kind !== "period")
    || isRetailRemainingQuestion(question) || /^(?:E\b|AND\b|Y\b|ET\b|AGORA\b|APENAS\b|SOMENTE\b|POR\b)|\bMESM[OA] (?:RECORTE|BASE|PERIODO)\b/.test(q);
  const explicitLatest = isRetailLatestQuestion(question)
    || isRetailLatestPriceRevision(question)
    || /\b(?:ATUAL|ATUAIS|ULTIMO MES|ULTIMA BASE|ULTIM[OA]S? PRECOS?|ULTIMO PRECIO|DERNIER PRIX|DERNIER MOIS|ULTIMO PREZZO|LAST PRICE|LAST MONTH|MAIS RECENTE|PRECOS NOVOS|LATEST|CURRENT|ACTUALES|ACTUEL|RECENT|ULTIMO MESE)\b/.test(q);
  const inherited = !consolidated && !explicitYtd && inherit && !explicitLatest && !month && !numeric && !iso && !years.length ? previousPolicy : null;
  const explicitComparisonPeriods = retailComparisonPeriods(question);
  const comparisonPeriods = explicitComparisonPeriods.length
    ? explicitComparisonPeriods : inherited?.comparison_periods ?? [];
  return {
    source: consolidated ? "consolidated" : explicitYtd || inherited?.preferred === "ytd" ? "ytd"
      : explicitLatest || explicitMonthly || month || numeric || iso || years.length ? "monthly"
      : inherited?.preferred === "monthly" ? "monthly"
        : inherited?.preferred === "consolidated" ? "consolidated" : "ytd",
    year: numeric ? Number(numeric[2]) : iso ? Number(iso[1]) : years[0]
      ?? inherited?.ytd_period?.year ?? inherited?.period?.year,
    month: numeric ? Number(numeric[1]) : iso ? Number(iso[2]) : month || inherited?.period?.month || undefined,
    comparison: /\b(?:MES A MES|ANO A ANO|EVOLUCAO|VARIACAO MENSAL|COMPAR\w*.*(?:MESES|ANOS)|MONTH OVER MONTH|YEAR OVER YEAR|EVOLUTION|MONTHLY CHANGE|MESE SU MESE|ANNO SU ANNO)\b/.test(q)
      || !consolidated && /\b(?:ULTIMOS?|LAST|DERNIERS?|ULTIMI) \d+ (?:MESES|MONTHS|MOIS|MESI)\b/.test(q)
      || new Set(years).size > 1 || namedMonths.length > 1 || comparisonPeriods.length === 2
      || /^(?:COMPARE|COMPARAR|COMPARATIVO)\s+20\d{2}\s+(?:E|VS|VERSUS|A)\s+20\d{2}\b/.test(q),
    ...(comparisonPeriods.length ? { comparisonPeriods } : {}),
  };
}

/** Normalize only the read model. Raw observations are never rewritten.
 * Millilitres are authoritative for unit conversion (375ml must not become .38L).
 */
export function normalizeMonthlyRetailRows(raw: RetailRow[], period: RetailPeriod): RetailRow[] {
  const seen = new Set<string>();
  return raw.map((row, index) => {
    if (Number(row.ANO) !== period.year || retailMonth(row["MÊS"]) !== period.month) throw new Error("period_mismatch");
    const ean = String(row["Código Barras SKU"] ?? "").trim();
    if (!/^\d{8,14}$/.test(ean) || seen.has(ean)) throw new Error("monthly_identity");
    seen.add(ean);
    const ml = monthlyNumber(row["TAM. EMBALAGEM (ML)"]), price = monthlyNumber(row["PREÇO"]);
    const bottles = monthlyNumber(row.GARRAFAS), litres = monthlyNumber(row.LITROS),
      c9l = monthlyNumber(row.CX9L), value = monthlyNumber(row.FATURAMENTO);
    if (![ml, price, bottles, litres, c9l, value].every(Number.isFinite) || ml <= 0 || price <= 0
      || Math.min(bottles, litres, c9l, value) < 0) throw new Error("monthly_numeric");
    return monthlyRetailReadRow(row, index);
  });
}
function monthlyRetailReadRow(row: RetailRow, index: number, source: "MENSAL" | "YTD" = "MENSAL"): RetailRow {
    const ean = String(row["Código Barras SKU"] ?? "").trim();
    const ml = monthlyNumber(row["TAM. EMBALAGEM (ML)"]), price = monthlyNumber(row["PREÇO"]);
    const bottles = monthlyNumber(row.GARRAFAS), litres = monthlyNumber(row.LITROS),
      c9l = monthlyNumber(row.CX9L), value = monthlyNumber(row.FATURAMENTO);
    const origin = normalize(row["NACIONAL / IMPORTADO"]);
    const color = normalize(row.TIPO);
    return {
      id: index + 1, FONTE: source, "CODIGO BARRA": ean,
      "DESCRICAO COMPLETA": row["Nome SKU"], MARCA: row["Marca SKU"], FABRICANTE: row.EMPRESA,
      CATEGORIA: row.CATEGORIA,
      TIPO: normalize(row.CATEGORIA) === "VINHO" && /^(?:BRANCO|TINTO|ROSE|OUTROS)$/.test(color)
        ? `VINHO ${color}` : row.TIPO,
      REGIAO: row.REGIAO, DOC: row.DOC, UVA: row.UVA, "TIPO ESPUMANTE": row["TIPO ESPUMANTE"],
      "FORMATO EMBALAGEM": row.FORMATO_EMBALAGEM,
      "NAC / IMP": origin === "NACIONAL" ? "Nacional" : origin === "IMPORTADO" ? "Importado" : row["NACIONAL / IMPORTADO"],
      "PAIS DE ORIGEM": row.ORIGEM,
      "FINO / MESA": row["FINO / MESA / SIDRA"], "SEG PRECO RETAIL": row["SEG PRECO RETAIL"],
      "TAM. EMBALAGEM": ml, "TAM. GARRAFA": ml / 1000,
      "PRECO RETAIL": price, "PRECO POR LITRO": price / (ml / 1000),
      GARRAFAS: bottles, "LITROS TOTAIS": litres, CX9L: c9l, "FATURAMENTO TOTAL": value,
    };
}
/** Validate and map the cumulative observation without changing source metrics.
 * A zero barcode remains visible in aggregates but is never a product identity.
 */
export function normalizeRetailYtdRows(raw: RetailRow[], period: RetailYtdPeriod): RetailRow[] {
  const seen = new Set<string>();
  return raw.map((row, index) => {
    if (Number(row.ANO) !== period.year || normalize(row["MÊS"]) !== period.label
      || String(row.DATA ?? "").trim() !== period.data) throw new Error("ytd_period_mismatch");
    const ean = String(row["Código Barras SKU"] ?? "").trim();
    if (!(ean === "0" || /^\d{8,14}$/.test(ean)) || seen.has(ean)) throw new Error("ytd_identity");
    seen.add(ean);
    const ml = monthlyNumber(row["TAM. EMBALAGEM (ML)"]), price = monthlyNumber(row["PREÇO"]);
    const bottles = monthlyNumber(row.GARRAFAS), litres = monthlyNumber(row.LITROS),
      c9l = monthlyNumber(row.CX9L), value = monthlyNumber(row.FATURAMENTO);
    if (![ml, price, bottles, litres, c9l, value].every(Number.isFinite) || ml <= 0 || price <= 0
      || Math.min(bottles, litres, c9l, value) < 0) throw new Error("ytd_numeric");
    return monthlyRetailReadRow(row, index, "YTD");
  });
}
const missing = (v: unknown) => ["", "-", "0", "OUTROS", "NAO INFORMADO", "NAO APLICADO"].includes(normalize(v));

/** Conservative metadata-only hydration. Any contradictory sibling, even from
 * another historical supplier, prevents enrichment. Never copy a numeric metric.
 */
export function complementMonthlyMetadata(monthly: RetailRow[], historical: RetailRow[]): number {
  let filled = 0;
  for (const row of monthly) {
    if (!["MARCA", "FABRICANTE", "DESCRICAO COMPLETA"].some(k => missing(row[k]))) continue;
    const siblings = historical.filter(old => String(old["CODIGO BARRA"]) === String(row["CODIGO BARRA"]));
    if (!siblings.length) continue;
    const fields = ["MARCA", "FABRICANTE", "DESCRICAO COMPLETA", "PAIS DE ORIGEM", "TAM. EMBALAGEM"];
    if (["MARCA", "FABRICANTE", "DESCRICAO COMPLETA"].every(k => missing(row[k]))) continue;
    const values = Object.fromEntries(fields.map(k => [k, [...new Set(siblings.map(r =>
      k === "TAM. EMBALAGEM" ? String(monthlyNumber(r[k])) : normalize(r[k])).filter(v => !missing(v)))]]));
    if (fields.some(k => values[k].length !== 1)) continue;
    if (!Number.isFinite(monthlyNumber(row["TAM. EMBALAGEM"]))) continue;
    if (fields.some(k => !missing(row[k]) && (k === "TAM. EMBALAGEM"
      ? String(monthlyNumber(row[k])) : normalize(row[k])) !== values[k][0])) continue;
    let changed = false;
    for (const k of ["MARCA", "FABRICANTE", "DESCRICAO COMPLETA"]) if (missing(row[k])) {
      row[k] = siblings.find(r => !missing(r[k]))![k]; changed = true;
    }
    if (changed) filled++;
  }
  return filled;
}

function withProvenance(result: string, note: string): string {
  // Preserve the existing exact empty-result suffix used to retain free scopes.
  if (noData(result)) return `${note}\n${result}`;
  const split = result.indexOf("\n");
  return split < 0 ? `${result}\n\n${note}` : `${result.slice(0, split)}\n${note}\n${result.slice(split + 1)}`;
}
function noData(result: string) {
  return /N[ÃA]O ENCONTRADO NA BASE|N[ÃA]O H[ÁA] DADOS|Nenhum registro/i.test(result)
    && !/(?:^\s*(?:\*\*)?\d+\.\s|R\$\s*\d)/m.test(result);
}
const attemptStatus = (result: string) => noData(result) ? "empty"
  : /FALHA NA CONSULTA/i.test(result) ? "unavailable" : "completed";
export type RetailTemporalAttempt = { block: number; source: string; year?: number; month?: number; status: string };

/** One request-owned selection and snapshot shared by all blocks. No hidden
 * provider calls, source writes, monetary changes or mutable global cache.
 */
export async function createRetailMonthlyContext(db: any, question: string, previous?: unknown) {
  const selection = selectRetailTemporalSource(question, previous);
  const controller = new AbortController(), signal = controller.signal;
  const timer = setTimeout(() => controller.abort(), 90_000); timer.unref();
  let period: RetailPeriod | null = null;
  let ytdPeriod: RetailYtdPeriod | null = null;
  let snapshot: Promise<{ rows: RetailRow[]; complement: number; metadataUnavailable: boolean }> | undefined;
  const read = async (q: any) => {
    signal.throwIfAborted();
    const result = await q.abortSignal(signal);
    if (result.error) throw new Error("monthly_unavailable");
    return (result.data ?? []) as RetailRow[];
  };
  try {
    if (selection.source === "monthly" && !selection.comparison) {
      let year = selection.year;
      if (!year) {
        const years = await read(db.from(RETAIL_MONTHLY_TABLE).select("ANO").order("ANO", { ascending: false }).limit(1));
        if (years.length) {
          year = Number(years[0].ANO);
          if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("monthly_period");
        }
      }
      if (year) {
        if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("monthly_period");
        const labels = new Set<string>();
        for (let offset = 0; ; offset += 1000) {
          if (offset >= 100_000) throw new Error("monthly_period_limit");
          const page = await read(db.from(RETAIL_MONTHLY_TABLE).select('"MÊS"').eq("ANO", year)
            .order("MÊS", { ascending: true }).range(offset, offset + 999));
          for (const row of page) {
            if (!retailMonth(row["MÊS"])) throw new Error("monthly_period");
            labels.add(String(row["MÊS"]));
          }
          if (page.length < 1000) break;
        }
        const month = selection.month ?? Math.max(0, ...[...labels].map(retailMonth));
        const actual = [...labels].filter(label => retailMonth(label) === month).sort();
        if (actual.length) period = { year, month, labels: actual };
      }
    }
    if (selection.source === "ytd" && !selection.comparison) {
      let year = selection.year;
      if (!year) {
        const years = await read(db.from(RETAIL_YTD_TABLE).select("ANO").order("ANO", { ascending: false }).limit(1));
        if (years.length) year = Number(years[0].ANO);
      }
      if (year) {
        if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("ytd_period");
        const labels = await read(db.from(RETAIL_YTD_TABLE).select('"MÊS","DATA"').eq("ANO", year)
          .order("MÊS", { ascending: true }).limit(10));
        const normalized = labels.map(row => ({ label: normalize(row["MÊS"]),
          data: String(row.DATA ?? "").trim() }));
        if (normalized.some(row => row.label !== "JAN-NOV" || !/^\d{4}-\d{2}-\d{2}$/.test(row.data))
          || new Set(normalized.map(row => row.data)).size > 1) throw new Error("ytd_period_mismatch");
        if (normalized.length) ytdPeriod = { year, label: "JAN-NOV", data: normalized[0].data };
      }
    }
  } catch (error) { clearTimeout(timer); throw error; }
  const fieldEdit = retailScopeEdit(question);
  const preserveMonthlyOnly = fieldEdit && fieldEdit.kind !== "period"
    && (previous as any)?.execution?.retail_data_policy?.fallback === "none";
  const policy = {
    preferred: selection.source, period: period ? { year: period.year, month: period.month } : null,
    requested_period: { year: selection.year ?? null, month: selection.month ?? null },
    primary_table: selection.source === "monthly" ? RETAIL_MONTHLY_TABLE
      : selection.source === "ytd" ? RETAIL_YTD_TABLE : "market_brasil_retail",
    ...(selection.source === "ytd" ? { ytd_period: ytdPeriod ? { year: ytdPeriod.year,
      label: ytdPeriod.label, data: ytdPeriod.data } : null } : {}),
    fallback: selection.source === "consolidated" || selection.source === "ytd"
      || isRetailLatestQuestion(question) || preserveMonthlyOnly
      ? "none" : "consolidated_on_empty_only",
    complement: "metadata_only_exact_identity",
    merge_periods: false, historical_period: "24_months_consolidated_no_monthly_detail",
    ...(selection.comparison && selection.source !== "ytd" ? { comparison_periods: selection.comparisonPeriods ?? [], fallback: "none",
      comparison: "matched_individual_bottle_prices", preferred: "monthly", primary_table: RETAIL_MONTHLY_TABLE } : {}),
  };
  const load = async () => {
    const raw: RetailRow[] = [];
    if (period) for (let offset = 0; ; offset += 1000) {
      if (offset >= 50_000) throw new Error("monthly_snapshot_limit");
      const page = await read(db.from(RETAIL_MONTHLY_TABLE).select("*").eq("ANO", period.year)
        .in("MÊS", period.labels).order("Código Barras SKU", { ascending: true }).range(offset, offset + 999));
      raw.push(...page); if (page.length < 1000) break;
    }
    const rows = period ? normalizeMonthlyRetailRows(raw, period) : [];
    const missingRows = rows.filter(row => ["MARCA", "FABRICANTE", "DESCRICAO COMPLETA"].some(k => missing(row[k])));
    const historical: RetailRow[] = [];
    let metadataUnavailable = false;
    try {
      for (let start = 0; start < missingRows.length; start += 100) {
        for (let offset = 0; ; offset += 1000) {
          if (offset >= 50_000) throw new Error("metadata_limit");
          const page = await read(db.from("market_brasil_retail").select("*")
            .in('"CODIGO BARRA"', missingRows.slice(start, start + 100).map(r => r["CODIGO BARRA"]))
            .order("id", { ascending: true }).range(offset, offset + 999));
          historical.push(...page); if (page.length < 1000) break;
        }
      }
    } catch { metadataUnavailable = true; }
    // Partial historical evidence must never be used to hydrate identity.
    const complement = metadataUnavailable ? 0 : complementMonthlyMetadata(rows, historical);
    return { rows, complement, metadataUnavailable };
  };
  const attempts: RetailTemporalAttempt[] = [];
  let comparisonPeriodsSnapshot: Promise<RetailPeriod[]> | undefined;
  const discoverComparisonPeriods = async (): Promise<RetailPeriod[]> => {
    const periods: RetailPeriod[] = [];
    const yearLabels = new Map<number, Set<string>>();
    for (const requested of selection.comparisonPeriods ?? []) {
      if (!yearLabels.has(requested.year)) {
        const labels = new Set<string>();
        for (let offset = 0; ; offset += 1000) {
          if (offset >= 100_000) throw new Error("monthly_period_limit");
          const page = await read(db.from(RETAIL_MONTHLY_TABLE).select('"MÊS"').eq("ANO", requested.year)
            .order("Código Barras SKU", { ascending: true }).range(offset, offset + 999));
          for (const row of page) labels.add(String(row["MÊS"]));
          if (page.length < 1000) break;
        }
        yearLabels.set(requested.year, labels);
      }
      periods.push({ ...requested, labels: [...yearLabels.get(requested.year)!]
        .filter(value => retailMonth(value) === requested.month).sort() });
    }
    return periods;
  };
  let comparisonSnapshot: Promise<RetailComparisonSnapshot[]> | undefined;
  const loadComparison = async () => {
    const snapshots: RetailComparisonSnapshot[] = [];
    const periods = await (comparisonPeriodsSnapshot ??= discoverComparisonPeriods());
    for (const requested of periods) {
      const rows: RetailRow[] = [];
      if (requested.labels.length) for (let offset = 0; ; offset += 1000) {
        if (offset >= 50_000) throw new Error("monthly_snapshot_limit");
        // Complete period evidence, never hidden behind product/brand filters.
        const page = await read(db.from(RETAIL_MONTHLY_TABLE).select("*").eq("ANO", requested.year)
          .in("MÊS", requested.labels)
          .order("Código Barras SKU", { ascending: true }).range(offset, offset + 999));
        for (const raw of page) {
          if (Number(raw.ANO) !== requested.year || retailMonth(raw["MÊS"]) !== requested.month) throw new Error("period_mismatch");
          let mapped: RetailRow;
          try { mapped = normalizeMonthlyRetailRows([raw], { ...requested, labels: [] })[0]; }
          catch {
            // Retain the physical metadata so bad prices cannot disappear from
            // coverage merely because the caller filtered by brand or region.
            mapped = monthlyRetailReadRow(raw, 0);
            mapped._comparisonInvalid = true;
          }
          rows.push({ ...mapped, _monthlyProvenance: raw.FONTE ?? RETAIL_MONTHLY_TABLE });
        }
        if (page.length < 1000) break;
      }
      snapshots.push({ period: {year:requested.year,month:requested.month}, rows });
    }
    return snapshots;
  };
  let catalogPreferredAbsent = false;
  return {
    policy, selection, period, ytdPeriod, attempts,
    comparisonCatalogPeriods: () => comparisonPeriodsSnapshot ??= discoverComparisonPeriods(),
    // A complete physical catalog may prove the named scope is absent before
    // the price read. Preserve empty-only fallback without applying a name
    // classified in the historical source to the monthly source.
    markCatalogPreferredAbsent() { catalogPreferredAbsent = true; },
    close() { clearTimeout(timer); },
    async execute(args: Record<string, any>, block: number, run: (args: any) => Promise<string>) {
    if (selection.comparison) {
      if (selection.source === "ytd") return "ℹ️ NÃO ENCONTRADO NA BASE. A fonte YTD representa um período acumulado JAN-NOV, não uma série mensal comparável. Consulte-a separadamente ou informe dois meses com dados mensais.";
        if (selection.source === "consolidated" || selection.comparisonPeriods?.length !== 2) {
          return "ℹ️ NÃO ENCONTRADO NA BASE. Informe dois meses com ano para comparar preços em séries mensais próprias (por exemplo, setembro e outubro de 2026). O consolidado de 24 meses não é uma série mensal.";
        }
        try {
          const snapshots = await (comparisonSnapshot ??= loadComparison());
          const result = await run({ ...args, _retailMonthlyComparison: snapshots });
          for (const snapshot of snapshots) attempts.push({ block, source: RETAIL_MONTHLY_TABLE,
            ...snapshot.period, status: attemptStatus(result) });
          return result;
        } catch {
          attempts.push({ block, source: RETAIL_MONTHLY_TABLE, status: "unavailable" });
          return "⚠️ FALHA NA CONSULTA. Não foi possível ler os dois meses completos; nenhum dado foi entregue e o consolidado não foi usado. Nenhum crédito será descontado.";
        }
      }
      if (selection.source === "consolidated") {
        const result = await run(args);
        attempts.push({ block, source: "market_brasil_retail", status: attemptStatus(result) });
        return withProvenance(result, "**Fonte: consolidado de 24 meses — referência histórica, não preço do mês atual.**");
      }
      if (selection.source === "ytd") {
        if (!ytdPeriod) {
          attempts.push({ block, source: RETAIL_YTD_TABLE, year: selection.year, status: "empty" });
          return "ℹ️ NÃO ENCONTRADO NA BASE. Não há uma fonte YTD JAN-NOV para o período solicitado; não substituí por dados mensais ou pelo consolidado.";
        }
        try {
          const raw: RetailRow[] = [];
          for (let offset = 0; ; offset += 1000) {
            if (offset >= 50_000) throw new Error("ytd_snapshot_limit");
            const page = await read(db.from(RETAIL_YTD_TABLE).select("*").eq("ANO", ytdPeriod.year)
              .eq("MÊS", ytdPeriod.label).eq("DATA", ytdPeriod.data)
              .order("Código Barras SKU", { ascending: true }).range(offset, offset + 999));
            raw.push(...page); if (page.length < 1000) break;
          }
          const rows = normalizeRetailYtdRows(raw, ytdPeriod);
          const result = rows.length ? await run({ ...args, _retailYtdRows: rows }) : "ℹ️ NÃO ENCONTRADO NA BASE.";
          attempts.push({ block, source: RETAIL_YTD_TABLE, year: ytdPeriod.year, status: attemptStatus(result) });
          return withProvenance(result, `**Fonte: Retail YTD · JAN-NOV/${ytdPeriod.year} (período acumulado). Sem combinação com outras bases.**`);
        } catch (error) {
          const quality = error instanceof Error && /^(?:ytd_identity|ytd_period_mismatch|ytd_numeric)$/.test(error.message);
          attempts.push({ block, source: RETAIL_YTD_TABLE, year: ytdPeriod.year,
            status: quality ? "quality_refusal" : "unavailable" });
          return "⚠️ FALHA NA CONSULTA. Não foi possível validar a fonte Retail YTD; não substituí por dados mensais ou pelo consolidado e nenhum crédito será descontado.";
        }
      }
      let data: Awaited<ReturnType<typeof load>>;
      try { data = await (snapshot ??= load()); }
      catch (error) {
        const quality = error instanceof Error && /^(?:monthly_identity|period_mismatch|monthly_numeric)$/.test(error.message);
        attempts.push({ block, source: RETAIL_MONTHLY_TABLE, status: quality ? "quality_refusal" : "unavailable" });
        return "⚠️ FALHA NA CONSULTA. Não foi possível validar a fonte mensal; o consolidado não foi usado para ocultar a falha. Nenhum crédito será descontado.";
      }
      const result = data.rows.length && !catalogPreferredAbsent
        ? await run({ ...args, _retailMonthlyRows: data.rows }) : "ℹ️ NÃO ENCONTRADO NA BASE.";
      const empty = noData(result);
      attempts.push({ block, source: RETAIL_MONTHLY_TABLE, year: period?.year, month: period?.month, status: attemptStatus(result) });
      const requested = selection.month && selection.year ? `${String(selection.month).padStart(2, "0")}/${selection.year}` : null;
      const monthLabel = period ? `${String(period.month).padStart(2, "0")}/${period.year}` : requested ?? "período solicitado";
      const latest = !selection.year && !selection.month ? " Última atualização disponível." : "";
      if (!empty) return withProvenance(result, `**Fonte: Retail mensal · ${monthLabel}.${latest}**${data.metadataUnavailable ? " Complementação cadastral indisponível; dados mensais preservados." : ""}`);
      if (isRetailLatestQuestion(question)) {
        return withProvenance(result, `**Fonte: Retail mensal · ${monthLabel}. Sem registros neste recorte; o consolidado de 24 meses não foi usado como substituto.**`);
      }
      const fallback = await run(args);
      attempts.push({ block, source: "market_brasil_retail", status: attemptStatus(fallback) });
      return withProvenance(fallback, `**Sem correspondência na fonte mensal (${monthLabel}). Fonte alternativa: consolidado de 24 meses — os preços abaixo são históricos, não preços atuais.**`);
    },
  };
}

export function retailReadQuery(db: any, args: Record<string, any>): any {
  return Array.isArray(args._retailYtdRows) ? new RetailRowQuery(args._retailYtdRows)
    : Array.isArray(args._retailMonthlyRows) ? new RetailRowQuery(args._retailMonthlyRows)
      : db.from("market_brasil_retail");
}
