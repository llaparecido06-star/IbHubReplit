export type StoreConfiguration = {
  platform: string;
  preview: boolean;
  testKey?: string;
  iosKey?: string;
  androidKey?: string;
};

// Missing production configuration must never silently select the Test Store.
// This function is pure so release and preview behavior can be tested without SDK calls.
export function resolveStoreKey(config: StoreConfiguration): string | null {
  const key = config.preview ? config.testKey
    : config.platform === "ios" ? config.iosKey
    : config.platform === "android" ? config.androidKey : undefined;
  const prefix = config.preview ? "test_" : config.platform === "ios" ? "appl_" : "goog_";
  return typeof key === "string" && key.startsWith(prefix) && key.length > prefix.length
    ? key : null;
}
