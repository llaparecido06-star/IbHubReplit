vi.mock("../lib/customerComms.js", () => ({ enrollCustomerEngagement: vi.fn().mockResolvedValue(undefined) }));
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactJob } from "../lib/artifactQueue.js";

const m = vi.hoisted(() => ({
  send: vi.fn(),
  enqueue: vi.fn(),
  jobs: new Map<string, unknown>(),
  plan: null as Record<string, unknown> | null,
}));
vi.mock("../lib/artifactQueue.js", () => ({
  enqueueArtifact: (...args: unknown[]) => m.enqueue(...args),
  PermanentJobError: class extends Error {},
}));
vi.mock("../lib/brevo.js", () => ({
  getBrevoClient: () => ({ transactionalEmails: { sendTransacEmail: m.send } }),
  BREVO_SENDER: { email: "sender@example.test", name: "Fixture" },
  upsertBrevoContact: vi.fn(async () => true),
  upsertEventRegistrationContact: vi.fn(async () => true),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({
          data: table === "plans" ? m.plan : { full_name: "Cliente de exemplo", lang: "pt" },
          error: null,
        }),
      };
      return chain;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "subscriber@example.test" } }, error: null }) } },
  }),
}));
import { enqueueSubscriptionActivatedEmail } from "../lib/subscriptionEmail.js";
import { handleTransactionalEmail, transactionalEmailPayloadSchema } from "../lib/emailQueue.js";
import { buildSubscriptionActivatedHtml } from "../lib/emailTemplates.js";
import { isPaidOnboardingCheckout, onboardingCopy, SUBSCRIPTION_ONBOARDING_CC, SUBSCRIPTION_TRAINING_URL } from "../lib/subscriptionOnboarding.js";

const opts = {
  userId: "11111111-1111-4111-8111-111111111111", planId: "professional",
  billingCycle: "anual" as const, provider: "stripe" as const,
  activationKey: "stripe:sub_fixture:professional", paymentConfirmed: true,
};
const base = {
  name: "Cliente de exemplo", planName: "Professional", subtitle: null, description: null,
  features: ["mercado:feed"], aiSearchCredits: 40, revealCredits: 10,
  billingCycle: "anual" as const, provider: "stripe" as const,
};
const payload = () => ({
  kind: "subscriptionActivated", email: "subscriber@example.test", name: "Cliente de exemplo",
  subject: "Assinatura confirmada", html: "<p>Fixture</p>", cc: [SUBSCRIPTION_ONBOARDING_CC],
});
const job = (body: unknown) => ({ id: "job_fixture", payload: body }) as ArtifactJob;

beforeEach(() => {
  vi.clearAllMocks();
  m.jobs.clear();
  m.plan = { id: "professional", name: "Professional", features: ["mercado:feed"],
    ai_search_credits: 40, reveal_credits: 10 };
  m.send.mockResolvedValue({ messageId: "mock-only" });
  m.enqueue.mockImplementation(async args => {
    if (!m.jobs.has(args.idempotencyKey)) m.jobs.set(args.idempotencyKey, args);
    return m.jobs.get(args.idempotencyKey);
  });
});

