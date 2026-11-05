/** Standardized Retail physical columns. Do not infer geography, grapes or
 * packaging from a commercial name, a barcode, or another temporal source. */
export const RETAIL_NEW_DIMENSIONS = {
  regiao: { column: "REGIAO", label: "região" },
  doc: { column: "DOC", label: "DOC/denominação" },
  uva: { column: "UVA", label: "uva" },
  tipo_espumante: { column: "TIPO ESPUMANTE", label: "classificação de espumante" },
  formato_embalagem: { column: "FORMATO EMBALAGEM", label: "formato da embalagem" },
} as const;

export const retailDimensionText = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function matchesRetailNewDimensions(row: Record<string, any>, args: Record<string, any>): boolean {
  return Object.entries(RETAIL_NEW_DIMENSIONS).every(([key, { column }]) => {
    if (!args[key]) return true;
    const actual = retailDimensionText(row[column]), requested = retailDimensionText(args[key]);
    // Region and DOC identify the physical geographic field, never a free-text
    // name match. Styles and packaging can be labels containing several terms.
    return requested && (["regiao", "doc"].includes(key) ? actual === requested
      : ` ${actual} `.includes(` ${requested} `));
  });
}

/** Server-side protection for explicit dimension syntax, independent of the
 * model's proposed grouping. No list of specific wine regions or grape names. */
export function applyRetailNewDimensionConstraints(args: Record<string, any>, question: string): void {
  const q = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const products = /\b(?:SKU[S]?|ROTULOS?|PRODUTOS?|ITENS)\b/.test(q);
  const groups: Array<[RegExp, string]> = [
    [/\b(?:REGIOES|REGIONS|REGIONES|REGIONI)\b|\bPOR REGIAO\b/, "regiao"],
    [/\b(?:DOCS|DENOMINACOES|APELACOES)\b|\bPOR DOC\b/, "doc"],
    [/\b(?:UVAS|CASTAS|VARIEDADES)\b|\bPOR (?:UVA|CASTA)\b/, "uva"],
    [/\b(?:TIPOS|ESTILOS|CLASSIFICACOES) DE ESPUMANTES?\b/, "tipo_espumante"],
    [/\bFORMATOS? DE EMBALAGE(?:M|NS)\b|\bPOR EMBALAGEM\b/, "formato_embalagem"],
  ];
  const selected = groups.filter(([pattern]) => pattern.test(q));
  if (selected.length === 1 && !products && !/\b(?:MARCAS|EMPRESAS|FABRICANTES)\b/.test(q)) {
    args.group_by = selected[0][1];
    args.result_kind = "ranking";
    // A geographic or grape ranking must not retain the old default price band.
    if (args.segmento && !/^[A-J]$/.test(String(args.segmento))) delete args.segmento;
  }
  const syntax: Array<[string, string]> = [
    ["regiao", "REGIAO"], ["doc", "DOC|DENOMINACAO|APELACAO"],
    ["uva", "UVA|CASTA|VARIEDADE"], ["tipo_espumante", "ESTILO(?: DE ESPUMANTE)?"],
    ["formato_embalagem", "FORMATO (?:DE )?EMBALAGEM"],
  ];
  for (const [key, words] of syntax) {
    const match = q.match(new RegExp(`\\b(?:${words})\\s*(?::|=|\\bDE\\b|\\bDA\\b|\\bDO\\b)?\\s+([^?!;\\n]+)`));
    if (!match) continue;
    const value = match[1].split(/\.(?=\s|$)|\s+(?:COM|ENTRE|ATE|ACIMA|ABAIXO|POR|EM|NO|NA|NOS|NAS|ORDENAD[OA]S?|DO MES|DA BASE)\b|,\s*|\s+E\s+(?:DA |DO |DE )?(?:REGIAO|DOC|UVA|CASTA|ESTILO|FORMATO)\b/)[0].trim();
    if (!value || /^(?:QUAIS|QUAL|MAIS|MENOS|DAS|DOS|DOS VINHOS)$/.test(value)) continue;
    args[key] = value;
    // Recover from a misclassification of that SAME explicitly typed value.
    for (const wrong of ["marca", "fabricante", "descricao", "segmento",
      ...syntax.filter(([other, marker]) => other !== key && !new RegExp(`\\b(?:${marker})\\b`).test(q)).map(([other]) => other)]) {
      if (retailDimensionText(args[wrong]) === retailDimensionText(value)) delete args[wrong];
    }
  }
  if (args.group_by === "tipo_espumante" || args.tipo_espumante) {
    args.categoria ??= "ESPUMANTE";
  }
  if (/\bEMPRESAS\b/.test(q) && !products && selected.length === 0) {
    args.group_by = "fabricante"; args.result_kind = "ranking";
  }
}

export function formatRetailNewScope(args: Record<string, any>): string[] {
  return Object.entries(RETAIL_NEW_DIMENSIONS).flatMap(([key, { label }]) =>
    args[key] ? [`${label}: ${String(args[key])}`] : []);
}

export function retailProductDimensionDetails(row: Record<string, any>): string[] {
  return Object.entries(RETAIL_NEW_DIMENSIONS).flatMap(([key, { column, label }]) => {
    const value = retailDimensionText(row[column]);
    if (["", "-", "OUTROS", "NAO APLICADO", "NAO INFORMADO"].includes(value)) return [];
    if (key === "tipo_espumante" && !/ESPUMANTE|CHAMPAGNE|FRISANTE/.test(retailDimensionText(row.CATEGORIA))) return [];
    return [`${label}: ${String(row[column])}`];
  });
}

export function retailStyleClassificationNote(args: Record<string, any>): string {
  return args.group_by === "tipo_espumante" || args.tipo_espumante
    ? "**Classificações conforme a fonte; estilos agrupados não podem ser separados nesta análise.**\n" : "";
}

/** Source coverage is not a sales trend or evidence of absent products. */
export function retailDimensionCoverage(rows: Record<string, any>[], args: Record<string, any>): string {
  const dimension = RETAIL_NEW_DIMENSIONS[args.group_by as keyof typeof RETAIL_NEW_DIMENSIONS];
  if (!dimension) return "";
  const missing = rows.filter(row => ["", "-", "OUTROS", "NAO APLICADO", "NAO INFORMADO"]
    .includes(retailDimensionText(row[dimension.column]))).length;
  return missing ? `**Cobertura parcial de ${dimension.label}: ${missing} de ${rows.length} registros elegíveis não têm classificação informada e não entram neste ranking. As participações se referem aos registros classificados, não ao mercado inteiro.**\n` : "";
}
