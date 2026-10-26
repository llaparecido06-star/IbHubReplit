import { describe, expect, it, vi } from "vitest";
import { registerDevicePush } from "../lib/devicePushRegistration";
import { incomingMessage, incomingNoticeText } from "../lib/incomingMessageNotice";
import { nativeNotificationDestination } from "../lib/notificationNavigation";

function registration() {
  return {
    channel: vi.fn(async () => {}),
    permission: vi.fn(async () => ({ status: "granted" })),
    requestPermission: vi.fn(async () => ({ status: "granted" })),
    token: vi.fn(async () => ({ data: "ExpoPushToken[fixture]" })),
    save: vi.fn(async (_token: string) => {}),
  };
}
describe("device push registration without Expo or real accounts", () => {
  it("creates the Android channel first and persists the token without pruning other devices", async () => {
    const d = registration();
    expect(await registerDevicePush(d, true)).toBe("registered");
    expect(d.channel.mock.invocationCallOrder[0]).toBeLessThan(d.permission.mock.invocationCallOrder[0]);
    expect(d.requestPermission).not.toHaveBeenCalled();
    expect(d.save).toHaveBeenCalledExactlyOnceWith("ExpoPushToken[fixture]");
  });
  it("asks only once for an undetermined permission; never nags denied users", async () => {
    const d = registration();
    d.permission.mockResolvedValue({ status: "undetermined" });
    await registerDevicePush(d, true);
    expect(d.requestPermission).toHaveBeenCalledOnce();
    d.permission.mockResolvedValue({ status: "denied" });
    expect(await registerDevicePush(d, false)).toBe("permission-required");
    expect(d.requestPermission).toHaveBeenCalledOnce();
    expect(d.save).toHaveBeenCalledOnce();
  });
  it("recovers from a persistence failure on the next attempt", async () => {
    const d = registration();
    d.save.mockRejectedValueOnce(new Error("offline"));
    await expect(registerDevicePush(d, false)).rejects.toThrow("offline");
    expect(await registerDevicePush(d, false)).toBe("registered");
  });
  it.each([null, "", "invalid"])("does not persist an unavailable or invalid token: %s", async data => {
    const d = { ...registration(), token: vi.fn(async () => ({ data })) };
    await expect(registerDevicePush(d, false)).rejects.toThrow("Push token unavailable");
    expect(d.save).not.toHaveBeenCalled();
  });
});

describe("foreground message gate shared by polling and realtime", () => {
  const since = "2026-10-26T12:00:00Z";
  const row = { id: "new", conversation_id: "chat", sender_id: "other", created_at: "2026-10-26T12:01:00Z" };
  it("detects a message on Home and deduplicates subsequent polling/realtime", () => {
    const seen = new Set<string>();
    expect(incomingMessage([row], ["self"], since, seen)).toEqual(row);
    expect(incomingMessage([row], ["self"], since, seen)).toBeUndefined();
  });
  it("ignores historical/self/legacy-self messages and an already-open conversation", () => {
    expect(incomingMessage([{ ...row, created_at: since }], ["self"], since, new Set())).toBeUndefined();
    expect(incomingMessage([row], ["other"], since, new Set())).toBeUndefined();
    expect(incomingMessage([row], ["self", "other"], since, new Set())).toBeUndefined();
    expect(incomingMessage([row], ["self"], since, new Set(), "chat")).toBeUndefined();
  });
  it("coalesces a burst to the newest message rather than stacking dialogs", () => {
    const newer = { ...row, id: "newer", created_at: "2026-10-26T12:02:00Z" };
    expect(incomingMessage([row, newer], ["self"], since, new Set())).toEqual(newer);
  });
  it("provides the five supported notification languages", () => {
    expect(Object.keys(incomingNoticeText).sort()).toEqual(["en", "es", "fr", "it", "pt-BR"]);
    expect(Object.values(incomingNoticeText).every(text => text.length > 20)).toBe(true);
  });
  it("opens the native chat for web-formatted server payloads and preserves group/invitation routes", () => {
    expect(nativeNotificationDestination({ type: "direct_message", deepLink: "/mensagens/fixture" })).toBe("/chat/fixture");
    expect(nativeNotificationDestination({ type: "group_message", deepLink: "/group-chat/fixture" })).toBe("/group-chat/fixture");
    expect(nativeNotificationDestination({ type: "corporate_invitation" })).toBe("/corporate-invitations");
    expect(nativeNotificationDestination({ deepLink: "https://other.invalid" })).toBeNull();
    expect(nativeNotificationDestination({ deepLink: "//other.invalid" })).toBeNull();
  });
});
