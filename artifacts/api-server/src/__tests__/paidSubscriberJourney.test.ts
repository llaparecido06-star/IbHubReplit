import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactJob } from "../lib/artifactQueue.js";
vi.mock("../lib/customerComms.js", () => ({ enrollCustomerEngagement: vi.fn().mockResolvedValue(undefined) }));
const m = vi.hoisted(() => ({
  profile: {} as Record<string, any>, plan: null as Record<string, any> | null,
  send: vi.fn(), suppression: vi.fn(), provider: vi.fn(), enqueue: vi.fn(),
  optout: false, failCheckpoint: false, writes: [] as { table: string; value: any }[],
  jobs: new Map<string, any>(),
  account: "legacy",
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from(table: string) {
      const chain = {
        select: () => chain, eq: () => chain,
        update: (value: any) => { m.writes.push({ table, value }); return chain; },
        maybeSingle: async () => ({
          data: table === "profiles" ? m.profile : table === "plans" ? m.plan
            : table === "admin_crm_email_optouts" ? (m.optout ? { email_normalized: "fixture@example.test" } : null)
            : m.failCheckpoint ? null : { id: "job_fixture" },
          error: null,
        }),
      };
      return chain;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "fixture@example.test" } }, error: null }) } },
  }),
}));
vi.mock("../lib/artifactQueue.js", () => ({
  enqueueArtifact: (...args: any[]) => m.enqueue(...args),
  PermanentJobError: class extends Error {},
}));
vi.mock("../lib/brevo.js", () => ({
  BREVO_SENDER: { email: "sender@example.test", name: "Fixture" },
  getBrevoClient: () => ({ transactionalEmails: { sendTransacEmail: m.send } }),
}));
vi.mock("../lib/adminCrmEmail.js", () => ({ isBrevoSuppressed: (...args: any[]) => m.suppression(...args) }));
vi.mock("../lib/emailUnsubscribe.js", () => ({ buildUnsubscribeUrl: () => "https://example.test/unsubscribe" }));
vi.mock("../lib/stripeAccounts.js", () => ({
  stripeClient: () => ({ subscriptions: { retrieve: m.provider } }),
  subscriptionAccount: () => m.account, newPricePlanMap: () => new Map([["price_fixture", "basico"]]),
}));
import { afterBrazilBusinessDays, isBrazilBusinessDay } from "../lib/brazilBusinessDays.js";
import { enrollPaidSubscriberJourney, handlePaidSubscriberJourney, journeyCopy, paidJourneyRetryDelay } from "../lib/paidSubscriberJourney.js";
import { SUBSCRIPTION_ONBOARDING_CC, SUBSCRIPTION_TRAINING_URL } from "../lib/subscriptionOnboarding.js";
const enrollment = {
  userId: "11111111-1111-4111-8111-111111111111", planId: "basico", provider: "stripe" as const,
  billingCycle: "mensal" as const, activationKey: "stripe:sub_fixture:basico",
  paymentConfirmed: true, startedAt: "2026-10-30T15:00:00.000Z",
};
const job = (overrides: Record<string, unknown> = {}) => ({
  id: "job_fixture", type: "paidSubscriberJourneyV1", lease_owner: "worker_fixture", attempts: 1,
  payload: { ...enrollment, stage: 2, ...overrides },
}) as ArtifactJob;
beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-30T15:00:00Z"));
  m.profile = { plan: "basico", full_name: "Cliente fictício", lang: "pt", notif_email: true,
    stripe_subscription_id: "sub_fixture", stripe_subscription_status: "active",
    stripe_current_period_end: "2027-01-01T00:00:00Z", stripe_subscription_account: "legacy" };
  m.plan = { name: "Basic", features: ["mercado:feed"], ai_search_credits: 10, reveal_credits: 2,
    stripe_price_id: "price_fixture", stripe_price_id_annual_recurring: "price_annual_fixture" };
  m.provider.mockResolvedValue({ status: "active", items: { data: [{ price: { id: "price_fixture" } }] } });
  m.suppression.mockResolvedValue(false); m.send.mockResolvedValue({ messageId: "mock_only" });
  m.writes = []; m.optout = false; m.failCheckpoint = false; m.jobs.clear(); m.account = "legacy";
  m.enqueue.mockImplementation(async input => {
    if (!m.jobs.has(input.idempotencyKey)) m.jobs.set(input.idempotencyKey, { ...input, id: input.idempotencyKey });
    return m.jobs.get(input.idempotencyKey);
  });
});
afterEach(() => vi.useRealTimers());
describe("Brazilian business calendar", () => {
  it.each(["2026-11-02", "2026-11-20", "2026-04-03", "2026-12-25", "2026-10-31"])("excludes %s", date => {
    expect(isBrazilBusinessDay(date)).toBe(false);
  });
  it("does not treat optional Carnival holidays as national holidays", () => {
    expect(isBrazilBusinessDay("2026-02-17")).toBe(true);
  });
  it("schedules 2, 5 and 7 business days at 09:00 BRT, skipping Finados", () => {
    expect([2, 5, 7].map(days => afterBrazilBusinessDays(new Date(enrollment.startedAt), days)))
      .toEqual(["2026-11-04T12:00:00.000Z", "2026-11-09T12:00:00.000Z", "2026-11-11T12:00:00.000Z"]);
  });
  it("uses the Brazilian civil date, not the UTC day, across New Year", () => {
    expect(afterBrazilBusinessDays(new Date("2027-01-01T01:00:00Z"), 1)).toBe("2027-01-04T12:00:00.000Z");
  });
  it("rejects an invalid date or negative offset", () => {
    expect(() => isBrazilBusinessDay("2026-02-30")).toThrow();
    expect(() => afterBrazilBusinessDays(new Date(), -1)).toThrow();
  });
});
describe("paid subscriber enrollment and delivery", () => {
  it("enrolls only explicit new activations, with stable per-stage keys", async () => {
    await enrollPaidSubscriberJourney(enrollment);
    await enrollPaidSubscriberJourney({ ...enrollment, startedAt: "2026-11-03T15:00:00.000Z" });
    expect(m.jobs.size).toBe(3);
    expect([...m.jobs.values()].map(j => j.availableAt)).toEqual([
      "2026-11-04T12:00:00.000Z", "2026-11-09T12:00:00.000Z", "2026-11-11T12:00:00.000Z",
    ]);
    expect(m.send).not.toHaveBeenCalled();
  });
  it("includes an immediate welcome only for the explicitly requested cohort", async () => {
    await enrollPaidSubscriberJourney(enrollment, true);
    expect(m.jobs.size).toBe(4);
    expect([...m.jobs.values()][0].availableAt).toBeUndefined();
  });
  it("uses catalog benefits and copies the commercial contact on a follow-up", async () => {
    await handlePaidSubscriberJourney(job());
    const email = m.send.mock.calls[0][0];
    expect(email.cc).toEqual([SUBSCRIPTION_ONBOARDING_CC]);
    expect(email.subject).toBe("Seu primeiro passo no ibhub");
    expect(email.htmlContent).toContain(">10<");
    expect(email.htmlContent).toContain(SUBSCRIPTION_TRAINING_URL);
    expect(email.htmlContent).toContain("https://example.test/unsubscribe");
    expect(email.htmlContent).not.toContain("Seu pagamento foi confirmado");
    expect(m.writes.map(w => w.table)).toEqual(["artifact_queue"]);
    expect(m.writes[0].value.payload.outcome).toBe("accepted");
  });
  it.each([2, 5, 7] as const)("keeps the CC on day %s", async stage => {
    await handlePaidSubscriberJourney(job({ stage }));
    expect(m.send.mock.calls[0][0].cc).toEqual([SUBSCRIPTION_ONBOARDING_CC]);
  });
  it("verifies new-account prices through the actual Map contract", async () => {
    m.account = "new";
    await handlePaidSubscriberJourney(job({ stage: "welcome" }));
    expect(m.send).toHaveBeenCalledOnce();
    expect(m.writes[0].value.payload.outcome).toBe("accepted");
  });
  it("does not claim an appointment is absent based on a click or lack of tracking", async () => {
    await handlePaidSubscriberJourney(job({ stage: 5 }));
    expect(m.send.mock.calls[0][0].htmlContent).toContain("Se você já agendou");
  });
  it("does not promise AI credits to Starter", async () => {
    m.profile.plan = "starter";
    m.plan = { name: "Starter", features: ["mercado:feed"], ai_search_credits: 0, reveal_credits: 0, stripe_price_id: "price_fixture" };
    await handlePaidSubscriberJourney(job({ planId: "starter", activationKey: "stripe:sub_fixture:starter" }));
    expect(m.send.mock.calls[0][0].htmlContent).toContain("Sem créditos de IA incluídos");
  });
  it.each(["pt", "en", "es", "fr", "it"])("has localized follow-ups in %s", lang => {
    for (const stage of [2, 5, 7] as const) {
      expect(journeyCopy(lang, stage).title).toBeTruthy();
      if (lang !== "pt") expect(journeyCopy(lang, stage).body).not.toContain("Acesse seus");
    }
  });
  it.each(["profile_optout", "crm_optout", "brevo_suppression"])("respects %s", async scenario => {
    if (scenario === "profile_optout") m.profile.notif_email = false;
    if (scenario === "crm_optout") m.optout = true;
    if (scenario === "brevo_suppression") m.suppression.mockResolvedValueOnce(true);
    await handlePaidSubscriberJourney(job({ stage: "welcome" }));
    expect(m.send).not.toHaveBeenCalled();
    expect(m.writes[0].value.payload.outcome).toBe("suppressed");
  });
  it.each(["canceled", "expired", "changed_plan", "different_subscription", "provider_canceled"])("skips %s", async scenario => {
    if (scenario === "canceled") m.profile.stripe_subscription_status = "canceled";
    if (scenario === "expired") m.profile.stripe_current_period_end = "2026-10-01T00:00:00Z";
    if (scenario === "changed_plan") m.profile.plan = "starter";
    if (scenario === "different_subscription") m.profile.stripe_subscription_id = "sub_other";
    if (scenario === "provider_canceled") m.provider.mockResolvedValueOnce({ status: "canceled", items: { data: [{ price: { id: "price_fixture" } }] } });
    await handlePaidSubscriberJourney(job());
    expect(m.send).not.toHaveBeenCalled();
    expect(m.writes[0].value.payload.outcome).toBe("inactive");
  });
  it("retries provider unavailability instead of guessing a subscription is active", async () => {
    m.provider.mockRejectedValueOnce(new Error("network"));
    await expect(handlePaidSubscriberJourney(job())).rejects.toThrow("verification unavailable");
    expect(m.send).not.toHaveBeenCalled();
    expect(m.writes).toHaveLength(0);
  });
  it("does not resend an already accepted checkpoint", async () => {
    await handlePaidSubscriberJourney(job({ outcome: "accepted", messageId: "mock_only" }));
    expect(m.send).not.toHaveBeenCalled();
  });
  it("preserves the provider idempotency key when a checkpoint fails", async () => {
    m.failCheckpoint = true;
    await expect(handlePaidSubscriberJourney(job())).rejects.toThrow("checkpoint unavailable");
    m.failCheckpoint = false;
    await handlePaidSubscriberJourney(job());
    expect(m.send.mock.calls[0][0].headers).toEqual(m.send.mock.calls[1][0].headers);
  });
  it("defers retries over weekends and national holidays", async () => {
    const saturday = new Date("2026-10-31T15:00:00Z");
    expect(paidJourneyRetryDelay(job(), saturday)).toBe(Date.parse("2026-11-03T12:00:00Z") - saturday.getTime());
    vi.setSystemTime(saturday);
    await expect(handlePaidSubscriberJourney(job())).rejects.toThrow("business day");
    expect(m.send).not.toHaveBeenCalled();
  });
});
