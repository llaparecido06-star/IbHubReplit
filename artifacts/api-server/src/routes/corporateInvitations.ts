import { Router, type Response } from "express";
import { z } from "zod";
import {
  ManageCorporateInvitationBody, AcceptCorporateInvitationBody,
} from "@workspace/api-zod";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { FoundationError } from "../lib/corporateFoundation.js";
import { readCorporateBeneficiaries, mutateCorporateInvitation, readMyCorporateInvitations } from "../lib/corporateInvitations.js";

const router = Router();
const id = z.string().uuid();
const prefix = "/admin/corporate-foundation/contracts";
function failed(res: Response, error: unknown) {
  const status = error instanceof FoundationError ? error.status : 503;
  const messages: Record<number, string> = {
    400: "Dados do convite inválidos.",
    401: "Entre na sua conta para continuar.",
    403: "Sem autorização ou e-mail do destinatário não confirmado.",
    404: "Contrato ou convite não encontrado.",
    409: "Convite, licença ou versão em conflito. Atualize antes de continuar. Para reenviar, aguarde pelo menos 1 minuto.",
    503: "Não foi possível confirmar o resultado. Repita a mesma solicitação, sem criar outro convite.",
  };
  res.status(status).json({ error: messages[status] ?? messages[503] });
}
router.use((req, res, next) => {
  if (req.path.startsWith("/corporate-invitations") || req.path.startsWith(prefix)) res.setHeader("Cache-Control", "no-store");
  next();
});
router.get(`${prefix}/:id/beneficiaries`, async (req, res) => {
  try {
    const actor = await resolveUserId(req, res); if (!actor) return;
    if (!await requireAdminPermission(req, res, actor, "admin.crm_companies")
      || !await requireAdminPermission(req, res, actor, "finance.read")) return;
    const parsed = id.safeParse(req.params.id);
    if (!parsed.success || Object.keys(req.query).length) { res.status(400).json({ error: "Identificador ou filtro inválido." }); return; }
    res.json(await readCorporateBeneficiaries(parsed.data));
  } catch (error) { failed(res, error); }
});
router.post(`${prefix}/:id/invitations/:action`, async (req, res) => {
  try {
    const actor = await resolveUserId(req, res); if (!actor) return;
    if (!await requireAdminPermission(req, res, actor, "admin.crm_companies")
      || !await requireAdminPermission(req, res, actor, "finance.manage")) return;
    const contract = id.safeParse(req.params.id), key = id.safeParse(req.header("Idempotency-Key"));
    const action = z.enum(["invite", "replace", "resend", "cancel"]).safeParse(req.params.action);
    const body = ManageCorporateInvitationBody.strict().safeParse(req.body);
    if (!contract.success || !key.success || !action.success || !body.success) {
      res.status(400).json({ error: "Solicitação inválida." }); return;
    }
    const { expected_version, email, seat_number, invitation_id } = body.data;
    if (["invite", "replace"].includes(action.data)
      ? email === undefined || seat_number === undefined || invitation_id !== undefined
      : !invitation_id || email !== undefined || seat_number !== undefined) {
      res.status(400).json({ error: "Campos incompatíveis com a ação do convite." }); return;
    }
    res.json(await mutateCorporateInvitation({
      actorId: actor, requestId: key.data, action: action.data, contractId: contract.data,
      invitationId: invitation_id ?? null, expectedVersion: expected_version,
      payload: ["invite", "replace"].includes(action.data) ? { email: email!.trim().toLowerCase(), seat_number } : {},
    }));
  } catch (error) { failed(res, error); }
});
router.get("/corporate-invitations", async (req, res) => {
  try {
    const actor = await resolveUserId(req, res); if (!actor) return;
    if (Object.keys(req.query).length) { res.status(400).json({ error: "Filtro inválido." }); return; }
    res.json(await readMyCorporateInvitations(actor));
  } catch (error) { failed(res, error); }
});
router.post("/corporate-invitations/:id/accept", async (req, res) => {
  try {
    const actor = await resolveUserId(req, res); if (!actor) return;
    const invitation = id.safeParse(req.params.id), key = id.safeParse(req.header("Idempotency-Key"));
    const body = AcceptCorporateInvitationBody.strict().safeParse(req.body);
    if (!invitation.success || !key.success || !body.success) { res.status(400).json({ error: "Solicitação inválida." }); return; }
    res.json(await mutateCorporateInvitation({
      actorId: actor, requestId: key.data, action: "accept", contractId: null,
      invitationId: invitation.data, expectedVersion: body.data.expected_version, payload: {},
    }));
  } catch (error) { failed(res, error); }
});
export default router;
