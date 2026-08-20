import { describe, expect, it } from "vitest";
import { sanitizeRecoveryRedirect } from "../routes/auth.js";

describe("sanitizeRecoveryRedirect", () => {
  it("allows the official ibhub mobile recovery deep link", () => {
    expect(sanitizeRecoveryRedirect("ibhub://reset-password")).toBe("ibhub://reset-password");
  });

  it("allows the ibhub web recovery callback", () => {
    expect(sanitizeRecoveryRedirect("https://www.ibhub.com.br/auth/callback?type=recovery"))
      .toBe("https://www.ibhub.com.br/auth/callback?type=recovery");
  });

  it("rejects external and malformed redirect URLs", () => {
    expect(sanitizeRecoveryRedirect("https://example.com/auth/callback?type=recovery"))
      .toBe("ibhub://reset-password");
    expect(sanitizeRecoveryRedirect("not a url"))
      .toBe("ibhub://reset-password");
  });
});