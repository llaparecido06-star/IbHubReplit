// Consultas de preço e produto no varejo.
import { retailNum, toolFailureMsg, emptyResultMsg } from "./marketAiQueryBasics.js";
import { stripAccents } from "./marketAiGeoNormalization.js";
import { retailIdentityKey, queryIndependentRetailSources, type RetailSourceResult } from "./marketAiRetailSources.js";
import { assertRetailEanQuality, retailEanKey, retailQualityFailure, inspectRetailEanQuality, selectRetailRowsForProductList } from "./marketAiRetailQuality.js";
import { retailReadQuery } from "./marketAiRetailMonthly.js";
import { supabaseAdmin } from "./marketAiClients.js";
import { logger } from "./logger.js";
import { retailCategoryQueryPattern, retailBeverageCategory } from "./marketAiRetailCategories.js";
import { retailTypeQueryPattern, matchesRetailScope, formatRetailScopeDetails, RETAIL_SCOPE_COLUMNS } from "./marketAiRetailScope.js";
import { matchesRetailWineType, matchesRetailProductDescription, matchesRetailBrandName } from "./marketAiRetailQuestion.js";
import { retailProductDimensionDetails, retailStyleClassificationNote, RETAIL_NEW_DIMENSIONS, retailDimensionCoverage } from "./marketAiRetailDimensions.js";

/**
 * A fine imported wine priced at or below R$14.99 is a known source-data
 * anomaly. Exclude it before any Retail product, average, or ranking logic.
 */
export function isRetailUsablePriceRecord(row: Record<string, unknown>): boolean {
  const price = retailNum(row["PRECO RETAIL"]);
  const fineMesa = stripAccents(String(row["FINO / MESA"] ?? "")).trim().toUpperCase();
  const origin = stripAccents(String(row["NAC / IMP"] ?? "")).trim().toUpperCase();
  return !(fineMesa.includes("VINHO FINO") && origin.includes("IMPORTADO") && Number.isFinite(price) && price <= 14.99);
}

/** Values used as catch-all/no-data labels must never rank as a real entity. */
export function isRetailRankableEntity(value: unknown): boolean {
  const normalized = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  return !new Set([
    "", "-", "?", "N/A", "NA", "NAN", "NULL", "NONE", "NAO APLICADO",
    "OUTRO", "OUTROS", "OUTRA", "OUTRAS", "OUTRA MARCA", "OUTRAS MARCAS",
    "SEM MARCA", "SEM ESPECIFICACAO", "NAO INFORMADO",
    "OUTRO FABRICANTE", "OUTROS FABRICANTES", "SEM FABRICANTE", "FABRICANTE NAO INFORMADO",
  ]).has(normalized);
}

/**
 * Calculates weighted Retail averages from product rows. Retail prices must be
 * weighted by bottle count so a low-volume SKU cannot distort a brand's price.
 */
export function calculateRetailBrandAverages(
  rows: Array<Record<string, unknown>>,
  precoMin?: number,
  precoMax?: number,
): Array<{ marca: string; precoMedio: number }> {
  const groups = new Map<string, { receita: number; garrafas: number }>();
  for (const row of rows) {
    const marca = String(row["MARCA"] ?? "").trim();
    const preco = retailNum(row["PRECO RETAIL"]);
    const garrafas = retailNum(row["GARRAFAS"]);
    if (!isRetailUsablePriceRecord(row) || !isRetailRankableEntity(marca) || !Number.isFinite(preco) || preco <= 0 || !Number.isFinite(garrafas) || garrafas <= 0) continue;
    if (precoMin != null && preco < precoMin) continue;
    if (precoMax != null && preco > precoMax) continue;
    const group = groups.get(marca) ?? { receita: 0, garrafas: 0 };
    group.receita += preco * garrafas;
    group.garrafas += garrafas;
    groups.set(marca, group);
  }
  return [...groups.entries()]
    .map(([marca, group]) => ({ marca, precoMedio: group.receita / group.garrafas }))
    .sort((a, b) => b.precoMedio - a.precoMedio);
}

/** Calculates bottle-weighted averages for named Retail wine/product rows. */
export function calculateRetailProductAverages(
  rows: Array<Record<string, unknown>>,
  precoMin?: number,
  precoMax?: number,
): Array<{ produto: string; precoMedio: number }> {
  const groups = new Map<string, { receita: number; garrafas: number; produto: string }>();
  for (const row of rows) {
    const produto = String(row["DESCRICAO COMPLETA"] ?? "").trim();
    const preco = retailNum(row["PRECO RETAIL"]);
    const garrafas = retailNum(row["GARRAFAS"]);
    if (!isRetailUsablePriceRecord(row) || !isRetailRankableEntity(produto) || !Number.isFinite(preco) || preco <= 0 || !Number.isFinite(garrafas) || garrafas <= 0) continue;
    if (precoMin != null && preco < precoMin) continue;
    if (precoMax != null && preco > precoMax) continue;
    const key = retailIdentityKey(row, JSON.stringify([row["CODIGO BARRA"] ?? "", produto]));
    const group = groups.get(key) ?? { receita: 0, garrafas: 0, produto };
    group.receita += preco * garrafas;
    group.garrafas += garrafas;
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([, group]) => ({ produto: group.produto, precoMedio: group.receita / group.garrafas }))
    .sort((a, b) => b.precoMedio - a.precoMedio);
}

// Formata o código de segmento de preço retail para exibição legível.
// Ex.: "J - MAIOR DO QUE 300" → "Seg. J (>R$300)"
const SEG_PRICE_LABELS: Record<string, string> = {
  A: "Seg. A (≤R$18,99)",
  B: "Seg. B (R$19–R$24,99)",
  C: "Seg. C (R$25–R$34,99)",
  D: "Seg. D (R$35–R$49,99)",
  E: "Seg. E (R$50–R$64,99)",
  F: "Seg. F (R$65–R$74,99)",
  G: "Seg. G (R$75–R$99,99)",
  H: "Seg. H (R$100–R$149,99)",
  I: "Seg. I (R$150–R$299,99)",
  J: "Seg. J (>R$300)",
};

