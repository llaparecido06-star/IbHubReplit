/**
 * UTM attribution helpers for campaign tracking.
 *
 * Flow:
 *  1. User clicks a campaign link (e.g. instagram story) that includes UTM params.
 *  2. captureUtm() fires on app boot, stores the params in localStorage for 30 days,
 *     and fires a single visit-log to the API (deduplicated per session).
 *  3. At sign-up, getStoredUtm() reads the params and includes them in the profile upsert.
 *  4. clearStoredUtm() removes them after a successful registration.
 *
 * Only stores data when at least one of utm_source / utm_medium / utm_campaign is present.
 */

const UTM_KEY      = "ibhub_utm";
const SESSION_KEY  = "ibhub_utm_sid";
const UTM_TTL_MS   = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface StoredUtm {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  ref_page?: string;
  captured_at: number;
}

/** Returns a stable session ID for this browser tab (sessionStorage, not localStorage). */
function getSessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return Math.random().toString(36).slice(2);
  }
}

/** Fire-and-forget visit log to the API server. Never throws. */
function logVisit(utm: StoredUtm): void {
  try {
    const apiBase = import.meta.env.BASE_URL ?? "/";
    const url = `${apiBase}api/analytics/visit`.replace(/\/\//g, "/");
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        utm_source:   utm.source   ?? null,
        utm_medium:   utm.medium   ?? null,
        utm_campaign: utm.campaign ?? null,
        utm_term:     utm.term     ?? null,
        utm_content:  utm.content  ?? null,
        ref_page:     utm.ref_page ?? null,
        session_id:   getSessionId(),
      }),
      // keepalive ensures the request completes even if the user navigates away.
      keepalive: true,
    }).catch(() => { /* best-effort */ });
  } catch {
    // Never block the user on an analytics failure.
  }
}

/** Read UTM params from the current URL and persist them in localStorage.
 *  Also logs one visit to the API (deduplicated by session). */
export function captureUtm(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const source   = params.get("utm_source")   ?? undefined;
    const medium   = params.get("utm_medium")   ?? undefined;
    const campaign = params.get("utm_campaign") ?? undefined;
    const term     = params.get("utm_term")     ?? undefined;
    const content  = params.get("utm_content")  ?? undefined;

    // Only write if at least one primary UTM param is present.
    if (!source && !medium && !campaign) return;

    const utm: StoredUtm = {
      source,
      medium,
      campaign,
      term,
      content,
      ref_page: window.location.pathname + window.location.search,
      captured_at: Date.now(),
    };
    localStorage.setItem(UTM_KEY, JSON.stringify(utm));

    // Log the visit (one per browser session, server deduplicates within 30 min)
    logVisit(utm);
  } catch {
    // localStorage unavailable (e.g. private mode restrictions) — silently ignore.
  }
}

/** Return the stored UTM data, or null if none or expired. */
export function getStoredUtm(): StoredUtm | null {
  try {
    const raw = localStorage.getItem(UTM_KEY);
    if (!raw) return null;
    const utm = JSON.parse(raw) as StoredUtm;
    if (Date.now() - utm.captured_at > UTM_TTL_MS) {
      localStorage.removeItem(UTM_KEY);
      return null;
    }
    return utm;
  } catch {
    return null;
  }
}

/** Remove stored UTM data after a successful sign-up. */
export function clearStoredUtm(): void {
  try {
    localStorage.removeItem(UTM_KEY);
  } catch {
    // ignore
  }
}
