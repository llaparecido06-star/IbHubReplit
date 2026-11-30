import { retailIdentityKey } from "./marketAiRetailSources.js";
type RetailRow = Record<string, unknown>;

const fold = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const missing = (value: unknown) => /^(?:|[-?]+|N\/?A|N\/D|NULL|NAO INFORMAD[OA]|SEM (?:INFORMACAO|DESCRICAO|ESPECIFICACAO))$/.test(fold(value));
const fields = ["MARCA", "FABRICANTE", "PAIS DE ORIGEM", "TAM. EMBALAGEM",
  "CATEGORIA", "TIPO", "FINO / MESA", "NAC / IMP", "DESCRICAO COMPLETA"] as const;

export function retailEanKey(value: unknown): string {
  return String(value ?? "").trim().replace(/\.0+$/, "");
}
export const retailDescriptionIsMissing = (value: unknown) => missing(value);

function identityValue(field: string, value: unknown): string {
  if (missing(value)) return "";
  if (field === "TAM. EMBALAGEM") {
    const number = Number(fold(value).replace(/\s*ML$/, "").replace(",", "."));
    if (Number.isFinite(number) && number > 0) return String(number);
  }
  return fold(value).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export interface RetailQualityIssue {
  code: "invalid_ean" | "identity_conflict" | "description_ambiguity" | "missing_description";
  ean: string | null;
  fields: string[];
  rowCount: number;
}

/** Commercial identity evidence only; this never validates or admits a barcode. */
export function inspectRetailCommercialIdentity(group: RetailRow[]) {
  const metadata: RetailRow = {};
  const conflicts: string[] = [];
  for (const field of fields) {
    const values = new Map<string, unknown>();
    for (const row of group) {
      const key = identityValue(field, row[field]);
      if (key) values.set(key, row[field]);
    }
    if (values.size > 1) conflicts.push(field);
    if (values.size === 1) metadata[field] = values.values().next().value;
  }
  return { metadata, conflicts };
}

/**
 * Same EAN is necessary, not sufficient, to consolidate product observations.
 * Price, quantity and price-band changes alone do not change product identity.
 * Compatible identity does NOT establish that observation periods are disjoint.
 */
export function inspectRetailEanQuality(rows: RetailRow[]) {
  const groups = new Map<string, RetailRow[]>();
  const issues: RetailQualityIssue[] = [];
  for (const row of rows) {
    const ean = retailEanKey(row["CODIGO BARRA"]);
    if ((row.FONTE === "MENSAL" || row.FONTE === "YTD" ? !/^\d{8,14}$/.test(ean) : !/^\d{8,13}$/.test(ean))) {
      issues.push({ code: "invalid_ean", ean: null, fields: ["CODIGO BARRA"], rowCount: 1 });
      continue;
    }
    const key = retailIdentityKey(row, ean);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const checkedRows: RetailRow[] = [];
  let compatibleRepeatedGroups = 0;
  for (const group of groups.values()) {
    const ean = retailEanKey(group[0]["CODIGO BARRA"]);
    const { metadata, conflicts } = inspectRetailCommercialIdentity(group);
    const before = issues.length;
    const identityConflicts = conflicts.filter(field => field !== "DESCRICAO COMPLETA");
    if (identityConflicts.length) issues.push({
      code: "identity_conflict", ean, fields: identityConflicts, rowCount: group.length,
    });
    if (conflicts.includes("DESCRICAO COMPLETA")) issues.push({
      code: "description_ambiguity", ean, fields: ["DESCRICAO COMPLETA"], rowCount: group.length,
    });
    if (!metadata["DESCRICAO COMPLETA"] && !conflicts.includes("DESCRICAO COMPLETA")) issues.push({
      code: "missing_description", ean, fields: ["DESCRICAO COMPLETA"], rowCount: group.length,
    });
    if (issues.length !== before) continue;
    if (group.length > 1) compatibleRepeatedGroups++;
    for (const row of group) {
      const hydrated: RetailRow = { ...row, "CODIGO BARRA": ean };
      // Only reuse an existing, unambiguous source value within the checked EAN.
      // Never infer a product name, brand, or other identity from another EAN.
      for (const field of fields) {
        if (!identityValue(field, row[field]) && metadata[field] != null) hydrated[field] = metadata[field];
      }
      checkedRows.push(hydrated);
    }
  }
  return {
    // A diagnostic may describe several issues, but must never accidentally
    // provide a publishable partial ranking to a caller that misses the flag.
    rows: issues.length ? [] : checkedRows,
    issues,
    summary: {
      sourceRows: rows.length, eanGroups: groups.size, compatibleRepeatedGroups,
      conflictingGroups: new Set(issues.filter(issue => issue.code === "identity_conflict"
        || issue.code === "description_ambiguity").map(issue => issue.ean)).size,
      unnamedGroups: issues.filter(issue => issue.code === "missing_description").length,
      invalidEanRows: issues.filter(issue => issue.code === "invalid_ean").length,
    },
  };
}

/** A source-quality refusal, not a partial ranking or an invented product. */
export function retailQualityFailure(issues: RetailQualityIssue[]): string {
  const reasons = new Set(issues.map(issue => issue.code === "identity_conflict"
    ? "o mesmo EAN está associado a identidades incompatíveis (como marca, fabricante ou embalagem)"
    : issue.code === "description_ambiguity"
      ? "o mesmo EAN possui descrições divergentes que precisam de validação"
      : issue.code === "missing_description"
        ? "há produto sem descrição válida na fonte"
        : "há registro sem EAN válido"));
  return "⚠️ FALHA NA CONSULTA. QUALIDADE DA FONTE RETAIL: " + [...reasons].join("; ")
    + ". Não consolidei esses registros nem apresentei um ranking parcial. "
    + "É necessário validar a identificação dos produtos na fonte. Nenhum crédito será descontado por esta tentativa.";
}

export function assertRetailEanQuality(rows: RetailRow[]): RetailRow[] {
  const result = inspectRetailEanQuality(rows);
  if (result.issues.length) throw new Error(retailQualityFailure(result.issues));
  return result.rows;
}

/**
 * Product lists may omit unconfirmed identities with explicit coverage.
 * Identity-conflict exclusions require the separate, consolidated-source opt-in.
 * Every row of a conflicting identity is omitted, never an arbitrary winner.
 * Strict aggregation/price callers keep the default guard.
 */
export function selectRetailRowsForProductList(rows: RetailRow[], options: { allowIdentityExclusions?: boolean } = {}): {
  rows: RetailRow[]; issues: RetailQualityIssue[]; excludedDescriptionEans: string[]; excludedIdentityEans?: string[];
} {
  const quality = inspectRetailEanQuality(rows);
  if (!quality.issues.length) return { rows: quality.rows, issues: [], excludedDescriptionEans: [] };
  const allowIdentity = options.allowIdentityExclusions
    && rows.every(row => row.FONTE === "SCANTECH" || row.FONTE === "VAREJO");
  if (quality.issues.some(issue => issue.code !== "missing_description"
      && !(allowIdentity && ["identity_conflict", "description_ambiguity"].includes(issue.code)))
    || new Set(rows.map(row => row.FONTE)).size !== 1) {
    return { rows: [], issues: quality.issues, excludedDescriptionEans: [] };
  }
  const excluded = new Set(quality.issues.map(issue => issue.ean!));
  // Each call is scoped to one physical source, verified by the evidence reader.
  // A same-EAN observation with a valid description was already hydrated by
  // inspectRetailEanQuality. Unconfirmed identities are omitted in full.
  const accepted = inspectRetailEanQuality(rows.filter(row => !excluded.has(retailEanKey(row["CODIGO BARRA"]))));
  return { rows: accepted.rows, issues: accepted.issues,
    excludedDescriptionEans: [...new Set(quality.issues.filter(issue => issue.code === "missing_description").map(issue => issue.ean!))],
    ...(allowIdentity ? { excludedIdentityEans: [...new Set(quality.issues.filter(issue =>
      issue.code === "identity_conflict" || issue.code === "description_ambiguity").map(issue => issue.ean!))] } : {}),
  };
}
