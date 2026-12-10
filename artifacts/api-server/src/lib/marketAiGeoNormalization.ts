// Normalização de países, regiões e aliases geográficos nas perguntas e nos resultados.


// ── Helpers ───────────────────────────────────────────────────────────────────

export function normalizePaisOrigem(nome: string): string {
  if (!nome) return nome;
  const n = nome.replace(/\./g, "").trim().toUpperCase();
  const MAP: Record<string, string> = {
    "BRASIL": "BRASIL", "BRAZIL": "BRASIL", "BR": "BRASIL",
    "ARGENTINA": "ARGENTINA", "CHILE": "CHILE", "URUGUAI": "URUGUAI", "URUGUAY": "URUGUAI",
    "FRANCA": "FRANÇA", "FRANCE": "FRANÇA", "ITÁLIA": "ITÁLIA", "ITALY": "ITÁLIA", "ITALIA": "ITÁLIA",
    "ESPANHA": "ESPANHA", "SPAIN": "ESPANHA", "ESPAÑA": "ESPANHA",
    "PORTUGAL": "PORTUGAL", "ALEMANHA": "ALEMANHA", "GERMANY": "ALEMANHA",
    "EUA": "EUA", "USA": "EUA", "US": "EUA", "UNITED STATES": "EUA",
    "ESTADOS UNIDOS": "EUA", "UNITED STATES OF AMERICA": "EUA",
    "AFRICA DO SUL": "ÁFRICA DO SUL", "SOUTH AFRICA": "ÁFRICA DO SUL",
    "AUSTRÁLIA": "AUSTRÁLIA", "AUSTRALIA": "AUSTRÁLIA",
    "NOVA ZELÂNDIA": "NOVA ZELÂNDIA", "NEW ZEALAND": "NOVA ZELÂNDIA",
    "CHINA": "CHINA", "COLÔMBIA": "COLÔMBIA", "COLOMBIA": "COLÔMBIA",
    "PERU": "PERU", "MÉXICO": "MÉXICO", "MEXICO": "MÉXICO",
    "PANAMA": "PANAMÁ", "PANAMÁ": "PANAMÁ",
    "REINO UNIDO": "REINO UNIDO", "UK": "REINO UNIDO", "UNITED KINGDOM": "REINO UNIDO",
    "PAÍSES BAIXOS": "PAÍSES BAIXOS", "NETHERLANDS": "PAÍSES BAIXOS", "HOLANDA": "PAÍSES BAIXOS",
    "OUTROS": "OUTROS", "OUTROS (SEM ESPECIFICAÇÃO)": "OUTROS",
    "FR GERMANY": "GERMANY", "DEUTSCHLAND": "GERMANY",
    "AUSTRIA": "ÁUSTRIA", "ÁUSTRIA": "ÁUSTRIA",
    "BELGIUM": "BÉLGICA", "BÉLGICA": "BÉLGICA", "BELGICA": "BÉLGICA",
    "HUNGARY": "HUNGRIA", "HUNGRIA": "HUNGRIA",
    "GREECE": "GRÉCIA", "GRÉCIA": "GRÉCIA", "GRECIA": "GRÉCIA",
    "SWITZERLAND": "SUÍÇA", "SUÍÇA": "SUÍÇA", "SUICA": "SUÍÇA",
    "JAPAN": "JAPÃO", "JAPÃO": "JAPÃO", "JAPAO": "JAPÃO",
    "CANADA": "CANADÁ", "CANADÁ": "CANADÁ",
    "GEORGIA": "GEÓRGIA", "GEÓRGIA": "GEÓRGIA",
    "MOLDOVA": "MOLDÁVIA", "MOLDÁVIA": "MOLDÁVIA", "MOLDAVIA": "MOLDÁVIA",
    "ROMANIA": "ROMÊNIA", "ROMÊNIA": "ROMÊNIA", "ROMENIA": "ROMÊNIA",
    "BULGARIA": "BULGÁRIA", "BULGÁRIA": "BULGÁRIA",
    "CROATIA": "CROÁCIA", "CROÁCIA": "CROÁCIA", "CROACIA": "CROÁCIA",
    "SLOVENIA": "ESLOVÊNIA", "ESLOVÊNIA": "ESLOVÊNIA",
    "TURKEY": "TURQUIA", "TURQUIA": "TURQUIA",
    "RUSSIA": "RÚSSIA", "RÚSSIA": "RÚSSIA",
    "POLAND": "POLÔNIA", "POLÔNIA": "POLÔNIA", "POLONIA": "POLÔNIA",
    "DENMARK": "DINAMARCA", "DINAMARCA": "DINAMARCA",
    "SWEDEN": "SUÉCIA", "SUÉCIA": "SUÉCIA", "SUECIA": "SUÉCIA",
    "NORWAY": "NORUEGA", "NORUEGA": "NORUEGA",
    "ISRAEL": "ISRAEL", "LEBANON": "LÍBANO", "LÍBANO": "LÍBANO",
    "MOROCCO": "MARROCOS", "MARROCOS": "MARROCOS",
    "IRELAND": "IRLANDA", "IRLANDA": "IRLANDA",
    "FINLAND": "FINLÂNDIA", "FINLÂNDIA": "FINLÂNDIA",
    "CZECH REPUBLIC": "TCHÉQUIA", "CZECHIA": "TCHÉQUIA", "TCHÉQUIA": "TCHÉQUIA",
    "GLOBAL": "GLOBAL (AGREGADO)",
  };
  return MAP[n] ?? nome;
}

