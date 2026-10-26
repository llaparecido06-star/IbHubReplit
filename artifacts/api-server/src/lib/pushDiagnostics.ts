const knownCodes = new Set([
  "DeviceNotRegistered", "InvalidCredentials", "MismatchSenderId",
  "MessageRateExceeded", "MessageTooBig", "DeveloperError",
]);

/** Provider messages can contain tokens, account names and arbitrary content.
 * Never log them, their suffixes, receipt IDs, payloads or raw exceptions. */
export function pushFailure(error: unknown, message?: unknown) {
  const code = typeof error === "string" && knownCodes.has(error) ? error : "UnknownProviderError";
  const text = typeof message === "string" ? message.toLowerCase() : "";
  return {
    errorCode: code,
    credentialProvider: /apns/.test(text) ? "apns" : /fcm|firebase/.test(text) ? "fcm" : "unknown",
    credentialProblem: /could not find|missing|not found/.test(text) ? "missing"
      : code === "MismatchSenderId" ? "sender_mismatch"
      : code === "InvalidCredentials" ? "invalid_or_missing" : "unspecified",
  };
}

export function pushContext(context: string): "user" | "broadcast" | "other" {
  if (context === "user" || context.startsWith("sendPushToUser:")) return "user";
  if (context === "broadcast" || context === "broadcastPushToAllUsers") return "broadcast";
  return "other";
}
