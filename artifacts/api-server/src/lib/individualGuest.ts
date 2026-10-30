import Stripe from "stripe";
import { createHash } from "node:crypto";
import { createSupabaseClient } from "./supabase.js";
import { fetchRevenueCatSubscriber } from "./revenuecatClient.js";
import { verifyRevenueCatSnapshot } from "./revenuecatSubscription.js";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";
import { customerColumn, dualStripeReady, NEW_STRIPE_PRICES, stripeClient, subscriptionAccount } from "./stripeAccounts.js";
import { readCorporateAccess } from "./corporateAccess.js";

const db = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
export class IndividualGuestError extends Error {
  constructor(message = "Não foi possível validar o acesso compartilhado.", public status = 503) { super(message); }
}
export type GuestProof = {
  provider: "stripe" | "revenuecat" | "courtesy"; plan_id: "executivo";
  profile_subscription_id?: string; started_at?: string; access_until: string;
  purchase_type?: "annual_onetime"; purchase_reference?: string;
};
type Agreement = {
  id: string; owner_user_id: string; guest_user_id: string | null;
  eligibility_source: "new_individual" | "courtesy_explicit";
  state: string; version: number; invitation_expires_at: string | null; access_until: string | null;
};
const absentSchema = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";
const denied = () => new IndividualGuestError("O titular não possui contratação elegível para este benefício.", 403);

export async function getGuestProgram() {
  const { data, error } = await db.from("individual_guest_program" as any).select("enabled,opened_at").single();
  if (absentSchema(error)) return { enabled: false, opened_at: null };
  if (error || !data) throw new IndividualGuestError();
  return data as unknown as { enabled: boolean; opened_at: string | null };
}

/** Provider truth, not the caller's plan or an administrator-entered SKU. No charges. */
export async function verifyGuestOwner(ownerId: string, source: string): Promise<GuestProof> {
  const program = await getGuestProgram();
  if (!program.enabled || !program.opened_at) throw denied();
  const { data: p, error } = await db.from("profiles")
    .select("plan,courtesy_until,stripe_subscription_id,stripe_subscription_status,stripe_customer_id,annual_plan,annual_plan_expires_at"
      + (dualStripeReady() ? ",stripe_new_customer_id,stripe_subscription_account,stripe_annual_account" : ""))
    .eq("id", ownerId).maybeSingle();
  if (error) throw new IndividualGuestError();
  const profile = p as unknown as {
    plan: string; courtesy_until: string | null; stripe_subscription_id: string | null;
    stripe_subscription_status: string | null; stripe_customer_id: string | null;
    stripe_new_customer_id?: string | null; stripe_subscription_account?: string | null;
    annual_plan: string | null; annual_plan_expires_at: string | null;
  } | null;
  if (!profile || profile.plan !== "executivo") throw denied();
  const row = profile;
  if (source === "courtesy_explicit") {
    if (!row.courtesy_until || Date.parse(row.courtesy_until) <= Date.now()) throw denied();
    return { provider: "courtesy", plan_id: "executivo", access_until: row.courtesy_until };
  }
  const annual = row.annual_plan === "executivo" && row.annual_plan_expires_at
    && Date.parse(row.annual_plan_expires_at) > Date.now();
  if (source !== "new_individual" || !annual && (row.stripe_subscription_status !== "active" || !row.stripe_subscription_id)) throw denied();
  const subscriptionId = row.stripe_subscription_id ?? "";
  let proof: GuestProof;
  try {
    if (annual) {
      proof = await verifyAnnualGuestPurchase(ownerId, row.stripe_customer_id, row.annual_plan_expires_at!, program.opened_at);
    } else if (subscriptionId.startsWith("rc:") || subscriptionId.startsWith("revenuecat:")) {
      const response = await fetchRevenueCatSubscriber(ownerId);
      if (!response.ok) throw new IndividualGuestError();
      const snapshot = verifyRevenueCatSnapshot(await response.json());
      if (snapshot.plan !== "executivo" || !snapshot.accessUntil) throw denied();
      const entitlement = snapshot.snapshot.subscriber.entitlements.business;
      const subscription = snapshot.snapshot.subscriber.subscriptions?.[entitlement.product_identifier];
      if (!subscription?.original_purchase_date) throw new IndividualGuestError();
      proof = { provider: "revenuecat", plan_id: "executivo", profile_subscription_id: subscriptionId,
        started_at: subscription.original_purchase_date, access_until: snapshot.accessUntil };
    } else {
      if (!subscriptionId.startsWith("sub_")) throw new IndividualGuestError();
      const account = subscriptionAccount(row);
      const stripe = stripeClient(account);
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      const { data: plan, error: planError } = await db.from("plans")
        .select("stripe_price_id,stripe_price_id_annual_recurring").eq("id", "executivo").single();
      if (planError || !plan) throw new IndividualGuestError();
      const customer = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
      const prices = account === "new" ? [NEW_STRIPE_PRICES.executivo.monthly, NEW_STRIPE_PRICES.executivo.annual]
        : [plan.stripe_price_id, plan.stripe_price_id_annual_recurring].filter(Boolean);
      const item = subscription.items.data[0];
      if (subscription.status !== "active" || !subscription.livemode || subscription.items.data.length !== 1
        || !item || (item.quantity ?? 1) !== 1 || !prices.includes(item.price.id)
        || !row[customerColumn(account)] || customer !== row[customerColumn(account)]) throw denied();
      proof = { provider: "stripe", plan_id: "executivo", profile_subscription_id: subscriptionId,
        started_at: new Date(subscription.created * 1000).toISOString(),
        access_until: new Date(item.current_period_end * 1000).toISOString() };
    }
  } catch (err) {
    if (err instanceof IndividualGuestError) throw err;
    throw new IndividualGuestError();
  }
  if (!proof.started_at || !Number.isFinite(Date.parse(proof.started_at))
    || !Number.isFinite(Date.parse(proof.access_until))) throw new IndividualGuestError();
  if (Date.parse(proof.started_at) < Date.parse(program.opened_at)
    || Date.parse(proof.access_until) <= Date.now()) throw denied();
  if (Date.parse(proof.started_at) > Date.now()+60_000) throw new IndividualGuestError();
  return proof;
}

