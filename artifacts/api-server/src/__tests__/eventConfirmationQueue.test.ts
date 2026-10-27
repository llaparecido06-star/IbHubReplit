import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArtifactJob } from "../lib/artifactQueue.js";

const state = vi.hoisted(() => ({
  registration: { confirmation_email_sent_at: null as string | null, brevo_synced_at: null as string | null },
  send: vi.fn(), sync: vi.fn(), readError: null as unknown,
  writeError: null as unknown, order: [] as string[],
}));
vi.mock("../lib/config.js", () => ({ config: {} }));
vi.mock("../lib/brevo.js", () => ({
  BREVO_SENDER: { email: "sender@example.test" },
  getBrevoClient: () => ({ transactionalEmails: { sendTransacEmail: state.send } }),
  upsertEventRegistrationContact: state.sync,
  upsertBrevoContact: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: () => {
      let patch: Record<string, string> | undefined;
      const q: any = {
        select: () => q, update: (value: Record<string, string>) => { patch = value; return q; },
        eq: () => q, is: () => q,
        single: async () => ({ data: { ...state.registration }, error: state.readError }),
        then: (resolve: (value: unknown) => unknown) => {
          if (!state.writeError && patch) {
            Object.assign(state.registration, patch);
            state.order.push("checkpoint");
          }
          return Promise.resolve({ error: state.writeError }).then(resolve);
        },
      };
      return q;
    },
  }),
}));
import { handleTransactionalEmail } from "../lib/emailQueue.js";
const job = {
  id: "fixture-job", idempotency_key: "fixture-stable-key",
  payload: {
    kind: "eventRegistration", registrationId: "fixture-registration",
    email: "recipient@example.test", name: "Fixture", subject: "Confirmation",
    html: "<p>Fixture</p>", contact: { email: "recipient@example.test", fullName: "Fixture" },
  },
} as ArtifactJob;

beforeEach(() => {
  vi.clearAllMocks();
  state.registration = { confirmation_email_sent_at: null, brevo_synced_at: null };
  state.readError = null; state.writeError = null; state.order = [];
  state.send.mockImplementation(async () => { state.order.push("send"); return { messageId: "fixture-message" }; });
  state.sync.mockImplementation(async () => { state.order.push("sync"); return true; });
});

describe("event confirmation independent checkpoints", () => {
  it("sends and checkpoints before syncing the contact", async () => {
    await handleTransactionalEmail(job);
    expect(state.order).toEqual(["send", "checkpoint", "sync", "checkpoint"]);
    expect(state.registration.brevo_synced_at).toBeTruthy();
    expect(state.send.mock.calls[0][1]).toEqual({ maxRetries: 0, timeoutInSeconds: 20 });
  });
  it("keeps an accepted confirmation when contact sync fails and retries only sync", async () => {
    state.sync.mockResolvedValueOnce(false);
    await expect(handleTransactionalEmail(job)).rejects.toThrow("Brevo event contact sync failed");
    expect(state.registration.confirmation_email_sent_at).toBeTruthy();
    await handleTransactionalEmail(job);
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.sync).toHaveBeenCalledTimes(2);
  });
  it("does not repeat a fully completed or manually recovered confirmation", async () => {
    state.registration = { confirmation_email_sent_at: "fixture-date", brevo_synced_at: "fixture-date" };
    await handleTransactionalEmail(job);
    expect(state.send).not.toHaveBeenCalled();
    expect(state.sync).not.toHaveBeenCalled();
  });
  it("leaves the checkpoint empty after real sending failure", async () => {
    state.send.mockRejectedValueOnce(new Error("provider unavailable"));
    await expect(handleTransactionalEmail(job)).rejects.toThrow("provider unavailable");
    expect(state.registration.confirmation_email_sent_at).toBeNull();
    expect(state.sync).not.toHaveBeenCalled();
  });
  it("fails closed on registration read failure", async () => {
    state.readError = new Error("database unavailable");
    await expect(handleTransactionalEmail(job)).rejects.toThrow("database unavailable");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("rejects missing provider acknowledgment", async () => {
    state.send.mockResolvedValueOnce({});
    await expect(handleTransactionalEmail(job)).rejects.toThrow("did not acknowledge");
    expect(state.registration.confirmation_email_sent_at).toBeNull();
  });
  it("uses the same provider idempotency key if the checkpoint write fails", async () => {
    state.writeError = new Error("write unavailable");
    await expect(handleTransactionalEmail(job)).rejects.toThrow("write unavailable");
    state.writeError = null;
    await handleTransactionalEmail(job);
    expect(state.send.mock.calls[0][0].headers).toEqual(state.send.mock.calls[1][0].headers);
    expect(state.sync).toHaveBeenCalledTimes(1);
  });
});
