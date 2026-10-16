import { describe, expect, it } from "vitest";
import pt from "../i18n/pt-BR";
import en from "../i18n/en";
import es from "../i18n/es";
import fr from "../i18n/fr";
import itLocale from "../i18n/it";
const keys = ["ios_pending_title", "ios_pending_body", "ios_verification_title", "ios_verification_body",
  "ios_retry_sync", "ios_syncing", "ios_restore_error", "ios_no_purchases", "ios_purchase_success",
  "ios_purchase_error", "ios_subscribe_btn", "ios_restore_btn"] as const;
describe("subscription recovery translation parity", () => {
  for (const [language, locale] of Object.entries({ pt, en, es, fr, it: itLocale })) {
    it(`${language} implements the complete recovery flow`, () => {
      for (const key of keys) {
        expect(locale.subscription[key], key).toBeTypeOf("string");
        expect(locale.subscription[key].length, key).toBeGreaterThan(5);
        if (language !== "pt" && key.endsWith("_body")) expect(locale.subscription[key], key).not.toBe(pt.subscription[key]);
      }
      expect(locale.subscription.ios_subscribe_btn).toContain("{{price}}");
    });
  }
});