async function verifyAnnualGuestPurchase(ownerId: string, customerId: string | null, accessUntil: string, openedAt: string): Promise<GuestProof> {
  if (!customerId || !process.env.STRIPE_SECRET_KEY) throw new IndividualGuestError();
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
    apiVersion: "2026-03-25.dahlia", timeout: PROVIDER_TIMEOUTS_MS.stripe, maxNetworkRetries: 0,
  });
  const deadline = Date.now()+PROVIDER_TIMEOUTS_MS.stripe;
  const options = () => {
    const timeout = deadline-Date.now();
    if (timeout<=0) throw new IndividualGuestError();
    return { timeout };
  };
  const { data: plan, error } = await db.from("plans").select("stripe_price_id_annual_onetime").eq("id","executivo").single();
  if (error || !plan?.stripe_price_id_annual_onetime) throw new IndividualGuestError();
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const sessions = await stripe.checkout.sessions.list({ customer: customerId, limit: 100, ...(cursor ? { starting_after: cursor } : {}) }, options());
    for (const session of sessions.data) {
      if (session.created*1000 < Date.parse(openedAt)) continue;
      if (session.mode !== "payment" || session.payment_status !== "paid" || session.status !== "complete"
        || !session.livemode || session.metadata?.supabase_user_id !== ownerId
        || session.metadata?.plan !== "executivo" || session.metadata?.annual_mode !== "onetime") continue;
      const lines = await stripe.checkout.sessions.listLineItems(session.id, { limit: 2 }, options());
      if (lines.has_more || lines.data.length !== 1 || lines.data[0].quantity !== 1
        || lines.data[0].price?.id !== plan.stripe_price_id_annual_onetime) throw denied();
      const intentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
      if (!intentId) throw denied();
      const intent = await stripe.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] }, options());
      const charge = intent.latest_charge;
      if (intent.status !== "succeeded" || intent.amount_received <= 0 || !charge || typeof charge === "string"
        || charge.refunded || charge.amount_refunded > 0 || charge.disputed) throw denied();
      return { provider: "stripe", plan_id: "executivo", purchase_type: "annual_onetime",
        purchase_reference: session.id, started_at: new Date(session.created*1000).toISOString(), access_until: accessUntil };
    }
    if (!sessions.has_more) throw denied();
    if (!sessions.data.length) throw new IndividualGuestError();
    cursor = sessions.data.at(-1)!.id;
  }
  throw new IndividualGuestError(); // Bounded evidence, never guess from a truncated list.
}

async function participantAgreements(actorId: string): Promise<Agreement[]> {
  const { data, error } = await db.from("individual_guest_agreements" as any)
    .select("id,owner_user_id,guest_user_id,eligibility_source,state,version,invitation_expires_at,access_until")
    .or(`owner_user_id.eq.${actorId},guest_user_id.eq.${actorId}`)
    .in("state", ["draft", "ready", "pending", "active"]);
  if (absentSchema(error)) return [];
  if (error) throw new IndividualGuestError();
  return (data ?? []) as unknown as Agreement[];
}