/**
 * A base market_global tem países gravados em idiomas misturados
 * ("França"/"France", "Itália"/"Italy"). Normaliza os nomes e FUNDE as
 * linhas duplicadas: soma share% e volume, recalcula o preço médio
 * ponderado pelo volume e reordena por share.
 */
export function mergeCountryRows(rows: any[]): any[] {
  if (!rows?.length) return rows;
  const byName = new Map<string, any>();
  for (const r of rows) {
    const raw = String(r.entity ?? "").trim();
    if (!raw) { byName.set(`__raw_${byName.size}`, { ...r }); continue; }
    const canon = normalizePaisOrigem(raw);
    const key = canon.toUpperCase();
    const prev = byName.get(key);
    if (!prev) { byName.set(key, { ...r, entity: canon }); continue; }
    const shareA = Number(prev.share_pct ?? 0), shareB = Number(r.share_pct ?? 0);
    const volA = Number(prev.volume_cx9l ?? 0), volB = Number(r.volume_cx9l ?? 0);
    prev.share_pct = shareA + shareB;
    prev.volume_cx9l = volA + volB;
    if (prev.fob_usd != null || r.fob_usd != null) {
      prev.fob_usd = Number(prev.fob_usd ?? 0) + Number(r.fob_usd ?? 0);
    }
  }
  const merged = [...byName.values()]
    .map(row => {
      const fob = Number(row.fob_usd);
      const volume = Number(row.volume_cx9l);
      return Number.isFinite(fob) && Number.isFinite(volume) && volume > 0
        ? { ...row, avg_price_c9l: fob / volume }
        : row;
    })
    .sort((a, b) => Number(b.share_pct ?? 0) - Number(a.share_pct ?? 0));
  merged.forEach((r, i) => { if (r.rank != null) r.rank = i + 1; });
  return merged;
}

// ── Aliases geográficos ───────────────────────────────────────────────────────
// O usuário pode escrever variações ("brazil", "br", "eua", "usa"). Cada base
// armazena nomes de países num idioma próprio (verificado no banco):
//   • inglês: EXP_ARGENTINA, EXP_CHILE, IMP_MEXICO, IMP_PERU ("BRAZIL", "GERMANY", "U.S.A")
//   • português: todas as demais ("BRASIL", "ALEMANHA", "ESTADOS UNIDOS")
// Normalizamos o valor do filtro para o idioma da base ANTES das RPCs (ILIKE).
const TABLE_GEO_LANG: Record<string, "pt" | "en"> = {
  EXP_ARGENTINA: "en", EXP_CHILE: "en", IMP_MEXICO: "en", IMP_PERU: "en",
};