/** Definitions of Retail price segments are explanatory, not new data searches. */
export function explainRetailPriceSegment(question: string, lang = "pt"): string | null {
  const normalized = stripAccents(question).toLowerCase().trim();
  const asksForDefinition = /^(?:o que (?:e|sao|significa|quer dizer)|qual (?:e )?(?:o significado|a definicao)|como funciona|(?:me )?expli(?:que|car?)|what (?:is|are|does)|(?:please )?explain|how does|que (?:es|son|significa)|como funciona|explica|qu['’]?est[- ]ce que|que signifie|explique|cosa (?:e|significa)|che cos['’]?e|spiega)\b/.test(normalized);
  if (!asksForDefinition
    || !/\b(?:seg(?:mento|ment|menta(?:cao|cion|tion|zione))?\.?\s*[a-j]\b|seg(?:mentos?|ments?|menta(?:cao|cion|tion|zione))\b|faixas?\s+de\s+preco\b|price\s+(?:segment|segmentation|band)s?\b|tranches?\s+de\s+prix\b|fasce?\s+di\s+prezzo\b)/.test(normalized)
    || /\b(?:qual (?:o|e o) preco medio|quanto (?:custa|vale)|me mostre|mostre|liste|quais sao os vinhos|e (?:quanto|qual|quais|mostre|liste))\b/.test(normalized)) {
    return null;
  }
  const letter = normalized.match(/\bseg(?:mento|ment)?\.?\s*([a-j])\b/)?.[1]?.toUpperCase();
  const range = letter ? SEG_PRICE_LABELS[letter].replace(/^Seg\. [A-J] \((.+)\)$/, "$1") : null;
  const label: Record<string, string> = {
    pt: "segmentação de preço", en: "price segmentation", es: "segmentación de precios",
    fr: "segmentation par prix", it: "segmentazione per prezzo",
  };
  const definition: Record<string, string> = {
    pt: `A ${label.pt} agrupa os vinhos em faixas do preço de aquisição por garrafa pago pelo varejista — não do preço final ao consumidor.${letter ? ` “Seg. ${letter}” corresponde à faixa ${range} por garrafa.` : " Os segmentos vão de A (≤R$18,99) a J (>R$300)."} No ranking, “preço médio” é a média ponderada pelas garrafas da faixa; “% valor” é a participação no faturamento do recorte e “% vol” é a participação na quantidade de garrafas. As letras indicam faixas de preço, não qualidade. Nenhum dado foi consultado e nenhum crédito foi descontado.`,
    en: `${label.en} groups wines by the acquisition price per bottle paid by the retailer, not the final consumer price.${letter ? ` “Seg. ${letter}” means ${range} per bottle.` : " The bands run from A (≤R$18.99) to J (>R$300)."} In the ranking, “average price” is bottle-weighted within the band; “% value” is its share of revenue in the selected scope and “% vol” its share of bottles. The letters describe price bands, not quality. No data was queried or credit charged.`,
    es: `La ${label.es} agrupa los vinos por el precio de adquisición por botella pagado por el minorista, no por el precio final al consumidor.${letter ? ` “Seg. ${letter}” corresponde a ${range} por botella.` : " Los segmentos van de A (≤R$18,99) a J (>R$300)."} En el ranking, el “precio medio” se pondera por botellas; “% valor” es la participación en la facturación del recorte y “% vol” la participación en botellas. Las letras indican rangos de precio, no calidad. No se consultaron datos ni se descontaron créditos.`,
    fr: `La ${label.fr} regroupe les vins selon le prix d'achat par bouteille payé par le détaillant, et non le prix final payé par le consommateur.${letter ? ` « Seg. ${letter} » correspond à ${range} par bouteille.` : " Les segments vont de A (≤R$18,99) à J (>R$300)."} Dans le classement, le prix moyen est pondéré par le nombre de bouteilles ; « % valeur » représente la part du chiffre d'affaires et « % vol » la part des bouteilles dans le périmètre choisi. Les lettres désignent des tranches de prix, pas la qualité. Aucune donnée n'a été interrogée et aucun crédit n'a été décompté.`,
    it: `La ${label.it} raggruppa i vini in fasce in base al prezzo di acquisto per bottiglia pagato dal rivenditore, non al prezzo finale al consumatore.${letter ? ` “Seg. ${letter}” corrisponde a ${range} per bottiglia.` : " Le fasce vanno da A (≤R$18,99) a J (>R$300)."} Nella classifica, il prezzo medio è ponderato per bottiglie; “% valore” è la quota di fatturato nel perimetro scelto e “% vol” la quota di bottiglie. Le lettere indicano fasce di prezzo, non qualità. Non sono stati interrogati dati né addebitati crediti.`,
  };
  return definition[lang] ?? definition.pt;
}

function prettifySegmento(raw: string): string {
  if (!raw) return raw;
  const letter = raw.trim().charAt(0).toUpperCase();
  return SEG_PRICE_LABELS[letter] ?? raw;
}

/** Sorts Retail product rows without revealing the underlying bottle counts. */
export function sortRetailProductRows(
  rows: Array<Record<string, unknown>>,
  orderBy: unknown,
): Array<Record<string, unknown>> {
  if (orderBy !== "preco_asc" && orderBy !== "preco_desc" && orderBy !== "value_desc" && orderBy !== "volume_desc") {
    return [...rows];
  }
  return [...rows].sort((a, b) => {
    if (orderBy === "volume_desc") {
      const bottlesA = retailNum(a["GARRAFAS"]);
      const bottlesB = retailNum(b["GARRAFAS"]);
      if (Number.isFinite(bottlesA) && Number.isFinite(bottlesB) && bottlesA !== bottlesB) {
        return bottlesB - bottlesA;
      }
      if (Number.isFinite(bottlesA) !== Number.isFinite(bottlesB)) {
        return Number.isFinite(bottlesA) ? -1 : 1;
      }
      // Stable tie-breaker without turning a SKU detail into a high-price-first
      // result.
      return String(a["CODIGO BARRA"] ?? "").localeCompare(String(b["CODIGO BARRA"] ?? ""));
    }
    if (orderBy === "value_desc") {
      const valueA = retailNum(a["FATURAMENTO TOTAL"]);
      const valueB = retailNum(b["FATURAMENTO TOTAL"]);
      if (Number.isFinite(valueA) && Number.isFinite(valueB) && valueA !== valueB) {
        return valueB - valueA;
      }
      if (Number.isFinite(valueA) !== Number.isFinite(valueB)) {
        return Number.isFinite(valueA) ? -1 : 1;
      }
      return String(a["CODIGO BARRA"] ?? "").localeCompare(String(b["CODIGO BARRA"] ?? ""));
    }

    const asc = orderBy === "preco_asc";
    const priceA = retailNum(a["PRECO RETAIL"]);
    const priceB = retailNum(b["PRECO RETAIL"]);
    if (isNaN(priceA) && isNaN(priceB)) return 0;
    if (isNaN(priceA)) return 1;
    if (isNaN(priceB)) return -1;
    return asc ? priceA - priceB : priceB - priceA;
  });
}

