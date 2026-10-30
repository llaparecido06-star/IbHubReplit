import { afterBrazilBusinessDays } from "./brazilBusinessDays.js";
import { normalizeEmailLocale } from "./emailLocalization.js";

export type CustomerModule = "ai" | "market" | "presentations";
export type UsageState = { started_at: string; first_used_at: string | null; last_used_at: string | null };
export function usageTrigger(state: UsageState, now = new Date()) {
  if (!state.first_used_at && Date.parse(afterBrazilBusinessDays(new Date(state.started_at), 2)) <= now.getTime())
    return { kind: "no_first_use" as const, baseline: state.started_at };
  if (state.last_used_at && Date.parse(afterBrazilBusinessDays(new Date(state.last_used_at), 7)) <= now.getTime())
    return { kind: "inactive" as const, baseline: state.last_used_at };
  return null;
}
const TEXT = {
  pt: { no_first_use: ["Vamos começar no ibhub?", "Escolha um dos recursos disponíveis no seu plano. Se precisar de ajuda, estamos à disposição."],
    inactive: ["Que tal voltar ao ibhub?", "Explore os recursos disponíveis para você e retome sua próxima pesquisa ou leitura."],
    release: ["Novidade disponível no ibhub", "Há uma atualização em um recurso ao qual você tem acesso."],
    open: "Acessar o ibhub", unsubscribe: "Parar e-mails de acompanhamento e novidades" },
  en: { no_first_use: ["Ready to start with ibhub?", "Choose a feature included in your plan. We are here if you need help."],
    inactive: ["Come back to ibhub", "Explore the features available to you and continue your next research or reading."],
    release: ["An ibhub update is available", "A feature you have access to has been updated."],
    open: "Open ibhub", unsubscribe: "Stop follow-up and update emails" },
  es: { no_first_use: ["¿Empezamos en ibhub?", "Elige un recurso disponible en tu plan. Estamos a tu disposición si necesitas ayuda."],
    inactive: ["Vuelve a ibhub", "Explora los recursos disponibles para ti y retoma tu próxima investigación o lectura."],
    release: ["Novedad disponible en ibhub", "Hay una actualización en un recurso al que tienes acceso."],
    open: "Acceder a ibhub", unsubscribe: "Dejar de recibir seguimiento y novedades" },
  fr: { no_first_use: ["Prêt à démarrer sur ibhub ?", "Choisissez une fonctionnalité de votre forfait. Nous sommes à votre disposition."],
    inactive: ["Revenez sur ibhub", "Explorez vos fonctionnalités et reprenez votre prochaine recherche ou lecture."],
    release: ["Une nouveauté est disponible sur ibhub", "Une fonctionnalité à laquelle vous avez accès a été mise à jour."],
    open: "Ouvrir ibhub", unsubscribe: "Arrêter les e-mails de suivi et de nouveautés" },
  it: { no_first_use: ["Iniziamo con ibhub?", "Scegli una funzione del tuo piano. Siamo a disposizione se hai bisogno di aiuto."],
    inactive: ["Torna su ibhub", "Esplora le funzioni disponibili e riprendi la tua prossima ricerca o lettura."],
    release: ["Una novità è disponibile su ibhub", "Una funzione a cui hai accesso è stata aggiornata."],
    open: "Apri ibhub", unsubscribe: "Interrompi le e-mail di accompagnamento e novità" },
};
export function customerCommsCopy(lang: unknown, kind: "release" | "no_first_use" | "inactive") {
  const copy = TEXT[normalizeEmailLocale(lang)];
  return { title: copy[kind][0], body: copy[kind][1], open: copy.open, unsubscribe: copy.unsubscribe };
}
export function safeCommsPath(path: string) {
  return /^\/(?!\/)[a-zA-Z0-9/_?=&%.-]*$/.test(path) && !/%(?:2f|5c|0[ad])/i.test(path);
}
