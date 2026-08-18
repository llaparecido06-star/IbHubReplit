import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";

const NAVY = "#0d1b2a";
const GOLD = "#c9a84c";

export default function AssinarSucessoPage() {
  const { t } = useTranslation();
  const { session, refreshProfile } = useAuth();
  const [, setLocation] = useLocation();
  const [countdown, setCountdown] = useState(8);

  const params = new URLSearchParams(window.location.search);
  const plan = params.get("plano") ?? "";

  // Refresh profile so UI reflects new plan immediately
  useEffect(() => {
    if (session) {
      refreshProfile();
    }
  }, []);

  // Countdown to redirect
  useEffect(() => {
    if (countdown <= 0) {
      setLocation("/app");
      return;
    }
    const timer = setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  return (
    <div style={{
      minHeight: "100vh",
      backgroundColor: NAVY,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontFamily: "Inter, sans-serif",
      padding: 24,
    }}>
      <div style={{
        backgroundColor: "#fff",
        borderRadius: 20,
        padding: "48px 40px",
        maxWidth: 480,
        width: "100%",
        textAlign: "center",
        boxShadow: "0 24px 80px rgba(0,0,0,0.3)",
      }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>🎉</div>
        <h1 style={{ fontSize: 28, fontWeight: 900, color: NAVY, marginBottom: 10 }}>
          {t("plans_success_title")}
        </h1>
        {plan && (
          <div style={{
            display: "inline-block",
            backgroundColor: `${GOLD}14`,
            border: `1px solid ${GOLD}40`,
            borderRadius: 100,
            padding: "6px 20px",
            marginBottom: 20,
          }}>
            <span style={{ color: GOLD, fontWeight: 700, fontSize: 15 }}>
              {t("assinar_suc_plan_label", { plan })}
            </span>
          </div>
        )}
        <p style={{ fontSize: 15, color: "#6b7280", lineHeight: 1.7, marginBottom: 28 }}>
          {t("assinar_suc_desc", { plan })}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button
            onClick={() => setLocation("/app")}
            style={{
              backgroundColor: GOLD, color: NAVY,
              border: "none", borderRadius: 12,
              padding: "16px 0", fontSize: 16, fontWeight: 800, cursor: "pointer",
            }}
          >
            {t("plans_go_feed")}
          </button>
          <button
            onClick={() => setLocation("/minha-conta")}
            style={{
              backgroundColor: "transparent", color: "#8a93a2",
              border: "1px solid #e8eaed", borderRadius: 12,
              padding: "14px 0", fontSize: 14, cursor: "pointer",
            }}
          >
            {t("assinar_suc_view_account")}
          </button>
        </div>

        <p style={{ fontSize: 12, color: "#9ca3af", marginTop: 20 }}>
          {t("assinar_suc_redirect", { s: countdown })}
        </p>
      </div>
    </div>
  );
}
