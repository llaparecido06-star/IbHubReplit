---
name: iOS early-boot checkpoint technique + early-network hang risk
description: How to get native signal from an iOS app that hangs before JS ever runs, and why doing any live network/XPC call from very-early native code is itself a hang risk.
---

## The problem

A pre-JS iOS native hang (device stuck on the launch screen/cached background
color forever, no crash, no OS kill, JS never starts) has almost no
observability: no crash report, no MetricKit hang (can take 24-48h), no device
console without a Mac. A JS-side error handler cannot help — JS never runs.

## Technique: native, network-free checkpoints

Add lightweight checkpoint markers at multiple native lifecycle points using
ONLY POSIX file I/O (`fopen`/`fwrite`/`fclose` to a file in
`NSTemporaryDirectory()`) — never `NSUserDefaults` (XPC to `cfprefsd`) and
never `NSURLSession`/networking, since both can call out to a system daemon
that may not be able to reply before the app's own run loop is spinning.

Good checkpoint locations, ordered by how early they run:
1. Inside a suspect native module's own `+load` (start and end) — cheapest way
   to test "does this specific native code's earliest entry point even run,
   and does its own setup work complete without hanging".
2. `ExpoAppDelegateSubscriber.subscriberDidRegister()` — per Expo's own doc
   comment, fires "before any other UIApplicationDelegate function". Register
   via `expo-module.config.json`'s `apple.appDelegateSubscribers`, NOT by
   text-patching the generated `AppDelegate.swift` (that file's exact contents
   vary by Expo SDK/template version and a brittle string-match patch can
   silently fail to apply, or corrupt the file).
3. `ExpoAppDelegateSubscriber.application(_:didFinishLaunchingWithOptions:)`
   and `.applicationDidBecomeActive(_:)` — later, safer lifecycle points.

Read the checkpoint file later from JS via a small Expo Module function (once
JS confirmed running, even on a LATER boot after prior boots kept freezing —
the file persists across launches until explicitly cleared).

**Why:** this was needed because App Store Connect showed zero crashes/hangs,
there was no Mac for device console logs, and a JS-side "color sentinel" could
only prove JS never ran at all — it gave no information about how far native
startup itself got.

**How to apply:** whenever debugging a total, silent, pre-JS-runtime iOS boot
freeze with no other signal available.

## Risk to also check: your OWN diagnostics can be the hang

If existing native crash-reporting/diagnostic code (e.g. a swizzle installed
at `+load` to suppress an unrelated exception) reacts to ANY exception by
firing a live `NSURLSession` call, and that swizzle is process-wide (not
scoped to one specific call site), then ANY unrelated framework throwing
through the swizzled entry point — at ANY time, including during very early
native startup before the run loop spins — can trigger that live network call
from an unsafe moment and hang the whole process forever with zero signal.

**Why:** `NSURLSession`/XPC-based calls issued before the run loop is
guaranteed to be spinning can block indefinitely waiting for a reply that
never gets delivered.

**How to apply:** any native diagnostic/crash-reporting code that reacts to
exceptions or errors from a broad, non-call-site-scoped interception point
(e.g. a runtime swizzle) should NEVER fire a live network request from inside
that reaction path. Persist to disk only (still avoid `NSUserDefaults` if the
reaction could plausibly happen very early) and let a JS-side prelude do the
actual upload once JS is confirmed running.
