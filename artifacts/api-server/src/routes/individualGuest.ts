import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";
import { getGuestProgram, getIndividualGuestStatus, manageIndividualGuest, IndividualGuestError } from "../lib/individualGuest.js";

const router = Router();
const id = z.string().uuid();
const version = z.number().int().positive();
const schemas = {
  invite: z.object({ expected_version: version, guest_username: z.string().trim().regex(/^[a-zA-Z0-9_.-]{1,64}$/) }).strict(),
  accept: z.object({ expected_version: version }).strict(),
  decline: z.object({ expected_version: version }).strict(),
  revoke: z.object({ expected_version: version }).strict(),
  leave: z.object({ expected_version: version }).strict(),
};
function failure(res: Response, err: unknown) {
  const error = err instanceof IndividualGuestError ? err : new IndividualGuestError();
  res.status(error.status).json({ code: error.status === 503 ? "GUEST_UNAVAILABLE" : "GUEST_REQUEST_REJECTED", error: error.message });
}
async function administrator(req: Request, res: Response, actorId: string) {
  return await requireAdminPermission(req, res, actorId, "admin.crm_companies")
    && await requireAdminPermission(req, res, actorId, "finance.manage");
}
router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
router.get("/individual-guest/status", async (req, res) => {
  const actor = await resolveUserId(req, res); if (!actor) return;
  try { res.json(await getIndividualGuestStatus(actor)); } catch (err) { failure(res, err); }
});
for (const [action, schema] of Object.entries(schemas)) {
  router.post(`/individual-guest/:id/${action}`, async (req, res) => {
    const actor = await resolveUserId(req, res); if (!actor) return;
    const parsedId = id.safeParse(req.params.id), key = id.safeParse(req.header("Idempotency-Key")), body = schema.safeParse(req.body);
    if (!parsedId.success || !key.success || !body.success) { res.status(400).json({ error: "Solicitação inválida." }); return; }
    try {
      res.json(await manageIndividualGuest({ actorId: actor, requestId: key.data, action,
        agreementId: parsedId.data, payload: body.data }));
    } catch (err) { failure(res, err); }
  });
}
router.get("/admin/individual-guest/program", async (req, res) => {
  const actor = await resolveUserId(req, res); if (!actor || !await administrator(req, res, actor)) return;
  try { res.json(await getGuestProgram()); } catch (err) { failure(res, err); }
});
router.post("/admin/individual-guest/program", async (req, res) => {
  const actor = await resolveUserId(req, res); if (!actor || !await administrator(req, res, actor)) return;
  const key = id.safeParse(req.header("Idempotency-Key")), body = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
  if (!key.success || !body.success) { res.status(400).json({ error: "Solicitação inválida." }); return; }
  try { res.json(await manageIndividualGuest({ actorId: actor, requestId: key.data, action: "program", payload: body.data })); }
  catch (err) { failure(res, err); }
});
router.post("/admin/individual-guest/authorize", async (req, res) => {
  const actor = await resolveUserId(req, res); if (!actor || !await administrator(req, res, actor)) return;
  const key = id.safeParse(req.header("Idempotency-Key")), body = z.object({
    owner_user_id: id, eligibility_source: z.enum(["new_individual", "courtesy_explicit"]),
    source_reference: z.string().trim().min(1).max(200),
  }).strict().safeParse(req.body);
  if (!key.success || !body.success) { res.status(400).json({ error: "Solicitação inválida." }); return; }
  try { res.json(await manageIndividualGuest({ actorId: actor, requestId: key.data, action: "authorize", payload: body.data })); }
  catch (err) { failure(res, err); }
});
export default router;
