import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { buildSubscriptionActivatedHtml } from "./emailTemplates.js";
import { enqueueTransactionalEmail } from "./emailQueue.js";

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
}): Promise<void> {
  const supabase = admin();
  const [{ data: profile, error: profileError }, { data: plan, error: planError }, authResult] = await Promise.all([
    supabase.from("profiles")
      .select("full_name,username,created_at")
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
  const recipientName = profileRow?.full_name?.trim()
    || profileRow?.username?.trim()
    || email.split("@")[0]
    || "membro da IBHub";
  const planName = planRow?.name?.trim() || opts.planId;

  await enqueueTransactionalEmail({
    kind: "subscriptionActivated",
    email,
    name: recipientName,
    subject: `Assinatura confirmada — Plano ${planName}`,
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
}