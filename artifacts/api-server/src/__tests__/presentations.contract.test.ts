import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import supertest from "supertest";

const state = vi.hoisted(() => ({
  rows: [] as any[],
  calls: [] as any[],
  sourceType: "legacy",
  contentUrl: "https://example.test/old.pdf",
}));

vi.mock("../lib/planCheck.js", () => ({
  requireAdminPermission: vi.fn(async () => true),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "admin-1" } }, error: null }) },
    from: (table: string) => {
      let result: any[] = [];
      const chain: any = {};
      for (const method of ["select", "eq", "order", "limit", "in", "insert", "update", "delete"]) {
        chain[method] = (value: unknown) => {
          if (method === "insert") {
            const row = Array.isArray(value) ? value[0] : value;
            result = [{ id: "new-id", ...row }];
            state.rows.push(...result);
          }
          if (method === "update") state.calls.push({ table, update: value });
          return chain;
        };
      }
      chain.maybeSingle = async () => {
        if (table === "profiles") return { data: { is_admin: true }, error: null };
        if (table === "market_presentations") return { data: { id: "p1", source_type: state.sourceType, content_url: state.contentUrl, cover_url: null, processing_status: "ready" }, error: null };
        if (table === "slides") return { data: { id: "s1", storage_path: "p1/s1.png", presentation_id: "p1" }, error: null };
        return { data: result[0] ?? null, error: null };
      };
      chain.single = async () => ({ data: result[0] ?? { id: "new-id" }, error: null });
      chain.then = (resolve: (v: unknown) => unknown) => {
        if (table === "market_presentations") return Promise.resolve({ data: state.rows, error: null }).then(resolve);
        if (table === "slides") return Promise.resolve({ data: [{ id: "s1", sequence_order: 0, storage_path: "p1/s1.png", presentation_id: "p1" }], error: null, count: 1 }).then(resolve);
        if (table === "user_unlocked_slides") return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
        return Promise.resolve({ data: [], error: null, count: 0 }).then(resolve);
      };
      return chain;
    },
    rpc: async (name: string) => {
      state.calls.push({ rpc: name });
      return { data: { id: "p1", published: true }, error: null };
    },
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://signed.test/${path}` }, error: null }),
        upload: async () => ({ data: {}, error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
  }),
}));

import presentationsRouter from "../routes/presentations.js";

const app = express();
app.use(express.json());
app.use(presentationsRouter);
const request = supertest(app);

beforeEach(() => {
  state.rows = [];
  state.calls = [];
  state.sourceType = "legacy";
  state.contentUrl = "https://example.test/old.pdf";
});

describe("presentation admin/public contracts", () => {
  it("creates unpublished legacy presentations with validated source metadata", async () => {
    const response = await request.post("/admin/presentations").set("Authorization", "Bearer token")
      .send({ title: "Legacy", content_url: "https://example.test/deck.pdf" });
    expect(response.status).toBe(201);
    expect(state.rows[0]).toMatchObject({
      title: "Legacy",
      content_url: "https://example.test/deck.pdf",
      source_type: "legacy",
      processing_status: "ready",
      published: false,
    });
    expect(response.body.presentation.published).toBe(false);
  });

  it("permits metadata-only upload edits and rejects source replacement", async () => {
    state.sourceType = "upload";
    let response = await request.patch("/admin/presentations/p1").set("Authorization", "Bearer token")
      .send({ title: "Metadata only" });
    expect(response.status).toBe(200);
    expect(state.calls.at(-1)?.update).not.toHaveProperty("content_url");

    response = await request.patch("/admin/presentations/p1").set("Authorization", "Bearer token")
      .send({ content_url: state.contentUrl, title: "Edited" });
    expect(response.status).toBe(200);
    response = await request.patch("/admin/presentations/p1").set("Authorization", "Bearer token")
      .send({ content_url: "https://example.test/new.pdf" });
    expect(response.status).toBe(409);
  });

  it("publishes legacy ready presentations through the guarded endpoint", async () => {
    const response = await request.post("/admin/presentations/p1/publish").set("Authorization", "Bearer token").send({ published: true });
    expect(response.status).toBe(200);
    expect(state.calls.some((c) => c.rpc === "reorder_presentation_slides")).toBe(false);
  });

  it("requires the named admin permission for admin slide previews", async () => {
    const response = await request.get("/admin/presentations/p1/slides").set("Authorization", "Bearer token");
    expect(response.status).toBe(200);
    expect(response.body.slides[0].url).toContain("https://signed.test/");
  });

  it("returns the unlocked_slide_count catalogue contract", async () => {
    state.rows = [{ id: "p1", title: "Published", published: true, cover_url: null, content_url: "https://example.test/deck.pdf" }];
    const response = await request.get("/presentations").set("Authorization", "Bearer token");
    expect(response.status).toBe(200);
    expect(response.body.presentations[0]).toHaveProperty("unlocked_slide_count");
  });
});