import { randomUUID } from "node:crypto";
import { createMarketAiExecutionPlan, type MarketAiExecutionPlan } from "./marketAiPaidTurn.js";
import { formatRetailScopeDetails, validateRetailScopeConstraints } from "./marketAiRetailScope.js";
import { formatRetailMonthlyComparisonScope } from "./marketAiRetailMonthlyComparison.js";

const tools = new Set(["get_retail_stats", "query_retail_stats", "search_retail_products",
  "query_retail_brand_price_stats", "query_retail_product_price_stats", "query_retail_monthly_prices"]);
export interface RetailConfirmation {
  kind: "retail_confirmation";
  turn_id: string;
  created_at: string;
  wallet: string | null;
  plan: MarketAiExecutionPlan;
}
export class RetailConfirmationNeeded extends Error {
  constructor(public readonly plan: MarketAiExecutionPlan) { super("retail_confirmation_needed"); }
}
export function newRetailConfirmation(plan: MarketAiExecutionPlan, wallet: string | null): RetailConfirmation {
  return { kind: "retail_confirmation", turn_id: randomUUID(), created_at: new Date().toISOString(), wallet, plan };
}
/** The atomic paid-turn RPC reads this shared binding, not the Retail UI envelope.
 * Both must refer to the same server-owned, frozen plan; never reinterpret it.
 */
