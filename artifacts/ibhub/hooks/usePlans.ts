import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/context/AuthContext";
import { Platform } from "react-native";
import { isPlanOfferedOnPlatform } from "@/lib/iosPlanAvailability";

export interface DbPlan {
  id: string;
  name: string;
  subtitle: string;
  description?: string | null;
  price_cents: number;
  original_price_cents?: number | null;
  features: string[];
  is_active: boolean;
  sort_order: number;
  stripe_price_id: string | null;
  stripe_price_id_annual_onetime?: string | null;
  stripe_price_id_annual_recurring?: string | null;
  price_cents_annual_onetime?: number | null;
  price_cents_annual_recurring?: number | null;
  ai_search_credits?: number | null;
  reveal_credits?: number | null;
  delivery_strategy?: string | null;
}

export function formatPlanPrice(plan: DbPlan): { main: string; period?: string } {
  if (plan.price_cents === 0) return { main: "Grátis" };
  const val = plan.price_cents / 100;
  return { main: `R$ ${val.toFixed(2).replace(".", ",")}`, period: "/mês" };
}

export function formatOriginalPrice(plan: DbPlan): string | null {
  if (!plan.original_price_cents || plan.original_price_cents <= plan.price_cents) return null;
  const val = plan.original_price_cents / 100;
  return `R$ ${val.toFixed(2).replace(".", ",")}`;
}

export function calcDiscount(plan: DbPlan): number | null {
  if (!plan.original_price_cents || plan.original_price_cents <= plan.price_cents) return null;
  return Math.round(((plan.original_price_cents - plan.price_cents) / plan.original_price_cents) * 100);
}

export type AnnualPlanOption = {
  mode: "onetime" | "recurring";
  priceCents: number;
  label: string;
  period: "/ano" | "/mês";
  checkoutAvailable: boolean;
};

/**
 * Display annual pricing as soon as an admin configures the display price.
 * The checkout Price ID is tracked separately because it may be released later.
 */
export function getAnnualPlanOptions(plan: DbPlan): AnnualPlanOption[] {
  const options: AnnualPlanOption[] = [];
  if ((plan.price_cents_annual_onetime ?? 0) > 0) {
    options.push({
      mode: "onetime",
      priceCents: plan.price_cents_annual_onetime!,
      label: "Pagamento anual",
      period: "/ano",
      checkoutAvailable: Boolean(plan.stripe_price_id_annual_onetime),
    });
  }
  if ((plan.price_cents_annual_recurring ?? 0) > 0) {
    options.push({
      mode: "recurring",
      priceCents: plan.price_cents_annual_recurring!,
      label: "Compromisso anual",
      period: "/mês",
      checkoutAvailable: Boolean(plan.stripe_price_id_annual_recurring),
    });
  }
  return options;
}

export function formatCents(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace(".", ",")}`;
}

export function usePlans() {
  const [plans, setPlans]     = useState<DbPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("plans")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      if (err) throw err;
      setPlans((data ?? []) as DbPlan[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar planos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refetch(); }, [refetch]);

  const paidPlans = plans.filter(p => p.price_cents > 0 && isPlanOfferedOnPlatform(p.id, Platform.OS));
  const freePlan  = plans.find(p => p.price_cents === 0) ?? null;

  function getPlanLabel(planId: string): string {
    return plans.find(p => p.id === planId)?.name ?? planId;
  }

  return { plans, paidPlans, freePlan, loading, error, refetch, getPlanLabel };
}
