import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { omiePreviewDb } from "../lib/omiePreview.js";
import { OMIE_PREVIEW_JOB, previewDto } from "../lib/omiePreviewJobs.js";
import { createBatchSchema, buildBatchPlan, fingerprintPlan, batchDto, BatchError, BATCH_FRESH_MS, type BatchRecord } from "../lib/omieBatchModel.js";
import { readBatch, batchRpc, batchDbError, type BatchDb } from "../lib/omieBatchStore.js";

export function makeOmieBatchesRouter(deps: {
  db?: BatchDb; resolveActor?: typeof resolveUserId; requirePermission?: typeof requireAdminPermission;
} = {}) {
  const router = Router(), path = "/admin/finance/omie/batches";
  const getDb = () => deps.db ?? omiePreviewDb();
  async function gate(req: Request, res: Response, write = false) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    const actor = await (deps.resolveActor ?? resolveUserId)(req, res);
    const permission = deps.requirePermission ?? requireAdminPermission;
    if (!actor || !await permission(req, res, actor, "finance.read")) return null;
    if (write && !await permission(req, res, actor, "finance.manage")) return null;
    return actor;
  }
  const fail = (res: Response, e: unknown) => {
    const error = e instanceof BatchError ? e : new BatchError("batch_unavailable", 503);
    res.status(error.status).json({ code: error.code,
      error: error.status === 503 ? "Lotes indisponíveis. Verifique a migração administrativa; nenhum novo envio foi confirmado."
        : "Operação não confirmada. Revise o lote e a permissão antes de continuar." });
  };
  router.get(path, async (req, res): Promise<void> => {
    if (!await gate(req, res)) return;
    try {
      const r = await getDb().from("omie_finance_batches").select("*").order("created_at", { ascending: false }).limit(50);
      if (r.error) batchDbError(r.error);
      res.json({ batches: ((r.data ?? []) as BatchRecord[]).map(batchDto) });
    } catch (e) { fail(res, e); }
  });
  router.get(`${path}/:id`, async (req, res): Promise<void> => {
    if (!await gate(req, res)) return;
    try {
      const id = z.string().uuid().parse(req.params.id);
      res.json({ batch: batchDto(await readBatch(getDb(), id)) });
    } catch (e) { fail(res, e instanceof z.ZodError ? new BatchError("invalid_request", 400) : e); }
  });
  router.post(path, async (req, res): Promise<void> => {
    const actor = await gate(req, res, true); if (!actor) return;
    const body = createBatchSchema.safeParse(req.body);
    if (!body.success) { fail(res, new BatchError("invalid_request", 400)); return; }
    try {
      const db = getDb();
      const r = await db.from("artifact_queue").select("id,status,created_at,payload")
        .eq("id", body.data.preview_id).eq("type", OMIE_PREVIEW_JOB).eq("payload->>requestedBy", actor).maybeSingle();
      if (r.error) batchDbError(r.error);
      if (!r.data) throw new BatchError("fresh_preview_required");
      const preview = previewDto(r.data);
      if (preview.status !== "ready" || !preview.result) throw new BatchError("fresh_preview_required");
      const plan = buildBatchPlan(preview.result, body.data.items);
      const b = await batchRpc(db, "omie_finance_create", { p_actor: actor, p_request: body.data.request_id,
        p_preview: preview.id, p_plan: plan, p_fingerprint: fingerprintPlan(plan),
        p_expires: new Date(Date.parse(preview.result.asOf) + BATCH_FRESH_MS).toISOString() });
      if (!b?.id) throw new BatchError("batch_creation_not_confirmed", 503);
      res.status(201).json({ batch: batchDto(b) });
    } catch (e) { fail(res, e); }
  });
  router.post(`${path}/:id/approve`, async (req, res): Promise<void> => {
    const actor = await gate(req, res, true); if (!actor) return;
    const parsed = z.object({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      confirm: z.literal("IMPORTAR LOTE") }).strict().safeParse(req.body);
    const id = z.string().uuid().safeParse(req.params.id);
    if (!parsed.success || !id.success) { fail(res, new BatchError("explicit_confirmation_required", 400)); return; }
    try {
      const b = await batchRpc(getDb(), "omie_finance_approve", { p_actor: actor, p_batch: id.data,
        p_fingerprint: parsed.data.fingerprint });
      if (!b?.id) throw new BatchError("approval_not_confirmed", 503);
      res.status(202).json({ batch: batchDto(b) });
    } catch (e) { fail(res, e); }
  });
  router.post(`${path}/:id/recover`, async (req, res): Promise<void> => {
    const actor = await gate(req, res, true); if (!actor) return;
    const parsed = z.object({ request_id: z.string().uuid(), confirm: z.literal("RECUPERAR LOTE") }).strict().safeParse(req.body);
    const id = z.string().uuid().safeParse(req.params.id);
    if (!parsed.success || !id.success) { fail(res, new BatchError("explicit_confirmation_required", 400)); return; }
    try {
      const b = await batchRpc(getDb(), "omie_finance_recover", { p_actor: actor, p_batch: id.data, p_request: parsed.data.request_id });
      if (!b?.id) throw new BatchError("recovery_not_confirmed", 503);
      res.status(202).json({ batch: batchDto(b) });
    } catch (e) { fail(res, e); }
  });
  return router;
}
