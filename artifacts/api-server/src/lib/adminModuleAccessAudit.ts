import { z } from "zod";
import { createSupabaseClient } from "./supabase.js";

const admin = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export const AccessModule = z.enum(["market_ai", "market", "presentations"]);
export type AccessModule = z.infer<typeof AccessModule>;
export const ACCESS_MODULE_PERMISSIONS: Record<AccessModule, string> = {
  market_ai: "admin.market_ai", market: "admin.market", presentations: "admin.presentation_slides",
};
const MutationResult = z.object({ granted: z.boolean(), changed: z.boolean(), audit_id: z.string().regex(/^\d+$/) });
const Event = z.object({
  id: z.number().int().positive().safe(), actor_id: z.string().uuid(), target_user_id: z.string().uuid(),
  module: AccessModule, action: z.enum(["grant", "revoke"]), changed: z.boolean(),
  occurred_at: z.string().datetime({ offset: true }),
});

export async function setAuditedModuleAccess(actorId: string, userId: string, module: AccessModule, enabled: boolean) {
  const { data, error } = await admin.rpc("set_admin_module_access", {
    p_actor_id: actorId, p_user_id: userId, p_module: module, p_enabled: enabled,
  });
  if (error) throw new Error("Access update unavailable");
  const parsed = MutationResult.safeParse(data);
  if (!parsed.success || parsed.data.granted !== enabled) throw new Error("Invalid access update response");
  return parsed.data;
}

export async function getModuleAccessHistory(userId: string, module: AccessModule, before?: number) {
  let query = admin.from("admin_module_access_audit")
    .select("id,actor_id,target_user_id,module,action,changed,occurred_at")
    .eq("target_user_id", userId).eq("module", module).order("id", { ascending: false }).limit(26);
  if (before !== undefined) query = query.lt("id", before);
  const { data, error } = await query;
  if (error) throw new Error("Access history unavailable");
  const parsed = z.array(Event).safeParse(data);
  if (!parsed.success || parsed.data.some(event => event.target_user_id !== userId || event.module !== module)) {
    throw new Error("Invalid access history response");
  }
  const events = parsed.data.slice(0, 25);
  return { events, next_cursor: parsed.data.length > 25 ? events.at(-1)!.id : null };
}
