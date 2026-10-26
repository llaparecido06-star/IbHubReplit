import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  fetch: vi.fn(), enqueue: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  tokens: [] as Array<{ token: string }>, checkpoints: new Map<string, any[]>(),
  receipts: vi.fn(), saveFails: false, readFails: false,
}));
vi.mock("../lib/logger.js", () => ({ logger: { info: f.info, warn: f.warn, error: f.error } }));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({ from: () => {
    const q: any = {
      select: () => q, eq: () => q, delete: () => q, in: () => q,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: f.tokens, error: null }).then(resolve),
    }; return q;
  } }),
}));
vi.mock("../lib/notificationLocalization.js", () => ({
  localizePushForUser: async (_id: string, content: unknown) => content,
}));
vi.mock("../lib/artifactQueue.js", () => ({
  enqueueArtifact: f.enqueue, PermanentJobError: class extends Error {},
}));
vi.mock("../lib/pushCheckpoints.js", async original => {
  const actual = await original<typeof import("../lib/pushCheckpoints.js")>();
  return {
    ...actual,
    readPushCheckpoints: async (key: string) => {
      if (f.readFails) throw new Error("fixture checkpoint unavailable");
      return f.checkpoints.get(key) ?? [];
    },
    savePushCheckpoints: async (key: string, rows: any[]) => {
      if (f.saveFails) throw new Error("fixture persistence unavailable");
      const state = new Map((f.checkpoints.get(key) ?? []).map(row => [row.token_fingerprint, row]));
      rows.forEach(row => state.set(row.token_fingerprint, row));
      f.checkpoints.set(key, [...state.values()]);
    },
    recordPushReceipt: f.receipts,
  };
});
import { directDeliverExpoMessages, directDeliverPushToUser, directPollExpoReceipts } from "../lib/pushUtils.js";

