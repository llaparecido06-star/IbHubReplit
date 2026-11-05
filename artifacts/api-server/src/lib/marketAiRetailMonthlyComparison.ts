import { matchesRetailScope, formatRetailScopeDetails } from "./marketAiRetailScope.js";
import { retailDimensionText } from "./marketAiRetailDimensions.js";
import type { RetailRow } from "./retailRowQuery.js";

export type RetailComparisonPeriod = { year: number; month: number };
export type RetailComparisonSnapshot = { period: RetailComparisonPeriod; rows: RetailRow[] };
const text = retailDimensionText;
const known = (value: unknown) => !["", "0", "OUTROS", "NAO INFORMADO", "NAO APLICADO"].includes(text(value));
const label = (p: RetailComparisonPeriod) => `${String(p.month).padStart(2, "0")}/${p.year}`;
const money = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2).replace(".", ",")}`;

export function retailMonthlyComparisonUnsupported(question: string): boolean {
  return /\b(?:VENDAS|VOLUME|FATURAMENTO|MARKET SHARE|PARTICIPACAO|SALES|REVENUE|VENTAS|VENTES|VENDITE)\b/
    .test(text(question));
}

/** Validate the whole monthly identity group BEFORE applying user filters.
 * A barcode, a valid check digit or arithmetic consistency is not unit evidence.
 * Only explicitly individual bottles are currently comparable; packs need a
 * source-specific commercial-unit contract, not guessed price conversions.
 */
function incompatibility(a: RetailRow, b: RetailRow): string | null {
  if (a._comparisonInvalid || b._comparisonInvalid) return "observação mensal inválida";
  for (const field of ["DESCRICAO COMPLETA", "MARCA", "FABRICANTE", "PAIS DE ORIGEM", "CATEGORIA", "TIPO"]) {
    if (!known(a[field]) || !known(b[field]) || text(a[field]) !== text(b[field])) return "identidade comercial inconclusiva ou divergente";
  }
  if (!known(a._monthlyProvenance) || a._monthlyProvenance !== b._monthlyProvenance) return "proveniência incompatível";
  if (Number(a["TAM. EMBALAGEM"]) !== Number(b["TAM. EMBALAGEM"])
    || !["GARRAFA", "GARRAFA INDIVIDUAL"].includes(text(a["FORMATO EMBALAGEM"]))
    || text(a["FORMATO EMBALAGEM"]) !== text(b["FORMATO EMBALAGEM"])
    || String(a["CODIGO BARRA"]).length === 14) return "embalagem ou unidade de preço não comprovadamente compatível";
  // A changed classification cannot silently move an observation into a
  // different cohort. Grouped labels are kept intact, never split into styles.
  for (const field of ["REGIAO", "DOC", "UVA", "TIPO ESPUMANTE", "NAC / IMP", "FINO / MESA"]) {
    if (text(a[field]) !== text(b[field])) return "classificação cadastral divergente";
  }
  return null;
}

export function compareRetailMonthlyPrices(args: Record<string, any>): string {
  const snapshots = args._retailMonthlyComparison as RetailComparisonSnapshot[] | undefined;
  if (!snapshots || snapshots.length !== 2 || snapshots.some(s => !s.rows.length)) {
    return "ℹ️ NÃO ENCONTRADO NA BASE. São necessárias duas séries mensais próprias com registros. O consolidado de 24 meses não substitui um mês ausente.";
  }
  const [before, after] = snapshots;
  const groups = snapshots.map(s => {
    const map = new Map<string, RetailRow[]>();
    for (const row of s.rows) {
      const code = String(row["CODIGO BARRA"]);
      const group = map.get(code) ?? [];
      group.push(row);
      map.set(code, group);
    }
    return map;
  });
  const matches = (row: RetailRow) => matchesRetailScope(row, args)
    && (!args.codigo_barra || String(row["CODIGO BARRA"]) === String(args.codigo_barra));
  const pairs: Array<{ code: string; a: RetailRow; b: RetailRow; delta: number; percent: number }> = [];
  const excluded: string[] = [];
  let candidates = 0, grouped = false;
  for (const code of [...new Set([...groups[0].keys(), ...groups[1].keys()])].sort()) {
    const left = groups[0].get(code) ?? [], right = groups[1].get(code) ?? [];
    if (![...left, ...right].some(matches)) continue;
    candidates++;
    grouped ||= [...left, ...right].some(r => /[/;+]|\s(?:E|OU)\s/.test(String(r["TIPO ESPUMANTE"] ?? "")));
    const reason = !left.length ? `sem observação em ${label(before.period)}`
      : !right.length ? `sem observação em ${label(after.period)}`
      : left.length !== 1 || right.length !== 1 ? "múltiplas observações para o mesmo código no mês"
      : incompatibility(left[0], right[0])
        ?? (!matches(left[0]) || !matches(right[0]) ? "fora do recorte em um dos meses" : null);
    if (reason) { excluded.push(`- Código ${code}: ${reason}.`); continue; }
    const [a, b] = [left[0], right[0]];
    const delta = Number(b["PRECO RETAIL"]) - Number(a["PRECO RETAIL"]);
    pairs.push({ code, a, b, delta, percent: delta / Number(a["PRECO RETAIL"]) * 100 });
  }
  if (!candidates) return "ℹ️ NÃO ENCONTRADO NA BASE. Nenhum registro no recorte mensal solicitado.";
  pairs.sort((a, b) => a.code.localeCompare(b.code));
  const limit = Math.min(50, Math.max(1, Number(args.limit ?? args.top_n) || 15));
  const shown = pairs.slice(0, limit);
  const scope = formatRetailMonthlyComparisonScope(args);
  const header = `**Comparação de preços Retail · ${label(before.period)} → ${label(after.period)}**\n`
    + "**Fonte: levantamentos mensais próprios. Consolidado de 24 meses excluído.**\n"
    + `${scope}\n`
    + `Cobertura: ${candidates} códigos candidatos; ${pairs.length} pares comparáveis; ${excluded.length} sem par comparável. `
    + `Exibidos ${shown.length} de ${pairs.length} pares, em ordem de código.\n`
    + "Ausências, entradas e exclusões representam mudança de cobertura, não variação de preço nem de vendas. "
    + "Não se infere variação de vendas a partir destes preços; não se comparam médias de cestas diferentes.\n";
  const details = shown.map(({ code, a, b, delta, percent }, i) =>
    `**${i + 1}. ${String(a["DESCRICAO COMPLETA"])} — Código ${code}**\n`
    + `${a["TAM. EMBALAGEM"]} ml · ${String(a["FORMATO EMBALAGEM"])}`
    + `${known(a["TIPO ESPUMANTE"]) ? ` · classificação: ${a["TIPO ESPUMANTE"]}` : ""}\n`
    + `${label(before.period)}: ${money(Number(a["PRECO RETAIL"]))} → ${label(after.period)}: ${money(Number(b["PRECO RETAIL"]))}`
    + ` · variação de preço: ${signed(delta)} R$ (${signed(percent)}%).`).join("\n\n");
  const noPairs = pairs.length ? "" : "Nenhum par de preços validado; os dados abaixo descrevem somente a cobertura observada.\n";
  return `${header}${noPairs}${details}\n\n`
    + (grouped ? "**Classificações agrupadas conforme a fonte; estilos não podem ser separados.**\n" : "")
    + (excluded.length ? `**Produtos sem par comparável**\n${excluded.join("\n")}` : "");
}

/** Same human-readable filters in the free receipt and the delivered answer. */
export function formatRetailMonthlyComparisonScope(args: Record<string, any>): string {
  const entities = [args.marca ? `marca: ${args.marca}` : "", args.fabricante ? `empresa: ${args.fabricante}` : "",
    args.codigo_barra ? `código: ${args.codigo_barra}` : ""].filter(Boolean);
  if (args.preco_min != null) entities.push(`preço ${args.preco_min_exclusivo ? ">" : "≥"} ${money(Number(args.preco_min))}`);
  if (args.preco_max != null) entities.push(`preço ${args.preco_max_exclusivo ? "<" : "≤"} ${money(Number(args.preco_max))}`);
  return `${formatRetailScopeDetails(args)}${entities.join("; ")}`
    + (args.preco_min != null || args.preco_max != null ? "\nO filtro de preço deve ser atendido nos dois meses; saída da faixa é mudança de cobertura." : "");
}
