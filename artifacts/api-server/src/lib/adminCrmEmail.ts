import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "./config.js";
import { createSupabaseClient } from "./supabase.js";
import { BREVO_SENDER, getBrevoClient } from "./brevo.js";
import { getCanonicalWebBaseUrl } from "./canonicalUrl.js";
import type { ArtifactHandler, ArtifactJob } from "./artifactQueue.js";

export const CRM_EMAIL_JOB_TYPE = "adminCrmEmailJob";
export const CRM_EMAIL_MAX_SUBJECT = 200;
export const CRM_EMAIL_MAX_MESSAGE = 20_000;

export const crmEmailInputSchema = z.object({
  scope: z.enum(["individual", "filtered"]),
  userId: z.string().uuid().optional(),
  filters: z.object({
    search: z.string().trim().max(200).optional(),
    plan: z.string().trim().max(100).optional(),
    account: z.enum(["", "admin", "regular"]).optional(),
    status: z.enum(["", "active", "banned", "shadowbanned"]).optional(),
    period: z.enum(["", "7", "30", "90"]).optional(),
  }).strict().optional(),
  subject: z.string().trim().min(1).max(CRM_EMAIL_MAX_SUBJECT)
    .refine((value) => !/[\r\n]/.test(value), "subject cannot contain line breaks"),
  message: z.string().trim().min(1).max(CRM_EMAIL_MAX_MESSAGE),
}).strict().superRefine((body, ctx) => {
  if (body.scope === "individual" && !body.userId) {
    ctx.addIssue({ code: "custom", path: ["userId"], message: "userId is required for individual scope" });
  }
  if (body.scope === "filtered" && body.userId) {
    ctx.addIssue({ code: "custom", path: ["userId"], message: "userId is not valid for filtered scope" });
  }
});

export const crmEmailSendSchema = z.object({
  previewId: z.string().uuid(),
  confirmationCount: z.number().int().positive(),
}).strict();

export interface CrmEmailRecipient {
  userId: string;
  email: string;
  name: string | null;
  unsubscribeToken: string;
  tokenHash: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isSendableCrmEmail(email: unknown): email is string {
  if (typeof email !== "string" || email.length > 320) return false;
  const value = normalizeEmail(email);
  return z.string().email().safeParse(value).success
    && !value.endsWith("@ibhub.internal");
}

export function htmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

/** Linkify plain text before escaping; generated hrefs only accept HTTP(S). */
function crmMessageInlineHtml(text: string): string {
  const fragments: string[] = [];
  let offset = 0;
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"]+/giu)) {
    fragments.push(htmlEscape(text.slice(offset, match.index)));
    let url = match[0];
    const balance: Record<string, number> = {};
    for (const [open, close] of [["(", ")"], ["[", "]"], ["{", "}"]]) {
      balance[close] = url.split(close).length - url.split(open).length;
    }
    // Prose punctuation is not part of the destination; balanced URL brackets are.
    while (url.length) {
      const end = url.at(-1)!;
      if (/[.,;:!?]/u.test(end)) url = url.slice(0, -1);
      else if ((balance[end] ?? 0) > 0) { balance[end]--; url = url.slice(0, -1); }
      else break;
    }
    let valid = false;
    try {
      const parsed = new URL(url);
      valid = ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
    } catch { /* Invalid addresses remain escaped plain text. */ }
    const escaped = htmlEscape(url);
    fragments.push(valid
      ? `<a href="${escaped}" target="_blank" rel="noopener noreferrer" style="color:#1765a3;text-decoration:underline;word-break:break-word">${escaped}</a>`
      : escaped);
    fragments.push(htmlEscape(match[0].slice(url.length)));
    offset = match.index + match[0].length;
  }
  fragments.push(htmlEscape(text.slice(offset)));
  return fragments.join("").replace(/\n/g, "<br>");
}

export function crmMessageHtml(message: string, unsubscribeUrl: string): string {
  const paragraphs = message.split(/\n{2,}/).map((part) =>
    `<p style="margin:0 0 16px;line-height:1.6">${crmMessageInlineHtml(part)}</p>`,
  ).join("");
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#222">${paragraphs}<hr><p style="font-size:12px;color:#666">Você recebeu esta mensagem da ibhub. <a href="${htmlEscape(unsubscribeUrl)}">Cancelar recebimento de e-mails do CRM</a>.</p></body></html>`;
}

export function newCrmUnsubscribeToken(): { token: string; hash: string } {
  if (!config.SESSION_SECRET) throw new Error("SESSION_SECRET is required for CRM unsubscribe links");
  const nonce = randomBytes(32).toString("base64url");
  const signature = createHmac("sha256", config.SESSION_SECRET).update(`crm-email:${nonce}`).digest("base64url");
  const token = `${nonce}.${signature}`;
  return { token, hash: createHash("sha256").update(token).digest("hex") };
}