export async function findGuestAgreement(actorId: string, agreementId: string) {
  const agreement = (await participantAgreements(actorId)).find(a => a.id === agreementId);
  if (!agreement) throw new IndividualGuestError("Vínculo não encontrado.", 404);
  return agreement;
}

/** Called before reads AND again immediately before a transactional debit. */
export async function refreshGuestWalletIfPresent(actorId: string, walletId: string): Promise<boolean> {
  const { data, error } = await db.from("individual_guest_agreements" as any)
    .select("id,owner_user_id,guest_user_id,eligibility_source,state").eq("id", walletId).maybeSingle();
  if (absentSchema(error)) return false; // DB-first deployment, no benefit before migration.
  if (error) throw new IndividualGuestError();
  if (!data) return false; // Existing legacy company, never inferred as a guest.
  const a = data as unknown as Agreement;
  if (a.state !== "active" || (actorId !== a.owner_user_id && actorId !== a.guest_user_id)) throw denied();
  const proof = await verifyGuestOwner(a.owner_user_id, a.eligibility_source);
  const refreshed = await db.rpc("refresh_individual_guest_proof" as any, {
    p_actor_id: actorId, p_agreement_id: walletId, p_proof: proof,
  });
  if (refreshed.error) throw new IndividualGuestError();
  return true;
}

