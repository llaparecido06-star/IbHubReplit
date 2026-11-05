/** Temporary product policy: Starter has not been released for Apple purchases.
 * This only controls new offers/purchases, never existing entitlements.
 */
export function isPlanOfferedOnPlatform(planId: string, platform: string): boolean {
  return platform !== "ios" || planId.trim().toLowerCase() !== "starter";
}

type SubscriptionPackageIdentity = {
  identifier: string;
  product: { identifier: string };
};

export function isSubscriptionPackageOfferedOnPlatform(
  pkg: SubscriptionPackageIdentity,
  platform: string,
): boolean {
  if (platform !== "ios") return true;
  const starter = /(?:^|[._-])starter(?:[._-]|$)/i;
  return !starter.test(pkg.identifier) && !starter.test(pkg.product.identifier);
}

export function assertSubscriptionPackageOfferedOnPlatform(
  pkg: SubscriptionPackageIdentity,
  platform: string,
): void {
  if (!isSubscriptionPackageOfferedOnPlatform(pkg, platform)) {
    throw new Error("Subscription unavailable on this platform");
  }
}
