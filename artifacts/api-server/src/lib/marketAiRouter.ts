/**
 * marketAiRouter.ts
 *
 * Table routing maps for the IA de Mercado feature.
 * Maps (país slug, direção) → SQL table name and supporting metadata.
 */

// ── Slug helper ───────────────────────────────────────────────────────────────
export function toSlug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

// ── TABLE_MAP ─────────────────────────────────────────────────────────────────
// key = "pais_slug+direcao" → tabela física
export const TABLE_MAP: Record<string, string> = {
  "global+importacao":         "market_global",
  "brasil+importacao":         "market_brasil_imports",
  "brasil+exportacao":         "EXP_BRASIL",
  "brasil+retail":             "market_brasil_retail",
  "brasil+ideal360":           "_ideal360",
  "argentina+exportacao":      "EXP_ARGENTINA",
  "chile+exportacao":          "EXP_CHILE",
  "uruguai+exportacao":        "EXP_URUGUAI",
  "colombia+importacao":       "IMP_COLOMBIA",
  "equador+importacao":        "IMP_EQUADOR",
  "mexico+importacao":         "IMP_MEXICO",
  "panama+importacao":         "IMP_PANAMA",
  "peru+importacao":           "IMP_PERU",
  "rep-dominicana+importacao": "IMP_REPDOMINICANA",
  "franca+exportacao":         "wine_imports",
  "franca+importacao":         "wine_imports",
  "italia+exportacao":         "wine_imports",
  "portugal+exportacao":       "wine_imports",
  "espanha+exportacao":        "wine_imports",
  "estados-unidos+exportacao": "wine_imports",
  "estados-unidos+importacao": "wine_imports",
  "china+importacao":          "wine_imports",
  "china+exportacao":          "wine_imports",
  "alemanha+importacao":       "wine_imports",
  "alemanha+exportacao":       "wine_imports",
  "africa-do-sul+exportacao":  "wine_imports",
  "australia+exportacao":      "wine_imports",
  "nova-zelandia+exportacao":  "wine_imports",
};

// ── COUNTRY_FILTER_MAP ────────────────────────────────────────────────────────
// Para tabelas compartilhadas (wine_imports): filtro adicional por país de origem
export const COUNTRY_FILTER_MAP: Record<string, { col: string; val: string } | null> = {
  "global+importacao":         null,  // direção passada via parâmetro ao RPC
  "brasil+importacao":         null,
  "brasil+exportacao":         null,
  "brasil+retail":             null,
  "brasil+ideal360":           null,
  "argentina+exportacao":      null,
  "chile+exportacao":          null,
  "uruguai+exportacao":        null,
  "colombia+importacao":       null,
  "equador+importacao":        null,
  "mexico+importacao":         null,
  "panama+importacao":         null,
  "peru+importacao":           null,
  "rep-dominicana+importacao": null,
  "franca+exportacao":         { col: "pais_de_origem", val: "França" },
  "franca+importacao":         { col: "pais_de_origem", val: "França" },
  "italia+exportacao":         { col: "pais_de_origem", val: "Itália" },
  "portugal+exportacao":       { col: "pais_de_origem", val: "Portugal" },
  "espanha+exportacao":        { col: "pais_de_origem", val: "Espanha" },
  "estados-unidos+exportacao": { col: "pais_de_origem", val: "Estados Unidos" },
  "estados-unidos+importacao": { col: "pais_de_origem", val: "Estados Unidos" },
  "china+exportacao":          { col: "pais_de_origem", val: "China" },
  "china+importacao":          { col: "pais_de_origem", val: "China" },
  "alemanha+exportacao":       { col: "pais_de_origem", val: "Alemanha" },
  "alemanha+importacao":       { col: "pais_de_origem", val: "Alemanha" },
  "africa-do-sul+exportacao":  { col: "pais_de_origem", val: "África do Sul" },
  "australia+exportacao":      { col: "pais_de_origem", val: "Austrália" },
  "nova-zelandia+exportacao":  { col: "pais_de_origem", val: "Nova Zelândia" },
};

// ── PRODUCT_COLUMN ────────────────────────────────────────────────────────────
export const PRODUCT_COLUMN: Record<string, string> = {
  market_global:         "Código HTS",
  wine_imports:          "tipo",
  market_brasil_imports: "DESCRICAO_NCM",
  EXP_BRASIL:            "TIPO",
  EXP_ARGENTINA:         "TIPO",
  EXP_CHILE:             "TYPE",
  EXP_URUGUAI:           "TIPO",
  IMP_COLOMBIA:          "TIPO",
  IMP_EQUADOR:           "TIPO",
  IMP_MEXICO:            "Tipo",
  IMP_PANAMA:            "TIPO",
  IMP_PERU:              "TIPO",
  IMP_REPDOMINICANA:     "TIPO",
};

