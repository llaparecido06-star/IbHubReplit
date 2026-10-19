import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getUserRegistrationEmail } from "@/services/adminApi";

/** Mount keyed by user ID so another user's address can never flash on switch. */
export function RegistrationEmail({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<{ loading: boolean; email: string | null; error: boolean }>({
    loading: true, email: null, error: false,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setState({ loading: true, email: null, error: false });
    // Includes session lookup time. A late lookup cannot leave a perpetual
    // loading state, and aborting prevents a late response from updating the UI.
    const timer = setTimeout(() => {
      controller.abort();
      if (active) setState({ loading: false, email: null, error: true });
    }, 15_000);
    getUserRegistrationEmail(userId, controller.signal).then(email => {
      if (active && !controller.signal.aborted) setState({ loading: false, email, error: false });
    }).catch(() => {
      if (active) setState({ loading: false, email: null, error: true });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [userId, attempt]);

  return (
    <div style={{ fontSize: 13, marginTop: 6, overflowWrap: "anywhere" }} aria-live="polite">
      <span style={{ color: "#64748b" }}>{t("adm_registration_email")}: </span>
      {state.loading ? <span>{t("adm_loading")}</span>
        : state.error ? (
          <span>
            <span style={{ color: "#b91c1c" }}>{t("adm_registration_email_error")} </span>
            <button type="button" onClick={() => setAttempt(value => value + 1)}
              style={{ color: "#0d1b2a", textDecoration: "underline", cursor: "pointer" }}>
              {t("adm_registration_email_retry")}
            </button>
          </span>
        ) : state.email ? (
          <a href={`mailto:${state.email}`} style={{ color: "#0d1b2a", textDecoration: "underline" }}>{state.email}</a>
        ) : <span>{t("adm_registration_email_absent")}</span>}
    </div>
  );
}
