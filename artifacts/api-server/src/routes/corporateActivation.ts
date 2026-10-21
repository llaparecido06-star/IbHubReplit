import { Router } from "express";
import { z } from "zod";
import { ActivateCorporateContractBody, GetMyCorporateAccessResponse } from "@workspace/api-zod";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { activateCorporate, readCorporateAccess } from "../lib/corporateAccess.js";
import { FoundationError } from "../lib/corporateFoundation.js";

const router = Router();
router.get("/corporate-access", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  const actor = await resolveUserId(req, res); if (!actor) return;
  if (Object.keys(req.query).length) { res.status(400).json({ error: "Consulta inválida." }); return; }
  try { res.json(GetMyCorporateAccessResponse.parse({ membership: await readCorporateAccess(actor) })); }
  catch { res.status(503).json({ error: "Não foi possível validar o vínculo Corporativo." }); }
});
router.post("/admin/corporate-foundation/contracts/:id/activate", async (req, res): Promise<void> => {
  res.set("Cache-Control", "no-store");
  const actor = await resolveUserId(req, res); if (!actor) return;
  if (!await requireAdminPermission(req, res, actor, "admin.crm_companies")
    || !await requireAdminPermission(req, res, actor, "finance.manage")) return;
  const id = z.string().uuid().safeParse(req.params.id);
  const key = z.string().uuid().safeParse(req.header("Idempotency-Key"));
  const body = ActivateCorporateContractBody.strict().safeParse(req.body);
  if (!id.success || !key.success || !body.success) {
    res.status(400).json({ error: "Dados de ativação inválidos." }); return;
  }
  try { res.json(await activateCorporate(actor, key.data, id.data, body.data.expected_version)); }
  catch (error) {
    const status = error instanceof FoundationError ? error.status : 503;
    res.status(status).json({ error: status === 409 ? "Contrato alterado, fora da vigência ou já ativado. Atualize e confira."
      : "Ativação não confirmada. Recupere a mesma solicitação antes de repetir." });
  }
});
export default router;