export async function getIndividualGuestStatus(actorId: string) {
  const program = await getGuestProgram();
  if (!program.enabled) return { program_enabled: false, owned: null, incoming: [], shared: null, features: [] as string[] };
  const agreements = await participantAgreements(actorId);
  let owned = agreements.find(a => a.owner_user_id === actorId) ?? null;
  // Opening the program is manual. A genuinely NEW paid purchase then includes
  // the benefit automatically; courtesy and legacy subscribers never self-authorize.
  if (program.enabled && !owned && !agreements.some(a => a.guest_user_id === actorId)) {
    try {
      const proof = await verifyGuestOwner(actorId, "new_individual");
      const reference = proof.purchase_reference ?? proof.profile_subscription_id!;
      const hex = createHash("sha256").update(`individual-guest:${actorId}:${reference}`).digest("hex");
      const requestId = `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
      const { error } = await db.rpc("manage_individual_guest" as any, {
        p_actor_id: actorId, p_request_id: requestId, p_action: "self_authorize", p_agreement_id: null,
        p_payload: { owner_user_id: actorId, eligibility_source: "new_individual",
          source_reference: reference }, p_proof: proof,
      });
      if (error) throw new IndividualGuestError();
      const refreshed = await participantAgreements(actorId);
      owned = refreshed.find(a => a.owner_user_id === actorId) ?? null;
      agreements.splice(0, agreements.length, ...refreshed);
    } catch (err) {
      if (!(err instanceof IndividualGuestError) || err.status !== 403) throw err;
    }
  }
  const guestLink = agreements.find(a => a.guest_user_id === actorId && a.state === "active");
  const ids = [...new Set(agreements.flatMap(a => [a.owner_user_id, a.guest_user_id]).filter((id): id is string => !!id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data, error } = await db.from("profiles").select("id,username").in("id", ids);
    if (error) throw new IndividualGuestError();
    for (const row of data ?? []) names.set(row.id, row.username ?? "");
  }
  let shared: null | { id: string; version: number; owner_username: string; features: string[]; plan_id: string } = null;
  if (guestLink && program.enabled) {
    try {
      await refreshGuestWalletIfPresent(actorId, guestLink.id);
      const { data: plan, error } = await db.from("plans").select("features").eq("id", "executivo").single();
      if (error || !plan) throw new IndividualGuestError();
      shared = { id: guestLink.id, version: guestLink.version, owner_username: names.get(guestLink.owner_user_id) ?? "",
        features: Array.isArray(plan.features) ? plan.features.filter((key: unknown): key is string =>
          typeof key === "string" && key !== "__all__" && !/^(admin\.|finance\.)/.test(key)) : [], plan_id: "executivo" };
    } catch (err) {
      // Definitive expiration/revocation is not a provider outage; outages surface as 503.
      if (!(err instanceof IndividualGuestError) || err.status !== 403) throw err;
    }
  }
  return {
    program_enabled: program.enabled,
    owned: owned && !guestLink ? { id: owned.id, state: owned.state, version: owned.version, guest_user_id: owned.guest_user_id,
      guest_username: owned.guest_user_id ? names.get(owned.guest_user_id) ?? null : null,
      invitation_expires_at: owned.invitation_expires_at, access_until: owned.access_until } : null,
    incoming: program.enabled ? agreements.filter(a => a.guest_user_id === actorId && a.state === "pending"
      && !!a.invitation_expires_at && Date.parse(a.invitation_expires_at) > Date.now())
      .map(a => ({ id: a.id, owner_username: names.get(a.owner_user_id) ?? "", version: a.version,
        invitation_expires_at: a.invitation_expires_at })) : [],
    shared, features: shared?.features ?? [],
  };
}

/** Only plan features are inherited. No admin flag, private grant, content or history. */
export async function getIndividualGuestFeatures(actorId: string): Promise<string[]> {
  const corporateFeatures = (await readCorporateAccess(actorId))?.features ?? [];
  const program = await getGuestProgram();
  if (!program.enabled) return corporateFeatures;
  const links = await participantAgreements(actorId);
  if (!links.some(a => a.guest_user_id === actorId && a.state === "active")) return corporateFeatures;
  return [...new Set([...corporateFeatures, ...(await getIndividualGuestStatus(actorId)).features])];
}

/** Communications must not refresh wallets or self-authorize a guest benefit. */
export async function readGuestCommunicationAccess(actorId: string): Promise<{ features: string[]; ai: boolean }> {
  const empty = { features: [] as string[], ai: false };
  if (!(await getGuestProgram()).enabled) return empty;
  const link = (await participantAgreements(actorId)).find(a => a.guest_user_id === actorId && a.state === "active");
  if (!link) return empty;
  try {
    const proof = await verifyGuestOwner(link.owner_user_id, link.eligibility_source);
    if (Date.parse(proof.access_until) <= Date.now()) return empty;
    const result = await db.from("plans").select("features,ai_search_credits").eq("id", "executivo").single();
    if (result.error || !result.data) throw new IndividualGuestError();
    return { features: result.data.features ?? [], ai: Number(result.data.ai_search_credits) > 0 };
  } catch (error) {
    if (error instanceof IndividualGuestError && error.status === 403) return empty;
    throw error;
  }
}

export async function manageIndividualGuest(input: {
  actorId: string; requestId: string; action: string; agreementId?: string; payload: Record<string, unknown>;
}) {
  let proof: GuestProof | null = null;
  // Replays remain recoverable even if the provider is temporarily unavailable.
  const request = { action: input.action, agreement_id: input.agreementId ?? null, payload: input.payload };
  const { data: previous, error: previousError } = await db.from("access_foundation_events" as any)
    .select("actor_id,entity_kind,request,result").eq("request_id", input.requestId).maybeSingle();
  if (previousError) throw new IndividualGuestError();
  if (previous) {
    const event = previous as unknown as { actor_id: string; entity_kind: string; request: unknown; result: object };
    // The SQL function performs exact jsonb equality and actor validation, including on replay.
    if (event.actor_id !== input.actorId || event.entity_kind !== "guest") throw new IndividualGuestError("Operação inválida.", 409);
  } else if (input.action === "authorize") {
    proof = await verifyGuestOwner(String(input.payload.owner_user_id), String(input.payload.eligibility_source));
  } else if (["invite", "accept"].includes(input.action)) {
    const a = await findGuestAgreement(input.actorId, input.agreementId!);
    proof = await verifyGuestOwner(a.owner_user_id, a.eligibility_source);
  }
  const { data, error } = await db.rpc("manage_individual_guest" as any, {
    p_actor_id: input.actorId, p_request_id: input.requestId, p_action: request.action,
    p_agreement_id: request.agreement_id, p_payload: request.payload, p_proof: proof,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404
      : ["23505", "40001"].includes(error.code) ? 409 : error.code === "22023" ? 400 : 503;
    throw new IndividualGuestError(status === 409 ? "O vínculo mudou. Atualize e revise antes de continuar."
      : "Não foi possível concluir a alteração do convidado.", status);
  }
  if (!data || typeof data !== "object") throw new IndividualGuestError();
  const result = data as Record<string, unknown>;
  if (input.action === "program") {
    if (typeof result.enabled !== "boolean" || !(result.opened_at === null || typeof result.opened_at === "string")) throw new IndividualGuestError();
  } else if (typeof result.id !== "string" || !Number.isSafeInteger(result.version)
    || !["draft", "ready", "pending", "active", "revoked", "ended"].includes(String(result.state))) {
    throw new IndividualGuestError();
  }
  return data;
}
