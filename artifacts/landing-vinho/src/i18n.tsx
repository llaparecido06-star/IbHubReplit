import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { translations } from "./translations";
import { SEO, SEO_LOCALES, SEO_OG_LOCALES, SEO_PATHS, seoUrl } from "./seo";

export type Locale = "pt-BR" | "en" | "es" | "it" | "fr";
const STORAGE_KEY = "ibhub_landing_locale";
const locales: Locale[] = SEO_LOCALES;
const pathToLocale: Record<string, Locale> = { pt: "pt-BR", en: "en", es: "es", it: "it", fr: "fr" };

export function localeRoute(locale: Locale, confirmation = false) {
  return `/${SEO_PATHS[locale]}${confirmation ? "/confirmacao" : ""}`;
}
export function localePath(locale: Locale, confirmation = false) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${base}${localeRoute(locale, confirmation)}`;
}
export function detectLocale(): Locale {
  const urlLocale = pathToLocale[window.location.pathname.replace(import.meta.env.BASE_URL, "").split("/")[0]];
  if (urlLocale) return urlLocale;
  const saved = localStorage.getItem(STORAGE_KEY) as Locale | null;
  if (saved && locales.includes(saved)) return saved;
  const language = navigator.language.toLowerCase();
  if (language.startsWith("pt")) return "pt-BR";
  if (language.startsWith("es")) return "es";
  if (language.startsWith("it")) return "it";
  if (language.startsWith("fr")) return "fr";
  return "en";
}

const I18nContext = createContext<{ locale: Locale; setLocale: (locale: Locale) => void; t: (text: string) => string }>({
  locale: "pt-BR", setLocale: () => undefined, t: (text) => text,
});
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => detectLocale());
  const [location] = useLocation();
  const setLocale = (next: Locale) => { setLocaleState(next); localStorage.setItem(STORAGE_KEY, next); };
  const t = useMemo(() => (text: string) => (translations[locale] as Record<string, string>)[text] || text, [locale]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, locale);
    const metadata = SEO[locale];
    document.documentElement.lang = metadata.lang;
    document.title = metadata.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", metadata.description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", metadata.title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", metadata.description);
    document.querySelector('meta[property="og:locale"]')?.setAttribute("content", SEO_OG_LOCALES[locale]);
    const confirmation = location.endsWith("/confirmacao") || location.endsWith("/confirmacao/");
    const url = seoUrl(locale, confirmation);
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", url);
    document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", metadata.title);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", metadata.description);
    document.querySelector('meta[name="robots"]')?.setAttribute("content", confirmation ? "noindex,follow" : "index,follow");
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((element) => element.remove());
    for (const alternateLocale of SEO_LOCALES) {
      const link = document.createElement("link");
      link.rel = "alternate";
      link.hreflang = alternateLocale;
      link.href = seoUrl(alternateLocale);
      document.head.appendChild(link);
    }
    const xDefault = document.createElement("link");
    xDefault.rel = "alternate";
    xDefault.hreflang = "x-default";
    xDefault.href = import.meta.env.BASE_URL.startsWith("http")
      ? import.meta.env.BASE_URL
      : "https://www.ibhub.com.br/ofuturodomercado/";
    document.head.appendChild(xDefault);
  }, [locale, location]);
  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}
export const useI18n = () => useContext(I18nContext);

export function LanguageSelector() {
  const { locale, setLocale } = useI18n();
  const labels: [Locale, string][] = [["pt-BR", "PT"], ["en", "EN"], ["es", "ES"], ["it", "IT"], ["fr", "FR"]];
  const confirmation = window.location.pathname.endsWith("/confirmacao");
  const search = confirmation ? "" : window.location.search;
  return <nav aria-label="Language selector" className="flex items-center gap-1 rounded-full border border-white/15 bg-black/40 p-1 backdrop-blur-sm">
    {labels.map(([value, label]) => <a key={value} href={`${localePath(value, confirmation)}${search}`} aria-label={`Language: ${label}`} aria-current={locale === value ? "true" : undefined} onClick={() => setLocale(value)} className={`rounded-full px-2 py-1 text-[10px] font-bold tracking-wider transition-colors ${locale === value ? "bg-[#D1A859] text-black" : "text-zinc-300 hover:bg-white/10"}`}>{label}</a>)}
  </nav>;
}