describe("paid onboarding", () => {
  it("uses the plan catalog, approved CC and training URL, without multiplying annual quotas", async () => {
    await enqueueSubscriptionActivatedEmail(opts);
    const queued = m.enqueue.mock.calls[0][0];
    expect(queued.payload.cc).toEqual([SUBSCRIPTION_ONBOARDING_CC]);
    expect(queued.payload.html).toContain(SUBSCRIPTION_TRAINING_URL);
    expect(queued.payload.html).toContain("Seu pagamento foi confirmado");
    expect(queued.payload.html).toContain(">40<");
    expect(queued.payload.html).not.toContain(">480<");
    expect(queued.payload.html).toContain("Ciclo anual");
    expect(m.send).not.toHaveBeenCalled();
  });
  it("shares the stable key across duplicated activation events", async () => {
    await enqueueSubscriptionActivatedEmail(opts);
    await enqueueSubscriptionActivatedEmail(opts);
    expect(m.jobs.size).toBe(4);
    expect(m.enqueue.mock.calls[0][0].idempotencyKey).toBe(m.enqueue.mock.calls[4][0].idempotencyKey);
  });
  it("does not invent benefits when the plan is absent", async () => {
    m.plan = null;
    await expect(enqueueSubscriptionActivatedEmail(opts)).rejects.toThrow("plan not found");
    expect(m.enqueue).not.toHaveBeenCalled();
  });
  it("does not retroactively enroll an old welcome when a payment event is retried", async () => {
    m.enqueue.mockResolvedValueOnce({ created_at: "2026-10-01T12:00:00.000Z" });
    await enqueueSubscriptionActivatedEmail(opts);
    expect(m.enqueue).toHaveBeenCalledTimes(1);
  });
  it("keeps a queue failure observable for the authenticated webhook retry", async () => {
    m.enqueue.mockRejectedValueOnce(new Error("queue unavailable"));
    await expect(enqueueSubscriptionActivatedEmail(opts)).rejects.toThrow("queue unavailable");
    expect(m.send).not.toHaveBeenCalled();
  });
  it("does not confirm payments for unpaid, trial or credit-package checkouts", () => {
    expect(isPaidOnboardingCheckout({ payment_status: "paid" }, { status: "active" })).toBe(true);
    expect(isPaidOnboardingCheckout({ payment_status: "unpaid" }, { status: "active" })).toBe(false);
    expect(isPaidOnboardingCheckout({ payment_status: "no_payment_required" }, { status: "trialing" })).toBe(false);
    expect(isPaidOnboardingCheckout({ payment_status: "paid", metadata: { credit_package_id: "fixture" } }, { status: "active" })).toBe(false);
  });
  it("does not describe a zero-quota Starter as including AI credits", () => {
    const html = buildSubscriptionActivatedHtml({ ...base, planName: "Starter", aiSearchCredits: 0, revealCredits: 0 });
    expect(html).toContain("Sem créditos de IA incluídos neste plano");
    expect(html).not.toContain("Seu pagamento foi confirmado");
  });
  it.each(["pt", "en", "es", "fr", "it"] as const)("localizes the training and confirmed payment in %s", lang => {
    const html = buildSubscriptionActivatedHtml({ ...base, lang, paymentConfirmed: true });
    expect(html).toContain(onboardingCopy[lang].button);
    expect(html).toContain(onboardingCopy[lang].paid);
    expect(html).toContain(SUBSCRIPTION_TRAINING_URL);
    if (lang !== "pt") expect(html).not.toContain("Agende um treinamento comigo");
  });
});

describe("transactional delivery with visible CC", () => {
  it("sends the customer and commercial contact in one message", async () => {
    await handleTransactionalEmail(job(payload()));
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0][0]).toMatchObject({
      to: [{ email: "subscriber@example.test" }], cc: [SUBSCRIPTION_ONBOARDING_CC],
    });
    expect(m.send.mock.calls[0][0].bcc).toBeUndefined();
  });
  it("avoids duplicating the recipient when they are also the CC", async () => {
    await handleTransactionalEmail(job({ ...payload(), email: SUBSCRIPTION_ONBOARDING_CC.email.toUpperCase() }));
    expect(m.send.mock.calls[0][0].cc).toBeUndefined();
  });
  it("uses the same provider deduplication key when retrying a failed delivery", async () => {
    m.send.mockRejectedValueOnce(new Error("provider unavailable"));
    await expect(handleTransactionalEmail(job(payload()))).rejects.toThrow("provider unavailable");
    await handleTransactionalEmail(job(payload()));
    expect(m.send.mock.calls[0][0].headers).toEqual(m.send.mock.calls[1][0].headers);
    expect(m.send.mock.calls[0][1]).toMatchObject({ maxRetries: 0, timeoutInSeconds: 15 });
  });
  it("supports already-queued messages without CC and keeps the authorized CC on billing notices", async () => {
    const { cc: _cc, ...oldPayload } = payload();
    await handleTransactionalEmail(job(oldPayload));
    await handleTransactionalEmail(job({ ...payload(), kind: "subscriptionPaymentFailed" }));
    expect(m.send.mock.calls[0][0].cc).toBeUndefined();
    expect(m.send.mock.calls[1][0].cc).toEqual([SUBSCRIPTION_ONBOARDING_CC]);
    expect(transactionalEmailPayloadSchema.safeParse({ ...payload(), cc: [{ email: "not-email", name: "Invalid" }] }).success).toBe(false);
  });
});
