import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  brtDateKey, isCampaignActive, isEligible, markShown, readLastShown,
  msUntilNextBrtMidnight, msUntilNextBoundary, KeyValueStore, acknowledgeVisible, storageKey,
  CAMPAIGN_AUDIENCE_ID, canPresentEventInvite,
} from "../lib/eventInvite/core";
import { getInviteCopy, INVITE_COPY } from "../lib/eventInvite/copy";

const t = (s: string) => Date.parse(s);
const memStore = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: async k => data.get(k) ?? null, setItem: async (k, v) => { data.set(k, v); } };
};
const broken: KeyValueStore = {
  getItem: async () => { throw new Error("x"); },
  setItem: async () => { throw new Error("x"); },
};

describe("acknowledging actual presentation", () => {
  afterEach(() => vi.useRealTimers());

  it("does not consume the daily display if focus/loading interrupts presentation", async () => {
    vi.useFakeTimers();
    const store = memStore();
    const memory = new Map<string, string>();
    const now = () => t("2026-10-23T12:00:00-03:00");
    const cancel = acknowledgeVisible(store, memory, "user-a", now);
    await vi.advanceTimersByTimeAsync(500);
    cancel();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await readLastShown(store, memory, "user-a")).toBeNull();
    expect(isEligible(now(), null)).toBe(true);
  });

  it("records sustained visibility and blocks a repeat on the same day", async () => {
    vi.useFakeTimers();
    const store = memStore();
    const memory = new Map<string, string>();
    const now = () => t("2026-10-23T12:00:00-03:00");
    acknowledgeVisible(store, memory, "user-a", now);
    await vi.advanceTimersByTimeAsync(1000);
    expect(isEligible(now(), await readLastShown(store, memory, "user-a"))).toBe(false);
    expect(isEligible(now(), await readLastShown(store, memory, "user-b"))).toBe(true);
  });

  it("ignores the legacy premature marker and does not acknowledge after expiry", async () => {
    vi.useFakeTimers();
    const store = memStore();
    const memory = new Map<string, string>();
    store.data.set("ibhub:event-invite:ofuturodomercado-2026-10-28:user-a", "2026-10-23");
    expect(await readLastShown(store, memory, "user-a")).toBeNull();
    expect(storageKey("user-a")).toContain("visible-v2");
    acknowledgeVisible(store, memory, "user-a", () => t("2026-10-28T15:00:00-03:00"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await readLastShown(store, memory, "user-a")).toBeNull();
  });
});

describe("global campaign reach", () => {
  it("includes visitors, login, CRM and any app tab, not only the feed", () => {
    for (const path of ["/", "/login", "/app", "/app/mercado-ia", "/app/perfil", "/admin", "/admin/crm", "/notifications"]) {
      expect(canPresentEventInvite(path), path).toBe(true);
    }
  });

  it("defers on sensitive flows without excluding the person from the campaign", () => {
    for (const path of ["/auth/callback", "/assinar", "/assinar/sucesso", "/subscription", "/redefinir-senha", "/completar-perfil", "/checkout"]) {
      expect(canPresentEventInvite(path), path).toBe(false);
    }
    expect(canPresentEventInvite("/app")).toBe(true);
  });

  it("uses the same daily marker across anonymous access, login and navigation", async () => {
    const store = memStore();
    const memory = new Map<string, string>();
    const now = t("2026-10-23T12:00:00-03:00");
    await markShown(store, memory, CAMPAIGN_AUDIENCE_ID, brtDateKey(now));
    expect(isEligible(now, await readLastShown(store, memory, CAMPAIGN_AUDIENCE_ID))).toBe(false);
    expect(isEligible(now + 86400000, await readLastShown(store, memory, CAMPAIGN_AUDIENCE_ID))).toBe(true);
  });
});

describe("campaign window", () => {
  it("before / start / end", () => {
    expect(isCampaignActive(t("2026-10-22T23:59:59-03:00"))).toBe(false);
    expect(isCampaignActive(t("2026-10-23T00:00:00-03:00"))).toBe(true);
    expect(isCampaignActive(t("2026-10-28T14:59:59-03:00"))).toBe(true);
    expect(isCampaignActive(t("2026-10-28T15:00:00-03:00"))).toBe(false);
  });
  it("BRT midnight date key", () => {
    expect(brtDateKey(t("2026-10-23T02:59:59Z"))).toBe("2026-10-22");
    expect(brtDateKey(t("2026-10-23T03:00:00Z"))).toBe("2026-10-23");
    expect(msUntilNextBrtMidnight(t("2026-10-23T23:59:00-03:00"))).toBe(60000);
    expect(msUntilNextBoundary(t("2026-10-28T14:00:00-03:00"))).toBe(3600000);
  });
  it("same day blocked, next day eligible", () => {
    const d1 = t("2026-10-24T10:00:00-03:00");
    expect(isEligible(d1, null)).toBe(true);
    expect(isEligible(d1, "2026-10-24")).toBe(false);
    expect(isEligible(t("2026-10-25T00:00:01-03:00"), "2026-10-24")).toBe(true);
    expect(isEligible(t("2026-10-28T15:00:00-03:00"), null)).toBe(false);
  });
});

describe("persistence", () => {
  it("users independent", async () => {
    const store = memStore(), mem = new Map<string, string>();
    await markShown(store, mem, "u1", "2026-10-24");
    expect(await readLastShown(store, mem, "u1")).toBe("2026-10-24");
    expect(await readLastShown(store, mem, "u2")).toBeNull();
  });
  it("storage failure falls back to memory guard", async () => {
    const mem = new Map<string, string>();
    await markShown(broken, mem, "u1", "2026-10-24");
    expect(await readLastShown(broken, mem, "u1")).toBe("2026-10-24");
    expect(await readLastShown(null, new Map(), "u1")).toBeNull();
  });
  it("ignores corrupt values", async () => {
    const store = memStore();
    store.data.set("ibhub:event-invite:ofuturodomercado-2026-10-28:u1", "garbage");
    expect(await readLastShown(store, new Map(), "u1")).toBeNull();
  });
});

describe("copy + web parity", () => {
  it("all locales complete, no emoji", () => {
    for (const l of Object.keys(INVITE_COPY)) {
      const c = getInviteCopy(l);
      for (const v of Object.values(c)) { expect(v.length).toBeGreaterThan(0); expect(v).not.toMatch(/\p{Extended_Pictographic}/u); }
    }
    expect(getInviteCopy("pt-BR")).toBe(INVITE_COPY.pt);
  });
  it("web and mobile modules identical", () => {
    for (const f of ["core.ts", "copy.ts"]) {
      expect(readFileSync(`../web/src/lib/eventInvite/${f}`, "utf8")).toBe(readFileSync(`lib/eventInvite/${f}`, "utf8"));
    }
  });
});
