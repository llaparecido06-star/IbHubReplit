import { explicitRetailCategory, retailBeverageCategory } from "./marketAiRetailCategories.js";
import { applyRetailNewDimensionConstraints, formatRetailNewScope, matchesRetailNewDimensions } from "./marketAiRetailDimensions.js";
import { isRetailAlcoholEdit, isRetailAlcoholFreeRequest, retailAlcoholFreeLabel, retailAlcoholQuestion, retailAlcoholBrandQuery } from "./marketAiRetailAlcohol.js";

type Args = Record<string, any>;
const norm = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

/** Physical wine classification is not a named brand/region/grape. Protect
 * explicitly named fields while masking only analytical classification spans.
 */
export function retailWineClassification(question: string): {
  kind?: "Vinho Fino" | "Vinho de Mesa"; catalogQuestion: string;
} {
  const q = norm(question);
  const kinds = new Set<"Vinho Fino" | "Vinho de Mesa">();
  const catalogQuestion = q.replace(/\bVINHOS?\s+(?:TRANQUILOS?\s+)?(?:(?:DE\s+)?MESA|FINOS?)\b/g,
    (match: string, offset: number) => {
      if (/\b(?:MARCA|FABRICANTE|EMPRESA|REGIAO|DOC|UVA|DESCRICAO)\s*(?::|=|DE|DA|DO)?\s*["“']?\s*$/.test(q.slice(0, offset))) return match;
      kinds.add(/\bMESA$/.test(match) ? "Vinho de Mesa" : "Vinho Fino");
      return "VINHO";
    });
  return { kind: kinds.size === 1 ? [...kinds][0] : undefined, catalogQuestion };
}

export function isRetailWineClassEdit(question: string): boolean {
  return /^VINHOS?\s+(?:TRANQUILOS?\s+)?(?:(?:DE\s+)?MESA|FINOS?)(?:\s+E\s+(?:UMA?\s+)?(?:CATEGORIA|CLASSIFICACAO))?[.!?]*$/.test(norm(question));
}

/** Physical Retail snapshots use both prefixed colors and color/style labels.
 * Never infer color from a product description (or from BORDO/OUTROS).
 */
export function retailWineColor(value: unknown): string | undefined {
  const text = norm(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return text.match(/^(?:(?:VINHO|ESPUMANTE|CHAMPAGNE|FRISANTE) )?(BRANCO|TINTO|ROSE|OUTROS)(?: (?:SECO|SUAVE|DEMI SEC|BRUT|EXTRA BRUT|BRUT NATURE|NATURE|MOSCATEL|SEM ALCOOL|SEM ESPECIFICACAO))?$/)?.[1];
}

export function matchesRetailType(value: unknown, requested: unknown): boolean {
  const color = retailWineColor(requested);
  return color ? retailWineColor(value) === color : Boolean(norm(requested)) && norm(value) === norm(requested);
}

/** Broad SQL candidate selection; the authoritative type check is row-level.
 * Rosé is checked locally so accent variants are not lost by PostgREST ilike.
 */
export function retailTypeQueryPattern(value: unknown): string | undefined {
  if (!value) return undefined;
  const color = retailWineColor(value);
  return color === "ROSE" ? undefined : color ? `%${color}%` : String(value);
}

function explicitRetailColors(question: string): string[] {
  const q = norm(question);
  // Require color syntax, not merely a color word anywhere in a wine query.
  // "Vinhos da empresa Castelo Branco" must retain its commercial meaning.
  const list = "(BRANCOS?|TINTOS?|ROSES?)(?:\\s*(?:,|E|OU)\\s*(?:BRANCOS?|TINTOS?|ROSES?))*";
  const phrases = [...q.matchAll(new RegExp(
    `\\b(?:VINHOS?|ESPUMANTES?|FRISANTES?|CHAMPAGNES?|COR|CORES|TIPOS?|MARCAS DE|ROTULOS DE|SKUS DE)(?:\\s+(?:FINOS?|TRANQUILOS?|NACIONA(?:L|IS)|IMPORTADOS?|BRASILEIROS?)){0,3}\\s+${list}`, "g",
  ))].map(match => match[0]);
  const short = q.match(new RegExp(
    `^(?:(?:QUAIS|QUAL)(?:\\s+(?:SAO|E))?\\s+)?(?:E\\s+)?(?:AGORA\\s+)?(?:(?:APENAS|SOMENTE|SO)\\s+)?(?:(?:OS|AS)\\s+)?${list}`,
  ));
  if (short) phrases.push(short[0]);
  return [...new Set(phrases.flatMap(phrase => [...phrase.matchAll(/\b(BRANCOS?|TINTOS?|ROSES?)\b/g)]
    .map(match => match[1].replace(/S$/, ""))))];
}
export function retailHasExplicitColor(question: string): boolean {
  return explicitRetailColors(question).length > 0
    || /\b(?:VINHOS?\s+OUTROS|(?:COR|TIPO)\s*[:=]?\s*(?:VINHO\s+)?OUTROS)\b/.test(norm(question));
}

function isRetailScopeContinuation(q: string): boolean {
  return /^(?:APENAS|SOMENTE|CONSIDER(?:AR|E)|EXCLU(?:IR|A)|REMOV(?:ER|A)|ACRESCENT(?:AR|E)|E\b|AGORA\b)/.test(q)
    || /\b(?:MESMO|NESSE|NESTE)\s+RECORTE\b/.test(q)
    || /\bNAO\s+(?:E|SAO)\s+(?:UM[A]?\s+)?VINHOS?\b/.test(q)
    || /^QUAIS (?:OS )?(?:ITENS|SKUS|PRODUTOS|ROTULOS)\??$/.test(q);
}
/** SKU inventory requests use volume unless the user explicitly chooses another metric. */
export function retailHasSkuIntent(question: string): boolean {
  return /\bSKUS?\b/.test(norm(question));
}
export const RETAIL_SCOPE_COLUMNS = '"CATEGORIA","DESCRICAO COMPLETA","MARCA","FABRICANTE","TIPO","PAIS DE ORIGEM","SEG PRECO RETAIL","TAM. EMBALAGEM","PRECO RETAIL","GARRAFAS","FINO / MESA","NAC / IMP","REGIAO","DOC","UVA","TIPO ESPUMANTE","FORMATO EMBALAGEM"';

/** Empty searches can refine scope without becoming paid turns. */
export function previousRetailScopePlan(filters: Args | null | undefined): unknown {
  const paidPlan = filters?._lastMarketAiExecutionPlan;
  const receipts = Array.isArray(filters?._marketAiValidationReceipts) ? filters._marketAiValidationReceipts : [];
  for (let index = receipts.length - 1; index >= 0; index--) {
    const receipt = receipts[index];
    if (receipt?.charged === true) return paidPlan;
    const plan = receipt?.retail_scope_plan;
    if (plan?.mode === "retail" && plan.table_name === "market_brasil_retail" && plan.plan_hash === receipt.plan_hash) return plan;
  }
  return paidPlan;
}

export function retailScopeNumber(value: unknown): number {
  let text = String(value ?? "").trim().replace(/\s*(?:ML|REAIS)\s*$/i, "").replace(/[.,]+$/, "");
  if (!text) return NaN;
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(?:\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  return Number(text);
}

/** Explicit bounds replace an inherited/model interval, never an approximation by letter. */
export function applyRetailScopeConstraints(args: Args, question: string): void {
  const q = norm(question);
  // A commercial designation is a description cut, never a price-band letter.
  const designation = /\bGRAN RESERVA\b/.test(q) || norm(args.segmento) === "GRAN RESERVA";
  if (designation) {
    if (!args.descricao || !norm(args.descricao).includes("GRAN RESERVA")) args.descricao = "Gran Reserva";
    if (norm(args.segmento) === "GRAN RESERVA") delete args.segmento;
  }
  const grouping = [
    ["MARCAS", "marca"], ["FABRICANTES", "fabricante"], ["CATEGORIAS", "categoria"],
    ["TIPOS", "tipo"], ["PAISES", "pais_origem"], ["SEGMENTOS", "segmento"],
  ].filter(([word]) => new RegExp(`\\b${word}\\b`).test(q));
  const products = /\b(?:SKUS|ROTULOS|PRODUTOS|ITENS)\b/.test(q);
  if (grouping.length === 1 && !products) {
    args.group_by = grouping[0][1];
    args.result_kind = "ranking";
  } else if (/\bPRECO\s+MEDIO\b/.test(q) && !/\b(?:RANKING|PRINCIPAIS|MAIORES)\b/.test(q)) {
    args.result_kind = "price";
  }
  const range = q.match(/\b(?:ENTRE|DE)\s*(?:R\$\s*)?([\d.,]+)\s*(?:REAIS?\s*)?(?:E|A|ATE|[-–—])\s*(?:R\$\s*)?([\d.,]+)/);
  const lower = q.match(/\b(A PARTIR DE|ACIMA DE|MAIS DE|MINIMO DE|DESDE)\s*(?:R\$\s*)?([\d.,]+)(?![\d.,])/);
  const upper = q.match(/\b(ATE|NO MAXIMO|ABAIXO DE|MENOS DE)\s*(?:R\$\s*)?([\d.,]+)(?![\d.,])/);
  const unitAfter = (match: RegExpMatchArray) => !match[0].includes("R$") && !/[.,]$/.test(match[2])
    && /^\s*(?:ML|LITROS?|MESES|ANOS|GARRAFAS|MARCAS|PRODUTOS|ROTULOS|SKUS)\b/.test(q.slice((match.index ?? 0) + match[0].length));
  const lo = range ? retailScopeNumber(range[1]) : lower && !unitAfter(lower) ? retailScopeNumber(lower[2]) : undefined;
  const hi = range ? retailScopeNumber(range[2]) : upper && !unitAfter(upper) ? retailScopeNumber(upper[2]) : undefined;
  if ((lo != null || hi != null) && (lo == null || Number.isFinite(lo)) && (hi == null || Number.isFinite(hi))
    && (lo == null || lo >= 0) && (hi == null || hi >= 0) && (lo == null || hi == null || lo <= hi)) {
    delete args.preco_min; delete args.preco_max; delete args.segmento;
    delete args.preco_min_exclusivo; delete args.preco_max_exclusivo;
    if (lo != null) args.preco_min = lo;
    if (hi != null) args.preco_max = hi;
    if (!range && lower && /ACIMA|MAIS/.test(lower[1])) args.preco_min_exclusivo = true;
    if (!range && upper && /ABAIXO|MENOS/.test(upper[1])) args.preco_max_exclusivo = true;
  } else {
    const segment = q.match(/\bSEG(?:MENTO)?\.?\s+([A-J])\b/);
    if (segment) {
      args.segmento = segment[1];
      delete args.preco_min; delete args.preco_max;
      delete args.preco_min_exclusivo; delete args.preco_max_exclusivo;
    }
  }
  const size = q.match(/\b(\d{2,4})\s*ML\b/);
  if (size) args.tam_garrafa = Number(size[1]);
  const classification = retailWineClassification(question);
  const fine = classification.kind === "Vinho Fino";
  const tableWine = classification.kind === "Vinho de Mesa";
  const still = /\b(?:VINHOS?\s+(?:FINOS?\s+)?TRANQUILOS?|TRANQUILOS?\s+FINOS?)\b/.test(q);
  const category = explicitRetailCategory(question);
  if (category) {
    args.categoria = category;
    delete args.vinho_tranquilo;
    if (!fine) delete args.fino_mesa;
    if (["SIDRA", "FILTRADO", "FRISANTE"].includes(category)
      && !explicitRetailColors(question).length) delete args.tipo;
  } else if (fine || tableWine || still || /\bAPENAS\s+VINHOS?\b/.test(q)) {
    args.categoria = "VINHO";
    if (still) args.vinho_tranquilo = true;
  }
  if (classification.kind) {
    args.fino_mesa = classification.kind;
    const aliases = tableWine ? ["MESA", "VINHO DE MESA", "MESA E CATEGORIA", "MESA E CLASSIFICACAO"]
      : ["FINO", "FINOS", "VINHO FINO"];
    for (const field of ["marca", "fabricante", "descricao", "regiao", "doc", "uva"]) {
      const value = norm(args[field]);
      if (aliases.includes(value) && !new RegExp(`\\b${value}\\b`).test(classification.catalogQuestion)) delete args[field];
    }
  }
  const colors = explicitRetailColors(question);
  if (colors.length === 1) {
    if (/\bVINHOS?\b/.test(q) && !category) args.categoria = "VINHO";
    else args.categoria ??= "VINHO";
    args.tipo = norm(args.categoria) === "VINHO" ? `VINHO ${colors[0]}` : colors[0];
    // Color is an independent TIPO filter. A model must not additionally demand
    // "BRANCO" in a style column whose monthly labels are BRUT / EXTRA-BRUT.
    if (/^(?:VINHO )?(?:BRANCO|TINTO|ROSE|OUTROS)$/.test(norm(args.tipo_espumante))
      && retailWineColor(args.tipo_espumante) === colors[0]) delete args.tipo_espumante;
  } else if (args.tipo && /^(?:VINHO )?(?:BRANCO|TINTO|ROSE|OUTROS)$/.test(norm(args.tipo))) {
    const color = retailWineColor(args.tipo);
    args.tipo = args.categoria && norm(args.categoria) !== "VINHO" ? color : `VINHO ${color}`;
  }
  const excluded = q.match(/(?:^|[,;])\s*(?:O\s+|A\s+)?([^,;!?]+?)\s+NAO\s+(?:E|SAO)\s+(?:UM[A]?\s+)?VINHOS?\b/);
  if (excluded) {
    args.exclude_entities = [...new Set([...(Array.isArray(args.exclude_entities) ? args.exclude_entities : []), excluded[1].trim()])];
  }
  const national = /\bNACIONA(?:L|IS)\b|\b(?:VINHOS?|ESPUMANTES?|FRISANTES?|CHAMPAGNES?)(?:\s+(?:BRANCOS?|TINTOS?|ROSES?|FINOS?|TRANQUILOS?)){0,3}\s+BRASILEIROS?\b/.test(q);
  const imported = /\bIMPORTADOS?\b/.test(q);
  if (national && !imported) args.nac_imp = "Nacional";
  if (imported && !national) args.nac_imp = "Importado";
  if (/\bSEM\s+(?:O\s+)?FILTRO\s+DE\s+PRECO\b/.test(q)) {
    delete args.preco_min; delete args.preco_max; delete args.segmento;
    delete args.preco_min_exclusivo; delete args.preco_max_exclusivo;
  }
  if (args.preco_min != null || args.preco_max != null) delete args.segmento;
  if (retailHasExplicitVolume(question)) {
    if (args.order_by != null) args.order_by = "volume_desc";
    else args.rank_by = "volume";
  } else if (/\b(?:FATURAMENTO|(?:POR|EM)\s+VALOR)\b/.test(q)) {
    if (args.order_by != null) args.order_by = "value_desc";
    else args.rank_by = "value";
  }
  const categoryBeforeDimensions = args.categoria;
  applyRetailNewDimensionConstraints(args, question);
  if (isRetailAlcoholFreeRequest(question)) {
    args.sem_alcool = true;
    // Alcohol content is not a color. A fresh analytical question cannot
    // acquire OUTROS (or another color) merely because the model guessed it.
    // Bounded edits/continuations retain an already validated color.
    if (!retailHasExplicitColor(question) && !isRetailAlcoholEdit(question) && !isRetailScopeContinuation(q)) {
      delete args.tipo;
      if (/^(?:VINHO )?(?:BRANCO|TINTO|ROSE|OUTROS)$/.test(norm(args.tipo_espumante))) delete args.tipo_espumante;
    }
    // ZERO ALCOOL (monthly) and BRANCO/TINTO/ROSE SEM ALCOOL
    // (consolidated) are one semantic constraint, not one literal style.
    if (retailAlcoholFreeLabel(args.tipo_espumante)) {
      delete args.tipo_espumante;
      if (!categoryBeforeDimensions && !explicitRetailCategory(question)) delete args.categoria;
    }
    const namedQuestion = norm(retailAlcoholQuestion(question).catalogQuestion);
    for (const field of ["marca", "fabricante", "descricao", "regiao", "doc", "uva"]) {
      if (retailAlcoholFreeLabel(args[field]) && !namedQuestion.includes(norm(args[field]))) delete args[field];
    }
    if (/\bVINHOS?\b/.test(q) && !explicitRetailCategory(question)) args.categoria = "VINHO";
  }
}

const scopeKeys = ["preco_min", "preco_max", "preco_min_exclusivo", "preco_max_exclusivo", "segmento",
  "categoria", "tipo", "vinho_tranquilo", "fino_mesa", "tam_garrafa", "pais_origem", "nac_imp", "marca", "fabricante", "descricao", "codigo_barra", "exclude_entities",
  "regiao", "doc", "uva", "tipo_espumante", "formato_embalagem", "sem_alcool"];
const checkedKeys = [...scopeKeys, "rank_by", "order_by", "group_by", "top_n", "limit", "result_kind"];

/** Pre-dispatch semantic check, independent of model claims or answer prose. */
export function validateRetailScopeConstraints(question: string, args: Args): string[] {
  // Check the WHOLE canonical scope, including absence of invented filters.
  // This also rejects legacy receipts carrying BRUT/Mesa/etc. on this question.
  const expected = retailAlcoholBrandQuery(question) ?? structuredClone(args);
  applyRetailScopeConstraints(expected, question);
  return checkedKeys.filter(key => JSON.stringify(expected[key]) !== JSON.stringify(args[key]))
    .map(key => `retail_scope_mismatch:${key}`);
}

/** Post-dispatch check: source/period metadata may vary; the requested cut cannot. */
export function validateRetailScopeExecution(planned: Args, executed: Args): string[] {
  return checkedKeys.filter(key => JSON.stringify(planned[key]) !== JSON.stringify(executed[key]))
    .map(key => `retail_execution_mismatch:${key}`);
}

/** Reuse only a prior Retail plan, only for an explicit continuation, and only its common scope. */
export function inheritRetailScope(name: string, proposed: Args, question: string, previous?: unknown): { name: string; args: Args; preserveOrder?: boolean } {
  const plan = previous as { mode?: string; table_name?: string; question?: string; execution?: { tool_args?: Args[] } } | undefined;
  const q = norm(question);
  const metricOnly = /^(?:E\s+)?(?:(?:AGORA|ORDENE?)\s+)?(?:EM|POR)\s+(?:VOLUME(?:\s+VENDIDO)?|FATURAMENTO|VALOR|QUANTIDADE|PRECO(?:\s+(?:CRESCENTE|DECRESCENTE))?)\s*[?.!]*$/.test(q);
  const continuation = isRetailScopeContinuation(q) || metricOnly;
  const reset = /\b(?:NOVA (?:PESQUISA|CONSULTA)|DO ZERO|SEM FILTROS)\b/.test(q);
  const calls = plan?.mode === "retail" && plan.table_name === "market_brasil_retail"
    ? (plan.execution?.tool_args ?? []).map(call => {
      const scope = structuredClone(call);
      // Old executions could omit explicit numeric/category constraints.
      // Recover them for this NEW turn, never rewrite the historical plan/hash.
      if (typeof plan.question === "string") applyRetailScopeConstraints(scope, plan.question);
      return scope;
    }) : [];
  const args = structuredClone(proposed);
  if (reset) {
    for (const key of scopeKeys) delete args[key];
  }
  if (!continuation || reset || !calls.length) {
    if (/^QUAIS (?:OS )?(?:ITENS|SKUS|PRODUTOS|ROTULOS)\??$/.test(q)) {
      name = "search_retail_products";
      delete args.group_by;
      args.order_by = "value_desc";
    }
    return { name, args };
  }
  for (const key of scopeKeys) {
    if (calls[0][key] !== undefined && calls.every(call => JSON.stringify(call[key]) === JSON.stringify(calls[0][key]))) {
      args[key] = structuredClone(calls[0][key]);
    }
  }
  if (metricOnly && calls.length === 1 && calls[0].tool === "search_retail_products") {
    name = "search_retail_products";
    delete args.group_by;
    if (calls[0].limit != null) args.limit = calls[0].limit;
    args.order_by = retailHasExplicitVolume(question) ? "volume_desc" : "value_desc";
  }
  const keepMetric = !retailHasExplicitVolume(question) && !/\b(?:FATURAMENTO|VALOR|MAIS CAROS?|MAIS BARATOS?)\b/.test(q);
  if (keepMetric && calls.length === 1) {
    for (const key of ["rank_by", "order_by", "top_n", "limit", "result_kind"]) {
      if (calls[0][key] !== undefined) args[key] = calls[0][key];
    }
  }
  if (/^QUAIS (?:OS )?(?:ITENS|SKUS|PRODUTOS|ROTULOS)\??$/.test(q)) {
    name = "search_retail_products";
    delete args.group_by;
    args.order_by = keepMetric && calls[0].rank_by === "volume" ? "volume_desc" : args.order_by ?? "value_desc";
  } else if (calls.length === 1 && /^(?:APENAS|SOMENTE|CONSIDER(?:AR|E))\b/.test(q)
    && ["get_retail_stats", "query_retail_stats", "search_retail_products"].includes(String(calls[0].tool))) {
    name = calls[0].tool === "query_retail_stats" ? "get_retail_stats" : String(calls[0].tool);
    if (calls[0].group_by) args.group_by = calls[0].group_by;
    if (calls[0].order_by) args.order_by = calls[0].order_by;
  }
  return { name, args, preserveOrder: keepMetric && Boolean(args.order_by) };
}

export function retailHasExplicitVolume(question: string): boolean {
  const text = norm(question).replace(/\bGARRAFAS?\s+(?:DE\s+)?\d+\s*ML\b/g, "")
    .replace(/\bGARRAFAS?\s+(?:PADRAO|PADRONIZAD[AO]|MAGNUM)\b/g, "");
  return /\b(?:VOLUME|GARRAFAS?|UNIDADES?|QUANTIDADE)\b/.test(text);
}

/** Apply the same row-level scope before aggregation, denominator calculation or SKU ranking. */
export function matchesRetailScope(row: Args, args: Args): boolean {
  if (args.sem_alcool === true && !retailAlcoholFreeLabel(row["TIPO ESPUMANTE"])) return false;
  if (!matchesRetailNewDimensions(row, args)) return false;
  // Source numbers follow the existing Retail SQL/parser semantics: a dot
  // alone is a decimal separator; only comma-bearing values remove thousands.
  const sourceNumber = (value: unknown) => {
    const text = String(value ?? "").trim().replace(/\s*ML$/i, "");
    return text ? Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text) : NaN;
  };
  const price = sourceNumber(row["PRECO RETAIL"]);
  if (args.preco_min != null && (!Number.isFinite(price) || (args.preco_min_exclusivo ? price <= Number(args.preco_min) : price < Number(args.preco_min)))) return false;
  if (args.preco_max != null && (!Number.isFinite(price) || (args.preco_max_exclusivo ? price >= Number(args.preco_max) : price > Number(args.preco_max)))) return false;
  if (args.tam_garrafa != null && sourceNumber(row["TAM. EMBALAGEM"]) !== Number(args.tam_garrafa)) return false;
  if (args.segmento) {
    const segment = norm(args.segmento).match(/^[A-J]\b/)?.[0];
    if (!segment || norm(row["SEG PRECO RETAIL"]).match(/^[A-J]\b/)?.[0] !== segment) return false;
  }
  const type = norm(row.TIPO);
  if (args.tipo && !matchesRetailType(type, args.tipo)) return false;
  const description = norm(row["DESCRICAO COMPLETA"]);
  const words = (value: unknown) => norm(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (args.descricao && !` ${words(description)} `.includes(` ${words(args.descricao)} `)) return false;
  const entityText = ` ${words(`${row.MARCA ?? ""} ${row["DESCRICAO COMPLETA"] ?? ""}`)} `;
  if (Array.isArray(args.exclude_entities) && args.exclude_entities.some((name: unknown) => words(name) && entityText.includes(` ${words(name)} `))) return false;
  const sparkling = /ESPUMANTE|FRISANTE/.test(`${norm(row.CATEGORIA)} ${type} ${description}`);
  if (args.categoria && retailBeverageCategory(row) !== norm(args.categoria)) return false;
  if (args.vinho_tranquilo && sparkling) return false;
  if (norm(args.categoria) === "VINHO") {
    const wine = norm(row.CATEGORIA) === "VINHO" || Boolean(retailWineColor(type)) || /^VINHO\b/.test(description);
    if (!wine || sparkling || /^(?:COQUETEL|LICOR|BEBIDA MISTA)\b/.test(description)) return false;
  }
  for (const [arg, column] of [["fino_mesa", "FINO / MESA"], ["nac_imp", "NAC / IMP"],
    ["pais_origem", "PAIS DE ORIGEM"], ["fabricante", "FABRICANTE"], ["marca", "MARCA"]] as const) {
    if (args[arg] && !norm(row[column]).includes(norm(args[arg]))) return false;
  }
  return true;
}

export function formatRetailScopeDetails(args: Args): string {
  const parts = [
    ...formatRetailNewScope(args),
    args.sem_alcool === true ? "sem álcool (classificação informada pela fonte)" : "",
    args.categoria ? `categoria: ${args.categoria}` : "",
    args.tipo ? `cor/tipo: ${args.tipo}` : "",
    args.nac_imp ? `origem comercial: ${args.nac_imp}` : "",
    args.pais_origem ? `origem: ${args.pais_origem}` : "",
    args.fino_mesa ? String(args.fino_mesa) : "",
    args.vinho_tranquilo ? "vinho tranquilo" : "",
    args.tam_garrafa ? `${args.tam_garrafa} ml` : "",
    args.segmento ? `segmento ${args.segmento}` : "",
    args.descricao ? `descrição contém: ${args.descricao}` : "",
    Array.isArray(args.exclude_entities) && args.exclude_entities.length ? `excluídos: ${args.exclude_entities.join(", ")}` : "",
  ].filter(Boolean);
  return parts.length ? `**Filtros aplicados: ${parts.join("; ")}.**\n` : "";
}
