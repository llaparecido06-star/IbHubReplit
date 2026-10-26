import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseClient as createClient } from "./supabase.js";
import { logger } from "./logger.js";
import { providerTimeoutSignal } from "./providerTimeouts.js";
import { enqueueArtifact, PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { localizePushForUser } from "./notificationLocalization.js";
import { isExpoPushToken, withExpoDisplayDefaults } from "./expoPushTransport.js";

const supabaseAdmin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
export interface ExpoPushMessage { to: string; title?: string; body?: string; data?: Record<string, unknown>; sound?: "default" | null; badge?: number; }
interface ExpoTicket { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } }
interface ExpoReceipt { status: "ok" | "error"; message?: string; details?: { error?: string } }
const pushPayload = z.object({ userId: z.string().min(1), title: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()).optional() });
const broadcastPayload = z.object({ title: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()).optional(), excludeUserId: z.string().optional() });
const receiptPayload = z.object({ receiptIds: z.array(z.string().min(1)).min(1), context: z.string() });

function describeExpoError(code: string | undefined): string {
  switch (code) {
    case "DeviceNotRegistered": return "Token no longer valid — device uninstalled or token rotated";
    case "InvalidCredentials": return "APNs credentials invalid or missing";
    case "MessageRateExceeded": return "Too many messages sent to this device";
    case "MessageTooBig": return "Payload too large";
    case "MismatchSenderId": return "FCM sender ID mismatch";
    default: return code ?? "unknown error";
  }
}

/** Provider-only delivery. Queue handlers are the only callers of this function. */
export async function directDeliverExpoMessages(messages: ExpoPushMessage[]): Promise<{ dead: Set<string>; receiptIds: string[]; errorCount: number }> {
  const dead = new Set<string>(), receiptIds: string[] = [];
  let errorCount = 0;
  for (let offset = 0; offset < messages.length; offset += 100) {
    const chunk = messages.slice(offset, offset + 100).map(withExpoDisplayDefaults);
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { Accept: "application/json", "Accept-encoding": "gzip, deflate", "Content-Type": "application/json" }, body: JSON.stringify(chunk), signal: providerTimeoutSignal("expoPush") });
      if (!res.ok) throw new Error(`Expo push returned HTTP ${res.status}`);
      const tickets = ((await res.json()) as { data?: ExpoTicket[] }).data ?? [];
      tickets.forEach((ticket, idx) => {
        const token = chunk[idx]?.to ?? "unknown", code = ticket.details?.error;
        if (ticket.status === "ok") { if (ticket.id) receiptIds.push(ticket.id); return; }
        errorCount++;
        if (code === "DeviceNotRegistered") dead.add(token);
        else logger.warn({ token: token.slice(-12), errorCode: code, reason: describeExpoError(code), expoMessage: ticket.message }, "push: ticket error");
      });
    } catch (err) {
      logger.error({ err }, "push: failed to send chunk to Expo API");
      throw err;
    }
  }
  if (errorCount > dead.size) {
    throw new Error(`Expo rejected ${errorCount - dead.size} push notification(s) with retryable errors`);
  }
  return { dead, receiptIds, errorCount };
}

async function purgeDeadTokens(tokens: Set<string>): Promise<void> {
  if (!tokens.size) return;
  const { error } = await supabaseAdmin.from("push_tokens").delete().in("token", [...tokens]);
  if (error) logger.warn({ err: error, count: tokens.size }, "push: failed to purge dead tokens");
  else logger.info({ count: tokens.size }, "push: purged dead tokens");
}

/** Provider-only receipt polling, scheduled as a durable queue job. */
export async function directPollExpoReceipts(receiptIds: string[], context: string): Promise<void> {
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/getReceipts", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ ids: receiptIds }), signal: providerTimeoutSignal("expoPush") });
    if (!res.ok) throw new Error(`Expo receipts returned ${res.status}`);
    const receipts = ((await res.json()) as { data?: Record<string, ExpoReceipt> }).data ?? {};
    let ok = 0, errors = 0; const errorsByCode: Record<string, number> = {};
    for (const [id, receipt] of Object.entries(receipts)) {
      if (receipt.status === "ok") { ok++; continue; }
      errors++; const code = receipt.details?.error ?? "unknown"; errorsByCode[code] = (errorsByCode[code] ?? 0) + 1;
      logger.warn({ receiptId: id, errorCode: code, reason: describeExpoError(code), context }, "push receipt: delivery error");
    }
    logger.info({ context, checked: receiptIds.length, ok, errors, errorsByCode }, "push receipts: check complete");
  } catch (err) { logger.error({ err, context }, "push receipts: unexpected error"); throw err; }
}

