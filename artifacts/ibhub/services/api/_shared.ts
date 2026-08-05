import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/context/AuthContext";
import { getCachedSession, setCachedSession, waitForForegroundRefresh } from "./_session";
import type { ProfileLite, CommentProfileLite, CompanyPageLite, RawPostRow } from "./types";

// Central backend config (env var → app.config.js extra → hardcoded prod
// fallback). See constants/backendConfig.ts for why the fallback exists.
export { API_URL } from "@/constants/backendConfig";

export function isNetworkError(e: unknown): boolean {
  const msg = String(e instanceof Error ? e.message : e).toLowerCase();
  return (
    msg.includes("network request failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("etimedout") ||
    msg.includes("econnrefused") ||
    msg.includes("verifique sua conex")
  );
}

// Default ceiling for normal data requests. Uploads pass a longer value.
// The point is that NO request may hang forever: a stalled fetch (slow network,
// sleeping server, unreachable dev domain) must surface as a catchable error so
// the screen shows an error+retry instead of an infinite loading spinner.
export const DEFAULT_FETCH_TIMEOUT_MS = 15000;
export const UPLOAD_FETCH_TIMEOUT_MS = 60000;
// Large video/file uploads over slow mobile networks can legitimately take
// several minutes — give them a much longer ceiling than normal uploads.
export const VIDEO_UPLOAD_FETCH_TIMEOUT_MS = 10 * 60 * 1000;

export async function guardedFetch(
  input: RequestInfo,
  init?: RequestInit,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (e: unknown) {
    throw new Error("Verifique sua conexão e tente novamente.");
  } finally {
    clearTimeout(timer);
  }
}

// Drop-in, hang-proof replacement for `supabase.auth.getSession()`.
//
// On React Native, getSession() can stall indefinitely when an in-flight token
// refresh holds the auth lock (autoRefreshToken: true). Direct `supabase.from()`
// queries keep working off the client's cached token, but any code that AWAITS
// getSession() before an API fetch would hang forever — leaving the screen stuck
// on an infinite loading spinner (this is why only the feed loaded while every
// API-backed tab froze). This races the real call against a short timeout and
// falls back to the last session captured by AuthContext, so it ALWAYS resolves.
// Returns the same `{ data: { session } }` shape as the real method.
const GET_SESSION_TIMEOUT_MS = 8000;
// When the cached token expires within this window we take the slow path so
// getSession() can refresh it, instead of handing out a near-expired JWT.
const SESSION_FRESH_BUFFER_MS = 60_000;

// `expires_at` is a Unix epoch in SECONDS. Unknown expiry → treat as usable.
// We never want the stalled-getSession fallback to hand out an already-expired
// JWT (it would just 401), so the cached session is dropped once it's expired.
function isSessionExpired(s: Session | null): boolean {
  if (!s) return true;
  if (!s.expires_at) return false;
  return Date.now() >= s.expires_at * 1000;
}

// True when the cached token is comfortably valid (outside the refresh buffer),
// so it's safe to use immediately without touching the hang-prone getSession().
function isSessionFresh(s: Session | null): boolean {
  if (!s) return false;
  if (!s.expires_at) return true;
  return Date.now() < s.expires_at * 1000 - SESSION_FRESH_BUFFER_MS;
}

export async function getSessionSafe(): Promise<{ data: { session: Session | null } }> {
  const fallback = (): { data: { session: Session | null } } => {
    const cached = getCachedSession();
    return { data: { session: isSessionExpired(cached) ? null : cached } };
  };

  // Fast path: AuthContext keeps a valid session in memory (boot seed +
  // onAuthStateChange / TOKEN_REFRESHED). When that cached token is still fresh,
  // return it immediately. Awaiting supabase.auth.getSession() on every API call
  // reads AsyncStorage each time and can stall for seconds during a token refresh
  // on React Native — that stall is why every API-backed screen loaded slowly
  // while the feed (direct supabase.from() queries) stayed fast.
  const cached = getCachedSession();
  if (isSessionFresh(cached)) {
    return { data: { session: cached } };
  }

  // If AuthContext's proactive foreground refresh is in flight (happens when the
  // app returns from background with an expired JWT), wait for it to complete
  // before racing getSession() against the timeout. Without this wait the refresh
  // holds the supabase-js auth lock and getSession() queues behind it — on slow
  // mobile networks the 8 s timeout fires before the lock is released, the
  // session appears null, and every API call returns []. Waiting here means the
  // moment the refresh finishes (and setCachedSession() is called) we re-check
  // the fast path and skip the slow getSession() call entirely.
  await waitForForegroundRefresh();
  const afterRefresh = getCachedSession();
  if (isSessionFresh(afterRefresh)) {
    return { data: { session: afterRefresh } };
  }

  // Slow path: no fresh cached session — race the real call against a timeout so
  // we still never hang, and refresh the in-memory cache on success (subsequent
  // calls then hit the fast path again).
  try {
    const timeout = new Promise<{ data: { session: Session | null } }>((resolve) => {
      setTimeout(() => resolve(fallback()), GET_SESSION_TIMEOUT_MS);
    });
    const res = await Promise.race([supabase.auth.getSession(), timeout]);
    if (res.data.session) setCachedSession(res.data.session);
    return { data: { session: res.data.session ?? fallback().data.session } };
  } catch {
    return fallback();
  }
}

// Force a real token refresh, bypassing getSessionSafe's cached fast path, and
// timeout-guarded so it can never hang the caller. Use this when an API call
// comes back 401: the token in hand is stale/expired and only a freshly minted
// one will fix it. Returns the new access token, or null if the refresh didn't
// resolve within the timeout (the caller should then give up gracefully).
export async function refreshAccessToken(failedToken?: string): Promise<string | null> {
  // If AuthContext's proactive foreground refresh is already in flight (app
  // just returned from background with an expired JWT), our own
  // refreshSession() call would queue behind its auth lock and hit the 8 s
  // timeout on slow networks — returning null even though a fresh token is
  // seconds away. Wait for that refresh first; if it produced a fresh session,
  // reuse it instead of firing a second (redundant, lock-contending) refresh.
  //
  // `failedToken` guards against a subtle trap: when the caller just got a 401
  // with a token the client clock still considers "fresh" (clock skew,
  // server-side revocation, signing-key rotation), returning the same cached
  // token would only 401 again. In that case skip the short-circuit and force
  // a real refreshSession().
  await waitForForegroundRefresh();
  const afterForeground = getCachedSession();
  if (isSessionFresh(afterForeground) && afterForeground!.access_token !== failedToken) {
    return afterForeground!.access_token;
  }

  try {
    const timeout = new Promise<Session | null>((resolve) => {
      setTimeout(() => resolve(null), GET_SESSION_TIMEOUT_MS);
    });
    const session = await Promise.race([
      supabase.auth.refreshSession().then((r) => r.data.session ?? null),
      timeout,
    ]);
    if (session) {
      setCachedSession(session);
      return session.access_token;
    }
  } catch {
    // fall through — refresh failed; the caller handles the null.
  }
  return null;
}


// ─── POSTS ───────────────────────────────────────────────────────────────────

// Helper: normalise the `author` object returned by Supabase embedded selects
// (profiles table uses `position` + `company`, not `headline`)
export function normaliseAuthor<T extends { headline?: string | null; position?: string | null; company?: string | null } | null | undefined>(author: T): T {
  if (!author) return author;
  const headline =
    author.headline ??
    ([author.position, author.company].filter(Boolean).join(" · ") || null);
  return { ...author, headline };
}

// Common embedded author select string (uses real column names)
export const AUTHOR_SELECT = "id, full_name, username, avatar_url, position, company, plan, is_shadowbanned";

/** Returns profile IDs where is_shadowbanned=true, excluding excludeUserId (so the user still sees their own posts). */
export async function fetchShadowbannedIds(excludeUserId?: string): Promise<string[]> {
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("is_shadowbanned", true);
  return (data ?? [])
    .map((p: { id: string }) => p.id)
    .filter((id) => id !== excludeUserId);
}
export const COMMENT_AUTHOR_SELECT = "id, full_name, avatar_url, position, company";

export function normalizePollIndices(userVotes: Record<string, number | number[]> | undefined, userId: string): number[] {
  const v = userVotes?.[userId];
  if (v == null) return [];
  if (Array.isArray(v)) return v;
  return [v];
}

// Base post select WITHOUT the broken profiles FK join (posts.user_id → auth.users, not profiles)
export const POST_SELECT_BASE = `id, user_id, company_page_id, content, image_url, image_urls, video_url, pdf_url, pdf_name,
  likes_count, comments_count, shares_count, view_count, location, hashtags, poll, created_at, is_pinned`;
export const COMMENT_SELECT_BASE = `id, post_id, parent_comment_id, user_id, company_page_id, content, created_at, likes_count`;

// Fetch profiles by IDs (workaround: avoids broken FK join posts→auth.users)
export async function fetchProfilesForIds(userIds: string[]): Promise<Map<string, ProfileLite>> {
  if (userIds.length === 0) return new Map();
  const { data } = await supabase.from("profiles").select(AUTHOR_SELECT).in("id", userIds);
  return new Map((data ?? []).map((p: ProfileLite) => [p.id, p]));
}
export async function fetchCommentProfilesForIds(userIds: string[]): Promise<Map<string, CommentProfileLite>> {
  if (userIds.length === 0) return new Map();
  const { data } = await supabase.from("profiles").select(COMMENT_AUTHOR_SELECT).in("id", userIds);
  return new Map((data ?? []).map((p: CommentProfileLite) => [p.id, p]));
}
export async function fetchCompanyPagesForIds(companyIds: string[]): Promise<Map<string, CompanyPageLite>> {
  if (companyIds.length === 0) return new Map();
  const { data } = await supabase.from("company_pages").select("id, owner_id, name, avatar_url, industry").in("id", companyIds);
  return new Map((data ?? []).map((c: CompanyPageLite) => [c.id, c]));
}
export async function attachAuthorsToPosts<T extends { user_id: string; company_page_id?: string | null }>(
  rawPosts: T[],
  profileMap: Map<string, ProfileLite>,
  companyMap: Map<string, CompanyPageLite>,
): Promise<(T & { author: ProfileLite | undefined; company_page: CompanyPageLite | null })[]> {
  return rawPosts.map((p) => ({
    ...p,
    author: normaliseAuthor(profileMap.get(p.user_id)),
    company_page: p.company_page_id ? (companyMap.get(p.company_page_id) ?? null) : null,
  }));
}


export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isValidUUID = (s: string) => UUID_REGEX.test(s);
