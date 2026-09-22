import { describe, expect, it } from "vitest";
import {
  buildPasswordResetHtml,
  buildSubscriptionCancelledHtml,
  buildSubscriptionPaymentFailedHtml,
  buildSubscriptionActivatedHtml,
  buildWeeklyDigestHtml,
  buildWelcomeEmailHtml,
} from "../lib/emailTemplates.js";

const portugueseTemplatePhrases = [
  "Redefinição de senha", "Bem-vindo(a) à ibhub", "Sua atividade", "Próximos eventos",
  "Assinatura confirmada", "Problema com o pagamento", "Cancelamento confirmado",
  "O que fazer agora", "Minha conta", "membro da ibhub", "Ação necessária",
];

describe("transactional email localization", () => {
  it.each(["en", "es", "fr", "it"])("does not leak Portuguese template copy in %s", (lang) => {
    const common = { lang, name: "Ana", planName: "Professional" };
    const html = [
      buildPasswordResetHtml({ resetUrl: "https://ibhub.com.br/reset", lang }),
      buildWelcomeEmailHtml(common),
      buildWeeklyDigestHtml({
        ...common, lang, stats: { newConnections: 1, likesReceived: 2, commentsReceived: 3 },
        newMembersCount: 4, trendingPosts: [], jobs: [], events: [], unsubscribeUrl: "https://ibhub.com.br/unsubscribe",
      }),
      buildSubscriptionActivatedHtml({
        ...common, lang, subtitle: null, description: null, features: [], aiSearchCredits: null,
        revealCredits: null, billingCycle: "mensal", provider: "stripe",
      }),
      buildSubscriptionPaymentFailedHtml({ ...common, lang, paymentUrl: null }),
      buildSubscriptionCancelledHtml({ ...common, lang, accessUntil: null, provider: "stripe" }),
    ].join("\n");
    for (const phrase of portugueseTemplatePhrases) expect(html).not.toContain(phrase);
  });
});