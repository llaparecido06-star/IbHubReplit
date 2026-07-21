---
name: Foreground refresh race condition — overnight empty feed
description: iOS background→foreground with expired JWT caused empty feed/market all night; coordination rules for tokens, foreground refresh, and cache wiping.
---

# Foreground Refresh Race — Overnight Empty Feed

## Rule 1 — Coordinate the foreground refresh
When AuthContext fires `supabase.auth.refreshSession()` in the AppState foreground handler, it **must** register the promise with `setForegroundRefreshPromise()` BEFORE awaiting it, and `getSessionSafe()` must `await waitForForegroundRefresh()` before falling through to the slow `getSession()` path.

**Why:** AppState "active" fires to ALL listeners simultaneously. The refresh is async — screen handlers run in parallel and call `getSessionSafe()`, whose underlying `getSession()` waits on the auth lock held by the in-flight `refreshSession()`. On slow networks the timeout fires first → null session → feed/market return [] → blank tabs all night. Cold start is unaffected (`init()` runs sequentially).

**How to apply:** `_session.ts` is the coordination point (no circular deps). The wait must be BOUNDED (Promise.race with ~10 s ceiling) — AuthContext awaits `refreshSession()` with no timeout, so a network black hole would otherwise block every API call behind it indefinitely.

## Rule 2 — Never prefer a caller-supplied token over the coordinated session
API fetchers must resolve the token as `getSessionSafe() ?? callerToken`, never `callerToken ?? getSessionSafe()`.

**Why:** the caller token comes from React state and can be HOURS expired after backgrounding — sending it guarantees 401 at night. The old deadlock reason for preferring the caller token no longer applies: `getSessionSafe()` is hang-proof (in-memory fast path seeded synchronously by onAuthStateChange, bounded foreground wait, timeout worst case).

## Rule 3 — 401-retry must pass the failed token to refreshAccessToken
`refreshAccessToken(failedToken)` waits for the foreground refresh, then short-circuits to the cached fresh token — but must skip that short-circuit when the cached token EQUALS the token that just 401'd (clock skew / server-side revocation / key rotation), forcing a real `refreshSession()`.

## Rule 4 — Never wipe cache/posts on a transient empty fetch
A pull-to-refresh (or any load) that returns `[]` from a global feed almost always means transient auth/network failure, not a genuinely empty feed. Do NOT clear AsyncStorage cache or on-screen posts — that converts a transient failure into a persistent "Nenhuma publicação ainda" state. Keep what is displayed; let the next successful load overwrite.

## Symptoms
- Feed/market empty every night, recovers on cold start in the morning
- No server errors; 401s only from the stale caller token path
- Direct-Supabase widgets (people suggestions) still load — only API-server tabs go blank
