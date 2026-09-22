import { randomUUID } from "node:crypto";
import { z } from "zod";
import webpush from "web-push";
import { createSupabaseClient as createClient } from "./supabase.js";
import { logger } from "./logger.js";
import { enqueueArtifact, PermanentJobError, type ArtifactJob } from "./artifactQueue.js";
import { localizePushForUser } from "./notificationLocalization.js";

const supabaseAdmin = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  notificationType?: string;
  localizationData?: Record<string, unknown>;
}
interface WebSubRow { endpoint: string; keys_p256dh: string; keys_auth: string }
const payloadSchema = z.object({ userId: z.string().min(1), payload: z.object({
  title: z.string(),
  body: z.string(),
  url: z.string().optional(),
  tag: z.string().optional(),
  notificationType: z.string().optional(),
  localizationData: z.record(z.string(), z.unknown()).optional(),
}) });
let vapidConfigured = false;
function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) { logger.warn("webpush: VAPID keys not set — web push disabled"); return false; }
  webpush.setVapidDetails("mailto:contato@ibhub.com.br", pub, priv); vapidConfigured = true; return true;
}

/** Provider-only delivery. Called by the artifact queue handler. */
export async function directDeliverWebPushToUser(userId: string, payload: WebPushPayload): Promise<void> {
  if (!ensureVapidConfigured()) return;
  const localized = await localizePushForUser(userId, {
    title: payload.title,
    body: payload.body,
    data: { type: payload.notificationType, ...payload.localizationData },
  });
  const localizedPayload = { ...payload, title: localized.title, body: localized.body };
  const { data: rows, error } = await supabaseAdmin.from("web_push_subscriptions").select("endpoint, keys_p256dh, keys_auth").eq("user_id", userId) as { data: WebSubRow[] | null; error: unknown };
  if (error) throw error;
  const dead: string[] = [];
  const transientErrors: unknown[] = [];
  await Promise.all((rows ?? []).map(async row => {
    try { await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.keys_p256dh, auth: row.keys_auth } }, JSON.stringify(localizedPayload)); }
    catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) dead.push(row.endpoint);
      else {
        transientErrors.push(err);
        logger.warn({ err, userId, endpoint: row.endpoint.slice(-20) }, "webpush: send error");
      }
    }
  }));
  if (dead.length) {
    const { error: deleteError } = await supabaseAdmin.from("web_push_subscriptions").delete().in("endpoint", dead);
    if (deleteError) logger.warn({ err: deleteError }, "webpush: failed to purge dead endpoints");
  }
  if (transientErrors.length) {
    throw new Error(`Web push failed transiently for ${transientErrors.length} subscription(s)`);
  }
  logger.info({ userId, sent: (rows ?? []).length - dead.length }, "webpush: dispatched");
}

export async function sendWebPushToUser(userId: string, payload: WebPushPayload, idempotencyKey?: string): Promise<void> {
  await enqueueArtifact({
    type: "webPushUser",
    payload: { userId, payload },
    idempotencyKey: idempotencyKey ?? `web-user:${userId}:${randomUUID()}`,
  });
}
export async function handleWebPushUser(job: ArtifactJob): Promise<void> {
  const parsed = payloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new PermanentJobError(`Malformed webPushUser payload: ${parsed.error.message}`);
  await directDeliverWebPushToUser(parsed.data.userId, parsed.data.payload);
}