import { useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";
import { Icon } from "@/components/ui/Icon";

export default function RecuperarSenhaPage() {
  const { resetPassword } = useAuth();
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) { setError(t("enter_email")); return; }
    setLoading(true);
    setError(null);
    const { error: err } = await resetPassword(email);
    if (err) { setError(err); } else { setSent(true); }
    setLoading(false);
  };

  return (
    <div style={{
      minHeight: "100vh",
      backgroundColor: "#f2f3f5",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      padding: "32px 16px",
    }}>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 4, backgroundColor: "#c9a84c" }} />

      <div style={{ width: "100%", maxWidth: 440 }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <Link
            href="/login"
            aria-label="Voltar ao login do ibhub"
            style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", textDecoration: "none" }}
          >
            <img
              src={`${import.meta.env.BASE_URL}logo-ibhub.png`}
              alt="ibhub"
              style={{ height: 52, objectFit: "contain", display: "block" }}
            />
            <span style={{
              marginTop: 7,
              color: "#0d1b2a",
              fontSize: 11,
              fontWeight: 600,
              lineHeight: 1.2,
              letterSpacing: 0.4,
            }}>
              A Rede do Vinho
            </span>
          </Link>
        </div>

        <div style={{
          backgroundColor: "#ffffff",
          borderRadius: 16,
          padding: 32,
          boxShadow: "0 4px 24px rgba(13,27,42,0.08)",
        }}>
          {sent ? (
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>📧</div>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0d1b2a", marginBottom: 12 }}>{t("email_sent")}</h2>
              <p style={{ fontSize: 15, color: "#8a93a2", lineHeight: 1.6, marginBottom: 24 }}>
                {t("email_sent_description")}
              </p>
              <Link href="/login" style={{
                  display: "inline-block", backgroundColor: "#c9a84c", color: "#0d1b2a",
                  fontWeight: 800, fontSize: 14, padding: "12px 28px", borderRadius: 10, textDecoration: "none",
                }}>{t("back_to_login_short")}</Link>
            </div>
          ) : (
            <>
              <h1 style={{ fontSize: 20, fontWeight: 800, color: "#0d1b2a", marginBottom: 8 }}>{t("recover_password")}</h1>
              <p style={{ fontSize: 14, color: "#8a93a2", marginBottom: 24, lineHeight: 1.6 }}>
                {t("recover_password_description")}
              </p>

              {error && (
                <div style={{
                  backgroundColor: "#fdecea",
                  border: "1px solid #f5c6cb",
                  borderRadius: 10,
                  padding: "12px 14px",
                  marginBottom: 20,
                  fontSize: 14,
                  color: "#c0392b",
                }}><Icon name="alert" size={16} style={{ marginRight: 6 }} />{error}</div>
              )}

              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, color: "#0d1b2a", display: "block", marginBottom: 6 }}>{t("email")}</label>
                  <input aria-label={t("email_placeholder")}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("email_placeholder")}
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      borderRadius: 10,
                      border: "1px solid #e8eaed",
                      backgroundColor: "#f4f5f7",
                      fontSize: 15,
                      color: "#0d1b2a",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    backgroundColor: "#c9a84c",
                    color: "#0d1b2a",
                    fontWeight: 800,
                    fontSize: 15,
                    padding: "14px",
                    borderRadius: 10,
                    border: "none",
                    cursor: loading ? "not-allowed" : "pointer",
                    opacity: loading ? 0.7 : 1,
                  }}
                >{loading ? t("sending") : t("send_recovery_link")}</button>
              </form>

              <div style={{ textAlign: "center", marginTop: 20 }}>
                <Link href="/login" style={{ fontSize: 14, color: "#0d1b2a", fontWeight: 700, textDecoration: "none" }}>{t("back_to_login")}</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
