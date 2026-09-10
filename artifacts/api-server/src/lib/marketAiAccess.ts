import { createSupabaseClient as createClient } from "./supabase.js";

export const MARKET_AI_GLOBAL_FLAG = "market_ai_enabled";

export type MarketAiAccessSource = "admin" | "individual" | "global" | "authenticated" | "none";

export interface MarketAiAccessInputs {
  authenticated: boolean;
  isAdmin: boolean;
  globalEnabled: boolean;
  individualAccess: boolean;
}

export interface MarketAiAccessStatus {
  has_access: boolean;
  source: MarketAiAccessSource;
  is_admin: boolean;
  global_enabled: boolean;
  individual_access: boolean;
}

/**
 * Pure access decision kept separate so every client and endpoint follows the
 * same rollout rule and the precedence can be covered exhaustively by tests.
 */
export function evaluateMarketAiAccess(inputs: MarketAiAccessInputs): MarketAiAccessStatus {
  const { authenticated, isAdmin, globalEnabled, individualAccess } = inputs;
  const source: MarketAiAccessSource = !authenticated
    ? "none"
    : isAdmin
      ? "admin"
      : individualAccess
        ? "individual"
        : globalEnabled
          ? "global"
          : "authenticated";

  return {
    has_access: source !== "none",
    source,
    is_admin: isAdmin,
    global_enabled: globalEnabled,
    individual_access: individualAccess,
  };
}

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

/**
 * Resolves the effective IA de Mercado rollout permission.
 *
 * Queries intentionally fail closed. Before the rollout migration is applied,
 * the missing flag/grants table therefore preserves the old admin-only
 * behavior instead of accidentally opening access.
 */
export async function getMarketAiAccessStatus(userId: string): Promise<MarketAiAccessStatus> {
  const [profileResult, flagResult, grantResult] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("is_admin")
      .eq("id", userId)
      .maybeSingle(),
    supabaseAdmin
      .from("feature_flags")
      .select("enabled")
      .eq("key", MARKET_AI_GLOBAL_FLAG)
      .maybeSingle(),
    supabaseAdmin
      .from("market_ai_access_grants" as any)
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  return evaluateMarketAiAccess({
    authenticated: true,
    isAdmin: !!profileResult.data?.is_admin,
    globalEnabled: !flagResult.error && !!flagResult.data?.enabled,
    individualAccess: !grantResult.error && !!grantResult.data,
  });
}