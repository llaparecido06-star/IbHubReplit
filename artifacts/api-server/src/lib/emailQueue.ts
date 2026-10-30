import { z } from "zod";
import { createHash } from "node:crypto";
import { enqueueArtifact, PermanentJobError, type ArtifactHandler, type ArtifactJob } from "./artifactQueue.js";
import { getBrevoClient, BREVO_SENDER, upsertBrevoContact, upsertEventRegistrationContact } from "./brevo.js";
import { createSupabaseClient } from "./supabase.js";
import { config } from "./config.js";

export const EMAIL_JOB_TYPES = {
  transactional: "transactionalEmailJob",
} as const;

const contactSchema = z.object({
  email: z.string().email().max(320),
  fullName: z.string().max(200).nullable(),
  username: z.string().max(100).nullable(),
  plan: z.string().max(100).nullable(),
  signupDate: z.string().nullable(),
});
const baseSchema = z.object({
  email: z.string().email().max(320),
  name: z.string().max(200),
  subject: z.string().min(1).max(300),
  html: z.string().min(1).max(1_000_000),
  contact: contactSchema.optional(),
  contactProfileId: z.string().uuid().optional(),
  cc: z.array(z.object({ email: z.string().email().max(320), name: z.string().max(200) })).max(1).optional(),
});
export const transactionalEmailPayloadSchema = z.union([
  baseSchema.extend({
    kind: z.literal("subscriptionActivated"),
    cc: z.array(z.object({
      email: z.string().email().max(320),
      name: z.string().max(200),
    })).max(1).optional(),
  }),
  baseSchema.extend({
    kind: z.literal("eventRegistration"),
    registrationId: z.string().min(1).max(200),
    contact: z.object({ email: z.string().email().max(320), fullName: z.string().max(200) }),
  }),
  baseSchema.extend({
    kind: z.enum([
      "welcome",
      "weeklyDigest",
      "subscriptionPaymentFailed",
      "subscriptionCancelled",
    ]),
  }),
]);
export type TransactionalEmailPayload = z.infer<typeof transactionalEmailPayloadSchema>;

/** Producers must provide the stable key; this function never invents one. */
export function enqueueTransactionalEmail(
  payload: TransactionalEmailPayload,
  idempotencyKey: string,
) {
  return enqueueArtifact({
    type: EMAIL_JOB_TYPES.transactional,
    payload,
    idempotencyKey,
  });
}

function admin() {
  return createSupabaseClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  }, "background");
}

export const handleTransactionalEmail: ArtifactHandler = async (job: ArtifactJob) => {
  const parsed = transactionalEmailPayloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new PermanentJobError(`Malformed ${EMAIL_JOB_TYPES.transactional} payload`);
  const payload = parsed.data;
  const brevo = getBrevoClient();
  if (!brevo) throw new Error("Brevo client unavailable");

  // Event confirmation and contact synchronization have separate checkpoints.
  // Retrying a failed list synchronization must never resend an accepted email.
  if (payload.kind === "eventRegistration") {
    const db = admin();
    const { data: registration, error: readError } = await db.from("event_registrations")
      .select("confirmation_email_sent_at,brevo_synced_at")
      .eq("id", payload.registrationId).single();
    if (readError) throw readError;
    if (!registration) throw new PermanentJobError("Event registration not found");

    if (!registration.confirmation_email_sent_at) {
      const result = await brevo.transactionalEmails.sendTransacEmail({
        sender: BREVO_SENDER,
        to: [{ email: payload.email, name: payload.name }],
        subject: payload.subject,
        htmlContent: payload.html,
        // Provider deduplication also protects short retries after an uncertain
        // response or a failed DB checkpoint; it is not an unlimited guarantee.
        headers: { "Idempotency-Key": createHash("sha256")
          .update(`event-confirmation:${payload.registrationId}`).digest("hex") },
      }, { maxRetries: 0, timeoutInSeconds: 20 });
      if (!result.messageId) throw new Error("Brevo did not acknowledge event confirmation");
      const { error } = await db.from("event_registrations")
        .update({ confirmation_email_sent_at: new Date().toISOString() })
        .eq("id", payload.registrationId).is("confirmation_email_sent_at", null);
      if (error) throw error;
    }

    if (registration.brevo_synced_at) return;
    if (!(await upsertEventRegistrationContact(payload.contact))) {
      throw new Error("Brevo event contact sync failed");
    }
    const { error } = await db.from("event_registrations")
      .update({ brevo_synced_at: new Date().toISOString() })
      .eq("id", payload.registrationId);
    if (error) throw error;
    return;
  } else if (payload.contact) {
    if (!(await upsertBrevoContact(payload.contact))) {
      throw new Error("Brevo contact sync failed");
    }
    if (payload.contactProfileId) {
      const { error } = await admin().from("profiles")
        .update({ brevo_contact_synced_at: new Date().toISOString() })
        .eq("id", payload.contactProfileId);
      if (error) throw error;
    }
  }

  const cc = payload.cc?.filter(recipient => recipient.email.toLowerCase() !== payload.email.toLowerCase());
  await brevo.transactionalEmails.sendTransacEmail({
    sender: BREVO_SENDER,
    to: [{ email: payload.email, name: payload.name }],
    subject: payload.subject,
    htmlContent: payload.html,
    ...(cc?.length ? { cc } : {}),
    headers: { "Idempotency-Key": createHash("sha256").update(`transactional-email:${job.id}`).digest("hex") },
  }, { maxRetries: 0, timeoutInSeconds: 15 });

};

// Explicit alias for queue integrations that refer to handlers by operation.
export const handleEmailQueueJob = handleTransactionalEmail;