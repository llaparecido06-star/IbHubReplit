import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { z } from "zod";

const router: IRouter = Router();
const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const presentationColumns = "id,title,description,cover_url,content_url,published,created_at,updated_at";
const overviewColumns = "period,kpis,chart_area,chart_bar,tendencias,regioes,variedades,updated_at";
const permissionColumns = "id,title,icon,sort_order,section_type,periods,font_size";
const biColumns: Record<string, string> = {
  importadores: "id,name,pais,segmentos,estado,exportador,created_at",
  exportadores: "id,name,origem_exportador,distribuidor,fob_usd,cx9l,usd_por_cx9l,created_at",
  produtores: "id,name,name_fantasia,regiao,estado,tipos,fundado,created_at",
};
const text = z.string().trim().min(1).max(500);
const nullableText = text.nullable();
const presentationFields = {
  title: text.max(200), description: nullableText, cover_url: nullableText,
  content_url: text.max(2000), published: z.boolean(),
};
const presentationCreate = z.object(presentationFields).strict();
const presentationPatch = z.object(presentationFields).partial().strict().refine(v => Object.keys(v).length > 0, "Patch cannot be empty");
const publishedBody = z.object({ published: z.boolean() }).strict();
const itemArray = z.array(z.record(z.string(), z.unknown())).max(500);
const overviewBody = z.object({
  period: z.enum(["mes", "trimestre", "ano"]).optional(),
  kpis: itemArray, chart_area: z.record(z.string(), z.unknown()), chart_bar: z.record(z.string(), z.unknown()),
  tendencias: itemArray, regioes: itemArray, variedades: itemArray, updated_at: z.string().optional(),
}).catchall(z.unknown()).superRefine((value, ctx) => {
  const known = new Set(["period", "kpis", "chart_area", "chart_bar", "tendencias", "regioes", "variedades", "updated_at"]);
  for (const [key, val] of Object.entries(value)) {
    if (!known.has(key) && !/^[a-z0-9_]{1,80}$/.test(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: "Unknown field" });
    if (!known.has(key) && !Array.isArray(val)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: "Custom section must be an array" });
  }
});
const permissionFields = {
  id: z.string().regex(/^[a-z0-9_]{1,80}$/), title: text.max(200), icon: text.max(80),
  sort_order: z.number().int().min(0).max(10000), section_type: z.enum(["lista", "ranking", "simples", "kpi", "grafico"]),
  periods: z.array(z.enum(["mes", "trimestre", "ano"])).max(3), font_size: z.number().int().min(8).max(72),
};
const permissionCreate = z.object(permissionFields).strict();
const permissionPatch = z.object(permissionFields).partial().strict().refine(v => Object.keys(v).length > 0, "Patch cannot be empty");
const finiteNumber = z.number().finite().min(-1e12).max(1e12).nullable();
const biSchemas: Record<string, { create: z.ZodTypeAny; patch: z.ZodTypeAny }> = {
  importadores: {
    create: z.object({ name: text, pais: text, segmentos: text, estado: text, exportador: nullableText }).strict(),
    patch: z.object({ name: text, pais: text, segmentos: text, estado: text, exportador: nullableText }).partial().strict().refine(v => Object.keys(v).length > 0, "Patch cannot be empty"),
  },
  exportadores: {
    create: z.object({ name: text, origem_exportador: text, distribuidor: nullableText, fob_usd: finiteNumber, cx9l: finiteNumber, usd_por_cx9l: finiteNumber }).strict(),
    patch: z.object({ name: text, origem_exportador: text, distribuidor: nullableText, fob_usd: finiteNumber, cx9l: finiteNumber, usd_por_cx9l: finiteNumber }).partial().strict().refine(v => Object.keys(v).length > 0, "Patch cannot be empty"),
  },
  produtores: {
    create: z.object({ name: text, name_fantasia: nullableText, regiao: text, estado: nullableText, tipos: text, fundado: z.number().int().min(1000).max(new Date().getFullYear()).nullable() }).strict(),
    patch: z.object({ name: text, name_fantasia: nullableText, regiao: text, estado: nullableText, tipos: text, fundado: z.number().int().min(1000).max(new Date().getFullYear()).nullable() }).partial().strict().refine(v => Object.keys(v).length > 0, "Patch cannot be empty"),
  },
};
function body<T>(schema: z.ZodType<T>, req: Request, res: Response): T | null {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", details: parsed.error.flatten() }); return null; }
  return parsed.data;
}
function pathId(req: Request, res: Response): string | null {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) { res.status(400).json({ error: "Invalid id" }); return null; }
  return id.data;
}

