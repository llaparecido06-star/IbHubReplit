export type CorporateBenefitEvent = "removed" | "assigned" | "balance_changed" | "commercial_updated" | "suspended" | "resumed" | "ended";
const copy = {
  pt: {
    suspended: ["Contrato corporativo suspenso", "Seus benefícios corporativos foram suspensos. Os saldos foram preservados, sem acumular cotas durante a suspensão."],
    resumed: ["Contrato corporativo retomado", "Seus benefícios corporativos foram reativados. No mesmo ciclo, permanece o saldo restante; em outro ciclo, vale somente a cota do ciclo atual."],
    ended: ["Contrato corporativo encerrado", "Seus benefícios corporativos foram encerrados e os saldos corporativos zerados. Não haverá novas cotas deste contrato."],
    commercial_updated: ["Contrato corporativo atualizado", "Uma alteração aprovada do seu contrato corporativo entrou em vigor."],
    removed: ["Vínculo corporativo encerrado", "Seu vínculo com uma licença corporativa foi encerrado."],
    assigned: ["Licença corporativa disponível", "Sua licença corporativa está disponível."],
    balance_changed: ["Créditos corporativos redistribuídos", "Os saldos corporativos disponíveis foram redistribuídos entre os beneficiários ativos."],
    footer: "Confira seus acessos e saldos na sua conta. Seu plano e seus créditos pessoais não foram alterados.",
  },
  en: {
    suspended: ["Corporate contract suspended", "Your corporate benefits have been suspended. Balances are preserved; quotas do not accumulate during suspension."],
    resumed: ["Corporate contract resumed", "Your corporate benefits have been reactivated. Within the same cycle, the remaining balance is preserved; in a later cycle, only the current cycle quota applies."],
    ended: ["Corporate contract ended", "Your corporate benefits have ended and corporate balances have been zeroed. This contract will not issue further quotas."],
    commercial_updated: ["Corporate contract updated", "An approved change to your corporate contract has taken effect."],
    removed: ["Corporate license link ended", "Your link to a corporate license has ended."],
    assigned: ["Corporate license available", "Your corporate license is available."],
    balance_changed: ["Corporate credits redistributed", "Available corporate balances have been redistributed among active beneficiaries."],
    footer: "Check your access and balances in your account. Your personal plan and credits have not been changed.",
  },
  es: {
    suspended: ["Contrato corporativo suspendido", "Tus beneficios corporativos se han suspendido. Los saldos se conservan, sin acumular cuotas durante la suspensión."],
    resumed: ["Contrato corporativo reactivado", "Tus beneficios corporativos se han reactivado. En el mismo ciclo se conserva el saldo restante; en otro ciclo solo corresponde la cuota del ciclo actual."],
    ended: ["Contrato corporativo finalizado", "Tus beneficios corporativos han finalizado y los saldos corporativos se han puesto a cero. Este contrato no generará nuevas cuotas."],
    commercial_updated: ["Contrato corporativo actualizado", "Ha entrado en vigor un cambio aprobado en tu contrato corporativo."],
    removed: ["Vínculo corporativo finalizado", "Tu vínculo con una licencia corporativa ha finalizado."],
    assigned: ["Licencia corporativa disponible", "Tu licencia corporativa está disponible."],
    balance_changed: ["Créditos corporativos redistribuidos", "Los saldos corporativos disponibles se han redistribuido entre los beneficiarios activos."],
    footer: "Consulta tus accesos y saldos en tu cuenta. Tu plan y tus créditos personales no se han modificado.",
  },
  fr: {
    suspended: ["Contrat d’entreprise suspendu", "Vos avantages professionnels ont été suspendus. Les soldes sont conservés, sans cumul des quotas pendant la suspension."],
    resumed: ["Contrat d’entreprise réactivé", "Vos avantages professionnels ont été réactivés. Dans le même cycle, le solde restant est conservé ; dans un autre cycle, seul le quota du cycle actuel s’applique."],
    ended: ["Contrat d’entreprise terminé", "Vos avantages professionnels ont pris fin et les soldes d’entreprise ont été remis à zéro. Ce contrat ne générera plus de quotas."],
    commercial_updated: ["Contrat d’entreprise mis à jour", "Une modification approuvée de votre contrat d’entreprise est entrée en vigueur."],
    removed: ["Rattachement professionnel terminé", "Votre rattachement à une licence d’entreprise a pris fin."],
    assigned: ["Licence d’entreprise disponible", "Votre licence d’entreprise est disponible."],
    balance_changed: ["Crédits d’entreprise redistribués", "Les soldes d’entreprise disponibles ont été redistribués entre les bénéficiaires actifs."],
    footer: "Consultez vos accès et soldes dans votre compte. Votre forfait et vos crédits personnels n’ont pas été modifiés.",
  },
  it: {
    suspended: ["Contratto aziendale sospeso", "I tuoi vantaggi aziendali sono stati sospesi. I saldi sono conservati, senza accumulare quote durante la sospensione."],
    resumed: ["Contratto aziendale riattivato", "I tuoi vantaggi aziendali sono stati riattivati. Nello stesso ciclo si conserva il saldo residuo; in un altro ciclo si applica solo la quota del ciclo attuale."],
    ended: ["Contratto aziendale terminato", "I tuoi vantaggi aziendali sono terminati e i saldi aziendali sono stati azzerati. Questo contratto non genererà nuove quote."],
    commercial_updated: ["Contratto aziendale aggiornato", "Una modifica approvata al tuo contratto aziendale è entrata in vigore."],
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
