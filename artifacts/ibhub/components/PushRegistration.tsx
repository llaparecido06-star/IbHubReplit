import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import { supabase, useAuth } from "@/context/AuthContext";
import * as Notifications from "@/utils/safeNotifications";
import { registerDevicePush } from "@/lib/devicePushRegistration";

/** Session-wide registration, not tied to visiting the Home or a conversation. */
export function PushRegistration() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user?.id || Platform.OS === "web") return;
    const userId = user.id;
    let stopped = false;
    let busy = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const eas = Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined;
    const projectId = Constants.easConfig?.projectId ?? eas?.projectId;

    async function run(mayAsk: boolean) {
      if (stopped || busy || AppState.currentState !== "active") return;
      busy = true;
      const controller = new AbortController();
      try {
        await registerDevicePush({
          channel: () => withDeadline(Notifications.ensureDefaultChannelAsync()),
          permission: () => withDeadline(Notifications.getPermissionsAsync()),
          requestPermission: () => withDeadline(Notifications.requestPermissionsAsync(), 60_000),
          token: () => withDeadline(Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)),
          save: async token => {
            if (stopped || controller.signal.aborted) throw new Error("Registration cancelled");
            const deadline = setTimeout(() => controller.abort(), 10_000);
            try {
              const { error } = await supabase.from("push_tokens").upsert(
                {
                  user_id: userId, token, updated_at: new Date().toISOString(),
                  expo_project_id: projectId ?? null,
                  platform: Platform.OS,
                  app_version: Constants.expoConfig?.version ?? null,
                  // These values come from the binary, not an OTA manifest.
                  native_build_version: Platform.OS === "ios"
                    ? Constants.platform?.ios?.buildNumber ?? null
                    : Constants.platform?.android?.versionCode?.toString() ?? null,
                },
                { onConflict: "user_id,token" },
              ).abortSignal(controller.signal);
              if (error) throw error;
            } finally { clearTimeout(deadline); }
          },
        }, mayAsk);
        attempts = 0;
      } catch {
        console.warn("[Push] Registration unavailable; retrying while active (no token logged)");
        if (!stopped && attempts < 3) {
          retry = setTimeout(() => void run(false), [5_000, 30_000, 120_000][attempts++]);
        }
      } finally {
        busy = false;
      }
    }
    const initial = setTimeout(() => void run(true), 2_000);
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") {
        attempts = 0;
        // Also catches permission changes made in the system settings.
        void run(false);
      }
    });
    return () => {
      stopped = true;
      clearTimeout(initial);
      if (retry) clearTimeout(retry);
      listener.remove();
    };
  }, [user?.id]);
  return null;
}

function withDeadline<T>(promise: Promise<T>, timeoutMs = 12_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Push registration timeout")), timeoutMs);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
