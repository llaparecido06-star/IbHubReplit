/** Expo supports both prefixes, regardless of which SDK originally registered. */
export function isExpoPushToken(token: unknown): token is string {
  return typeof token === "string" && /^(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token);
}

/** The Android channel must match the one created by the native client. */
export function withExpoDisplayDefaults<T extends object>(message: T) {
  return { priority: "high" as const, channelId: "default", ...message };
}
