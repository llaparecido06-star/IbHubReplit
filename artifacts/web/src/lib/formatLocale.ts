/**
 * Locale-aware date/number/currency formatting.
 * Maps i18next language codes to browser Intl locale strings.
 */

const LANG_TO_INTL: Record<string, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-ES",
  it: "it-IT",
  fr: "fr-FR",
};

export function intlLocale(lang: string): string {
  return LANG_TO_INTL[lang] ?? "pt-BR";
}

/** Format a date string/Date object using the active locale. */
export function fmtDate(
  value: string | Date,
  options: Intl.DateTimeFormatOptions,
  lang: string,
): string {
  try {
    const d = typeof value === "string" ? new Date(value) : value;
    return d.toLocaleDateString(intlLocale(lang), options);
  } catch {
    return String(value);
  }
}

/** Format a date+time string/Date using the active locale. */
export function fmtDateTime(
  value: string | Date,
  options: Intl.DateTimeFormatOptions,
  lang: string,
): string {
  try {
    const d = typeof value === "string" ? new Date(value) : value;
    return d.toLocaleString(intlLocale(lang), options);
  } catch {
    return String(value);
  }
}

/** Format a time string/Date using the active locale. */
export function fmtTime(
  value: string | Date,
  options: Intl.DateTimeFormatOptions,
  lang: string,
): string {
  try {
    const d = typeof value === "string" ? new Date(value) : value;
    return d.toLocaleTimeString(intlLocale(lang), options);
  } catch {
    return String(value);
  }
}

/** Format a number using the active locale. */
export function fmtNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  lang?: string,
): string {
  return value.toLocaleString(intlLocale(lang ?? "pt"), options);
}

/** Format a BRL currency amount (cents → formatted string). */
export function fmtBRL(centavos: number, lang: string): string {
  return (centavos / 100).toLocaleString(intlLocale(lang), {
    style: "currency",
    currency: "BRL",
  });
}

/** React hook that returns pre-bound formatting functions for the current language. */
export function useLocaleFormat(lang: string) {
  const locale = intlLocale(lang);
  return {
    locale,
    fmtDate: (value: string | Date, options: Intl.DateTimeFormatOptions) =>
      fmtDate(value, options, lang),
    fmtDateTime: (value: string | Date, options: Intl.DateTimeFormatOptions) =>
      fmtDateTime(value, options, lang),
    fmtTime: (value: string | Date, options: Intl.DateTimeFormatOptions) =>
      fmtTime(value, options, lang),
    fmtNumber: (value: number, options?: Intl.NumberFormatOptions) =>
      fmtNumber(value, options, lang),
    fmtBRL: (centavos: number) => fmtBRL(centavos, lang),
  };
}
