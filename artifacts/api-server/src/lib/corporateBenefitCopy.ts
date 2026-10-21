export type CorporateBenefitEvent = "removed" | "assigned" | "balance_changed";
const copy = {
  pt: {
    removed: ["Vínculo corporativo encerrado", "Seu vínculo com uma licença corporativa foi encerrado."],
    assigned: ["Licença corporativa disponível", "Sua licença corporativa está disponível."],
    balance_changed: ["Créditos corporativos redistribuídos", "Os saldos corporativos disponíveis foram redistribuídos entre os beneficiários ativos."],
    footer: "Confira seus acessos e saldos na sua conta. Seu plano e seus créditos pessoais não foram alterados.",
  },
  en: {
    removed: ["Corporate license link ended", "Your link to a corporate license has ended."],
    assigned: ["Corporate license available", "Your corporate license is available."],
    balance_changed: ["Corporate credits redistributed", "Available corporate balances have been redistributed among active beneficiaries."],
    footer: "Check your access and balances in your account. Your personal plan and credits have not been changed.",
  },
  es: {
    removed: ["Vínculo corporativo finalizado", "Tu vínculo con una licencia corporativa ha finalizado."],
    assigned: ["Licencia corporativa disponible", "Tu licencia corporativa está disponible."],
    balance_changed: ["Créditos corporativos redistribuidos", "Los saldos corporativos disponibles se han redistribuido entre los beneficiarios activos."],
    footer: "Consulta tus accesos y saldos en tu cuenta. Tu plan y tus créditos personales no se han modificado.",
  },
  fr: {
    removed: ["Rattachement professionnel terminé", "Votre rattachement à une licence d’entreprise a pris fin."],
    assigned: ["Licence d’entreprise disponible", "Votre licence d’entreprise est disponible."],
    balance_changed: ["Crédits d’entreprise redistribués", "Les soldes d’entreprise disponibles ont été redistribués entre les bénéficiaires actifs."],
    footer: "Consultez vos accès et soldes dans votre compte. Votre forfait et vos crédits personnels n’ont pas été modifiés.",
  },
  it: {
    removed: ["Collegamento aziendale terminato", "Il tuo collegamento a una licenza aziendale è terminato."],
    assigned: ["Licenza aziendale disponibile", "La tua licenza aziendale è disponibile."],
    balance_changed: ["Crediti aziendali ridistribuiti", "I saldi aziendali disponibili sono stati ridistribuiti tra i beneficiari attivi."],
    footer: "Controlla i tuoi accessi e saldi nel tuo account. Il tuo piano e i tuoi crediti personali non sono stati modificati.",
  },
} as const;
export function corporateBenefitCopy(language: unknown, event: CorporateBenefitEvent) {
  const key = typeof language === "string" ? language.toLowerCase().split(/[-_]/)[0] : "pt";
  const locale = copy[key as keyof typeof copy] ?? copy.pt;
  const [title,body] = locale[event];
  return { title, body: `${body} ${locale.footer}` };
}
export function corporateBenefitHtml(language: unknown,event: CorporateBenefitEvent) {
  const c = corporateBenefitCopy(language,event);
  const escape = (s:string) => s.replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]!));
  return `<h2>${escape(c.title)}</h2><p>${escape(c.body)}</p><p>ibhub</p>`;
}