/**
 * Retail can contain several records for the same EAN (for example, one per
 * collection period). SKU detail must consolidate those records before ranking
 * or displaying the price. The average price is weighted by the bottle signal
 * whenever that signal is available.
 */
export function aggregateRetailRowsByEan(
  rows: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  rows = assertRetailEanQuality(rows);
  const groups = new Map<string, {
    row: Record<string, unknown>;
    bottles: number;
    revenue: number;
    weightedPriceTotal: number;
    bottlesWithPrice: number;
    priceTotal: number;
    priceCount: number;
  }>();

  for (const row of rows) {
    if (!isRetailUsablePriceRecord(row)) continue;
    const rawEan = String(row["CODIGO BARRA"] ?? "").trim();
    const ean = rawEan.replace(/\.0+$/, "");
    if (!ean || ean === "-") continue;

    const bottles = retailNum(row["GARRAFAS"]);
    const price = retailNum(row["PRECO RETAIL"]);
    const revenue = retailNum(row["FATURAMENTO TOTAL"]);
    const key = retailIdentityKey(row, ean);
    const group = groups.get(key) ?? {
      row: { ...row, "CODIGO BARRA": ean },
      bottles: 0,
      revenue: 0,
      weightedPriceTotal: 0,
      bottlesWithPrice: 0,
      priceTotal: 0,
      priceCount: 0,
    };

    if (Number.isFinite(bottles) && bottles > 0) {
      group.bottles += bottles;
      if (Number.isFinite(price) && price > 0) {
        group.weightedPriceTotal += price * bottles;
        group.bottlesWithPrice += bottles;
      }
    }
    if (Number.isFinite(price) && price > 0) {
      group.priceTotal += price;
      group.priceCount += 1;
    }
    if (Number.isFinite(revenue) && revenue > 0) {
      group.revenue += revenue;
    }
    // Keep the row with the most useful product metadata as the display row.
    if (!group.row["DESCRICAO COMPLETA"] && row["DESCRICAO COMPLETA"]) {
      group.row = { ...row, "CODIGO BARRA": ean };
    }
    groups.set(key, group);
  }

  return [...groups.values()].map(group => {
    const averagePrice = group.bottlesWithPrice > 0
      ? group.weightedPriceTotal / group.bottlesWithPrice
      : group.priceCount > 0 ? group.priceTotal / group.priceCount : NaN;
    return {
      ...group.row,
      "CODIGO BARRA": String(group.row["CODIGO BARRA"] ?? ""),
      "GARRAFAS": group.bottles,
      "FATURAMENTO TOTAL": group.revenue,
      ...(Number.isFinite(averagePrice)
        ? { "PRECO RETAIL": averagePrice.toFixed(2).replace(".", ",") }
        : {}),
    };
  });
}

export function buildRetailResultTitle(args: any, kind: "products" | "ranking" = "ranking"): string {
  const range = args.preco_min != null || args.preco_max != null
    ? args.preco_min != null && args.preco_max != null
      ? ` · R$ ${Number(args.preco_min).toFixed(2).replace(".", ",")}–R$ ${Number(args.preco_max).toFixed(2).replace(".", ",")}`
      : args.preco_max != null
        ? ` · até R$ ${Number(args.preco_max).toFixed(2).replace(".", ",")}`
        : ` · a partir de R$ ${Number(args.preco_min).toFixed(2).replace(".", ",")}`
    : "";
  const origin = args.nac_imp === "Importado" ? " · importados"
    : args.nac_imp === "Nacional" ? " · nacionais" : " · todos";
  const category = args.categoria ? ` · categoria: ${String(args.categoria).toUpperCase()}` : "";
  const dimension: Record<string, string> = {
    marca: "marcas", fabricante: "fabricantes", categoria: "categorias",
    tipo: "tipos", pais_origem: "países de origem", nac_imp: "origem",
    segmento: "segmentos", tam_garrafa: "tamanhos de garrafa", fino_mesa: "classificações",
    regiao: "regiões", doc: "DOCs/denominações", uva: "uvas",
    tipo_espumante: "classificações de espumante", formato_embalagem: "formatos de embalagem",
  };
  const subject = kind === "products"
    ? "Produtos/rótulos de vinhos"
    : `Ranking retail por ${dimension[args.group_by] ?? args.group_by ?? "marcas"}`;
  const metric = args.order_by === "volume_desc" || args.rank_by === "volume" ? "volume"
    : args.order_by === "preco_asc" ? "preço crescente"
      : args.order_by === "preco_desc" ? "preço decrescente" : "valor";
  const scope = [
    args.pais_origem ? ` · origem: ${args.pais_origem}` : "",
    args.descricao ? ` · descrição: ${args.descricao}` : "",
  ].join("");
  return `**${subject}${range}${origin}${category}${scope} — ordenados por ${metric}**`;
}

/**
 * Retrieve complete EAN evidence BEFORE identity validation. A brand, country,
 * description or price filter must not hide a conflicting sibling observation.
 * This is read-only, paginated and bounded; truncation is never treated as proof.
 */
