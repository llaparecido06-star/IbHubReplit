/**
 * crashReporter.ts
 *
 * Crash reporting for the ibhub mobile app via our own API (/api/crash-reports → Supabase).
 *   ✅ React render errors with component stack
 *   ✅ Fatal/non-fatal JS exceptions
 *   ❌ Native startup crashes (JS never runs, so can't send)
 */

import { Platform } from "react-native";
import Constants from "expo-constants";
import { API_URL } from "@/constants/backendConfig";

const API_BASE = API_URL;

// ─── Types ───────────────────────────────────────────────────────────────────

export type CrashType = "js_error" | "render_error" | "unhandled_rejection";

interface CrashPayload {
  type: CrashType;
  message?: string;
  stack?: string;
  component_stack?: string;
}

// ─── Crash reporter ──────────────────────────────────────────────────────────

/**
 * Report an error to our own API server.
 * Always fails silently — must never throw or cause a secondary crash.
 */
export async function reportCrash(payload: CrashPayload): Promise<void> {
  if (!API_BASE) return;
  try {
    const deviceInfo: Record<string, unknown> = {
      platform: Platform.OS,
      platformVersion: String(Platform.Version),
      deviceName: Constants.deviceName ?? undefined,
      isDevice: Constants.isDevice,
    };

    await fetch(`${API_BASE}/crash-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        device_info: deviceInfo,
        app_version: Constants.expoConfig?.version ?? "unknown",
        build_version:
          Constants.expoConfig?.ios?.buildNumber ??
          String(Constants.expoConfig?.android?.versionCode ?? "unknown"),
      }),
    });
  } catch {
    // Intentionally swallowed — crash reporter must never throw.
  }
}

// ─── Global JS error handler ─────────────────────────────────────────────────

/**
 * Installs a global React Native error handler via ErrorUtils.
 * Call once at module load (top of _layout.tsx) before any provider renders.
 * Preserves and chains the original handler so dev red-screen still works.
 */
export function installGlobalErrorHandler(): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ErrorUtils = (globalThis as any).ErrorUtils;
  if (!ErrorUtils) return;

  const originalHandler = ErrorUtils.getGlobalHandler?.() as
    | ((error: Error, isFatal?: boolean) => void)
    | undefined;

  ErrorUtils.setGlobalHandler?.((error: unknown, isFatal?: boolean) => {
    const err = error instanceof Error ? error : new Error(String(error));
    reportCrash({
      type: "js_error",
      message: `[${isFatal ? "FATAL" : "non-fatal"}] ${err.message}`,
      stack: err.stack,
    });
    originalHandler?.(err, isFatal);
  });
}
