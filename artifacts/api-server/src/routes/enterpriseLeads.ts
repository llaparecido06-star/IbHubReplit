import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { CreateEnterpriseLeadBody, EnterpriseLeadStatus, UpdateEnterpriseLeadBody } from "../lib/enterpriseLeads.js";
import { requireAdminPermission } from "../lib/planCheck.js";

const router: IRouter = Router();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);


function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function getUserId(req: Request, res: Response): Promise<string | null> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing Authorization header" });
    return null;
  }
  const { data, error } = await supabaseAnon.auth.getUser(auth.slice(7));
  if (error || !data.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  return data.user.id;
}

async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await getUserId(req, res);
  if (!userId) return null;

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data || !(data as { is_admin: boolean }).is_admin) {
    res.status(403).json({ error: "Admin access required" });
    return null;
  }
  return userId;
}

async function requireEnterpriseLeadsAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await getUserId(req, res);
  if (!userId || !(await requireAdminPermission(req, res, userId, "admin.enterprise_leads"))) return null;
  return userId;
}

router.post("/enterprise-leads", async (req: Request, res: Response): Promise<void> => {
  const userId = await getUserId(req, res);
  if (!userId) return;

  const parsed = CreateEnterpriseLeadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados do formulário inválidos.", issues: parsed.error.flatten() });
    return;
  }

  const { data: existing, error: existingError } = await supabaseAdmin
    .from("enterprise_interest_leads")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (existingError) {
    req.log.error({ error: existingError.message, userId }, "Unable to check existing enterprise lead");
    res.status(500).json({ error: "Não foi possível enviar seu interesse agora." });
    return;
  }
  if (existing) {
    res.status(200).json({ lead: existing, alreadySubmitted: true });
    return;
  }

  const body = parsed.data;
  const { data, error } = await supabaseAdmin
    .from("enterprise_interest_leads")
    .insert({
      user_id: userId,
      full_name: body.fullName,
      company: body.company,
      cnpj: body.cnpj,
      email: body.email,
      phone: body.phone,
      preferred_contact: body.preferredContact,
      seats: body.seats,
      interest_message: body.interestMessage,
      status: "new",
    })
    .select("*")
    .single();

  if (error) {
    req.log.error({ error: error.message, userId }, "Unable to create enterprise lead");
    res.status(500).json({ error: "Não foi possível enviar seu interesse agora." });
    return;
  }

  res.status(201).json({ lead: data, alreadySubmitted: false });
});

router.get("/admin/enterprise-leads", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireEnterpriseLeadsAdmin(req, res);
  if (!adminId) return;

  const statusResult = EnterpriseLeadStatus.optional().safeParse(req.query.status);
  if (!statusResult.success) {
    res.status(400).json({ error: "Status inválido." });
    return;
  }
  const rawLimit = Number(req.query.limit ?? 200);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 500) : 200;

  let query = supabaseAdmin
    .from("enterprise_interest_leads")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (statusResult.data) query = query.eq("status", statusResult.data);

  const { data, error } = await query;
  if (error) {
    req.log.error({ error: error.message, adminId }, "Unable to list enterprise leads");
    res.status(500).json({ error: "Não foi possível carregar os interesses empresariais." });
    return;
  }
  res.json({ leads: data ?? [] });
});

router.patch("/admin/enterprise-leads/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await requireEnterpriseLeadsAdmin(req, res);
  if (!adminId) return;

  const id = getParam(req.params.id);
  if (!z.string().uuid().safeParse(id).success) {
    res.status(400).json({ error: "ID inválido." });
    return;
  }
  const parsed = UpdateEnterpriseLeadBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados de atualização inválidos.", issues: parsed.error.flatten() });
    return;
  }

  const update: Record<string, unknown> = {};
  if (parsed.data.status !== undefined) update.status = parsed.data.status;
  if (parsed.data.internalNotes !== undefined) update.internal_notes = parsed.data.internalNotes || null;

  const { data, error } = await supabaseAdmin
    .from("enterprise_interest_leads")
    .update(update)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) {
    req.log.error({ error: error.message, adminId, leadId: id }, "Unable to update enterprise lead");
    res.status(500).json({ error: "Não foi possível atualizar o interesse empresarial." });
    return;
  }
  if (!data) {
    res.status(404).json({ error: "Interesse empresarial não encontrado." });
    return;
  }
  res.json({ lead: data });
});

export default router;