async function retailProductEvidence(selected: Array<Record<string, unknown>>, args: any, allowMissingDescriptions = false): Promise<{
  rows: Array<Record<string, unknown>>; error?: string; status?: "technical_failure" | "quality_refusal";
  excludedDescriptionEans?: string[];
  excludedIdentityEans?: string[];
  excludedQualityReason?: string;
  barcodeCoverage?: { candidate_rows: number; excluded_gtin14_rows: number; excluded_invalid_identity_rows?: number };
}> {
  // A GTIN-14 may identify a case, not a bottle. Product-list coverage may
  // exclude it, but never truncate it or admit its metrics under a 13-digit EAN.
  const excludedGtin14 = allowMissingDescriptions && !args._retailMonthlyRows && !args._retailYtdRows
    ? selected.filter(row => /^\d{14}$/.test(retailEanKey(row["CODIGO BARRA"]))) : [];
  const excludedInvalidIdentity = allowMissingDescriptions && args._retailYtdRows
    ? selected.filter(row => retailEanKey(row["CODIGO BARRA"]) === "0") : [];
  const excludedRows = new Set([...excludedGtin14, ...excludedInvalidIdentity]);
  const barcodeCoverage = { candidate_rows: selected.length, excluded_gtin14_rows: excludedGtin14.length,
    excluded_invalid_identity_rows: excludedInvalidIdentity.length };
  const candidates = selected.filter(row => !excludedRows.has(row));
  const keys = [...new Set(candidates.map(row => retailEanKey(row["CODIGO BARRA"])))];
  if (keys.some(key => (args._retailMonthlyRows || args._retailYtdRows
    ? !/^\d{8,14}$/.test(key) : !/^\d{8,13}$/.test(key)))) {
    return { rows: [], status: "quality_refusal", error: retailQualityFailure([{
      code: "invalid_ean", ean: null, fields: ["CODIGO BARRA"], rowCount: 1,
    }]), barcodeCoverage };
  }
  const evidence: Array<Record<string, unknown>> = [];
  const PAGE = 1000;
  const MAX_ROWS = 50_000;
  for (let start = 0; start < keys.length; start += 200) {
    const batch = keys.slice(start, start + 200);
    let offset = 0;
    while (true) {
      args._retailSignal.throwIfAborted();
      const { data, error } = await retailReadQuery(supabaseAdmin, args)
        .select("*").in('"CODIGO BARRA"', args._retailYtdRows ? batch : batch.map(Number))
        .eq('"FONTE"', args._retailSource).abortSignal(args._retailSignal)
        .order("id", { ascending: true }).range(offset, offset + PAGE - 1);
      if (error) return { rows: [], status: "technical_failure", error: toolFailureMsg("Falha ao validar identidade dos EANs Retail."), barcodeCoverage };
      const page = (data ?? []) as Array<Record<string, unknown>>;
      if (page.some(row => row.FONTE !== args._retailSource || !batch.includes(retailEanKey(row["CODIGO BARRA"])))) {
        return { rows: [], status: "quality_refusal", error: toolFailureMsg("Proveniência da evidência não confirmada."), barcodeCoverage };
      }
      evidence.push(...page);
      if (evidence.length >= MAX_ROWS) {
        return { rows: [], status: "quality_refusal", error: toolFailureMsg("Validação de EANs excedeu o limite seguro."), barcodeCoverage };
      }
      if (page.length < PAGE) break;
      offset += PAGE;
    }
  }
  const found = new Set(evidence.map(row => retailEanKey(row["CODIGO BARRA"])));
  if (keys.some(key => !found.has(key))) return {
    rows: [], status: "quality_refusal", error: toolFailureMsg("Evidência completa dos EANs Retail indisponível."), barcodeCoverage,
  };
  const quality = inspectRetailEanQuality(evidence);
  if (allowMissingDescriptions && quality.issues.length) {
    const available = selectRetailRowsForProductList(evidence, { allowIdentityExclusions: !args._retailMonthlyRows });
    if (!available.issues.length) {
      logger.warn({ summary: quality.summary, excludedCount: available.excludedDescriptionEans.length },
        "Retail product list omitted unconfirmed identities with explicit coverage warning");
      return { rows: available.rows, excludedDescriptionEans: available.excludedDescriptionEans,
        excludedIdentityEans: available.excludedIdentityEans, barcodeCoverage,
        excludedQualityReason: retailQualityFailure(quality.issues) };
    }
  }
  if (quality.issues.length) {
    logger.warn({ summary: quality.summary }, "Retail product identity validation refused consolidation");
    return { rows: [], status: "quality_refusal", error: retailQualityFailure(quality.issues), barcodeCoverage };
  }
  return { rows: quality.rows, barcodeCoverage };
}

export async function queryRetailProducts(args: any): Promise<string> {
  return queryIndependentRetailSources(args, queryRetailProductSource, emptyResultMsg(),
    rows => formatRetailProducts(rows, args));
}

