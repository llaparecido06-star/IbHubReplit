import { Router, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { requireAdmin, resolveUserId } from "../lib/planCheck.js";

const router = Router();
const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const ADMIN_PERMISSION_KEYS = [
  "admin.dashboard", "admin.logs", "admin.momentos", "admin.eventos", "admin.marketplace",
  "admin.wine_import", "admin.market", "admin.market_ai_credits", "admin.market_ai",
  "admin.market_ai_audit", "admin.market_ai_feedback", "admin.companies_feed", "admin.articles",
  "admin.presentation_slides", "admin.publications", "admin.moderation", "admin.campaigns",
  "admin.crm_users", "admin.event_registrations", "admin.crm_companies", "admin.badges",
  "admin.referrals", "finance.read", "finance.manage", "admin.plan_builder",
  "admin.enterprise_leads", "admin.communication", "admin.settings",
] as const;
const RoleBody = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  permissions: z.array(z.enum(ADMIN_PERMISSION_KEYS)).max(ADMIN_PERMISSION_KEYS.length).default([]),
});
const UserBody = z.object({ user_id: z.string().uuid() });

function normalizedPermissions(permissions: readonly string[]) {
  const normalized = new Set(permissions);
  if (normalized.has("finance.manage")) normalized.add("finance.read");
  return [...normalized];
}

async function superAdmin(req: Request, res: Response): Promise<string | null> {
  const id = await resolveUserId(req, res);
  if (!id || !(await requireAdmin(req, res, id))) return null;
  return id;
}

async function authUsers(): Promise<Map<string, { email: string | null }>> {
  const result = new Map<string, { email: string | null }>();
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const user of data.users) result.set(user.id, { email: user.email ?? null });
    if (data.users.length < 1000) break;
  }
  return result;
}

async function rolePayload(role: any): Promise<any> {
  const { data: permissions, error: permissionError } = await db
    .from("admin_role_permissions").select("permission_key").eq("role_id", role.id).order("permission_key");
  if (permissionError) throw permissionError;
  const { data: assignments, error: assignmentError } = await db
    .from("admin_user_roles").select("user_id").eq("role_id", role.id);
  if (assignmentError) throw assignmentError;
  const ids = (assignments ?? []).map((a: any) => a.user_id);
  const { data: profiles, error: profileError } = ids.length
    ? await db.from("profiles").select("id,full_name").in("id", ids)
    : { data: [], error: null };
  if (profileError) throw profileError;
  const emails = await authUsers();
  return {
    ...role,
    permissions: (permissions ?? []).map((p: any) => p.permission_key),
    users: (profiles ?? []).map((p: any) => ({ id: p.id, full_name: p.full_name, email: emails.get(p.id)?.email ?? null })),
  };
}

async function listRoles(): Promise<any[]> {
  const { data, error } = await db.from("admin_roles").select("id,name,description,created_at,updated_at").order("name");
  if (error) throw error;
  return Promise.all((data ?? []).map(rolePayload));
}

router.get("/admin/access/me", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  const { data: profile, error: profileError } = await db.from("profiles").select("id,full_name,is_admin").eq("id", userId).maybeSingle();
  if (profileError || !profile) { res.status(404).json({ error: "Profile not found" }); return; }
  if (profile.is_admin) {
    res.json({ is_super_admin: true, permissions: [], roles: [] });
    return;
  }
  const { data: assignments, error } = await db.from("admin_user_roles").select("role_id").eq("user_id", userId);
  if (error) { res.status(500).json({ error: error.message }); return; }
  const roles: any[] = [];
  for (const assignment of assignments ?? []) {
    const { data: role } = await db.from("admin_roles").select("id,name,description,created_at,updated_at").eq("id", assignment.role_id).maybeSingle();
    if (role) roles.push(await rolePayload(role));
  }
  const permissions = [...new Set(roles.flatMap((role) => role.permissions as string[]))];
  res.json({ is_super_admin: !!profile.is_admin, permissions, roles: roles.map(({ id, name }) => ({ id, name })) });
});

router.get("/admin/access/roles", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  try { res.json({ roles: await listRoles() }); } catch (e) { res.status(500).json({ error: e instanceof Error ? e.message : "Failed to load roles" }); }
});

router.post("/admin/access/roles", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  const parsed = RoleBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { name, description } = parsed.data;
  const permissions = normalizedPermissions(parsed.data.permissions);
  const { data: role, error } = await db.from("admin_roles").insert({ name, description: description ?? null }).select("id,name,description,created_at,updated_at").single();
  if (error || !role) { res.status(error?.code === "23505" ? 409 : 500).json({ error: error?.message ?? "Failed to create role" }); return; }
  if (permissions.length) {
    const { error: permissionError } = await db.from("admin_role_permissions").insert(permissions.map(permission_key => ({ role_id: role.id, permission_key })));
    if (permissionError) { await db.from("admin_roles").delete().eq("id", role.id); res.status(500).json({ error: permissionError.message }); return; }
  }
  res.status(201).json({ role: await rolePayload(role) });
});

router.patch("/admin/access/roles/:roleId", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  const parsed = RoleBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { name, description } = parsed.data;
  const permissions = normalizedPermissions(parsed.data.permissions);
  const { data: role, error } = await db.rpc("update_admin_role", {
    p_role_id: req.params.roleId,
    p_name: name,
    p_description: description ?? null,
    p_permissions: permissions,
  }).maybeSingle();
  if (error || !role) { res.status(error ? 500 : 404).json({ error: error?.message ?? "Role not found" }); return; }
  res.json({ role: await rolePayload(role) });
});

router.delete("/admin/access/roles/:roleId", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  const { error } = await db.from("admin_roles").delete().eq("id", req.params.roleId);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true });
});

router.post("/admin/access/roles/:roleId/users", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  const parsed = UserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const { error } = await db.from("admin_user_roles").upsert({ role_id: req.params.roleId, user_id: parsed.data.user_id }, { onConflict: "role_id,user_id" });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true, roles: await listRoles() });
});

router.delete("/admin/access/roles/:roleId/users/:userId", async (req, res) => {
  if (!await superAdmin(req, res)) return;
  const { error } = await db.from("admin_user_roles").delete().eq("role_id", req.params.roleId).eq("user_id", req.params.userId);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ ok: true, roles: await listRoles() });
});

export default router;