import { Router, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import Stripe from "stripe";
import { z } from "zod";
import { applyPlanChangeToAllCredits } from "../lib/creditUtils.js";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { customerColumn, dualStripeReady, stripeClient, subscriptionAccount } from "../lib/stripeAccounts.js";
import { fetchAppleFinance, type AppleFinance } from "../lib/appleFinance.js";

const router = Router();
const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const ActionBody = z.object({
  action: z.enum(["cancel_at_period_end", "cancel_immediately", "reactivate", "resync"]),
});

const PLAN_ALIASES: Record<string, string> = {
  basic: "basico",
  company: "empresa",
  executive: "executivo",
};

type Profile = {
  id: string;
  full_name: string | null;
  username: string | null;
  plan: string | null;
  courtesy_until: string | null;
  stripe_customer_id: string | null;
  stripe_new_customer_id?: string | null;
  stripe_subscription_account?: string | null;
  stripe_subscription_id: string | null;
  stripe_subscription_status: string | null;
};

const getStripe = () => stripeClient("legacy");

async function requireFinanceAdmin(req: Request, res: Response, permission: "finance.read" | "finance.manage"): Promise<string | null> {
  const adminId = await resolveUserId(req, res);
  if (!adminId) return null;
  if (!(await requireAdminPermission(req, res, adminId, permission))) return null;
  return adminId;
}

function normalizePlan(plan: string | null | undefined): string {
  const value = (plan ?? "gratuito").trim().toLowerCase();
  return PLAN_ALIASES[value] ?? value;
}

function entitled(status: Stripe.Subscription.Status): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}

function periodEnd(subscription: Stripe.Subscription): string | null {
  const timestamp = (subscription.items.data[0] as any)?.current_period_end;
  return typeof timestamp === "number" ? new Date(timestamp * 1000).toISOString() : null;
}

function amountAndInterval(subscription: Stripe.Subscription): {
  amount_cents: number;
  interval: string | null;
  mrr_cents: number;
} {
  let amount = 0;
  let mrr = 0;
  let interval: string | null = null;
  for (const item of subscription.items.data) {
    const unitAmount = item.price.unit_amount ?? 0;
    const quantity = item.quantity ?? 1;
    const lineAmount = unitAmount * quantity;
    amount += lineAmount;
    const recurring = item.price.recurring;
    if (!recurring) continue;
    interval ??= recurring.interval;
    const count = recurring.interval_count || 1;
    if (recurring.interval === "year") mrr += Math.round(lineAmount / (12 * count));
    else if (recurring.interval === "month") mrr += Math.round(lineAmount / count);
    else if (recurring.interval === "week") mrr += Math.round(lineAmount * 52 / (12 * count));
    else if (recurring.interval === "day") mrr += Math.round(lineAmount * 365 / (12 * count));
  }
  return { amount_cents: amount, interval, mrr_cents: mrr };
}

function maskEmail(email: string | null | undefined): string | null {
  if (!email?.includes("@")) return null;
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(2, local.length - 2))}@${domain}`;
}

function maskId(id: string | null | undefined): string | null {
  if (!id) return null;
  return id.length <= 12 ? id : `${id.slice(0, 8)}…${id.slice(-4)}`;
}

async function listAll<T>(
  fetchPage: (startingAfter?: string) => Promise<{ data: T[]; has_more: boolean }>,
  getId: (item: T) => string,
  max = 500,
): Promise<T[]> {
  const result: T[] = [];
  let startingAfter: string | undefined;
  while (result.length < max) {
    const page = await fetchPage(startingAfter);
    result.push(...page.data);
    if (!page.has_more || page.data.length === 0) break;
    startingAfter = getId(page.data[page.data.length - 1]);
  }
  return result.slice(0, max);
}

async function loadProfiles(): Promise<Profile[]> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id,full_name,username,plan,courtesy_until,stripe_customer_id,stripe_subscription_id,stripe_subscription_status"
      + (dualStripeReady() ? ",stripe_new_customer_id,stripe_subscription_account" : ""))
    .or("stripe_customer_id.not.is.null,stripe_subscription_id.not.is.null,courtesy_until.not.is.null"
      + (dualStripeReady() ? ",stripe_new_customer_id.not.is.null" : ""));
  if (error) throw new Error(`Failed to load finance profiles: ${error.message}`);
  return (data ?? []) as unknown as Profile[];
}

async function resolveCurrentSubscription(stripe: Stripe, profile: Profile): Promise<Stripe.Subscription | null> {
  const customerId = profile[customerColumn(subscriptionAccount(profile))];
  if (!customerId && !profile.stripe_subscription_id) return null;
  const subscriptions = customerId
    ? (await stripe.subscriptions.list({
        customer: customerId,
        status: "all",
        limit: 100,
        expand: ["data.items.data.price", "data.latest_invoice"],
      })).data
    : [];
  const eligible = subscriptions
    .filter((subscription) => entitled(subscription.status))
    .sort((a, b) => b.created - a.created)[0];
  if (eligible) return eligible;
  const recorded = subscriptions.find((subscription) => subscription.id === profile.stripe_subscription_id);
  if (recorded) return recorded;
  if (profile.stripe_subscription_id && !profile.stripe_subscription_id.startsWith("revenuecat:")) {
    return stripe.subscriptions.retrieve(profile.stripe_subscription_id, { expand: ["items.data.price", "latest_invoice"] });
  }
  return null;
}

async function loadEmailMap(): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Failed to load finance users: ${error.message}`);
    for (const user of data.users) result.set(user.id, user.email ?? null);
    if (data.users.length < 1000) break;
  }
  return result;
}

