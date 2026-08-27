import { useTranslation } from "react-i18next";
import { useState, useCallback, useRef, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { supabase, getCachedSession } from "@/lib/supabase";
import { getStoredUtm, clearStoredUtm } from "@/lib/utm";
import i18n from "@/i18n";
import { usePlans, formatPlanPrice } from "@/hooks/usePlans";
import { submitEnterpriseInterest, type PreferredEnterpriseContact } from "@/services/enterpriseLeads";

/** Resolve a referral/campaign code server-side (bypasses RLS, checks admin links first). */
async function applyCodeViaApi(userId: string, code: string): Promise<void> {
  try {
    const session = await getCachedSession();
    const token = session?.access_token;
    if (!token) return;
    const apiBase = (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;
    await fetch(`${apiBase}/apply-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code, userId }),
    });
  } catch {
    // non-critical — don't block registration
  }
}

const TOTAL_STEPS = 3;

type ValidationState = "idle" | "checking" | "available" | "taken" | "invalid";

const USERNAME_RE = /^[a-zA-Z0-9._]{3,}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CadastroPage() {
  const { t } = useTranslation();
  const { signUp, refreshProfileByUserId } = useAuth();
  const [, setLocation] = useLocation();

  // Static arrays inside component so t() can be called
  const LANGS = [
    { code: "pt", flag: "🇧🇷", label: t("signup_lang_pt") },
    { code: "en", flag: "🇬🇧", label: t("signup_lang_en") },
    { code: "es", flag: "🇪🇸", label: t("signup_lang_es") },
    { code: "it", flag: "🇮🇹", label: t("signup_lang_it") },
    { code: "fr", flag: "🇫🇷", label: t("signup_lang_fr") },
  ];

  const AREAS = [
    // Produção
    "Viticultor", "Produtor", "Enólogo", "Adega / Cave",
    // Comércio exterior & distribuição
    "Importador", "Exportador", "Distribuidor", "Atacadista", "Representante Comercial",
    // Varejo & ponto de venda
    "Loja Especializada", "Supermercado", "E-commerce", "Adega",
    // Hospitalidade & serviço
    "Sommelier", "Restaurante", "Hotelaria", "Bar / Bistrô",
    // Experiências & comunicação
    "Enoturismo", "Eventos", "Marketing", "Jornalismo", "Educação",
    // Negócios & outros
    "Consultoria", "Comprador", "Investidor", "Entusiasta", "Outros",
  ];

  const [inviteCode, setInviteCode] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get("ref") ?? "";
    } catch { return ""; }
  });

  const [step, setStep] = useState(0);
  const [lang, setLang] = useState(() => localStorage.getItem("ibhub_lang") ?? "pt");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  const [usernameState, setUsernameState] = useState<ValidationState>("idle");
  const [emailState, setEmailState] = useState<ValidationState>("idle");

  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const { paidPlans, freePlan, loading: plansLoading } = usePlans();
  const [selectedPlan, setSelectedPlan] = useState("gratuito");
  const [cnpj, setCnpj] = useState("");
  const [enterprisePhone, setEnterprisePhone] = useState("");
  const [preferredContact, setPreferredContact] = useState<PreferredEnterpriseContact>("whatsapp");
  const [enterpriseSeats, setEnterpriseSeats] = useState("1");
  const [enterpriseMessage, setEnterpriseMessage] = useState("");

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState<string | null>(null);

  const usernameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => { if (avatarPreview) URL.revokeObjectURL(avatarPreview); };
  }, [avatarPreview]);

  useEffect(() => {
    if (freePlan && selectedPlan === "gratuito") setSelectedPlan(freePlan.id);
  }, [freePlan, selectedPlan]);

  const onAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const checkUsername = useCallback(async (value: string) => {
    if (!value) { setUsernameState("idle"); return; }
    if (!USERNAME_RE.test(value)) { setUsernameState("invalid"); return; }
    setUsernameState("checking");
    try {
      const { data } = await supabase
        .from("profiles").select("id")
        .eq("username", value.toLowerCase()).maybeSingle();
      setUsernameState(data ? "taken" : "available");
    } catch { setUsernameState("idle"); }
  }, []);

  const checkEmail = useCallback(async (value: string) => {
    if (!value) { setEmailState("idle"); return; }
    if (!EMAIL_RE.test(value)) { setEmailState("invalid"); return; }
    setEmailState("checking");
    try {
      const { data } = await supabase
        .from("profiles").select("id")
        .eq("email", value.toLowerCase()).maybeSingle();
      setEmailState(data ? "taken" : "available");
    } catch { setEmailState("available"); }
  }, []);

  const onUsernameChange = (val: string) => {
    setUsername(val);
    setUsernameState(val ? "checking" : "idle");
    if (usernameTimer.current) clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(() => checkUsername(val.trim()), 600);
  };

  const onEmailChange = (val: string) => {
    setEmail(val);
    setEmailState(val ? "checking" : "idle");
    if (emailTimer.current) clearTimeout(emailTimer.current);
    emailTimer.current = setTimeout(() => checkEmail(val.trim()), 600);
  };

  const toggleArea = (area: string) =>
    setSelectedAreas((prev) => prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]);

  function usernameHint(state: ValidationState): string | null {
    if (state === "available") return t("cad_username_available");
    if (state === "taken") return t("cad_username_taken_hint");
    if (state === "invalid") return t("cad_username_invalid_hint");
    return null;
  }

  function emailHint(state: ValidationState): string | null {
    if (state === "available") return t("cad_email_available");
    if (state === "taken") return t("cad_email_taken_hint");
    if (state === "invalid") return t("cad_email_invalid_hint");
    return null;
  }

  function hintColor(state: ValidationState): string {
    if (state === "available") return "#2ecc71";
    if (state === "taken" || state === "invalid") return "#e74c3c";
    return "#8a93a2";
  }

  const validateStep1 = (): string | null => {
    if (!fullName.trim()) return t("cad_validate_name");
    if (!username.trim()) return t("cad_validate_username");
    if (usernameState === "invalid") return t("cad_validate_username_invalid");
    if (usernameState === "taken") return t("cad_validate_username_taken");
    if (usernameState === "checking") return t("cad_validate_username_checking");
    if (!email.trim()) return t("cad_validate_email");
    if (emailState === "invalid") return t("cad_validate_email_invalid");
    if (emailState === "taken") return t("cad_validate_email_taken");
    if (emailState === "checking") return t("cad_validate_email_checking");
    if (!password) return t("cad_validate_password");
    if (password.length < 6) return t("cad_validate_password_length");
    if (!/[A-Z]/.test(password)) return t("cad_validate_password_upper");
    if (!/[a-z]/.test(password)) return t("cad_validate_password_lower");
    if (!/[0-9]/.test(password)) return t("cad_validate_password_number");
    if (password !== confirmPassword) return t("cad_validate_password_match");
    if (!termsAccepted) return t("cad_validate_terms");
    if (!ageConfirmed) return t("cad_validate_age");
    return null;
  };

  const validateStep2 = (): string | null => {
    if (selectedAreas.length === 0) return t("cad_validate_areas");
    return null;
  };
  const validatePlanSelection = (): string | null => {
    if (selectedPlan !== "empresarial") return null;
    if (!company.trim()) return "Informe o nome da empresa para solicitar o plano EMPRESARIAL.";
    if (!cnpj.trim()) return "Informe o CNPJ da empresa.";
    if (!enterprisePhone.trim()) return "Informe um telefone ou WhatsApp para contato.";
    if (!Number.isInteger(Number(enterpriseSeats)) || Number(enterpriseSeats) < 1) return "Informe a quantidade de usuários.";
    if (!enterpriseMessage.trim()) return "Conte brevemente qual é o objetivo de uso.";
    return null;
  };

  const nextStep = async () => {
    setError(null);
    if (step === 0) {
      localStorage.setItem("ibhub_lang", lang);
      setStep(1);
    } else if (step === 1) {
      const err = validateStep1();
      if (err) { setError(err); return; }
      setStep(2);
    } else if (step === 2) {
      const err = validateStep2();
      if (err) { setError(err); return; }
      setStep(3);
    } else {
      const planError = validatePlanSelection();
      if (planError) { setError(planError); return; }
      setLoading(true);
      setLoadingMsg(t("cad_loading_creating"));

      const { error: err } = await signUp(email, password, fullName);
      if (err) {
        setLoading(false);
        setError(err);
        const errLower = err.toLowerCase();
        if (
          errLower.includes("email") ||
          errLower.includes("password") ||
          errLower.includes("senha") ||
          errLower.includes("weak") ||
          errLower.includes("fraca") ||
          errLower.includes("already") ||
          errLower.includes("cadastrado")
        ) {
          setStep(1);
        }
        return;
      }

      // Use getCachedSession() instead of supabase.auth.getUser() to avoid
      // re-acquiring the navigator lock right after signInWithPassword released it.
      const session = await getCachedSession();
      const currentUser = session?.user ?? null;
      if (currentUser) {
        setLoadingMsg(t("cad_loading_finishing"));

        let avatarUrl: string | null = null;
        if (avatarFile) {
          setLoadingMsg(t("cad_loading_uploading"));
          const ext = avatarFile.name.split(".").pop()?.toLowerCase() ?? "jpg";
          const path = `${currentUser.id}/avatar_${Date.now()}.${ext}`;
          const { data: uploadData, error: uploadError } = await supabase.storage
            .from("avatars")
            .upload(path, avatarFile, { contentType: avatarFile.type, upsert: true });
          if (!uploadError && uploadData) {
            const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(uploadData.path);
            avatarUrl = urlData.publicUrl;
          }
          setLoadingMsg(t("cad_loading_finishing"));
        }

        const utm = getStoredUtm();
        localStorage.setItem("ibhub_lang", lang);
        await supabase.from("profiles").upsert({
          id: currentUser.id,
          username: username.toLowerCase().trim(),
          areas_of_expertise: selectedAreas,
          company: company.trim() || null,
          position: role.trim() || null,
           plan: selectedPlan === "empresarial" ? (freePlan?.id ?? "gratuito") : selectedPlan,
          platform: "web",
          lang,
          ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
          ...(utm?.source   ? { signup_utm_source:   utm.source   } : {}),
          ...(utm?.medium   ? { signup_utm_medium:   utm.medium   } : {}),
          ...(utm?.campaign ? { signup_utm_campaign: utm.campaign } : {}),
          ...(utm?.term     ? { signup_utm_term:     utm.term     } : {}),
          ...(utm?.content  ? { signup_utm_content:  utm.content  } : {}),
          ...(utm?.ref_page ? { signup_ref_page:     utm.ref_page } : {}),
        }, { onConflict: "id" });

        if (inviteCode.trim()) {
          await applyCodeViaApi(currentUser.id, inviteCode.trim());
        }
        clearStoredUtm();

        await refreshProfileByUserId(currentUser.id);

         if (selectedPlan === "empresarial" && session?.access_token) {
           try {
             await submitEnterpriseInterest(session.access_token, {
               fullName: fullName.trim(),
               company: company.trim(),
               cnpj: cnpj.trim(),
               email: email.trim(),
               phone: enterprisePhone.trim(),
               preferredContact,
               seats: Number(enterpriseSeats),
               interestMessage: enterpriseMessage.trim(),
             });
           } catch (leadError) {
             setLoading(false);
             setError(leadError instanceof Error ? leadError.message : "Sua conta foi criada, mas não foi possível registrar o interesse comercial.");
             return;
           }
         }
      }

      setLoading(false);
       if (selectedPlan === "empresarial") {
         setLocation("/app");
       } else if (selectedPlan !== (freePlan?.id ?? "gratuito")) {
         setLocation(`/assinar?plano=${encodeURIComponent(selectedPlan)}`);
       } else {
         const redirect = sessionStorage.getItem("redirect_after_login");
         sessionStorage.removeItem("redirect_after_login");
         setLocation(redirect ?? "/app");
       }
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "12px 14px",
    borderRadius: 10,
    border: "1px solid #e8eaed",
    backgroundColor: "#f4f5f7",
    fontSize: 15,
    color: "#0d1b2a",
    outline: "none",
    boxSizing: "border-box",
    fontFamily: "inherit",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 13,
    fontWeight: 700,
    color: "#0d1b2a",
    display: "block",
    marginBottom: 6,
  };

  return (
    <div style={{
      minHeight: "100vh",
      backgroundColor: "#0d1b2a",
      display: "flex",
      flexDirection: "column",
    }}>
      {/* Header */}
      <div style={{
        backgroundColor: "#0d1b2a",
        padding: "16px 24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
        gap: 12,
      }}>
        <img src={`${import.meta.env.BASE_URL}logo-ibhub-branco.png`} alt="ibhub" style={{ height: 34, objectFit: "contain" }} />
      </div>

      {/* Progress */}
      {step > 0 && (
        <div style={{ display: "flex", gap: 6, padding: "12px 24px", backgroundColor: "#0d1b2a" }}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <div key={i} style={{
              flex: 1, height: 4, borderRadius: 2,
              backgroundColor: i < step - 1 ? "#c9a84c" : "rgba(255,255,255,0.12)",
              transition: "background-color 0.3s",
            }} />
          ))}
        </div>
      )}

      {/* Content */}
      <div style={{
        flex: 1,
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "24px 16px 48px",
        backgroundColor: "#f2f3f5",
      }}>
        <div style={{ width: "100%", maxWidth: 520 }}>
          {error && (
            <div style={{
              backgroundColor: "#fdecea", border: "1px solid #f5c6cb",
              borderRadius: 10, padding: "12px 14px", marginBottom: 20,
              fontSize: 14, color: "#c0392b",
            }}>⚠️ {error}</div>
          )}

          {loading ? (
            <div style={{ textAlign: "center", padding: "60px 0" }}>
              <div style={{
                width: 48, height: 48,
                border: "4px solid #e8eaed", borderTopColor: "#c9a84c",
                borderRadius: "50%", margin: "0 auto 20px",
                animation: "spin 1s linear infinite",
              }} />
              <p style={{ fontSize: 16, color: "#0d1b2a", fontWeight: 700 }}>{loadingMsg}</p>
              <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : step === 0 ? (
            <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 32, boxShadow: "0 4px 24px rgba(13,27,42,0.08)", textAlign: "center" }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>🌐</div>
              <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0d1b2a", marginBottom: 6 }}>{t("cad_choose_lang")}</h2>
              <p style={{ fontSize: 14, color: "#8a93a2", marginBottom: 28 }}>Choose your language</p>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 28 }}>
                {LANGS.map((l) => {
                  const isSelected = lang === l.code;
                  return (
                    <button
                      key={l.code}
                      onClick={() => {
                        setLang(l.code);
                        i18n.changeLanguage(l.code);
                      }}
                      style={{
                        display: "flex", flexDirection: "column", alignItems: "center",
                        gap: 8, padding: "18px 12px", borderRadius: 14,
                        border: `2px solid ${isSelected ? "#c9a84c" : "#e8eaed"}`,
                        backgroundColor: isSelected ? "rgba(201,168,76,0.06)" : "#f4f5f7",
                        cursor: "pointer", position: "relative", transition: "all 0.15s",
                      }}
                    >
                      {isSelected && (
                        <span style={{
                          position: "absolute", top: 6, right: 8,
                          fontSize: 11, color: "#c9a84c", fontWeight: 800,
                        }}>✓</span>
                      )}
                      <span style={{ fontSize: 28 }}>{l.flag}</span>
                      <span style={{ fontSize: 13, fontWeight: isSelected ? 700 : 500, color: isSelected ? "#c9a84c" : "#0d1b2a" }}>
                        {l.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                onClick={nextStep}
                style={{
                  width: "100%", backgroundColor: "#c9a84c", color: "#0d1b2a",
                  fontWeight: 800, fontSize: 15, padding: "14px",
                  borderRadius: 10, border: "none", cursor: "pointer",
                }}
              >
                {t("cad_continue")}
              </button>
            </div>
          ) : step === 1 ? (
            <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 28, boxShadow: "0 4px 24px rgba(13,27,42,0.08)" }}>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0d1b2a", marginBottom: 4 }}>{t("cad_step1_title")}</h2>
              <p style={{ fontSize: 14, color: "#8a93a2", marginBottom: 24 }}>{t("cad_step1_subtitle")}</p>

              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div>
                  <label style={labelStyle}>{t("cad_label_fullname")}</label>
                  <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={t("cad_placeholder_fullname")} style={inputStyle} />
                </div>

                <div>
                  <label style={labelStyle}>{t("cad_label_username")}</label>
                  <input type="text" value={username} onChange={(e) => onUsernameChange(e.target.value)} placeholder="@username" autoCapitalize="none" style={inputStyle} />
                  {usernameHint(usernameState) && (
                    <p style={{ fontSize: 12, color: hintColor(usernameState), marginTop: 4 }}>
                      {usernameHint(usernameState)}
                    </p>
                  )}
                </div>

                <div>
                  <label style={labelStyle}>{t("cad_label_email")}</label>
                  <input type="email" value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="seu@email.com" style={inputStyle} />
                  {emailHint(emailState) && (
                    <p style={{ fontSize: 12, color: hintColor(emailState), marginTop: 4 }}>
                      {emailHint(emailState)}
                    </p>
                  )}
                </div>

                <div>
                  <label style={labelStyle}>{t("cad_label_password")}</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t("cad_placeholder_password")}
                      style={{ ...inputStyle, paddingRight: 44 }}
                    />
                    <button type="button" onClick={() => setShowPassword(v => !v)} style={{
                      position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
                      background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "#8fa3b8",
                    }}>{showPassword ? "🙈" : "👁"}</button>
                  </div>
                  {password.length > 0 && (() => {
                    const rules = [
                      { ok: password.length >= 6, label: t("cad_pw_min6") },
                      { ok: /[A-Z]/.test(password), label: t("cad_pw_upper") },
                      { ok: /[a-z]/.test(password), label: t("cad_pw_lower") },
                      { ok: /[0-9]/.test(password), label: t("cad_pw_number") },
                    ];
                    return (
                      <div style={{ marginTop: 8, padding: "10px 12px", background: "#f4f5f7", borderRadius: 8, display: "flex", flexDirection: "column", gap: 5 }}>
                        {rules.map((r) => (
                          <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12 }}>
                            <span style={{ fontSize: 11, color: r.ok ? "#16a34a" : "#aab4c0" }}>{r.ok ? "✔" : "○"}</span>
                            <span style={{ color: r.ok ? "#16a34a" : "#7a8494", fontWeight: r.ok ? 600 : 400 }}>{r.label}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label style={labelStyle}>{t("cad_label_confirm_password")}</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("cad_placeholder_confirm_password")}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>{t("cad_label_invite")}</label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="Ex: ABCD1234"
                    maxLength={16}
                    style={{ ...inputStyle, fontFamily: "monospace", letterSpacing: 2, textTransform: "uppercase" }}
                  />
                  {inviteCode.trim() && (
                    <p style={{ fontSize: 12, color: "#c9a84c", marginTop: 4, fontWeight: 600 }}>
                      {t("cad_invite_detected")}
                    </p>
                  )}
                </div>

                <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
                  <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} style={{ marginTop: 2, accentColor: "#c9a84c" }} />
                  <span style={{ fontSize: 13, color: "#0d1b2a", lineHeight: 1.5 }}>
                    {t("cad_terms_accept")}{" "}
                    <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer" style={{ color: "#c9a84c", fontWeight: 700 }}>{t("cad_terms_link")}</a>{" "}
                    {t("cad_terms_and")}{" "}
                    <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer" style={{ color: "#c9a84c", fontWeight: 700 }}>{t("cad_privacy_link")}</a>
                  </span>
                </label>

                <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
                  <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} style={{ accentColor: "#c9a84c" }} />
                  <span style={{ fontSize: 13, color: "#0d1b2a" }}>{t("cad_age_confirm")}</span>
                </label>
              </div>

              <button
                onClick={nextStep}
                style={{
                  marginTop: 24, width: "100%", backgroundColor: "#c9a84c", color: "#0d1b2a",
                  fontWeight: 800, fontSize: 15, padding: "14px", borderRadius: 10, border: "none", cursor: "pointer",
                }}
              >{t("cad_continue")}</button>

              <div style={{ textAlign: "center", marginTop: 20 }}>
                <span style={{ fontSize: 14, color: "#8a93a2" }}>{t("cad_already_have")} </span>
                <Link href="/login" style={{ fontSize: 14, color: "#0d1b2a", fontWeight: 800, textDecoration: "none" }}>{t("cad_login")}</Link>
              </div>
            </div>
          ) : step === 2 ? (
            <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 28, boxShadow: "0 4px 24px rgba(13,27,42,0.08)" }}>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0d1b2a", marginBottom: 4 }}>{t("cad_step2_title")}</h2>
              <p style={{ fontSize: 14, color: "#8a93a2", marginBottom: 24 }}>{t("cad_step2_subtitle")}</p>

              {/* Avatar picker */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 28 }}>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  style={{
                    position: "relative", width: 96, height: 96, borderRadius: "50%",
                    border: "3px dashed #c9a84c", background: "none", cursor: "pointer",
                    overflow: "hidden", padding: 0,
                  }}
                >
                  {avatarPreview ? (
                    <img src={avatarPreview} alt={t("cad_photo_optional")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <div style={{
                      width: "100%", height: "100%", display: "flex", flexDirection: "column",
                      alignItems: "center", justifyContent: "center", gap: 4,
                      backgroundColor: "#f4f5f7",
                    }}>
                      <span style={{ fontSize: 28 }}>📷</span>
                      <span style={{ fontSize: 11, color: "#8a93a2", fontWeight: 600 }}>{t("cad_add_photo")}</span>
                    </div>
                  )}
                  {avatarPreview && (
                    <div style={{
                      position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.35)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      opacity: 0,
                      transition: "opacity 0.2s",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.opacity = "1")}
                    onMouseLeave={e => (e.currentTarget.style.opacity = "0")}
                    >
                      <span style={{ fontSize: 20 }}>✏️</span>
                    </div>
                  )}
                </button>
                <span style={{ fontSize: 12, color: "#8a93a2", marginTop: 8 }}>
                  {avatarPreview ? t("cad_photo_change") : t("cad_photo_optional")}
                </span>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: "none" }}
                  onChange={onAvatarChange}
                />
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 24 }}>
                {AREAS.map((area) => (
                  <button
                    key={area}
                    onClick={() => toggleArea(area)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 100,
                      border: selectedAreas.includes(area) ? "2px solid #c9a84c" : "2px solid #e8eaed",
                      backgroundColor: selectedAreas.includes(area) ? "#c9a84c" : "#f4f5f7",
                      color: selectedAreas.includes(area) ? "#0d1b2a" : "#8a93a2",
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: "pointer",
                      transition: "all 0.2s",
                    }}
                  >{area}</button>
                ))}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 24 }}>
                <div>
                  <label style={labelStyle}>{t("cad_label_company")}</label>
                  <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} placeholder={t("cad_placeholder_company")} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>{t("cad_label_role")}</label>
                  <input type="text" value={role} onChange={(e) => setRole(e.target.value)} placeholder={t("cad_placeholder_role")} style={inputStyle} />
                </div>
              </div>

              <div style={{ display: "flex", gap: 12 }}>
                <button
                  onClick={() => setStep(1)}
                  style={{
                    flex: 1, backgroundColor: "#f4f5f7", color: "#0d1b2a", fontWeight: 700,
                    fontSize: 15, padding: "14px", borderRadius: 10, border: "1px solid #e8eaed", cursor: "pointer",
                  }}
                >{t("cad_back")}</button>
                <button
                  onClick={nextStep}
                  style={{
                    flex: 2, backgroundColor: "#c9a84c", color: "#0d1b2a", fontWeight: 800,
                    fontSize: 15, padding: "14px", borderRadius: 10, border: "none", cursor: "pointer",
                  }}
                >{t("cad_continue")}</button>
              </div>
            </div>
          ) : (
            <div style={{ backgroundColor: "#ffffff", borderRadius: 16, padding: 28, boxShadow: "0 4px 24px rgba(13,27,42,0.08)" }}>
              <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0d1b2a", marginBottom: 4 }}>{t("cad_step3_title")}</h2>
              <p style={{ fontSize: 14, color: "#8a93a2", marginBottom: 24 }}>{t("cad_step3_subtitle")}</p>

              <div style={{ display: "grid", gap: 12, marginBottom: 20 }}>
                {plansLoading ? <p style={{ color: "#6b7280", textAlign: "center" }}>Carregando planos...</p> : (
                  <>
                    {[freePlan, ...paidPlans].filter(Boolean).map((plan) => {
                      const isSelected = selectedPlan === plan!.id;
                      return <button key={plan!.id} type="button" onClick={() => setSelectedPlan(plan!.id)}
                        style={{ textAlign: "left", border: `2px solid ${isSelected ? "#c9a84c" : "#e8eaed"}`, borderRadius: 14, padding: "16px", background: isSelected ? "rgba(201,168,76,0.08)" : "#fff", cursor: "pointer" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                          <strong style={{ color: "#0d1b2a", fontSize: 16 }}>{plan!.name}</strong>
                          <strong style={{ color: "#c9a84c" }}>{formatPlanPrice(plan!).main}{formatPlanPrice(plan!).period}</strong>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, width: "fit-content", marginTop: 10, padding: "7px 10px", borderRadius: 9, background: "rgba(201,168,76,0.12)", border: "1px solid rgba(201,168,76,0.4)" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 21, height: 21, borderRadius: 6, background: "#c9a84c", color: "#0d1b2a", fontSize: 9, fontWeight: 900 }}>IA</span>
                          <strong style={{ color: "#a47e25", fontSize: 18 }}>{plan!.ai_search_credits ?? 0}</strong>
                          <span style={{ color: "#6b7280", fontSize: 12, fontWeight: 700 }}>créditos de IA / mês</span>
                        </div>
                        <p style={{ margin: "7px 0 0", color: "#6b7280", fontSize: 13 }}>{plan!.subtitle || plan!.description}</p>
                      </button>;
                    })}
                    <button type="button" onClick={() => setSelectedPlan("empresarial")}
                      style={{ textAlign: "left", border: `2px solid ${selectedPlan === "empresarial" ? "#c9a84c" : "#0d1b2a"}`, borderRadius: 14, padding: "16px", background: selectedPlan === "empresarial" ? "rgba(201,168,76,0.08)" : "#0d1b2a", cursor: "pointer" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><strong style={{ color: "#fff", fontSize: 16 }}>EMPRESARIAL</strong><strong style={{ color: "#e8c87a" }}>Fale com vendas</strong></div>
                      <p style={{ margin: "7px 0 0", color: "#d7e0ea", fontSize: 13 }}>Planos sob medida, múltiplos usuários e atendimento comercial.</p>
                    </button>
                  </>
                )}
              </div>

              {selectedPlan === "empresarial" && (
                <div style={{ display: "grid", gap: 14, marginBottom: 20, padding: 16, background: "#f8f6ef", borderRadius: 12 }}>
                  <strong style={{ color: "#0d1b2a" }}>Conte-nos sobre sua empresa</strong>
                  <input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="CNPJ" style={inputStyle} />
                  <input value={enterprisePhone} onChange={(e) => setEnterprisePhone(e.target.value)} placeholder="Telefone ou WhatsApp" style={inputStyle} />
                  <select value={preferredContact} onChange={(e) => setPreferredContact(e.target.value as PreferredEnterpriseContact)} style={inputStyle}>
                    <option value="whatsapp">Preferência: WhatsApp</option><option value="phone">Preferência: telefone</option><option value="email">Preferência: e-mail</option>
                  </select>
                  <input value={enterpriseSeats} onChange={(e) => setEnterpriseSeats(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Quantidade de usuários" style={inputStyle} />
                  <textarea value={enterpriseMessage} onChange={(e) => setEnterpriseMessage(e.target.value)} placeholder="Qual é o objetivo de uso?" style={{ ...inputStyle, minHeight: 88, resize: "vertical" }} />
                  <p style={{ margin: 0, color: "#6b7280", fontSize: 12 }}>O envio não ativa uma assinatura. Nossa equipe entrará em contato.</p>
                </div>
              )}

              <div style={{ display: "flex", gap: 12 }}>
                <button
                  onClick={() => setStep(2)}
                  style={{
                    flex: 1, backgroundColor: "#f4f5f7", color: "#0d1b2a", fontWeight: 700,
                    fontSize: 15, padding: "14px", borderRadius: 10, border: "1px solid #e8eaed", cursor: "pointer",
                  }}
                >{t("cad_back")}</button>
                <button
                  onClick={nextStep}
                  disabled={loading}
                  style={{
                    flex: 2, backgroundColor: "#c9a84c", color: "#0d1b2a", fontWeight: 800,
                    fontSize: 15, padding: "14px", borderRadius: 10, border: "none",
                    cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1,
                  }}
                >
                  {loading ? loadingMsg : t("cad_create_account")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
