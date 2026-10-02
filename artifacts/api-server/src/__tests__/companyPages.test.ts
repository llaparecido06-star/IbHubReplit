import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const state = vi.hoisted(() => ({
  actor: "11111111-1111-4111-8111-111111111111" as string | null,
  superAdmin: false,
  page: { id: "22222222-2222-4222-8222-222222222222", name: "Empresa de teste", owner_id: "11111111-1111-4111-8111-111111111111" } as any,
  deleted: { id: "22222222-2222-4222-8222-222222222222" } as any,
  readError: null as any,
  deleteError: null as any,
  deletes: 0,
  reads: 0,
  conditions: [] as Array<[string, unknown]>,
  tables: [] as string[],
}));
vi.mock("../lib/planCheck.js", () => ({
  resolveUserId: async (_req: unknown, res: any) => {
    if (!state.actor) res.status(401).json({ error: "Unauthorized" });
    return state.actor;
  },
  requireAdmin: async (_req: unknown, res: any) => {
    if (!state.superAdmin) res.status(403).json({ error: "Forbidden" });
    return state.superAdmin;
  },
}));
vi.mock("../lib/logger.js", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({
    from: (table: string) => {
      state.tables.push(table);
      let deleting = false;
      const chain: any = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          if (deleting) state.conditions.push([column, value]);
          return chain;
        },
        delete: () => { state.deletes++; deleting = true; return chain; },
        maybeSingle: async () => {
          if (!deleting) state.reads++;
          return { data: deleting ? state.deleted : state.page, error: deleting ? state.deleteError : state.readError };
        },
      };
      return chain;
    },
  }),
}));
import router from "../routes/companyPages.js";
const app = express();
app.use(express.json());
app.use(router);
const id = "22222222-2222-4222-8222-222222222222";
const body = { confirmation_name: "Empresa de teste" };
beforeEach(() => {
  state.actor = "11111111-1111-4111-8111-111111111111";
  state.superAdmin = false;
  state.page = { id, name: body.confirmation_name, owner_id: state.actor };
  state.deleted = { id };
  state.readError = null;
  state.deleteError = null;
  state.deletes = 0;
  state.reads = 0;
  state.conditions = [];
  state.tables = [];
});
describe("Company page deletion", () => {
  it.each([`/company-pages/${id}`, `/admin/crm/companies/${id}`])("rejects unauthenticated deletion: %s", async path => {
    state.actor = null;
    expect((await request(app).delete(path).send(body)).status).toBe(401);
    expect(state.tables).toEqual([]);
  });
  it("does not give platform deletion to a CRM viewer or even the owner via the admin endpoint", async () => {
    expect((await request(app).delete(`/admin/crm/companies/${id}`).send(body)).status).toBe(403);
    expect(state.tables).toEqual([]);
  });
  it("rejects a different owner without issuing DELETE", async () => {
    state.page.owner_id = "33333333-3333-4333-8333-333333333333";
    expect((await request(app).delete(`/company-pages/${id}`).send(body)).status).toBe(403);
    expect(state.deletes).toBe(0);
  });
  it.each([{}, { confirmation_name: "" }, { confirmation_name: body.confirmation_name, owner_id: "forged" }])("requires an explicit strict confirmation body: %j", async payload => {
    expect((await request(app).delete(`/company-pages/${id}`).send(payload)).status).toBe(400);
    expect(state.tables).toEqual([]);
  });
  it("validates the page UUID before touching the database", async () => {
    expect((await request(app).delete("/company-pages/not-an-id").send(body)).status).toBe(400);
    expect(state.tables).toEqual([]);
  });
  it("rejects a mistyped name or stale name after a rename", async () => {
    expect((await request(app).delete(`/company-pages/${id}`).send({ confirmation_name: "Outra empresa" })).status).toBe(409);
    expect(state.deletes).toBe(0);
  });
  it("reports a missing page without deleting or touching the account", async () => {
    state.page = null;
    expect((await request(app).delete(`/company-pages/${id}`).send(body)).status).toBe(404);
    expect(state.deletes).toBe(0);
  });
  it("deletes only the owner's page with ownership and confirmed-name guards in the write", async () => {
    const response = await request(app).delete(`/company-pages/${id}`).send(body);
    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(state.deletes).toBe(1);
    expect(state.conditions).toEqual([["id", id], ["name", body.confirmation_name], ["owner_id", state.actor]]);
    expect(new Set(state.tables)).toEqual(new Set(["company_pages"]));
  });
  it("lets a super-admin delete another owner's page, not their account or subscription", async () => {
    state.superAdmin = true;
    state.page.owner_id = "33333333-3333-4333-8333-333333333333";
    expect((await request(app).delete(`/admin/crm/companies/${id}`).send(body)).status).toBe(204);
    expect(state.conditions).toEqual([["id", id], ["name", body.confirmation_name]]);
    expect(new Set(state.tables)).toEqual(new Set(["company_pages"]));
  });
  it("never acknowledges success if the page is transferred, renamed or deleted during the request", async () => {
    state.deleted = null;
    expect((await request(app).delete(`/company-pages/${id}`).send(body)).status).toBe(409);
  });
  it("reports FK blockers without leaking database details or false success", async () => {
    state.deleteError = { code: "23503", message: "private constraint details" };
    state.deleted = null;
    const response = await request(app).delete(`/company-pages/${id}`).send(body);
    expect(response.status).toBe(409);
    expect(response.body.error).toContain("Nenhum dado foi excluído");
    expect(response.body.error).not.toContain("private");
  });
  it("does not delete if loading the page fails", async () => {
    state.readError = { code: "timeout" };
    expect((await request(app).delete(`/company-pages/${id}`).send(body)).status).toBe(500);
    expect(state.deletes).toBe(0);
  });
  it("reports an ordinary deletion error without exposing internal details", async () => {
    state.deleteError = { code: "XX000", message: "private details" };
    const response = await request(app).delete(`/company-pages/${id}`).send(body);
    expect(response.status).toBe(500);
    expect(response.body.error).not.toContain("private");
  });
});