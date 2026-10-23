// Pure, deterministic campaign eligibility. Keep byte-identical with ibhub/lib/eventInvite/core.ts (parity test).
export const CAMPAIGN_ID = "ofuturodomercado-2026-10-28";
// Campaign reaches visitors and signed-in people, independently of profile/feed loading.
// Keep one daily record on this browser/device across login and route changes.
export const CAMPAIGN_AUDIENCE_ID = "all-visitors";
export const CAMPAIGN_URL = "https://www.ibhub.com.br/ofuturodomercado/";
export const CAMPAIGN_START_MS = Date.parse("2026-10-23T00:00:00-03:00");
export const CAMPAIGN_END_MS = Date.parse("2026-10-28T15:00:00-03:00");

// America/Sao_Paulo has had a fixed UTC-3 offset (no DST) since 2019.
const BRT_OFFSET_MS = -3 * 3600000;
const DAY_MS = 86400000;

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function brtDateKey(ms: number): string {
  return new Date(ms + BRT_OFFSET_MS).toISOString().slice(0, 10);
}

export function isCampaignActive(ms: number): boolean {
  return ms >= CAMPAIGN_START_MS && ms < CAMPAIGN_END_MS;
}

export function canPresentEventInvite(pathname: string): boolean {
  // Delay rather than interrupt authentication hand-offs, payments or password recovery.
  return !/(?:^|\/)(?:auth|checkout|assinar|subscription|comunidade-exclusiva|redefinir-senha|recuperar-senha|reset-password|forgot-password|change-password|completar-perfil|complete-profile)(?:\/|$)/i.test(pathname.split(/[?#]/)[0]);
}

export function isEligible(ms: number, lastShownKey: string | null): boolean {
  return isCampaignActive(ms) && lastShownKey !== brtDateKey(ms);
}

export function msUntilNextBrtMidnight(ms: number): number {
  const shifted = ms + BRT_OFFSET_MS;
  return DAY_MS - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
}

/** Delay until the next moment eligibility can change (midnight BRT or campaign end). */
export function msUntilNextBoundary(ms: number): number {
  const toMidnight = msUntilNextBrtMidnight(ms);
  const toEnd = CAMPAIGN_END_MS - ms;
  return toEnd > 0 ? Math.min(toMidnight, toEnd) : toMidnight;
}

export function storageKey(userId: string): string {
  // Legacy markers could be written before the dialog actually became visible.
  return `ibhub:event-invite:${CAMPAIGN_ID}:visible-v2:${userId}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function readLastShown(
  store: KeyValueStore | null,
  memory: Map<string, string>,
  userId: string,
): Promise<string | null> {
  const mem = memory.get(userId) ?? null;
  try {
    const v = store ? await store.getItem(storageKey(userId)) : null;
    if (v && DATE_RE.test(v) && (!mem || v > mem)) return v;
  } catch {
    /* storage unavailable: rely on memory guard */
  }
  return mem;
}

/** Memory guard is set synchronously; persistence failures are swallowed. */
export function markShown(
  store: KeyValueStore | null,
  memory: Map<string, string>,
  userId: string,
  dateKey: string,
): Promise<void> {
  memory.set(userId, dateKey);
  if (!store) return Promise.resolve();
  try {
    return store.setItem(storageKey(userId), dateKey).catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
}

/** Only acknowledge a presentation that survives a full second in the foreground. */
export function acknowledgeVisible(
  store: KeyValueStore | null,
  memory: Map<string, string>,
  userId: string,
  now: () => number = Date.now,
): () => void {
  const timer = setTimeout(() => {
    const ms = now();
    if (isCampaignActive(ms)) void markShown(store, memory, userId, brtDateKey(ms));
  }, 1000);
  return () => clearTimeout(timer);
}
