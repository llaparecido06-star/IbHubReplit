import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  rows: new Map<string, any>(), writes: vi.fn(), profileReads: vi.fn(),
  lang: "pt" as unknown, error: false, profileError: false, profilePresent: true,
}));
vi.mock("../lib/config.js", () => ({ config: {
  EXPO_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "fixture",
} }));
vi.mock("../lib/supabase.js", () => ({ createSupabaseClient: () => ({
  from: (table: string) => {
    const q: any = {
      select: () => q, eq: (_key: string, id: string) => { f.profileReads(id); return q; },
      maybeSingle: async () => ({
        data: f.profilePresent ? { lang: f.lang } : null,
        error: f.profileError ? { code: "fixture" } : null,
      }),
      upsert: async (rows: any[], options: any) => {
        f.writes(table, rows, options);
        if (f.error) return { error: { message: "private mailbox and credential must not leak" } };
        for (const row of rows) if (!f.rows.has(row.id)) f.rows.set(row.id, { ...row });
        return { error: null };
      },
    };
    return q;
  },
}) }));
import {
  corporateInvitationNotificationId, persistCorporateInvitationNotifications,
} from "../lib/corporateInvitationNotifications.js";
import { corporateInvitationCopy } from "../lib/corporateInvitationCopy.js";
const user = "00000000-0000-4000-8000-000000000001";
const invitation = "00000000-0000-4000-8000-000000000002";
beforeEach(() => {
  vi.clearAllMocks(); f.rows.clear();
  Object.assign(f, { lang: "pt", error: false, profileError: false, profilePresent: true });
});
describe("Persistent corporate invitation personal inbox", () => {
  it("has a deterministic ID scoped to both invitation and verified recipient", () => {
    const id = corporateInvitationNotificationId(user, invitation);
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
    expect(id).toBe(corporateInvitationNotificationId(user, invitation));
    expect(id).not.toBe(corporateInvitationNotificationId(invitation, user));
    expect(id).not.toBe(corporateInvitationNotificationId(user, user));
  });
  it("creates only personal notifications without actor, prices, credentials or automatic acceptance", async () => {
    await persistCorporateInvitationNotifications(user, [invitation]);
    expect(f.writes).toHaveBeenCalledWith("notifications", [{
      id: corporateInvitationNotificationId(user, invitation), user_id: user,
      actor_id: null, target_company_id: null, type: "corporate_invitation",
      message: corporateInvitationCopy("pt").body, read: false,
      metadata: { invitation_id: invitation },
    }], { onConflict: "id", ignoreDuplicates: true });
    expect(f.profileReads).toHaveBeenCalledWith(user);
  });
  it("deduplicates batches, concurrent workers and repeat/resend reads, preserving read state", async () => {
    await persistCorporateInvitationNotifications(user, [invitation, invitation]);
    expect(f.writes.mock.calls[0][1]).toHaveLength(1);
    f.rows.get(corporateInvitationNotificationId(user, invitation)).read = true;
    await Promise.all(Array.from({ length: 3 }, () => persistCorporateInvitationNotifications(user, [invitation])));
    expect(f.rows.size).toBe(1);
    expect(f.rows.get(corporateInvitationNotificationId(user, invitation)).read).toBe(true);
  });
  it("does nothing for an empty list and never touches wallets, plans or subscriptions", async () => {
    await persistCorporateInvitationNotifications(user, []);
    expect(f.profileReads).not.toHaveBeenCalled(); expect(f.writes).not.toHaveBeenCalled();
  });
  it.each(["pt-BR", "en", "es", "fr", "it"])("uses the persisted recipient language %s", async lang => {
    f.lang = lang; await persistCorporateInvitationNotifications(user, [invitation]);
    expect([...f.rows.values()][0].message).toBe(corporateInvitationCopy(lang).body);
  });
  it("reuses a language already verified by the delivery worker", async () => {
    await persistCorporateInvitationNotifications(user, [invitation], "fr");
    expect(f.profileReads).not.toHaveBeenCalled();
    expect([...f.rows.values()][0].message).toBe(corporateInvitationCopy("fr").body);
  });
  it("does not create a notification for a missing/unavailable profile", async () => {
    f.profilePresent = false;
    await expect(persistCorporateInvitationNotifications(user, [invitation])).rejects.toThrow("recipient unavailable");
    f.profilePresent = true; f.profileError = true;
    await expect(persistCorporateInvitationNotifications(user, [invitation])).rejects.toThrow("recipient unavailable");
    expect(f.writes).not.toHaveBeenCalled();
  });
  it("sanitizes persistence failures and permits retry without duplicate rows", async () => {
    f.error = true;
    await expect(persistCorporateInvitationNotifications(user, [invitation])).rejects.toThrow(
      "Corporate invitation notification persistence unavailable");
    expect(f.rows.size).toBe(0); f.error = false;
    await persistCorporateInvitationNotifications(user, [invitation]);
    expect(f.rows.size).toBe(1);
  });
});
