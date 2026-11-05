import { Router, type Request, type Response } from "express";
import { PreviewOmiePayoutBody, ReconcileOmiePayoutBody, ReconcileOmiePayoutParams,
  ListOmiePayoutsResponse, PreviewOmiePayoutResponse } from "@workspace/api-zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { omiePreviewDb } from "../lib/omiePreview.js";
import { BatchError } from "../lib/omieBatchModel.js";
import { type BatchDb } from "../lib/omieBatchStore.js";
import { buildPayoutSnapshot, discoverPayouts } from "../lib/omiePayouts.js";
import { payoutFingerprint, type PayoutCase } from "../lib/omiePayoutModel.js";

export function makeOmiePayoutsRouter(deps: {
  db?: BatchDb; resolveActor?: typeof resolveUserId; requirePermission?: typeof requireAdminPermission;
  build?: typeof buildPayoutSnapshot; discover?: typeof discoverPayouts;
} = {}) {
  const r = Router(), path = "/admin/finance/omie/payouts", db = () => deps.db ?? omiePreviewDb();
  const known = new Set(["access_revoked","original_approver_required","payout_not_found","request_conflict",
    "payout_evidence_changed","payout_link_conflict"]);
  function storage(error: { code?: string; message?: string } | null) {
    if (!error) return;
    const code = error.code === "23505" ? "payout_link_conflict" : known.has(error.message ?? "") ? error.message! : "payout_storage_unavailable";
    throw new BatchError(code, code === "payout_storage_unavailable" ? 503
      : ["access_revoked","original_approver_required"].includes(code) ? 403 : code === "payout_not_found" ? 404 : 409);
  }
  async function step(args: Record<string, unknown>) {
    const result = await db().rpc("omie_payout_step", args); storage(result.error);
    if (!result.data) throw new BatchError("payout_storage_unavailable", 503);
    return result.data as PayoutCase;
  }
  async function gate(req: Request, res: Response, write = false) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    const actor = await (deps.resolveActor ?? resolveUserId)(req, res);
    const permission = deps.requirePermission ?? requireAdminPermission;
    if (!actor || !await permission(req, res, actor, "finance.read")
      || write && !await permission(req, res, actor, "finance.manage")) return null;
    return actor;
  }
  function fail(res: Response, e: unknown) {
    const b = e instanceof BatchError ? e : new BatchError("payout_read_not_confirmed", 503);
    res.status(b.status).json({ code: b.code, error:
      "Conciliação não confirmada. Preserve a solicitação e confira o estado. Nenhum crédito bancário foi criado." });
  }
  const output = (b: PayoutCase) => PreviewOmiePayoutResponse.parse({ case: b });
  async function uncertain(actor: string, b: PayoutCase, e: unknown) {
    await step({ p_actor: actor, p_id: b.id, p_action: "uncertain",
      p_code: e instanceof BatchError ? e.code : "payout_read_not_confirmed" });
  }
  r.get(`${path}/discover`, async (req, res): Promise<void> => {
    if (!await gate(req, res)) return;
    try {
      res.json(await (deps.discover ?? discoverPayouts)(req.query));
    } catch (e) {
      const b = e instanceof BatchError ? e : new BatchError("payout_discovery_unavailable", 503);
      res.status(b.status).json({ code: b.code, error: b.status === 400
        ? "Informe datas válidas e um período de até 92 dias."
        : "Busca de repasses indisponível. Nenhuma conciliação ou movimentação foi criada." });
    }
  });
  r.get(path, async (req, res): Promise<void> => {
    if (!await gate(req,res)) return;
    try {
      const result = await db().from("omie_payout_cases").select("*").order("updated_at", { ascending: false }).limit(100);
      storage(result.error);
      res.json(ListOmiePayoutsResponse.parse({ cases: result.data ?? [] }));
    } catch(e) { fail(res,e); }
  });
  r.post(path, async (req, res): Promise<void> => {
    const actor = await gate(req,res,true); if (!actor) return;
    const p = PreviewOmiePayoutBody.strict().safeParse(req.body);
    if (!p.success) { fail(res,new BatchError("invalid_request",400)); return; }
    let previous: PayoutCase | undefined;
    try {
      const result = await db().from("omie_payout_cases").select("*").eq("payout_id",p.data.payout_id)
        .eq("requested_by",actor).order("updated_at",{ascending:false}).limit(1);
      storage(result.error); previous = result.data?.[0] as PayoutCase | undefined;
      if (previous && (previous as PayoutCase & { request_id?: string }).request_id === p.data.request_id) {
        if (previous.snapshot.bankAccountId !== p.data.bank_account_id) throw new BatchError("request_conflict");
        res.json(output(previous)); return;
      }
      const snapshot = await (deps.build ?? buildPayoutSnapshot)(p.data.payout_id,p.data.bank_account_id);
      const b = await step({ p_actor: actor, p_action: "preview", p_request: p.data.request_id,
        p_snapshot: snapshot, p_fingerprint: payoutFingerprint(snapshot) });
      res.json(output(b));
    } catch(e) {
      // Never turn unavailable sources into evidence that the money was not deposited.
      if (previous) { try { await uncertain(actor,previous,e); } catch (x) { fail(res,x); return; } }
      fail(res,e);
    }
  });
  r.post(`${path}/:id/reconcile`, async (req, res): Promise<void> => {
    const actor = await gate(req,res,true); if (!actor) return;
    const p = ReconcileOmiePayoutBody.strict().safeParse(req.body), id = ReconcileOmiePayoutParams.safeParse(req.params);
    if (!p.success || !id.success || !p.data.bank_destination_reviewed || p.data.note.trim().length < 20) {
      fail(res,new BatchError("explicit_confirmation_required",400)); return;
    }
    let b: PayoutCase | undefined;
    try {
      const result = await db().from("omie_payout_cases").select("*").eq("id",id.data.id).maybeSingle();
      storage(result.error);
      if (!result.data) throw new BatchError("payout_not_found",404);
      b = result.data as PayoutCase;
      if (b.requested_by !== actor) { b = undefined; throw new BatchError("original_approver_required",403); }
      if (b.fingerprint !== p.data.fingerprint) throw new BatchError("payout_evidence_changed");
      // Same sources are reread before the nominal approval. No external financial mutation exists here.
      const snapshot = await (deps.build ?? buildPayoutSnapshot)(b.payout_id,b.snapshot.bankAccountId);
      const fingerprint = payoutFingerprint(snapshot);
      if (fingerprint !== b.fingerprint || snapshot.reasons.length) {
        await uncertain(actor,b,new BatchError("payout_evidence_changed"));
        fail(res,new BatchError("payout_evidence_changed")); return;
      }
      const done = await step({ p_actor: actor, p_action: "reconcile", p_id: b.id,
        p_snapshot: snapshot, p_fingerprint: fingerprint, p_expected: p.data.fingerprint, p_note: p.data.note.trim() });
      res.json(output(done));
    } catch(e) {
      if (b) { try { await uncertain(actor,b,e); } catch(x) { fail(res,x); return; } }
      fail(res,e);
    }
  });
  return r;
}
