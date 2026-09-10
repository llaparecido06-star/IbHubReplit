import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/config.js", () => ({
  config: {
    EXPO_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  },
}));

import { createHealthRouter } from "../routes/health.js";

function testApp(check: () => Promise<void>, timeoutMs = 50) {
  const app = express();
  app.use("/api", createHealthRouter(check, timeoutMs));
  return app;
}

describe("health routes", () => {
  it("keeps liveness lightweight and uncached", async () => {
    const check = vi.fn(async () => {});
    const response = await request(testApp(check)).get("/api/healthz");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(check).not.toHaveBeenCalled();
  });

  it("reports ready after the dependency check succeeds", async () => {
    const response = await request(testApp(async () => {})).get("/api/readyz");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ready");
    expect(response.body.uptimeSeconds).toEqual(expect.any(Number));
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("returns a minimal 503 response when the dependency check fails", async () => {
    const response = await request(
      testApp(async () => { throw new Error("sensitive database detail"); }),
    ).get("/api/readyz");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "not_ready" });
    expect(response.text).not.toContain("sensitive database detail");
  });

  it("returns 503 when the dependency check exceeds its deadline", async () => {
    const response = await request(
      testApp(() => new Promise<void>(() => {}), 10),
    ).get("/api/readyz");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "not_ready" });
  });
});