// ── PERIOD_COLUMN ─────────────────────────────────────────────────────────────
export const PERIOD_COLUMN: Record<string, string> = {
  market_global:         "ANO",   // filtrado via RPC com p_direcao + p_ano_inicio/fim
  wine_imports:          "",      // catálogo sem ano
  market_brasil_imports: "ANO",
  EXP_BRASIL:            "ANO",
  EXP_ARGENTINA:         "",      // coluna "ANO" tem "L - DEC"
  EXP_CHILE:             "",      // DATE = DD/MM/YYYY — filtrado no RPC
  EXP_URUGUAI:           "ANO",
  IMP_COLOMBIA:          "ANO",
  IMP_EQUADOR:           "ANO",
  IMP_MEXICO:            "Ano",
  IMP_PANAMA:            "ANO",
  IMP_PERU:              "ANO",
  IMP_REPDOMINICANA:     "ANO",
};

// ── PARETO_COLUMNS ────────────────────────────────────────────────────────────
export const PARETO_COLUMNS: Record<string, { entityCol: string; volumeCol: string; directionCol: string }> = {
  market_global:         { entityCol: "País de Origem",  volumeCol: "FOB US$", directionCol: "IMP/EXP" },
  wine_imports:          { entityCol: "marca_completa",  volumeCol: "",        directionCol: "" },
  market_brasil_imports: { entityCol: "MARCA RELATORIO", volumeCol: "FOB US$", directionCol: "" },
  EXP_BRASIL:            { entityCol: "DESTINO",         volumeCol: "FOB U$S", directionCol: "" },
  EXP_ARGENTINA:         { entityCol: "Exportador",      volumeCol: "U$S FOB", directionCol: "" },
  EXP_CHILE:             { entityCol: "EXPORTER",        volumeCol: "U$S FOB", directionCol: "" },
  EXP_URUGUAI:           { entityCol: "Exportador",      volumeCol: "U$S FOB", directionCol: "" },
  IMP_COLOMBIA:          { entityCol: "IMPORTADOR",      volumeCol: "FOB U$S", directionCol: "" },
  IMP_EQUADOR:           { entityCol: "IMPORTADOR",      volumeCol: "FOB U$S", directionCol: "" },
  IMP_MEXICO:            { entityCol: "Importador",      volumeCol: "U$S CIF", directionCol: "" },
  IMP_PANAMA:            { entityCol: "IMPORTADOR",      volumeCol: "FOB U$S", directionCol: "" },
  IMP_PERU:              { entityCol: "IMPORTADOR",      volumeCol: "FOB U$S", directionCol: "" },
  IMP_REPDOMINICANA:     { entityCol: "IMPORTADOR",      volumeCol: "FOB U$S", directionCol: "" },
};

// ── PARETO_RPC ────────────────────────────────────────────────────────────────
export const PARETO_RPC: Record<string, string> = {
  market_global:         "market_global_pareto",
  wine_imports:          "market_ai_pareto_wine_imports",
  market_brasil_imports: "market_brasil_imports_pareto",
  EXP_BRASIL:            "market_ai_pareto_exp_brasil",
  EXP_ARGENTINA:         "market_ai_pareto_exp_argentina",
  EXP_CHILE:             "market_ai_pareto_exp_chile",
  EXP_URUGUAI:           "market_ai_pareto_exp_uruguai",
  IMP_COLOMBIA:          "market_ai_pareto_imp_colombia",
  IMP_EQUADOR:           "market_ai_pareto_imp_equador",
  IMP_MEXICO:            "market_ai_pareto_imp_mexico",
  IMP_PANAMA:            "market_ai_pareto_imp_panama",
  IMP_PERU:              "market_ai_pareto_imp_peru",
  IMP_REPDOMINICANA:     "market_ai_pareto_imp_repdominicana",
};

// ── DISTINCT_TIPOS_RPC ────────────────────────────────────────────────────────
export const DISTINCT_TIPOS_RPC: Record<string, string> = {
  wine_imports:          "market_ai_distinct_tipos",
  market_brasil_imports: "market_brasil_imports_distinct_tipos",
  EXP_BRASIL:            "market_ai_distinct_tipos_exp_brasil",
  EXP_ARGENTINA:         "market_ai_distinct_tipos_exp_argentina",
  EXP_CHILE:             "market_ai_distinct_tipos_exp_chile",
  EXP_URUGUAI:           "market_ai_distinct_tipos_exp_uruguai",
  IMP_COLOMBIA:          "market_ai_distinct_tipos_imp_colombia",
  IMP_EQUADOR:           "market_ai_distinct_tipos_imp_equador",
  IMP_MEXICO:            "market_ai_distinct_tipos_imp_mexico",
  IMP_PANAMA:            "market_ai_distinct_tipos_imp_panama",
  IMP_PERU:              "market_ai_distinct_tipos_imp_peru",
  IMP_REPDOMINICANA:     "market_ai_distinct_tipos_imp_repdominicana",
};