async function gate(req: Request, res: Response, key: string): Promise<boolean> {
  const userId = await resolveUserId(req, res);
  return !!userId && await requireAdminPermission(req, res, userId, key);
}
async function result(res: Response, promise: PromiseLike<{ data: unknown; error: { message: string } | null }>, status = 200) {
  const { data, error } = await promise;
  if (error) { res.status(500).json({ error: error.message }); return false; }
  res.status(status).json(data);
  return true;
}
async function overviewBodyFor(req: Request, res: Response): Promise<Record<string, unknown> | null> {
  const parsed = body(overviewBody, req, res);
  if (!parsed) return null;
  const known = new Set(["period", "kpis", "chart_area", "chart_bar", "tendencias", "regioes", "variedades", "updated_at"]);
  const customKeys = Object.keys(parsed).filter(key => !known.has(key));
  if (customKeys.length) {
    const { data, error } = await db.from("market_permissions").select("id").in("id", customKeys);
    if (error) { res.status(500).json({ error: "Unable to validate market sections" }); return null; }
    const allowed = new Set((data ?? []).map((row: { id: string }) => row.id));
    const invalid = customKeys.find(key => !allowed.has(key));
    if (invalid) { res.status(400).json({ error: `Unknown market section: ${invalid}` }); return null; }
  }
  return parsed as Record<string, unknown>;
}

// Legacy Mercado/Slides editor. Every operation is protected independently so
// a caller cannot use a read endpoint to infer data without the named grant.
router.get("/admin/market/presentations", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const q = db.from("market_presentations").select(presentationColumns).order("created_at", { ascending: false });
  await result(res, q);
});
router.post("/admin/market/presentations", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const now = new Date().toISOString();
  const parsed = body(presentationCreate, req, res); if (!parsed) return;
  await result(res, db.from("market_presentations").insert({ ...parsed, created_at: now, updated_at: now }).select(presentationColumns).single(), 201);
});
router.patch("/admin/market/presentations/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const id = pathId(req, res); if (!id) return;
  const parsed = body(presentationPatch, req, res); if (!parsed) return;
  await result(res, db.from("market_presentations").update({ ...parsed, updated_at: new Date().toISOString() }).eq("id", id).select(presentationColumns).single());
});
router.delete("/admin/market/presentations/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const id = pathId(req, res); if (!id) return;
  const { error } = await db.from("market_presentations").delete().eq("id", id);
  if (error) res.status(500).json({ error: error.message }); else res.status(204).end();
});
router.put("/admin/market/presentations/:id/published", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const id = pathId(req, res); if (!id) return;
  const parsed = body(publishedBody, req, res); if (!parsed) return;
  await result(res, db.from("market_presentations").update({ published: parsed.published, updated_at: new Date().toISOString() }).eq("id", id).select(presentationColumns).single());
});

router.get("/admin/market/overview/:period", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const period = z.enum(["mes", "trimestre", "ano"]).safeParse(req.params.period);
  if (!period.success) { res.status(400).json({ error: "Invalid period" }); return; }
  await result(res, db.from("market_overview").select(overviewColumns).eq("period", period.data).maybeSingle());
});
router.put("/admin/market/overview/:period", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const period = z.enum(["mes", "trimestre", "ano"]).safeParse(req.params.period);
  if (!period.success) { res.status(400).json({ error: "Invalid period" }); return; }
  const parsed = await overviewBodyFor(req, res); if (!parsed) return;
  const { period: _ignored, updated_at: _clientTimestamp, ...safe } = parsed;
  await result(res, db.from("market_overview").upsert({ ...safe, period: period.data, updated_at: new Date().toISOString() }, { onConflict: "period" }).select(overviewColumns).single());
});
router.get("/admin/market/permissions", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  await result(res, db.from("market_permissions").select(permissionColumns).order("sort_order", { ascending: true }));
});
router.post("/admin/market/permissions", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const parsed = body(permissionCreate, req, res); if (!parsed) return;
  await result(res, db.from("market_permissions").insert(parsed).select(permissionColumns).single(), 201);
});
router.patch("/admin/market/permissions/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const id = z.string().regex(/^[a-z0-9_]{1,80}$/).safeParse(req.params.id);
  if (!id.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const parsed = body(permissionPatch, req, res); if (!parsed) return;
  await result(res, db.from("market_permissions").update(parsed).eq("id", id.data).select(permissionColumns).single());
});
router.delete("/admin/market/permissions/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const id = z.string().regex(/^[a-z0-9_]{1,80}$/).safeParse(req.params.id);
  if (!id.success) { res.status(400).json({ error: "Invalid id" }); return; }
  const { error } = await db.from("market_permissions").delete().eq("id", id.data);
  if (error) res.status(500).json({ error: error.message }); else res.status(204).end();
});

