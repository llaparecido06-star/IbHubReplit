import { useTranslation } from "react-i18next";
import { Link } from "wouter";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

export default function MaintenancePage() {
  const { t } = useTranslation();
  return (
    <div style={{
      minHeight: "100vh",
      backgroundColor: NAVY,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "column",
      padding: 24,
      textAlign: "center",
    }}>
      <div style={{
        width: 88,
        height: 88,
        borderRadius: 44,
        backgroundColor: "rgba(201,168,76,0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 24,
        fontSize: 40,
      }}>
        🔧
      </div>
      <h1 style={{ fontSize: 32, fontWeight: 900, color: GOLD, margin: "0 0 16px" }}>
        {t("maint_title")}
      </h1>
      <p style={{ fontSize: 16, color: "rgba(255,255,255,0.7)", lineHeight: 1.6, maxWidth: 400, margin: "0 0 32px" }}>
        {t("maint_body")}
      </p>
      <div style={{ width: 48, height: 2, backgroundColor: "rgba(201,168,76,0.3)", borderRadius: 1, marginBottom: 24 }} />
      <p style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", letterSpacing: 1, margin: "0 0 40px" }}>
        {t("maint_brand")}
      </p>

      {/* Hidden admin bypass — only admins can use this to log in and access the platform */}
      <Link href="/login">
        <span style={{
          fontSize: 11,
          color: "rgba(255,255,255,0.15)",
          cursor: "pointer",
          textDecoration: "none",
          letterSpacing: 0.5,
        }}>
          {t("maint_admin")}
        </span>
      </Link>
    </div>
  );
}