export async function directDeliverPushToUser(userId: string, title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const localized = await localizePushForUser(userId, { title, body, data });
  const { data: rows, error } = await supabaseAdmin.from("push_tokens").select("token").eq("user_id", userId);
  if (error) throw error;
  const messages = [...new Set(((rows ?? []) as { token: string }[]).map(r => r.token))]
    .filter(isExpoPushToken)
    .map(to => ({ to, title: localized.title, body: localized.body, data: data ?? {}, sound: "default" as const }));
  if (!messages.length) return;
  const result = await directDeliverExpoMessages(messages);
  await purgeDeadTokens(result.dead);
  if (result.receiptIds.length) await enqueueArtifact({ type: "expoReceiptCheck", payload: { receiptIds: result.receiptIds, context: `sendPushToUser:${userId}` }, idempotencyKey: `expo-receipts:${result.receiptIds.join(",")}`, availableAt: new Date(Date.now() + 30_000).toISOString() });
}

export async function directBroadcastPushToAllUsers(title: string, body: string, data?: Record<string, unknown>, excludeUserId?: string): Promise<void> {
  let query = supabaseAdmin.from("push_tokens").select("token");
  if (excludeUserId) query = query.neq("user_id", excludeUserId);
  const { data: rows, error } = await query;
  if (error) throw error;
  const messages = ((rows ?? []) as { token: string }[]).map(r => r.token).filter(isExpoPushToken).map(to => ({ to, title, body, data: data ?? {}, sound: "default" as const }));
  for (let i = 0; i < messages.length; i += 100) {
    const result = await directDeliverExpoMessages(messages.slice(i, i + 100));
    await purgeDeadTokens(result.dead);
    if (result.receiptIds.length) await enqueueArtifact({ type: "expoReceiptCheck", payload: { receiptIds: result.receiptIds, context: "broadcastPushToAllUsers" }, idempotencyKey: `expo-receipts:broadcast:${result.receiptIds.join(",")}`, availableAt: new Date(Date.now() + 30_000).toISOString() });
  }
}

export async function sendPushToUser(opts: { userId: string; title: string; body: string; data?: Record<string, unknown>; idempotencyKey?: string }): Promise<void> {
  await enqueueArtifact({ type: "expoPushUser", payload: opts, idempotencyKey: opts.idempotencyKey ?? `expo-user:${opts.userId}:${randomUUID()}` });
}
export async function broadcastPushToAllUsers(opts: { title: string; body: string; data?: Record<string, unknown>; excludeUserId?: string; idempotencyKey?: string }): Promise<void> {
  await enqueueArtifact({ type: "expoPushBroadcast", payload: opts, idempotencyKey: opts.idempotencyKey ?? `expo-broadcast:${randomUUID()}` });
}

export async function handleExpoPushUser(job: ArtifactJob): Promise<void> {
  const p = pushPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError(`Malformed expoPushUser payload: ${p.error.message}`);
  await directDeliverPushToUser(p.data.userId, p.data.title, p.data.body, p.data.data);
}
export async function handleExpoPushBroadcast(job: ArtifactJob): Promise<void> {
  const p = broadcastPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError(`Malformed expoPushBroadcast payload: ${p.error.message}`);

  // Fan out from the durable parent into deterministic per-user jobs. Pages are
  // deliberately bounded: a broadcast must never materialize all token rows or
  // submit one unbounded provider request. Re-reading a page on retry is safe
  // because the parent/user idempotency key is stable.
  const pageSize = 500;
  let previousUserId: string | null = null;
  for (let offset = 0; ; offset += pageSize) {
    let query = supabaseAdmin
      .from("push_tokens")
      .select("user_id")
      .order("user_id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (p.data.excludeUserId) query = query.neq("user_id", p.data.excludeUserId);

    const { data: rows, error } = await query;
    if (error) throw error;
    const userIds = [...new Set(((rows ?? []) as Array<{ user_id: string | null }>)
      .map(row => row.user_id)
      .filter((userId): userId is string => Boolean(userId) && userId !== previousUserId))];

    for (const userId of userIds) {
      await enqueueArtifact({
        type: "expoPushUser",
        payload: { userId, title: p.data.title, body: p.data.body, data: p.data.data },
        idempotencyKey: `expo-broadcast:${job.id}:${userId}`,
      });
    }
    const lastRow = (rows ?? []).at(-1) as { user_id?: string | null } | undefined;
    if (lastRow?.user_id) previousUserId = lastRow.user_id;
    if ((rows ?? []).length < pageSize) break;
  }
}
export async function handleExpoReceiptCheck(job: ArtifactJob): Promise<void> {
  const p = receiptPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError(`Malformed expoReceiptCheck payload: ${p.error.message}`);
  await directPollExpoReceipts(p.data.receiptIds, p.data.context);
}