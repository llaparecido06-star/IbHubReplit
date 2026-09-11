import { describe, expect, it } from "vitest";
import { normalizePageRoute, validatePageView } from "../routes/analytics.js";

const valid = {
  path: "/app/mercado",
  routePattern: "/app/mercado",
  platform: "web",
  sessionId: "session-123",
};

describe("page view analytics validation", () => {
  it.each([
    "/",
    "/login",
    "/cadastro",
    "/admin/analytics-pages",
    "/app/mercado",
    "/profile/123",
  ])("accepts safe internal route %s", (path) => {
    expect(validatePageView({ ...valid, path, routePattern: path }).ok).toBe(true);
  });

  it.each([
    "https://example.com/app",
    "//example.com/app",
    "/app/mercado?token=secret",
    "/app/mercado#details",
    "/app\\mercado",
    "/app/\u0000mercado",
  ])("rejects unsafe route %s", (path) => {
    expect(validatePageView({ ...valid, path }).ok).toBe(false);
  });

  it("rejects unsupported platforms and oversized values", () => {
    expect(validatePageView({ ...valid, platform: "desktop" }).ok).toBe(false);
    expect(validatePageView({ ...valid, sessionId: "x".repeat(129) }).ok).toBe(false);
  });

  it("builds the aggregation route on the server and removes identifiers", () => {
    expect(normalizePageRoute("/profile/550e8400-e29b-41d4-a716-446655440000")).toBe("/profile/:id");
    expect(normalizePageRoute("/artigo/wine-market-2026")).toBe("/artigo/:id");
    expect(normalizePageRoute("/untrusted/value/with/many/literals")).toBe("/:id/:id/:id/:id/:id");
    const parsed = validatePageView({ ...valid, routePattern: "/poisoned-key" });
    expect(parsed.ok && parsed.value.routePattern).toBe("/app/mercado");
  });
});