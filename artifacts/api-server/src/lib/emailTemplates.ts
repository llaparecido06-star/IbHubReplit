import { formatEmailDate, localizeEmailHtml, normalizeEmailLocale } from "./emailLocalization.js";
import { onboardingCopy, SUBSCRIPTION_TRAINING_URL } from "./subscriptionOnboarding.js";

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Shared navy/gold dark email shell used across all ibhub transactional
 * emails (matches the confirmation email in eventRegistrations.ts).
 */
function wrapEmailLayout(opts: { title: string; bodyHtml: string; footerHtml?: string }): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#0c0d0f;font-family:'Inter',Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:40px 32px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="color:#c9a84c;font-size:24px;font-weight:800;margin:0 0 8px;text-transform:uppercase;letter-spacing:0.04em;">
        ${opts.title}
      </h1>
      <div style="width:60px;height:3px;background:#c9a84c;margin:0 auto 24px;border-radius:2px;"></div>
    </div>

    ${opts.bodyHtml}

    <div style="border-top:1px solid #2a2f3a;padding-top:24px;text-align:center;margin-top:24px;">
      ${opts.footerHtml ?? ""}
      <p style="color:#5a6270;font-size:12px;margin:4px 0 0;">
        ibhub — Rede do Vinho
      </p>
    </div>
  </div>
