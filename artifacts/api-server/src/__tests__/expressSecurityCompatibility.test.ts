import express from "express";
import supertest from "supertest";
import { describe, expect, it } from "vitest";

describe("Express proxy compatibility after security update", () => {
  it("preserves the current one-hop proxy behavior and API JSON responses", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.post("/echo", (req, res) => {
      res.json({ ip: req.ip, ips: req.ips, received: req.body });
    });
    const response = await supertest(app).post("/echo")
      .set("X-Forwarded-For", "192.0.2.20, 198.51.100.30")
      .send({ message: "fixture" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      ip: "198.51.100.30", ips: ["198.51.100.30"], received: { message: "fixture" },
    });
  });

  it("does not trust an arbitrary IPv4 peer for a short IPv4-mapped IPv6 subnet", async () => {
    const app = express();
    // Regression for GHSA-jqcg-44mw-7w3h. This is NOT the app's current config.
    app.set("trust proxy", ["::ffff:10.0.0.0/8"]);
    app.get("/ip", (req, res) => { res.json({ ip: req.ip, ips: req.ips }); });
    const response = await supertest(app).get("/ip").set("X-Forwarded-For", "203.0.113.9");
    expect(response.status).toBe(200);
    expect(response.body.ip).not.toBe("203.0.113.9");
    expect(response.body.ips).toEqual([]);
  });

  it("preserves protected-route status codes and error propagation", async () => {
    const app = express();
    app.get("/private", (_req, res) => { res.status(401).json({ error: "unauthorized" }); });
    app.get("/failure", async () => { throw new Error("fixture"); });
    app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(503).json({ error: "unavailable" });
    });
    expect((await supertest(app).get("/private")).status).toBe(401);
    const failed = await supertest(app).get("/failure");
    expect(failed.status).toBe(503);
    expect(failed.body).toEqual({ error: "unavailable" });
  });
});
