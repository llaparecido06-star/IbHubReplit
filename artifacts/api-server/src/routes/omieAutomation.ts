import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { omiePreviewDb } from "../lib/omiePreview.js";
import { batchDbError, type BatchDb } from "../lib/omieBatchStore.js";
import { assertPreviewUsable, BatchError } from "../lib/omieBatchModel.js";
import { autoRpc, readAutoControl, verifyAutomaticDestination } from "../lib/omieAutomation.js";
import { autoCaseDto, type AutoCase, type AutoControl } from "../lib/omieAutomationModel.js";
import { OMIE_PREVIEW_JOB } from "../lib/omiePreviewJobs.js";
import type { OmiePreviewResult } from "../lib/omiePreviewTypes.js";
import { OMIE_FISCAL_SERVICE } from "../lib/omieFiscalModel.js";

const input = z.object({ request_id: z.string().uuid(), action: z.enum(["activate", "pause", "resume"]),
  preview_id: z.string().uuid().optional(), flow_reviewed: z.literal(true).optional(),
  confirm: z.enum(["ATIVAR NOVAS VENDAS", "PAUSAR AUTOMACAO", "RETOMAR AUTOMACAO"]) }).strict();
const phrases = { activate: "ATIVAR NOVAS VENDAS", pause: "PAUSAR AUTOMACAO", resume: "RETOMAR AUTOMACAO" };
interface Deps { db?: BatchDb; resolveActor?: typeof resolveUserId; requirePermission?: typeof requireAdminPermission;
  verifyDestination?: typeof verifyAutomaticDestination }
export function makeOmieAutomationRouter(deps: Deps = {}) {
  const r = Router(), path = "/admin/finance/omie/automation";
  async function gate(req: Request, res: Response, manage = false) {
    res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    const actor = await (deps.resolveActor ?? resolveUserId)(req, res);
    const allow = deps.requirePermission ?? requireAdminPermission;
    if (!actor || !await allow(req, res, actor, "finance.read") || manage && !await allow(req, res, actor, "finance.manage")) return null;
    return actor;
  }
  function fail(res: Response, e: unknown) {
    const error = e instanceof BatchError ? e : new BatchError("batch_storage_unavailable", 503);
    res.status(error.status).json({ code: error.code, error: "Não foi possível confirmar a operação financeira. Atualize o estado e preserve a solicitação." });
  }
  r.get(path, async (req, res) => {
    if (!await gate(req, res)) return;
    try {
      const db = deps.db ?? omiePreviewDb(), control = await readAutoControl(db);
      const cases = await db.from("omie_finance_events").select("*").order("created_at", { ascending: false }).limit(100);
      if (cases.error) batchDbError(cases.error);
      res.json({ control, cases: ((cases.data ?? []) as AutoCase[]).map(autoCaseDto) });
    } catch(e) { fail(res, e); }
  });
  r.post(`${path}/configure`, async (req, res) => {
    const actor = await gate(req, res, true); if (!actor) return;
    const p = input.safeParse(req.body);
    if (!p.success || p.data.confirm !== phrases[p.data.action]) { res.status(400).json({ code: "invalid_confirmation" }); return; }
    try {
      const db = deps.db ?? omiePreviewDb();
      let context: OmiePreviewResult["financialContext"] = undefined;
      let webhook: AutoControl["webhook"] = null;
      if (p.data.action !== "pause") {
        if (!p.data.flow_reviewed || !p.data.preview_id) throw new BatchError("final_review_required", 400);
        const preview = await db.from("artifact_queue").select("payload").eq("id", p.data.preview_id)
          .eq("type", OMIE_PREVIEW_JOB).eq("payload->>requestedBy", actor).eq("status", "completed").maybeSingle();
        if (preview.error) batchDbError(preview.error);
        const result = preview.data?.payload?.result as OmiePreviewResult | undefined;
        if (!result) throw new BatchError("fresh_preview_required");
        assertPreviewUsable(result); context = result.financialContext;
        const prior = await readAutoControl(db);
        webhook = await (deps.verifyDestination ?? verifyAutomaticDestination)(p.data.action === "resume" ? prior.webhook : undefined);
      }
      const control = await autoRpc<AutoControl>(db, "omie_automation_configure", {
        p_actor: actor, p_request: p.data.request_id, p_action: p.data.action,
        p_context: context ?? null, p_preview: p.data.preview_id ?? null,
        p_webhook: webhook,
      });
      res.json({ control });
    } catch(e) { fail(res, e); }
  });
  r.post(`${path}/cases/:id/recover`, async (req, res) => {
    const actor = await gate(req, res, true); if (!actor) return;
    const id = z.string().uuid().safeParse(req.params.id);
    const body = z.object({ request_id: z.string().uuid(), confirm: z.literal("RECUPERAR AUTOMACAO") }).strict().safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ code: "invalid_confirmation" }); return; }
    try {
      const item = await autoRpc<AutoCase>(deps.db ?? omiePreviewDb(), "omie_automation_recover", {
        p_actor: actor, p_event: id.data, p_request: body.data.request_id,
      });
      res.status(202).json({ case: autoCaseDto(item) });
    } catch(e) { fail(res, e); }
  });
  r.get(`${path}/fiscal`, async (req, res) => {
    if (!await gate(req, res)) return;
    try {
      const db = deps.db ?? omiePreviewDb();
      const control = await readAutoControl(db);
      const result = await db.from("omie_fiscal_orders")
        .select("id,batch_id,payment_id,status,attempted,order_id,code,created_at,updated_at,history,lease_until")
        .order("created_at", { ascending: false }).limit(100);
      if (result.error) batchDbError(result.error);
      res.json({ mode: control.mode, service: OMIE_FISCAL_SERVICE, orders: result.data ?? [],
        automaticEmission: false, generatesReceivable: false, historicalBackfill: false });
    } catch(e) { fail(res, e); }
  });
  r.post(`${path}/fiscal/:id/recover`, async (req, res) => {
    const actor = await gate(req, res, true); if (!actor) return;
    const id = z.string().uuid().safeParse(req.params.id);
    const body = z.object({ request_id: z.string().uuid(),
      confirm: z.literal("RECUPERAR PREPARACAO FISCAL") }).strict().safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ code: "invalid_confirmation" }); return; }
    try {
      const record = await autoRpc(deps.db ?? omiePreviewDb(), "omie_fiscal_step", {
        p_id: id.data, p_action: "recover", p_actor: actor, p_request: body.data.request_id,
      });
      res.status(202).json({ order: record });
    } catch(e) { fail(res, e); }
  });
  return r;
}