</body>
</html>`;
}

export function buildPasswordResetHtml(opts: { resetUrl: string; lang?: unknown }): string {
  return localizeEmailHtml(wrapEmailLayout({
    title: "Redefinição de senha",
    bodyHtml: `
      <p style="color:#ffffff;font-size:16px;line-height:1.6;margin:0 0 16px;">
        Olá!
      </p>
      <p style="color:#9aa0a8;font-size:15px;line-height:1.7;margin:0 0 24px;">
        Recebemos uma solicitação para redefinir a senha da sua conta na ibhub.
        Clique no botão abaixo para criar uma nova senha. O link é válido por <strong style="color:#ffffff;">1 hora</strong>.
      </p>
      <div style="text-align:center;margin:32px 0;">
        <a href="${opts.resetUrl}" style="display:inline-block;background:#c9a84c;color:#0c0d0f;font-size:14px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;">
          Redefinir senha
        </a>
      </div>
      <p style="color:#5a6270;font-size:13px;line-height:1.6;margin:0;">
        Se você não solicitou a redefinição de senha, ignore este e-mail — sua senha permanece a mesma.
      </p>
    `,
  }), opts.lang);
}

export function buildWelcomeEmailHtml(opts: { name: string; lang?: unknown }): string {
  const name = escapeHtml(opts.name);
  const appUrl = "https://www.ibhub.com.br";
  return localizeEmailHtml(wrapEmailLayout({
    title: "Bem-vindo(a) à ibhub!",
    bodyHtml: `
      <p style="color:#ffffff;font-size:16px;line-height:1.6;margin:0 0 16px;">
        Olá <strong>${name}</strong>,
      </p>
      <p style="color:#9aa0a8;font-size:15px;line-height:1.7;margin:0 0 16px;">
        Sua conta foi confirmada com sucesso! A ibhub é a rede social do mercado de vinhos —
        conecte-se com sommeliers, produtores, importadores e distribuidores, acompanhe
        oportunidades do setor e participe de eventos exclusivos.
      </p>
      <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
        <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
          Para começar
        </p>
        <p style="color:#ffffff;font-size:14px;line-height:1.8;margin:0;">
          • Complete seu perfil profissional<br/>
          • Siga conexões do setor<br/>
          • Explore vagas e eventos na aba Oportunidades
        </p>
      </div>
      <div style="text-align:center;margin:32px 0 8px;">
        <a href="${appUrl}" style="display:inline-block;background:#c9a84c;color:#0c0d0f;font-size:14px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;">
          Acessar a ibhub
        </a>
      </div>
    `,
  }), opts.lang);
}

const SUBSCRIPTION_FEATURE_LABELS: Record<string, string> = {
  "mercado:idealbi": "Inteligência de mercado completa da Ideal.BI",
  "mercado:feed": "Feed exclusivo com análises e conteúdos da Ideal.BI",
  "mercado:feed_exclusivo": "Feed exclusivo com análises e conteúdos da Ideal.BI",
  "mercado:busca": "Buscas em bases de importadores, exportadores e produtores",
  "mercado:apresentacoes": "Apresentações, estudos, gráficos e indicadores do setor",
};

function subscriptionBenefits(features: string[], lang?: unknown): string[] {
  const locale = normalizeEmailLocale(lang);
  const translated: Record<string, Record<string, string>> = {
    en: { "Inteligência de mercado completa da Ideal.BI": "Complete Ideal.BI market intelligence", "Feed exclusivo com análises e conteúdos da Ideal.BI": "Exclusive feed with Ideal.BI analysis and content", "Buscas em bases de importadores, exportadores e produtores": "Search importer, exporter and producer databases", "Apresentações, estudos, gráficos e indicadores do setor": "Industry presentations, studies, charts and indicators" },
    es: { "Inteligência de mercado completa da Ideal.BI": "Inteligencia de mercado completa de Ideal.BI", "Feed exclusivo com análises e conteúdos da Ideal.BI": "Feed exclusivo con análisis y contenidos de Ideal.BI", "Buscas em bases de importadores, exportadores e produtores": "Búsquedas en bases de importadores, exportadores y productores", "Apresentações, estudos, gráficos e indicadores do setor": "Presentaciones, estudios, gráficos e indicadores del sector" },
    fr: { "Inteligência de mercado completa da Ideal.BI": "Intelligence de marché complète d'Ideal.BI", "Feed exclusivo com análises e conteúdos da Ideal.BI": "Flux exclusif avec analyses et contenus d'Ideal.BI", "Buscas em bases de importadores, exportadores e produtores": "Recherche dans les bases d'importateurs, exportateurs et producteurs", "Apresentações, estudos, gráficos e indicadores do setor": "Présentations, études, graphiques et indicateurs du secteur" },
    it: { "Inteligência de mercado completa da Ideal.BI": "Intelligence di mercato completa di Ideal.BI", "Feed exclusivo com análises e conteúdos da Ideal.BI": "Feed esclusivo con analisi e contenuti di Ideal.BI", "Buscas em bases de importadores, exportadores e produtores": "Ricerca nei database di importatori, esportatori e produttori", "Apresentações, estudos, gráficos e indicadores do setor": "Presentazioni, studi, grafici e indicatori del settore" },
  };
  const labels = features.map((feature) => {
    const known = SUBSCRIPTION_FEATURE_LABELS[feature];
    if (known) return translated[locale]?.[known] ?? known;
    if (feature.startsWith("mercado:")) return locale === "en" ? "Access the market studies and data included in your plan" : locale === "es" ? "Acceso a los estudios y datos de mercado incluidos en tu plan" : locale === "fr" ? "Accès aux études et données de marché incluses dans votre forfait" : locale === "it" ? "Accesso agli studi e ai dati di mercato inclusi nel piano" : "Acesso aos estudos e dados de mercado liberados no seu plano";
    return feature
      .replace(/[_:-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  });
  return [...new Set(labels)].slice(0, 8);
}

export function buildSubscriptionActivatedHtml(opts: {
  name: string;
  planName: string;
  subtitle: string | null;
  description: string | null;
  features: string[];
  aiSearchCredits: number | null;
  revealCredits: number | null;
  billingCycle: "mensal" | "anual";
  provider: "stripe" | "apple";
  paymentConfirmed?: boolean;
  journey?: { title: string; intro: string; body: string };
  lang?: unknown;
}): string {
  const name = escapeHtml(opts.name);
  const planName = escapeHtml(opts.planName);
  const subtitle = opts.subtitle ? escapeHtml(opts.subtitle) : null;
  const description = opts.description ? escapeHtml(opts.description) : null;
  const benefits = subscriptionBenefits(opts.features, opts.lang);
  const accountUrl = "https://www.ibhub.com.br/minha-conta";
  const appUrl = "https://www.ibhub.com.br/app";
  const locale = normalizeEmailLocale(opts.lang);
  const onboarding = onboardingCopy[locale];
  const providerLabel = opts.provider === "apple" ? "Apple App Store" : "Stripe";
  const fallbackBenefit = locale === "en" ? "Access to the features and content included in your plan"
    : locale === "es" ? "Acceso a los recursos y contenidos incluidos en tu plan"
      : locale === "fr" ? "Accès aux fonctionnalités et contenus inclus dans votre forfait"
        : locale === "it" ? "Accesso alle funzionalità e ai contenuti inclusi nel piano"
          : "Acesso aos recursos e conteúdos liberados para o seu plano";
  const benefitsHtml = benefits.length > 0
    ? benefits.map((benefit) => `
      <tr>
        <td valign="top" style="width:26px;padding:0 0 13px;color:#D1A859;font-size:18px;line-height:22px;">✓</td>
        <td style="padding:0 0 13px;color:#e5e5e5;font-size:14px;line-height:21px;">${escapeHtml(benefit)}</td>
      </tr>`).join("")
    : `
      <tr>
        <td valign="top" style="width:26px;padding:0 0 13px;color:#D1A859;font-size:18px;line-height:22px;">✓</td>
         <td style="padding:0 0 13px;color:#e5e5e5;font-size:14px;line-height:21px;">${fallbackBenefit}</td>
      </tr>`;

  return localizeEmailHtml(`
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Assinatura confirmada — IBHub</title>
</head>
<body style="margin:0;padding:0;background:#080a0b;font-family:Arial,'Helvetica Neue',sans-serif;color:#ffffff;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Seu plano ${planName} está ativo. Conheça seus acessos e benefícios.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#080a0b;">
    <tr>
      <td align="center" style="padding:30px 14px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#0f1113;border:1px solid #292a2c;">
          <tr>
            <td align="center" style="padding:36px 30px 28px;background:#0a0c0d;border-bottom:1px solid #292a2c;">
              <div style="color:#D1A859;font-size:12px;font-weight:700;letter-spacing:3px;line-height:18px;text-transform:uppercase;">IBHub · Rede do Vinho</div>
              <div style="margin:22px auto 18px;width:62px;height:62px;border:1px solid #D1A859;border-radius:50%;color:#D1A859;font-size:31px;line-height:62px;">✓</div>
              <h1 style="margin:0;color:#ffffff;font-size:29px;line-height:36px;text-transform:uppercase;">${opts.journey ? escapeHtml(opts.journey.title) : "Assinatura confirmada"}</h1>
              <p style="margin:9px 0 0;color:#b8b8b8;font-size:14px;line-height:21px;">${opts.journey ? escapeHtml(opts.journey.intro) : opts.paymentConfirmed ? onboarding.paid : onboarding.active}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 38px 36px;">
              <p style="margin:0 0 16px;color:#ffffff;font-size:17px;line-height:25px;">Olá, <strong>${name}</strong>,</p>
              <p style="margin:0 0 22px;color:#d2d2d2;font-size:15px;line-height:24px;">
                ${opts.journey ? escapeHtml(opts.journey.body) : `Bem-vindo ao <strong style="color:#ffffff;">Plano ${planName}</strong>. Sua assinatura foi processada e os recursos do plano já estão disponíveis na sua conta.`}
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 24px;background:#17191b;border:1px solid #55472d;border-radius:9px;">
                <tr>
                  <td style="padding:20px 22px;">
                    <div style="color:#D1A859;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">Seu plano</div>
                    <div style="margin-top:7px;color:#ffffff;font-size:23px;font-weight:800;line-height:28px;">${planName}</div>
                    ${subtitle ? `<div style="margin-top:6px;color:#c5c5c5;font-size:13px;line-height:19px;">${subtitle}</div>` : ""}
                    ${description ? `<div style="margin-top:8px;color:#9f9f9f;font-size:13px;line-height:20px;">${description}</div>` : ""}
                    <div style="margin-top:14px;color:#8f8f8f;font-size:11px;line-height:17px;">Ciclo ${opts.billingCycle} · ${onboarding.managedBy} ${providerLabel}</div>
                  </td>
                </tr>
              </table>

              <div style="margin:0 0 17px;color:#D1A859;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">O que está incluído</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
                ${benefitsHtml}
              </table>

              ${(opts.aiSearchCredits !== null || opts.revealCredits !== null) ? `
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:10px 0 24px;background:#111315;border-top:1px solid #303235;border-bottom:1px solid #303235;">
                <tr>
                  ${opts.aiSearchCredits !== null ? `
                  <td width="50%" align="center" style="padding:18px 10px;border-right:1px solid #303235;">
                    <div style="color:#D1A859;font-size:23px;font-weight:800;line-height:28px;">${opts.aiSearchCredits}</div>
                    <div style="margin-top:4px;color:#a8a8a8;font-size:11px;line-height:16px;text-transform:uppercase;">${onboarding.ai}</div>
                  </td>` : ""}
                  ${opts.revealCredits !== null ? `
                  <td width="50%" align="center" style="padding:18px 10px;">
                    <div style="color:#D1A859;font-size:23px;font-weight:800;line-height:28px;">${opts.revealCredits}</div>
                    <div style="margin-top:4px;color:#a8a8a8;font-size:11px;line-height:16px;text-transform:uppercase;">${onboarding.reveal}</div>
                  </td>` : ""}
                </tr>
              </table>` : ""}
              ${opts.aiSearchCredits === 0 ? `<p style="margin:0 0 20px;color:#b8b8b8;font-size:13px;line-height:20px;">${onboarding.noAi}</p>` : ""}

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:4px 0 22px;">
                <tr>
                  <td align="center">
                    <a href="${appUrl}" style="display:block;border-radius:8px;background:#D1A859;color:#101112;font-size:15px;font-weight:800;line-height:20px;padding:16px;text-align:center;text-decoration:none;">ACESSAR MEUS BENEFÍCIOS</a>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 24px;background:#17191b;border:1px solid #55472d;border-radius:9px;">
                <tr><td style="padding:22px;">
                  <h2 style="margin:0 0 12px;color:#D1A859;font-size:19px;line-height:25px;">${onboarding.training}</h2>
                  <p style="margin:0 0 18px;color:#d2d2d2;font-size:14px;line-height:22px;">${onboarding.invitation}</p>
                  <a href="${SUBSCRIPTION_TRAINING_URL}" style="display:block;padding:15px;border-radius:8px;background:#D1A859;color:#101112;font-size:14px;font-weight:800;line-height:20px;text-align:center;text-decoration:none;">${onboarding.button}</a>
                  <p style="margin:16px 0 0;color:#b8b8b8;font-size:13px;line-height:20px;">${onboarding.signature}</p>
                </td></tr>
              </table>

              <p style="margin:0 0 8px;color:#b8b8b8;font-size:13px;line-height:20px;">
                Você pode consultar seu plano, acompanhar a renovação e gerenciar a assinatura em <a href="${accountUrl}" style="color:#D1A859;text-decoration:underline;">Minha conta</a>.
              </p>
              <p style="margin:0;color:#8f8f8f;font-size:12px;line-height:19px;">
                Em caso de dúvidas sobre acesso ou cobrança, fale com <a href="mailto:contato@ibhub.com.br" style="color:#d5d5d5;text-decoration:underline;">contato@ibhub.com.br</a>.
              </p>

              <div style="height:1px;background:#2c2d2f;margin:26px 0 18px;"></div>
              <p style="margin:0;text-align:center;color:#777777;font-size:11px;line-height:18px;">© 2026 IBHub. Todos os direitos reservados.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`, opts.lang);
}

function buildSubscriptionStatusHtml(opts: {
  preheader: string;
  eyebrow: string;
  title: string;
  name: string;
  introHtml: string;
  detailHtml: string;
  buttonLabel: string;
  buttonUrl: string;
  footerHtml: string;
  tone: "warning" | "neutral";
  lang?: unknown;
}): string {
  const accent = opts.tone === "warning" ? "#e0a84f" : "#D1A859";
  return localizeEmailHtml(`
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(opts.title)} — IBHub</title>
</head>
<body style="margin:0;padding:0;background:#080a0b;font-family:Arial,'Helvetica Neue',sans-serif;color:#ffffff;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(opts.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#080a0b;">
    <tr>
      <td align="center" style="padding:30px 14px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#0f1113;border:1px solid #292a2c;">
          <tr>
            <td align="center" style="padding:34px 30px 28px;background:#0a0c0d;border-bottom:1px solid #292a2c;">
              <div style="color:${accent};font-size:12px;font-weight:700;letter-spacing:3px;line-height:18px;text-transform:uppercase;">${escapeHtml(opts.eyebrow)}</div>
              <h1 style="margin:16px 0 0;color:#ffffff;font-size:27px;line-height:34px;">${escapeHtml(opts.title)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 38px 36px;">
              <p style="margin:0 0 16px;color:#ffffff;font-size:17px;line-height:25px;">Olá, <strong>${escapeHtml(opts.name)}</strong>,</p>
              <div style="color:#d2d2d2;font-size:15px;line-height:24px;">${opts.introHtml}</div>
              <div style="margin:22px 0;padding:20px 22px;background:#17191b;border:1px solid #55472d;border-radius:9px;color:#e5e5e5;font-size:14px;line-height:22px;">${opts.detailHtml}</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 22px;">
                <tr>
                  <td align="center">
                    <a href="${escapeHtml(opts.buttonUrl)}" style="display:block;border-radius:8px;background:${accent};color:#101112;font-size:15px;font-weight:800;line-height:20px;padding:16px;text-align:center;text-decoration:none;">${escapeHtml(opts.buttonLabel)}</a>
                  </td>
                </tr>
              </table>
              <div style="color:#a5a5a5;font-size:13px;line-height:20px;">${opts.footerHtml}</div>
              <div style="height:1px;background:#2c2d2f;margin:26px 0 18px;"></div>
              <p style="margin:0;text-align:center;color:#777777;font-size:11px;line-height:18px;">© 2026 IBHub. Todos os direitos reservados.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`, opts.lang);
}

export function buildSubscriptionPaymentFailedHtml(opts: {
  name: string;
  planName: string;
  paymentUrl: string | null;
  lang?: unknown;
}): string {
  const accountUrl = "https://www.ibhub.com.br/minha-conta";
  const actionUrl = opts.paymentUrl?.startsWith("https://") ? opts.paymentUrl : accountUrl;
  const planName = escapeHtml(opts.planName);
  return buildSubscriptionStatusHtml({
    preheader: `Não foi possível processar a cobrança do Plano ${opts.planName}.`,
    eyebrow: "Ação necessária",
    title: "Problema com o pagamento",
    name: opts.name,
    introHtml: `<p style="margin:0;">Não foi possível processar a cobrança da sua assinatura do <strong style="color:#ffffff;">Plano ${planName}</strong>.</p>`,
    detailHtml: `<strong style="color:#e0a84f;">O que fazer agora</strong><br>Revise a forma de pagamento e regularize a cobrança para evitar a interrupção dos recursos pagos, conteúdos e créditos do seu plano.`,
    buttonLabel: "REGULARIZAR PAGAMENTO",
    buttonUrl: actionUrl,
    footerHtml: `Se você já atualizou o pagamento, aguarde alguns minutos. Em caso de dúvidas, fale com <a href="mailto:contato@ibhub.com.br" style="color:#d5d5d5;text-decoration:underline;">contato@ibhub.com.br</a>.`,
    tone: "warning",
    lang: opts.lang,
  });
}

export function buildSubscriptionCancelledHtml(opts: {
  name: string;
  planName: string;
  accessUntil: string | null;
  provider: "stripe" | "apple";
  lang?: unknown;
}): string {
  const accountUrl = "https://www.ibhub.com.br/minha-conta";
  const planName = escapeHtml(opts.planName);
  const parsedDate = opts.accessUntil ? new Date(opts.accessUntil) : null;
  const validDate = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate : null;
  const futureAccess = validDate ? validDate.getTime() > Date.now() : false;
  const locale = normalizeEmailLocale(opts.lang);
  const formattedDate = validDate ? formatEmailDate(validDate, locale) : null;
  const accessMessage = futureAccess && formattedDate
    ? `Seus recursos pagos permanecem disponíveis até <strong style="color:#ffffff;">${escapeHtml(formattedDate)}</strong>. Depois dessa data, sua conta continuará no plano gratuito.`
    : "Os recursos pagos foram encerrados e sua conta continua disponível no plano gratuito.";
  const providerLabel = opts.provider === "apple" ? "Apple App Store" : "Stripe";

  return buildSubscriptionStatusHtml({
    preheader: `O encerramento do Plano ${opts.planName} foi registrado.`,
    eyebrow: "Atualização da assinatura",
    title: "Cancelamento confirmado",
    name: opts.name,
    introHtml: `<p style="margin:0;">Registramos o cancelamento da sua assinatura do <strong style="color:#ffffff;">Plano ${planName}</strong>.</p>`,
    detailHtml: `${accessMessage}<br><span style="color:#8f8f8f;font-size:12px;">Assinatura gerenciada por ${providerLabel}.</span>`,
    buttonLabel: "VER MINHA CONTA",
    buttonUrl: accountUrl,
    footerHtml: `Você pode voltar a assinar quando quiser. Se não reconhece este cancelamento, fale com <a href="mailto:contato@ibhub.com.br" style="color:#d5d5d5;text-decoration:underline;">contato@ibhub.com.br</a>.`,
    tone: "neutral",
    lang: opts.lang,
  });
}

export interface DigestStats {
  newConnections: number;
  likesReceived: number;
  commentsReceived: number;
}

export interface DigestOpportunity {
  title: string;
  detail: string;
  date?: string | null;
}

export interface DigestPost {
  content: string;
  likesCount: number;
  commentsCount: number;
}

export function buildWeeklyDigestHtml(opts: {
  name: string;
  stats: DigestStats;
  newMembersCount: number;
  trendingPosts: DigestPost[];
  jobs: DigestOpportunity[];
  events: DigestOpportunity[];
  unsubscribeUrl: string;
  lang?: unknown;
}): string {
  const name = escapeHtml(opts.name);
  const appUrl = "https://www.ibhub.com.br";

  const statsHtml = `
    <table style="width:100%;border-collapse:collapse;">
      <tr>
        <td style="color:#5a6270;font-size:13px;padding:4px 0;">Novas conexões</td>
        <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">${opts.stats.newConnections}</td>
      </tr>
      <tr>
        <td style="color:#5a6270;font-size:13px;padding:4px 0;">Curtidas recebidas</td>
        <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">${opts.stats.likesReceived}</td>
      </tr>
      <tr>
        <td style="color:#5a6270;font-size:13px;padding:4px 0;">Comentários recebidos</td>
        <td style="color:#ffffff;font-size:14px;font-weight:600;padding:4px 0;text-align:right;">${opts.stats.commentsReceived}</td>
      </tr>
    </table>
  `;

  const trendingHtml = opts.trendingPosts.length
    ? opts.trendingPosts
        .map(
          (p) => `
      <p style="color:#ffffff;font-size:14px;line-height:1.6;margin:0 0 4px;">
        "${escapeHtml(p.content).slice(0, 140)}${p.content.length > 140 ? "…" : ""}"
      </p>
      <p style="color:#5a6270;font-size:12px;margin:0 0 16px;">
        ${p.likesCount} curtidas · ${p.commentsCount} comentários
      </p>`,
        )
        .join("")
    : `<p style="color:#5a6270;font-size:13px;margin:0 0 16px;">Sem destaques esta semana.</p>`;

  const jobsHtml = opts.jobs.length
    ? opts.jobs.map((j) => `<p style="color:#ffffff;font-size:14px;line-height:1.8;margin:0;">• <strong>${escapeHtml(j.title)}</strong> — ${escapeHtml(j.detail)}</p>`).join("")
    : `<p style="color:#5a6270;font-size:13px;margin:0;">Nenhuma vaga nova esta semana.</p>`;

  const eventsHtml = opts.events.length
    ? opts.events.map((e) => {
      const date = e.date ? formatEmailDate(e.date, normalizeEmailLocale(opts.lang)) : null;
      const detail = [date, e.detail].filter(Boolean).join(" · ");
      return `<p style="color:#ffffff;font-size:14px;line-height:1.8;margin:0;">• <strong>${escapeHtml(e.title)}</strong> — ${escapeHtml(detail)}</p>`;
    }).join("")
    : `<p style="color:#5a6270;font-size:13px;margin:0;">Nenhum evento próximo esta semana.</p>`;

  return localizeEmailHtml(wrapEmailLayout({
    title: "Seu resumo semanal",
    bodyHtml: `
      <p style="color:#ffffff;font-size:16px;line-height:1.6;margin:0 0 16px;">
        Olá <strong>${name}</strong>,
      </p>
      <p style="color:#9aa0a8;font-size:15px;line-height:1.7;margin:0 0 16px;">
        Aqui está o que aconteceu na ibhub nos últimos 7 dias.
      </p>

      <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
        <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
          Sua atividade
        </p>
        ${statsHtml}
      </div>

      <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
        <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
          Destaques da plataforma
        </p>
        <p style="color:#5a6270;font-size:12px;margin:0 0 12px;">${opts.newMembersCount} novos membros esta semana</p>
        ${trendingHtml}
      </div>

      <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
        <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
          Novas vagas
        </p>
        ${jobsHtml}
      </div>

      <div style="background:#111318;border:1px solid #2a2f3a;border-radius:8px;padding:24px;margin:24px 0;">
        <p style="color:#c9a84c;font-size:13px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 16px;">
          Próximos eventos
        </p>
        ${eventsHtml}
      </div>

      <div style="text-align:center;margin:32px 0 8px;">
        <a href="${appUrl}" style="display:inline-block;background:#c9a84c;color:#0c0d0f;font-size:14px;font-weight:700;text-decoration:none;padding:14px 32px;border-radius:8px;">
          Abrir a ibhub
        </a>
      </div>
    `,
    footerHtml: `
      <p style="color:#5a6270;font-size:12px;margin:0 0 8px;">
        Você está recebendo este e-mail porque tem uma conta na ibhub.
        <a href="${opts.unsubscribeUrl}" style="color:#9aa0a8;">Cancelar resumo semanal</a>
      </p>
    `,
  }), opts.lang);
}
