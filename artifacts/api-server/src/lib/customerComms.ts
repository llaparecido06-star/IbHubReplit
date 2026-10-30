import { createHash } from "node:crypto";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";
import { enqueueArtifact, PermanentJobError, type ArtifactHandler } from "./artifactQueue.js";
import { getCreditPurchaseEligibility } from "./planCheck.js";
import { getMarketModuleGrants, MODULE_FEATURES } from "./marketModuleAccess.js";
import { readGuestCommunicationAccess } from "./individualGuest.js";
import { customerCommsCopy, usageTrigger, type CustomerModule } from "./customerCommsPolicy.js";
import { isBrazilBusinessDay } from "./brazilBusinessDays.js";
import { BREVO_SENDER, getBrevoClient } from "./brevo.js";
import { isBrevoSuppressed } from "./adminCrmEmail.js";
import { buildUnsubscribeUrl } from "./emailUnsubscribe.js";
import { escapeHtml } from "./emailTemplates.js";
import { SUBSCRIPTION_ONBOARDING_CC } from "./subscriptionOnboarding.js";
import { logger } from "./logger.js";
import { sendPushToUser } from "./pushUtils.js";
import { sendWebPushToUser } from "./webPushUtils.js";

export const CUSTOMER_COMMS_SCAN = "customerCommsScanV1";
export const CUSTOMER_COMMS_SEND = "customerCommsSendV1";
export const commsDb = () => createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }, "background");
export const setupMissing = (error: { code?: string } | null) =>
  !!error && ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "");
export async function enrollCustomerEngagement(userId: string, activation: string, startedAt: string) {
  const { error } = await commsDb().rpc("customer_comms_enroll", {
    p_user: userId, p_activation: activation, p_started: startedAt,
  });
  if (error && !setupMissing(error)) throw new Error("Customer enrollment unavailable");
}
export async function recordCustomerUsage(userId: string, module: CustomerModule) {
  const { error } = await commsDb().rpc("customer_comms_observe", { p_user: userId, p_module: module });
  if (error && !setupMissing(error)) throw new Error("Customer activity recording unavailable");
}

/** Reuses existing additive rights; never changes a profile, quota or wallet. */
export async function customerHasModule(userId: string, module: CustomerModule): Promise<boolean> {
  const db = commsDb();
  const { data: p, error } = await db.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new Error("Customer access unavailable");
  if (!p || p.is_banned || p.deleted_at) return false;
  const [grants, corporateResult, guest] = await Promise.all([
    getMarketModuleGrants(userId), db.rpc("customer_comms_corporate_access", { p_user: userId }), readGuestCommunicationAccess(userId),
  ]);
  if (corporateResult.error) throw new Error("Customer corporate access unavailable");
  const corporate = corporateResult.data as { features: string[]; ai: boolean } | null;
  const annual = p.annual_plan_expires_at && Date.parse(p.annual_plan_expires_at) > Date.now();
  const courtesy = p.courtesy_until && Date.parse(p.courtesy_until) > Date.now();
  const paid = ["active", "trialing"].includes(p.stripe_subscription_status)
    && (!p.stripe_current_period_end || Date.parse(p.stripe_current_period_end) > Date.now());
  if (module !== "ai") {
    if (grants.includes(module) || corporate?.features.some(f => MODULE_FEATURES[module].includes(f))) return true;
    if (guest.features.some(f => MODULE_FEATURES[module].includes(f))) return true;
    if (p.is_admin || courtesy) return true;
    if (!annual && !paid) return false;
    const plan = await db.from("plans").select("features").eq("id", annual ? p.annual_plan : p.plan).maybeSingle();
    if (plan.error || !plan.data) throw new Error("Customer plan catalog unavailable");
    return plan.data.features?.some((f: string) => MODULE_FEATURES[module].includes(f)) ?? false;
  }
  const { data: grant, error: grantError } = await db.from("market_ai_access_grants").select("user_id")
    .eq("user_id", userId).maybeSingle();
  if (grantError) throw new Error("Customer AI access unavailable");
  if (grant || p.is_admin || guest.ai || corporate?.ai) return true;
  if (!paid && !annual && !courtesy) return false;
  const { data: plan, error: planError } = await db.from("plans").select("ai_search_credits")
    .eq("id", annual ? p.annual_plan : p.plan).maybeSingle();
  if (planError || !plan) throw new Error("Customer plan catalog unavailable");
  return Number(plan.ai_search_credits) > 0;
}

