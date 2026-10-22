import { describe, expect, it } from "vitest";
import { aggregateRetailRowsByEan, calculateRetailProductAverages } from "../routes/marketAi.js";
import { inspectRetailEanQuality, selectRetailRowsForProductList } from "../lib/marketAiRetailQuality.js";

const row = (extra: Record<string, unknown> = {}) => ({
  "CODIGO BARRA": "7890000000001", MARCA: "ALFA", FABRICANTE: "FABRICANTE FIXTURE",
  "DESCRICAO COMPLETA": "VINHO ALFA TINTO 750ML", "TAM. EMBALAGEM": "750",
  "PAIS DE ORIGEM": "BRASIL", CATEGORIA: "VINHO", TIPO: "TINTO",
  GARRAFAS: "10", "PRECO RETAIL": "100,00", ...extra,
});

describe("Retail source quality: identity, not EAN alone", () => {
  it("opts into omitting whole conflicting identities only for consolidated product lists", () => {
    const rows=[
      row({FONTE:"SCANTECH","CODIGO BARRA":"7890000000002"}),
      row({FONTE:"SCANTECH"}),
      row({FONTE:"SCANTECH",MARCA:"OUTRA","DESCRICAO COMPLETA":"OUTRO PRODUTO"}),
    ];
    const original=structuredClone(rows);
    const partial=selectRetailRowsForProductList(rows,{allowIdentityExclusions:true});
    expect(partial.rows).toEqual([rows[0]]);
    expect(partial.excludedIdentityEans).toEqual(["7890000000001"]);
    expect(partial.issues).toEqual([]);
    expect(inspectRetailEanQuality(rows).rows).toEqual([]);
    expect(selectRetailRowsForProductList(rows).rows).toEqual([]);
    expect(rows).toEqual(original);
  });
  it("never lets the consolidated partial-list opt-in weaken monthly or malformed-code validation",()=>{
    for(const source of ["MENSAL","UNKNOWN"]){
      const rows=[row({FONTE:source}),row({FONTE:source,MARCA:"OUTRA"})];
      expect(selectRetailRowsForProductList(rows,{allowIdentityExclusions:true}).rows).toEqual([]);
    }
    expect(selectRetailRowsForProductList([row({FONTE:"SCANTECH","CODIGO BARRA":"INVALID"})],
      {allowIdentityExclusions:true}).issues[0].code).toBe("invalid_ean");
  });
  it("allows an explicitly partial product list, not a strict aggregate, when only some EANs have no description", () => {
    const rows = [
      row({ FONTE: "SCANTECH" }),
      row({ FONTE: "SCANTECH", "CODIGO BARRA": "7890000000002", "DESCRICAO COMPLETA": null }),
    ];
    const original = structuredClone(rows);
    expect(inspectRetailEanQuality(rows).rows).toEqual([]);
    expect(() => aggregateRetailRowsByEan(rows)).toThrow("sem descrição");
    expect(selectRetailRowsForProductList(rows)).toMatchObject({
      rows: [rows[0]], issues: [], excludedDescriptionEans: ["7890000000002"],
    });
    expect(rows).toEqual(original);
  });
  it("never permits a partial list to bypass conflicting identities or cross-source evidence", () => {
    const rows = [
      row({ FONTE: "SCANTECH" }),
      row({ FONTE: "SCANTECH", MARCA: "INCOMPATIVEL" }),
      row({ FONTE: "SCANTECH", "CODIGO BARRA": "7890000000002", "DESCRICAO COMPLETA": null }),
    ];
    expect(selectRetailRowsForProductList(rows).rows).toEqual([]);
    expect(selectRetailRowsForProductList(rows).issues.some(issue => issue.code === "identity_conflict")).toBe(true);
    const mixed = [row({ FONTE: "SCANTECH", "DESCRICAO COMPLETA": null }), row({ FONTE: "VAREJO" })];
    expect(selectRetailRowsForProductList(mixed).rows).toEqual([]);
    expect(selectRetailRowsForProductList(mixed).issues[0].code).toBe("missing_description");
  });
  it("keeps conflicting cross-source metadata and metrics independent in shared utilities", () => {
    const rows = [row({ FONTE: "SCANTECH" }), row({ FONTE: "VAREJO", MARCA: "BETA",
      "DESCRICAO COMPLETA": "PACK BETA 6X750ML", "TAM. EMBALAGEM": 4500, TIPO: "PACK 06 UNIDADES",
      FABRICANTE: "DISTRIBUIDOR", "PRECO RETAIL": 600 })];
    expect(inspectRetailEanQuality(rows).issues).toEqual([]);
    expect(aggregateRetailRowsByEan(rows)).toMatchObject([
      { FONTE: "SCANTECH", "PRECO RETAIL": "100,00", "TAM. EMBALAGEM": "750" },
      { FONTE: "VAREJO", "PRECO RETAIL": "600,00", "TAM. EMBALAGEM": 4500 },
    ]);
    expect(calculateRetailProductAverages([rows[0], { ...rows[0], FONTE: "VAREJO", "PRECO RETAIL": 600 }]))
      .toEqual([{ produto: "VINHO ALFA TINTO 750ML", precoMedio: 600 },
        { produto: "VINHO ALFA TINTO 750ML", precoMedio: 100 }]);
  });
  it("never borrows a description from another source, missing provenance or an unknown source", () => {
    for (const source of ["VAREJO", undefined, "UNKNOWN"]) {
      const rows = [row({ FONTE: "SCANTECH", "DESCRICAO COMPLETA": null }), row({ FONTE: source })];
      expect(inspectRetailEanQuality(rows).issues).toContainEqual({
        code: "missing_description", ean: "7890000000001", fields: ["DESCRICAO COMPLETA"], rowCount: 1,
      });
      expect(inspectRetailEanQuality(rows).rows).toEqual([]);
    }
  });
  it("does not extend barcode support or trim a GTIN-14", () => {
    const result = inspectRetailEanQuality([row({ FONTE: "VAREJO", "CODIGO BARRA": "17890000000001" })]);
    expect(result.summary.invalidEanRows).toBe(1);
    expect(result.rows).toEqual([]);
  });
  it("accepts compatible snapshots with different metrics, segment and formatting", () => {
    const rows = [row(), row({
      MARCA: "Álfa", "CODIGO BARRA": "7890000000001.0", "TAM. EMBALAGEM": "750ML",
      "DESCRICAO COMPLETA": "vinho alfa tinto 750ml", GARRAFAS: "30",
      "PRECO RETAIL": "200,00", "SEG PRECO RETAIL": "J",
    })];
    const before = structuredClone(rows);
    const result = inspectRetailEanQuality(rows);
    expect(result.issues).toEqual([]);
    expect(result.summary.compatibleRepeatedGroups).toBe(1);
    expect(aggregateRetailRowsByEan(rows)).toMatchObject([{ "PRECO RETAIL": "175,00", GARRAFAS: 40 }]);
    expect(rows).toEqual(before);
  });
  it.each(["MARCA", "FABRICANTE", "PAIS DE ORIGEM", "TAM. EMBALAGEM", "CATEGORIA", "TIPO"])(
    "refuses incompatible %s without silently keeping the first row", field => {
      const rows = [row(), row({ [field]: field === "TAM. EMBALAGEM" ? "1500" : "DIFERENTE" })];
      const result = inspectRetailEanQuality(rows);
      expect(result.issues).toContainEqual({
        code: "identity_conflict", ean: "7890000000001", fields: [field], rowCount: 2,
      });
      expect(result.rows).toEqual([]);
      expect(() => aggregateRetailRowsByEan(rows)).toThrow("identidades incompatíveis");
      expect(() => aggregateRetailRowsByEan([...rows].reverse())).toThrow("identidades incompatíveis");
    },
  );
  it("distinguishes a description ambiguity from a confirmed brand conflict", () => {
    const result = inspectRetailEanQuality([row(), row({ "DESCRICAO COMPLETA": "VINHO ALFA BRANCO 750ML" })]);
    expect(result.issues.map(issue => issue.code)).toEqual(["description_ambiguity"]);
    expect(result.rows).toEqual([]);
  });
  it("can use a real description only within a compatible EAN", () => {
    const result = inspectRetailEanQuality([row({ "DESCRICAO COMPLETA": " " }), row()]);
    expect(result.issues).toEqual([]);
    expect(result.rows[0]["DESCRICAO COMPLETA"]).toBe("VINHO ALFA TINTO 750ML");
  });
  it("never fills a name using a different EAN or the brand name", () => {
    const result = inspectRetailEanQuality([row(), row({
      "CODIGO BARRA": "7890000000002", "DESCRICAO COMPLETA": null,
    })]);
    expect(result.issues).toContainEqual({
      code: "missing_description", ean: "7890000000002", fields: ["DESCRICAO COMPLETA"], rowCount: 1,
    });
    expect(result.rows).toEqual([]);
  });
  it("does not invent or silently discard an invalid EAN", () => {
    const result = inspectRetailEanQuality([row({ "CODIGO BARRA": "" })]);
    expect(result.summary.invalidEanRows).toBe(1);
    expect(() => aggregateRetailRowsByEan([row({ "CODIGO BARRA": "" })])).toThrow("sem EAN válido");
  });
});