// canônico → { variações aceitas, nome pt, nome en }
export const GEO_NAMES: Array<{ aliases: string[]; pt: string; en: string }> = [
  { aliases: ["br", "brazil", "brasil"], pt: "BRASIL", en: "BRAZIL" },
  { aliases: ["eua", "usa", "us", "eeuu", "u.s.a", "u.s.a.", "united states", "estados unidos", "estados unidos da america"], pt: "ESTADOS UNIDOS", en: "U.S.A" },
  { aliases: ["uk", "united kingdom", "great britain", "england", "inglaterra", "reino unido", "gra-bretanha"], pt: "REINO UNIDO", en: "UNITED KINGDOM" },
  { aliases: ["germany", "deutschland", "alemania", "alemanha", "fr germany"], pt: "ALEMANHA", en: "GERMANY" },
  { aliases: ["france", "francia", "franca", "frances", "franceses", "francesa", "francesas"], pt: "FRANÇA", en: "FRANCE" },
  { aliases: ["italy", "italia", "italiano", "italianos", "italiana", "italianas"], pt: "ITÁLIA", en: "ITALY" },
  { aliases: ["spain", "espana", "espanha"], pt: "ESPANHA", en: "SPAIN" },
  { aliases: ["portugal"], pt: "PORTUGAL", en: "PORTUGAL" },
  { aliases: ["argentina", "argentino", "argentinos", "argentinas"], pt: "ARGENTINA", en: "ARGENTINA" },
  { aliases: ["chile", "chileno", "chilenos", "chilena", "chilenas", "chilean", "chileans", "chilien", "chilienne", "chiliens", "chiliennes", "cileno", "cilena", "cileni", "cilene"], pt: "CHILE", en: "CHILE" },
  { aliases: ["uruguay", "uruguai"], pt: "URUGUAI", en: "URUGUAY" },
  { aliases: ["paraguay", "paraguai"], pt: "PARAGUAI", en: "PARAGUAY" },
  { aliases: ["mexico", "mejico"], pt: "MÉXICO", en: "MEXICO" },
  { aliases: ["peru"], pt: "PERU", en: "PERU" },
  { aliases: ["colombia"], pt: "COLÔMBIA", en: "COLOMBIA" },
  { aliases: ["ecuador", "equador"], pt: "EQUADOR", en: "ECUADOR" },
  { aliases: ["netherlands", "paises bajos", "paises baixos", "holanda"], pt: "HOLANDA", en: "NETHERLANDS" },
  { aliases: ["switzerland", "suiza", "suica"], pt: "SUÍÇA", en: "SWITZERLAND" },
  { aliases: ["japan", "japon", "japao"], pt: "JAPÃO", en: "JAPAN" },
  { aliases: ["china", "china continental"], pt: "CHINA", en: "CHINA" },
  { aliases: ["south africa", "sudafrica", "africa do sul"], pt: "ÁFRICA DO SUL", en: "SOUTH AFRICA" },
  { aliases: ["australia"], pt: "AUSTRÁLIA", en: "AUSTRALIA" },
  { aliases: ["new zealand", "nueva zelanda", "nova zelandia"], pt: "NOVA ZELÂNDIA", en: "NEW ZEALAND" },
  { aliases: ["canada"], pt: "CANADÁ", en: "CANADA" },
  { aliases: ["russia", "rusia"], pt: "RÚSSIA", en: "RUSSIA" },
  { aliases: ["south korea", "korea", "corea", "coreia", "coreia do sul"], pt: "COREIA DO SUL", en: "SOUTH KOREA" },
  { aliases: ["dominican republic", "republica dominicana", "rep dominicana", "rep. dominicana"], pt: "REPÚBLICA DOMINICANA", en: "DOMINICAN REPUBLIC" },
];

// Exceções por tabela (grafia local diferente do padrão do idioma)
const GEO_TABLE_OVERRIDE: Record<string, Record<string, string>> = {
  EXP_ARGENTINA: { "ESTADOS UNIDOS": "UNITED STATES" }, // não usa "U.S.A"
  // Brasil Importação armazena o país sem cedilha. A RPC faz ILIKE, mas
  // PostgreSQL não considera FRANÇA e FRANCA equivalentes sem unaccent.
  market_brasil_imports: {
    "FRANÇA": "FRANCA",
    "ITÁLIA": "ITALIA",
  },
  // O snapshot de Retail usa os nomes de origem sem acentos (os valores
  // expostos no contrato da ferramenta também são sem acentos).
  market_brasil_retail: {
    "FRANÇA": "FRANCA",
    "ITÁLIA": "ITALIA",
    "ÁFRICA DO SUL": "AFRICA DO SUL",
    "AUSTRÁLIA": "AUSTRALIA",
    "NOVA ZELÂNDIA": "NOVA ZELANDIA",
    "MÉXICO": "MEXICO",
    "COLÔMBIA": "COLOMBIA",
    "SUÍÇA": "SUICA",
    "JAPÃO": "JAPAO",
    "REPÚBLICA DOMINICANA": "REPUBLICA DOMINICANA",
  },
  market_global: {
    "ALEMANHA": "GERMANY",
  },
};

export const GEO_DIM_RE = /pais|país|origem|origen|destino|destination|continente/i;

export const stripAccents = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Normalizes known consumer-label word-order aliases used by Brasil Importação. */
export function normalizeBrasilImportsLabelAlias(value: string): string {
  const normalized = stripAccents(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (normalized === "reservado cyt" || normalized === "cyt reservado") {
    return "CYT Reservado";
  }
  return value;
}

/** Normaliza um valor de filtro geográfico para o idioma da base. */
export function normalizeGeoValue(val: string, tableName: string): string {
  const key = stripAccents(val.trim().toLowerCase());
  const lang = TABLE_GEO_LANG[tableName] ?? "pt";
  for (const g of GEO_NAMES) {
    const match = g.aliases.some(a => stripAccents(a) === key)
      || stripAccents(g.pt.toLowerCase()) === key
      || stripAccents(g.en.toLowerCase()) === key;
    if (match) {
      const canonical = g[lang];
      return GEO_TABLE_OVERRIDE[tableName]?.[canonical] ?? canonical;
    }
  }
  return val;
}
