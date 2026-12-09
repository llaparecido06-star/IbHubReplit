import { useTranslation } from "react-i18next";
import { useState, useCallback, useRef, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { supabase, getCachedSession } from "@/lib/supabase";
import { getStoredUtm, clearStoredUtm } from "@/lib/utm";
import i18n from "@/i18n";
import { usePlans, formatPlanPrice } from "@/hooks/usePlans";
import { submitEnterpriseInterest, type PreferredEnterpriseContact } from "@/services/enterpriseLeads";
import { AuthBar, AlertIcon, PasswordInput, CheckIcon, DotIcon, CameraIcon, PencilIcon, GlobeIcon } from "./authParts";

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
    { code: "pt", label: t("signup_lang_pt") },
    { code: "en", label: t("signup_lang_en") },
    { code: "es", label: t("signup_lang_es") },
    { code: "it", label: t("signup_lang_it") },
    { code: "fr", label: t("signup_lang_fr") },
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
    if (!company.trim()) return t("cad_validate_company");
    if (!cnpj.trim()) return t("cad_validate_cnpj");
    if (!enterprisePhone.trim()) return t("cad_validate_phone");
    if (!Number.isInteger(Number(enterpriseSeats)) || Number(enterpriseSeats) < 1) return t("cad_validate_seats");
    if (!enterpriseMessage.trim()) return t("cad_validate_enterprise_message");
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
              setError(leadError instanceof Error ? leadError.message : t("cad_enterprise_interest_error"));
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


  const hintClass = (state: ValidationState) => (state === "available" ? " ok" : state === "taken" || state === "invalid" ? " bad" : "");

  return (
    <div className="ap au" style={{ minHeight: "100vh" }}>
      <AuthBar />

      {step > 0 && (
        <div className="au-progress" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => <i key={i} data-on={i < step} />)}
        </div>
      )}

      <main className="au-main">
        <div className="stage-light" />
        <div className="au-card wide">
          {error && <div className="au-err" role="alert" style={{ marginTop: 0, marginBottom: 20 }}><AlertIcon /><span>{error}</span></div>}

          {loading ? (
            <div className="au-spin" role="status">
              <i />
              <p>{loadingMsg}</p>
            </div>
          ) : step === 0 ? (
            <div>
              <div style={{ color: "var(--gold)" }}><GlobeIcon /></div>
              <h2 className="au-title" style={{ marginTop: 14 }}>{t("cad_choose_lang")}</h2>
              <p className="au-sub">{t("cad_choose_lang_subtitle")}</p>

              <div className="au-lang">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className="au-opt"
                    aria-pressed={lang === l.code}
                    onClick={() => {
                      setLang(l.code);
                      i18n.changeLanguage(l.code);
                    }}
                  >
                    <small>{l.code.toUpperCase()}</small>
                    <strong>{l.label}</strong>
                  </button>
                ))}
              </div>

              <button onClick={nextStep} className="btn block">{t("cad_continue")}</button>
            </div>
          ) : step === 1 ? (
            <div>
              <h2 className="au-title">{t("cad_step1_title")}</h2>
              <p className="au-sub">{t("cad_step1_subtitle")}</p>

              <div className="au-stack">
                <div>
                  <label className="au-label" htmlFor="cad-name">{t("cad_label_fullname")}</label>
                  <input id="cad-name" type="text" autoComplete="name" className="au-input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={t("cad_placeholder_fullname")} />
                </div>

                <div>
                  <label className="au-label" htmlFor="cad-user">{t("cad_label_username")}</label>
                  <input id="cad-user" type="text" autoComplete="username" className="au-input" value={username} onChange={(e) => onUsernameChange(e.target.value)} placeholder="@username" autoCapitalize="none" />
                  {usernameHint(usernameState) && <p className={`au-hint${hintClass(usernameState)}`}>{usernameHint(usernameState)}</p>}
                </div>

                <div>
                  <label className="au-label" htmlFor="cad-email">{t("cad_label_email")}</label>
                  <input id="cad-email" type="email" autoComplete="email" className="au-input" value={email} onChange={(e) => onEmailChange(e.target.value)} placeholder="seu@email.com" />
                  {emailHint(emailState) && <p className={`au-hint${hintClass(emailState)}`}>{emailHint(emailState)}</p>}
                </div>

                <div>
                  <label className="au-label" htmlFor="cad-pw">{t("cad_label_password")}</label>
                  <PasswordInput id="cad-pw" label={t("cad_label_password")} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("cad_placeholder_password")} />
                  {password.length > 0 && (
                    <div className="au-rules">
                      {[
                        { ok: password.length >= 6, label: t("cad_pw_min6") },
                        { ok: /[A-Z]/.test(password), label: t("cad_pw_upper") },
                        { ok: /[a-z]/.test(password), label: t("cad_pw_lower") },
                        { ok: /[0-9]/.test(password), label: t("cad_pw_number") },
                      ].map((r) => (
                        <div key={r.label} data-ok={r.ok}>
                          {r.ok ? <CheckIcon /> : <DotIcon />}
                          <span>{r.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="au-label" htmlFor="cad-pw2">{t("cad_label_confirm_password")}</label>
                  <input id="cad-pw2" type="password" autoComplete="new-password" className="au-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder={t("cad_placeholder_confirm_password")} />
                </div>

                <div>
                  <label className="au-label" htmlFor="cad-invite">{t("cad_label_invite")}</label>
                  <input id="cad-invite" type="text" className="au-input au-mono" value={inviteCode} onChange={(e) => setInviteCode(e.target.value.toUpperCase())} placeholder="Ex: ABCD1234" maxLength={16} />
                  {inviteCode.trim() && <p className="au-hint ok">{t("cad_invite_detected")}</p>}
                </div>

                <label className="au-check">
                  <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} />
                  <span>
                    {t("cad_terms_accept")}{" "}
                    <a href="/termos-de-uso" target="_blank" rel="noopener noreferrer">{t("cad_terms_link")}</a>{" "}
                    {t("cad_terms_and")}{" "}
                    <a href="/politica-de-privacidade" target="_blank" rel="noopener noreferrer">{t("cad_privacy_link")}</a>
                  </span>
                </label>

                <label className="au-check">
                  <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} />
                  <span>{t("cad_age_confirm")}</span>
                </label>
              </div>

              <button onClick={nextStep} className="btn block" style={{ marginTop: 26 }}>{t("cad_continue")}</button>

              <p className="au-foot">{t("cad_already_have")} <Link href="/login">{t("cad_login")}</Link></p>
            </div>
          ) : step === 2 ? (
            <div>
              <h2 className="au-title">{t("cad_step2_title")}</h2>
              <p className="au-sub">{t("cad_step2_subtitle")}</p>

              <div className="au-avatar">
                <button type="button" onClick={() => avatarInputRef.current?.click()} aria-label={avatarPreview ? t("cad_photo_change") : t("cad_add_photo")}>
                  {avatarPreview ? (
                    <>
                      <img src={avatarPreview} alt={t("cad_photo_optional")} />
                      <span className="over"><PencilIcon /></span>
                    </>
                  ) : (
                    <CameraIcon />
                  )}
                </button>
                <span className="cap">{avatarPreview ? t("cad_photo_change") : t("cad_photo_optional")}</span>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: "none" }}
                  onChange={onAvatarChange}
                />
              </div>

              <div className="au-chips">
                {AREAS.map((area) => (
                  <button key={area} type="button" className="au-chip" aria-pressed={selectedAreas.includes(area)} onClick={() => toggleArea(area)}>{area}</button>
                ))}
              </div>

              <div className="au-stack" style={{ marginTop: 0 }}>
                <div>
                  <label className="au-label" htmlFor="cad-company">{t("cad_label_company")}</label>
                  <input id="cad-company" type="text" autoComplete="organization" className="au-input" value={company} onChange={(e) => setCompany(e.target.value)} placeholder={t("cad_placeholder_company")} />
                </div>
                <div>
                  <label className="au-label" htmlFor="cad-role">{t("cad_label_role")}</label>
                  <input id="cad-role" type="text" autoComplete="organization-title" className="au-input" value={role} onChange={(e) => setRole(e.target.value)} placeholder={t("cad_placeholder_role")} />
                </div>
              </div>

              <div className="au-actions">
                <button onClick={() => setStep(1)} className="btn btn-ghost block">{t("cad_back")}</button>
                <button onClick={nextStep} className="btn block">{t("cad_continue")}</button>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="au-title">{t("cad_step3_title")}</h2>
              <p className="au-sub">{t("cad_step3_subtitle")}</p>

              <div className="au-plans">
                {plansLoading ? <p className="au-sub" style={{ textAlign: "center" }}>{t("cad_loading_plans")}</p> : (
                  <>
                    {[freePlan, ...paidPlans].filter(Boolean).map((plan) => {
                      const price = formatPlanPrice(plan!);
                      return (
                        <button key={plan!.id} type="button" className="au-plan" aria-pressed={selectedPlan === plan!.id} onClick={() => setSelectedPlan(plan!.id)}>
                          <div className="top">
                            <strong>{plan!.name}</strong>
                            <span>{price.main}{price.period}</span>
                          </div>
                          {(plan!.ai_search_credits ?? 0) > 0 && (
                            <div className="cr">{plan!.ai_search_credits} {t("cad_ai_credits_month")}</div>
                          )}
                          <p>{plan!.subtitle || plan!.description}</p>
                        </button>
                      );
                    })}
                    <button type="button" className="au-plan" aria-pressed={selectedPlan === "empresarial"} onClick={() => setSelectedPlan("empresarial")}>
                      <div className="top"><strong>{t("cad_business_plan")}</strong><span>{t("cad_contact_sales")}</span></div>
                      <p>{t("cad_business_desc")}</p>
                    </button>
                  </>
                )}
              </div>

              {selectedPlan === "empresarial" && (
                <div className="au-biz">
                  <strong>{t("cad_business_about")}</strong>
                  <input value={cnpj} onChange={(e) => setCnpj(e.target.value)} placeholder="CNPJ" aria-label="CNPJ" className="au-input" />
                  <input value={enterprisePhone} onChange={(e) => setEnterprisePhone(e.target.value)} placeholder="Telefone ou WhatsApp" aria-label="Telefone ou WhatsApp" autoComplete="tel" className="au-input" />
                  <select value={preferredContact} onChange={(e) => setPreferredContact(e.target.value as PreferredEnterpriseContact)} aria-label="Contato preferido" className="au-input">
                    <option value="whatsapp">{t("cad_preference_whatsapp")}</option><option value="phone">{t("cad_preference_phone")}</option><option value="email">{t("cad_preference_email")}</option>
                  </select>
                  <input value={enterpriseSeats} onChange={(e) => setEnterpriseSeats(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Quantidade de usuários" aria-label="Quantidade de usuários" className="au-input" />
                  <textarea value={enterpriseMessage} onChange={(e) => setEnterpriseMessage(e.target.value)} placeholder="Qual é o objetivo de uso?" aria-label="Qual é o objetivo de uso?" className="au-input" />
                  <p className="note">{t("cad_business_note")}</p>
                </div>
              )}

              <div className="au-actions">
                <button onClick={() => setStep(2)} className="btn btn-ghost block">{t("cad_back")}</button>
                <button onClick={nextStep} disabled={loading} className="btn block">
                  {loading ? loadingMsg : t("cad_create_account")}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
