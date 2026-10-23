import express from "express";
import multer from "multer";
import supertest from "supertest";
import { describe, expect, it, vi } from "vitest";
import { authorizedMultipart, multipartErrorHandler, multipartLimits } from "../lib/multipartSecurity.js";

function fixture(allowed = true) {
  const app = express();
  const authorize = vi.fn(async (_req, res) => {
    if (!allowed) { res.status(403).json({ error: "forbidden" }); return null; }
    return "fixture-admin";
  });
  const storage = multer.memoryStorage();
  const handleFile = vi.spyOn(storage, "_handleFile");
  const parser = multer({ storage, limits: multipartLimits(1024) }).single("file");
  const completed = vi.fn();
  app.post("/upload", authorizedMultipart(authorize, parser), (req, res) => {
    completed();
    res.json({ actor: res.locals.multipartActorId, name: req.file?.originalname, size: req.file?.size, fields: req.body });
  });
  app.use(multipartErrorHandler);
  return { request: supertest(app), authorize, handleFile, completed };
}

describe("multipart security contract (local fixtures only)", () => {
  it("accepts single files and flat metadata without changing the actor", async () => {
    const f = fixture();
    const response = await f.request.post("/upload").field("source", "fixture").field("sequence_order", "2")
      .attach("file", Buffer.from("safe"), "file.csv");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ actor: "fixture-admin", name: "file.csv", size: 4, fields: { source: "fixture", sequence_order: "2" } });
    expect(f.authorize).toHaveBeenCalledTimes(1);
  });

  it.each(["a[b][c]", "a[4294967294]", "a[-1]"])("rejects structured field %s before it is expanded", async (name) => {
    const f = fixture();
    const response = await f.request.post("/upload").field(name, "x").field("a[key]", "y");
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: "INVALID_MULTIPART", code: "LIMIT_FIELD_NESTING" });
    expect(JSON.stringify(response.body)).not.toContain(name);
    expect(f.completed).not.toHaveBeenCalled();
  });

  it("enforces file size with a controlled 413, then accepts a normal request", async () => {
    const f = fixture();
    expect((await f.request.post("/upload").attach("file", Buffer.alloc(1025), "big.csv")).status).toBe(413);
    expect((await f.request.post("/upload").attach("file", Buffer.from("ok"), "small.csv")).status).toBe(200);
  });

  it("rejects excessive fields, field values and names", async () => {
    const f = fixture();
    let request = f.request.post("/upload");
    for (let i = 0; i < 17; i++) request = request.field(`field${i}`, "value");
    expect((await request).status).toBe(400);
    expect((await f.request.post("/upload").field("source", "x".repeat(65537))).status).toBe(400);
    expect((await f.request.post("/upload").field("x".repeat(101), "value")).status).toBe(400);
    expect(f.completed).not.toHaveBeenCalled();
  });

  it("rejects unexpected and extra files", async () => {
    const f = fixture();
    expect((await f.request.post("/upload").attach("unexpected", Buffer.from("x"), "x.csv")).status).toBe(400);
    expect((await f.request.post("/upload").attach("file", Buffer.from("x"), "x.csv")
      .attach("file", Buffer.from("y"), "y.csv")).status).toBe(400);
  });

  it("checks authorization before parsing metadata or touching file storage", async () => {
    const f = fixture(false);
    const response = await f.request.post("/upload").field("a[b]", "x").attach("file", Buffer.alloc(2048), "large.csv");
    expect(response.status).toBe(403);
    expect(f.handleFile).not.toHaveBeenCalled();
    expect(f.completed).not.toHaveBeenCalled();
  });

  it("preserves each production file-size budget and bounded parser structure", () => {
    for (const size of [10, 50, 75, 2048]) {
      expect(multipartLimits(size * 1024 * 1024)).toMatchObject({
        fileSize: size * 1024 * 1024, files: 1, fields: 16, fieldNestingDepth: 0, fieldArrayIndexLimit: 0,
      });
    }
  });
});
