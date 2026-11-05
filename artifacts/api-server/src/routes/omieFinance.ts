import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { makeOmiePayoutsRouter } from "./omiePayouts.js";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { enqueueArtifact } from "../lib/artifactQueue.js";
import { omiePreviewDb } from "../lib/omiePreview.js";
import { OMIE_PREVIEW_JOB, OMIE_PREVIEW_TTL_MS, previewDto } from "../lib/omiePreviewJobs.js";
import { OMIE_CONFIGURATION } from "../lib/omiePreviewTypes.js";
import { makeOmieBatchesRouter } from "./omieBatches.js";
import { makeOmieAutomationRouter } from "./omieAutomation.js";
const uuid = z.string().uuid();
interface RouteDependencies {
  db?: ReturnType<typeof omiePreviewDb>;
  resolveActor?: typeof resolveUserId;
  requirePermission?: typeof requireAdminPermission;
  enqueue?: typeof enqueueArtifact;
  configured?: () => { omie: boolean; stripe: boolean };
}
export function makeOmieFinanceRouter(deps: RouteDependencies = {}) {
  const router = Router();
  router.use(makeOmieBatchesRouter(deps));
  router.use(makeOmieAutomationRouter(deps));
  router.use(makeOmiePayoutsRouter(deps));
  const configured = deps.configured ?? (() => ({
    omie: Boolean(process.env.OMIE_APP_KEY && process.env.OMIE_APP_SECRET),
    stripe: Boolean(process.env.STRIPE_NEW_SECRET_KEY),
  }));
  async function gate(req: Request, res: Response): Promise<string | null> {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    const actor = await (deps.resolveActor ?? resolveUserId)(req, res);
    if (!actor || !await (deps.requirePermission ?? requireAdminPermission)(req, res, actor, "finance.read")) return null;
    return actor;
  }
  const unavailable = (res: Response) => { res.status(503).json({ code: "preview_unavailable", error: "Prévia indisponível. Nenhum valor foi importado." }); };
  router.get("/admin/finance/omie", async (req, res): Promise<void> => {
    const actor = await gate(req, res); if (!actor) return;
    try {
      const db = deps.db ?? omiePreviewDb();
      const { data, error } = await db.from("artifact_queue").select("id,status,created_at,payload")
        .eq("type", OMIE_PREVIEW_JOB).eq("payload->>requestedBy", actor)
        .gte("created_at", new Date(Date.now() - OMIE_PREVIEW_TTL_MS).toISOString())
        .order("created_at", { ascending: false }).limit(1);
      if (error) { unavailable(res); return; }
      res.json({ mode: "read_only", configuration: OMIE_CONFIGURATION, available: configured(),
        previews: (data ?? []).map(row => previewDto(row)) });
    } catch { unavailable(res); }
  });
  router.post("/admin/finance/omie/previews", async (req, res): Promise<void> => {
    const actor = await gate(req, res); if (!actor) return;
    const body = z.object({ request_id: uuid }).strict().safeParse(req.body);
    if (!body.success) { res.status(400).json({ error: "Solicitação inválida." }); return; }
    if (!configured().omie || !configured().stripe) { unavailable(res); return; }
    try {
      const job = await (deps.enqueue ?? enqueueArtifact)({
        type: OMIE_PREVIEW_JOB, payload: { requestedBy: actor, requestId: body.data.request_id },
        idempotencyKey: `omie-preview:v1:${actor}:${body.data.request_id}`, maxAttempts: 1, priority: -10,
      });
      const preview = previewDto(job);
      if (preview.status === "expired") { res.status(410).json({ code: "preview_expired", error: "Prévia expirada. Gere uma nova solicitação." }); return; }
      res.status(202).json({ preview });
    } catch {
      res.status(502).json({ code: "preview_submission_unknown",
        error: "Não foi possível confirmar a solicitação. Tente novamente com a mesma solicitação." });
    }
  });
  router.get("/admin/finance/omie/previews/:id", async (req, res): Promise<void> => {
    const actor = await gate(req, res); if (!actor) return;
    const id = uuid.safeParse(req.params.id);
    if (!id.success) { res.status(400).json({ error: "Identificador inválido." }); return; }
    try {
      const { data, error } = await (deps.db ?? omiePreviewDb()).from("artifact_queue")
        .select("id,status,created_at,payload").eq("id", id.data).eq("type", OMIE_PREVIEW_JOB)
        .eq("payload->>requestedBy", actor).maybeSingle();
      if (error) { unavailable(res); return; }
      if (!data) { res.status(404).json({ error: "Prévia não encontrada." }); return; }
      const preview = previewDto(data);
      if (preview.status === "expired") { res.status(410).json({ code: "preview_expired", error: "Prévia expirada. Gere uma nova solicitação." }); return; }
      res.json({ preview });
    } catch { unavailable(res); }
  });
  return router;
}
export default makeOmieFinanceRouter();
