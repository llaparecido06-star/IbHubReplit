---
name: iOS void-TurboModule startup crash (expo-notifications)
description: Why a native VOID method throwing at boot crashes iOS under New Arch, and how the notifications wrapper avoids it.
---

# iOS EXC_BAD_ACCESS at startup from a void native method that throws

**Symptom:** iOS-only. App opens, logo flashes, closes in <1s on every launch (even
pre-login). Crash log shows `EXC_BAD_ACCESS (SIGSEGV)` on a background libdispatch
queue running `ObjCTurboModule::performVoidMethodInvocation` →
`convertNSExceptionToJSError` → Hermes `setPropertyValue`, while the JS thread is
also inside Hermes.

**Rule:** Under the New Architecture, a **VOID** native TurboModule method that
throws an `NSException` crashes the app. RN's New-Arch error converter
(`convertNSExceptionToJSError`) mutates the Hermes runtime **from the background
queue the method ran on**, racing the JS thread (Hermes is single-threaded) →
heap corruption. A JS `try/catch` CANNOT catch this — the throw is native and
off the JS thread.

**Why:** `performVoidMethodInvocation` has no JS-side promise to reject, so its
exception handling reaches into Hermes off-thread. Promise/async methods
(`performPromiseMethodInvocation`) are SAFE — they reject on the JS thread.

**How to apply (expo-notifications specifically):**
- The void/crashing entrypoints are the event-emitter ones: `setNotificationHandler`,
  `addNotificationResponseReceivedListener`, `addNotificationReceivedListener`
  (all funnel into the native `addListener` void method).
- `setNotificationHandler` at MODULE LOAD is the deterministic every-launch trigger
  (it runs before login).
- Async methods (`getPermissionsAsync`, `requestPermissionsAsync`,
  `getExpoPushTokenAsync`, `getLastNotificationResponseAsync`,
  `scheduleNotificationAsync`, `cancelAllScheduledNotificationsAsync`) are safe.
- Mitigation that keeps Android intact: in the `safeNotifications` wrapper, (1)
  `require("expo-notifications")` LAZILY (never at module eval), (2) make the three
  void emitter methods no-op on iOS, (3) move any boot-time handler registration
  into a post-mount effect, (4) expose enum maps like `SchedulableTriggerInputTypes`
  via a lazy Proxy so `.DATE` resolves at schedule-time (runtime, safe) instead of
  forcing a module-load require. This keeps iOS permissions + local reminders
  working while only push display/tap is temporarily off.
- Re-enabling iOS push later: reintroduce ONE void call at a time per EAS build; if
  it still throws, capture the underlying NSException name/reason (patch RN's
  converter to log+abort) to learn WHY `addListener` throws before fixing it.

**Validation constraint:** This is native-only and cannot be reproduced in the dev
server / Expo Go — it only manifests in a production EAS build. Each test = a full
EAS/TestFlight build the USER must trigger (agent cannot build). Typecheck + clean
Metro bundle is the most that can be verified locally.

Related: `ios-new-arch-conflict.md` (other iOS New-Arch native crash history).

## Foreground messages without the unsafe emitter

Keep in-app message alerts independent of iOS notification event emitters: use
authenticated conversation reads, realtime plus a foreground-only polling fallback,
and a React Native banner. Use the async last-response API on resume for push taps.

**Why:** Re-enabling the disabled emitter merely to restore banners can reintroduce
the native boot crash. Server delivery, OS permission/credentials, and foreground
presentation are different failure domains; a passing mocked push test does not
prove receipt on an installed physical device.

**How to apply:** Preserve the native guard until a dedicated native-build validation
establishes that emitter registration is safe. Verify external delivery separately
on a physical device; never claim end-to-end push delivery from unit tests alone.

## Separate APNs configuration from foreground crash protection

Validate APNs credentials in the Expo project associated with the affected push
token, not merely the current workspace's configured project. Keep this check
separate from the iOS void-emitter guard and from Apple subscription verification.

**Why:** An Expo `InvalidCredentials` rejection can explicitly name missing APNs
credentials for the token's originating project. A functioning Apple purchase
integration or a valid JavaScript bundle does not establish push-delivery readiness.

**How to apply:** Follow the managed iOS publishing/credential flow for the relevant
project; do not substitute a subscription-signing key for APNs credentials. Verify
a controlled physical-device delivery before declaring push fixed.

## Confirmed iOS release workflow

The distributed iOS app is published using Replit's Publish button.

**Why:** The user explicitly confirmed this workflow. Missing Expo Launch session
metadata in the current workspace is not evidence that the app was never published.

**How to apply:** Use the managed publication's project/build information when
correlating installed binaries and push credentials. Do not redirect the user to
manual EAS publication or infer the origin from a different configured slug alone.