async function queryRetailProductSource(args: any): Promise<RetailSourceResult> {
  // An EAN is an identifier, not free text. Never turn a malformed or
  // truncated code into a substring search: that can silently return a
  // different SKU and make the evidence look exact when it is not.
  if (args.codigo_barra != null) {
    const ean = String(args.codigo_barra).replace(/\D/g, "");
    if (!(args._retailMonthlyRows || args._retailYtdRows ? /^\d{8,14}$/ : /^\d{8,13}$/).test(ean)) {
      return { status: "quality_refusal", reason: toolFailureMsg("EAN/código de barras inválido ou truncado para a fonte selecionada.") };
    }
    args.codigo_barra = ean;
  }
  // A product/SKU detail can match several EANs. Faturamento is the default
  // ranking signal; volume is used only when the user explicitly requests it.
  // Absolute revenue and bottle counts remain internal.
  const buildQuery = () => {
    let q = retailReadQuery(supabaseAdmin, args)
      .select("*")
      .eq('"FONTE"', args._retailSource).abortSignal(args._retailSignal)
      .order("id", { ascending: true });

    // ── Filtros de texto ───────────────────────────────────────────────────
    if (args.descricao)    q = (q as any).ilike('"DESCRICAO COMPLETA"', `%${args.descricao}%`);
    if (args.marca)        q = (q as any).ilike('"MARCA"', `%${args.marca}%`);
    if (args.fabricante)   q = (q as any).ilike('"FABRICANTE"', `%${args.fabricante}%`);
    if (args.pais_origem)  q = (q as any).ilike('"PAIS DE ORIGEM"', `%${args.pais_origem}%`);
    if (args.segmento)     q = (q as any).ilike('"SEG PRECO RETAIL"', `%${args.segmento}%`);

    // ── Filtros de igualdade ───────────────────────────────────────────────
    if (retailCategoryQueryPattern(args.categoria)) q = (q as any).ilike('"CATEGORIA"', retailCategoryQueryPattern(args.categoria));
    if (retailTypeQueryPattern(args.tipo)) q = (q as any).ilike('"TIPO"', retailTypeQueryPattern(args.tipo));
    if (args.nac_imp)      q = (q as any).eq('"NAC / IMP"', args.nac_imp);
    if (args.tam_garrafa)  q = (q as any).eq('"TAM. EMBALAGEM"', String(args.tam_garrafa));
    if (args.fino_mesa)    q = (q as any).ilike('"FINO / MESA"', `%${args.fino_mesa}%`);

    // ── EAN / código de barras ─────────────────────────────────────────────
    if (args.codigo_barra) {
      const raw = String(args.codigo_barra).replace(/\D/g, "");
      const num = Number(raw);
      if (!isNaN(num) && raw.length >= 7) {
        q = (q as any).eq('"CODIGO BARRA"', args._retailYtdRows ? raw : num);
      } else if (raw.length > 0) {
        q = (q as any).filter('"CODIGO BARRA"::text', "ilike", `%${raw}%`);
      }
    }
    return q;
  };

  let rows: any[] = [];
  {
    // PRECO RETAIL is text in the source table. A partial first page can miss a
    // valid exact range, so scan stable pages before filtering in JavaScript.
    const PAGE = 1_000;
    const MAX_ROWS = 50_000;
    let offset = 0;
    while (offset < MAX_ROWS) {
      args._retailSignal.throwIfAborted();
      const { data, error } = await (buildQuery() as any).range(offset, offset + PAGE - 1);
      if (error) return { status: "technical_failure" };
      const page = (data ?? []) as any[];
      if (page.length === 0) break;
      rows.push(...page);
      offset += page.length;
      if (page.length < PAGE) break;
    }
    if (offset >= MAX_ROWS) {
      return { status: "quality_refusal", reason: toolFailureMsg("A busca de produtos excedeu o limite seguro de registros.") };
    }
  }
  if (rows.length === 0) return { status: "empty" };

  // Preserve exact row-level price and other scope constraints when selecting
  // candidates, but allow an incomplete description to be checked against its
  // own EAN before deciding whether that identity is displayable.
  rows = rows.filter(row => isRetailUsablePriceRecord(row)
    && matchesRetailScope(row, { ...args, descricao: undefined }));
  if (!rows.length) return { status: "empty" };
  const evidence = await retailProductEvidence(rows, args, true);
  const exclusionEvidence = {
    ...(evidence.excludedDescriptionEans?.length ? { excluded_description_eans: evidence.excludedDescriptionEans } : {}),
    ...(evidence.excludedIdentityEans?.length ? { excluded_identity_eans: evidence.excludedIdentityEans } : {}),
    ...(evidence.barcodeCoverage ? { barcode_coverage: evidence.barcodeCoverage } : {}),
  };
  if (evidence.error) return { status: evidence.status!, reason: evidence.error, ...exclusionEvidence };
  const emptyAfterEvidence = (): RetailSourceResult => evidence.excludedDescriptionEans?.length
    || evidence.excludedIdentityEans?.length || evidence.barcodeCoverage?.excluded_gtin14_rows
    || evidence.barcodeCoverage?.excluded_invalid_identity_rows
    ? { status: "quality_refusal", reason: evidence.excludedQualityReason
      ?? (evidence.barcodeCoverage?.excluded_invalid_identity_rows
        ? "⚠️ FALHA NA CONSULTA. QUALIDADE DA FONTE RETAIL: os registros encontrados não têm código de barras utilizável para confirmar os produtos. Nenhum produto foi confirmado e nenhum crédito será descontado."
        : "⚠️ FALHA NA CONSULTA. QUALIDADE DA FONTE RETAIL: só foram encontrados códigos de 14 dígitos sem validação da embalagem neste recorte. Nenhum produto foi confirmado e nenhum crédito será descontado."),
      ...exclusionEvidence }
    : { status: "empty" };
  rows = evidence.rows.filter(row => (!args.tipo || matchesRetailWineType(row.TIPO, args.tipo)));

  if (args.descricao) {
    rows = rows.filter((row: any) =>
      matchesRetailProductDescription(row["DESCRICAO COMPLETA"], args.descricao)
    );
    if (rows.length === 0) return emptyAfterEvidence();
  }

  rows = rows.filter((row: any) => isRetailUsablePriceRecord(row) && matchesRetailScope(row, args));
  if (rows.length === 0) return emptyAfterEvidence();

  if (args.codigo_barra) {
    const requestedEan = String(args.codigo_barra);
    const matchingEans = new Set(rows.map(row => String(row["CODIGO BARRA"] ?? "").replace(/\D/g, "")));
    if (!matchingEans.has(requestedEan)) {
      return { status: "quality_refusal", reason: toolFailureMsg("O EAN informado não foi encontrado exatamente na base.") };
    }
    if (matchingEans.size > 1) {
      return { status: "quality_refusal", reason: toolFailureMsg("O EAN informado corresponde a mais de um SKU; a evidência é ambígua.") };
    }
    rows = rows.filter(row => String(row["CODIGO BARRA"] ?? "").replace(/\D/g, "") === requestedEan);
  }

  // ── Filtro de preço (JS-side — colunas são texto no BD) ──────────────────
  if (args.preco_min != null || args.preco_max != null) {
    rows = rows.filter((r: any) => {
      const p = retailNum(r["PRECO RETAIL"]);
      if (isNaN(p)) return false;
      if (args.preco_min != null && p < Number(args.preco_min)) return false;
      if (args.preco_max != null && p > Number(args.preco_max)) return false;
      return true;
    });
    if (rows.length === 0) return emptyAfterEvidence();
  }

  // Product/SKU lookups are EAN-level results. Consolidate duplicate EAN rows
  // before sorting so one SKU is not repeated and its average is accurate.
  rows = aggregateRetailRowsByEan(rows) as any[];
  if (rows.length === 0) return { status: "empty" };
  return { status: "data", rows, ...exclusionEvidence };
}

