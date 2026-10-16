/**
 * Store completion and access fulfillment are different outcomes. This module
 * has no native imports so the exact coordinator used by the UI can be tested
 * with provider/session/storage mocks without opening StoreKit.
 */
export async function withSubscriptionDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Subscription operation timed out")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export type SubscriptionActionResult<Info> = {
  status: "synced" | "pending";
  customerInfo: Info;
  hasAccess: boolean;
};

export function createSubscriptionPurchaseFlow<Info, Package>(deps: {
  purchase: (pkg: Package) => Promise<Info>;
  restore: () => Promise<Info>;
  customerInfo: () => Promise<Info>;
  authorizeStore: () => Promise<void>;
  sync: () => Promise<string>;
  refresh: () => Promise<unknown>;
  hasAccess: (info: Info) => boolean;
  loadPending: () => Promise<boolean>;
  savePending: (pending: boolean) => Promise<void>;
  onCustomerInfo: (info: Info) => void;
  onPending: (pending: boolean) => void;
  timeoutMs?: number;
}) {
  let busy = false;
  let pending = false;
  let lastInfo: Info | undefined;
  const timeout = deps.timeoutMs ?? 30_000;
  const save = async (value: boolean) => {
    pending = value;
    deps.onPending(value);
    await withSubscriptionDeadline(deps.savePending(value), 3_000);
  };
  const load = async () => {
    pending = pending || await withSubscriptionDeadline(deps.loadPending(), 3_000);
    deps.onPending(pending);
    return pending;
  };
  const finish = async (info: Info): Promise<SubscriptionActionResult<Info>> => {
    lastInfo = info;
    // Preserve the proof/cache before any fallible backend or session operation.
    pending = true;
    deps.onPending(true);
    deps.onCustomerInfo(info);
    const hasAccess = deps.hasAccess(info);
    try {
      await save(true);
      const plan = await withSubscriptionDeadline(deps.sync(), timeout);
      if (hasAccess && plan === "gratuito") throw new Error("Provider access has not propagated");
      await withSubscriptionDeadline(deps.refresh(), 10_000);
      await save(false);
      return { status: "synced", customerInfo: info, hasAccess };
    } catch {
      // Never turn an already approved purchase into a purchase failure.
      pending = true;
      deps.onPending(true);
      return { status: "pending", customerInfo: info, hasAccess };
    }
  };
  const recover = async () => {
    await withSubscriptionDeadline(deps.authorizeStore(), 15_000);
    const info = lastInfo ?? await withSubscriptionDeadline(deps.customerInfo(), 15_000);
    return finish(info);
  };
  const exclusive = async <T>(action: () => Promise<T>): Promise<T> => {
    if (busy) throw new Error("Subscription operation already in progress");
    busy = true;
    try { return await action(); } finally { busy = false; }
  };
  return {
    loadPending: load,
    purchase: (pkg: Package) => exclusive(async () => {
      // This guard also works after a remount/restart. A second tap cannot
      // initiate payment when the previous store operation needs reconciliation.
      if (await load()) return recover();
      await withSubscriptionDeadline(deps.authorizeStore(), 15_000);
      // Persist before StoreKit opens, covering an app crash during checkout.
      await save(true);
      let info: Info;
      try {
        // Do not time out the native payment dialog while the user approves it.
        info = await deps.purchase(pkg);
      } catch (error) {
        // Store cancellation/failure is distinct from a post-purchase failure.
        // If persistence fails, retain the safe recovery guard.
        try { await save(false); } catch { pending = true; deps.onPending(true); }
        throw error;
      }
      return finish(info);
    }),
    restore: () => exclusive(async () => {
      await withSubscriptionDeadline(deps.authorizeStore(), 15_000);
      const info = await withSubscriptionDeadline(deps.restore(), 30_000);
      return finish(info);
    }),
    retrySync: () => exclusive(recover),
  };
}
