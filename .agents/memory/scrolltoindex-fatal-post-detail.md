---
name: scrollToIndex fatal crash in post detail
description: Off-by-one bug in post/[id].tsx caused nightly fatal crash — app blank all night, recovers on morning cold start.
---

# scrollToIndex Fatal Crash — post/[id].tsx

## The Rule
In `post/[id].tsx`, when scrolling to a highlighted comment use `idx` (the comment's position in `flatItems`), **not** `idx + 1`. The post header is rendered via `ListHeaderComponent` and is NOT counted in the FlatList data indices.

Also: the overnight "empty feed" root cause is a separate race condition in getSessionSafe() — see foreground-refresh-race.md.

**Why:** `data={flatItems}` contains comments only. `ListHeaderComponent` renders the post itself outside the data array. Using `idx + 1` shifts the index by 1, causing an out-of-bounds crash whenever the highlighted comment is at `flatItems[0]` (only one comment loaded).

**How to apply:** Any future `scrollToIndex` call in `post/[id].tsx` must use the raw `flatItems` index, not offset by 1. Always wrap in `try-catch` inside `setTimeout` callbacks since ErrorUtils receives them as `isFatal = true` (no React error boundary covers async callbacks).

## Crash Signature
```
[FATAL] scrollToIndex out of range: requested index 1 is out of 0 to 0
```
- `isFatal = true` → `ErrorUtils` global handler fires → app crashes/blank screen
- Nightly pattern: user taps push notification for a comment at night → opens post detail → 1 comment loaded → crash → blank all night → cold start in morning recovers

## Fix Applied
```js
// Before (buggy):
listRef.current?.scrollToIndex({ index: idx + 1, animated: true });

// After (correct):
try {
  listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.3 });
} catch {
  listRef.current?.scrollToOffset({ offset: idx * 80, animated: true });
}
```
Also improved `onScrollToIndexFailed={() => {}}` (empty, swallowed errors) to use `averageItemLength` offset fallback.
