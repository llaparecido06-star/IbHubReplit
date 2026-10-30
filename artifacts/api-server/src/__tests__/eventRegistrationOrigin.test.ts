import { describe, expect, it } from "vitest";
import { registrationOrigin } from "../lib/eventRegistrationOrigin.js";

const link = { id: "link-a", event_slug: "event-a", code: "parceiro-a", display_name: "Parceiro A" };
const links = new Map([[link.id, link]]);

describe("registration origin", () => {
  it("uses only the persisted referral, with its representative and code", () => {
    expect(registrationOrigin({ event_slug: "event-a", referral_link_id: link.id }, links))
      .toMatchObject({ status: "recorded", label: "Parceiro A", code: "parceiro-a" });
  });
  it("does not infer an origin when no referral was recorded", () => {
    expect(registrationOrigin({ event_slug: "event-a", referral_link_id: null }, links))
      .toMatchObject({ status: "unrecorded", label: "Sem indicação registrada", code: null });
  });
  it("distinguishes a missing link from an unrecorded indication", () => {
    expect(registrationOrigin({ event_slug: "event-a", referral_link_id: "removed" }, links).status)
      .toBe("unavailable");
  });
  it("never associates a link from another event", () => {
    expect(registrationOrigin({ event_slug: "event-b", referral_link_id: link.id }, links).status)
      .toBe("unavailable");
  });
  it("keeps inactive links attributable and falls back to the code for an empty display name", () => {
    const inactive = { ...link, active: false, display_name: " " };
    expect(registrationOrigin({ event_slug: "event-a", referral_link_id: link.id }, new Map([[link.id, inactive]])))
      .toMatchObject({ status: "recorded", label: link.code });
  });
});
