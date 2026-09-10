import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { z } from "zod";
import { resolveUserId, requireAdminPermission } from "../lib/planCheck.js";

const router: IRouter = Router();
const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);
const PlanId = z.string().min(1).max(100);
const NonNegative = z.number().int().min(0).max(100_000_000);
const SortOrder = z.number().int().min(0).max(1_000_000);
const DeliveryStrategy = z.enum(["NONE", "FULL_ACCESS", "SEQUENTIAL_MONTHLY", "RANDOM_DAILY"]);
const ShortText = z.string().trim().min(1).max(200);
const NullableText = z.string().trim().max(500).nullable();
const PlanBody = z.object({
  id: PlanId.optional(), name: ShortText, subtitle: z.string().trim().max(500),
  description: NullableText, price_cents: NonNegative,
  original_price_cents: NonNegative.nullable(),
  stripe_price_id: z.string().trim().max(255).nullable(),
  stripe_price_id_annual_onetime: z.string().trim().max(255).nullable(),
  stripe_price_id_annual_recurring: z.string().trim().max(255).nullable(),
  price_cents_annual_onetime: NonNegative.nullable(),
  price_cents_annual_recurring: NonNegative.nullable(),
  ai_search_credits: NonNegative, reveal_credits: NonNegative,
  delivery_strategy: DeliveryStrategy,
  features: z.array(z.string().trim().min(1).max(200)).max(100),
  is_active: z.boolean(), sort_order: SortOrder.optional(),
}).strict();
const PackageBody = z.object({
  id: PlanId.optional(), label: ShortText, ai_credits: NonNegative,
  revelation_credits: NonNegative, price_brl: NonNegative, active: z.boolean(),
  sort_order: SortOrder.optional(),
}).strict();
const PlanPatch = PlanBody.omit({ id: true, sort_order: true }).partial()
  .refine((value) => Object.keys(value).length > 0, "PATCH body cannot be empty");
const PackagePatch = PackageBody.omit({ id: true, sort_order: true }).partial()
  .refine((value) => Object.keys(value).length > 0, "PATCH body cannot be empty");

const PLAN_COLUMNS = "id,name,subtitle,description,price_cents,original_price_cents,features,is_active,sort_order,delivery_strategy,stripe_price_id,stripe_price_id_annual_onetime,stripe_price_id_annual_recurring,price_cents_annual_onetime,price_cents_annual_recurring,ai_search_credits,reveal_credits";
const MARKET_PERMISSION_COLUMNS = "id,title,icon,sort_order,section_type,periods";
const PACKAGE_COLUMNS = "id,label,ai_credits,revelation_credits,price_brl,sort_order,active";

async function gate(req: Request, res: Response): Promise<boolean> {
  const userId = await resolveUserId(req, res);
  return userId ? requireAdminPermission(req, res, userId, "admin.plan_builder") : false;
}
function body<T>(schema: z.ZodType<T>, req: Request, res: Response): T | null {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", issues: parsed.error.issues }); return null; }
  return parsed.data;
}

router.get("/admin/plan-builder/plans", async (req, res) => {
  if (!await gate(req, res)) return;
  const { data, error } = await supabaseAdmin.from("plans").select(PLAN_COLUMNS).order("sort_order", { ascending: true });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ plans: data ?? [] });
});
router.get("/admin/plan-builder/market-permissions", async (req, res) => {
  if (!await gate(req, res)) return;
  const { data, error } = await supabaseAdmin.from("market_permissions").select(MARKET_PERMISSION_COLUMNS).order("sort_order", { ascending: true });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ permissions: data ?? [] });
});
router.get("/admin/plan-builder/credit-packages", async (req, res) => {
  if (!await gate(req, res)) return;
  const { data, error } = await supabaseAdmin.from("credit_packages").select(PACKAGE_COLUMNS).order("sort_order", { ascending: true });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ packages: data ?? [] });
});

router.post("/admin/plan-builder/plans", async (req, res) => {
  if (!await gate(req, res)) return;
  const value = body(PlanBody.required({ id: true, sort_order: true }), req, res);
  if (!value) return;
  const { data, error } = await supabaseAdmin.from("plans").insert(value).select(PLAN_COLUMNS).single();
  if (error) { res.status(500).json({ error: error.message }); return; } res.status(201).json(data);
});
router.patch("/admin/plan-builder/plans/:id", async (req, res) => {
  if (!await gate(req, res)) return;
  const value = body(PlanPatch, req, res);
  if (!value) return;
  const { data, error } = await supabaseAdmin.from("plans").update(value).eq("id", req.params.id).select(PLAN_COLUMNS).single();
  if (error) { res.status(500).json({ error: error.message }); return; } res.json(data);
});
router.delete("/admin/plan-builder/plans/:id", async (req, res) => {
  if (!await gate(req, res)) return;
  const { error } = await supabaseAdmin.from("plans").delete().eq("id", req.params.id);
  if (error) { res.status(500).json({ error: error.message }); return; } res.json({ success: true });
});

router.post("/admin/plan-builder/credit-packages", async (req, res) => {
  if (!await gate(req, res)) return;
  const value = body(PackageBody.required({ id: true, sort_order: true }), req, res);
  if (!value) return;
  const { data, error } = await supabaseAdmin.from("credit_packages").insert(value).select(PACKAGE_COLUMNS).single();
  if (error) { res.status(500).json({ error: error.message }); return; } res.status(201).json(data);
});
router.patch("/admin/plan-builder/credit-packages/:id", async (req, res) => {
  if (!await gate(req, res)) return;
  const value = body(PackagePatch, req, res);
  if (!value) return;
  const { data, error } = await supabaseAdmin.from("credit_packages").update(value).eq("id", req.params.id).select(PACKAGE_COLUMNS).single();
  if (error) { res.status(500).json({ error: error.message }); return; } res.json(data);
});
router.delete("/admin/plan-builder/credit-packages/:id", async (req, res) => {
  if (!await gate(req, res)) return;
  const { error } = await supabaseAdmin.from("credit_packages").delete().eq("id", req.params.id);
  if (error) { res.status(500).json({ error: error.message }); return; } res.json({ success: true });
});

export default router;