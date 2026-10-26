import { describe, expect, it } from "vitest";
import { isExpoPushToken, withExpoDisplayDefaults } from "../lib/expoPushTransport";

describe("Expo display contract", () => {
  it.each(["ExponentPushToken[fixture]", "ExpoPushToken[fixture]"])("accepts registered token %s", token => {
    expect(isExpoPushToken(token)).toBe(true);
  });
  it.each([null, "", "ExpoPushToken[]", "ExpoPushToken[fixture", "other"])("rejects malformed token %s", token => {
    expect(isExpoPushToken(token)).toBe(false);
  });
  it("uses the app's default high-importance Android channel without changing navigation or content", () => {
    const message = { to: "ExpoPushToken[fixture]", body: "original", data: { deepLink: "/chat/fixture" } };
    expect(withExpoDisplayDefaults(message)).toEqual({
      ...message, channelId: "default", priority: "high",
    });
  });
});
