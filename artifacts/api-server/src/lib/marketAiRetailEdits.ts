import { applyRetailScopeConstraints, isRetailWineClassEdit } from "./marketAiRetailScope.js";
import { retailHistoryCalls } from "./marketAiRetailHistory.js";
import { isRetailAlcoholEdit, retailAlcoholBrandQuery } from "./marketAiRetailAlcohol.js";

type Call = Record<string, any>;
type Edit = { kind: "period" | "filter" | "limit" | "metric" | "group"; limit?: number; groupBy?: "marca" | "fabricante" };
const norm = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");

/** Only bounded, unambiguous field edits. A full question/new subject still
 * goes through interpretation; commercial names are never parsed as colors.
 */
export function retailScopeEdit(question: string): Edit | null {
  const q = norm(question);
  if (isRetailWineClassEdit(question)) return { kind: "filter" };
  if (isRetailAlcoholEdit(question)) return { kind: "filter" };
  const group = q.match(/^(?:(?:E|AGORA|QUAIS(?: SAO)?|AND|NOW|Y|AHORA|ET|MAINTENANT|ORA)\s+)?(?:(?:OS|AS|POR|BY|PAR|PER|THE|LOS|LAS|LES|I|LE)\s+)?(MARCAS?|BRANDS?|MARQUES?|MARCHI|FABRICANTES?|EMPRESAS?|MANUFACTURERS?|COMPANIES|FABRICANTS?|ENTREPRISES?|PRODUTTORI|AZIENDE)$/);
  if (group) return { kind: "group",
    groupBy: /^(?:MARCAS?|BRANDS?|MARQUES?|MARCHI)$/.test(group[1]) ? "marca" : "fabricante" };
  const limit = q.match(/^(?:TOP\s*|(?:MOSTRAR|EXIBIR|QUERO)\s+)?(\d{1,2})(?:\s+(?:NO\s+)?RANKING|\s+(?:RESULTADOS|ITENS|SKUS|PRODUTOS))?$/)
    ?? q.match(/^(?:RESULTADO:\s*)?RANKING(?:\s+POR\s+SEGMENTOS)?\s*[·:]?\s*(\d{1,2})$/);
  if (limit && Number(limit[1]) >= 1 && Number(limit[1]) <= 50) {
    return { kind: "limit", limit: Number(limit[1]) };
  }
  if (/^(?:O |NO |DO )?(?:ULTIMO MES|MES MAIS RECENTE|ULTIMA BASE(?: DE PRECOS)?|LATEST MONTH|LAST MONTH|ULTIMO MES DISPONIBLE|DERNIER MOIS|ULTIMO MESE)$/.test(q)
    || /^(?:CONSOLIDADO(?: DE)?(?: 24 MESES)?|(?:ULTIMOS )?24 MESES|24M|BASE MENSAL)$/.test(q)
    || /^(?:MES\s+)?(?:0?[1-9]|1[0-2])[/-]20\d{2}$/.test(q)
    || /^20\d{2}-(?:0?[1-9]|1[0-2])$/.test(q)) return { kind: "period" };
  if (/^(?:(?:E|AGORA|APENAS|SOMENTE|SO)\s+)?(?:(?:TIPO|COR)\s*:?\s*)?(?:BRANCOS?|TINTOS?|ROSES?)$/.test(q)
    || /^(?:(?:APENAS|SOMENTE)\s+)?(?:NACIONA(?:L|IS)|IMPORTADOS?)$/.test(q)
    || /^(?:CATEGORIA\s*:?\s*)?(?:VINHOS?|ESPUMANTES?|SIDRAS?|FILTRADOS?|FRISANTES?)$/.test(q)
    || /^(?:EMBALAGEM\s*:?\s*)?\d{2,4}\s*ML$/.test(q)
    || /^SEM (?:O )?FILTRO DE PRECO$/.test(q)) return { kind: "filter" };
  if (/^(?:E\s+)?(?:(?:AGORA|ORDENE?)\s+)?(?:EM|POR)\s+(?:VOLUME|FATURAMENTO|VALOR|QUANTIDADE)$/.test(q)) {
    return { kind: "metric" };
  }
  return null;
}

const stable = (value: any): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

/** Normalize redundant proposals BEFORE hashing a new plan. Never rewrite an
 * approved historical manifest. Equivalent top-N prefixes need one query only.
 */