async function buildFinanceData() {
  const stripe = getStripe();
  // Fail closed if the dual-account dashboard is enabled but the new merchant is unavailable.
  const newStripe = dualStripeReady() ? stripeClient("new") : null;
  const [profiles, emails, subscriptions, charges, openInvoices] = await Promise.all([
    loadProfiles(),
    loadEmailMap(),
    listAll(
      (starting_after) => stripe.subscriptions.list({
        status: "all",
        limit: 100,
        ...(starting_after ? { starting_after } : {}),
        expand: ["data.items.data.price", "data.latest_invoice"],
      }),
      (item) => item.id,
    ),
    listAll(
      (starting_after) => stripe.charges.list({
        created: { gte: Math.floor(new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() / 1000) },
        limit: 100,
        ...(starting_after ? { starting_after } : {}),
      }),
      (item) => item.id,
    ),
    listAll(
      (starting_after) => stripe.invoices.list({
        status: "open",
        limit: 100,
        ...(starting_after ? { starting_after } : {}),
      }),
      (item) => item.id,
    ),
  ]);
  const [newCharges, newOpenInvoices] = newStripe ? await Promise.all([
    listAll((starting_after) => newStripe.charges.list({
      created: { gte: Math.floor(new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() / 1000) },
      limit: 100, ...(starting_after ? { starting_after } : {}),
    }), item => item.id),
    listAll((starting_after) => newStripe.invoices.list({
      status: "open", limit: 100, ...(starting_after ? { starting_after } : {}),
    }), item => item.id),
  ]) : [[], []];

  const newSubscriptions = newStripe ? await listAll(
    (starting_after) => newStripe.subscriptions.list({ status: "all", limit: 100,
      ...(starting_after ? { starting_after } : {}), expand: ["data.items.data.price", "data.latest_invoice"] }),
    item => item.id) : [];
  const profileByCustomer = new Map<string, Profile>();
  for (const p of profiles) {
    if (p.stripe_customer_id) profileByCustomer.set(`legacy:${p.stripe_customer_id}`,p);
    if (p.stripe_new_customer_id) profileByCustomer.set(`new:${p.stripe_new_customer_id}`,p);
  }
  const currentByProfile = new Map<string, Stripe.Subscription>();
  for (const [account, subscription] of [
    ...subscriptions.map(s => ["legacy",s] as const), ...newSubscriptions.map(s => ["new",s] as const),
  ]) {
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    const profile = profileByCustomer.get(`${account}:${customerId}`);
    if (!profile) continue;
    if (profile.stripe_subscription_id && subscription.id !== profile.stripe_subscription_id) continue;
    const current = currentByProfile.get(profile.id);
    if (
      !current
      || (entitled(subscription.status) && !entitled(current.status))
      || (
        entitled(subscription.status) === entitled(current.status)
        && (
          (subscription.id === profile.stripe_subscription_id && current.id !== profile.stripe_subscription_id)
          || subscription.created > current.created
        )
      )
    ) {
      currentByProfile.set(profile.id, subscription);
    }
  }

  const now = Date.now();
  const applePricing = new Map<string, AppleFinance>();
  const appleProfiles = profiles.filter(p => p.stripe_subscription_id?.startsWith("revenuecat:"));
  // Bounded concurrency: this is financial verification, never a benefits write.
  for (let i = 0; i < appleProfiles.length; i += 4) {
    await Promise.all(appleProfiles.slice(i, i + 4).map(async p => {
      applePricing.set(p.id, await fetchAppleFinance(p.id, normalizePlan(p.plan)));
    }));
  }
  const rows = profiles.flatMap((profile) => {
    const subscription = currentByProfile.get(profile.id);
    const courtesyActive = !!profile.courtesy_until && new Date(profile.courtesy_until).getTime() > now;
    const appleActive = !!profile.stripe_subscription_id?.startsWith("revenuecat:")
      && ["active", "trialing"].includes(profile.stripe_subscription_status ?? "");
    if (!subscription && !courtesyActive && !appleActive) return [];
    const apple = !subscription && appleActive ? applePricing.get(profile.id) : undefined;
    const pricing = subscription ? amountAndInterval(subscription) : apple ?? { amount_cents: 0, interval: null, mrr_cents: 0 };
    const latestInvoice = subscription && typeof subscription.latest_invoice !== "string"
      ? subscription.latest_invoice as Stripe.Invoice | null
      : null;
    return [{
      user_id: profile.id,
      full_name: profile.full_name,
      username: profile.username,
      email_masked: maskEmail(emails.get(profile.id)),
      plan: normalizePlan(subscription?.metadata?.plan ?? profile.plan),
      source: subscription ? "stripe" : appleActive ? "apple" : "courtesy",
      subscription_status: subscription?.status ?? (appleActive ? profile.stripe_subscription_status : "courtesy"),
      amount_cents: pricing.amount_cents,
      financial_verified: appleActive && !subscription ? apple?.verified === true : true,
      interval: pricing.interval,
      next_invoice_at: subscription && entitled(subscription.status) && !subscription.cancel_at_period_end
        ? periodEnd(subscription)
        : apple?.next_invoice_at ?? null,
      cancel_at_period_end: subscription?.cancel_at_period_end ?? apple?.cancel_at_period_end ?? false,
      courtesy_until: profile.courtesy_until,
      last_payment_at: latestInvoice?.status === "paid" && latestInvoice.status_transitions.paid_at
        ? new Date(latestInvoice.status_transitions.paid_at * 1000).toISOString()
        : apple?.last_payment_at ?? null,
      mrr_cents: subscription ? (entitled(subscription.status) ? pricing.mrr_cents : 0) : apple?.mrr_cents ?? 0,
    }];
  });

  return {
    rows,
    overview: {
      mrr_cents: rows.reduce((sum, row) => sum + row.mrr_cents, 0),
      received_month_cents: [...charges, ...newCharges]
        .filter((charge) => charge.paid && charge.status === "succeeded" && !charge.refunded)
        .reduce((sum, charge) => sum + Math.max(0, charge.amount - charge.amount_refunded), 0),
      pending_cents: [...openInvoices, ...newOpenInvoices].reduce((sum, invoice) => sum + (invoice.amount_remaining ?? 0), 0),
      active_subscribers: rows.filter((row) => ["stripe", "apple"].includes(row.source) && row.financial_verified && ["active", "trialing", "past_due"].includes(row.subscription_status ?? "")).length,
      apple_mrr_cents: rows.filter(row => row.source === "apple").reduce((sum, row) => sum + row.mrr_cents, 0),
      apple_unverified: rows.filter(row => row.source === "apple" && !row.financial_verified).length,
      active_courtesies: profiles.filter((profile) => !!profile.courtesy_until && new Date(profile.courtesy_until).getTime() > now).length,
      canceling_subscribers: rows.filter((row) => row.cancel_at_period_end).length,
      failed_payments_month: [...charges, ...newCharges].filter((charge) => charge.status === "failed").length,
      currency: "brl",
    },
  };
}

