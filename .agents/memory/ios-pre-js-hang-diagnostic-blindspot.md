---
name: JS-based diagnostics are blind to pre-JS native iOS hangs
description: Any crash/error reporting implemented in JS (global error handler, HTTP POST on boot, reading a native module's persisted report buffer) cannot fire if the freeze/crash happens before the JS runtime ever starts — a background-color sentinel is needed to even detect this class of failure, and only native OS-level logs can diagnose it further.
---

On iOS, a frozen splash/boot screen with **zero rows in your own crash-reporting
table** does not mean "nothing crashed" — it can also mean the failure happens
so early that no JS ever ran to report it. Every JS-side diagnostic (global
`ErrorUtils` handler, an HTTP POST in your entry file, even reading back a
native module's "suppressed exceptions" buffer via `requireOptionalNativeModule`)
requires the JS runtime to have started executing. A native-level hang or
deadlock during `application(_:didFinishLaunchingWithOptions:)`, a native
module's `+load`, or a Pod's static initializer — before the JS bridge/runtime
is even created — produces **no signal whatsoever** through any of those paths.

**How to tell which case you're in (cheap, no Mac needed):** have the JS boot
prelude (the very first line of the entry file, before any other import)
repaint the native root view's background color to a distinct sentinel color
(e.g. via `expo-system-ui`'s `setBackgroundColorAsync`) as its very first
action. Then:
- Screen stays on the OLD/cached color (e.g. a dark navy from a much earlier
  build, persisted by the OS independent of the current `app.json`) → JS never
  ran. The bug is 100% native, pre-JS-runtime. Any JS-based crash reporting,
  TurboModule exception guards, or React-level error boundaries are structurally
  incapable of catching or reporting this.
- Screen flips to the NEW sentinel color → JS started and got at least to the
  prelude; the failure is somewhere later (module graph evaluation, React
  commit, or a JS-triggered native call).

**Why:** without this test, "same freeze, no crash report" looks identical
whether the fix landed (and just doesn't cover this failure mode) or the fix
never had a chance to run at all — wasting debugging cycles inside JS/TurboModule
code that structurally cannot be the culprit for a pre-JS freeze.

**How to apply:** once a pre-JS native hang is confirmed, JS-side instrumentation
cannot help further — pivot to OS-level visibility: Xcode's Devices and
Simulators → "View Device Logs" (needs a Mac + the physical device connected
at least once), or App Store Connect → Xcode Organizer / TestFlight → Crashes
& "Hangs" metrics (populates ~24-48h after TestFlight installs, no Mac needed
at collection time, but viewing still requires Xcode or the App Store Connect
web Metrics tab). Without one of these, further native debugging is
speculative — prioritize getting this data before proposing more native code
changes.
