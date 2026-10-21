// Corporate membership store (client memory only, never persisted, scoped to the session user).
// Additive: never touches profile.plan or the individual guest store.
export interface CorporateMembership {
  contract_id: string; company_name: string; plan_id: string; plan_name: string; features: string[];
  seat_number: number; cycle_start: string; expires_at: string;
  ai: { id: string; credits_remaining: number; credits_total: number };
  reveal: { id: string; credits_remaining: number; credits_total: number };
}
export interface CorporateSnapshot { userId: string | null; membership: CorporateMembership | null; unavailable: boolean; loading: boolean; at: number }
const TTL_MS = 180_000;
let snap: CorporateSnapshot = { userId: null, membership: null, unavailable: false, loading: true, at: 0 };
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
export const getCorporateSnapshot = () => snap;
export const subscribeCorporate = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function resetCorporateStore(userId: string | null) {
  seq++;
  snap = { userId, membership: null, unavailable: false, loading: !!userId, at: 0 };
  emit();
}
export async function refreshCorporateWith(userId: string, fetcher: () => Promise<{ membership: CorporateMembership | null }>) {
  const id = ++seq;
  try {
    const r = await fetcher();
    if (id !== seq || snap.userId !== userId) return;
    snap = { userId, membership: r.membership ?? null, unavailable: false, loading: false, at: Date.now() };
  } catch (e) {
    if (id !== seq || snap.userId !== userId) return;
    const st = (e as { status?: number })?.status;
    snap = { ...snap, unavailable: true, loading: false, membership: st === 401 || st === 403 ? null : snap.membership };
  }
  emit();
}
export function getCorporateMembership(): CorporateMembership | null {
  const m = snap.membership;
  if (!snap.userId || !m || Date.now() - snap.at > TTL_MS) return null;
  if (Date.parse(m.expires_at) <= Date.now()) return null;
  return m;
}
const allowed = (f: string) => f !== "__all__" && !f.startsWith("admin.");
export const corporateFeatureList = () => getCorporateMembership()?.features.filter(allowed) ?? [];
export const hasCorporateFeature = (f: string) => allowed(f) && corporateFeatureList().includes(f);
export const corporatePlanId = () => getCorporateMembership()?.plan_id ?? null;