function formatRetailProducts(rows: Array<Record<string, unknown>>, args: any): string {
  const orderBy = args.order_by ?? "value_desc";
  const limit = Math.min(Math.max(Number(args.limit ?? args.top_n) || 20, 1), 50);
  const offset = Math.max(0, Math.trunc(Number(args.product_offset) || 0));

  // ── Ordenação por preço ou relevância de vendas (JS-side) ─────────────────
  const totalValidated = rows.length;
  rows = sortRetailProductRows(rows, orderBy) as any[];
  rows = rows.slice(offset, offset + limit);
  if (!rows.length) return emptyResultMsg();

  const lines = rows.map((r: any, index: number) => {
    const price    = retailNum(r["PRECO RETAIL"]);
    const priceTxt = Number.isFinite(price) ? price.toFixed(2).replace(".", ",") : "N/A";
    const details = [
      `R$ ${priceTxt}`,
      r["TAM. EMBALAGEM"] ? `embalagem: ${r["TAM. EMBALAGEM"]} ml` : null,
      r.TIPO,
      r["FINO / MESA"],
      r["SEG PRECO RETAIL"] ? prettifySegmento(r["SEG PRECO RETAIL"]) : null,
      r["PAIS DE ORIGEM"],
      ...retailProductDimensionDetails(r),
      r["CODIGO BARRA"] ? `${["MENSAL", "YTD"].includes(r.FONTE) && ![8, 12, 13, 14].includes(String(r["CODIGO BARRA"]).length) ? "Código da fonte (comprimento não padrão)" : "EAN"} ${r["CODIGO BARRA"]}` : null,
    ].filter(Boolean);
    const brand = isRetailRankableEntity(r["MARCA"]) ? `${String(r["MARCA"]).trim()} — ` : "";
    return `**${offset + index + 1}. ${brand}${String(r["DESCRICAO COMPLETA"]).trim()}**\n${details.join(" · ")}`;
  });
  const orderNote = orderBy === "value_desc" ? " (maior faturamento primeiro)"
    : orderBy === "volume_desc" ? " (maior volume primeiro)"
    : orderBy === "preco_asc" ? " (mais baratos primeiro)"
      : orderBy === "preco_desc" ? " (mais caros primeiro)" : "";
  const capped = totalValidated > offset + rows.length
    ? `Exibindo ${offset ? `${offset + 1} a ` : ""}${offset + rows.length} de ${totalValidated} registros validados; a lista não é completa.\n`
    : offset ? `Exibindo ${offset + 1} a ${offset + rows.length} de ${totalValidated} registros validados; fim da lista.\n` : "";
  return `${buildRetailResultTitle(args, "products")} (${rows.length})${orderNote}:\n${capped}${formatRetailScopeDetails(args)}${retailStyleClassificationNote(args)}${lines.join("\n")}`;
}

