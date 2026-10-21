import { Alert, DeviceEventEmitter } from 'react-native';
import i18n from 'i18next';
import { guestText } from '@/i18n/guestText';
export type GuestState = "draft" | "ready" | "pending" | "active" | "revoked" | "ended";
export interface GuestOwned {
  id: string; state: GuestState; version: number;
  guest_user_id: string | null; guest_username: string | null;
  invitation_expires_at: string | null; access_until: string | null;
}
export interface GuestIncoming { id: string; owner_username: string; version: number; invitation_expires_at: string }
export interface GuestShared { id: string; version?: number; owner_username: string; features: string[]; plan_id: "executivo" }
export interface GuestStatus {
  program_enabled: boolean; owned: GuestOwned | null; incoming: GuestIncoming[];
  shared: GuestShared | null; features: string[];
}
export type GuestAction = "invite" | "accept" | "decline" | "revoke" | "leave";
export interface GuestMutation { id: string; version: number; state: GuestState; replayed: boolean }
export class GuestApiError extends Error {
  status: number; code?: string;
  constructor(status: number, code?: string) { super(`HTTP ${status}`); this.status = status; this.code = code; }
}
export function guestErrorKey(e: unknown): string {
  if (e instanceof GuestApiError) {
    if (e.code === "GUEST_UNAVAILABLE") return "guest_unavailable";
    if (e.status === 409) return "conflict";
    if (e.status === 401 || e.status === 403) return "denied";
    if (e.status === 404) return "not_found";
  }
  return "unavailable";
}
export function uuidv4(): string {
  const b = new Uint8Array(16);
  for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
// Active-guest inheritance store (client memory only, short-lived, never persisted).
const TTL_MS = 120_000;
let inherited: { userId: string; shared: GuestShared; at: number } | null = null;
const listeners = new Set<() => void>();
export function setInheritedGuest(userId: string | null, shared: GuestShared | null) {
  inherited = userId && shared ? { userId, shared, at: Date.now() } : null;
  listeners.forEach(l => l());
}
export function getInheritedGuest(): GuestShared | null {
  if (!inherited || Date.now() - inherited.at > TTL_MS) return null;
  // Only real plan features are inherited; an empty list inherits nothing (no admin or manual grants).
  if (inherited.shared.plan_id !== "executivo" || inherited.shared.features.length === 0) return null;
  return inherited.shared;
}
export function subscribeInheritedGuest(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

// Shared guest status store: one snapshot, one race-safe refresh path for shell + panels.
export interface GuestSnapshot { userId: string | null; status: GuestStatus | null; unavailable: boolean; loading: boolean }
let snap: GuestSnapshot = { userId: null, status: null, unavailable: false, loading: true };
let seq = 0;
export const getGuestSnapshot = () => snap;
export function invalidateGuestRequests() { seq++; }
export function resetGuestStore(userId: string | null) {
  seq++;
  snap = { userId, status: null, unavailable: false, loading: !!userId };
  inherited = null;
  listeners.forEach(l => l());
}
export async function refreshGuestStatusWith(userId: string, fetcher: () => Promise<GuestStatus>) {
  const id = ++seq;
  try {
    const data = await fetcher();
    if (id !== seq || snap.userId !== userId) return; // an older request never overwrites newer state
    snap = { userId, status: data, unavailable: false, loading: false };
    inherited = data.shared ? { userId, shared: data.shared, at: Date.now() } : null;
  } catch (e) {
    if (id !== seq || snap.userId !== userId) return;
    // Unavailable never fabricates or removes entitlement; only an explicit auth denial clears inheritance.
    snap = { ...snap, unavailable: true, loading: false };
    if (e instanceof GuestApiError && (e.status === 401 || e.status === 403)) inherited = null;
  }
  listeners.forEach(l => l());
}
export function sharedVersion(s: GuestShared | null | undefined): number | null {
  return s && Number.isInteger(s.version) && (s.version as number) > 0 ? (s.version as number) : null;
}
export function hasInheritedFeature(feature: string): boolean {
  const g = getInheritedGuest();
  if (!g || feature === "__all__" || feature.startsWith("admin.")) return false;
  return g.features.includes(feature);
}

// Reveal wallet gate for code outside the wallet hook.
export type RevealWalletMode = 'personal' | 'company' | 'guest' | 'corporate' | 'blocked';
let revealState: { mode: RevealWalletMode; id: string | null } = { mode: 'blocked', id: null };
let revealActions = { retry: () => {}, usePersonal: () => {} };
export function setRevealWallet(state: { mode: RevealWalletMode; id: string | null }, actions: typeof revealActions) {
  const changed = revealState.mode !== state.mode || revealState.id !== state.id;
  revealState = state; revealActions = actions;
  if (changed) DeviceEventEmitter.emit('ibhub:reveal-wallet-changed');
}
/** Read-only variant for balance reads: null when blocked (never fall back to personal), no prompt. */
export function getGuestRevealHeaderQuiet(): Record<string, string> | null {
  if (revealState.mode === 'blocked') return null;
  return (revealState.mode === 'guest' || revealState.mode === 'corporate') && revealState.id ? { 'X-Company-Wallet-Id': revealState.id } : {};
}
/** Headers for a reveal call. Throws (after an explicit choice prompt) when a saved shared wallet is not validated. */
export function getGuestRevealHeader(): Record<string, string> {
  if ((revealState.mode === 'guest' || revealState.mode === 'corporate') && revealState.id) return { 'X-Company-Wallet-Id': revealState.id };
  if (revealState.mode === 'blocked') {
    const lang = i18n.language;
    Alert.alert(guestText(lang, 'reveal_blocked'), undefined, [
      { text: guestText(lang, 'retry'), onPress: () => revealActions.retry() },
      { text: guestText(lang, 'reveal_use_personal'), onPress: () => revealActions.usePersonal() },
      { text: guestText(lang, 'cancel'), style: 'cancel' },
    ]);
    throw new Error('wallet-blocked');
  }
  return {};
}
