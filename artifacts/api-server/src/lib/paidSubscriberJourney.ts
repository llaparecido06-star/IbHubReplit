import { createHash } from "node:crypto";
import { z } from "zod";
import { enqueueArtifact, PermanentJobError, type ArtifactHandler, type ArtifactJob } from "./artifactQueue.js";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { BREVO_SENDER, getBrevoClient } from "./brevo.js";
import { isBrevoSuppressed } from "./adminCrmEmail.js";
import { buildSubscriptionActivatedHtml, escapeHtml } from "./emailTemplates.js";
import { normalizeEmailLocale } from "./emailLocalization.js";
import { buildUnsubscribeUrl } from "./emailUnsubscribe.js";
import { SUBSCRIPTION_ONBOARDING_CC } from "./subscriptionOnboarding.js";
import { afterBrazilBusinessDays } from "./brazilBusinessDays.js";
import { isBrazilBusinessDay } from "./brazilBusinessDays.js";
import { stripeClient, subscriptionAccount, newPricePlanMap } from "./stripeAccounts.js";
import { enrollCustomerEngagement } from "./customerComms.js";

export const PAID_JOURNEY_JOB = "paidSubscriberJourneyV1";
// No implicit enrollment of old successful welcome jobs on webhook retries.
// The explicitly authorized weekly cohort is enrolled separately.
export const PAID_JOURNEY_AUTOMATION_START = Date.parse("2026-10-30T15:30:00.000Z");
const stageSchema = z.union([z.literal("welcome"), z.literal(2), z.literal(5), z.literal(7)]);
export type JourneyStage = z.infer<typeof stageSchema>;
const payloadSchema = z.object({
  userId: z.string().uuid(), planId: z.string().min(1),
  provider: z.enum(["stripe", "apple"]), billingCycle: z.enum(["mensal", "anual"]),
  activationKey: z.string().min(1).max(250), startedAt: z.string().datetime(),
  stage: stageSchema, paymentConfirmed: z.boolean().default(false),
  outcome: z.enum(["accepted", "suppressed", "inactive", "already_welcomed", "usage_managed"]).optional(),
  messageId: z.string().optional(),
});
export type JourneyEnrollment = Omit<z.infer<typeof payloadSchema>, "stage" | "outcome" | "messageId">;
type JourneyOutcome = NonNullable<z.infer<typeof payloadSchema>["outcome"]>;
export function paidJourneyRetryDelay(job: ArtifactJob, now = new Date()): number {
  const day = now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  if (!isBrazilBusinessDay(day)) return Math.max(60_000, Date.parse(afterBrazilBusinessDays(now, 1)) - now.getTime());
  return Math.min(6 * 3600_000, 300_000 * 2 ** Math.max(0, job.attempts - 1));
}
const admin = () => createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }, "background");

export async function enrollPaidSubscriberJourney(input: JourneyEnrollment, includeWelcome = false) {
  const validated = payloadSchema.parse({ ...input, stage: "welcome" });
  const jobs: ArtifactJob[] = [];
  for (const stage of (includeWelcome ? ["welcome", 2, 5, 7] : [2, 5, 7]) as JourneyStage[]) {
    jobs.push(await enqueueArtifact({
      type: PAID_JOURNEY_JOB, payload: { ...validated, stage },
      idempotencyKey: `paidJourneyV1:${input.userId}:${input.activationKey}:${stage}`,
      availableAt: stage === "welcome" ? undefined : afterBrazilBusinessDays(new Date(input.startedAt), stage),
      // Avoid retry exhaustion within seconds of a temporary provider outage.
      maxAttempts: 8,
    }));
  }
  await enrollCustomerEngagement(input.userId, input.activationKey, input.startedAt);
  return jobs;
}

