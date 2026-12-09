import { useTranslation } from "react-i18next";
import { Icon } from "@/components/ui/Icon";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <div style={{
      minHeight: "100vh", backgroundColor: "#f5f5f0",
      display: "flex", alignItems: "center", justifyContent: "center", padding: "32px 16px",
    }}>
      <div style={{
        backgroundColor: "#fff", borderRadius: 16, padding: 40,
        maxWidth: 440, width: "100%", textAlign: "center",
        boxShadow: "0 4px 24px rgba(13,27,42,0.08)",
      }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}><Icon name="frown" size={48} /></div>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: "#0d1b2a", margin: "0 0 8px" }}>
          404 — {t("page_not_found")}
        </h1>
        <p style={{ fontSize: 14, color: "#8a93a2" }}>{t("page_not_found_desc")}</p>
      </div>
    </div>
  );
}
