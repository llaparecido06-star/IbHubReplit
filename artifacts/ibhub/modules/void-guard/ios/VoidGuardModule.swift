import ExpoModulesCore

// Minimal Expo module. Its PRIMARY job is to be registered by Expo autolinking so
// this pod (VoidGuard) is compiled and linked into the app — the actual guard is
// installed in ObjC `+load` (see VoidGuard.m), which runs at image load, before
// `main()` and before any TurboModule call.
//
// It ALSO exposes two synchronous JS functions used by the boot-diagnostics
// prelude to retrieve NSException suppressions that VoidGuard.m persisted to
// NSUserDefaults on a prior boot (so they can be uploaded even if the native
// POST failed while offline). TEMPORARY diagnostic API — remove with the rest of
// the boot instrumentation once the culprit module is fixed.
public class VoidGuardModule: Module {
  private static let reportsKey = "IBVoidGuardReports"

  // Must match the checkpoint file path written by IBBootCheckpoint (VoidGuard.m)
  // and BootCheckpointSubscriber.swift — plain NSTemporaryDirectory(), no XPC.
  private static var checkpointFilePath: String {
    NSTemporaryDirectory().appending("ibhub_boot_checkpoints.log")
  }

  public func definition() -> ModuleDefinition {
    Name("VoidGuard")

    // Returns a JSON array string of persisted native crash reports (each element
    // is itself a JSON object string written by VoidGuard.m).
    Function("getSuppressedReports") { () -> String in
      let arr = UserDefaults.standard.stringArray(forKey: VoidGuardModule.reportsKey) ?? []
      return "[" + arr.joined(separator: ",") + "]"
    }

    Function("clearSuppressedReports") { () -> Void in
      UserDefaults.standard.removeObject(forKey: VoidGuardModule.reportsKey)
    }

    // TEMPORARY (boot-freeze investigation): raw text content of the native,
    // network-free boot-checkpoint log (see IBBootCheckpoint in VoidGuard.h).
    // Only ever readable if JS actually got to run on SOME boot — on a prior
    // launch that still froze before JS, but where this later launch made it
    // further and can pick up the leftover file.
    Function("getBootCheckpoints") { () -> String in
      (try? String(contentsOfFile: VoidGuardModule.checkpointFilePath, encoding: .utf8)) ?? ""
    }

    Function("clearBootCheckpoints") { () -> Void in
      try? FileManager.default.removeItem(atPath: VoidGuardModule.checkpointFilePath)
    }
  }
}
