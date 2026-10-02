import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "anon-test-key");
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test-key");
vi.stubEnv("SESSION_SECRET", "test-session-secret-long-enough");

const { state } = vi.hoisted(() => ({
  state: {
    allowed: false,
    permission: "",
    contacts: [] as Array<{ id: number; email: string; emailBlacklisted: boolean }>,
    offsets: [] as number[],
    optedOut: false,
    recipientStatus: "pending",
    contactInfoSuppressed: false,
    contactInfoError: false,
    sendError: false,
    sendCalls: 0,
    lastError: null as string | null,
  },
}));

vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "00000000-0000-4000-8000-000000000001" } }, error: null }) },
    from: (table: string) => {
      let action = "select";
      let updateValues: Record<string, unknown> = {};
      const query: any = {
        select: () => { action = "select"; return query; },
        update: (values: Record<string, unknown>) => { action = "update"; updateValues = values; return query; },
        eq: () => query,
        in: () => query,
        maybeSingle: async () => ({
          data: table === "admin_crm_email_recipients"
            ? { status: state.recipientStatus, email_normalized: "person@example.com", user_id: "00000000-0000-4000-8000-000000000001" }
            : table === "admin_crm_email_campaigns"
              ? { subject: "Hello", message: "Body" }
              : state.optedOut ? { email_normalized: "person@example.com" } : null,
          error: null,
        }),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => {
          if (action === "update" && table === "admin_crm_email_recipients") {
            if (!("status" in updateValues) || !("status" in query)) {
              // Conditional updates carry their current-status filter via eq;
              // this test double keeps only the terminal transition behavior.
            }
            if (updateValues.status === "accepted" || updateValues.status === "skipped"
              || updateValues.status === "pending" || updateValues.status === "failed") {
              state.recipientStatus = String(updateValues.status);
            }
            if (typeof updateValues.last_error === "string") state.lastError = updateValues.last_error;
          }
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  }),
}));
vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: async (_req: unknown, res: { status: (code: number) => { json: (value: unknown) => void } }, _id: string, permission: string) => {
    state.permission = permission;
    if (!state.allowed) res.status(403).json({ error: "Admin permission required" });
    return state.allowed;
  },
}));
vi.mock("../lib/brevo.js", () => ({
  BREVO_SENDER: { name: "ibhub", email: "contato@ibhub.com.br" },
  getBrevoClient: () => ({
    contacts: {
      getContacts: async ({ limit = 1000, offset = 0 }: { limit?: number; offset?: number }) => {
        state.offsets.push(offset);
        return { count: state.contacts.length, contacts: state.contacts.slice(offset, offset + limit) };
      },
      getContactInfo: async () => {
        if (state.contactInfoError) throw Object.assign(new Error("mock suppression lookup failure"), { statusCode: 503 });
        return { emailBlacklisted: state.contactInfoSuppressed };
      },
    },
    transactionalEmails: {
      sendTransacEmail: async () => {
        state.sendCalls += 1;
        if (state.sendError) throw new Error("mock provider failure");
        return { messageId: "mock-id" };
      },
    },
  }),
}));

const service = await import("../lib/adminCrmEmail.js");