export function deduplicateRetailCalls(calls: Call[]): Call[] {
  const unique = new Map<string, Call>();
  for (const original of calls) {
    const call = structuredClone(original);
    const ranking = ["search_retail_products", "get_retail_stats", "query_retail_stats"].includes(call.tool);
    const identity = { ...call };
    if (identity.tool === "query_retail_stats") identity.tool = "get_retail_stats";
    if (ranking) { delete identity.limit; delete identity.top_n; }
    const key = stable(identity);
    const existing = unique.get(key);
    if (!existing) unique.set(key, call);
    else if (ranking) {
      const countKey = call.tool === "search_retail_products" ? "limit" : "top_n";
      const fallback = call.tool === "search_retail_products" ? 20 : 15;
      existing[countKey] = Math.max(Number(existing[countKey]) || fallback, Number(call[countKey]) || fallback);
    }
  }
  return [...unique.values()];
}

export function materializeRetailEdit(
  question: string, previous: unknown, history: ReadonlyArray<{ role: string; content?: unknown }> = [],
): (Edit & { calls: Call[] }) | null {
  const edit = retailScopeEdit(question);
  if (!edit) return null;
  let calls = retailHistoryCalls(previous);
  if (edit.kind === "group"
    && retailScopeEdit(String((previous as { question?: unknown } | null)?.question ?? ""))?.kind === "group") {
    // A legacy group-only answer may have acquired extra filters. Recover only
    // when the original full intent is proven and every intervening user turn
    // is also a group change or a confirmation, never across another subject.
    for (const turn of [...history].reverse()) {
      if (turn.role !== "user" || typeof turn.content !== "string") continue;
      const canonical = retailAlcoholBrandQuery(turn.content);
      if (canonical) {
        applyRetailScopeConstraints(canonical, turn.content);
        calls = [canonical];
        break;
      }
      if (retailScopeEdit(turn.content)?.kind === "group"
        || /^(?:ALTERAR PESQUISA|CONFIRMAR E CONSULTAR(?: \(1 CREDITO\))?)$/.test(norm(turn.content))) continue;
      break;
    }
  }
  if (isRetailAlcoholEdit(question)) {
    const priorQuestion = (previous as { question?: unknown } | null)?.question;
    let rootQuestion = typeof priorQuestion === "string" ? priorQuestion : "";
    let canonical = retailAlcoholBrandQuery(rootQuestion);
    // Repair a legacy bad receipt only with evidence of the complete original
    // intent. Do not erase explicitly requested colors/countries/other filters.
    if (!canonical && isRetailAlcoholEdit(rootQuestion)) {
      for (const turn of [...history].reverse()) {
        if (turn.role !== "user" || typeof turn.content !== "string") continue;
        const candidate = retailAlcoholBrandQuery(turn.content);
        if (candidate) { canonical = candidate; rootQuestion = turn.content; break; }
        if (isRetailAlcoholEdit(turn.content) || /^ALTERAR PESQUISA$/.test(norm(turn.content))) continue;
        break; // Never cross an unrelated question to find an older root.
      }
    }
    if (canonical) {
      applyRetailScopeConstraints(canonical, rootQuestion);
      calls = [canonical]; // Also removes fabricated national/imported splits.
    }
  }
  if (!calls.length) return null;
  if (edit.kind === "group" && calls.some(call =>
    !["get_retail_stats", "query_retail_stats"].includes(call.tool)
    || (call.result_kind && call.result_kind !== "ranking"))) return null;
  // A pasted quantity label must agree with the existing output dimension.
  // Otherwise it is a new interpretation, not an implicit SKU→segment switch.
  if (edit.kind === "limit" && /\bPOR SEGMENTOS\b/.test(norm(question))
    && calls.some(call => call.group_by !== "segmento")) return null;
  for (const call of calls) {
    const previousClassScope = isRetailWineClassEdit(question) || isRetailAlcoholEdit(question) ? structuredClone(call) : null;
    // Only new turns lose pagination; frozen confirmations are never mutated.
    delete call.product_offset;
    if (edit.kind !== "period" && edit.kind !== "group") {
      applyRetailScopeConstraints(call, question.replace(/\b(tipo|cor)\s*:\s*/gi, "$1 "));
    }
    if (edit.groupBy) call.group_by = edit.groupBy;
    if (previousClassScope) {
      // A frozen named filter is not a fresh model guess of the word MESA.
      // A class-only edit must not remove it or a still-wine constraint.
      for (const key of ["marca", "fabricante", "descricao", "regiao", "doc", "uva", "vinho_tranquilo"]) {
        if (previousClassScope[key] !== undefined) call[key] = previousClassScope[key];
      }
    }
    if (edit.limit) {
      if (call.tool === "search_retail_products") { call.limit = edit.limit; delete call.top_n; }
      else { call.top_n = edit.limit; delete call.limit; }
    }
  }
  return { ...edit, calls: deduplicateRetailCalls(calls) };
}
