// Commercial onboarding settings, not payment-provider credentials.
export const SUBSCRIPTION_ONBOARDING_CC = {
  email: "lucas.lima@idealbi.com.br",
  name: "Lucas Lima",
};
export const SUBSCRIPTION_TRAINING_URL = "https://calendly.com/lucas-lima-idealbi/boas-vindas-ao-ibhub";

export function isPaidOnboardingCheckout(
  session: { payment_status: string; metadata?: Record<string, string> | null },
  subscription: { status: string },
) {
  return session.payment_status === "paid" && subscription.status === "active"
    && !session.metadata?.credit_package_id;
}

export const onboardingCopy = {
  pt: {
    paid: "Seu pagamento foi confirmado. Seu plano já está ativo!",
    active: "Sua assinatura foi confirmada e os benefícios do plano estão disponíveis.",
    training: "Vamos começar juntos?",
    invitation: "Agende um treinamento comigo para conhecer os recursos do seu plano e aprender a aplicá-los no seu dia a dia.",
    button: "AGENDAR MEU TREINAMENTO",
    signature: "Lucas Lima · Equipe ibhub",
    ai: "Créditos de buscas e IA por mês",
    reveal: "Revelações de dados por mês",
    noAi: "Sem créditos de IA incluídos neste plano.",
    managedBy: "Assinatura gerenciada por",
  },
  en: {
    paid: "Your payment is confirmed. Your plan is now active!",
    active: "Your subscription is confirmed and your plan benefits are available.",
    training: "Let's get started together",
    invitation: "Book a training session with me to discover your plan's features and learn how to use them in your daily work.",
    button: "BOOK MY TRAINING",
    signature: "Lucas Lima · ibhub Team",
    ai: "Search and AI credits per month",
    reveal: "Data reveals per month",
    noAi: "This plan does not include AI credits.",
    managedBy: "Subscription managed by",
  },
  es: {
    paid: "Tu pago está confirmado. ¡Tu plan ya está activo!",
    active: "Tu suscripción está confirmada y los beneficios del plan están disponibles.",
    training: "Empecemos juntos",
    invitation: "Agenda una formación conmigo para conocer los recursos de tu plan y aprender a utilizarlos en tu trabajo diario.",
    button: "AGENDAR MI FORMACIÓN",
    signature: "Lucas Lima · Equipo ibhub",
    ai: "Créditos de búsquedas e IA por mes",
    reveal: "Revelaciones de datos por mes",
    noAi: "Este plan no incluye créditos de IA.",
    managedBy: "Suscripción gestionada por",
  },
  fr: {
    paid: "Votre paiement est confirmé. Votre forfait est maintenant actif !",
    active: "Votre abonnement est confirmé et les avantages de votre forfait sont disponibles.",
    training: "Commençons ensemble",
    invitation: "Réservez une formation avec moi pour découvrir les fonctionnalités de votre forfait et apprendre à les utiliser au quotidien.",
    button: "RÉSERVER MA FORMATION",
    signature: "Lucas Lima · Équipe ibhub",
    ai: "Crédits de recherche et d’IA par mois",
    reveal: "Révélations de données par mois",
    noAi: "Ce forfait n’inclut pas de crédits d’IA.",
    managedBy: "Abonnement géré par",
  },
  it: {
    paid: "Il tuo pagamento è confermato. Il tuo piano è ora attivo!",
    active: "Il tuo abbonamento è confermato e i vantaggi del piano sono disponibili.",
    training: "Iniziamo insieme",
    invitation: "Prenota una formazione con me per scoprire le funzionalità del tuo piano e imparare a utilizzarle nel lavoro quotidiano.",
    button: "PRENOTA LA MIA FORMAZIONE",
    signature: "Lucas Lima · Team ibhub",
    ai: "Crediti di ricerca e IA al mese",
    reveal: "Rivelazioni di dati al mese",
    noAi: "Questo piano non include crediti IA.",
    managedBy: "Abbonamento gestito da",
  },
};
