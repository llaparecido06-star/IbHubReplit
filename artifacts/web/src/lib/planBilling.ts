import type { DbPlan } from "../hooks/usePlans";
import type { StripeSalesCatalog } from "@workspace/api-client-react";

export function applySalesCatalog(plans: DbPlan[], catalog: StripeSalesCatalog): DbPlan[] {
  if (catalog.account === "legacy") return plans;
  const prices = new Map(catalog.plans.map(p => [p.id, p]));
  return plans.flatMap(plan => {
    if (plan.price_cents === 0) return [plan];
    const price = prices.get(plan.id);
    // A legacy-only price must not advertise a new sale on the other account.
    if (!price) return [];
    return [{
      ...plan,
      price_cents: price.monthlyCents,
      stripe_price_id: price.monthlyPriceId,
      stripe_price_id_annual_onetime: null,
      price_cents_annual_onetime: null,
      stripe_price_id_annual_recurring: price.annualPriceId,
      price_cents_annual_recurring: price.annualCents,
      annual_recurring_interval: "year" as const,
    }];
  });
}

export type CheckoutMode = "monthly" | "onetime" | "recurring";

export function subscriptionReturnPath(planId: string, mode: CheckoutMode): string {
  const params = new URLSearchParams({ plano: planId });
  if (mode !== "monthly") {
    params.set("ciclo", "anual");
    params.set("modo", mode);
  }
  return `/assinar?${params}`;
}

export function checkoutModeFromSearch(params: URLSearchParams): CheckoutMode {
  const mode = params.get("modo");
  if (mode === "monthly" && params.get("ciclo") !== "anual") return "monthly";
  if (mode === "recurring" || mode === "onetime") return mode;
  if (mode) throw new Error("Modalidade de pagamento inválida.");
  return params.get("ciclo") === "anual" ? "recurring" : "monthly";
}

export type AnnualPlanOption = {
  mode: "onetime" | "recurring";
  priceCents: number;
  label: string;
  period: "/ano" | "/mês";
  checkoutAvailable: boolean;
};

export function getAnnualPlanOptions(plan: DbPlan): AnnualPlanOption[] {
  const options: AnnualPlanOption[] = [];
  if ((plan.price_cents_annual_onetime ?? 0) > 0) {
    options.push({
      mode: "onetime", priceCents: plan.price_cents_annual_onetime!,
      label: "Pagamento anual", period: "/ano",
      checkoutAvailable: Boolean(plan.stripe_price_id_annual_onetime),
    });
  }
  if ((plan.price_cents_annual_recurring ?? 0) > 0) {
    const yearly = plan.annual_recurring_interval === "year";
    options.push({
      mode: "recurring", priceCents: plan.price_cents_annual_recurring!,
      label: yearly ? "Pagamento integral · renovação anual" : "Compromisso anual",
      period: yearly ? "/ano" : "/mês",
      checkoutAvailable: Boolean(plan.stripe_price_id_annual_recurring),
    });
  }
  return options;
}

export function annualTotalCents(option: AnnualPlanOption): number {
  return option.priceCents * (option.period === "/mês" ? 12 : 1);
}