const biTables = ["importadores", "exportadores", "produtores"] as const;
type BiKind = typeof biTables[number];
function biTable(kind: string): string | null {
  return biTables.includes(kind as BiKind) ? `bi_${kind}` : null;
}
router.get("/admin/market/bi/:kind", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const table = biTable(req.params.kind);
  if (!table) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const parsedLimit = z.coerce.number().int().min(1).max(500).safeParse(req.query.limit ?? 200);
  if (!parsedLimit.success) { res.status(400).json({ error: "Invalid limit" }); return; }
  const limit = parsedLimit.data;
  const { data, error } = await db.from(table).select(biColumns[req.params.kind]).order("name").limit(limit);
  if (error) res.status(500).json({ error: error.message }); else res.json({ items: data ?? [] });
});
router.post("/admin/market/bi/:kind", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const table = biTable(req.params.kind);
  if (!table) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const schema = biSchemas[req.params.kind]?.create;
  if (!schema) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const parsed = body(schema, req, res); if (!parsed) return;
  await result(res, db.from(table).insert(parsed).select(biColumns[req.params.kind]).single(), 201);
});
router.patch("/admin/market/bi/:kind/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const table = biTable(req.params.kind);
  if (!table) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const schema = biSchemas[req.params.kind]?.patch;
  if (!schema) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const id = pathId(req, res); if (!id) return;
  const parsed = body(schema, req, res); if (!parsed) return;
  await result(res, db.from(table).update(parsed).eq("id", id).select(biColumns[req.params.kind]).single());
});
router.delete("/admin/market/bi/:kind/:id", async (req, res) => {
  if (!await gate(req, res, "admin.market")) return;
  const table = biTable(req.params.kind);
  if (!table) { res.status(404).json({ error: "Unknown BI resource" }); return; }
  const id = pathId(req, res); if (!id) return;
  const { error } = await db.from(table).delete().eq("id", id);
  if (error) res.status(500).json({ error: error.message }); else res.status(204).end();
});

router.get("/admin/crm/companies", async (req, res) => {
  if (!await gate(req, res, "admin.crm_companies")) return;
  let query = db.from("company_pages").select("id,name,username,avatar_url,industry,location,plan,created_at,owner_id").order("created_at", { ascending: false }).limit(200);
  if (typeof req.query.search === "string" && req.query.search.trim()) {
    const search = z.string().trim().min(1).max(100).safeParse(req.query.search);
    if (!search.success) { res.status(400).json({ error: "Invalid search" }); return; }
    query = query.ilike("name", `%${search.data}%`);
  }
  const { data: companies, error } = await query;
  if (error) { res.status(500).json({ error: error.message }); return; }
  const rows = (companies ?? []) as any[];
  const ownerIds = [...new Set(rows.map(c => c.owner_id).filter(Boolean))];
  const ids = rows.map(c => c.id);
  const [{ data: profiles }, { data: admins }] = await Promise.all([
    ownerIds.length ? db.from("profiles").select("id,full_name,avatar_url,plan").in("id", ownerIds) : Promise.resolve({ data: [] }),
    ids.length ? db.from("company_page_admins").select("company_id").in("company_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const pm = new Map((profiles ?? []).map((p: any) => [p.id, p]));
  const counts = new Map<string, number>();
  (admins ?? []).forEach((a: any) => counts.set(a.company_id, (counts.get(a.company_id) ?? 0) + 1));
  res.json(rows.map(c => ({ ...c, owner_name: pm.get(c.owner_id)?.full_name ?? null, owner_avatar: pm.get(c.owner_id)?.avatar_url ?? null, owner_plan: pm.get(c.owner_id)?.plan ?? null, member_count: counts.get(c.id) ?? 0 })));
});
router.get("/admin/crm/companies/:id/members", async (req, res) => {
  if (!await gate(req, res, "admin.crm_companies")) return;
  const id = pathId(req, res); if (!id) return;
  const { data: rows, error } = await db.from("company_page_admins").select("company_id,user_id,role,added_at").eq("company_id", id).order("added_at", { ascending: true });
  if (error) { res.status(500).json({ error: error.message }); return; }
  const ids = (rows ?? []).map((r: any) => r.user_id);
  const { data: profiles } = ids.length ? await db.from("profiles").select("id,full_name,avatar_url,plan").in("id", ids) : { data: [] };
  const pm = new Map((profiles ?? []).map((p: any) => [p.id, p]));
  res.json((rows ?? []).map((r: any) => ({ ...r, full_name: pm.get(r.user_id)?.full_name ?? null, avatar_url: pm.get(r.user_id)?.avatar_url ?? null, member_plan: pm.get(r.user_id)?.plan ?? null })));
});

export default router;