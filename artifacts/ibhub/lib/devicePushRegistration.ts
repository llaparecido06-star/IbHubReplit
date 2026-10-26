/** No native imports: registration can be exercised without contacting Expo. */
export interface DevicePushDependencies {
  channel: () => Promise<void>;
  permission: () => Promise<{ status: string }>;
  requestPermission: () => Promise<{ status: string }>;
  token: () => Promise<{ data: string | null }>;
  save: (token: string) => Promise<void>;
}

export async function registerDevicePush(deps: DevicePushDependencies, mayAsk: boolean) {
  // Android 13 requires a channel before the permission/token request.
  await deps.channel();
  let permission = await deps.permission();
  if (permission.status === "undetermined" && mayAsk) permission = await deps.requestPermission();
  if (permission.status !== "granted") return "permission-required" as const;
  const { data: token } = await deps.token();
  if (!token || !/^(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token)) {
    throw new Error("Push token unavailable");
  }
  // Never prune other tokens: they may belong to another active device.
  await deps.save(token);
  return "registered" as const;
}
