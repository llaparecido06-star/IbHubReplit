export const COUNTRY_TRADE_MIN_YEAR = 2024;

const COUNTRY_TRADE_TABLES = new Set([
  "EXP_BRASIL",
  "EXP_ARGENTINA",
  "EXP_CHILE",
  "EXP_URUGUAI",
  "IMP_COLOMBIA",
  "IMP_EQUADOR",
  "IMP_MEXICO",
  "IMP_PANAMA",
  "IMP_PERU",
  "IMP_REPDOMINICANA",
]);

type IntentYears = {
  ano?: unknown;
  ano_inicio?: unknown;
  ano_fim?: unknown;
  comparison_years?: unknown;
};

function validYear(value: unknown): number | null {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null;
}

export function isCountryTradePeriodRestricted(tableName: string): boolean {
  return COUNTRY_TRADE_TABLES.has(tableName);
}

export function findUnavailableCountryTradeYears(
  tableName: string,
  question: string,
  intent?: IntentYears | null,
): number[] {
  if (!isCountryTradePeriodRestricted(tableName)) return [];

  const years = new Set<number>();
  for (const match of question.matchAll(/\b(?:19|20)\d{2}\b/g)) {
    const year = validYear(match[0]);
    if (year != null && year < COUNTRY_TRADE_MIN_YEAR) years.add(year);
  }

  for (const value of [intent?.ano, intent?.ano_inicio, intent?.ano_fim]) {
    const year = validYear(value);
    if (year != null && year < COUNTRY_TRADE_MIN_YEAR) years.add(year);
  }

  if (Array.isArray(intent?.comparison_years)) {
    for (const value of intent.comparison_years) {
      const year = validYear(value);
      if (year != null && year < COUNTRY_TRADE_MIN_YEAR) years.add(year);
    }
  }

  return [...years].sort((a, b) => a - b);
}

export function constrainCountryTradePeriod<T extends {
  anoMin?: number | null;
  anoMax?: number | null;
}>(tableName: string, period: T): T {
  if (!isCountryTradePeriodRestricted(tableName)) return period;

  return {
    ...period,
    anoMin: Math.max(period.anoMin ?? COUNTRY_TRADE_MIN_YEAR, COUNTRY_TRADE_MIN_YEAR),
  };
}

export function applyCountryTradePeriodToIntent<T extends IntentYears>(
  tableName: string,
  intent: T,
  period: { anoMin?: number | null; anoMax?: number | null },
): T {
  if (!isCountryTradePeriodRestricted(tableName)) return intent;

  const alreadyHasYearScope = intent.ano != null
    || intent.ano_inicio != null
    || intent.ano_fim != null
    || (Array.isArray(intent.comparison_years) && intent.comparison_years.length > 0);
  if (alreadyHasYearScope) return intent;

  return {
    ...intent,
    ano_inicio: Math.max(period.anoMin ?? COUNTRY_TRADE_MIN_YEAR, COUNTRY_TRADE_MIN_YEAR),
    ...(period.anoMax != null ? { ano_fim: period.anoMax } : {}),
  } as T;
}

export function countryTradePeriodUnavailable(
  tableName: string,
  period: { anoMax?: number | null },
  comparisonYears: unknown[] = [],
): boolean {
  if (!isCountryTradePeriodRestricted(tableName)) return false;
  if (period.anoMax != null && period.anoMax < COUNTRY_TRADE_MIN_YEAR) return true;

  return comparisonYears.some(value => {
    const year = validYear(value);
    return year != null && year < COUNTRY_TRADE_MIN_YEAR;
  });
}

export function unavailableCountryTradePeriodMessage(lang: string): string {
  if (lang === "en") {
    return "This market database is available for queries from 2024 onward. Data from 2014–2023 was not queried, and no credit was used. Please ask about 2024 or later.";
  }
  if (lang === "es") {
    return "Esta base de mercado está disponible para consultas desde 2024. No se consultaron datos de 2014–2023 y no se descontaron créditos. Pregunta por 2024 o un año posterior.";
  }
  if (lang === "fr") {
    return "Cette base de marché est disponible pour les recherches à partir de 2024. Les données de 2014–2023 n’ont pas été consultées et aucun crédit n’a été utilisé. Demandez 2024 ou une année ultérieure.";
  }
  if (lang === "it") {
    return "Questa base di mercato è disponibile per le ricerche dal 2024 in poi. I dati 2014–2023 non sono stati consultati e non è stato utilizzato alcun credito. Chiedi il 2024 o un anno successivo.";
  }
  return "Esta base de mercado está disponível para consultas a partir de 2024. Os dados de 2014–2023 não foram consultados e nenhum crédito foi descontado. Peça uma análise de 2024 em diante.";
}
