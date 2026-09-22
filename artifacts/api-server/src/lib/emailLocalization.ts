export type EmailLocale = "pt" | "en" | "es" | "fr" | "it";

/** Only these locales are ever emitted in transactional mail. */
export function normalizeEmailLocale(value: unknown): EmailLocale {
  const code = typeof value === "string" ? value.trim().toLowerCase().split(/[-_]/)[0] : "";
  return code === "en" || code === "es" || code === "fr" || code === "it" ? code : "pt";
}

export function formatEmailDate(value: string | Date, locale: EmailLocale = "pt"): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const tags: Record<EmailLocale, string> = { pt: "pt-BR", en: "en-US", es: "es-ES", fr: "fr-FR", it: "it-IT" };
  return new Intl.DateTimeFormat(tags[locale], {
    day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo",
  }).format(date);
}

const phrases: Record<Exclude<EmailLocale, "pt">, Record<string, string>> = {
  en: {
    "Redefinição de senha": "Password reset", "Olá!": "Hello!", "Redefinir senha": "Reset password",
    "Bem-vindo(a) à ibhub!": "Welcome to ibhub!", "Para começar": "Get started",
    "Acessar a ibhub": "Open ibhub", "Seu resumo semanal": "Your weekly summary",
    "Sua atividade": "Your activity", "Destaques da plataforma": "Platform highlights",
    "Novas vagas": "New jobs", "Próximos eventos": "Upcoming events", "Abrir a ibhub": "Open ibhub",
    "Novas conexões": "New connections", "Curtidas recebidas": "Likes received", "Comentários recebidos": "Comments received",
    "Sem destaques esta semana.": "No highlights this week.", "Nenhuma vaga nova esta semana.": "No new jobs this week.",
    "Nenhum evento próximo esta semana.": "No upcoming events this week.",
    "Assinatura confirmada": "Subscription confirmed", "Problema com o pagamento": "Payment problem",
    "Cancelamento confirmado": "Cancellation confirmed", "Ação necessária": "Action required",
    "Sua conta foi confirmada com sucesso!": "Your account was confirmed successfully!",
    "Aqui está o que aconteceu na ibhub nos últimos 7 dias.": "Here is what happened at ibhub over the last 7 days.",
    "Você está recebendo este e-mail porque tem uma conta na ibhub.": "You are receiving this email because you have an ibhub account.",
    "Cancelar resumo semanal": "Unsubscribe from weekly summary",
    "Recebemos uma solicitação para redefinir a senha da sua conta na ibhub.": "We received a request to reset your ibhub account password.",
    "Clique no botão abaixo para criar uma nova senha. O link é válido por": "Click the button below to create a new password. This link is valid for",
    "Se você não solicitou a redefinição de senha, ignore este e-mail — sua senha permanece a mesma.": "If you did not request a password reset, ignore this email — your password remains unchanged.",
    "conecte-se com sommeliers, produtores, importadores e distribuidores, acompanhe": "connect with sommeliers, producers, importers and distributors, follow",
    "oportunidades do setor e participe de eventos exclusivos.": "industry opportunities and join exclusive events.",
    "Complete seu perfil profissional": "Complete your professional profile", "Siga conexões do setor": "Follow industry connections",
    "Explore vagas e eventos na aba Oportunidades": "Explore jobs and events in Opportunities",
    "Acesso aos estudos e dados de mercado liberados no seu plano": "Access the market studies and data included in your plan",
    "Acesso aos recursos e conteúdos liberados para o seu plano": "Access the features and content included in your plan",
    "Seu plano ${planName} está ativo. Conheça seus acessos e benefícios.": "Your ${planName} plan is active. See your access and benefits.",
    "Seu acesso já está ativo.": "Your access is now active.", "Bem-vindo ao": "Welcome to",
    "Sua assinatura foi processada e os recursos do plano já estão disponíveis na sua conta.": "Your subscription was processed and the plan features are now available in your account.",
    "Seu plano": "Your plan", "Ciclo mensal": "Monthly cycle", "Ciclo anual": "Annual cycle",
    "Pagamento processado por": "Payment processed by", "O que está incluído": "What's included",
    "Créditos de busca e IA": "Search and AI credits", "Créditos de acesso especial": "Special access credits",
    "Você pode consultar seu plano, acompanhar a renovação e gerenciar a assinatura em": "You can view your plan, track renewal and manage your subscription in",
    "Minha conta": "My account", "Em caso de dúvidas sobre acesso ou cobrança, fale com": "For access or billing questions, contact",
    "Não foi possível processar a cobrança da sua assinatura do": "We couldn't process the charge for your subscription to",
    "O que fazer agora": "What to do now", "Revise a forma de pagamento e regularize a cobrança para evitar a interrupção dos recursos pagos, conteúdos e créditos do seu plano.": "Review your payment method and settle the charge to avoid interruption of your plan's paid features, content and credits.",
    "Se você já atualizou o pagamento, aguarde alguns minutos. Em caso de dúvidas, fale com": "If you already updated your payment, please wait a few minutes. For questions, contact",
    "Atualização da assinatura": "Subscription update", "Registramos o cancelamento da sua assinatura do": "We recorded the cancellation of your subscription to",
    "Seus recursos pagos permanecem disponíveis até": "Your paid features remain available until", "Depois dessa data, sua conta continuará no plano gratuito.": "After that date, your account will continue on the free plan.",
    "Os recursos pagos foram encerrados e sua conta continua disponível no plano gratuito.": "Paid features have ended and your account remains available on the free plan.",
    "Assinatura gerenciada por": "Subscription managed by", "Você pode voltar a assinar quando quiser. Se não reconhece este cancelamento, fale com": "You can subscribe again whenever you wish. If you don't recognize this cancellation, contact",
    "novos membros esta semana": "new members this week", "Detalhes na plataforma": "Details on the platform", "membro da ibhub": "ibhub member",
    "Olá,": "Hello,", "Ciclo": "Cycle", "Plano": "Plan",
  },
  es: {
    "Redefinição de senha": "Restablecimiento de contraseña", "Olá!": "¡Hola!", "Redefinir senha": "Restablecer contraseña",
    "Bem-vindo(a) à ibhub!": "¡Bienvenido(a) a ibhub!", "Para começar": "Para empezar", "Acessar a ibhub": "Abrir ibhub",
    "Seu resumo semanal": "Tu resumen semanal", "Sua atividade": "Tu actividad", "Destaques da plataforma": "Destacados de la plataforma",
    "Novas vagas": "Nuevos empleos", "Próximos eventos": "Eventos próximos", "Abrir a ibhub": "Abrir ibhub",
    "Novas conexões": "Nuevas conexiones", "Curtidas recebidas": "Me gusta recibidos", "Comentários recebidos": "Comentarios recibidos",
    "Sem destaques esta semana.": "Sin destacados esta semana.", "Nenhuma vaga nova esta semana.": "No hay nuevos empleos esta semana.",
    "Nenhum evento próximo esta semana.": "No hay próximos eventos esta semana.", "Assinatura confirmada": "Suscripción confirmada",
    "Problema com o pagamento": "Problema con el pago", "Cancelamento confirmado": "Cancelación confirmada", "Ação necessária": "Acción necesaria",
    "Sua conta foi confirmada com sucesso!": "¡Tu cuenta se confirmó correctamente!",
    "Aqui está o que aconteceu na ibhub nos últimos 7 dias.": "Esto es lo que ocurrió en ibhub durante los últimos 7 días.",
    "Cancelar resumo semanal": "Cancelar resumen semanal",
    "Recebemos uma solicitação para redefinir a senha da sua conta na ibhub.": "Recibimos una solicitud para restablecer la contraseña de tu cuenta de ibhub.",
    "Clique no botão abaixo para criar uma nova senha. O link é válido por": "Haz clic en el botón para crear una nueva contraseña. El enlace es válido durante",
    "Se você não solicitou a redefinição de senha, ignore este e-mail — sua senha permanece a mesma.": "Si no solicitaste el cambio, ignora este correo — tu contraseña no cambiará.",
    "Complete seu perfil profissional": "Completa tu perfil profesional", "Siga conexões do setor": "Sigue conexiones del sector", "Explore vagas e eventos na aba Oportunidades": "Explora empleos y eventos en Oportunidades",
    "Seu plano": "Tu plan", "O que está incluído": "Qué incluye", "Minha conta": "Mi cuenta", "Detalhes na plataforma": "Detalles en la plataforma", "membro da ibhub": "miembro de ibhub",
    "Acesso aos recursos e conteúdos liberados para o seu plano": "Acceso a los recursos y contenidos incluidos en tu plan", "Pagamento processado por": "Pago procesado por",
    "Ciclo mensal": "Ciclo mensual", "Ciclo anual": "Ciclo anual", "novos membros esta semana": "nuevos miembros esta semana",
  },
  fr: {
    "Redefinição de senha": "Réinitialisation du mot de passe", "Olá!": "Bonjour !", "Redefinir senha": "Réinitialiser le mot de passe",
    "Bem-vindo(a) à ibhub!": "Bienvenue sur ibhub !", "Para começar": "Pour commencer", "Acessar a ibhub": "Ouvrir ibhub",
    "Seu resumo semanal": "Votre résumé hebdomadaire", "Sua atividade": "Votre activité", "Destaques da plataforma": "À la une",
    "Novas vagas": "Nouveaux emplois", "Próximos eventos": "Événements à venir", "Abrir a ibhub": "Ouvrir ibhub",
    "Novas conexões": "Nouvelles connexions", "Curtidas recebidas": "J'aime reçus", "Comentários recebidos": "Commentaires reçus",
    "Sem destaques esta semana.": "Aucune actualité cette semaine.", "Nenhuma vaga nova esta semana.": "Aucun nouvel emploi cette semaine.",
    "Nenhum evento próximo esta semana.": "Aucun événement à venir.", "Assinatura confirmada": "Abonnement confirmé",
    "Problema com o pagamento": "Problème de paiement", "Cancelamento confirmado": "Annulation confirmée", "Ação necessária": "Action requise",
    "Sua conta foi confirmada com sucesso !": "Votre compte a été confirmé !",
    "Aqui está o que aconteceu na ibhub nos últimos 7 dias.": "Voici ce qui s'est passé sur ibhub ces 7 derniers jours.",
    "Cancelar resumo semanal": "Se désabonner du résumé hebdomadaire",
    "Recebemos uma solicitação para redefinir a senha da sua conta na ibhub.": "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte ibhub.",
    "Se você não solicitou a redefinição de senha, ignore este e-mail — sua senha permanece a mesma.": "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail — votre mot de passe reste inchangé.",
    "Complete seu perfil profissional": "Complétez votre profil professionnel", "Siga conexões do setor": "Suivez les contacts du secteur", "Explore vagas e eventos na aba Oportunidades": "Découvrez les emplois et événements dans Opportunités",
    "Seu plano": "Votre forfait", "O que está incluído": "Ce qui est inclus", "Minha conta": "Mon compte", "Detalhes na plataforma": "Détails sur la plateforme", "membro da ibhub": "membre d'ibhub",
    "Acesso aos recursos e conteúdos liberados para o seu plano": "Accès aux fonctionnalités et contenus inclus dans votre forfait", "Pagamento processado por": "Paiement traité par",
    "Ciclo mensal": "Cycle mensuel", "Ciclo anual": "Cycle annuel", "novos membros esta semana": "nouveaux membres cette semaine",
  },
  it: {
    "Redefinição de senha": "Reimpostazione della password", "Olá!": "Ciao!", "Redefinir senha": "Reimposta password",
    "Bem-vindo(a) à ibhub!": "Benvenuto/a su ibhub!", "Para começar": "Per iniziare", "Acessar a ibhub": "Apri ibhub",
    "Seu resumo semanal": "Il tuo riepilogo settimanale", "Sua atividade": "La tua attività", "Destaques da plataforma": "In evidenza",
    "Novas vagas": "Nuove offerte di lavoro", "Próximos eventos": "Prossimi eventi", "Abrir a ibhub": "Apri ibhub",
    "Novas conexões": "Nuove connessioni", "Curtidas recebidas": "Mi piace ricevuti", "Comentários recebidos": "Commenti ricevuti",
    "Sem destaques esta semana.": "Nessuna novità questa settimana.", "Nenhuma vaga nova esta semana.": "Nessuna nuova offerta questa settimana.",
    "Nenhum evento próximo esta semana.": "Nessun evento in programma.", "Assinatura confirmada": "Abbonamento confermato",
    "Problema com o pagamento": "Problema con il pagamento", "Cancelamento confirmado": "Annullamento confermato", "Ação necessária": "Azione richiesta",
    "Sua conta foi confirmada com sucesso!": "Il tuo account è stato confermato!",
    "Aqui está o que aconteceu na ibhub nos últimos 7 dias.": "Ecco cosa è successo su ibhub negli ultimi 7 giorni.",
    "Cancelar resumo semanal": "Annulla riepilogo settimanale",
    "Recebemos uma solicitação para redefinir a senha da sua conta na ibhub.": "Abbiamo ricevuto una richiesta di reimpostazione della password del tuo account ibhub.",
    "Se você não solicitou a redefinição de senha, ignore este e-mail — sua senha permanece a mesma.": "Se non hai richiesto la reimpostazione, ignora questa email — la password non cambierà.",
    "Complete seu perfil profissional": "Completa il tuo profilo professionale", "Siga conexões do setor": "Segui i contatti del settore", "Explore vagas e eventos na aba Oportunidades": "Scopri offerte ed eventi in Opportunità",
    "Seu plano": "Il tuo piano", "O que está incluído": "Cosa è incluso", "Minha conta": "Il mio account", "Detalhes na plataforma": "Dettagli sulla piattaforma", "membro da ibhub": "membro di ibhub",
    "Acesso aos recursos e conteúdos liberados para o seu plano": "Accesso alle funzionalità e ai contenuti inclusi nel piano", "Pagamento processado por": "Pagamento elaborato da",
    "Ciclo mensal": "Ciclo mensile", "Ciclo anual": "Ciclo annuale", "novos membros esta semana": "nuovi membri questa settimana",
  },
};