describe("CRM manual-email contract helpers", () => {
  afterEach(() => vi.restoreAllMocks());
  beforeEach(() => {
    state.optedOut = false;
    state.recipientStatus = "pending";
    state.contactInfoSuppressed = false;
    state.contactInfoError = false;
    state.sendError = false;
    state.sendCalls = 0;
    state.lastError = null;
  });

  it("requires scope-specific identifiers and rejects unknown filters", () => {
    expect(service.crmEmailInputSchema.safeParse({
      scope: "individual", subject: "Hello", message: "Text",
    }).success).toBe(false);
    expect(service.crmEmailInputSchema.safeParse({
      scope: "filtered", userId: "00000000-0000-4000-8000-000000000001",
      subject: "Hello", message: "Text",
    }).success).toBe(false);
    expect(service.crmEmailInputSchema.safeParse({
      scope: "filtered", filters: { status: "unrecognized" },
      subject: "Hello", message: "Text",
    }).success).toBe(false);
  });

  it("accepts supported filtered criteria, and enforces content limits", () => {
    expect(service.crmEmailInputSchema.safeParse({
      scope: "filtered",
      filters: { search: "sommelier", plan: "pro", account: "regular", status: "active", period: "30" },
      subject: "Atualização", message: "Olá\nTudo bem?",
    }).success).toBe(true);
    expect(service.crmEmailInputSchema.safeParse({
      scope: "filtered", subject: "x".repeat(service.CRM_EMAIL_MAX_SUBJECT + 1), message: "Text",
    }).success).toBe(false);
    expect(service.crmEmailInputSchema.safeParse({
      scope: "filtered", subject: "Hello", message: "x".repeat(service.CRM_EMAIL_MAX_MESSAGE + 1),
    }).success).toBe(false);
  });

  it("rejects malformed/internal addresses and safely converts plain text to HTML", () => {
    expect(service.isSendableCrmEmail("not-an-email")).toBe(false);
    expect(service.isSendableCrmEmail("virtual@ibhub.internal")).toBe(false);
    expect(service.isSendableCrmEmail("person@example.com")).toBe(true);
    const html = service.crmMessageHtml("<script>alert(1)</script>\nsecond", "https://example.test/unsub?a=1&b=2");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<br>");
    expect(html).toContain("Cancelar recebimento de e-mails do CRM");
  });

  it("creates unguessable unsubscribe tokens and hashes them for server-side lookup", () => {
    const first = service.newCrmUnsubscribeToken();
    const second = service.newCrmUnsubscribeToken();
    expect(first.token).not.toBe(second.token);
    expect(first.hash).toBe(service.hashCrmUnsubscribeToken(first.token));
    expect(first.hash).not.toBe(first.token);
    expect(service.verifyCrmUnsubscribeToken(first.token)).toBe(true);
    const [nonce, signature] = first.token.split(".");
    const changedSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    expect(service.verifyCrmUnsubscribeToken(`${nonce}.${changedSignature}`)).toBe(false);
  });

  it("makes the invitation form URL clickable without changing its destination", () => {
    const url = "https://form.jotform.com/262513879069671";
    const html = service.crmMessageHtml(`As vagas são limitadas:\n${url}\n\nAbraços`, "https://example.test/unsub");
    expect(html).toContain(`<a href="${url}"`);
    expect(html).toContain(`>${url}</a></p>`);
    expect(html).toContain("Cancelar recebimento de e-mails do CRM");
    expect(html).toContain("<p");
  });

  it("links multiple HTTP(S) URLs with safely escaped query strings", () => {
    const html = service.crmMessageHtml("https://example.test/r?a=1&b=2\nhttp://example.test/help", "https://example.test/unsub");
    expect(html).toContain('href="https://example.test/r?a=1&amp;b=2"');
    expect(html).toContain('>https://example.test/r?a=1&amp;b=2</a>');
    expect(html).toContain('href="http://example.test/help"');
  });

  it("leaves prose punctuation outside links but preserves balanced brackets in URLs", () => {
    const html = service.crmMessageHtml(
      "Veja (https://example.test/form). E https://example.test/wiki/Wine_(drink), obrigado.",
      "https://example.test/unsub",
    );
    expect(html).toContain('href="https://example.test/form"');
    expect(html).toContain(">https://example.test/form</a>).");
    expect(html).toContain('href="https://example.test/wiki/Wine_(drink)"');
    expect(html).toContain(">https://example.test/wiki/Wine_(drink)</a>, obrigado.");
  });

  it("does not activate unsafe schemes, invalid addresses or injected HTML attributes", () => {
    const html = service.crmMessageHtml(
      'javascript:alert(1) data:text/html,<script>bad</script> https:// https://example.test/?q="><img src=x onerror=alert(1)>',
      "https://example.test/unsub",
    );
    expect(html).not.toContain('href="javascript:');
    expect(html).not.toContain('href="data:');
    expect(html).not.toContain('href="https://"');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("computes whole-campaign state from aggregate counts beyond PostgREST row limits", () => {
    const counts = {
      recipientCount: 1505,
      sentCount: 1001,
      failedCount: 4,
      pendingCount: 500,
      processingCount: 10,
      skippedCount: 0,
    };
    expect(service.crmCampaignStatusFromCounts(counts)).toBe("processing");
    expect(service.crmCampaignStatusFromCounts({
      recipientCount: 1505, sentCount: 1490, failedCount: 15,
      pendingCount: 0, processingCount: 0, skippedCount: 0,
    })).toBe("completed_with_errors");
    expect(service.crmCampaignStatusFromCounts({
      recipientCount: 1505, sentCount: 0, failedCount: 1505,
      pendingCount: 0, processingCount: 0, skippedCount: 0,
    })).toBe("failed");
  });

  it("pages Brevo suppression data in bounded batches for large filtered groups", async () => {
    state.contacts = Array.from({ length: 2101 }, (_, index) => ({
      id: index + 1,
      email: `contact${index}@example.com`,
      emailBlacklisted: index === 2000,
    }));
    state.offsets = [];
    const suppressed = await service.listBrevoSuppressedEmails([
      "CONTACT2000@example.com", "not-in-brevo@example.com",
    ]);
    expect([...suppressed]).toEqual(["contact2000@example.com"]);
    expect(state.offsets.sort((a, b) => a - b)).toEqual([0, 1000, 2000]);
  });

  it("rechecks CRM opt-outs and Brevo suppression at delivery time without sending", async () => {
    const { handleAdminCrmEmail } = await import("../lib/adminCrmEmail.js");
    const queueJob = {
      id: "00000000-0000-4000-8000-000000000010",
      type: "adminCrmEmailJob",
      payload: {
        campaignId: "00000000-0000-4000-8000-000000000011",
        recipientId: "00000000-0000-4000-8000-000000000012",
        userId: "00000000-0000-4000-8000-000000000001",
        email: "person@example.com",
        name: "Test User",
        subject: "Hello",
        message: "Body",
        unsubscribeToken: "x".repeat(43),
      },
      attempts: 1,
      max_attempts: 5,
    } as any;
    state.optedOut = true;
    await handleAdminCrmEmail(queueJob);
    expect(state.recipientStatus).toBe("skipped");
    expect(state.sendCalls).toBe(0);

    state.optedOut = false;
    state.recipientStatus = "pending";
    state.contactInfoSuppressed = true;
    await handleAdminCrmEmail(queueJob);
    expect(state.recipientStatus).toBe("skipped");
    expect(state.sendCalls).toBe(0);
  });

  it("records preparation failures as pending or failed rather than leaving exhausted jobs pending forever", async () => {
    state.contactInfoError = true;
    const job = {
      payload: {
        campaignId: "00000000-0000-4000-8000-000000000011",
        recipientId: "00000000-0000-4000-8000-000000000012",
        userId: "00000000-0000-4000-8000-000000000001",
        email: "test@example.invalid", name: "Test", unsubscribeToken: "x".repeat(43),
      },
      attempts: 1, max_attempts: 5,
    } as any;
    await expect(service.handleAdminCrmEmail(job)).rejects.toThrow("Brevo suppression lookup failed");
    expect(state.recipientStatus).toBe("pending");
    await expect(service.handleAdminCrmEmail({ ...job, attempts: 5 })).rejects.toThrow("Brevo suppression lookup failed");
    expect(state.recipientStatus).toBe("failed");
    expect(state.sendCalls).toBe(0);
  });

  it("persists Brevo acceptance so queue ACK retries do not send again, and records provider failures", async () => {
    const { handleAdminCrmEmail } = await import("../lib/adminCrmEmail.js");
    const queueJob = {
      id: "00000000-0000-4000-8000-000000000010",
      type: "adminCrmEmailJob",
      payload: {
        campaignId: "00000000-0000-4000-8000-000000000011",
        recipientId: "00000000-0000-4000-8000-000000000012",
        userId: "00000000-0000-4000-8000-000000000001",
        email: "person@example.com",
        name: null,
        subject: "Hello",
        message: "Body",
        unsubscribeToken: "x".repeat(43),
      },
      attempts: 1,
      max_attempts: 5,
    } as any;
    await handleAdminCrmEmail(queueJob);
    expect(state.recipientStatus).toBe("accepted");
    await handleAdminCrmEmail(queueJob);
    expect(state.sendCalls).toBe(1);

    state.recipientStatus = "pending";
    state.sendError = true;
    await expect(handleAdminCrmEmail(queueJob)).rejects.toThrow("mock provider failure");
    expect(state.recipientStatus).toBe("pending");
    expect(state.lastError).toBe("mock provider failure");
  });
});

describe("CRM manual-email route authorization", () => {
  it("requires admin.crm_users permission and validates scopes before reaching storage", async () => {
    const { default: adminRouter } = await import("../routes/admin.js");
    const express = (await import("express")).default;
    const request = (await import("supertest")).default;
    const app = express();
    app.use(express.json());
    app.use(adminRouter);
    const response = await request(app).post("/admin/users/email/preview")
      .set("Authorization", "Bearer test")
      .send({ scope: "individual", subject: "Hi", message: "Body" });
    expect(response.status).toBe(403);
    expect(state.permission).toBe("admin.crm_users");

    state.allowed = true;
    const malformed = await request(app).post("/admin/users/email/preview")
      .set("Authorization", "Bearer test")
      .send({ scope: "cohort", subject: "Hi", message: "Body" });
    expect(malformed.status).toBe(400);
  });
});

describe("CRM campaign migration invariants", () => {
  it("makes reviewed preview consumption, fan-out, and artifact enqueue atomic and replay-safe", () => {
    const migration = readFileSync(resolve(process.cwd(), "../../supabase/migrations/v193_admin_crm_manual_email.sql"), "utf8");
    expect(migration).toContain("BEGIN;");
    expect(migration).toContain("FOR UPDATE");
    expect(migration).toContain("WHERE preview_id = p_preview_id");
    expect(migration).toContain("preview_expired");
    expect(migration).toContain("p_confirmation_count <> v_preview.recipient_count");
    expect(migration).toContain("INSERT INTO public.artifact_queue");
    expect(migration).toContain("UNIQUE (campaign_id, email_normalized)");
    expect(migration).toContain("ON CONFLICT (token_hash) DO NOTHING");
    expect(migration).toContain("consumed_campaign_id");
    expect(migration).toContain("IF v_preview.expires_at <= now()");
    expect(migration).toContain("IF v_preview.recipient_count = 0");
    expect(migration).toContain("p_provider_available");
    expect(migration).toContain("admin_crm_email_campaign_counts");
    expect(migration).toContain("count(r.id) FILTER (WHERE r.status IN ('pending', 'sending'))");
    expect(migration).toContain("preview_forbidden");
    expect(migration.indexOf("WHERE preview_id = p_preview_id"))
      .toBeLessThan(migration.indexOf("IF v_preview.expires_at <= now()"));
    const adminRoutes = readFileSync(resolve(process.cwd(), "src/routes/admin.ts"), "utf8");
    expect(adminRoutes).toContain("safeToRestart: true");
    expect(adminRoutes).toContain('rpc("admin_crm_email_campaign_counts"');
    expect(migration.trimEnd().endsWith("COMMIT;")).toBe(true);
  });
});