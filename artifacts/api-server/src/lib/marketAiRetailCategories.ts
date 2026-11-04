type Row = Record<string, any>;
const norm = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

/**
 * A source ESPUMANTE label is not proof when its other physical fields
 * explicitly identify sidra or filtrado. This is a read-time classification,
 * never a source correction or an inference from brand names.
 */
export function retailBeverageCategory(row: Row): string | undefined {
  const category = norm(row.CATEGORIA);
  const evidence = [category, row.TIPO, row["FINO / MESA"], row["DESCRICAO COMPLETA"]]
    .map(value => norm(value).replace(/\b(?:NAO|SEM)\s+FILTRAD[OA]S?\b/g, " ")).join(" ");
  const specific = [
    /\bSIDRAS?\b/.test(evidence) ? "SIDRA" : "",
    /\bFILTRAD[OA]S?\b/.test(evidence) ? "FILTRADO" : "",
    /\bFRISANTES?\b/.test(evidence) ? "FRISANTE" : "",
  ].filter(Boolean);
  // Conflicting beverage identities cannot be silently assigned to one.
  if (specific.length > 1) return undefined;
  return specific[0] || category || undefined;
}

/** These identities may be stored under VINHO/ESPUMANTE in either snapshot.
 * Fetch candidates without an exact category predicate, then validate rows.
 */
export function retailCategoryQueryPattern(value: unknown): string | undefined {
  return !value || ["SIDRA", "FILTRADO", "FRISANTE"].includes(norm(value))
    ? undefined : String(value);
}

export function explicitRetailCategory(question: string): string | undefined {
  const excluded = "(?:SIDRAS?|FILTRAD[OA]S?|ESPUMANTES?|FRISANTES?|CHAMPAGNES?)";
  const q = norm(question).replace(/\bNAO\s+FILTRAD[OA]S?\b/g, " ").replace(new RegExp(
    `\\b(?:SEM|EXCLUINDO|EXCLUIR|NAO INCLUIR)\\s+(?:(?:OS|AS)\\s+)?${excluded}(?:\\s*(?:,|E|OU)\\s*(?:(?:OS|AS)\\s+)?${excluded})*`, "g",
  ), " ");
  const categories = [
    /\bESPUMANTES?\b/.test(q) ? "ESPUMANTE" : "",
    /\bSIDRAS?\b/.test(q) ? "SIDRA" : "",
    /\bFILTRAD[OA]S?\b/.test(q) ? "FILTRADO" : "",
    /\bFRISANTES?\b/.test(q) ? "FRISANTE" : "",
    /\bCHAMPAGNES?\b/.test(q) ? "CHAMPAGNE" : "",
  ].filter(Boolean);
  return categories.length === 1 ? categories[0] : undefined;
}
