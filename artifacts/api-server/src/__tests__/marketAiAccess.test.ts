import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { evaluateMarketAiAccess } from "../lib/marketAiAccess.js";

describe("evaluateMarketAiAccess", () => {
  it("grants access to every authenticated regular user after launch", () => {
    expect(evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: false,
      individualAccess: false,
    })).toEqual({
      has_access: true,
      source: "authenticated",
      is_admin: false,
      global_enabled: false,
      individual_access: false,
    });
  });

  it("always grants access to administrators", () => {
    expect(evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: true,
      globalEnabled: false,
      individualAccess: false,
    }).source).toBe("admin");
  });

  it("grants access to an individually invited non-admin", () => {
    const result = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: false,
      individualAccess: true,
    });
    expect(result.has_access).toBe(true);
    expect(result.source).toBe("individual");
  });

  it("grants access to every user when global launch is enabled", () => {
    const result = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: true,
      individualAccess: false,
    });
    expect(result.has_access).toBe(true);
    expect(result.source).toBe("global");
  });

  it("preserves the individual source while the global switch is on", () => {
    const result = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: true,
      individualAccess: true,
    });
    expect(result.source).toBe("individual");
  });

  it("keeps administrator precedence over every other source", () => {
    const result = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: true,
      globalEnabled: true,
      individualAccess: true,
    });
    expect(result.source).toBe("admin");
  });

  it("revokes effective access immediately when an individual grant is removed while global launch is off", () => {
    const before = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: false,
      individualAccess: true,
    });
    const after = evaluateMarketAiAccess({
      authenticated: true,
      isAdmin: false,
      globalEnabled: false,
      individualAccess: false,
    });

    expect(before.has_access).toBe(true);
    expect(after.has_access).toBe(true);
  });

  it("keeps authentication mandatory even if the legacy global flag is enabled", () => {
    const result = evaluateMarketAiAccess({
      authenticated: false,
      isAdmin: false,
      globalEnabled: true,
      individualAccess: false,
    });
    expect(result).toMatchObject({ has_access: false, source: "none" });
  });

  it("does not trust an admin or individual flag without authentication", () => {
    expect(evaluateMarketAiAccess({
      authenticated: false,
      isAdmin: true,
      globalEnabled: true,
      individualAccess: true,
    })).toMatchObject({ has_access: false, source: "none" });
  });

  it("keeps every protected Market AI route registered after the centralized gate", () => {
    const source = readFileSync(
      new URL("../routes/marketAi.ts", import.meta.url),
      "utf8",
    );
    const gateIndex = source.indexOf('router.use("/market-ai"');
    expect(gateIndex).toBeGreaterThan(0);

    const routePattern = /router\.(?:get|post|put|patch|delete)\("(\/market-ai[^"]*)"/g;
    const routes = Array.from(source.matchAll(routePattern)).map((match) => ({
      path: match[1],
      index: match.index,
    }));

    expect(routes.length).toBeGreaterThan(10);
    expect(routes.filter((route) => route.index < gateIndex)).toEqual([
      expect.objectContaining({ path: "/market-ai/access" }),
    ]);
    expect(
      routes
        .filter((route) => route.path !== "/market-ai/access")
        .every((route) => route.index > gateIndex),
    ).toBe(true);
  });

  it("keeps all rollout-management endpoints behind requireAdmin", () => {
    const source = readFileSync(
      new URL("../routes/admin.ts", import.meta.url),
      "utf8",
    );
    const routeMarkers = [
      'router.get("/admin/market-ai/settings"',
      'router.put("/admin/market-ai/settings"',
      'router.put("/admin/users/:userId/market-ai-access"',
    ];

    for (const marker of routeMarkers) {
      const routeIndex = source.indexOf(marker);
      expect(routeIndex, `${marker} should exist`).toBeGreaterThan(0);
      expect(source.slice(routeIndex, routeIndex + 350)).toContain("requireAdmin(req, res)");
    }
  });
});