/** Localizes the shared Portuguese HTML without duplicating its table structure. */
export function localizeEmailHtml(html: string, value: unknown): string {
  const locale = normalizeEmailLocale(value);
  if (locale === "pt") return html;
  let result = Object.entries(phrases[locale]).reduce((text, [from, to]) => text.split(from).join(to), html);
  // These contain interpolated values, so they cannot be represented as
  // literal dictionary keys.
  const dynamic: Record<EmailLocale, [RegExp, string][]> = {
    pt: [],
    en: [
      [/Seu plano ([^<]+) está ativo\./g, "Your $1 plan is active."],
      [/Olá <strong>/g, "Hello <strong>"], [/Plano ([^<]+)/g, "Plan $1"],
      [/Assinatura gerenciada por/g, "Subscription managed by"],
    ],
    es: [[/Seu plano ([^<]+) está ativo\./g, "Tu plan $1 está activo."], [/Olá <strong>/g, "Hola <strong>"], [/Plano ([^<]+)/g, "Plan $1"]],
    fr: [[/Seu plano ([^<]+) está ativo\./g, "Votre forfait $1 est actif."], [/Olá <strong>/g, "Bonjour <strong>"], [/Plano ([^<]+)/g, "Forfait $1"]],
    it: [[/Seu plano ([^<]+) está ativo\./g, "Il tuo piano $1 è attivo."], [/Olá <strong>/g, "Ciao <strong>"], [/Plano ([^<]+)/g, "Piano $1"]],
  };
  for (const [pattern, replacement] of dynamic[locale]) result = result.replace(pattern, replacement);
  const remaining: Record<Exclude<EmailLocale, "pt">, Record<string, string>> = {
    en: { "O que fazer agora": "What to do now", "Atualização da assinatura": "Subscription update", "VER MINHA CONTA": "VIEW MY ACCOUNT", "Olá,": "Hello,", "Todos os direitos reservados.": "All rights reserved.", "Rede do Vinho": "Wine Network", "Ciclo mensal": "Monthly cycle", "Ciclo anual": "Annual cycle", "Próximos eventos": "Upcoming events" },
    es: { "O que fazer agora": "Qué hacer ahora", "Atualização da assinatura": "Actualización de la suscripción", "VER MINHA CONTA": "VER MI CUENTA", "Olá,": "Hola,", "Todos los derechos reservados.": "Todos los derechos reservados.", "Rede do Vinho": "Red del Vino", "Ciclo mensal": "Ciclo mensual", "Ciclo anual": "Ciclo anual", "Próximos eventos": "Próximos eventos" },
    fr: { "O que fazer agora": "Que faire maintenant", "Atualização da assinatura": "Mise à jour de l'abonnement", "VER MINHA CONTA": "VOIR MON COMPTE", "Olá,": "Bonjour,", "Todos os direitos reservados.": "Tous droits réservés.", "Rede do Vinho": "Réseau du vin", "Ciclo mensal": "Cycle mensuel", "Ciclo anual": "Cycle annuel", "Próximos eventos": "Événements à venir" },
    it: { "O que fazer agora": "Cosa fare ora", "Atualização da assinatura": "Aggiornamento dell'abbonamento", "VER MINHA CONTA": "VEDI IL MIO ACCOUNT", "Olá,": "Ciao,", "Todos os direitos reservados.": "Tutti i diritti riservati.", "Rede do Vinho": "Rete del vino", "Ciclo mensal": "Ciclo mensile", "Ciclo anual": "Ciclo annuale", "Próximos eventos": "Prossimi eventi" },
  };
  result = Object.entries(remaining[locale]).reduce((text, [from, to]) => text.split(from).join(to), result);
  return result;
}

