import { describe, expect, it } from "vitest";
// Load the pure web helper at runtime so it does not expand the server TypeScript rootDir.
const { validPendingInvitations } = await import(
  new URL("../../../web/src/lib/pendingCorporateInvitations.ts", import.meta.url).href
);
const now = Date.parse("2026-10-23T13:00:00Z");
const invitation = (extra = {}) => ({
  id: "00000000-0000-4000-8000-000000000001", version: 1,
  company_name: "Fixture", plan_name: "Exclusive", seat_number: 1,
  expires_at: "2026-10-30T13:00:00Z", contract_state: "active" as const, ...extra,
});
describe("Web pending corporate invitation banner eligibility", () => {
  it("hides absent/empty invitations without manufacturing a pending benefit", () => {
    expect(validPendingInvitations(null, now)).toEqual([]);
    expect(validPendingInvitations(undefined, now)).toEqual([]);
    expect(validPendingInvitations([], now)).toEqual([]);
  });
  it("keeps valid draft reservations and active invitations for explicit review", () => {
    const active = invitation(), draft = invitation({ contract_state: "draft" });
    expect(validPendingInvitations([active, draft], now)).toEqual([active, draft]);
  });
  it("drops expired, exact-boundary, invalid-date and identity-less rows", () => {
    expect(validPendingInvitations([
      invitation({ expires_at: new Date(now - 1).toISOString() }),
      invitation({ expires_at: new Date(now).toISOString() }),
      invitation({ expires_at: "not a date" }), invitation({ id: "" }),
    ], now)).toEqual([]);
  });
  it("does not modify invitation versions or expiration and removes local expiry on refresh", () => {
    const current = invitation(); const snapshot = JSON.stringify(current);
    expect(validPendingInvitations([current], now)).toHaveLength(1);
    expect(validPendingInvitations([current], Date.parse(current.expires_at))).toEqual([]);
    expect(JSON.stringify(current)).toBe(snapshot);
  });
  it("defensively excludes suspended/ended contract fixtures", () => {
    expect(validPendingInvitations([
      invitation({ contract_state: "suspended" }), invitation({ contract_state: "ended" }),
    ] as any, now)).toEqual([]);
  });
});
