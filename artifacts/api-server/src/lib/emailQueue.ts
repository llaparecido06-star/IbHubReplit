import { z } from "zod";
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
});
export const transactionalEmailPayloadSchema = z.union([
  baseSchema.extend({
    kind: z.literal("eventRegistration"),
    registrationId: z.string().min(1).max(200),
    contact: z.object({ email: z.string().email().max(320), fullName: z.string().max(200) }),
  }),
  baseSchema.extend({
    kind: z.enum([
      "welcome",
      "weeklyDigest",
      "subscriptionActivated",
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

  // Contact synchronization is intentionally inside the durable job. A provider
  // failure is retryable, while malformed data above is permanently invalid.
  if (payload.kind === "eventRegistration") {
    if (!(await upsertEventRegistrationContact(payload.contact))) {
      throw new Error("Brevo event contact sync failed");
    }
    const { error } = await admin().from("event_registrations")
      .update({ brevo_synced_at: new Date().toISOString() })
      .eq("id", payload.registrationId);
    if (error) throw error;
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

  await brevo.transactionalEmails.sendTransacEmail({
    sender: BREVO_SENDER,
    to: [{ email: payload.email, name: payload.name }],
    subject: payload.subject,
    htmlContent: payload.html,
  });

  if (payload.kind === "eventRegistration") {
    const { error } = await admin()
      .from("event_registrations")
      .update({ confirmation_email_sent_at: new Date().toISOString() })
      .eq("id", payload.registrationId);
    if (error) throw error;
  }
};

// Explicit alias for queue integrations that refer to handlers by operation.
export const handleEmailQueueJob = handleTransactionalEmail;