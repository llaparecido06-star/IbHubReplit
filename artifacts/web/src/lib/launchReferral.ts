const KEY = "ibhub_launch_referral";
const TTL = 30 * 24 * 60 * 60 * 1000;
/** Explicit links replace the previous link, but never erase registration origin.
 * This is marketing attribution, not identity or authorization.
 */
export function readLaunchReferral(storage: Storage, search = "", now = Date.now()): string | undefined {
  try {
    const requested = new URLSearchParams(search).get("ref");
    if (requested && /^[a-z0-9][a-z0-9-]{2,63}$/i.test(requested)) {
      const code = requested.toLowerCase();
      storage.setItem(KEY, JSON.stringify({ code, at: now }));
      return code;
    }
    const saved = JSON.parse(storage.getItem(KEY) ?? "null");
    if (saved && /^[a-z0-9][a-z0-9-]{2,63}$/.test(saved.code) && Number.isFinite(saved.at)
      && now >= saved.at && now - saved.at <= TTL) return saved.code;
    storage.removeItem(KEY);
  } catch { /* Storage may be disabled; the current link still works. */
    const code = new URLSearchParams(search).get("ref")?.toLowerCase();
    if (code && /^[a-z0-9][a-z0-9-]{2,63}$/.test(code)) return code;
  }
  return undefined;
}
