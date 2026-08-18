import { useTranslation } from "react-i18next";
import { Link } from "wouter";

const navy = "#0d1b2a";
const gold = "#c9a84c";

type Section = {
  title: string;
  body?: string;
  items?: { label: string | null; text: string }[];
};

function SectionBody({ section }: { section: Section }) {
  if (section.body) {
    return <p style={{ fontSize: 14, lineHeight: 1.75, color: "#4a5568", margin: 0 }}>{section.body}</p>;
  }
  if (section.items) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {section.items.map((item, i) => (
          <p key={i} style={{ fontSize: 14, lineHeight: 1.75, color: "#4a5568", margin: 0 }}>
            {item.label ? <><strong style={{ color: "#0d1b2a" }}>{item.label}:</strong>{" "}</> : null}
            {item.text}
          </p>
        ))}
      </div>
    );
  }
  return null;
}

export default function TermosUsoPage() {
  const { t } = useTranslation();

  const SECTIONS: Section[] = [
    {
      title: t("terms_s1_title"),
      body: t("terms_s1_body"),
    },
    {
      title: t("terms_s2_title"),
      body: t("terms_s2_body"),
    },
    {
      title: t("terms_s3_title"),
      items: [
        { label: null, text: t("terms_s3_item0") },
        { label: t("terms_s3_label1"), text: t("terms_s3_item1") },
        { label: t("terms_s3_label2"), text: t("terms_s3_item2") },
        { label: t("terms_s3_label3"), text: t("terms_s3_item3") },
        { label: t("terms_s3_label4"), text: t("terms_s3_item4") },
        { label: t("terms_s3_label5"), text: t("terms_s3_item5") },
      ],
    },
    {
      title: t("terms_s4_title"),
      items: [
        { label: null, text: t("terms_s4_item0") },
        { label: t("terms_s4_label1"), text: t("terms_s4_item1") },
        { label: t("terms_s4_label2"), text: t("terms_s4_item2") },
      ],
    },
    {
      title: t("terms_s5_title"),
      body: t("terms_s5_body"),
    },
    {
      title: t("terms_s6_title"),
      body: t("terms_s6_body"),
    },
    {
      title: t("terms_s7_title"),
      body: t("terms_s7_body"),
    },
    {
      title: t("terms_s8_title"),
      body: t("terms_s8_body"),
    },
    {
      title: t("terms_s9_title"),
      body: t("terms_s9_body"),
    },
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
          ← {t("terms_pg_back")}
        </Link>
      </header>

      <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px 20px 80px" }}>

        <div style={{ marginBottom: 32 }}>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: navy, margin: 0, marginBottom: 8 }}>
            {t("terms_pg_title")}
          </h1>
          <p style={{ fontSize: 13, color: "#8a93a2", margin: 0 }}>
            {t("terms_pg_last_updated")}
          </p>
        </div>

        <div style={{
          backgroundColor: "#fff", borderRadius: 14, border: "1px solid #e8eaf0",
          padding: 24, marginBottom: 20,
        }}>
          <p style={{ fontSize: 15, lineHeight: 1.7, color: "#3d4a5c", margin: 0 }}>
            {t("terms_pg_intro")}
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
            <SectionBody section={s} />
          </div>
        ))}

        <div style={{
          backgroundColor: gold + "18", borderRadius: 14, border: `1px solid ${gold}40`,
          padding: 20, display: "flex", alignItems: "flex-start", gap: 12, marginTop: 8,
        }}>
          <span style={{ fontSize: 18, flexShrink: 0 }}>ℹ️</span>
          <p style={{ fontSize: 14, lineHeight: 1.7, color: navy, margin: 0 }}>
            {t("terms_pg_lgpd_note")}
          </p>
        </div>

      </main>

      <footer style={{
        backgroundColor: "#fff", borderTop: "1px solid #eaeae5",
        padding: "20px 24px", textAlign: "center",
      }}>
        <p style={{ fontSize: 13, color: "#9a9a8e", margin: 0 }}>
          {t("terms_pg_copyright")}
        </p>
      </footer>
    </div>
  );
}
