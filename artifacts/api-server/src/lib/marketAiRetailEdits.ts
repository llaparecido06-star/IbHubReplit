import { applyRetailScopeConstraints, isRetailWineClassEdit } from "./marketAiRetailScope.js";
import { retailHistoryCalls } from "./marketAiRetailHistory.js";
import { isRetailAlcoholEdit } from "./marketAiRetailAlcohol.js";

type Call = Record<string, any>;
type Edit = { kind: "period" | "filter" | "limit" | "metric"; limit?: number };
const norm = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().trim().replace(/\s+/g, " ").replace(/[.!?]+$/, "");

/** Only bounded, unambiguous field edits. A full question/new subject still
 * goes through interpretation; commercial names are never parsed as colors.
 */
export function retailScopeEdit(question: string): Edit | null {
  const q = norm(question);
  if (isRetailWineClassEdit(question)) return { kind: "filter" };
  if (isRetailAlcoholEdit(question)) return { kind: "filter" };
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

export function materializeRetailEdit(question: string, previous: unknown): (Edit & { calls: Call[] }) | null {
  const edit = retailScopeEdit(question);
  if (!edit) return null;
  const calls = retailHistoryCalls(previous);
  if (!calls.length) return null;
  // A pasted quantity label must agree with the existing output dimension.
  // Otherwise it is a new interpretation, not an implicit SKU→segment switch.
  if (edit.kind === "limit" && /\bPOR SEGMENTOS\b/.test(norm(question))
    && calls.some(call => call.group_by !== "segmento")) return null;
  for (const call of calls) {
    const previousClassScope = isRetailWineClassEdit(question) || isRetailAlcoholEdit(question) ? structuredClone(call) : null;
    // Only new turns lose pagination; frozen confirmations are never mutated.
    delete call.product_offset;
    if (edit.kind !== "period") {
      applyRetailScopeConstraints(call, question.replace(/\b(tipo|cor)\s*:\s*/gi, "$1 "));
    }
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
