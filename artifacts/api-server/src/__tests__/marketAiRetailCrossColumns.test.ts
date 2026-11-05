import { describe, expect, it } from "vitest";
import { applyRetailScopeConstraints, matchesRetailScope } from "../lib/marketAiRetailScope.js";
import { normalizeMonthlyRetailRows } from "../lib/marketAiRetailMonthly.js";

const cases = [
  { q: "Marcas de vinhos brancos importados do Chile, uva Chardonnay, 750ml, entre R$50 e R$90",
    seed: { pais_origem: "CHILE" }, physical: { CATEGORIA: "VINHO", TIPO: "BRANCO", "NAC / IMP": "Importado",
      "PAIS DE ORIGEM": "CHILE", UVA: "CHARDONNAY" } },
  { q: "Marcas de vinhos rosés importados da França, região de Provence, 750ml até R$90",
    seed: { pais_origem: "FRANCA" }, physical: { CATEGORIA: "VINHO", TIPO: "ROSE", "NAC / IMP": "Importado",
      "PAIS DE ORIGEM": "FRANCA", REGIAO: "PROVENCE" } },
  { q: "Marcas de vinhos tintos nacionais, uva Merlot, região de Serra Gaúcha, DOC Vale dos Vinhedos, 750ml até R$90",
    seed: {}, physical: { CATEGORIA: "VINHO", TIPO: "TINTO", "NAC / IMP": "Nacional",
      UVA: "MERLOT", REGIAO: "SERRA GAUCHA", DOC: "VALE DOS VINHEDOS" } },
  { q: "Marcas de espumantes brancos nacionais, uva Moscato, estilo Moscatel, 750ml até R$90",
    seed: {}, physical: { CATEGORIA: "ESPUMANTE", TIPO: "BRANCO", "NAC / IMP": "Nacional",
      UVA: "MOSCATO", "TIPO ESPUMANTE": "MOSCATEL / DOCE" } },
  { q: "Marcas de espumantes rosés importados, estilo Brut, formato de embalagem Magnum (1.5L), 1500ml entre R$50 e R$90",
    seed: {}, physical: { CATEGORIA: "ESPUMANTE", TIPO: "ROSE", "NAC / IMP": "Importado",
      "TIPO ESPUMANTE": "BRUT / EXTRA-BRUT", "FORMATO EMBALAGEM": "MAGNUM (1.5L)", "TAM. EMBALAGEM": "1500" } },
  { q: "Marcas de vinhos tintos importados, uva Cabernet Sauvignon, formato de embalagem Bag in Box, 3000ml entre R$50 e R$90",
    seed: {}, physical: { CATEGORIA: "VINHO", TIPO: "TINTO", "NAC / IMP": "Importado",
      UVA: "CABERNET SAUVIGNON", "FORMATO EMBALAGEM": "BAG IN BOX", "TAM. EMBALAGEM": "3000" } },
  { q: "Marcas de vinhos tintos nacionais da empresa Fixture, uva Merlot, 750ml entre R$50 e R$90",
    seed: { fabricante: "FIXTURE" }, physical: { CATEGORIA: "VINHO", TIPO: "TINTO",
      "NAC / IMP": "Nacional", FABRICANTE: "FIXTURE", UVA: "MERLOT" } },
  { q: "SKUs de vinhos brancos importados, formato de embalagem Lata, 269ml entre R$50 e R$90",
    seed: {}, physical: { CATEGORIA: "VINHO", TIPO: "BRANCO", "NAC / IMP": "Importado",
      "FORMATO EMBALAGEM": "LATA", "TAM. EMBALAGEM": "269" } },
];
const columns: Record<string, string> = { categoria: "CATEGORIA", tipo: "TIPO", nac_imp: "NAC / IMP",
  pais_origem: "PAIS DE ORIGEM", fabricante: "FABRICANTE", uva: "UVA", regiao: "REGIAO", doc: "DOC",
  tipo_espumante: "TIPO ESPUMANTE", formato_embalagem: "FORMATO EMBALAGEM", tam_garrafa: "TAM. EMBALAGEM" };
describe.each(["consolidated", "monthly"])("cross-column AND matrix: %s", source => {
  it.each(cases)("$q", ({ q, seed, physical }) => {
    const args: Record<string, any> = { group_by: "marca", ...seed };
    applyRetailScopeConstraints(args, q);
    const target: Record<string, any> = { id: 1, MARCA: "CORRETO", "DESCRICAO COMPLETA": "FIXTURE",
      "PRECO RETAIL": "70", GARRAFAS: "10", "TAM. EMBALAGEM": "750", "PAIS DE ORIGEM": "BRASIL", ...physical };
    const negatives = Object.entries(columns).filter(([key]) => args[key] != null).map(([, column], i) =>
      ({ ...target, id: i + 2, MARCA: `EXCLUIR ${column}`, [column]: column === "TAM. EMBALAGEM" ? "100" : "OUTROS" }));
    negatives.push({ ...target, id: 80, MARCA: "FORA DO PRECO", "PRECO RETAIL": "150" });
    let rows = [target, ...negatives];
    if (source === "monthly") {
      rows = normalizeMonthlyRetailRows(rows.map((r, i) => ({
        ANO: 2026, "MÊS": "OUTUBRO", "Código Barras SKU": String(7890000000000 + i),
        "Nome SKU": r["DESCRICAO COMPLETA"], "Marca SKU": r.MARCA, EMPRESA: r.FABRICANTE,
        "NACIONAL / IMPORTADO": r["NAC / IMP"], ORIGEM: r["PAIS DE ORIGEM"], CATEGORIA: r.CATEGORIA,
        TIPO: r.TIPO, UVA: r.UVA, REGIAO: r.REGIAO, DOC: r.DOC, "TIPO ESPUMANTE": r["TIPO ESPUMANTE"],
        FORMATO_EMBALAGEM: r["FORMATO EMBALAGEM"], "TAM. EMBALAGEM (ML)": r["TAM. EMBALAGEM"],
        "PREÇO": r["PRECO RETAIL"], GARRAFAS: "10", LITROS: String(Number(r["TAM. EMBALAGEM"]) / 100),
        CX9L: "1", FATURAMENTO: String(Number(r["PRECO RETAIL"]) * 10),
      })), { year: 2026, month: 10, labels: ["OUTUBRO"] });
    }
    expect(rows.filter(r => matchesRetailScope(r, args)).map(r => r.MARCA)).toEqual(["CORRETO"]);
  });
});
