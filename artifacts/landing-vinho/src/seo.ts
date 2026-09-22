export type SeoLocale = "pt-BR" | "en" | "es" | "it" | "fr";

export const SEO_BASE = "https://www.ibhub.com.br/ofuturodomercado/";
export const SEO_LOCALES: SeoLocale[] = ["pt-BR", "en", "es", "it", "fr"];
export const SEO_PATHS: Record<SeoLocale, string> = {
  "pt-BR": "pt", en: "en", es: "es", it: "it", fr: "fr",
};
export const SEO_OG_LOCALES: Record<SeoLocale, string> = {
  "pt-BR": "pt_BR", en: "en_US", es: "es_ES", it: "it_IT", fr: "fr_FR",
};
export function seoUrl(locale: SeoLocale, confirmation = false) {
  return `${SEO_BASE}${SEO_PATHS[locale]}/${confirmation ? "confirmacao/" : ""}`;
}
export const SEO: Record<SeoLocale, { lang: string; title: string; description: string }> = {
  "pt-BR": { lang: "pt-BR", title: "O Futuro do Mercado de Vinhos — Lançamento oficial do IBHub", description: "Participe gratuitamente do lançamento oficial do IBHub em 16 de outubro de 2026." },
  en: { lang: "en", title: "The Future of the Wine Market — IBHub official launch", description: "Join the free official launch of IBHub on October 16, 2026." },
  es: { lang: "es", title: "El futuro del mercado del vino — Lanzamiento de IBHub", description: "Participa gratis en el lanzamiento oficial de IBHub el 16 de octubre de 2026." },
  it: { lang: "it", title: "Il futuro del mercato del vino — Lancio ufficiale di IBHub", description: "Partecipa gratuitamente al lancio ufficiale di IBHub il 16 ottobre 2026." },
  fr: { lang: "fr", title: "L’avenir du marché du vin — Lancement officiel d’IBHub", description: "Participez gratuitement au lancement officiel d’IBHub le 16 octobre 2026." },
};