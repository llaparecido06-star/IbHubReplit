import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { describe, expect, it, vi } from "vitest";

// Exercise the actual wrapper with fake native modules. No device tokens,
// notification delivery, credentials, or production accounts are used.
const source = readFileSync(new URL("../utils/safeNotifications.ts", import.meta.url), "utf8");
const compiled = transpileModule(source, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2020 },
}).outputText;

function load(platform: "ios" | "android") {
  const response = {
    notification: {
      request: { identifier: "fixture", content: { data: { type: "direct_message" } } },
    },
  };
  const native = {
    AndroidImportance: { HIGH: 4 },
    getPermissionsAsync: vi.fn(async () => ({ status: "granted" })),
    requestPermissionsAsync: vi.fn(async () => ({ status: "granted" })),
    getExpoPushTokenAsync: vi.fn(async () => ({ data: "ExpoPushToken[fixture]" })),
    getLastNotificationResponseAsync: vi.fn(async () => response),
    setNotificationChannelAsync: vi.fn(async () => {}),
    setNotificationHandler: vi.fn(),
    addNotificationReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
    addNotificationResponseReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
  };
  const moduleExports = {} as typeof import("../utils/safeNotifications");
  const loadNative = vi.fn(() => native);
  runInNewContext(compiled, {
    exports: moduleExports,
    require(name: string) {
      if (name === "react-native") return { Platform: { OS: platform } };
      if (name === "expo-notifications") return loadNative();
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return { api: moduleExports, native, loadNative, response };
}

describe("native notification safety by platform", () => {
  it.each(["ios", "android"] as const)("does not load the %s notification module during import", platform => {
    expect(load(platform).loadNative).not.toHaveBeenCalled();
  });

  it("keeps iOS permission, token registration, and tap recovery on async native methods", async () => {
    const { api, native, response } = load("ios");
    expect(await api.getPermissionsAsync()).toEqual({ status: "granted" });
    expect(await api.requestPermissionsAsync()).toEqual({ status: "granted" });
    expect(await api.getExpoPushTokenAsync({ projectId: "fixture-project" }))
      .toEqual({ data: "ExpoPushToken[fixture]" });
    expect(native.getExpoPushTokenAsync).toHaveBeenCalledExactlyOnceWith({ projectId: "fixture-project" });
    expect(await api.getLastNotificationResponseAsync()).toEqual(response);
  });

  it("does not re-enable the iOS void-emitter crash path or Android-only channel API", async () => {
    const { api, native, loadNative } = load("ios");
    await api.ensureDefaultChannelAsync();
    api.setNotificationHandler({});
    api.addNotificationReceivedListener(() => {}).remove();
    api.addNotificationResponseReceivedListener(() => {}).remove();
    expect(loadNative).not.toHaveBeenCalled();
    expect(native.setNotificationHandler).not.toHaveBeenCalled();
    expect(native.addNotificationReceivedListener).not.toHaveBeenCalled();
    expect(native.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
    expect(native.setNotificationChannelAsync).not.toHaveBeenCalled();
  });

  it("creates the Android high-importance channel and permits foreground listeners", async () => {
    const { api, native } = load("android");
    await api.ensureDefaultChannelAsync();
    expect(native.setNotificationChannelAsync).toHaveBeenCalledExactlyOnceWith("default", {
      name: "ibhub", importance: 4, sound: "default",
    });
    api.setNotificationHandler({});
    api.addNotificationReceivedListener(() => {});
    api.addNotificationResponseReceivedListener(() => {});
    expect(native.setNotificationHandler).toHaveBeenCalledOnce();
    expect(native.addNotificationReceivedListener).toHaveBeenCalledOnce();
    expect(native.addNotificationResponseReceivedListener).toHaveBeenCalledOnce();
  });

  it("handles unavailable iOS async native calls without enabling unsafe listeners", async () => {
    const { api, native } = load("ios");
    native.getPermissionsAsync.mockRejectedValueOnce(new Error("unavailable"));
    native.getExpoPushTokenAsync.mockRejectedValueOnce(new Error("offline"));
    native.getLastNotificationResponseAsync.mockRejectedValueOnce(new Error("unavailable"));
    expect(await api.getPermissionsAsync()).toEqual({ status: "unavailable" });
    expect(await api.getExpoPushTokenAsync()).toEqual({ data: null });
    expect(await api.getLastNotificationResponseAsync()).toBeNull();
    expect(native.addNotificationReceivedListener).not.toHaveBeenCalled();
  });
});
