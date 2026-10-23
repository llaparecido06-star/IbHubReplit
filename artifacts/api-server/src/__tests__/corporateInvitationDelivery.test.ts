import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  id: "00000000-0000-4000-8000-000000000001", contract: "00000000-0000-4000-8000-000000000002",
  user: "00000000-0000-4000-8000-000000000003", state: "pending", contractState: "draft", version: 1,
  recipient: null as string | null, mailbox: "target@example.invalid", verified: true,
  expires: "", ends: "", lang: "pt", error: false, checks: 0, cancelledOnSecond: false,
  mail: vi.fn(), expo: vi.fn(), web: vi.fn(), notice: vi.fn(),
}));
vi.mock("../lib/corporateInvitationNotifications.js", () => ({
  persistCorporateInvitationNotifications: (...args: unknown[]) => f.notice(...args),
}));
vi.mock("../lib/config.js", () => ({ config: { EXPO_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fixture" } }));
vi.mock("../lib/brevo.js", () => ({ getBrevoClient: () => ({ transactionalEmails: { sendTransacEmail: f.mail } }), BREVO_SENDER: { email: "sender@example.invalid" } }));
vi.mock("../lib/pushUtils.js", () => ({ directDeliverPushToUser: (...args: unknown[]) => f.expo(...args) }));
vi.mock("../lib/webPushUtils.js", () => ({ directDeliverWebPushToUser: (...args: unknown[]) => f.web(...args) }));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({
  auth: { admin: { getUserById: async () => ({ data: { user: { email: f.mailbox, email_confirmed_at: f.verified ? "2026-01-01" : null } }, error: null }) } },
  from: (table: string) => {
    const result = () => {
      if (table === "corporate_invitations") { f.checks++; return { data: {
        id: f.id, contract_id: f.contract, state: f.cancelledOnSecond && f.checks>1 ? "cancelled" : f.state,
        version: f.version, email: "target@example.invalid", recipient_user_id: f.recipient, expires_at: f.expires,
      }, error: f.error ? { code: "outage" } : null }; }
      return { data: table === "corporate_contracts" ? { state: f.contractState, current_version: 1 }
        : table === "profiles" ? { lang: f.lang } : { terms: { ends_at: f.ends } }, error: f.error ? { code: "outage" } : null };
    };
    const q: any = { select: () => q, eq: () => q, maybeSingle: async () => result() }; return q;
  },
}) }));
import { corporateInvitationHandler } from "../lib/corporateInvitationDelivery.js";
import { corporateInvitationCopy, corporateInvitationHtml } from "../lib/corporateInvitationCopy.js";
import type { ArtifactJob } from "../lib/artifactQueue.js";
const job = () => ({ payload: { invitation_id: f.id, version: 1 } } as ArtifactJob);
beforeEach(() => {
  vi.clearAllMocks();
  f.notice.mockReset();
  Object.assign(f, { state: "pending", contractState: "draft", version: 1, recipient: null,
    mailbox: "target@example.invalid", verified: true, lang: "pt", error: false, checks: 0, cancelledOnSecond: false,
    expires: new Date(Date.now()+86400000).toISOString(), ends: new Date(Date.now()+86400000).toISOString() });
});
describe("Corporate invitation outbox delivery without providers", () => {
  it("stores a personal notice even when email is the only delivery channel", async () => {
    f.recipient = f.user; f.lang = "es";
    await corporateInvitationHandler("email")(job());
    expect(f.notice).toHaveBeenCalledWith(f.user, [f.id], "es");
    expect(f.mail).toHaveBeenCalledTimes(1);
    expect(f.expo).not.toHaveBeenCalled(); expect(f.web).not.toHaveBeenCalled();
  });
  it("retries notification storage failure without exposing private details or sending another email first", async () => {
    f.recipient = f.user;
    f.notice.mockRejectedValueOnce(new Error("private mailbox secret"));
    await expect(corporateInvitationHandler("email")(job())).rejects.toThrow("Corporate invitation delivery unavailable");
    expect(f.mail).not.toHaveBeenCalled();
  });
  it("emails authorized mailbox even before registration, without push or bearer link", async () => {
    await corporateInvitationHandler("email")(job());
    expect(f.mail).toHaveBeenCalledTimes(1);
    expect(f.mail.mock.calls[0][0].to).toEqual([{ email: "target@example.invalid" }]);
    expect(f.mail.mock.calls[0][0].htmlContent).toContain("/convites-corporativos");
    expect(f.mail.mock.calls[0][0].htmlContent).not.toContain("?token=");
    await corporateInvitationHandler("expo")(job()); await corporateInvitationHandler("web")(job());
    expect(f.expo).not.toHaveBeenCalled(); expect(f.web).not.toHaveBeenCalled();
  });
  it.each(["accepted","cancelled"])("suppresses %s invitation", async state => {
    f.state = state; await corporateInvitationHandler("email")(job()); expect(f.mail).not.toHaveBeenCalled();
  });
  it("suppresses stale, expired, ended or suspended invitations", async () => {
    f.version = 2; await corporateInvitationHandler("email")(job());
    f.version = 1; f.expires = new Date(Date.now()-1000).toISOString(); await corporateInvitationHandler("email")(job());
    f.expires = f.ends; f.contractState = "suspended"; await corporateInvitationHandler("email")(job());
    f.contractState = "draft"; f.ends = new Date(Date.now()-1000).toISOString(); await corporateInvitationHandler("email")(job());
    expect(f.mail).not.toHaveBeenCalled();
  });
  it("delivers a current invitation for an active valid contract", async () => {
    f.contractState = "active";
    await corporateInvitationHandler("email")(job());
    expect(f.mail).toHaveBeenCalledTimes(1);
  });
  it("rechecks cancellation before external delivery", async () => {
    f.cancelledOnSecond = true; await corporateInvitationHandler("email")(job()); expect(f.mail).not.toHaveBeenCalled();
  });
  it("sends pushes only to verified registered recipient, in their saved language", async () => {
    f.recipient = f.user; f.lang = "fr";
    await corporateInvitationHandler("expo")(job()); await corporateInvitationHandler("web")(job());
    expect(f.expo.mock.calls[0]).toEqual([f.user, corporateInvitationCopy("fr").title, corporateInvitationCopy("fr").body,
      { type: "corporate_invitation", deepLink: "/subscription" }]);
    expect(f.web.mock.calls[0][1].url).toBe("/convites-corporativos");
    expect(f.notice).toHaveBeenCalledWith(f.user, [f.id], "fr");
    f.mailbox = "changed@example.invalid"; await corporateInvitationHandler("expo")(job());
    expect(f.expo).toHaveBeenCalledTimes(1);
    f.mailbox = "target@example.invalid"; f.verified = false; await corporateInvitationHandler("web")(job());
    expect(f.web).toHaveBeenCalledTimes(1);
    expect(f.notice).toHaveBeenCalledTimes(2);
  });
  it("retries unavailable state/provider without logging personal provider errors", async () => {
    f.error = true; await expect(corporateInvitationHandler("email")(job())).rejects.toThrow("unavailable");
    expect(f.mail).not.toHaveBeenCalled();
    f.error = false; f.mail.mockRejectedValueOnce(new Error("private target@example.invalid credential"));
    await expect(corporateInvitationHandler("email")(job())).rejects.toThrow("Corporate invitation delivery unavailable");
  });
  it.each(["pt-BR","en","es","fr","it"])("has complete localized transactional content for %s", lang => {
    const c = corporateInvitationCopy(lang);
    expect(c.title.length).toBeGreaterThan(5); expect(c.body.length).toBeGreaterThan(30); expect(c.note).toContain("7");
    expect(corporateInvitationHtml(lang)).toContain(c.button);
  });
});
