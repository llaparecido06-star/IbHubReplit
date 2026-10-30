import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { commsDb, createCommsDraft, customerHasModule, queueCommsDeliveries } from "../lib/customerComms.js";
import { safeCommsPath } from "../lib/customerCommsPolicy.js";

const router = Router();
const uuid = z.string().uuid();
const draft = z.object({
  module: z.enum(["ai", "market", "presentations"]), source_key: z.string().trim().min(1).max(200),
  version: z.string().trim().min(1).max(100), title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  path: z.string().max(500).refine(safeCommsPath),
});
async function gate(req: Request, res: Response) {
  const actor = await resolveUserId(req, res);
  if (!actor || !await requireAdminPermission(req, res, actor, "admin.crm")) return null;
  res.setHeader("Cache-Control", "private, no-store");
  return actor;
}
function unavailable(res: Response) {
  res.status(503).json({ error: "Comunicações indisponíveis. Confirme a configuração e a migration v214." });
}
router.get("/admin/customer-comms", async (req, res) => {
  if (!await gate(req, res)) return;
  const db = commsDb();
  const [settings, enrolled, releases, ...counts] = await Promise.all([
    db.from("customer_comms_settings").select("enabled_at").single(),
    db.from("customer_engagement").select("user_id", { count: "exact", head: true }),
    db.from("customer_comms_releases").select("*").order("created_at", { ascending: false }).limit(100),
    ...["queued","accepted","skipped","failed"].map(status => db.from("customer_comms_deliveries")
      .select("id", { count: "exact", head: true }).eq("status", status)),
  ]);
  if ([settings,enrolled,releases,...counts].some(x => x.error)) { unavailable(res); return; }
  res.json({ enabled: !!settings.data?.enabled_at, enrolled: enrolled.count ?? 0, releases: releases.data,
    deliveries: Object.fromEntries(["queued","accepted","skipped","failed"].map((s,i) => [s,counts[i].count ?? 0])) });
});
router.post("/admin/customer-comms/enable", async (req, res) => {
  const actor = await gate(req, res); if (!actor) return;
  if (req.body?.confirmed !== true) { res.status(400).json({ error: "Confirmação obrigatória." }); return; }
  const result = await commsDb().rpc("customer_comms_enable", { p_actor: actor });
  if (result.error) { unavailable(res); return; } res.json(result.data);
});
router.post("/admin/customer-comms", async (req, res) => {
  const actor = await gate(req, res); if (!actor) return;
  const input = draft.safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: "Confira os campos e o caminho interno da atualização." }); return; }
  try { res.status(201).json({ release: await createCommsDraft({ ...input.data, created_by: actor }) }); }
  catch { unavailable(res); }
});
router.get("/admin/customer-comms/:id/preview", async (req, res) => {
  const actor = await gate(req, res); if (!actor) return;
  if (!uuid.safeParse(req.params.id).success) { res.status(400).json({ error: "Atualização inválida." }); return; }
  const db = commsDb();
  try {
    const release = await db.from("customer_comms_releases").select("*").eq("id", req.params.id).single();
    if (release.error || !release.data) throw Error();
    const r = release.data;
    if (r.status !== "draft") { res.status(409).json({ error: "Atualização já aprovada." }); return; }
    // Reuse a completed preview after a browser timeout; do not recompute/send.
    const cached = await db.from("customer_comms_previews").select("*").eq("actor_id", actor)
      .eq("release_id", r.id).gt("expires_at", new Date().toISOString()).is("approved_at", null)
      .order("expires_at", { ascending: false }).limit(1).maybeSingle();
    if (cached.error) throw Error();
    let preview = cached.data;
    if (!preview) {
      const audience: string[] = [];
      for (let offset = 0; ; offset += 100) {
        const page = await db.from("profiles").select("id").order("id").range(offset, offset + 99);
        if (page.error) throw Error();
        const rows = page.data ?? [];
        for (let i = 0; i < rows.length; i += 10) {
          const eligible = await Promise.all(rows.slice(i,i+10).map(async p =>
            await customerHasModule(p.id, r.module) ? p.id : null));
          audience.push(...eligible.filter((id): id is string => id !== null));
        }
        if (rows.length < 100) break;
      }
      const saved = await db.from("customer_comms_previews").insert({
        release_id: r.id, actor_id: actor, audience,
      }).select("*").single();
      if (saved.error) throw Error(); preview = saved.data;
    }
    res.json({ release_id: r.id, version: r.version, audience_count: preview.audience.length,
      expires_at: preview.expires_at, preview_id: preview.id,
      example: { subject: r.title, body: r.body, path: r.path }, cc: true });
  } catch { unavailable(res); }
});
router.post("/admin/customer-comms/:id/approve", async (req, res) => {
  const actor = await gate(req, res); if (!actor) return;
  const input = z.object({ preview_id: uuid, confirmation_count: z.number().int().positive(), confirmed: z.literal(true) }).safeParse(req.body);
  if (!input.success || !uuid.safeParse(req.params.id).success) { res.status(400).json({ error: "Confirmação inválida." }); return; }
  const result = await commsDb().rpc("customer_comms_approve", { p_actor: actor, p_release: req.params.id,
    p_preview: input.data.preview_id, p_count: input.data.confirmation_count });
  if (result.error) { res.status(["40001","22023"].includes(result.error.code) ? 409 : 503)
    .json({ error: "Não foi possível confirmar. Atualize a prévia ou tente novamente com a mesma solicitação." }); return; }
  // The committed recipient outbox is repaired by the periodic scanner on failure.
  try { await queueCommsDeliveries(); } catch { /* approved state remains durable */ }
  res.json(result.data);
});
export default router;