export function hashCrmUnsubscribeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function verifyCrmUnsubscribeToken(token: string): boolean {
  if (!config.SESSION_SECRET) return false;
  const [nonce, supplied, extra] = token.split(".");
  if (extra !== undefined || !nonce || !supplied) return false;
  const expected = createHmac("sha256", config.SESSION_SECRET).update(`crm-email:${nonce}`).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(supplied, "base64url");
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function crmUnsubscribeUrl(token: string): string {
  return `${getCanonicalWebBaseUrl()}/api/email/crm-unsubscribe?token=${encodeURIComponent(token)}`;
}

export function crmCampaignStatusFromCounts(counts: {
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  processingCount: number;
  skippedCount: number;
}): "queued" | "processing" | "completed" | "completed_with_errors" | "failed" {
  if (counts.pendingCount > 0) {
    return counts.processingCount > 0
      || counts.sentCount + counts.failedCount + counts.skippedCount > 0
      ? "processing"
      : "queued";
  }
  if (counts.failedCount === counts.recipientCount) return "failed";
  return counts.failedCount > 0 ? "completed_with_errors" : "completed";
}

export function crmEmailAdmin() {
  return createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export class CrmSuppressionLookupError extends Error {}

export async function isBrevoSuppressed(email: string): Promise<boolean> {
  const brevo = getBrevoClient();
  if (!brevo) throw new Error("Brevo client unavailable");
  try {
    const response = await brevo.contacts.getContactInfo({ identifier: email }) as unknown as Record<string, unknown>;
    return response.emailBlacklisted === true || response.smtpBlacklistSender === true;
  } catch (error) {
    const statusCode = Number((error as { statusCode?: unknown })?.statusCode);
    if (statusCode === 404) return false;
    throw new Error("Brevo suppression lookup failed");
  }
}

/**
 * Brevo's contact-info endpoint is per-address. For a filtered group, page
 * the global contact index in bounded concurrent batches instead of issuing
 * one serial provider request per CRM recipient. Never return a partial set.
 */
export async function listBrevoSuppressedEmails(emails: Iterable<string>): Promise<Set<string>> {
  const wanted = new Set([...emails].map(normalizeEmail));
  if (wanted.size === 0) return new Set();
  const brevo = getBrevoClient();
  if (!brevo) throw new Error("Brevo client unavailable");
  const pageSize = 1000;
  const maxIndexedContacts = 50_000;
  try {
    const first = await brevo.contacts.getContacts({ limit: pageSize, offset: 0 });
    const count = Number(first.count);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new CrmSuppressionLookupError("Brevo returned an invalid contact count");
    }
    if (count > maxIndexedContacts) {
      throw new CrmSuppressionLookupError("Brevo contact suppression index exceeds the 50,000-contact preview budget");
    }
    const pages: Array<typeof first.contacts> = [first.contacts ?? []];
    const offsets = Array.from({ length: Math.ceil(Math.max(count - pageSize, 0) / pageSize) },
      (_, index) => (index + 1) * pageSize);
    for (let offset = 0; offset < offsets.length; offset += 6) {
      const batch = offsets.slice(offset, offset + 6);
      const responses = await Promise.all(batch.map((pageOffset) =>
        brevo.contacts.getContacts({ limit: pageSize, offset: pageOffset }),
      ));
      pages.push(...responses.map((response) => response.contacts ?? []));
    }
    const contacts = pages.flat();
    if (contacts.length !== count) {
      throw new CrmSuppressionLookupError("Brevo contact suppression index changed during pagination; retry preview");
    }
    const contactIds = new Set<number>();
    for (const contact of contacts) {
      if (contactIds.has(contact.id)) {
        throw new CrmSuppressionLookupError("Brevo contact suppression index contained duplicate pages; retry preview");
      }
      contactIds.add(contact.id);
    }
    const suppressed = new Set<string>();
    for (const contact of contacts) {
      if (contact.email && contact.emailBlacklisted === true) {
        const normalized = normalizeEmail(contact.email);
        if (wanted.has(normalized)) suppressed.add(normalized);
      }
    }
    return suppressed;
  } catch (error) {
    if (error instanceof CrmSuppressionLookupError) throw error;
    throw new CrmSuppressionLookupError("Brevo suppression index lookup failed");
  }
}

interface CrmEmailPayload {
  campaignId: string;
  recipientId: string;
  userId: string;
  email: string;
  name: string | null;
  unsubscribeToken: string;
}

const crmEmailPayloadSchema = z.object({
  campaignId: z.string().uuid(),
  recipientId: z.string().uuid(),
  userId: z.string().uuid(),
  email: z.string().email().max(320),
  name: z.string().max(200).nullable(),
  unsubscribeToken: z.string().min(32).max(128),
});

/** At-least-once handler; persisted provider acceptance prevents an ACK retry re-send. */
const deliverAdminCrmEmail: ArtifactHandler = async (job: ArtifactJob): Promise<void> => {
  const parsed = crmEmailPayloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new Error("Malformed CRM email queue payload");
  const payload: CrmEmailPayload = parsed.data;
  const db = crmEmailAdmin();
  const { data: recipient, error: recipientError } = await db
    .from("admin_crm_email_recipients")
    .select("status,email_normalized,user_id")
    .eq("id", payload.recipientId)
    .eq("campaign_id", payload.campaignId)
    .maybeSingle();
  if (recipientError) throw recipientError;
  if (!recipient) throw new Error("CRM email recipient record is missing");
  if (recipient.status === "accepted" || recipient.status === "sent" || recipient.status === "skipped") return;
  const { data: campaign, error: campaignError } = await db.from("admin_crm_email_campaigns")
    .select("subject,message")
    .eq("id", payload.campaignId)
    .maybeSingle();
  if (campaignError) throw campaignError;
  const campaignBody = z.object({
    subject: z.string().min(1).max(CRM_EMAIL_MAX_SUBJECT),
    message: z.string().min(1).max(CRM_EMAIL_MAX_MESSAGE),
  }).safeParse(campaign);
  if (!campaignBody.success) throw new Error("CRM campaign body is missing or invalid");

  const { data: optedOut, error: optoutError } = await db.from("admin_crm_email_optouts")
    .select("email_normalized")
    .eq("email_normalized", payload.email.toLowerCase())
    .maybeSingle();
  if (optoutError) throw optoutError;
  if (optedOut) {
    const { error } = await db.from("admin_crm_email_recipients")
      .update({ status: "skipped", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", payload.recipientId);
    if (error) throw error;
    return;
  }

  if (await isBrevoSuppressed(payload.email)) {
    const { error } = await db.from("admin_crm_email_recipients")
      .update({ status: "skipped", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", payload.recipientId);
    if (error) throw error;
    return;
  }
  const brevo = getBrevoClient();
  if (!brevo) throw new Error("Brevo client unavailable");

  const { error: sendingError } = await db.from("admin_crm_email_recipients")
    .update({ status: "sending", updated_at: new Date().toISOString() })
    .eq("id", payload.recipientId);
  if (sendingError) throw sendingError;
  const { data: optedOutImmediatelyBeforeSend, error: finalOptoutError } = await db
    .from("admin_crm_email_optouts")
    .select("email_normalized")
    .eq("email_normalized", payload.email.toLowerCase())
    .maybeSingle();
  if (finalOptoutError) throw finalOptoutError;
  if (optedOutImmediatelyBeforeSend) {
    const { error } = await db.from("admin_crm_email_recipients")
      .update({ status: "skipped", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", payload.recipientId);
    if (error) throw error;
    return;
  }

  try {
    const result = await brevo.transactionalEmails.sendTransacEmail({
      sender: BREVO_SENDER,
      to: [{ email: payload.email, name: payload.name ?? undefined }],
      subject: campaignBody.data.subject,
      htmlContent: crmMessageHtml(campaignBody.data.message, crmUnsubscribeUrl(payload.unsubscribeToken)),
      headers: { "X-IBHUB-Idempotency-Key": `crm:${payload.campaignId}:${payload.recipientId}` },
    });
    const { error } = await db.from("admin_crm_email_recipients").update({
      status: "accepted",
      provider_message_id: (result as { messageId?: string }).messageId ?? null,
      last_error: null,
      updated_at: new Date().toISOString(),
    }).eq("id", payload.recipientId);
    if (error) {
      // The provider may already have accepted the message. Do not mask this
      // ambiguity: retries are at-least-once, and the stable provider header
      // helps downstream tracing but is not an exactly-once guarantee.
      throw new Error("Provider accepted email but acceptance could not be persisted");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Brevo delivery failed";
    await db.from("admin_crm_email_recipients").update({
      status: job.attempts >= job.max_attempts ? "failed" : "pending",
      last_error: message.slice(0, 500),
      updated_at: new Date().toISOString(),
    }).eq("id", payload.recipientId).eq("status", "sending");
    throw error;
  }
};

/** Preparation failures must also reach a terminal state when retries run out. */
export const handleAdminCrmEmail: ArtifactHandler = async (job: ArtifactJob): Promise<void> => {
  try {
    await deliverAdminCrmEmail(job);
  } catch (error) {
    const parsed = crmEmailPayloadSchema.safeParse(job.payload);
    if (parsed.success) {
      const message = error instanceof Error ? error.message : "CRM email processing failed";
      const { error: updateError } = await crmEmailAdmin().from("admin_crm_email_recipients").update({
        status: job.attempts >= job.max_attempts ? "failed" : "pending",
        last_error: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      }).eq("id", parsed.data.recipientId).eq("campaign_id", parsed.data.campaignId)
        .in("status", ["pending", "sending"]);
      if (updateError) throw updateError;
    }
    throw error;
  }
};