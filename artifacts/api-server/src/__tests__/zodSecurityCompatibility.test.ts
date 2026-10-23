import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  ActivateCorporateContractBody,
  ManageCorporateInvitationBody,
} from "@workspace/api-zod";
import { validateBody, validateParams, validateQuery } from "../middlewares/validate.js";

describe("Zod 4 security and HTTP compatibility — local fixtures only", () => {
  it("rejects oversized constrained collections without validating all their children", () => {
    const visit = vi.fn(value => value);
    const schema = z.array(z.preprocess(visit, z.object({ name: z.string() }))).max(500);
    const result = schema.safeParse(Array.from({ length: 20_000 }, () => ({ name: 0 })));
    expect(result.success).toBe(false);
    if (result.success) throw new Error("Oversized fixture was accepted");
    expect(result.error.issues).toHaveLength(1);
    expect(result.error.issues[0].code).toBe("too_big");
    expect(visit).not.toHaveBeenCalled();
  });

  it("preserves the 400 response shape and field paths for generated corporate validators", async () => {
    const execute = vi.fn();
    const app = express();
    app.use(express.json());
    app.post("/invitation", validateBody(ManageCorporateInvitationBody), (req, res) => {
      execute(req.body); res.json({ accepted: true });
    });
    const response = await request(app).post("/invitation").send({
      expected_version: "not-a-number", seat_number: 0, email: "invalid-email",
    });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid request body");
    expect(response.body.issues.map((issue: { field: string }) => issue.field).sort())
      .toEqual(["email", "expected_version", "seat_number"]);
    expect(response.body.issues.every((issue: { message: unknown }) => typeof issue.message === "string")).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("continues accepting real UUIDs, integer versions, optional fields and plus-addressed emails", async () => {
    const app = express();
    app.use(express.json());
    app.post("/invitation", validateBody(ManageCorporateInvitationBody), (req, res) => { res.json(req.body); });
    const body = {
      expected_version: 2, seat_number: 6, email: "fixture+beneficiary@example.com",
      invitation_id: "00000000-0000-4000-8000-000000000001",
    };
    expect((await request(app).post("/invitation").send(body)).body).toEqual(body);
    expect((await request(app).post("/invitation").send({ expected_version: 1 })).status).toBe(200);
    expect(ActivateCorporateContractBody.safeParse({ expected_version: 1.5 }).success).toBe(false);
    expect(ActivateCorporateContractBody.safeParse({ expected_version: 1 }).success).toBe(true);
  });

  it("preserves query/parameter coercion and failure status codes", async () => {
    const app = express();
    app.get("/fixture/:id",
      validateParams(z.object({ id: z.string().uuid() })),
      validateQuery(z.object({ page: z.coerce.number().int().min(1).default(1) })),
      (req, res) => { res.json({ id: req.params.id, page: req.query.page }); });
    const id = "00000000-0000-4000-8000-000000000001";
    expect((await request(app).get(`/fixture/${id}?page=2`)).body).toEqual({ id, page: 2 });
    expect((await request(app).get(`/fixture/${id}?page=0`)).body.error).toBe("Invalid request query");
    expect((await request(app).get("/fixture/not-a-uuid")).body.error).toBe("Invalid request params");
  });

  it("returns a single bounded collection error instead of thousands of element errors", async () => {
    const execute = vi.fn();
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.post("/collection", validateBody(z.object({ rows: z.array(z.string()).max(500) })), (_req, res) => {
      execute(); res.json({ accepted: true });
    });
    const response = await request(app).post("/collection").send({ rows: Array(20_000).fill(null) });
    expect(response.status).toBe(400);
    expect(response.body.issues).toHaveLength(1);
    expect(response.body.issues[0].field).toBe("rows");
    expect(execute).not.toHaveBeenCalled();
  });

  it("keeps flat record values and nested metadata compatible with the migrated record signature", () => {
    const schema = z.record(z.string(), z.unknown());
    const metadata = { device: "fixture", count: 1, nested: { platform: "ios" }, enabled: true };
    expect(schema.parse(metadata)).toEqual(metadata);
    expect(schema.safeParse([]).success).toBe(false);
    expect(schema.safeParse(null).success).toBe(false);
  });
});
