---
name: iOS feed renders empty (removeClippedSubviews + silent-empty fetch)
description: Why the mobile feed FlatList can show blank/empty ONLY on iOS while Android/web work, and the two-layer fix.
---

# iOS-only empty feed

Two independent, durable causes can each leave the feed screen empty on iOS while
Android and web work with the identical data path. Ship fixes for BOTH together —
each iOS build costs a multi-day EAS + TestFlight cycle, so defensive breadth beats
a single guess.

## Cause 1 — `removeClippedSubviews` on Fabric/New-Architecture iOS (render layer)
`removeClippedSubviews={true}` on a FlatList with dynamic-height rows and a TALL
`ListHeaderComponent` (rows start below the fold) leaves those rows unmounted/blank
on iOS's Fabric view-clipping implementation. RN core itself defaults this prop to
Android-only in VirtualizedList precisely because the iOS path is unsafe.

**Why:** app runs `newArchEnabled: true`. "Android works with the same prop" is
EXPECTED, not exculpatory — the iOS native impl differs.
**How to apply:** keep it `Platform.OS === "android"` (never `!== "web"`). Symptom
of this cause: header visible, posts area blank, NO empty-state text (list thinks it
has content).

## Cause 2 — silent-empty fetch with no retry (data layer)
`fetchFeedPosts` returns `[]` (no throw) on no-token / 401 / empty-raw. `loadPosts`
deps are only `[user?.id, activeCompany?.id]`, so it does NOT re-run when the access
token later arrives → the feed stays empty until a manual refresh.

**Why:** on a slow iOS boot the first `loadPosts` can run before the cached session
token is seeded, or with a stale JWT (401).
**How to apply:** (a) in `fetchFeedPosts`, force one timeout-guarded
`refreshAccessToken()` when no token, and refresh+retry once on `res.status===401`;
(b) in `loadPosts`, one-shot delayed retry (ref-guarded) when the first load returns
0 posts. Symptom of this cause: the "Nenhuma publicação" empty-state TEXT is visible.

## Triaging which one WITHOUT a build
- Empty-state text shown → Cause 2 (empty fetch).
- Blank area, no text, header present → Cause 1 (blank render).
- Red offline banner / connection error on pull-to-refresh → network path.
Temporary `[FEED-DIAG ios]` telemetry (piggybacks the `js_error` crash-report enum,
iOS + offset 0 only) reports `token/status/raw/mapped` to distinguish these from the
next TestFlight build. Remove it once the root cause is confirmed.
