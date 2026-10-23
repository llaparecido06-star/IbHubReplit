// Keep byte-identical with ibhub/lib/eventInvite/copy.ts (parity test).
export type InviteCopy = {
  eyebrow: string; title: string; body: string; when: string; cta: string;
  dismiss: string; close: string; error: string; retry: string; label: string;
};

export const INVITE_COPY: Record<"pt" | "en" | "es" | "fr" | "it", InviteCopy> = {
  pt: {
    eyebrow: "Convite ibhub", title: "O Futuro no Mercado de Vinhos",
    body: "Participe do lançamento do ibhub, a rede profissional de quem vive o mercado do vinho. Evento online e gratuito.",
    when: "28 de outubro às 15h (horário de Brasília)", cta: "Quero participar", dismiss: "Agora não",
    close: "Fechar", error: "Não foi possível abrir o link. Tente novamente.", retry: "Tentar novamente",
    label: "Convite para o lançamento do ibhub",
  },
  en: {
    eyebrow: "ibhub invitation", title: "The Future of the Wine Market",
    body: "Join the launch of ibhub, the professional network for people in the wine industry. Online and free event.",
    when: "October 28 at 3 PM (Brasília time)", cta: "I want to join", dismiss: "Not now",
    close: "Close", error: "We could not open the link. Please try again.", retry: "Try again",
    label: "Invitation to the ibhub launch",
  },
  es: {
    eyebrow: "Invitación ibhub", title: "El Futuro del Mercado del Vino",
    body: "Participa en el lanzamiento de ibhub, la red profesional de quienes viven el mercado del vino. Evento online y gratuito.",
    when: "28 de octubre a las 15 h (hora de Brasilia)", cta: "Quiero participar", dismiss: "Ahora no",
    close: "Cerrar", error: "No se pudo abrir el enlace. Inténtalo de nuevo.", retry: "Intentar de nuevo",
    label: "Invitación al lanzamiento de ibhub",
  },
  fr: {
    eyebrow: "Invitation ibhub", title: "L'avenir du marché du vin",
    body: "Participez au lancement d'ibhub, le réseau professionnel des acteurs du monde du vin. Événement en ligne et gratuit.",
    when: "28 octobre à 15 h (heure de Brasilia)", cta: "Je veux participer", dismiss: "Pas maintenant",
    close: "Fermer", error: "Impossible d'ouvrir le lien. Veuillez réessayer.", retry: "Réessayer",
    label: "Invitation au lancement d'ibhub",
  },
  it: {
    eyebrow: "Invito ibhub", title: "Il futuro del mercato del vino",
    body: "Partecipa al lancio di ibhub, la rete professionale di chi vive il mercato del vino. Evento online e gratuito.",
    when: "28 ottobre alle 15 (ora di Brasília)", cta: "Voglio partecipare", dismiss: "Non ora",
    close: "Chiudi", error: "Impossibile aprire il link. Riprova.", retry: "Riprova",
    label: "Invito al lancio di ibhub",
  },
};

export function getInviteCopy(lang: string | null | undefined): InviteCopy {
  const code = String(lang ?? "").toLowerCase().split(/[-_]/)[0];
  return (INVITE_COPY as Record<string, InviteCopy>)[code] ?? INVITE_COPY.pt;
}
