import { describe, expect, it } from "vitest";
import { aggregateRetailRowsByEan } from "../routes/marketAi.js";
import { inspectRetailEanQuality } from "../lib/marketAiRetailQuality.js";

const row = (extra: Record<string, unknown> = {}) => ({
  "CODIGO BARRA": "7890000000001", MARCA: "ALFA", FABRICANTE: "FABRICANTE FIXTURE",
  "DESCRICAO COMPLETA": "VINHO ALFA TINTO 750ML", "TAM. EMBALAGEM": "750",
  "PAIS DE ORIGEM": "BRASIL", CATEGORIA: "VINHO", TIPO: "TINTO",
  GARRAFAS: "10", "PRECO RETAIL": "100,00", ...extra,
});

describe("Retail source quality: identity, not EAN alone", () => {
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
