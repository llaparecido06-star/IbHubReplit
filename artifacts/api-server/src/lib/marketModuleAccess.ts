import { createSupabaseClient } from "./supabase.js";
import { logger } from "./logger.js";

export type MarketModule = "market" | "presentations";
const admin = createSupabaseClient(process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export const MODULE_FEATURES: Record<MarketModule, string[]> = {
  market: ["mercado:idealbi", "mercado:feed", "mercado:feed_exclusivo", "mercado:busca"],
  presentations: ["mercado:apresentacoes"],
};

export async function getMarketModuleGrants(userId: string): Promise<MarketModule[]> {
  const { data, error } = await admin.from("market_module_access_grants")
    .select("module").eq("user_id", userId);
  if (error || !Array.isArray(data)) throw new Error("Module access unavailable");
  return data.map(row => row.module).filter((module): module is MarketModule =>
    module === "market" || module === "presentations");
}

export function moduleFeatures(modules: MarketModule[]): string[] {
  return [...new Set(modules.flatMap(module => MODULE_FEATURES[module]))];
}

export async function hasMarketModuleFeatureGrant(userId: string, keys: string[]): Promise<boolean> {
  if (!keys.some(key => Object.values(MODULE_FEATURES).flat().includes(key))) return false;
  try {
    const features = moduleFeatures(await getMarketModuleGrants(userId));
    return keys.some(key => features.includes(key));
  } catch {
    // An unavailable manual-grant store must never grant extra access or
    // suppress an otherwise valid paid entitlement.
    logger.warn("Individual market module grants unavailable; retaining plan access rules");
    return false;
  }
}
