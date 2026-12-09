import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { useTranslation } from "react-i18next";
import { AuthBar, AlertIcon, PasswordInput } from "./authParts";

// Google sign-in is hidden for now; flip to true to bring the button back.
const SHOW_GOOGLE_LOGIN = false;

export default function LoginPage() {
  const { signIn, signInWithGoogle, suspensionMsg, clearSuspensionMsg } = useAuth();
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (suspensionMsg) {
      setError(suspensionMsg);
      clearSuspensionMsg();
    }
  }, [suspensionMsg, clearSuspensionMsg]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setError(t("fill_all_fields")); return; }
    setLoading(true);
    setError(null);
    const { error: err } = await signIn(email, password);
    if (err) {
      const isSuspension = err.toLowerCase().includes("suspensa") || err.toLowerCase().includes("suspen");
      setError(isSuspension ? err : t("wrong_credentials"));
      setLoading(false);
    } else {
      const redirect = sessionStorage.getItem("redirect_after_login");
      sessionStorage.removeItem("redirect_after_login");
      setLocation(redirect ?? "/app");
    }
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    setError(null);
    const { error: err } = await signInWithGoogle();
    if (err) { setError(err); setGoogleLoading(false); }
  };

  return (
    <div className="ap au" style={{ minHeight: "100vh" }}>
      <AuthBar />
      <main className="au-main">
        <div className="stage-light" />
        <div className="au-card">
          <h1 className="au-title">{t("login_heading")}</h1>

          {error && <div className="au-err" role="alert"><AlertIcon /><span>{error}</span></div>}

          <form onSubmit={handleLogin} className="au-stack">
            <div>
              <label className="au-label" htmlFor="login-email">{t("email")}</label>
              <input id="login-email" type="email" autoComplete="email" className="au-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("email_placeholder")} />
            </div>

            <div>
              <div className="au-row">
                <label className="au-label" htmlFor="login-password">{t("password")}</label>
                <Link href="/recuperar-senha" className="au-link gold">{t("forgot_password")}</Link>
              </div>
              <PasswordInput id="login-password" label={t("password")} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </div>

            <button type="submit" disabled={loading} className="btn block" style={{ marginTop: 4 }}>
              {loading ? t("logging_in") : t("sign_in")}
            </button>
          </form>

          {SHOW_GOOGLE_LOGIN && (<>
          <div className="au-or">{t("or_continue_with")}</div>

          <button onClick={handleGoogle} disabled={googleLoading} className="btn btn-ghost block" style={{ gap: 10 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            {googleLoading ? t("connecting") : t("continue_with_google")}
          </button>
          </>)}

          <p className="au-foot">
            {t("no_account")} <Link href="/cadastro">{t("create_free_account")}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