const copy = {
  pt: {
    titles: { 2: "Seu primeiro passo no ibhub", 5: "Vamos conhecer seu plano juntos?", 7: "Leve o ibhub para o seu dia a dia" },
    intros: { 2: "Escolha uma necessidade real do seu trabalho para começar.", 5: "Seu treinamento é uma oportunidade de conhecer os recursos do seu plano.", 7: "Uma rotina simples ajuda a aproveitar melhor a sua assinatura." },
    bodies: {
      2: "Acesse seus benefícios, confira os recursos incluídos abaixo e escolha uma tarefa para resolver hoje. Você não precisa explorar tudo de uma vez.",
      5: "Use o botão de agendamento para escolher um horário comigo. Se você já agendou ou realizou o treinamento, mantenha o combinado; não é necessário marcar novamente.",
      7: "Reserve alguns minutos para explorar um conteúdo ou recurso disponível no seu plano e aplicar uma informação ao seu trabalho. Se precisar de orientação, o treinamento continua à disposição.",
    }, unsubscribe: "Parar os e-mails de acompanhamento",
  },
  en: {
    titles: { 2: "Your first step with ibhub", 5: "Let's explore your plan together", 7: "Make ibhub part of your working day" },
    intros: { 2: "Start with a real need in your work.", 5: "Training is an opportunity to discover your plan's features.", 7: "A simple routine helps you get more from your subscription." },
    bodies: { 2: "Open your benefits, review the included features below and choose one task to tackle today. You do not need to explore everything at once.", 5: "Use the booking button to choose a time with me. If you have already booked or completed training, keep your arrangements; there is no need to book again.", 7: "Take a few minutes to explore content or a feature included in your plan and apply an insight to your work. Training remains available if you need guidance." },
    unsubscribe: "Stop follow-up emails",
  },
  es: {
    titles: { 2: "Tu primer paso en ibhub", 5: "Conozcamos tu plan juntos", 7: "Incorpora ibhub a tu día a día" },
    intros: { 2: "Empieza con una necesidad real de tu trabajo.", 5: "La formación permite conocer los recursos de tu plan.", 7: "Una rutina sencilla ayuda a aprovechar tu suscripción." },
    bodies: { 2: "Accede a tus beneficios, revisa los recursos incluidos abajo y elige una tarea para resolver hoy. No necesitas explorar todo a la vez.", 5: "Usa el botón para elegir un horario conmigo. Si ya agendaste o realizaste la formación, mantén lo acordado; no necesitas reservar otra vez.", 7: "Dedica unos minutos a explorar un contenido o recurso de tu plan y aplicar una información a tu trabajo. La formación sigue disponible si necesitas orientación." },
    unsubscribe: "Dejar de recibir correos de seguimiento",
  },
  fr: {
    titles: { 2: "Vos premiers pas avec ibhub", 5: "Découvrons votre forfait ensemble", 7: "Intégrez ibhub à votre quotidien" },
    intros: { 2: "Commencez par un besoin concret de votre travail.", 5: "La formation permet de découvrir les fonctionnalités de votre forfait.", 7: "Une routine simple aide à profiter de votre abonnement." },
    bodies: { 2: "Accédez à vos avantages, consultez les fonctionnalités incluses ci-dessous et choisissez une tâche à accomplir. Inutile de tout explorer à la fois.", 5: "Utilisez le bouton pour choisir un créneau avec moi. Si vous avez déjà réservé ou suivi la formation, conservez vos dispositions ; inutile de réserver à nouveau.", 7: "Prenez quelques minutes pour explorer un contenu ou une fonctionnalité de votre forfait et appliquer une information à votre travail. La formation reste disponible si vous avez besoin d'aide." },
    unsubscribe: "Arrêter les e-mails de suivi",
  },
  it: {
    titles: { 2: "Il tuo primo passo con ibhub", 5: "Scopriamo insieme il tuo piano", 7: "Porta ibhub nella tua giornata" },
    intros: { 2: "Inizia da un'esigenza concreta del tuo lavoro.", 5: "La formazione permette di scoprire le funzionalità del tuo piano.", 7: "Una semplice routine aiuta a sfruttare il tuo abbonamento." },
    bodies: { 2: "Accedi ai tuoi vantaggi, controlla le funzionalità incluse qui sotto e scegli un'attività da svolgere oggi. Non serve esplorare tutto insieme.", 5: "Usa il pulsante per scegliere un orario con me. Se hai già prenotato o svolto la formazione, mantieni gli accordi; non serve prenotare di nuovo.", 7: "Dedica qualche minuto a esplorare un contenuto o una funzionalità del tuo piano e applicare un'informazione al tuo lavoro. La formazione resta disponibile se hai bisogno di aiuto." },
    unsubscribe: "Interrompi le e-mail di accompagnamento",
  },
};
export function journeyCopy(lang: unknown, stage: Exclude<JourneyStage, "welcome">) {
  const value = copy[normalizeEmailLocale(lang)];
  return { title: value.titles[stage], intro: value.intros[stage], body: value.bodies[stage], unsubscribe: value.unsubscribe };
}