// ── DEDICATED_FILTERED_RPC ────────────────────────────────────────────────────
export const DEDICATED_FILTERED_RPC: Record<string, string> = {
  market_global:         "market_global_filtered",
  market_brasil_imports: "market_brasil_imports_filtered",
  EXP_BRASIL:            "market_ai_filtered_exp_brasil",
  EXP_ARGENTINA:         "market_ai_filtered_exp_argentina",
  EXP_CHILE:             "market_ai_filtered_exp_chile",
  EXP_URUGUAI:           "market_ai_filtered_exp_uruguai",
  IMP_COLOMBIA:          "market_ai_filtered_imp_colombia",
  IMP_EQUADOR:           "market_ai_filtered_imp_equador",
  IMP_MEXICO:            "market_ai_filtered_imp_mexico",
  IMP_PANAMA:            "market_ai_filtered_imp_panama",
  IMP_PERU:              "market_ai_filtered_imp_peru",
  IMP_REPDOMINICANA:     "market_ai_filtered_imp_repdominicana",
};

/**
 * Financial trade datasets that can be filtered by an exact row-level unit
 * price. The SQL RPC remains the source of truth for physical columns and
 * permitted dimensions; this map only describes the user-facing metric.
 */
export const TRADE_PRICE_INFO: Record<string, { metric: "FOB" | "CIF" }> = {
  market_global:         { metric: "FOB" },
  market_brasil_imports: { metric: "FOB" },
  EXP_BRASIL:            { metric: "FOB" },
  EXP_ARGENTINA:         { metric: "FOB" },
  EXP_CHILE:             { metric: "FOB" },
  EXP_URUGUAI:           { metric: "FOB" },
  IMP_COLOMBIA:          { metric: "FOB" },
  IMP_EQUADOR:           { metric: "FOB" },
  IMP_MEXICO:            { metric: "CIF" },
  IMP_PANAMA:            { metric: "FOB" },
  IMP_PERU:              { metric: "FOB" },
  IMP_REPDOMINICANA:     { metric: "FOB" },
};

export function getTradePriceInfo(tableName: string): { metric: "FOB" | "CIF" } | null {
  return TRADE_PRICE_INFO[tableName] ?? null;
}

/**
 * Exact logical keys present in each deployed filtered RPC's dimension map.
 * Keep this contract in lockstep with the latest SQL function definition.
 * It is used both to validate ranked dimensions and to reject unknown filters
 * before an RPC can silently ignore them and return a broader ranking.
 */
export const FILTERED_RPC_DIMENSIONS: Record<string, readonly string[]> = {
  market_global: ["pais_origem", "pais_base", "categoria_hts", "codigo_hts"],
  market_brasil_imports: [
    "marca", "rotulo", "pais_origem", "tipo", "segmento", "seg", "uva",
    "regiao", "doc", "continente", "distribuidor", "importador",
    "distribuicao", "tipo_espumantes", "produto", "descricao_ncm", "formato_garrafa",
  ],
  EXP_BRASIL: ["pais_destino", "tipo", "segmento", "estado"],
  // The SQL function still accepts this physical key for compatibility; the
  // base profile intentionally omits it, so intent/server validation rejects
  // brand requests before execution.
  EXP_ARGENTINA: ["exportador", "pais_destino", "tipo", "segmento", "marca"],
  EXP_CHILE: ["exportador", "pais_destino", "tipo", "segmento", "uva", "marca", "cor"],
  EXP_URUGUAI: ["exportador", "pais_destino", "tipo", "segmento", "despachante"],
  IMP_COLOMBIA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_EQUADOR: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "marca"],
  IMP_MEXICO: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_PANAMA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor"],
  IMP_PERU: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "marca"],
  IMP_REPDOMINICANA: ["importador", "pais_origem", "tipo", "segmento", "fornecedor", "cor"],
};