router.get("/admin/finance/overview", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!(await requireFinanceAdmin(req, res, "finance.read"))) return;
    const data = await buildFinanceData();
    res.json({ overview: data.overview, subscribers: data.rows });
  } catch (error) {
    req.log.error({ err: error }, "admin finance overview failed");
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load finance overview" });
  }
});

router.get("/admin/finance/subscribers/:userId", async (req: Request, res: Response): Promise<void> => {
  try {
    if (!(await requireFinanceAdmin(req, res, "finance.read"))) return;
    const userId = String(req.params.userId);
    const [{ data: profile, error: profileError }, emailData, balances] = await Promise.all([
      supabaseAdmin.from("profiles")
        .select("id,full_name,username,plan,courtesy_until,stripe_customer_id,stripe_subscription_id,stripe_subscription_status"
          + (dualStripeReady() ? ",stripe_new_customer_id,stripe_subscription_account" : ""))
        .eq("id", userId).maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(userId),
      Promise.all([
        supabaseAdmin.from("ai_search_credits").select("credits_remaining,credits_total").eq("user_id", userId).maybeSingle(),
        supabaseAdmin.from("ai_search_credits").select("credits_remaining,credits_total").eq("user_id", userId).maybeSingle(),
      ]),
    ]);
    if (profileError) throw new Error(profileError.message);
    if (!profile) { res.status(404).json({ error: "Subscriber not found" }); return; }
    const row = profile as unknown as Profile;
    let subscription: Stripe.Subscription | null = null;
    let invoices: Stripe.Invoice[] = [];
    let stripeCustomer: Stripe.Customer | null = null;
    let taxIds: Stripe.TaxId[] = [];
    if (
      (row.stripe_customer_id || row.stripe_new_customer_id || row.stripe_subscription_id)
      && !row.stripe_subscription_id?.startsWith("revenuecat:")
    ) {
      const account = subscriptionAccount(row);
      const stripe = stripeClient(account);
      subscription = await resolveCurrentSubscription(stripe, row);
      const customerId = subscription
        ? (typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id)
        : row[customerColumn(account)];
      if (customerId) {
        const [customer, invoiceList, taxIdList] = await Promise.all([
          stripe.customers.retrieve(customerId),
          stripe.invoices.list({ customer: customerId, limit: 24 }),
          stripe.customers.listTaxIds(customerId, { limit: 100 }),
        ]);
        if (!customer.deleted) stripeCustomer = customer;
        invoices = invoiceList.data;
        taxIds = taxIdList.data;
      }
    }
    const apple = !subscription && row.stripe_subscription_id?.startsWith("revenuecat:")
      ? await fetchAppleFinance(row.id, normalizePlan(row.plan)) : undefined;
    const pricing = subscription ? amountAndInterval(subscription) : apple ?? { amount_cents: 0, interval: null, mrr_cents: 0 };
    const [searchBalance, iaBalance] = balances;
    res.json({
      subscriber: {
        user_id: row.id,
        full_name: row.full_name,
        username: row.username,
        email_masked: maskEmail(emailData.data.user?.email),
        plan: normalizePlan(subscription?.metadata?.plan ?? row.plan),
        source: subscription ? "stripe" : row.stripe_subscription_id?.startsWith("revenuecat:") ? "apple" : "courtesy",
        subscription_status: subscription?.status ?? row.stripe_subscription_status ?? "courtesy",
        amount_cents: pricing.amount_cents,
        financial_verified: row.stripe_subscription_id?.startsWith("revenuecat:") && !subscription ? apple?.verified === true : true,
        interval: pricing.interval,
        next_invoice_at: subscription && entitled(subscription.status) && !subscription.cancel_at_period_end ? periodEnd(subscription) : apple?.next_invoice_at ?? null,
        cancel_at_period_end: subscription?.cancel_at_period_end ?? apple?.cancel_at_period_end ?? false,
        courtesy_until: row.courtesy_until,
        last_payment_at: apple?.last_payment_at ?? null,
      },
      subscription: subscription ? {
        id_masked: maskId(subscription.id),
        status: subscription.status,
        cancel_at_period_end: subscription.cancel_at_period_end,
        current_period_end: periodEnd(subscription),
        created_at: new Date(subscription.created * 1000).toISOString(),
      } : null,
      balances: {
        search_remaining: (searchBalance.data as any)?.credits_remaining ?? 0,
        search_total: (searchBalance.data as any)?.credits_total ?? 0,
        ia_remaining: (iaBalance.data as any)?.credits_remaining ?? 0,
        ia_total: (iaBalance.data as any)?.credits_total ?? 0,
      },
      fiscal_data: stripeCustomer ? {
        name: stripeCustomer.name,
        email: stripeCustomer.email,
        phone: stripeCustomer.phone,
        tax_ids: taxIds.map((taxId) => ({
          type: taxId.type,
          value: taxId.value,
          verification_status: taxId.verification?.status ?? null,
        })),
        address: stripeCustomer.address ? {
          line1: stripeCustomer.address.line1,
          line2: stripeCustomer.address.line2,
          city: stripeCustomer.address.city,
          state: stripeCustomer.address.state,
          postal_code: stripeCustomer.address.postal_code,
          country: stripeCustomer.address.country,
        } : null,
      } : null,
      invoices: invoices.map((invoice) => ({
        id: maskId(invoice.id),
        status: invoice.status,
        amount_paid_cents: invoice.amount_paid,
        amount_due_cents: invoice.amount_due,
        currency: invoice.currency,
        created_at: new Date(invoice.created * 1000).toISOString(),
        due_at: invoice.due_date ? new Date(invoice.due_date * 1000).toISOString() : null,
        hosted_invoice_url: invoice.hosted_invoice_url,
        invoice_pdf: invoice.invoice_pdf,
      })),
    });
  } catch (error) {
    req.log.error({ err: error, targetUserId: req.params.userId }, "admin finance detail failed");
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load subscriber" });
  }
});

