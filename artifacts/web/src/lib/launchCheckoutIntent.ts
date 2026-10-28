// A plan URL alone is not authorization to start checkout. Only an explicit
// click before login creates this short-lived, tab-local, single-use intent.
const KEY = "ibhub_launch_checkout_intent";
const MAX_AGE = 30 * 60 * 1000;
const PLANS = ["starter", "basico", "professional", "empresa", "executivo"];

export function saveLaunchCheckoutIntent(storage: Storage, plan: string, now = Date.now()) {
  if (!PLANS.includes(plan)) throw new Error("Plano inválido.");
  storage.setItem(KEY, JSON.stringify({ plan, createdAt: now }));
}

export function readLaunchCheckoutIntent(storage: Storage, now = Date.now()): string | null {
  try {
    const intent = JSON.parse(storage.getItem(KEY) ?? "null");
    if (!intent || !PLANS.includes(intent.plan) || !Number.isFinite(intent.createdAt)
      || now < intent.createdAt || now - intent.createdAt > MAX_AGE) {
      storage.removeItem(KEY);
      return null;
    }
    return intent.plan;
  } catch {
    storage.removeItem(KEY);
    return null;
  }
}

export function consumeLaunchCheckoutIntent(storage: Storage, now = Date.now()) {
  const plan = readLaunchCheckoutIntent(storage, now);
  storage.removeItem(KEY);
  return plan;
}

export function launchCheckoutReturnPath(storage: Storage): string | null {
  const plan = readLaunchCheckoutIntent(storage);
  return plan ? `/lancamento?plano=${encodeURIComponent(plan)}` : null;
}
