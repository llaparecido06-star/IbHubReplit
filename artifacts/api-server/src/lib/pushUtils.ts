import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseClient as createClient } from "./supabase.js";
import { logger } from "./logger.js";
import { providerTimeoutSignal } from "./providerTimeouts.js";
import { enqueueArtifact, PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { localizePushForUser } from "./notificationLocalization.js";
import { isExpoPushToken, withExpoDisplayDefaults } from "./expoPushTransport.js";
import { pushContext, pushFailure } from "./pushDiagnostics.js";
import { readPushCheckpoints, recordPushReceipt, savePushCheckpoints, tokenFingerprint, type PushCheckpoint } from "./pushCheckpoints.js";

const supabaseAdmin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
export interface ExpoPushMessage { to: string; title?: string; body?: string; data?: Record<string, unknown>; sound?: "default" | null; badge?: number; }
interface ExpoTicket { status: "ok" | "error"; id?: string; message?: string; details?: { error?: string } }
interface ExpoReceipt { status: "ok" | "error"; message?: string; details?: { error?: string } }
const pushPayload = z.object({ userId: z.string().min(1), title: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()).optional() });
const broadcastPayload = z.object({ title: z.string(), body: z.string(), data: z.record(z.string(), z.unknown()).optional(), excludeUserId: z.string().optional() });
const receiptPayload = z.object({ receiptIds: z.array(z.string().min(1)).min(1), context: z.string() });

/** A known accepted ticket is never resent for this delivery key. Expo has no
 * idempotent-send API: an unknown result after a network/process failure still
 * has at-least-once semantics, not a promise of exactly-once device delivery. */
export async function directDeliverExpoMessages(messages: ExpoPushMessage[], deliveryKey: string = randomUUID()): Promise<{
  dead: Set<string>; receiptIds: string[]; errorCount: number; retryableCount: number;
}> {
  const dead = new Set<string>(), receiptIds: string[] = [];
  let errorCount = 0, retryableCount = 0;
  const previous = await readPushCheckpoints(deliveryKey);
  const saved = new Map(previous.map(row => [row.token_fingerprint, row]));
  for (const row of previous) {
    if (row.state === "accepted" && row.ticket_id) receiptIds.push(row.ticket_id);
    if (row.state === "terminal" && row.error_code === "DeviceNotRegistered") {
      for (const message of messages) if (tokenFingerprint(message.to) === row.token_fingerprint) dead.add(message.to);
    }
  }
  const pending = [...new Map(messages.map(message => [message.to, message])).values()]
    .filter(message => !saved.has(tokenFingerprint(message.to)));
  logger.info({ stage: "expo_submission", attempted: pending.length, alreadyRecorded: saved.size }, "push: submission started");
  for (let offset = 0; offset < pending.length; offset += 100) {
    const chunk = pending.slice(offset, offset + 100).map(withExpoDisplayDefaults);
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { Accept: "application/json", "Accept-encoding": "gzip, deflate", "Content-Type": "application/json" }, body: JSON.stringify(chunk), signal: providerTimeoutSignal("expoPush") });
      if (!res.ok) throw new Error(`Expo push returned HTTP ${res.status}`);
      const tickets = ((await res.json()) as { data?: ExpoTicket[] }).data ?? [];
      if (!Array.isArray(tickets) || tickets.length !== chunk.length) throw new Error("Expo ticket response incomplete");
      const checkpoint: PushCheckpoint[] = [];
      let accepted = 0, rejected = 0;
      tickets.forEach((ticket, idx) => {
        const token = chunk[idx].to;
        if (ticket.status === "ok" && ticket.id) {
          accepted++;
          receiptIds.push(ticket.id);
          checkpoint.push({ token_fingerprint: tokenFingerprint(token), state: "accepted", ticket_id: ticket.id, error_code: null });
          return;
        }
        rejected++;
        errorCount++;
        const failure = pushFailure(ticket.details?.error, ticket.message);
        if (failure.errorCode === "DeviceNotRegistered" || failure.errorCode === "MessageTooBig") {
          if (failure.errorCode === "DeviceNotRegistered") dead.add(token);
          checkpoint.push({ token_fingerprint: tokenFingerprint(token), state: "terminal", ticket_id: null, error_code: failure.errorCode });
        } else retryableCount++;
        logger.warn({ stage: "expo_ticket", outcome: "rejected", count: 1, ...failure }, "push: ticket rejected");
      });
      await savePushCheckpoints(deliveryKey, checkpoint);
      logger.info({ stage: "expo_ticket", accepted, rejected }, "push: ticket results (not device delivery)");
    } catch {
      logger.warn({ stage: "expo_submission", outcome: "unconfirmed", count: chunk.length }, "push: submission or checkpoint unavailable");
      throw new Error("Expo submission or checkpoint unavailable");
    }
  }
  return { dead, receiptIds: [...new Set(receiptIds)], errorCount, retryableCount };
}

async function purgeDeadTokens(tokens: Set<string>): Promise<void> {
  if (!tokens.size) return;
  const { error } = await supabaseAdmin.from("push_tokens").delete().in("token", [...tokens]);
  if (error) throw new Error("Push invalid-token cleanup unavailable");
  else logger.info({ count: tokens.size }, "push: purged dead tokens");
}