router.post("/admin/finance/subscribers/:userId/action", async (req: Request, res: Response): Promise<void> => {
  try {
    const adminId = await requireFinanceAdmin(req, res, "finance.manage");
    if (!adminId) return;
    const parsed = ActionBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Invalid finance action" }); return; }
    const userId = String(req.params.userId);
    const { data: profile, error } = await supabaseAdmin.from("profiles")
      .select("id,full_name,username,plan,courtesy_until,stripe_customer_id,stripe_subscription_id,stripe_subscription_status"
        + (dualStripeReady() ? ",stripe_new_customer_id,stripe_subscription_account" : ""))
      .eq("id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    const row = profile as unknown as Profile | null;
    if (!row?.stripe_subscription_id || row.stripe_subscription_id.startsWith("revenuecat:")) {
      res.status(400).json({ error: "This user does not have a manageable Stripe subscription" });
      return;
    }
    const account = subscriptionAccount(row);
    const stripe = stripeClient(account);
    let subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id, {
      expand: ["items.data.price"],
    });
    const subscriptionCustomerId = typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;
    const metadataUserId = subscription.metadata?.supabase_user_id;
    const customerMatches = !!row[customerColumn(account)] && subscriptionCustomerId === row[customerColumn(account)];
    const metadataMatches = metadataUserId === userId;
    if (!customerMatches && !metadataMatches) {
      res.status(409).json({ error: "The recorded Stripe subscription does not belong to this user" });
      return;
    }
    const before = { status: subscription.status, cancel_at_period_end: subscription.cancel_at_period_end, plan: row.plan };
    if (parsed.data.action === "cancel_at_period_end") {
      subscription = await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true });
    } else if (parsed.data.action === "cancel_immediately") {
      subscription = await stripe.subscriptions.cancel(subscription.id);
    } else if (parsed.data.action === "reactivate") {
      if (subscription.status === "canceled") {
        res.status(409).json({ error: "A fully canceled subscription cannot be reactivated; create a new checkout" });
        return;
      }
      subscription = await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: false });
    } else {
      subscription = await stripe.subscriptions.retrieve(subscription.id, { expand: ["items.data.price"] });
    }
    const active = entitled(subscription.status);
    const plan = active ? normalizePlan(subscription.metadata?.plan ?? row.plan) : "gratuito";
    const update = {
      plan,
      stripe_subscription_id: subscription.id,
      stripe_subscription_status: subscription.status,
      stripe_current_period_end: periodEnd(subscription),
    };
    const { error: updateError } = await supabaseAdmin.from("profiles").update(update).eq("id", userId);
    if (updateError) throw new Error(updateError.message);
    await applyPlanChangeToAllCredits(userId);
    req.log.info({
      adminId,
      targetUserId: userId,
      action: parsed.data.action,
      before,
      after: { status: subscription.status, cancel_at_period_end: subscription.cancel_at_period_end, plan },
    }, "admin finance subscription action completed");
    res.json({ ok: true, action: parsed.data.action, status: subscription.status, cancel_at_period_end: subscription.cancel_at_period_end, plan });
  } catch (error) {
    req.log.error({ err: error, targetUserId: req.params.userId }, "admin finance action failed");
    res.status(500).json({ error: error instanceof Error ? error.message : "Finance action failed" });
  }
});

export default router;