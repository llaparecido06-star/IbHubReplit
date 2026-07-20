---
name: Foreground refresh race condition — overnight empty feed
description: iOS background→foreground with expired JWT caused empty feed/market all night; fix via setForegroundRefreshPromise coordination pattern.
---

# Foreground Refresh Race — Overnight Empty Feed

## The Rule
When AuthContext fires `supabase.auth.refreshSession()` in the AppState foreground handler, it **must** register the promise with `setForegroundRefreshPromise()` in `_session.ts` BEFORE awaiting it, and `getSessionSafe()` must `await waitForForegroundRefresh()` before falling through to the slow `getSession()` path.

**Why:** AppState "active" fires to ALL listeners simultaneously. The refresh is async — it yields, and screen AppState handlers run in parallel. They call `getSessionSafe()` before the refresh completes. `getSession()` waits for the auth lock held by the in-flight `refreshSession()`. On slow mobile networks the 8 s `getSessionSafe()` timeout fires before the lock releases → session = null → feed/market return [] → blank tabs all night. Cold start works fine because `init()` runs sequentially before any screen loads.

**How to apply:** 
- Any proactive `refreshSession()` call in AuthContext that could race with screen data fetches must use this pattern.
- `_session.ts` is the coordination point (no circular deps).
- `getSessionSafe()` re-checks `isSessionFresh()` after `waitForForegroundRefresh()` to take the fast path if the refresh succeeded.

## Symptoms
- Feed/market empty every night, recovers on cold start in the morning
- No server errors, no 401s in API logs during the affected period
- Crash reports may show `[FEED-DIAG ios] token=true status=200` alongside the empty-screen reports (the race is timing-dependent)

## Files Changed
- `services/api/_session.ts` — added `setForegroundRefreshPromise` / `waitForForegroundRefresh`
- `context/AuthContext.tsx` — registers promise before awaiting refresh in `handleAppState`
- `services/api/_shared.ts` — `getSessionSafe()` awaits `waitForForegroundRefresh()` + re-checks fast path