export async function queryRetailBrandPriceStats(args: any): Promise<string> {
  const PAGE = 1000;
  const allRows: any[] = [];
  let offset = 0;
  while (true) {
    let q = retailReadQuery(supabaseAdmin, args)
      .select(RETAIL_SCOPE_COLUMNS)
      .ilike('"MARCA"', `%${String(args.marca).trim()}%`)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (retailCategoryQueryPattern(args.categoria)) q = (q as any).ilike('"CATEGORIA"', retailCategoryQueryPattern(args.categoria));
    if (args.pais_origem) q = (q as any).ilike('"PAIS DE ORIGEM"', `%${args.pais_origem}%`);
    if (args.nac_imp)     q = (q as any).eq('"NAC / IMP"', args.nac_imp);
    if (retailTypeQueryPattern(args.tipo)) q = (q as any).ilike('"TIPO"', retailTypeQueryPattern(args.tipo));
    if (args.fabricante)  q = (q as any).ilike('"FABRICANTE"', `%${args.fabricante}%`);
    if (args.fino_mesa)   q = (q as any).ilike('"FINO / MESA"', `%${args.fino_mesa}%`);
    if (args.tam_garrafa) q = (q as any).eq('"TAM. EMBALAGEM"', String(args.tam_garrafa));
    const { data: page, error } = await q;
    if (error) return toolFailureMsg(error.message);
    if (!page || (page as any[]).length === 0) break;
    allRows.push(...(page as any[]));
    if ((page as any[]).length < PAGE) break;
    offset += PAGE;
  }

  // PostgreSQL ILIKE is accent-sensitive unless the unaccent extension is
  // installed. If the fast SQL lookup missed, scan the stable source pages and
  // compare canonical word forms so accented and unaccented data stay linked.
  if (allRows.length === 0) {
    offset = 0;
    while (offset < 100_000) {
      let q = retailReadQuery(supabaseAdmin, args)
        .select(RETAIL_SCOPE_COLUMNS)
        .order("id", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (retailCategoryQueryPattern(args.categoria)) q = (q as any).ilike('"CATEGORIA"', retailCategoryQueryPattern(args.categoria));
      if (args.pais_origem) q = (q as any).ilike('"PAIS DE ORIGEM"', `%${args.pais_origem}%`);
      if (args.nac_imp)     q = (q as any).eq('"NAC / IMP"', args.nac_imp);
      if (retailTypeQueryPattern(args.tipo)) q = (q as any).ilike('"TIPO"', retailTypeQueryPattern(args.tipo));
      if (args.fabricante)  q = (q as any).ilike('"FABRICANTE"', `%${args.fabricante}%`);
      if (args.fino_mesa)   q = (q as any).ilike('"FINO / MESA"', `%${args.fino_mesa}%`);
      if (args.tam_garrafa) q = (q as any).eq('"TAM. EMBALAGEM"', String(args.tam_garrafa));
      const { data: page, error } = await q;
      if (error) return toolFailureMsg(error.message);
      const rows = (page ?? []) as any[];
      allRows.push(...rows.filter(row => matchesRetailBrandName(row["MARCA"], args.marca)));
      if (rows.length < PAGE) break;
      offset += PAGE;
    }
    if (offset >= 100_000) {
      return toolFailureMsg("A busca de marcas por preço excedeu o limite seguro de registros.");
    }
  }

  const exactBrandRows = allRows.filter(row => matchesRetailBrandName(row["MARCA"], args.marca) && matchesRetailScope(row, args));
  const averages = calculateRetailBrandAverages(
    exactBrandRows,
    args.preco_min != null ? Number(args.preco_min) : undefined,
    args.preco_max != null ? Number(args.preco_max) : undefined,
  );
  if (averages.length === 0) return emptyResultMsg();
  const topN = Math.min(Math.max(Number(args.top_n) || 15, 1), 50);
  const lines = averages.slice(0, topN).map((row, index) =>
    `${index + 1}. ${row.marca} — preço médio R$ ${row.precoMedio.toFixed(2)}`
  );
  return `**Preço médio retail por marca:**\n${formatRetailScopeDetails(args)}${retailStyleClassificationNote(args)}${lines.join("\n")}`;
}

export async function queryRetailProductPriceStats(args: any): Promise<string> {
  return queryIndependentRetailSources(args, queryRetailProductPriceSource, emptyResultMsg(),
    rows => formatRetailProductPrices(rows, args));
}

async function queryRetailProductPriceSource(args: any): Promise<RetailSourceResult> {
  const PAGE = 1000;
  const allRows: any[] = [];
  let offset = 0;
  while (offset < 50_000) {
    args._retailSignal.throwIfAborted();
    let q = retailReadQuery(supabaseAdmin, args)
      .select(`${RETAIL_SCOPE_COLUMNS},"CODIGO BARRA","FONTE","FATURAMENTO TOTAL"`)
      .eq('"FONTE"', args._retailSource).abortSignal(args._retailSignal)
      .ilike('"DESCRICAO COMPLETA"', `%${String(args.descricao).trim()}%`)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (args.marca)        q = (q as any).ilike('"MARCA"', `%${args.marca}%`);
    if (args.fabricante)   q = (q as any).ilike('"FABRICANTE"', `%${args.fabricante}%`);
    if (retailCategoryQueryPattern(args.categoria)) q = (q as any).ilike('"CATEGORIA"', retailCategoryQueryPattern(args.categoria));
    if (args.pais_origem)  q = (q as any).ilike('"PAIS DE ORIGEM"', `%${args.pais_origem}%`);
    if (args.nac_imp)      q = (q as any).eq('"NAC / IMP"', args.nac_imp);
    if (args.fino_mesa)    q = (q as any).ilike('"FINO / MESA"', `%${args.fino_mesa}%`);
    if (args.tam_garrafa)  q = (q as any).eq('"TAM. EMBALAGEM"', String(args.tam_garrafa));
    const { data: page, error } = await q;
    if (error) return { status: "technical_failure" };
    if (!page || (page as any[]).length === 0) break;
    allRows.push(...(page as any[]));
    if ((page as any[]).length < PAGE) break;
    offset += PAGE;
  }
  if (offset >= 50_000) return { status: "quality_refusal", reason: toolFailureMsg("A seleção de produtos excedeu o limite seguro.") };

  let matchedRows = allRows.filter(row =>
    matchesRetailProductDescription(row["DESCRICAO COMPLETA"], args.descricao)
    && (!args.tipo || matchesRetailWineType(row["TIPO"], args.tipo))
  );

  // One EAN can span several snapshot rows, while only one row carries the
  // complete description. Expand exact EAN matches before averaging.
  if (matchedRows.length > 0) {
    const evidence = await retailProductEvidence(matchedRows, args);
    if (evidence.error) return { status: evidence.status!, reason: evidence.error };
    // Apply price/scope constraints to source observations before averaging,
    // exactly as the product-ranking path does.
    matchedRows = aggregateRetailRowsByEan(evidence.rows.filter(row =>
      isRetailUsablePriceRecord(row) && matchesRetailScope(row, args)
      && (!args.tipo || matchesRetailWineType(row.TIPO, args.tipo))
    ));
  }

  if (matchedRows.length === 0) return { status: "empty" };
  return { status: "data", rows: matchedRows };
}

function formatRetailProductPrices(rows: Array<Record<string, unknown>>, args: any): string {
  const topN = Math.min(Math.max(Number(args.top_n) || 15, 1), 50);
  const order = args.order_by ?? (args.rank_by === "volume" ? "volume_desc" : "value_desc");
  const lines = sortRetailProductRows(rows, order).slice(0, topN).map((row, index) =>
    `${index + 1}. ${row["DESCRICAO COMPLETA"]} — preço médio R$ ${retailNum(row["PRECO RETAIL"]).toFixed(2)} · EAN ${row["CODIGO BARRA"]} · embalagem: ${row["TAM. EMBALAGEM"] ?? "não informada"} ml · ${row.TIPO ?? ""}`
  );
  return `**Preço médio retail do vinho/produto:**\n${formatRetailScopeDetails(args)}${retailStyleClassificationNote(args)}${lines.join("\n")}`;
}

export async function queryRetailStats(args: any): Promise<string> {
  const groupBy = args.group_by;
  const colMap: Record<string, string> = {
    categoria:   '"CATEGORIA"',
    tipo:        '"TIPO"',
    pais_origem: '"PAIS DE ORIGEM"',
    marca:       '"MARCA"',
    fabricante:  '"FABRICANTE"',
    segmento:    '"SEG PRECO RETAIL"',
    nac_imp:     '"NAC / IMP"',
    tam_garrafa: '"TAM. EMBALAGEM"',
    fino_mesa:   '"FINO / MESA"',
    ...Object.fromEntries(Object.entries(RETAIL_NEW_DIMENSIONS).map(([key, { column }]) => [key, `"${column}"`])),
  };
  const col = colMap[groupBy];
  if (!col) return "Dimensão inválida para estatísticas retail.";

  // Formata o nome da entidade dependendo da dimensão
  const formatEntity = (entity: string): string =>
    groupBy === "segmento" ? prettifySegmento(entity) : entity;

  // The aggregate RPC ranks only the top entities and has no brand parameter.
  // A direct brand request must query its matching products, otherwise a real
  // brand outside the generic top-N can be incorrectly reported as unavailable.
  if (args.result_kind !== "ranking" && typeof args.descricao === "string" && args.descricao.trim()) {
    return await queryRetailProductPriceStats(args);
  }
  if (args.result_kind !== "ranking" && typeof args.marca === "string" && args.marca.trim()) {
    return await queryRetailBrandPriceStats(args);
  }

  // ── Paginação validada por linha ─────────────────────────────────────────
  // The aggregate RPC cannot apply the fine-import anomaly guard above. Keep
  // Retail rankings on this row-level path so products and aggregates obey the
  // same data-quality rule.
  const PAGE = 1000;
  const allRows: any[] = [];
  let offset = 0;
  while (true) {
    let q = retailReadQuery(supabaseAdmin, args)
      .select(RETAIL_SCOPE_COLUMNS)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (retailCategoryQueryPattern(args.categoria)) q = (q as any).ilike('"CATEGORIA"', retailCategoryQueryPattern(args.categoria));
    if (args.pais_origem && !args.display_entity) q = (q as any).ilike('"PAIS DE ORIGEM"', `%${args.pais_origem}%`);
    if (args.nac_imp)     q = (q as any).eq('"NAC / IMP"',         args.nac_imp);
    if (retailTypeQueryPattern(args.tipo)) {
      q = (q as any).ilike('"TIPO"', retailTypeQueryPattern(args.tipo));
    }
    if (args.fabricante)  q = (q as any).ilike('"FABRICANTE"',      `%${args.fabricante}%`);
    if (args.descricao)   q = (q as any).ilike('"DESCRICAO COMPLETA"', `%${args.descricao}%`);
    if (args.fino_mesa)   q = (q as any).ilike('"FINO / MESA"',     `%${args.fino_mesa}%`);
    const { data: page, error } = await q;
    if (error) return toolFailureMsg(error.message);
    if (!page || (page as any[]).length === 0) break;
    allRows.push(...(page as any[]));
    if ((page as any[]).length < PAGE) break;
    offset += PAGE;
  }
  if (allRows.length === 0) return emptyResultMsg();

  const groups = new Map<string, { revenue: number; garrafas: number }>();
  const eligibleRows = allRows.filter(row => matchesRetailScope(row, args) && isRetailUsablePriceRecord(row)
    && retailNum(row["PRECO RETAIL"]) > 0 && retailNum(row.GARRAFAS) > 0);
  const unidentifiedManufacturers = groupBy === "fabricante"
    ? eligibleRows.filter(row => !isRetailRankableEntity(row.FABRICANTE)).length : 0;
  const manufacturerCoverage = unidentifiedManufacturers
    ? `**Cobertura de fabricantes: ${unidentifiedManufacturers} de ${eligibleRows.length} registros elegíveis não têm fabricante identificado e ficaram fora do ranking. As participações se referem aos fabricantes identificados, não ao recorte inteiro.**\n`
    : "";
  for (const row of eligibleRows) {
    const key = groupBy === "categoria" ? retailBeverageCategory(row) ?? ""
      : String(row[col.replace(/"/g, "")] ?? "");
    const p = retailNum(row["PRECO RETAIL"]);
    const v = retailNum(row["GARRAFAS"]);
    if (!matchesRetailScope(row, args) || !isRetailUsablePriceRecord(row) || !isRetailRankableEntity(key) || isNaN(p) || p <= 0 || isNaN(v) || v <= 0) continue;
    if (args.tipo && !matchesRetailWineType(row["TIPO"], args.tipo)) continue;
    if (args.descricao && !matchesRetailProductDescription(row["DESCRICAO COMPLETA"], args.descricao)) continue;
    if (args.preco_min != null && p < Number(args.preco_min)) continue;
    if (args.preco_max != null && p > Number(args.preco_max)) continue;
    if (!groups.has(key)) groups.set(key, { revenue: 0, garrafas: 0 });
    const group = groups.get(key)!;
    group.revenue   += p * v;
    group.garrafas  += v;
  }
  if (groups.size === 0) return emptyResultMsg() + (manufacturerCoverage ? `\n${manufacturerCoverage}` : "");

  const grandRevenue   = [...groups.values()].reduce((s, g) => s + g.revenue, 0);
  const grandGarrafas  = [...groups.values()].reduce((s, g) => s + g.garrafas, 0);
  // A denominator fallback would manufacture a 0%-or-100% share and violate
  // the distinction between revenue and volume. Fail closed instead.
  if (!Number.isFinite(grandRevenue) || grandRevenue <= 0 || !Number.isFinite(grandGarrafas) || grandGarrafas <= 0) {
    return toolFailureMsg("Não foi possível calcular os shares: o recorte não possui denominador válido de receita e volume.");
  }

  const rankedGroups = [...groups.entries()]
    .map(([name, g]) => ({
      name,
      precoMedio:   g.garrafas > 0 ? g.revenue / g.garrafas : 0,
      shareReceita: g.revenue   / grandRevenue  * 100,
      shareVolume:  g.garrafas  / grandGarrafas * 100,
    }))
    .sort((a, b) => args.rank_by === "volume" ? b.shareVolume - a.shareVolume : b.shareReceita - a.shareReceita);
  const normalizedDisplayEntity = stripAccents(String(args.display_entity ?? "")).toUpperCase();
  const sorted2 = (normalizedDisplayEntity
    ? rankedGroups.filter(row => stripAccents(row.name).toUpperCase() === normalizedDisplayEntity)
    : rankedGroups)
    .slice(0, args.top_n ?? 15);
  if (sorted2.length === 0) return emptyResultMsg();

  const rows2 = sorted2.map((r, i) =>
    `${i + 1}. ${formatEntity(r.name)} — preço médio R$ ${r.precoMedio.toFixed(2)} | ${r.shareReceita.toFixed(1)}% valor | ${r.shareVolume.toFixed(1)}% vol`
  );
  return `${buildRetailResultTitle({ ...args, group_by: groupBy, rank_by: args.rank_by }, "ranking")}:\n` +
    formatRetailScopeDetails(args) +
    manufacturerCoverage +
    retailDimensionCoverage(eligibleRows, args) +
    retailStyleClassificationNote(args) +
    rows2.join("\n");
}