// EXP_ARGENTINA currently passes p_mes_col=NULL to _mkt_filtered_generic, so a
// month constraint would be ignored there. Every table below applies it.
export const FILTERED_RPC_MONTH_TABLES = new Set([
  "market_global",
  "market_brasil_imports",
  "EXP_BRASIL",
  "EXP_CHILE",
  "EXP_URUGUAI",
  "IMP_COLOMBIA",
  "IMP_EQUADOR",
  "IMP_MEXICO",
  "IMP_PANAMA",
  "IMP_PERU",
  "IMP_REPDOMINICANA",
]);

// ── PAIS_LABELS ───────────────────────────────────────────────────────────────
export const PAIS_LABELS: Record<string, string> = {
  "global":          "Global",
  "brasil":          "Brasil",
  "argentina":       "Argentina",
  "chile":           "Chile",
  "colombia":        "Colômbia",
  "equador":         "Equador",
  "mexico":          "México",
  "panama":          "Panamá",
  "peru":            "Peru",
  "rep-dominicana":  "Rep. Dominicana",
  "uruguai":         "Uruguai",
  "franca":          "França",
  "italia":          "Itália",
  "portugal":        "Portugal",
  "espanha":         "Espanha",
  "estados-unidos":  "Estados Unidos",
  "china":           "China",
  "alemanha":        "Alemanha",
  "africa-do-sul":   "África do Sul",
  "australia":       "Austrália",
  "nova-zelandia":   "Nova Zelândia",
};

// ── ACTIVE_TABLES ─────────────────────────────────────────────────────────────
// All unique tables that have distinct tipos RPCs
export const ACTIVE_TABLES = Object.keys(DISTINCT_TIPOS_RPC);

// ── resolveTable ──────────────────────────────────────────────────────────────
export function resolveTable(pais: string, direcao: string): string | null {
  const canonicalDirection = normalizeMarketDirection(direcao);
  if (!canonicalDirection) return null;
  const key = `${toSlug(pais)}+${canonicalDirection}`;
  return TABLE_MAP[key] ?? null;
}

// ── resolveCountryFilter ──────────────────────────────────────────────────────
export function resolveCountryFilter(pais: string, direcao: string): { col: string; val: string } | null {
  const canonicalDirection = normalizeMarketDirection(direcao);
  if (!canonicalDirection) return null;
  const key = `${toSlug(pais)}+${canonicalDirection}`;
  return COUNTRY_FILTER_MAP[key] ?? null;
}

export function normalizeMarketDirection(raw: string): string | null {
  const value = toSlug(raw);
  const aliases: Record<string, string> = {
    importacao: "importacao",
    importacoes: "importacao",
    imports: "importacao",
    import: "importacao",
    exportacao: "exportacao",
    exportacoes: "exportacao",
    exports: "exportacao",
    export: "exportacao",
    retail: "retail",
    varejo: "retail",
    "preco-retail": "retail",
    ideal360: "ideal360",
    "ideal-360": "ideal360",
    "idealbi-360": "ideal360",
  };
  return aliases[value] ?? null;
}

// ── normalizeDimForTable ──────────────────────────────────────────────────────
/**
 * Normalise a logical dimension name to the physical column name used by the
 * given table's RPC.
 *
 * market_brasil_imports exposes user-facing brand terms as labels:
 *   "rotulo"   → MARCA COMPLETA (the wine label visible to consumers)
 *   "marca"    → "rotulo" (same user-facing product concept)
 *   "produtor" → "marca" (MARCA RELATORIO, the producer/company grouping)
 *
 * All other tables pass the dimension through unchanged.
 */
export function normalizeDimForTable(dim: string, tableName: string): string {
  if (tableName === "market_brasil_imports") {
    if (dim === "marca") return "rotulo";
    if (dim === "produtor") return "marca";
  }
  return dim;
}

// ── listPaisesComDirecoes ─────────────────────────────────────────────────────
// These are the only bases exposed by the current web wizard. The catalog
// countries below remain routable internally, but they do not have a complete
// market dataset and must not appear as selectable bases in the clients.
export const MARKET_AI_COUNTRY_ORDER = [
  "Brasil",
  "Global",
  "Argentina",
  "Chile",
  "Colômbia",
  "Equador",
  "México",
  "Panamá",
  "Peru",
  "Rep. Dominicana",
  "Uruguai",
] as const;

// Returns { [paisLabel]: string[] } in the same order used by the web wizard.
export function listPaisesComDirecoes(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const label of MARKET_AI_COUNTRY_ORDER) {
    const paisSlug = toSlug(label);
    const directions = Object.keys(TABLE_MAP)
      .filter(key => key.startsWith(`${paisSlug}+`))
      .map(key => key.slice(paisSlug.length + 1));
    if (directions.length > 0) {
      result[label] = directions;
    }
  }
  return result;
}
