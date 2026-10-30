import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import {
  buildSubscriptionActivatedHtml,
  buildSubscriptionCancelledHtml,
  buildSubscriptionPaymentFailedHtml,
} from "./emailTemplates.js";
import { enqueueTransactionalEmail } from "./emailQueue.js";
import { localizeEmailSubject } from "./emailLocalization.js";
import { SUBSCRIPTION_ONBOARDING_CC } from "./subscriptionOnboarding.js";
import { enrollPaidSubscriberJourney, PAID_JOURNEY_AUTOMATION_START } from "./paidSubscriberJourney.js";

type BillingCycle = "mensal" | "anual";

type PlanEmailRow = {
  id: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  features: string[] | null;
  ai_search_credits: number | null;
  reveal_credits: number | null;
};

type ProfileEmailRow = {
  full_name: string | null;
  username: string | null;
  created_at: string | null;
  lang?: string | null;
};

const admin = () => createSupabaseClient(
  config.EXPO_PUBLIC_SUPABASE_URL,
  config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
  "background",
);

export async function enqueueSubscriptionActivatedEmail(opts: {
  userId: string;
  planId: string;
  billingCycle: BillingCycle;
  provider: "stripe" | "apple";
  activationKey: string;
  paymentConfirmed?: boolean;
}): Promise<void> {
  const supabase = admin();
  const [{ data: profile, error: profileError }, { data: plan, error: planError }, authResult] = await Promise.all([
    supabase.from("profiles")
       .select("full_name,username,created_at,lang")
      .eq("id", opts.userId)
      .maybeSingle(),
    supabase.from("plans")
      .select("id,name,subtitle,description,features,ai_search_credits,reveal_credits")
      .eq("id", opts.planId)
      .maybeSingle(),
    supabase.auth.admin.getUserById(opts.userId),
  ]);

  if (profileError) throw new Error(`Failed to load subscriber profile for email: ${profileError.message}`);
  if (planError) throw new Error(`Failed to load subscribed plan for email: ${planError.message}`);
  if (authResult.error) throw new Error(`Failed to load subscriber email: ${authResult.error.message}`);

  const email = authResult.data.user?.email;
  if (!email) throw new Error("Subscriber has no email address");

  const profileRow = profile as ProfileEmailRow | null;
  const planRow = plan as PlanEmailRow | null;
  if (!planRow) throw new Error("Subscribed plan not found; onboarding benefits cannot be inferred");
  const recipientName = profileRow?.full_name?.trim()
    || profileRow?.username?.trim()
    || email.split("@")[0]
    || "membro da IBHub";
  const planName = planRow?.name?.trim() || opts.planId;

  const welcome = await enqueueTransactionalEmail({
    kind: "subscriptionActivated",
    cc: [SUBSCRIPTION_ONBOARDING_CC],
    email,
    name: recipientName,
     subject: localizeEmailSubject("activated", profileRow?.lang, planName),
    html: buildSubscriptionActivatedHtml({
      name: recipientName,
      planName,
      subtitle: planRow?.subtitle ?? null,
      description: planRow?.description ?? null,
      features: planRow?.features ?? [],
      aiSearchCredits: planRow?.ai_search_credits ?? null,
      revealCredits: planRow?.reveal_credits ?? null,
      billingCycle: opts.billingCycle,
      provider: opts.provider,
      paymentConfirmed: opts.paymentConfirmed === true,
       lang: profileRow?.lang,
    }),
    contact: {
      email,
      fullName: profileRow?.full_name ?? recipientName,
      username: profileRow?.username ?? null,
      plan: opts.planId,
      signupDate: profileRow?.created_at ?? null,
    },
    contactProfileId: opts.userId,
  }, `subscriptionActivated:${opts.activationKey}`);
  if (welcome?.created_at && Date.parse(welcome.created_at) < PAID_JOURNEY_AUTOMATION_START) return;
  await enrollPaidSubscriberJourney({
    ...opts, paymentConfirmed: opts.paymentConfirmed === true,
    startedAt: welcome?.created_at ?? new Date().toISOString(),
  });
}

async function loadBillingEmailRecipient(userId: string, planId: string) {
  const supabase = admin();
   const [{ data: profile, error: profileError }, { data: plan, error: planError }, authResult] = await Promise.all([
    supabase.from("profiles").select("full_name,username,created_at,lang").eq("id", userId).maybeSingle(),
    supabase.from("plans").select("name").eq("id", planId).maybeSingle(),
    supabase.auth.admin.getUserById(userId),
  ]);
  if (profileError) throw new Error(`Failed to load subscriber profile for billing email: ${profileError.message}`);
  if (planError) throw new Error(`Failed to load plan for billing email: ${planError.message}`);
  if (authResult.error) throw new Error(`Failed to load subscriber email: ${authResult.error.message}`);

  const email = authResult.data.user?.email;
  if (!email) throw new Error("Subscriber has no email address");
  const profileRow = profile as ProfileEmailRow | null;
  const planRow = plan as { name?: string | null } | null;
  return {
    email,
    name: profileRow?.full_name?.trim() || profileRow?.username?.trim() || email.split("@")[0] || "membro da IBHub",
    planName: planRow?.name?.trim() || planId,
    profile: profileRow,
  };
}

export async function enqueueSubscriptionPaymentFailedEmail(opts: {
  userId: string;
  planId: string;
  paymentUrl: string | null;
  failureKey: string;
}): Promise<void> {
  const recipient = await loadBillingEmailRecipient(opts.userId, opts.planId);
  await enqueueTransactionalEmail({
    kind: "subscriptionPaymentFailed",
    cc: [SUBSCRIPTION_ONBOARDING_CC],
    email: recipient.email,
    name: recipient.name,
     subject: localizeEmailSubject("paymentFailed", recipient.profile?.lang, recipient.planName),
    html: buildSubscriptionPaymentFailedHtml({
      name: recipient.name,
      planName: recipient.planName,
      paymentUrl: opts.paymentUrl,
       lang: recipient.profile?.lang,
    }),
  }, `subscriptionPaymentFailed:${opts.failureKey}`);
}

export async function enqueueSubscriptionCancelledEmail(opts: {
  userId: string;
  planId: string;
  accessUntil: string | null;
  provider: "stripe" | "apple";
  cancellationKey: string;
}): Promise<void> {
  const recipient = await loadBillingEmailRecipient(opts.userId, opts.planId);
  await enqueueTransactionalEmail({
    kind: "subscriptionCancelled",
    cc: [SUBSCRIPTION_ONBOARDING_CC],
    email: recipient.email,
    name: recipient.name,
     subject: localizeEmailSubject("cancelled", recipient.profile?.lang, recipient.planName),
    html: buildSubscriptionCancelledHtml({
      name: recipient.name,
      planName: recipient.planName,
      accessUntil: opts.accessUntil,
      provider: opts.provider,
       lang: recipient.profile?.lang,
    }),
  }, `subscriptionCancelled:${opts.cancellationKey}`);
}