export const handlePaidSubscriberJourney: ArtifactHandler = async job => {
  const parsed = payloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new PermanentJobError("Invalid paid onboarding payload");
  const payload = parsed.data;
  if (payload.outcome) return;
  if (payload.stage !== "welcome" && !isBrazilBusinessDay(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }))) {
    throw new Error("Paid onboarding awaits a Brazilian business day");
  }
  const db = admin();
  const checkpoint = async (outcome: JourneyOutcome, messageId?: string) => {
    const { data, error } = await db.from("artifact_queue").update({
      payload: { ...payload, outcome, ...(messageId ? { messageId } : {}) },
    }).eq("id", job.id).eq("status", "running").eq("lease_owner", job.lease_owner).select("id").maybeSingle();
    if (error || !data) throw new Error("Onboarding delivery checkpoint unavailable");
  };
  if (payload.stage === 2 || payload.stage === 7) {
    const { data: engagement, error: enrollmentError } = await db.from("customer_engagement").select("activation_key")
      .eq("user_id", payload.userId).maybeSingle();
    if (enrollmentError && !["42P01","PGRST205"].includes(enrollmentError.code)) throw new Error("Usage journey lookup unavailable");
    if (engagement?.activation_key === payload.activationKey) { await checkpoint("usage_managed"); return; }
  }
  const [{ data: profile, error }, auth] = await Promise.all([
    db.from("profiles").select("plan,full_name,username,lang,notif_email,stripe_subscription_id,stripe_subscription_status,stripe_subscription_account,stripe_current_period_end,annual_plan_expires_at")
      .eq("id", payload.userId).maybeSingle(),
    db.auth.admin.getUserById(payload.userId),
  ]);
  if (error || auth.error) throw new Error("Onboarding recipient lookup unavailable");
  const subscriptionId = payload.activationKey.startsWith("stripe:") ? payload.activationKey.split(":")[1] : undefined;
  const expiry = profile?.stripe_current_period_end ?? profile?.annual_plan_expires_at;
  if (!profile || profile.plan !== payload.planId || profile.stripe_subscription_status !== "active"
    || (subscriptionId && profile.stripe_subscription_id !== subscriptionId)
    || (payload.provider === "apple" && !profile.stripe_subscription_id?.startsWith("revenuecat:"))
    || (expiry && (!Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= Date.now()))) {
    await checkpoint("inactive"); return;
  }
  const email = auth.data.user?.email;
  if (!email) { await checkpoint("inactive"); return; }
  const { data: optedOut, error: optError } = await db.from("admin_crm_email_optouts").select("email_normalized")
    .eq("email_normalized", email.toLowerCase()).maybeSingle();
  if (optError) throw new Error("Onboarding preference lookup unavailable");
  if (profile.notif_email === false || optedOut || await isBrevoSuppressed(email)) {
    await checkpoint("suppressed"); return;
  }
  const { data: plan, error: planError } = await db.from("plans")
    .select("name,subtitle,description,features,ai_search_credits,reveal_credits,stripe_price_id,stripe_price_id_annual_recurring,stripe_price_id_annual_onetime").eq("id", profile.plan).maybeSingle();
  if (planError || !plan) throw new Error("Onboarding plan catalog unavailable");
  let providerActive = true;
  try {
    if (subscriptionId) {
      const account = subscriptionAccount(profile);
      const sub = await stripeClient(account).subscriptions.retrieve(subscriptionId);
      const price = sub.items.data[0]?.price.id;
      providerActive = sub.status === "active" && (account === "new"
        ? newPricePlanMap().get(price) === profile.plan
        : [plan.stripe_price_id, plan.stripe_price_id_annual_recurring].includes(price));
    } else if (payload.provider === "apple") {
      const { fetchRevenueCatSubscriber } = await import("./revenuecatClient.js");
      const { verifyRevenueCatSnapshot } = await import("./revenuecatSubscription.js");
      const response = await fetchRevenueCatSubscriber(payload.userId);
      if (!response.ok) throw new Error("unavailable");
      providerActive = verifyRevenueCatSnapshot(await response.json()).plan === profile.plan;
    } else {
      providerActive = Boolean(profile.annual_plan_expires_at && Date.parse(profile.annual_plan_expires_at) > Date.now());
    }
  } catch { throw new Error("Onboarding subscription verification unavailable"); }
  if (!providerActive) { await checkpoint("inactive"); return; }
  const name = profile.full_name?.trim() || profile.username?.trim() || "membro ibhub";
  const content = payload.stage === "welcome" ? undefined : journeyCopy(profile.lang, payload.stage);
  let html = buildSubscriptionActivatedHtml({
    name, planName: plan.name, subtitle: plan.subtitle, description: plan.description,
    features: plan.features ?? [], aiSearchCredits: plan.ai_search_credits, revealCredits: plan.reveal_credits,
    provider: payload.provider, billingCycle: payload.billingCycle, lang: profile.lang,
    paymentConfirmed: payload.stage === "welcome" && payload.paymentConfirmed, journey: content,
  });
  const unsubscribeLabel = content?.unsubscribe ?? copy[normalizeEmailLocale(profile.lang)].unsubscribe;
  html = html.replace("</body>", `<p style="text-align:center;font:12px Arial"><a style="color:#b5b5b5" href="${escapeHtml(buildUnsubscribeUrl(payload.userId))}">${escapeHtml(unsubscribeLabel)}</a></p></body>`);
  const brevo = getBrevoClient();
  if (!brevo) throw new Error("Brevo unavailable");
  const cc = SUBSCRIPTION_ONBOARDING_CC.email.toLowerCase() === email.toLowerCase() ? undefined : [SUBSCRIPTION_ONBOARDING_CC];
  const response = await brevo.transactionalEmails.sendTransacEmail({
    sender: BREVO_SENDER, to: [{ email, name }], ...(cc ? { cc } : {}),
    subject: content?.title ?? ({ pt: "Boas-vindas ao ibhub", en: "Welcome to ibhub", es: "Bienvenido a ibhub", fr: "Bienvenue sur ibhub", it: "Benvenuto su ibhub" }[normalizeEmailLocale(profile.lang)]) + ` · ${plan.name}`,
    htmlContent: html, tags: ["paid-onboarding"],
    headers: { "Idempotency-Key": createHash("sha256").update(`paid-onboarding:${job.id}`).digest("hex") },
  }, { maxRetries: 0, timeoutInSeconds: 15 }).catch(() => { throw new Error("Brevo onboarding submission unavailable"); });
  if (!response.messageId) throw new Error("Brevo did not acknowledge onboarding");
  await checkpoint("accepted", response.messageId);
};