export function retailCommitConfirmation(pending: RetailConfirmation) {
  return structuredClone({
    kind: pending.kind,
    table_name: pending.plan.table_name,
    turn_id: pending.turn_id,
    created_at: pending.created_at,
    plan_hash: pending.plan.plan_hash,
    execution: pending.plan.execution,
  });
}
export function parseRetailConfirmation(raw: unknown): RetailConfirmation | null {
  if (!raw || typeof raw !== "object") return null;
  const pending = raw as RetailConfirmation, plan = pending.plan;
  if (pending.kind !== "retail_confirmation" || !/^[0-9a-f-]{36}$/i.test(pending.turn_id ?? "")
    || !Number.isFinite(Date.parse(pending.created_at))
    || Date.now() - Date.parse(pending.created_at) > 30 * 60_000
    || Date.parse(pending.created_at) > Date.now() + 60_000
    || (pending.wallet !== null && typeof pending.wallet !== "string")
    || !plan || plan.mode !== "retail" || plan.table_name !== "market_brasil_retail"
    || typeof plan.question !== "string") return null;
  const execution = plan.execution as any, calls = execution?.tool_args;
  if (!Array.isArray(calls) || !calls.length || calls.length > 12
    || !Array.isArray(execution.required_blocks) || execution.required_blocks.length !== calls.length
    || new Set(execution.required_blocks).size !== calls.length
    || calls.some(call => !tools.has(call?.tool) || Object.keys(call).some(k => k.startsWith("_"))
      || validateRetailScopeConstraints(plan.question, call).length)) return null;
  const rebuilt = createMarketAiExecutionPlan({
    tableName: plan.table_name, mode: plan.mode, question: plan.question,
    filtros: plan.filters, intent: plan.intent, execution: plan.execution,
  });
  if (rebuilt.plan_hash !== plan.plan_hash || rebuilt.canonical_payload !== plan.canonical_payload) return null;
  return pending;
}
export function retailConfirmationPolicyMatches(pending: RetailConfirmation, policy: unknown): boolean {
  return createMarketAiExecutionPlan({ tableName: pending.plan.table_name, mode: "retail",
    question: pending.plan.question, filtros: pending.plan.filters, intent: pending.plan.intent,
    execution: { ...(pending.plan.execution as object), retail_data_policy: policy } }).plan_hash === pending.plan.plan_hash;
}
export function retailConfirmationAction(question: string): "confirm" | "revise" | "cancel" | null {
  const q = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
  if (/^(?:confirmar(?: e consultar| y consultar)?|confirm(?: and (?:search|consult))?|confirmer(?: et consulter)?|conferma(?: e consulta)?)(?: 1 (?:credito|credit))?$/.test(q)) return "confirm";
  if (/^(?:alterar pesquisa|corrigir|quero corrigir|editar pesquisa|modificar investigacion|change search|modifier la recherche|modifica ricerca)$/.test(q)) return "revise";
  if (/^(?:cancelar(?: pesquisa)?|cancel|annuler|annulla)$/.test(q)) return "cancel";
  return null;
}
export function formatRetailConfirmation(pending: RetailConfirmation, lang = "pt") {
  const translations: Record<string, string[]> = {
    pt: ["Entendimento validado — Brasil · Varejo", "Fonte/período", "consolidado de 24 meses, referência histórica",
      "base mensal", "último mês disponível, a validar", "Resultado", "Ordenação", "volume", "valor",
      "preço crescente", "preço decrescente", "Confirmar e consultar (1 crédito)", "Alterar pesquisa", "Cancelar",
      "1 crédito somente se houver entrega de dados.",
      "Filtros aplicados", "produtos/SKUs", "Ranking por"],
    en: ["Validated understanding — Brazil · Retail", "Source/period", "24-month consolidated historical reference",
      "monthly source", "latest available month, to validate", "Result", "Order", "volume", "value",
      "price ascending", "price descending", "Confirm and consult (1 credit)", "Change search", "Cancel",
      "1 credit only if data is delivered.",
      "Applied filters", "products/SKUs", "Ranking by"],
    es: ["Entendimiento validado — Brasil · Retail", "Fuente/período", "consolidado histórico de 24 meses",
      "base mensual", "último mes disponible, a validar", "Resultado", "Orden", "volumen", "valor",
      "precio ascendente", "precio descendente", "Confirmar y consultar (1 crédito)", "Modificar investigación", "Cancelar",
      "1 crédito solo si se entregan datos.",
      "Filtros aplicados", "productos/SKUs", "Ranking por"],
    fr: ["Interprétation validée — Brésil · Retail", "Source/période", "consolidé historique de 24 mois",
      "source mensuelle", "dernier mois disponible, à valider", "Résultat", "Ordre", "volume", "valeur",
      "prix croissant", "prix décroissant", "Confirmer et consulter (1 crédit)", "Modifier la recherche", "Annuler",
      "1 crédit uniquement si des données sont fournies.",
      "Filtres appliqués", "produits/SKUs", "Classement par"],
    it: ["Comprensione validata — Brasile · Retail", "Fonte/periodo", "consolidato storico di 24 mesi",
      "fonte mensile", "ultimo mese disponibile, da verificare", "Risultato", "Ordine", "volume", "valore",
      "prezzo crescente", "prezzo decrescente", "Conferma e consulta (1 credito)", "Modifica ricerca", "Annulla",
      "Nessun dato consultato né credito addebitato. Si paga solo se la ricerca restituisce dati.",
      "Filtri applicati", "prodotti/SKU", "Classifica per"],
  };
  const t = translations[lang.slice(0, 2)] ?? translations.pt;
  const execution = pending.plan.execution as any, policy = execution.retail_data_policy;
  const period = policy?.period;
  const requested = policy?.requested_period;
  const selected = period ?? (requested?.year && requested?.month ? requested : null);
  const comparisonPeriods = policy?.comparison_periods as Array<{ year: number; month: number }> | undefined;
  const source = comparisonPeriods?.length === 2
    ? `${t[3]} · ${comparisonPeriods.map(p => `${String(p.month).padStart(2, "0")}/${p.year}`).join(" → ")}`
    : policy?.preferred === "ytd"
    ? `YTD · JAN-NOV/${policy?.ytd_period?.year ?? policy?.requested_period?.year ?? "última disponível"}`
    : policy?.preferred === "monthly"
    ? `${t[3]} · ${selected ? `${String(selected.month).padStart(2, "0")}/${selected.year}` : t[4]}` : t[2];
  const dimension: Record<string, string> = { marca: "marcas", fabricante: "empresas", categoria: "categorias",
    tipo: "cores/tipos", pais_origem: "países", nac_imp: "origem nacional/importada", segmento: "segmentos",
    tam_garrafa: "tamanhos", fino_mesa: "classificações", regiao: "regiões", doc: "DOCs/denominações",
    uva: "uvas", tipo_espumante: "classificações de espumante", formato_embalagem: "formatos de embalagem" };
  const segmentNotes: Record<string, string> = {
    pt: "Segmentos são faixas de preço, não produtos. A quantidade é um limite máximo: serão mostradas apenas as faixas existentes no recorte.",
    en: "Segments are price bands, not products. The quantity is a maximum: only bands available in this scope will be shown.",
    es: "Los segmentos son franjas de precio, no productos. La cantidad es un máximo: solo se mostrarán las franjas existentes en este recorte.",
    fr: "Les segments sont des tranches de prix, pas des produits. La quantité est un maximum : seules les tranches présentes dans ce périmètre seront affichées.",
    it: "I segmenti sono fasce di prezzo, non prodotti. La quantità è un massimo: saranno mostrate solo le fasce presenti nel perimetro.",
  };
  const blocks = execution.tool_args.map((call: any, index: number) => {
    if (call.tool === "query_retail_monthly_prices") {
      const limit = Math.min(50, Math.max(1, Number(call.limit ?? call.top_n) || 15));
      return `Comparação de preços por produto e embalagem compatíveis, até ${limit} pares em ordem de código; sem inferir vendas.\n${formatRetailMonthlyComparisonScope(call)}`;
    }
    const ordering = call.order_by === "preco_asc" ? t[9] : call.order_by === "preco_desc" ? t[10]
      : call.order_by === "volume_desc" || call.rank_by === "volume" ? t[7] : t[8];
    const priceSummary = /price/.test(call.tool) || /price|preco/i.test(String(call.result_kind ?? ""));
    const priceLabels: Record<string, string> = { pt: "Resumo de preços", en: "Price summary",
      es: "Resumen de precios", fr: "Résumé des prix", it: "Riepilogo dei prezzi" };
    const subject = priceSummary ? (priceLabels[lang.slice(0, 2)] ?? priceLabels.pt) : call.tool === "search_retail_products" ? t[16]
      : `${t[17]} ${dimension[call.group_by] ?? call.group_by ?? "marcas"}`;
    const scope = formatRetailScopeDetails(call).trim().replace("Filtros aplicados", t[15]);
    const entities = [call.marca ? `marca: ${call.marca}` : "", call.fabricante ? `empresa: ${call.fabricante}` : "",
      call.codigo_barra ? `EAN: ${call.codigo_barra}` : "", call.product_offset ? `continuação: +${call.product_offset}` : ""].filter(Boolean);
    if (call.preco_min != null) entities.push(`preço ${call.preco_min_exclusivo ? ">" : "≥"} R$ ${Number(call.preco_min).toFixed(2).replace(".", ",")}`);
    if (call.preco_max != null) entities.push(`preço ${call.preco_max_exclusivo ? "<" : "≤"} R$ ${Number(call.preco_max).toFixed(2).replace(".", ",")}`);
    const limit = Math.min(Math.max(Number(call.limit ?? call.top_n) || (call.tool === "search_retail_products" ? 20 : 15), 1), 50);
    const segmentNote = call.group_by === "segmento" ? `\n${segmentNotes[lang.slice(0, 2)] ?? segmentNotes.pt}` : "";
    return `${execution.tool_args.length > 1 ? `${index + 1}. ` : ""}${t[5]}: ${subject}${priceSummary ? "" : ` · ${limit}\n${t[6]}: ${ordering}`}\n${scope}${entities.length ? `\n${entities.join("; ")}` : ""}${segmentNote}`;
  });
  const fallbackLabels: Record<string, string> = {
    pt: "Se não houver resultado mensal, será consultado o consolidado histórico, sem somar períodos.",
    en: "If no monthly result is found, the historical consolidated source will be queried, without combining periods.",
    es: "Si no hay resultado mensual, se consultará el consolidado histórico, sin sumar períodos.",
    fr: "Sans résultat mensuel, la source historique consolidée sera consultée, sans combiner les périodes.",
    it: "In assenza di risultati mensili, verrà consultato il consolidato storico, senza sommare i periodi.",
  };
  const fallback = policy?.fallback === "consolidated_on_empty_only" ? `\n${fallbackLabels[lang.slice(0, 2)] ?? fallbackLabels.pt}` : "";
  const calls = execution.tool_args as Array<Record<string, any>>;
  const priceQuestion = /pre[cç]o|price|precio|prix|prezzo/i.test(pending.plan.question)
    && !comparisonPeriods?.length
    && calls.every(call => call.tool === "search_retail_products" || /price/.test(call.tool))
    && !calls.some(call => ["preco_asc", "preco_desc"].includes(call.order_by))
    && !/\b(?:ranking|top|principais|rank|classement|classifica)\b/i.test(pending.plan.question);
  const friendly: Record<string, { title: string; result: string; credit: string }> = {
    pt: { title: "preço", result: "Vou buscar os preços dos produtos correspondentes, identificando separadamente cada rótulo e embalagem.", credit: "1 crédito somente se houver entrega de dados." },
    en: { title: "price", result: "I will find prices for matching products, identifying each label and package separately.", credit: "1 credit only if data is delivered." },
    es: { title: "precio", result: "Buscaré los precios de los productos correspondientes, identificando cada etiqueta y presentación por separado.", credit: "1 crédito solo si se entregan datos." },
    fr: { title: "prix", result: "Je rechercherai les prix des produits correspondants, en distinguant chaque référence et conditionnement.", credit: "1 crédit uniquement si des données sont fournies." },
    it: { title: "prezzo", result: "Cercherò i prezzi dei prodotti corrispondenti, distinguendo ogni etichetta e confezione.", credit: "1 credito solo se vengono forniti dati." },
  };
  const copy = friendly[lang.slice(0, 2)] ?? friendly.pt;
  const subject = calls.length === 1
    ? calls[0].descricao || calls[0].marca || calls[0].codigo_barra || calls[0].fabricante : null;
  const heading = priceQuestion
    ? `${t[0].split(" — ")[0]} — ${copy.title}${subject ? `: ${subject}` : ""}` : t[0];
  const details = priceQuestion
    ? `${copy.result}\n${blocks.map((block: string) => block.split("\n")
      .filter(line => !line.replace(/^\d+\.\s*/, "").startsWith(`${t[5]}:`)
        && !line.startsWith(`${t[6]}:`)).join("\n")).join("\n")}`.trim()
    : blocks.join("\n\n");
  // Commands stay structured for live clients. Pending-session metadata and
  // stable command fallbacks restore the same buttons in saved conversations.
  return { answer: `**${heading}**\n${t[1]}: ${source}${fallback}\n\n${details}\n\n${copy.credit}`,
    suggestions: [t[11], t[12], t[13]] };
}
