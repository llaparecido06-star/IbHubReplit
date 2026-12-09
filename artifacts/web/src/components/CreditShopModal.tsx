import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getCachedSession } from "@/lib/supabase";
import { fmtBRL } from "@/lib/formatLocale";
import { usePlans, type DbPlan } from "@/hooks/usePlans";
import { createCheckoutSession } from "@/services/stripe";
import { Icon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const MUTED  = "#7a8494";
const BORDER = "#e8e8e3";

export interface CreditPackage {
  id: string;
  label: string;
  ai_credits: number;
  ia_credits: number;
  revelation_credits: number;
  price_brl: number;
  sort_order: number;
}

interface Props {
  onClose: () => void;
}

export function CreditShopModal({ onClose }: Props) {
  const { t, i18n } = useTranslation();
  const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [loading, setLoading]   = useState(true);
  const [buying, setBuying]     = useState<string | null>(null);
  const [error, setError]       = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [planRequired, setPlanRequired] = useState(false);
  const [subscribing, setSubscribing] = useState<string | null>(null);
  const [upgradePlans, setUpgradePlans] = useState<DbPlan[] | null>(null);
  const { paidPlans, loading: plansLoading } = usePlans();

  useEffect(() => {
    getCachedSession().then(session => {
      fetch(`${apiBase}/stripe/credit-packages`, {
        headers: session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {},
      })
        .then(r => r.json())
        .then((data: unknown) => {
          const list = Array.isArray(data) ? (data as CreditPackage[]) : [];
          setPackages(list);
          if (list.length > 0) setSelected(list[0].id);
          if (!Array.isArray(data)) setError(t("credit_shop_err_load"));
        })
        .catch(() => setError(t("credit_shop_err_load")))
        .finally(() => setLoading(false));
    });
  }, [apiBase, t]);

  const handleBuy = async () => {
    const pkg = packages.find(p => p.id === selected);
    if (!pkg) return;
    setBuying(pkg.id);
    setError(null);
    try {
      const session = await getCachedSession();
      if (!session?.access_token) {
        setError(t("credit_shop_err_session"));
        return;
      }
      const eligibilityRes = await fetch(`${apiBase}/stripe/credit-purchase-eligibility`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const eligibility = await eligibilityRes.json() as { eligible?: boolean; plans?: DbPlan[] };
      if (!eligibilityRes.ok || !eligibility.eligible) {
        setUpgradePlans(Array.isArray(eligibility.plans) ? eligibility.plans : []);
        setPlanRequired(true);
        return;
      }
      const res = await fetch(`${apiBase}/stripe/create-credit-checkout-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ packageId: pkg.id }),
      });
      const data = await res.json() as { url?: string; error?: string; code?: string };
      if (!res.ok || !data.url) {
        if (data.code === "CREDIT_PURCHASE_REQUIRES_PLAN") setPlanRequired(true);
        setError(data.error ?? t("credit_shop_err_payment"));
        return;
      }
      window.location.href = data.url;
    } catch {
      setError(t("credit_shop_err_process"));
    } finally {
      setBuying(null);
    }
  };

  const handleSubscribe = async (planId: string) => {
    const session = await getCachedSession();
    if (!session?.access_token) {
      setError(t("credit_shop_err_session"));
      return;
    }
    setSubscribing(planId);
    setError(null);
    try {
      const { url } = await createCheckoutSession(session.access_token, planId);
      window.location.href = url;
    } catch {
      setError(t("credit_shop_err_payment"));
    } finally {
      setSubscribing(null);
    }
  };

  const selectedPkg = packages.find(p => p.id === selected) ?? null;
  const displayedUpgradePlans = upgradePlans ?? paidPlans;

  return (
    <div
      style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ backgroundColor: "#fff", borderRadius: 20, width: "100%", maxWidth: 620, maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.22)" }}>

        {/* Header */}
        <div style={{ padding: "20px 24px 16px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: NAVY }}>{t("credit_shop_title")}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: MUTED }}>{t("credit_shop_subtitle")}</p>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: MUTED, lineHeight: 1, padding: 4 }}>×</button>
        </div>

        {/* Package grid / plan requirement */}
        <div style={{ overflowY: "auto", padding: "20px 20px 0", flexGrow: 1 }}>
          {planRequired ? (
            <div>
              <div style={{ padding: "16px", borderRadius: 12, backgroundColor: "#fff8e8", border: `1px solid ${GOLD}55`, marginBottom: 16 }}>
                <div style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>{t("credit_shop_plan_required_title")}</div>
                <p style={{ margin: "7px 0 0", fontSize: 13, color: MUTED, lineHeight: 1.5 }}>{t("credit_shop_plan_required_desc")}</p>
              </div>
              {plansLoading && upgradePlans === null ? (
                <div style={{ textAlign: "center", padding: 24, color: MUTED, fontSize: 14 }}>{t("credit_shop_loading")}</div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
                  {displayedUpgradePlans.map(plan => (
                    <div key={plan.id} style={{ border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, backgroundColor: "#fafaf9" }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{plan.name}</div>
                      <div style={{ fontSize: 18, fontWeight: 900, color: NAVY, margin: "7px 0" }}>
                        {plan.price_cents > 0
                          ? <>R$ {(plan.price_cents / 100).toFixed(2).replace(".", ",")}<span style={{ color: MUTED, fontSize: 11, fontWeight: 600 }}>/mês</span></>
                          : t("credit_shop_plan_price_checkout")}
                      </div>
                      <p style={{ minHeight: 34, margin: "0 0 12px", fontSize: 11, lineHeight: 1.45, color: MUTED }}>{plan.subtitle}</p>
                      <button
                        onClick={() => handleSubscribe(plan.id)}
                        disabled={subscribing !== null}
                        style={{ width: "100%", padding: "9px 10px", borderRadius: 8, border: "none", backgroundColor: GOLD, color: NAVY, fontWeight: 800, cursor: subscribing ? "default" : "pointer", fontSize: 12 }}
                      >
                        {subscribing === plan.id ? t("credit_shop_btn_buying") : t("credit_shop_plan_subscribe")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          loading ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: MUTED, fontSize: 14 }}>{t("credit_shop_loading")}</div>
          ) : error && packages.length === 0 ? (
            <div style={{ padding: 16, backgroundColor: "#fef2f2", borderRadius: 10, color: "#dc2626", fontSize: 13 }}>{error}</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 12 }}>
              {packages.map(pkg => {
                const isSelected = pkg.id === selected;
                return (
                  <div
                    key={pkg.id}
                    onClick={() => setSelected(pkg.id)}
                    style={{
                      border: `2px solid ${isSelected ? GOLD : BORDER}`,
                      borderRadius: 14,
                      padding: "16px 14px",
                      cursor: "pointer",
                      backgroundColor: isSelected ? `${GOLD}08` : "#fafaf9",
                      transition: "border-color 0.15s, background 0.15s",
                      position: "relative",
                    }}
                  >
                    {/* Selected indicator */}
                    {isSelected && (
                      <div style={{ position: "absolute", top: 10, right: 10, width: 18, height: 18, borderRadius: "50%", backgroundColor: GOLD, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <span style={{ color: "#fff", fontSize: 11, fontWeight: 900, lineHeight: 1 }}>✓</span>
                      </div>
                    )}

                    {/* Label */}
                    <div style={{ fontSize: 13, fontWeight: 800, color: NAVY, marginBottom: 8, paddingRight: isSelected ? 22 : 0 }}>{pkg.label}</div>

                    {/* Price */}
                    <div style={{ fontSize: 20, fontWeight: 900, color: NAVY, marginBottom: 10 }}>{fmtBRL(pkg.price_brl, i18n.language)}</div>

                    {/* Credit badges */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {(pkg.ia_credits > 0) && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#d946ef", backgroundColor: "#fdf4ff", padding: "3px 8px", borderRadius: 20, display: "inline-block" }}>
                          {t("credit_shop_badge_ia", { count: pkg.ia_credits })}
                        </span>
                      )}
                      {(!pkg.ia_credits && pkg.ai_credits > 0) && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: GOLD, backgroundColor: `${GOLD}15`, padding: "3px 8px", borderRadius: 20, display: "inline-block" }}>
                          {t("credit_shop_badge_ai", { count: pkg.ai_credits })}
                        </span>
                      )}
                      {pkg.revelation_credits > 0 && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#059669", backgroundColor: "#f0fdf4", padding: "3px 8px", borderRadius: 20, display: "inline-block" }}>
                          {t("credit_shop_badge_revelation", { count: pkg.revelation_credits })}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
          )}
        </div>

        {/* Footer — selected summary + buy button */}
        {!planRequired && !loading && packages.length > 0 && (
          <div style={{ padding: "16px 20px 20px", borderTop: `1px solid ${BORDER}`, flexShrink: 0, backgroundColor: "#fff" }}>
            {error && (
              <div style={{ marginBottom: 12, padding: "10px 14px", backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 8, fontSize: 13, color: "#dc2626" }}>{error}</div>
            )}

            {selectedPkg && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>{selectedPkg.label}</div>
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
                    {[
                      selectedPkg.ia_credits > 0
                        ? t("credit_shop_ia_summary", { count: selectedPkg.ia_credits })
                        : selectedPkg.ai_credits > 0
                          ? t("credit_shop_ai_summary", { count: selectedPkg.ai_credits })
                          : null,
                      selectedPkg.revelation_credits > 0
                        ? t("credit_shop_revelation_summary", { count: selectedPkg.revelation_credits })
                        : null,
                    ].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
                  <span style={{ fontSize: 20, fontWeight: 900, color: NAVY }}>{fmtBRL(selectedPkg.price_brl, i18n.language)}</span>
                  <button
                    onClick={handleBuy}
                    disabled={buying !== null}
                    style={{
                      padding: "11px 28px", borderRadius: 10,
                      backgroundColor: buying ? `${GOLD}80` : GOLD,
                      border: "none", color: NAVY, fontWeight: 800,
                      fontSize: 14, cursor: buying ? "default" : "pointer",
                      fontFamily: "inherit", whiteSpace: "nowrap",
                    }}
                  >
                    {buying ? t("credit_shop_btn_buying") : t("credit_shop_btn_buy")}
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, padding: "8px 12px", backgroundColor: `${GOLD}0A`, border: `1px solid ${GOLD}25`, borderRadius: 8 }}>
              <span style={{ fontSize: 14 }}><Icon name="lock" size={14} /></span>
              <p style={{ margin: 0, fontSize: 11, color: MUTED, lineHeight: 1.5 }}>
                {t("credit_shop_secure")}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