export async function createCommsDraft(input: {
  module: CustomerModule; source_key: string; version: string; title: string; body: string; path: string; created_by?: string;
}) {
  const db = commsDb();
  const result = await db.from("customer_comms_releases").upsert(input, {
    onConflict: "module,source_key,version", ignoreDuplicates: true,
  });
  if (result.error) throw new Error("Customer communications setup unavailable");
  const { data, error } = await db.from("customer_comms_releases").select("*")
    .eq("module", input.module).eq("source_key", input.source_key).eq("version", input.version).single();
  if (error || !data) throw new Error("Customer release unavailable");
  return data;
}
export async function capturePublishedUpdate(input: Parameters<typeof createCommsDraft>[0]) {
  try { await createCommsDraft(input); }
  catch { logger.warn("Published update awaiting customer communications setup; no notice sent"); }
}

export async function queueCommsDeliveries() {
  const db = commsDb();
  const { data, error } = await db.from("customer_comms_deliveries").select("id")
    .eq("status", "queued").order("created_at").limit(500);
  if (error) throw new Error("Customer delivery queue unavailable");
  for (const row of data ?? []) await enqueueArtifact({
    type: CUSTOMER_COMMS_SEND, payload: { deliveryId: row.id },
    idempotencyKey: `customer-comms:${row.id}`, maxAttempts: 20,
  }).then(async job => {
    if (job.status === "dead") {
      const result = await db.from("customer_comms_deliveries").update({ status: "failed" }).eq("id", row.id);
      if (result.error) throw new Error("Customer dead-letter reconciliation unavailable");
    }
  });
}
export const scanCustomerEngagement: ArtifactHandler = async () => {
  const db = commsDb();
  const settings = await db.from("customer_comms_settings").select("enabled_at,installed_at").single();
  if (setupMissing(settings.error)) return; // DB-first rollout, never a historical sweep.
  if (settings.error) throw new Error("Customer automation setup unavailable");
  // Repair a draft capture lost after publication, without announcing historical
  // content or interpreting an incomplete raw data upload as a publication.
  for (const source of [
    { table: "market_posts", fields: "id,content", since: "created_at", module: "market", prefix: "market-post:" },
    { table: "market_presentations", fields: "id,title,description,slides_version", since: "updated_at", module: "presentations", prefix: "presentation:" },
    { table: "market_ai_knowledge_documents", fields: "id", since: "processed_at", module: "ai", prefix: "ai-document:" },
  ] as const) {
    for (let offset = 0; ; offset += 250) {
      let query = db.from(source.table).select(source.fields).gte(source.since, settings.data!.installed_at)
        .order("id").range(offset, offset+249);
      if (source.module === "presentations") query = query.eq("published", true);
      if (source.module === "ai") query = query.eq("status", "ready");
      const page = await query;
      if (page.error) throw new Error("Published update reconciliation unavailable");
      const rows = page.data as unknown as { id:string; content?:string; title?:string; description?:string; slides_version?:number }[];
      for (const row of rows ?? []) await createCommsDraft({
        module: source.module, source_key: `${source.prefix}${row.id}`,
        version: source.module === "presentations" ? String(row.slides_version ?? "1") : "1",
        title: row.title || (source.module === "ai" ? "Nova atualização na IA de Mercado" : "Novo conteúdo no Mercado"),
        body: row.description || row.content?.slice(0,1000) || "Uma atualização foi publicada e está disponível para consulta.",
        path: source.module === "ai" ? "/app/mercado-ia" : "/app/mercado",
      });
      if (!rows || rows.length < 250) break;
    }
  }
  if (settings.data?.enabled_at) {
    for (let offset = 0; ; offset += 250) {
      const { data, error } = await db.from("customer_engagement").select("*").order("user_id").range(offset, offset + 249);
      if (error) throw new Error("Customer usage scan unavailable");
      for (const row of data ?? []) {
        const trigger = usageTrigger(row);
        if (!trigger) continue;
        const { error: insertError } = await db.from("customer_comms_deliveries").upsert({
          user_id: row.user_id, event_key: `${trigger.kind}:${row.activation_key}:${trigger.baseline}`,
          module: null, kind: trigger.kind, baseline: trigger.baseline,
        }, { onConflict: "user_id,event_key", ignoreDuplicates: true });
        if (insertError) throw new Error("Customer usage trigger persistence unavailable");
      }
      if (!data || data.length < 250) break;
    }
  }
  await queueCommsDeliveries();
};

