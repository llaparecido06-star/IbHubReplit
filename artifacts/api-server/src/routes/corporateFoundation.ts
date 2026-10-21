import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { ListCorporateContractSummariesQueryParams } from "@workspace/api-zod";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import {
  AssignCorporateSeat, CreateCorporateDraft, CreateGuestDraft, Id,
  ReleaseCorporateSeat, ReviseCorporateDraft,
} from "../lib/corporateFoundationSchemas.js";
import {
  createGuestDraft, FoundationError, listCorporateDrafts, mutateCorporateDraft,
  readCorporateDraft, readGuestDraft, listCorporateSummaries, readCorporateCatalog,
} from "../lib/corporateFoundation.js";

const router = Router();
const prefix = "/admin/corporate-foundation";

/** No PII, provider errors or request bodies are written to logs. */
function failed(res: Response, error: unknown) {
  const status = error instanceof FoundationError ? error.status : 503;
  const messages: Record<number, string> = {
    400: "Dados inválidos para o rascunho.",
    403: "Sem autorização para esta operação.",
    404: "Rascunho não encontrado.",
    409: "Conflito de versão, licença ou solicitação. Atualize os dados antes de continuar.",
    503: "Base Corporativa indisponível. Nenhum sucesso foi confirmado; consulte antes de repetir.",
  };
  res.status(status).json({ error: messages[status] ?? messages[503] });
}

router.use(prefix, async (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const actorId = await resolveUserId(req, res);
    if (!actorId) return;
    if (!(await requireAdminPermission(req, res, actorId, "admin.crm_companies"))) return;
    const financialPermission = req.method === "GET" ? "finance.read" : "finance.manage";
    if (!(await requireAdminPermission(req, res, actorId, financialPermission))) return;
    res.locals.foundationActorId = actorId;
    next();
  } catch (error) { failed(res, error); }
});

function requestId(req: Request, res: Response): string | null {
  const parsed = Id.safeParse(req.get("Idempotency-Key"));
  if (!parsed.success) {
    res.status(400).json({ error: "Informe Idempotency-Key como UUID para repetir a mesma solicitação com segurança." });
    return null;
  }
  return parsed.data;
}

router.get(`${prefix}/contracts`, async (req, res) => {
  const query = z.object({ before: Id.optional() }).strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Filtro inválido." }); return; }
  try { res.json(await listCorporateDrafts(query.data.before)); }
  catch (error) { failed(res, error); }
});
router.get(`${prefix}/contract-summaries`, async (req, res) => {
  const query = ListCorporateContractSummariesQueryParams.strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Filtro inválido." }); return; }
  try { res.json(await listCorporateSummaries(query.data.before)); }
  catch (error) { failed(res, error); }
});
router.get(`${prefix}/catalog`, async (req, res) => {
  const query = z.object({}).strict().safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Filtro inválido." }); return; }
  try { res.json(await readCorporateCatalog()); }
  catch (error) { failed(res, error); }
});
router.get(`${prefix}/contracts/:id`, async (req, res) => {
  const id = Id.safeParse(req.params.id);
  if (!id.success) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await readCorporateDraft(id.data)); }
  catch (error) { failed(res, error); }
});

router.post(`${prefix}/contracts`, async (req, res) => {
  const body = CreateCorporateDraft.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Condições do contrato inválidas." }); return; }
  const key = requestId(req, res); if (!key) return;
  try {
    const result = await mutateCorporateDraft(res.locals.foundationActorId, key, "create", null, null, body.data);
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) { failed(res, error); }
});

for (const action of ["revise", "assign", "release"] as const) {
  const schema = action === "revise" ? ReviseCorporateDraft
    : action === "assign" ? AssignCorporateSeat : ReleaseCorporateSeat;
  router.post(`${prefix}/contracts/:id/${action}`, async (req, res) => {
    const id = Id.safeParse(req.params.id);
    const body = schema.safeParse(req.body);
    if (!id.success || !body.success) { res.status(400).json({ error: "Operação de rascunho inválida." }); return; }
    const key = requestId(req, res); if (!key) return;
    const { expected_version, ...payload } = body.data;
    try {
      res.json(await mutateCorporateDraft(
        res.locals.foundationActorId, key, action, id.data, expected_version,
        action === "revise" ? (payload as { terms: unknown }).terms : payload,
      ));
    } catch (error) { failed(res, error); }
  });
}
router.post(`${prefix}/guest-drafts`, async (req, res) => {
  const body = CreateGuestDraft.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Preparação de convidado inválida." }); return; }
  const key = requestId(req, res); if (!key) return;
  try {
    const result = await createGuestDraft(res.locals.foundationActorId, key, body.data);
    res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) { failed(res, error); }
});
router.get(`${prefix}/guest-drafts/:id`, async (req, res) => {
  const id = Id.safeParse(req.params.id);
  if (!id.success) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await readGuestDraft(id.data)); }
  catch (error) { failed(res, error); }
});

export default router;
