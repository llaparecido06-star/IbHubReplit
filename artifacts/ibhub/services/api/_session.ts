import type { Session } from "@supabase/supabase-js";

// In-memory snapshot of the latest known Supabase session. Kept up to date by
// AuthContext (init flow + onAuthStateChange). Used as a fallback when
// supabase.auth.getSession() stalls — a known React Native deadlock where an
// in-flight token refresh holds the auth lock and getSession() never resolves,
// freezing any screen that awaits it before an API call. This module has no
// imports of its own (besides a type) so it stays a dependency-cycle-free leaf.

let cachedSession: Session | null = null;

export function setCachedSession(session: Session | null): void {
  cachedSession = session;
}

export function getCachedSession(): Session | null {
  return cachedSession;
}

// ─── Foreground Refresh Coordination ─────────────────────────────────────────
//
// When the app returns from background with an expired JWT, AuthContext fires a
// proactive supabase.auth.refreshSession() from its AppState handler. Because
// that call is async it YIELDS execution — screen-level AppState handlers run
// concurrently and call getSessionSafe() before the refresh completes. If the
// refresh takes longer than the getSessionSafe() timeout (8 s), the session
// appears null and every API call returns []. The user sees empty tabs all night.
//
// The fix: AuthContext registers the in-flight refresh promise here so
// getSessionSafe() can wait for it before racing getSession() against the
// timeout. Once the refresh resolves the cachedSession is populated and
// getSessionSafe() takes the fast path on the re-check.

let foregroundRefreshPromise: Promise<void> | null = null;

/**
 * Called by AuthContext at the START of a foreground token refresh.
 * Stores the promise so getSessionSafe() can await it.
 */
export function setForegroundRefreshPromise(p: Promise<void>): void {
  foregroundRefreshPromise = p;
  void p.finally(() => { foregroundRefreshPromise = null; });
}

// Upper bound on how long callers will block waiting for the foreground
// refresh. AuthContext awaits supabase.auth.refreshSession() with no timeout
// of its own, so on a network black hole the promise could stay pending far
// longer than any per-request ceiling — and every getSessionSafe() /
// refreshAccessToken() caller would block behind it. The race below guarantees
// callers unblock within this window regardless of the refresh outcome.
const FOREGROUND_REFRESH_WAIT_CEILING_MS = 10_000;

/**
 * Waits for the in-flight foreground refresh (if any), bounded by a ceiling so
 * a stalled refreshSession() can never block API calls indefinitely. Resolves
 * immediately when no refresh is active. getSessionSafe() awaits this before
 * falling through to the slow supabase.auth.getSession() path.
 */
export function waitForForegroundRefresh(): Promise<void> {
  if (!foregroundRefreshPromise) return Promise.resolve();
  return Promise.race([
    foregroundRefreshPromise,
    new Promise<void>((resolve) => setTimeout(resolve, FOREGROUND_REFRESH_WAIT_CEILING_MS)),
  ]);
}