function noticeId(id: string) {
  const h = createHash("sha256").update(`customer-comms:${id}`).digest("hex");
  return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
}

export const sendCustomerCommunication: ArtifactHandler = async job => {
  const id = (job.payload as { deliveryId?: string })?.deliveryId;
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) throw new PermanentJobError("Invalid customer delivery");
  const db = commsDb();
  const { data: d, error } = await db.from("customer_comms_deliveries").select("*").eq("id", id).single();
  if (error || !d) throw new Error("Customer delivery lookup unavailable");
  if (["accepted", "skipped"].includes(d.status)) return;
  const channels = { ...d.channels } as Record<string, unknown>;
  const save = async (patch: Record<string, unknown>) => {
    const result = await db.from("customer_comms_deliveries").update({ ...patch, channels }).eq("id", id);
    if (result.error) throw new Error("Customer delivery checkpoint unavailable");
  };
  const skip = async () => save({ status: "skipped" });
  const now = new Date();
  if (!isBrazilBusinessDay(now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })))
    throw new Error("Customer communication awaits a business day");
  const [{ data: p, error: pe }, auth] = await Promise.all([
    db.from("profiles").select("*").eq("id", d.user_id).maybeSingle(),
    db.auth.admin.getUserById(d.user_id),
  ]);
  if (pe || auth.error) throw new Error("Customer recipient unavailable");
  if (!p || p.is_banned || p.deleted_at) { await skip(); return; }
  let release: any = null;
  if (d.kind === "release") {
    const result = await db.from("customer_comms_releases").select("*").eq("id", d.release_id).single();
    if (result.error) throw new Error("Customer release lookup unavailable");
    release = result.data;
    if (release?.status !== "approved" || !await customerHasModule(d.user_id, d.module)) { await skip(); return; }
    // A presentation removed after approval must never be announced.
    if (release.source_key.startsWith("presentation:")) {
      const source = await db.from("market_presentations").select("published,slides_version")
        .eq("id", release.source_key.slice(13)).maybeSingle();
      if (source.error) throw new Error("Presentation publication lookup unavailable");
      if (!source.data?.published || String(source.data.slides_version ?? "1") !== release.version) { await skip(); return; }
    }
    if (release.source_key.startsWith("market-post:")) {
      const source = await db.from("market_posts").select("id").eq("id", release.source_key.slice(12)).maybeSingle();
      if (source.error) throw new Error("Market publication lookup unavailable");
      if (!source.data) { await skip(); return; }
    }
    if (release.source_key.startsWith("ai-document:")) {
      const source = await db.from("market_ai_knowledge_documents").select("status")
        .eq("id", release.source_key.slice(12)).maybeSingle();
      if (source.error) throw new Error("AI publication lookup unavailable");
      if (source.data?.status !== "ready") { await skip(); return; }
    }
  } else {
    const state = await db.from("customer_engagement").select("*").eq("user_id", d.user_id).maybeSingle();
    if (state.error) throw new Error("Customer activity lookup unavailable");
    const current = state.data && usageTrigger(state.data, now);
    if (!current || current.kind !== d.kind || Date.parse(current.baseline) !== Date.parse(d.baseline)) { await skip(); return; }
    const eligible = await getCreditPurchaseEligibility(d.user_id);
    if (!eligible.eligible) { await skip(); return; }
    if (!await customerHasModule(d.user_id, "ai") && !await customerHasModule(d.user_id, "market")
      && !await customerHasModule(d.user_id, "presentations")) { await skip(); return; }
  }
  const email = auth.data.user?.email;
  const opt = email ? await db.from("admin_crm_email_optouts").select("email_normalized")
    .eq("email_normalized", email.toLowerCase()).maybeSingle() : null;
  if (opt?.error) throw new Error("Customer communication preference lookup unavailable");
  const reservation = await db.rpc("customer_comms_frequency", { p_delivery: id });
  if (reservation.error) throw new Error("Customer communication frequency lookup unavailable");
  if (!reservation.data) throw new Error("Customer communication deferred by frequency limit");
  const copy = customerCommsCopy(p.lang, d.kind);
  const path = release?.path ?? "/app";
  const unsubscribe = buildUnsubscribeUrl(d.user_id);
  const url = new URL(path, new URL(unsubscribe).origin).toString();
  const title = release?.title ?? copy.title;
  const body = release?.body ?? copy.body;
  if (!channels.email) {
    if (!email || p.notif_email === false || opt?.data || await isBrevoSuppressed(email)) channels.email = "suppressed";
    else {
      const client = getBrevoClient();
      if (!client) throw new Error("Customer e-mail provider unavailable");
      // Write-ahead marker: a timeout after provider acceptance is ambiguous.
      // Never automatically repeat such a send outside the provider's dedupe window.
      channels.email = "sending"; await save({});
      try {
      const result = await client.transactionalEmails.sendTransacEmail({
        sender: BREVO_SENDER, to: [{ email }],
        cc: email.toLowerCase() === SUBSCRIPTION_ONBOARDING_CC.email.toLowerCase() ? undefined : [SUBSCRIPTION_ONBOARDING_CC],
        subject: title, tags: ["customer-communications"],
        htmlContent: `<html><body style="font-family:Arial,sans-serif;color:#0d1b2a;padding:28px;max-width:600px"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body).replace(/\n/g,"<br>")}</p><p><a href="${escapeHtml(url)}">${escapeHtml(copy.open)}</a></p><p><a href="${escapeHtml(unsubscribe)}">${escapeHtml(copy.unsubscribe)}</a></p></body></html>`,
        headers: { idempotencyKey: createHash("sha256").update(`customer-comms:${id}:email`).digest("hex") },
      }, { maxRetries: 0, timeoutInSeconds: 15 });
      if (!result.messageId) throw new Error("Customer e-mail acceptance unconfirmed");
      channels.email = "accepted"; channels.message_id = result.messageId;
      } catch { channels.email = "uncertain"; }
    }
    await save({ sent_at: new Date().toISOString() });
  }
  const metadata = { customer_comms: true, comms_kind: d.kind, web_path: path,
    deepLink: d.module === "ai" ? "/(tabs)/market-ai" : "/(tabs)", delivery_id: id };
  if (p.notif_feed === false) {
    channels.inbox = "suppressed"; channels.push = "suppressed";
  }
  if (!channels.inbox) {
    const result = await db.from("notifications").upsert({
      id: noticeId(id), user_id: d.user_id, actor_id: null, type: "content_unlock",
      message: release ? `${copy.body} ${release.title}` : copy.body, read: false, metadata,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (result.error) throw new Error("Customer notification inbox unavailable");
    channels.inbox = "persisted"; await save({});
  }
  if (!channels.push) {
    await sendPushToUser({ userId: d.user_id, title: copy.title, body: copy.body,
      data: { ...metadata, type: "customer_comms" }, idempotencyKey: `customer-comms:${id}:expo` });
    await sendWebPushToUser(d.user_id, { title: copy.title, body: copy.body,
      url: path, notificationType: "customer_comms", localizationData: metadata }, `customer-comms:${id}:web`);
    channels.push = "queued"; await save({});
  }
  await save({ status: ["uncertain","sending"].includes(String(channels.email)) ? "failed"
    : channels.email === "accepted" ? "accepted" : "skipped",
    sent_at: new Date().toISOString() });
};
