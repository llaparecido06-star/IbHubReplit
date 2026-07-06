import ExpoModulesCore

// TEMPORARY boot diagnostics — part of the 2026-07-06 iOS boot-freeze
// investigation. See VoidGuard.m for the network-free checkpoint mechanism.
//
// `IBBootCheckpoint` (ObjC, VoidGuard.h) marks the two earliest native points
// we can reach (VoidGuard's own `+load`). This class uses Expo's supported
// `ExpoAppDelegateSubscriber` extension mechanism — NOT a hand-patched
// AppDelegate.swift, which would be brittle across Expo template versions —
// to mark three LATER native lifecycle points, without knowing or touching
// the generated AppDelegate source:
//
//   3_subscriber_registered      — `subscriberDidRegister()` fires "just
//                                   before the main code of the app, thus
//                                   even before any other UIApplicationDelegate
//                                   function" (per ExpoAppDelegateSubscriber's
//                                   own doc comment). If this never appears but
//                                   1/2 do, the hang is somewhere between
//                                   VoidGuard's `+load` and Expo's own
//                                   subscriber registration (e.g. another
//                                   pod's `+load`, or dyld/main() overhead).
//   4_did_finish_launching       — fires once the app's own (Expo-generated)
//                                   AppDelegate.application(didFinishLaunching:)
//                                   has called through to `super`, which is
//                                   what dispatches to subscribers. If 3
//                                   appears but 4 doesn't, something in the
//                                   subscriber chain itself (ours or another
//                                   module's) is hanging.
//   5_did_become_active          — fires once UIKit considers the app
//                                   foregrounded/active. If this appears yet
//                                   the screen is still frozen, the native
//                                   launch sequence completed fine and the
//                                   freeze is inside RN/Hermes JS bootstrap.
//
// Remove this file (and its `appDelegateSubscribers` entry in
// expo-module.config.json) once the boot freeze is diagnosed and fixed.
public class BootCheckpointSubscriber: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    IBBootCheckpoint("3_subscriber_registered")
  }

  #if os(iOS) || os(tvOS)
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    IBBootCheckpoint("4_did_finish_launching")
    return true
  }

  public func applicationDidBecomeActive(_ application: UIApplication) {
    IBBootCheckpoint("5_did_become_active")
  }
  #endif
}
