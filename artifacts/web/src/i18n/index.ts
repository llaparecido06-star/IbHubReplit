import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import pt from "./locales/pt";
import en from "./locales/en";
import es from "./locales/es";
import it from "./locales/it";
import fr from "./locales/fr";
import { ptPages } from "./locales/pt_pages";
import { enPages } from "./locales/en_pages";
import { esPages } from "./locales/es_pages";
import { itPages } from "./locales/it_pages";
import { frPages } from "./locales/fr_pages";
import { ptAdmin } from "./locales/pt_admin";
import { enAdmin } from "./locales/en_admin";
import { esAdmin } from "./locales/es_admin";
import { itAdmin } from "./locales/it_admin";
import { frAdmin } from "./locales/fr_admin";

const savedLang = (typeof localStorage !== "undefined" ? localStorage.getItem("ibhub_lang") : null) ?? "pt";
export const SUPPORTED_LOCALES = ["pt", "en", "es", "fr", "it"] as const;
export function normalizeLocale(value: unknown): (typeof SUPPORTED_LOCALES)[number] {
  const code = String(value ?? "").toLowerCase().trim().split("-")[0];
  return (SUPPORTED_LOCALES as readonly string[]).includes(code) ? code as typeof SUPPORTED_LOCALES[number] : "pt";
}

i18n
  .use(initReactI18next)
  .init({
    resources: {
      pt: { translation: { ...pt, ...ptPages, ...ptAdmin } },
      en: { translation: { ...en, ...enPages, ...enAdmin } },
      es: { translation: { ...es, ...esPages, ...esAdmin } },
      it: { translation: { ...it, ...itPages, ...itAdmin } },
      fr: { translation: { ...fr, ...frPages, ...frAdmin } },
    },
    lng: normalizeLocale(savedLang),
    fallbackLng: "pt",
    interpolation: { escapeValue: false },
  });

export default i18n;