const tokenA = "ExpoPushToken[private_fixture_A]", tokenB = "ExpoPushToken[private_fixture_B]";
const message = (to: string) => ({ to, title: "private fixture sender", body: "private fixture content" });
const ticketResponse = (...data: unknown[]) => ({ ok: true, json: async () => ({ data }) });
beforeEach(() => {
  vi.clearAllMocks(); f.checkpoints.clear(); f.tokens = []; f.saveFails = false; f.readFails = false;
  f.enqueue.mockResolvedValue({ id: "fixture_job" }); f.receipts.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", f.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("durable Expo delivery with provider/database fixtures only", () => {
  it("records absence of token without calling the provider", async () => {
    await directDeliverPushToUser("private_fixture_user", "title", "body", {}, "event");
    expect(f.fetch).not.toHaveBeenCalled();
    expect(f.info).toHaveBeenCalledWith(expect.objectContaining({ stage: "token_lookup", outcome: "no_valid_token" }), expect.any(String));
  });
  it("records accepted tickets and polls receipts without claiming device display", async () => {
    f.tokens = [{ token: tokenA }];
    f.fetch.mockResolvedValueOnce(ticketResponse({ status: "ok", id: "receipt_A" }));
    await directDeliverPushToUser("private_fixture_user", "title", "body", {}, "event");
    expect(f.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      type: "expoReceiptCheck", payload: { context: "user", receiptIds: ["receipt_A"] },
    }));
    f.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { receipt_A: { status: "ok" } } }) });
    await directPollExpoReceipts(["receipt_A"], "sendPushToUser:private_fixture_user");
    expect(f.receipts).toHaveBeenCalledWith("receipt_A", "ok", null);
    expect(f.info).toHaveBeenCalledWith(expect.objectContaining({ stage: "expo_receipt", providerAccepted: 1 }), expect.any(String));
  });
  it("retries only rejected devices after a mixed accepted/invalid-credentials response", async () => {
    f.tokens = [{ token: tokenA }, { token: tokenB }];
    f.fetch.mockResolvedValueOnce(ticketResponse(
      { status: "ok", id: "receipt_A" },
      { status: "error", details: { error: "InvalidCredentials" }, message: "Could not find APNs credentials private_fixture_content" },
    ));
    await expect(directDeliverPushToUser("user", "title", "body", {}, "event")).rejects.toThrow("retryable");
    f.fetch.mockResolvedValueOnce(ticketResponse({ status: "ok", id: "receipt_B" }));
    await directDeliverPushToUser("user", "title", "body", {}, "event");
    expect(JSON.parse(f.fetch.mock.calls[1][1].body).map((m: any) => m.to)).toEqual([tokenB]);
    expect(f.warn).toHaveBeenCalledWith(expect.objectContaining({
      errorCode: "InvalidCredentials", credentialProvider: "apns", credentialProblem: "missing",
    }), expect.any(String));
  });
  it("recovers receipt-enqueue failure without repeating an accepted push", async () => {
    f.tokens = [{ token: tokenA }];
    f.fetch.mockResolvedValueOnce(ticketResponse({ status: "ok", id: "receipt_A" }));
    f.enqueue.mockRejectedValueOnce(new Error("fixture queue offline"));
    await expect(directDeliverPushToUser("user", "title", "body", {}, "event")).rejects.toThrow();
    await directDeliverPushToUser("user", "title", "body", {}, "event");
    expect(f.fetch).toHaveBeenCalledTimes(1);
    expect(f.enqueue).toHaveBeenCalledTimes(2);
  });
  it("does not submit to Expo if reading the checkpoint fails", async () => {
    f.readFails = true;
    await expect(directDeliverExpoMessages([message(tokenA)], "event")).rejects.toThrow("checkpoint");
    expect(f.fetch).not.toHaveBeenCalled();
  });
  it("does not claim a confirmed result if saving the provider ticket fails", async () => {
    f.saveFails = true;
    f.fetch.mockResolvedValueOnce(ticketResponse({ status: "ok", id: "receipt_A" }));
    await expect(directDeliverExpoMessages([message(tokenA)], "event")).rejects.toThrow("checkpoint");
    expect(f.checkpoints.size).toBe(0); // Unknown external result: do not claim exactly-once.
  });
  it("never logs raw provider text, tokens, suffixes, user IDs, receipts or content", async () => {
    f.fetch.mockResolvedValueOnce(ticketResponse({
      status: "error", details: { error: "untrusted_error_private_fixture" },
      message: `${tokenA} private_fixture_user private_fixture_content`,
    }));
    await directDeliverExpoMessages([message(tokenA)], "private_fixture_event");
    f.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
      data: { private_fixture_receipt: { status: "error", details: { error: "DeveloperError" }, message: "private_fixture_content" } },
    }) });
    await directPollExpoReceipts(["private_fixture_receipt"], "sendPushToUser:private_fixture_user");
    const logs = JSON.stringify([f.info.mock.calls, f.warn.mock.calls, f.error.mock.calls]);
    expect(logs).not.toContain("private_fixture");
    expect(logs).not.toContain("ExpoPushToken");
    expect(logs).not.toContain(tokenA.slice(-12));
  });
  it("retries pending receipts and sanitizes receipt credential errors", async () => {
    f.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data: {} }) });
    await expect(directPollExpoReceipts(["receipt_A"], "user")).rejects.toThrow("pending");
    f.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
      data: { receipt_A: { status: "error", details: { error: "MismatchSenderId" }, message: "FCM sender mismatch" } },
    }) });
    await directPollExpoReceipts(["receipt_A"], "user");
    expect(f.receipts).toHaveBeenCalledWith("receipt_A", "error", "MismatchSenderId");
  });
  it("marks invalid tokens terminal and does not resend oversized payloads", async () => {
    f.fetch.mockResolvedValueOnce(ticketResponse({ status: "error", details: { error: "MessageTooBig" } }));
    const result = await directDeliverExpoMessages([message(tokenA)], "event");
    expect(result.retryableCount).toBe(0);
    await directDeliverExpoMessages([message(tokenA)], "event");
    expect(f.fetch).toHaveBeenCalledTimes(1);
  });
});