/** Provider-only receipt polling, scheduled as a durable queue job. */
export async function directPollExpoReceipts(receiptIds: string[], context: string): Promise<void> {
  const category = pushContext(context);
  try {
    const res = await fetch("https://exp.host/--/api/v2/push/getReceipts", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ ids: receiptIds }), signal: providerTimeoutSignal("expoPush") });
    if (!res.ok) throw new Error(`Expo receipts returned ${res.status}`);
    const receipts = ((await res.json()) as { data?: Record<string, ExpoReceipt> }).data ?? {};
    let ok = 0, errors = 0, pending = 0; const errorsByCode: Record<string, number> = {};
    for (const id of new Set(receiptIds)) {
      const receipt = receipts[id];
      if (!receipt || !["ok", "error"].includes(receipt.status)) { pending++; continue; }
      if (receipt.status === "ok") {
        await recordPushReceipt(id, "ok", null);
        ok++; continue;
      }
      errors++;
      const failure = pushFailure(receipt.details?.error, receipt.message);
      errorsByCode[failure.errorCode] = (errorsByCode[failure.errorCode] ?? 0) + 1;
      await recordPushReceipt(id, "error", failure.errorCode);
      logger.warn({ stage: "expo_receipt", category, count: 1, outcome: "rejected", ...failure }, "push: receipt rejected");
    }
    logger.info({ stage: "expo_receipt", category, checked: receiptIds.length, providerAccepted: ok, errors, pending, errorsByCode }, "push: receipt check (not display confirmation)");
    if (pending) throw new Error("Expo receipts not ready");
  } catch {
    logger.warn({ stage: "expo_receipt", category, outcome: "retry_required" }, "push: receipt check incomplete");
    throw new Error("Expo receipt check unavailable or pending");
  }
}

export async function directDeliverPushToUser(userId: string, title: string, body: string, data?: Record<string, unknown>, deliveryKey: string = randomUUID()): Promise<void> {
  const localized = await localizePushForUser(userId, { title, body, data });
  const { data: rows, error } = await supabaseAdmin.from("push_tokens").select("token").eq("user_id", userId);
  if (error) throw new Error("Push token lookup unavailable");
  const messages = [...new Set(((rows ?? []) as { token: string }[]).map(r => r.token))]
    .filter(isExpoPushToken)
    .map(to => ({ to, title: localized.title, body: localized.body, data: data ?? {}, sound: "default" as const }));
  if (!messages.length) {
    logger.info({ stage: "token_lookup", outcome: "no_valid_token", count: 1 }, "push: no registered device");
    return;
  }
  let result;
  try {
    result = await directDeliverExpoMessages(messages, deliveryKey);
  } catch {
    // A later chunk can fail after earlier tickets were durably accepted.
    // Still arrange their receipt checks, without submitting them again.
    const accepted = (await readPushCheckpoints(deliveryKey))
      .flatMap(row => row.state === "accepted" && row.ticket_id ? [row.ticket_id] : []);
    await enqueueUserReceipts(accepted);
    throw new Error("Expo submission incomplete; retry required");
  }
  await purgeDeadTokens(result.dead);
  await enqueueUserReceipts(result.receiptIds);
  if (result.retryableCount) throw new Error("Expo rejected retryable push tickets");
}

async function enqueueUserReceipts(receiptIds: string[]): Promise<void> {
  if (!receiptIds.length) return;
  await enqueueArtifact({
    type: "expoReceiptCheck", payload: { receiptIds, context: "user" },
    idempotencyKey: `expo-receipts:${receiptIds.join(",")}`,
    availableAt: new Date(Date.now() + 30_000).toISOString(), maxAttempts: 20,
  });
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
    if (result.receiptIds.length) await enqueueArtifact({ type: "expoReceiptCheck", payload: { receiptIds: result.receiptIds, context: "broadcast" }, idempotencyKey: `expo-receipts:broadcast:${result.receiptIds.join(",")}`, availableAt: new Date(Date.now() + 30_000).toISOString() });
    if (result.retryableCount) throw new Error("Expo rejected retryable broadcast tickets");
  }
}

export async function sendPushToUser(opts: { userId: string; title: string; body: string; data?: Record<string, unknown>; idempotencyKey?: string }): Promise<void> {
  await enqueueArtifact({ type: "expoPushUser", payload: opts, idempotencyKey: opts.idempotencyKey ?? `expo-user:${opts.userId}:${randomUUID()}` });
}
export async function broadcastPushToAllUsers(opts: { title: string; body: string; data?: Record<string, unknown>; excludeUserId?: string; idempotencyKey?: string }): Promise<void> {
  await enqueueArtifact({ type: "expoPushBroadcast", payload: opts, idempotencyKey: opts.idempotencyKey ?? `expo-broadcast:${randomUUID()}` });
}

export async function handleExpoPushUser(job: ArtifactJob): Promise<void> {
  const p = pushPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError("Malformed expoPushUser payload");
  try {
    await directDeliverPushToUser(p.data.userId, p.data.title, p.data.body, p.data.data, job.id);
  } catch {
    throw new Error("Push delivery unavailable; retry required");
  }
}
export async function handleExpoPushBroadcast(job: ArtifactJob): Promise<void> {
  const p = broadcastPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError("Malformed expoPushBroadcast payload");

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
  const p = receiptPayload.safeParse(job.payload); if (!p.success) throw new PermanentJobError("Malformed expoReceiptCheck payload");
  await directPollExpoReceipts(p.data.receiptIds, p.data.context);
}