export function emailLanguageName(value: unknown): EmailLocale {
  return normalizeEmailLocale(value);
}

export function localizeEmailSubject(kind: "welcome" | "digest" | "reset" | "activated" | "paymentFailed" | "cancelled", value: unknown, planName?: string): string {
  const l = normalizeEmailLocale(value);
  const plan = planName ?? "";
  const subjects: Record<EmailLocale, Record<string, string>> = {
    pt: { welcome: "Bem-vindo(a) à ibhub!", digest: "Seu resumo semanal na ibhub", reset: "Redefinição de senha — ibhub", activated: `Assinatura confirmada — Plano ${plan}`, paymentFailed: "Ação necessária — problema com o pagamento da sua assinatura", cancelled: `Cancelamento confirmado — Plano ${plan}` },
    en: { welcome: "Welcome to ibhub!", digest: "Your weekly summary at ibhub", reset: "Password reset — ibhub", activated: `Subscription confirmed — ${plan} plan`, paymentFailed: "Action required — problem with your subscription payment", cancelled: `Cancellation confirmed — ${plan} plan` },
    es: { welcome: "¡Bienvenido(a) a ibhub!", digest: "Tu resumen semanal en ibhub", reset: "Restablecimiento de contraseña — ibhub", activated: `Suscripción confirmada — Plan ${plan}`, paymentFailed: "Acción necesaria — problema con el pago de tu suscripción", cancelled: `Cancelación confirmada — Plan ${plan}` },
    fr: { welcome: "Bienvenue sur ibhub !", digest: "Votre résumé hebdomadaire sur ibhub", reset: "Réinitialisation du mot de passe — ibhub", activated: `Abonnement confirmé — forfait ${plan}`, paymentFailed: "Action requise — problème de paiement de votre abonnement", cancelled: `Annulation confirmée — forfait ${plan}` },
    it: { welcome: "Benvenuto/a su ibhub!", digest: "Il tuo riepilogo settimanale su ibhub", reset: "Reimpostazione della password — ibhub", activated: `Abbonamento confermato — piano ${plan}`, paymentFailed: "Azione richiesta — problema con il pagamento dell'abbonamento", cancelled: `Annullamento confermato — piano ${plan}` },
  };
  return subjects[l][kind];
}