import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { API_URL } from "@/constants/backendConfig";
import { getCachedSession } from "@/services/api/_session";
import { getSessionSafe } from "@/services/api/_shared";

const sessionMonth = new Date().toISOString().slice(0, 7);
const SESSION_ID_KEY = `@ibhub/analytics_session_id_${sessionMonth}`;
const REQUEST_TIMEOUT_MS = 2_500;

export interface PageViewPayload {
  path: string;
  platform: "ios" | "android";
  sessionId: string;
  appVersion?: string;
}

let sessionIdPromise: Promise<string> | null = null;

function createAnonymousId(): string {
  // Deliberately avoid uuid/crypto: this works in Expo Go and native Hermes.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 13)}`;
}

async function getSessionId(): Promise<string> {
  if (!sessionIdPromise) {
    sessionIdPromise = (async () => {
      try {
        const existing = await AsyncStorage.getItem(SESSION_ID_KEY);
        if (existing) return existing;
        const created = createAnonymousId();
        await AsyncStorage.setItem(SESSION_ID_KEY, created);
        return created;
      } catch {
        // Tracking must remain best-effort even when storage is unavailable.
        return createAnonymousId();
      }
    })();
  }
  return sessionIdPromise;
}

const DYNAMIC_PARENT_SEGMENTS = new Set([
  "chat",
  "group-chat",
  "group-settings",
  "story",
  "post",
  "profile",
  "artigo",
  "artigo/editar",
  "event",
  "job",
  "opportunity",
]);

function looksLikeDynamicId(segment: string): boolean {
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment) ||
    /^\d+$/.test(segment) ||
    /^[0-9a-f]{16,}$/i.test(segment)
  );
}

/**
 * Produces a stable pattern from Expo Router segments. Group segments are
 * intentionally retained, since /(tabs)/settings and /(auth)/settings are
 * different screens even though their URL pathname can look alike.
 */
export function normalizeRoutePattern(pathname: string, segments?: readonly string[]): string {
  const cleanPath = pathname.split("?")[0].split("#")[0];
  const source = segments?.length ? segments : cleanPath.split("/").filter(Boolean);
  const result: string[] = [];

  source.forEach((segment, index) => {
    const previous = result[result.length - 1];
    const parentPath = result.filter((part) => !part.startsWith("(")).join("/");
    const isDynamic =
      looksLikeDynamicId(segment) ||
      DYNAMIC_PARENT_SEGMENTS.has(parentPath) ||
      (index > 0 && looksLikeDynamicId(source[index - 1] ?? ""));
    result.push(isDynamic ? ":id" : segment);
  });

  return `/${result.join("/")}`;
}

async function getOptionalBearerToken(): Promise<string | undefined> {
  const cached = getCachedSession()?.access_token;
  if (cached) return cached;
  try {
    const sessionResult = await Promise.race([
      getSessionSafe(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
    ]);
    return sessionResult && "data" in sessionResult
      ? sessionResult.data.session?.access_token
      : undefined;
  } catch {
    return undefined;
  }
}

/** Sends one screen view without ever delaying navigation or app startup. */
export async function trackPageView(
  pathname: string,
  segments?: readonly string[],
): Promise<void> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  const path = pathname.split("?")[0].split("#")[0];
  if (!path || !API_URL) return;

  try {
    const [sessionId, token] = await Promise.all([
      getSessionId(),
      getOptionalBearerToken(),
    ]);
    const payload: PageViewPayload = {
      path,
      platform: Platform.OS,
      sessionId,
    };
    const appVersion = Constants.expoConfig?.version;
    if (appVersion) payload.appVersion = appVersion;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      await fetch(`${API_URL}/analytics/page-view`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Analytics is intentionally non-critical and must never affect navigation.
  }
}