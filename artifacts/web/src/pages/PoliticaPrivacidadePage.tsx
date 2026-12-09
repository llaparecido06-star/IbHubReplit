import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { Icon } from "@/components/ui/Icon";

const navy = "#0d1b2a";
const gold = "#c9a84c";

export default function PoliticaPrivacidadePage() {
  const { t } = useTranslation();

  const SECTIONS = [
    { title: t("politica_s1_title"), body: t("politica_s1_body") },
    { title: t("politica_s2_title"), body: t("politica_s2_body") },
    { title: t("politica_s3_title"), body: t("politica_s3_body") },
    { title: t("politica_s4_title"), body: t("politica_s4_body") },
    { title: t("politica_s5_title"), body: t("politica_s5_body") },
    { title: t("politica_s6_title"), body: t("politica_s6_body") },
    { title: t("politica_s7_title"), body: t("politica_s7_body") },
    { title: t("politica_s8_title"), body: t("politica_s8_body") },
    { title: t("politica_s9_title"), body: t("politica_s9_body") },
    { title: t("politica_s10_title"), body: t("politica_s10_body") },
    { title: t("politica_s11_title"), body: t("politica_s11_body") },
    { title: t("politica_s12_title"), body: t("politica_s12_body") },
  ];
  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f2f3f5", fontFamily: "'Inter', sans-serif" }}>

      <header style={{
        backgroundColor: navy,
        padding: "16px 24px",
        display: "flex", alignItems: "center", gap: 16,
        position: "sticky", top: 0, zIndex: 10,
      }}>
        <Link href="/">
          <img src="/logo-ibhub-branco.png" alt="ibhub" style={{ height: 32, display: "block" }} />
        </Link>
        <Link href="/" style={{
          fontSize: 13, color: "rgba(255,255,255,0.5)", textDecoration: "none",
          marginLeft: "auto", display: "flex", alignItems: "center", gap: 6,
        }}>
          ← {t("politica_back")}
        </Link>
      </header>

      <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px 20px 80px" }}>

        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: navy, margin: 0, marginBottom: 8 }}>
            {t("privacy_policy_pg_title")}
          </h1>
          <p style={{ fontSize: 13, color: "#8a93a2", margin: 0 }}>
            {t("privacy_policy_pg_updated")}
          </p>
        </div>

        <div style={{
          backgroundColor: "#fff", borderRadius: 14, border: "1px solid #e8eaf0",
          padding: 24, marginBottom: 20,
        }}>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: "#3d4a5c", margin: 0 }}>
            {t("politica_intro")}
          </p>
        </div>

        {SECTIONS.map((s, i) => (
          <div key={i} style={{
            backgroundColor: "#fff", borderRadius: 14, border: "1px solid #e8eaf0",
            padding: 24, marginBottom: 12,
          }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
              <div style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: gold, flexShrink: 0, marginTop: 7 }} />
              <h2 style={{ fontSize: 16, fontWeight: 700, color: navy, margin: 0 }}>{s.title}</h2>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.75, color: "#4a5568", margin: 0 }}>{s.body}</p>
          </div>
        ))}

        <div style={{
          backgroundColor: gold + "18", borderRadius: 14, border: `1px solid ${gold}40`,
          padding: 20, display: "flex", alignItems: "flex-start", gap: 12, marginTop: 8,
        }}>
          <span style={{ fontSize: 18, flexShrink: 0 }}><Icon name="shield" size={18} /></span>
          <p style={{ fontSize: 14, lineHeight: 1.7, color: navy, margin: 0 }}>
            {t("politica_commitment")}
          </p>
        </div>

      </main>

      <footer style={{
        backgroundColor: "#fff", borderTop: "1px solid #eaeae5",
        padding: "20px 24px", textAlign: "center",
      }}>
        <p style={{ fontSize: 13, color: "#9a9a8e", margin: 0 }}>
          {t("politica_footer")}
        </p>
      </footer>
    </div>
  );
}
