import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ptBR from "./pt-BR";
import es from "./es";
import en from "./en";
import fr from "./fr";
import it from "./it";

export const LOCALE_STORAGE_KEY = "@ibhub_locale";
export const SUPPORTED_LOCALES = ["pt-BR", "en", "es", "fr", "it"] as const;
export type SupportedLocale = typeof SUPPORTED_LOCALES[number];

/** Keep persisted/database values interoperable while never letting an invalid
 * value make i18next enter an untranslated state. */
export function normalizeLocale(value: unknown): SupportedLocale {
  const code = String(value ?? "").trim().toLowerCase();
  if (code === "pt" || code === "pt-br" || code === "pt_br") return "pt-BR";
  return (SUPPORTED_LOCALES as readonly string[]).includes(code)
    ? code as SupportedLocale
    : "pt-BR";
}

i18n
  .use(initReactI18next)
  .init({
    compatibilityJSON: "v4",
    lng: "pt-BR",
    fallbackLng: "pt-BR",
    resources: {
      "pt-BR": { translation: ptBR },
      es:      { translation: es },
      en:      { translation: en },
      fr:      { translation: fr },
      it:      { translation: it },
    },
    interpolation: { escapeValue: false },
  });

/**
 * Call once at app startup (before rendering).
 * Reads the persisted locale from AsyncStorage and applies it to i18n.
 */
export async function initLocale(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(LOCALE_STORAGE_KEY);
    const locale = normalizeLocale(saved);
    if (locale !== i18n.language) await i18n.changeLanguage(locale);
    // Repair old/invalid values so subsequent boots are deterministic.
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore — default pt-BR stays
  }
}

/**
 * Change app language and persist the selection.
 */
export async function changeLocale(code: string): Promise<void> {
  const locale = normalizeLocale(code);
  await i18n.changeLanguage(locale);
  try {
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch (error) {
    // Do not hide storage failures: callers can show a retry/error state.
    throw error;
  }
}

export default i18n;
