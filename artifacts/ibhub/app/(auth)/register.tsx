import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@/components/ui/Icon";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/context/AuthContext";
import { applyReferralCode, ensureReferralCode, submitEnterpriseInterest } from "@/services/api";
import { usePlans, formatPlanPrice, formatOriginalPrice, calcDiscount } from "@/hooks/usePlans";
import { useTranslation } from "react-i18next";
import { changeLocale } from "@/i18n";

const TOTAL_STEPS = 3;

const LANGS = [
  { code: "pt-BR", flag: "🇧🇷", label: "Português" },
  { code: "en",    flag: "🇬🇧", label: "English"   },
  { code: "es",    flag: "🇪🇸", label: "Español"   },
  { code: "it",    flag: "🇮🇹", label: "Italiano"  },
  { code: "fr",    flag: "🇫🇷", label: "Français"  },
];

const CONTINUE_LABEL: Record<string, string> = {
  "pt-BR": "Continuar →",
  en:      "Continue →",
  es:      "Continuar →",
  it:      "Continua →",
  fr:      "Continuer →",
};

interface Country {
  flag: string;
  name: string;
  code: string;  // ISO 3166-1 alpha-2
  ddi: string;
  placeholder: string;
}

const COUNTRIES: Country[] = [
  { flag: "🇧🇷", name: "Brasil",          code: "BR", ddi: "+55",  placeholder: "(11) 99999-9999" },
  { flag: "🇺🇸", name: "Estados Unidos",  code: "US", ddi: "+1",   placeholder: "(555) 000-0000" },
  { flag: "🇵🇹", name: "Portugal",        code: "PT", ddi: "+351", placeholder: "912 345 678" },
  { flag: "🇦🇷", name: "Argentina",       code: "AR", ddi: "+54",  placeholder: "11 1234-5678" },
  { flag: "🇨🇱", name: "Chile",           code: "CL", ddi: "+56",  placeholder: "9 1234 5678" },
  { flag: "🇺🇾", name: "Uruguai",         code: "UY", ddi: "+598", placeholder: "9123 4567" },
  { flag: "🇵🇾", name: "Paraguai",        code: "PY", ddi: "+595", placeholder: "981 234 567" },
  { flag: "🇧🇴", name: "Bolívia",         code: "BO", ddi: "+591", placeholder: "7123 4567" },
  { flag: "🇵🇪", name: "Peru",            code: "PE", ddi: "+51",  placeholder: "912 345 678" },
  { flag: "🇨🇴", name: "Colômbia",        code: "CO", ddi: "+57",  placeholder: "312 345 6789" },
  { flag: "🇲🇽", name: "México",          code: "MX", ddi: "+52",  placeholder: "55 1234 5678" },
  { flag: "🇪🇸", name: "Espanha",         code: "ES", ddi: "+34",  placeholder: "612 345 678" },
  { flag: "🇫🇷", name: "França",          code: "FR", ddi: "+33",  placeholder: "06 12 34 56 78" },
  { flag: "🇮🇹", name: "Itália",          code: "IT", ddi: "+39",  placeholder: "312 345 6789" },
  { flag: "🇩🇪", name: "Alemanha",        code: "DE", ddi: "+49",  placeholder: "1512 3456789" },
  { flag: "🇬🇧", name: "Reino Unido",     code: "GB", ddi: "+44",  placeholder: "7911 123456" },
  { flag: "🇨🇳", name: "China",           code: "CN", ddi: "+86",  placeholder: "138 0013 8000" },
  { flag: "🇯🇵", name: "Japão",           code: "JP", ddi: "+81",  placeholder: "90-1234-5678" },
  { flag: "🇦🇺", name: "Austrália",       code: "AU", ddi: "+61",  placeholder: "0412 345 678" },
  { flag: "🇿🇦", name: "África do Sul",   code: "ZA", ddi: "+27",  placeholder: "71 234 5678" },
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


type ValidationState = "idle" | "checking" | "available" | "taken" | "invalid";

function ValidationIcon({ state }: { state: ValidationState }) {
  if (state === "checking")
    return <ActivityIndicator size="small" color="#8fa3b8" style={{ marginLeft: 4 }} />;
  if (state === "available")
    return <Feather name="check-circle" size={18} color="#2ecc71" style={{ marginLeft: 4 }} />;
  if (state === "taken" || state === "invalid")
    return <Feather name="x-circle" size={18} color="#e74c3c" style={{ marginLeft: 4 }} />;
  return null;
}

function validationHint(field: "username" | "email", state: ValidationState, t: (k: string) => string): string | null {
  if (field === "username") {
    if (state === "available") return t("register_screen.username_available");
    if (state === "taken") return t("register_screen.username_taken");
    if (state === "invalid") return t("register_screen.username_invalid_hint");
  }
  if (field === "email") {
    if (state === "available") return t("register_screen.email_available");
    if (state === "taken") return t("register_screen.email_taken");
    if (state === "invalid") return t("register_screen.email_invalid");
  }
  return null;
}

const USERNAME_RE = /^[a-zA-Z0-9._]{3,}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const { signUp, refreshProfileByUserId, clearProfileCompletion } = useAuth();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(0);
  const [lang, setLang] = useState("pt-BR");
  const [inviteCode, setInviteCode] = useState("");

  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<Country>(COUNTRIES[0]);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");

  // País de origem (campo dedicado, separado do DDI do telefone)
  const [selectedOriginCountry, setSelectedOriginCountry] = useState<Country>(COUNTRIES[0]);
  const [showOriginCountryPicker, setShowOriginCountryPicker] = useState(false);
  const [originCountrySearch, setOriginCountrySearch] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  const [usernameState, setUsernameState] = useState<ValidationState>("idle");
  const [emailState, setEmailState] = useState<ValidationState>("idle");

  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [bio, setBio] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [certifications, setCertifications] = useState<string[]>([]);
  const [certInput, setCertInput] = useState("");
  const certInputRef = useRef<TextInput>(null);

  const [selectedPlan, setSelectedPlan] = useState("gratuito");
  const { paidPlans, freePlan, loading: plansLoading } = usePlans();
  const [enterpriseCnpj, setEnterpriseCnpj] = useState("");
  const [enterpriseContact, setEnterpriseContact] = useState<"email" | "phone" | "whatsapp">("whatsapp");
  const [enterpriseSeats, setEnterpriseSeats] = useState("1");
  const [enterpriseMessage, setEnterpriseMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("Criando conta...");
  const [error, setError] = useState<string | null>(null);
  const [pendingUtm, setPendingUtm] = useState<Record<string, string> | null>(null);

  const usernameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emailTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pre-fill invite code and UTM data saved by deep links / previous sessions.
  useEffect(() => {
    AsyncStorage.getItem("pending_invite_code").then((code) => {
      if (code && code.trim()) setInviteCode(code.trim().toUpperCase());
    }).catch(() => {});
    AsyncStorage.getItem("signup_utm").then((raw) => {
      if (!raw) return;
      try { setPendingUtm(JSON.parse(raw)); } catch { /* ignore */ }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (freePlan && selectedPlan === "gratuito") setSelectedPlan(freePlan.id);
  }, [freePlan, selectedPlan]);

  const checkUsername = useCallback(async (value: string) => {
    if (!value) { setUsernameState("idle"); return; }
    if (!USERNAME_RE.test(value)) { setUsernameState("invalid"); return; }
    setUsernameState("checking");
    try {
      const { data } = await supabase
        .from("profiles")
        .select("id")
        .eq("username", value.toLowerCase())
        .maybeSingle();
      setUsernameState(data ? "taken" : "available");
    } catch {
      setUsernameState("idle");
    }
  }, []);

  const checkEmail = useCallback(async (value: string) => {
    if (!value) { setEmailState("idle"); return; }
    if (!EMAIL_RE.test(value)) { setEmailState("invalid"); return; }
    setEmailState("checking");
    try {
      const { data } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", value.toLowerCase())
        .maybeSingle();
      setEmailState(data ? "taken" : "available");
    } catch {
      setEmailState("available");
    }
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

  const filteredCountries = useMemo(
    () =>
      countrySearch.trim()
        ? COUNTRIES.filter(
            (c) =>
              c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
              c.ddi.includes(countrySearch)
          )
        : COUNTRIES,
    [countrySearch]
  );

  const filteredOriginCountries = useMemo(
    () =>
      originCountrySearch.trim()
        ? COUNTRIES.filter((c) =>
            c.name.toLowerCase().includes(originCountrySearch.toLowerCase()) ||
            c.code.toLowerCase().includes(originCountrySearch.toLowerCase())
          )
        : COUNTRIES,
    [originCountrySearch]
  );

  const pickAvatar = async () => {
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          t("register_screen.permission_title"),
          t("register_screen.permission_gallery_msg"),
          [{ text: "OK" }],
        );
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled) setAvatarUri(result.assets[0].uri);
  };

  const uploadAvatarToStorage = async (userId: string, localUri: string): Promise<{ url: string | null; error: string | null }> => {
    try {
      const rawExt = (localUri.split(".").pop() ?? "jpg").split("?")[0].toLowerCase();
      const safeExt = ["jpg", "jpeg", "png", "webp"].includes(rawExt) ? rawExt : "jpg";
      const contentType = safeExt === "jpg" || safeExt === "jpeg" ? "image/jpeg" : `image/${safeExt}`;
      const filePath = `${userId}/avatar.${safeExt}`;
      const response = await fetch(localUri);
      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const { error } = await supabase.storage
        .from("avatars")
        .upload(filePath, bytes, { upsert: true, contentType });
      if (error) { console.warn("Avatar upload:", error.message); return { url: null, error: error.message }; }
      const { data } = supabase.storage.from("avatars").getPublicUrl(filePath);
      return { url: data.publicUrl ?? null, error: null };
    } catch (e) {
      console.warn("Avatar upload error:", e);
      return { url: null, error: "Falha ao enviar foto" };
    }
  };

  const toggleArea = (area: string) =>
    setSelectedAreas((prev) => {
      if (prev.includes(area)) return prev.filter((a) => a !== area);
      if (prev.length >= 3) return prev;
      return [...prev, area];
    });

  const addCertification = () => {
    const trimmed = certInput.trim();
    setCertInput("");
    if (!trimmed || certifications.includes(trimmed)) return;
    setCertifications((prev) => [...prev, trimmed]);
    // Keep keyboard open so the user can quickly type the next certification
    setTimeout(() => certInputRef.current?.focus(), 50);
  };

  const removeCertification = (cert: string) =>
    setCertifications((prev) => prev.filter((c) => c !== cert));

  const goBack = () => {
    if (step === 0) router.back();
    else if (step === 1) setStep(0);
    else setStep((s) => s - 1);
  };

  const validateStep1 = (): string | null => {
    if (!fullName.trim()) return t("register_screen.error_full_name");
    if (!username.trim()) return t("register_screen.error_username_required");
    if (usernameState === "invalid") return t("register_screen.error_username_invalid");
    if (usernameState === "taken") return t("register_screen.error_username_taken");
    if (usernameState === "checking") return t("register_screen.error_username_checking");
    if (!email.trim()) return t("register_screen.error_email_required");
    if (emailState === "invalid") return t("register_screen.error_email_invalid_val");
    if (emailState === "taken") return t("register_screen.error_email_taken_val");
    if (emailState === "checking") return t("register_screen.error_email_checking");
    if (!password) return t("register_screen.error_password_required");
    if (password.length < 6) return t("register_screen.error_password_short");
    if (password !== confirmPassword) return t("register_screen.error_password_mismatch");
    if (!termsAccepted) return t("register_screen.error_terms");
    if (!ageConfirmed) return t("register_screen.error_age");
    return null;
  };

  const validateStep2 = (): string | null => {
    if (selectedAreas.length === 0) return t("register_screen.error_areas");
    return null;
  };
  const validatePlanSelection = (): string | null => {
    if (selectedPlan !== "empresarial") return null;
    if (!company.trim()) return "Informe o nome da empresa.";
    if (!enterpriseCnpj.trim()) return "Informe o CNPJ.";
    if (!phone.trim()) return "Informe um telefone ou WhatsApp para contato.";
    if (!Number.isInteger(Number(enterpriseSeats)) || Number(enterpriseSeats) < 1) return "Informe a quantidade de usuários.";
    if (!enterpriseMessage.trim()) return "Conte qual é o objetivo de uso.";
    return null;
  };

  const nextStep = async () => {
    setError(null);
    if (step === 0) {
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
      setLoadingMsg(t("register_screen.loading_creating"));

      // Persist invite code before sign-up so AuthContext can apply it
      // even if email confirmation is required (fires on SIGNED_IN event).
      if (inviteCode.trim()) {
        await AsyncStorage.setItem("pending_invite_code", inviteCode.trim().toUpperCase());
      } else {
        await AsyncStorage.removeItem("pending_invite_code");
      }

      // 1. Criar conta no Supabase Auth
      const { error: err } = await signUp(email, password, fullName);
      if (err) {
        setLoading(false);
        setError(err);
        return;
      }

      // Immediately clear the profile-completion flag so the layout guard
      // doesn't redirect this email/password sign-up to the social-complete screen
      // before the profile upsert below (step 4) finishes.
      clearProfileCompletion();

      // 2. Obter o usuário recém-criado
      const { data: { user: currentUser } } = await supabase.auth.getUser();

      if (currentUser) {
        // 3. Upload da foto de perfil (se escolhida)
        let avatarUrl: string | null = null;
        if (avatarUri) {
          setLoadingMsg(t("register_screen.loading_photo"));
          const result = await uploadAvatarToStorage(currentUser.id, avatarUri);
          avatarUrl = result.url;
          if (result.error) {
            Alert.alert(t("register_screen.warning_title"), t("register_screen.photo_not_saved", { error: result.error }));
          }
        }

        // 4. Salvar todos os campos do formulário no perfil
        setLoadingMsg(t("register_screen.loading_profile"));
        const phoneWithDDI = phone.trim()
          ? `${selectedCountry.ddi}${phone.trim().replace(/\D/g, "")}`
          : null;

        const { error: upsertError } = await supabase.from("profiles").upsert({
          id:                 currentUser.id,
          full_name:          fullName.trim(),
          username:           username.toLowerCase().trim(),
          phone:              phoneWithDDI,
          country:            selectedOriginCountry.code,
          areas_of_expertise: selectedAreas,
          bio:                bio.trim() || null,
          company:            company.trim() || null,
          position:           role.trim() || null,
          certifications:     certifications.length > 0 ? certifications : [],
           plan:               selectedPlan === "empresarial" ? (freePlan?.id ?? "gratuito") : selectedPlan,
          lang:               lang === "pt-BR" ? "pt" : lang,
          platform:           Platform.OS,
          ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
          ...(pendingUtm?.source   ? { signup_utm_source:   pendingUtm.source   } : {}),
          ...(pendingUtm?.medium   ? { signup_utm_medium:   pendingUtm.medium   } : {}),
          ...(pendingUtm?.campaign ? { signup_utm_campaign: pendingUtm.campaign } : {}),
          ...(pendingUtm?.term     ? { signup_utm_term:     pendingUtm.term     } : {}),
          ...(pendingUtm?.content  ? { signup_utm_content:  pendingUtm.content  } : {}),
          ...(pendingUtm?.ref_page ? { signup_ref_page:     pendingUtm.ref_page } : {}),
        }, { onConflict: "id" });

        if (upsertError) {
          setLoading(false);
          setError(t("register_screen.error_profile", { error: upsertError.message }));
          return;
        }

        // Atribuir código de convite determinístico ao novo usuário
        await ensureReferralCode(currentUser.id);

        // Apply invite code if provided
        if (inviteCode.trim()) {
          await applyReferralCode(currentUser.id, inviteCode.trim());
        }
        // Clear UTM data — only needed at sign-up, not after
        AsyncStorage.removeItem("signup_utm").catch(() => {});

        // Reload profile so avatar appears immediately in header/tabs
        await refreshProfileByUserId(currentUser.id);

        if (selectedPlan === "empresarial") {
          try {
            await submitEnterpriseInterest({
              fullName: fullName.trim(),
              company: company.trim(),
              cnpj: enterpriseCnpj.trim(),
              email: email.trim(),
              phone: phoneWithDDI ?? phone.trim(),
              preferredContact: enterpriseContact,
              seats: Number(enterpriseSeats),
              interestMessage: enterpriseMessage.trim(),
            });
          } catch (leadError) {
            setLoading(false);
            setError(leadError instanceof Error ? leadError.message : "Sua conta foi criada, mas não foi possível registrar o interesse comercial.");
            return;
          }
        }

        setLoading(false);

        // Paid plans must go through Stripe — redirect to subscription page
        // so the user can complete payment and activate the plan.
         if (selectedPlan !== "empresarial" && selectedPlan !== (freePlan?.id ?? "gratuito")) {
          router.replace("/subscription" as any);
        } else {
          router.replace(redirect === "market-ai" ? "/(tabs)/market-ai" as any : "/(tabs)" as any);
        }
        return;
      }

      setLoading(false);
      router.replace(redirect === "market-ai" ? "/(tabs)/market-ai" as any : "/(tabs)" as any);
    }
  };

  const topPad = Platform.OS === "web" ? 0 : insets.top;

  return (
    <View style={styles.root}>
      <View style={[styles.headerBar, { paddingTop: topPad + 12 }]}>
        <TouchableOpacity onPress={goBack} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color="#f5f0e8" />
        </TouchableOpacity>
        <Image
          source={require("@/assets/images/logo_light.png")}
          style={{ width: 90, height: 36 }}
          contentFit="contain"
        />
        <View style={{ width: 32 }} />
      </View>

      {step > 0 && (
        <View style={styles.progressRow}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.progressBar,
                { backgroundColor: i < step - 1 ? "#c9a84c" : "rgba(255,255,255,0.18)" },
              ]}
            />
          ))}
        </View>
      )}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {step === 0 && (
            <View style={[styles.stepContainer, { alignItems: "center" }]}>
              <Text style={[styles.stepTitle, { textAlign: "center", marginBottom: 6 }]}>
                🌐 Escolha seu idioma
              </Text>
              <Text style={[styles.stepSubtitle ?? {}, { textAlign: "center", color: "#8fa3b8", fontSize: 14, marginBottom: 28 }]}>
                Choose your language
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "center", width: "100%" }}>
                {LANGS.map((l) => {
                  const isSelected = lang === l.code;
                  return (
                    <TouchableOpacity
                      key={l.code}
                      onPress={async () => {
                        setLang(l.code);
                        await changeLocale(l.code);
                      }}
                      activeOpacity={0.75}
                      style={{
                        width: "45%",
                        paddingVertical: 18,
                        paddingHorizontal: 12,
                        borderRadius: 14,
                        borderWidth: 2,
                        borderColor: isSelected ? "#c9a84c" : "rgba(255,255,255,0.15)",
                        backgroundColor: isSelected ? "rgba(201,168,76,0.12)" : "rgba(255,255,255,0.04)",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Text style={{ fontSize: 32 }}>{l.flag}</Text>
                      <Text style={{ color: isSelected ? "#c9a84c" : "#c9d4de", fontSize: 14, fontWeight: isSelected ? "700" : "500" }}>
                        {l.label}
                      </Text>
                      {isSelected && (
                        <View style={{ position: "absolute", top: 8, right: 8, width: 18, height: 18, borderRadius: 9, backgroundColor: "#c9a84c", alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ fontSize: 10, color: "#0d1b2a", fontWeight: "800" }}>✓</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                onPress={nextStep}
                activeOpacity={0.85}
                style={[styles.continueBtn, { marginTop: 32, width: "100%" }]}
              >
                <Text style={styles.continueBtnText}>{CONTINUE_LABEL[lang] ?? "Continuar →"}</Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 1 && (
            <View style={styles.stepContainer}>
              <Text style={styles.stepTitle}>{t("register_screen.step1_title")}</Text>

              <TouchableOpacity style={styles.avatarPicker} onPress={pickAvatar}>
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.avatarImage} contentFit="cover" />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Feather name="camera" size={28} color="#8fa3b8" />
                  </View>
                )}
                <View style={styles.avatarEditBadge}>
                  <Feather name="camera" size={13} color="#0d1b2a" />
                </View>
              </TouchableOpacity>

              <FormField icon="user" value={fullName} onChangeText={setFullName} placeholder={t("register_screen.placeholder_full_name")} />

              <View>
                <View style={styles.fieldWrap}>
                  <Feather name="at-sign" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                  <TextInput
                    style={styles.textInput}
                    placeholder="Username"
                    placeholderTextColor="#8fa3b8"
                    value={username}
                    onChangeText={onUsernameChange}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <ValidationIcon state={usernameState} />
                </View>
                {validationHint("username", usernameState, t) && (
                  <Text style={[
                    styles.fieldHint,
                    usernameState === "available" ? styles.hintSuccess : styles.hintError,
                  ]}>
                    {validationHint("username", usernameState, t)}
                  </Text>
                )}
              </View>

              <View>
                <View style={styles.fieldWrap}>
                  <Feather name="mail" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                  <TextInput
                    style={styles.textInput}
                    placeholder="E-mail"
                    placeholderTextColor="#8fa3b8"
                    value={email}
                    onChangeText={onEmailChange}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <ValidationIcon state={emailState} />
                </View>
                {validationHint("email", emailState, t) && (
                  <Text style={[
                    styles.fieldHint,
                    emailState === "available" ? styles.hintSuccess : styles.hintError,
                  ]}>
                    {validationHint("email", emailState, t)}
                  </Text>
                )}
              </View>

              {/* País de Origem */}
              <Text style={styles.originCountryLabel}>País de origem</Text>
              <TouchableOpacity
                style={styles.originCountryBtn}
                onPress={() => { setOriginCountrySearch(""); setShowOriginCountryPicker(true); }}
                activeOpacity={0.75}
              >
                <Feather name="globe" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                <Text style={styles.originCountryFlag}>{selectedOriginCountry.flag}</Text>
                <Text style={styles.originCountryName}>{selectedOriginCountry.name}</Text>
                <Feather name="chevron-down" size={14} color="#8fa3b8" />
              </TouchableOpacity>

              <View style={styles.phoneRow}>
                <TouchableOpacity
                  style={styles.countryBtn}
                  onPress={() => { setCountrySearch(""); setShowCountryPicker(true); }}
                  activeOpacity={0.75}
                >
                  <Text style={styles.countryFlag}>{selectedCountry.flag}</Text>
                  <Text style={styles.countryDdi}>{selectedCountry.ddi}</Text>
                  <Feather name="chevron-down" size={14} color="#8fa3b8" />
                </TouchableOpacity>
                <View style={[styles.fieldWrap, { flex: 1 }]}>
                  <TextInput
                    style={styles.textInput}
                    placeholder={selectedCountry.placeholder}
                    placeholderTextColor="#8fa3b8"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>

              <View style={styles.fieldWrap}>
                <Feather name="lock" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder={t("register_screen.placeholder_password")}
                  placeholderTextColor="#8fa3b8"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity onPress={() => setShowPassword((v) => !v)}>
                  <Feather name={showPassword ? "eye-off" : "eye"} size={18} color="#8fa3b8" />
                </TouchableOpacity>
              </View>

              <View style={styles.fieldWrap}>
                <Feather name="lock" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder={t("register_screen.placeholder_confirm_password")}
                  placeholderTextColor="#8fa3b8"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showConfirm}
                />
                <TouchableOpacity onPress={() => setShowConfirm((v) => !v)}>
                  <Feather name={showConfirm ? "eye-off" : "eye"} size={18} color="#8fa3b8" />
                </TouchableOpacity>
              </View>

              {/* Optional invite code */}
              <View style={styles.fieldWrap}>
                <Feather name="gift" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder={t("register_screen.placeholder_invite_code")}
                  placeholderTextColor="#8fa3b8"
                  value={inviteCode}
                  onChangeText={v => setInviteCode(v.toUpperCase())}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </View>

              <View style={styles.termsRow}>
                <TouchableOpacity
                  onPress={() => setTermsAccepted((v) => !v)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.checkbox, termsAccepted && styles.checkboxActive]}>
                    {termsAccepted && <Feather name="check" size={12} color="#0d1b2a" />}
                  </View>
                </TouchableOpacity>
                <Text style={styles.termsText} onPress={() => setTermsAccepted((v) => !v)}>
                  {t("register_screen.terms_prefix")}{" "}
                  <Text style={styles.termsLink} onPress={() => router.push("/terms-of-use")}>{t("register_screen.terms_of_use")}</Text>
                  {" "}{t("register_screen.terms_and")}{" "}
                  <Text style={styles.termsLink} onPress={() => router.push("/privacy-policy")}>{t("register_screen.privacy_policy")}</Text>
                </Text>
              </View>

              <TouchableOpacity
                style={styles.termsRow}
                onPress={() => setAgeConfirmed((v) => !v)}
                activeOpacity={0.7}
              >
                <View style={[styles.checkbox, ageConfirmed && styles.checkboxActive]}>
                  {ageConfirmed && <Feather name="check" size={12} color="#0d1b2a" />}
                </View>
                <Text style={styles.termsText}>
                  {t("register_screen.age_confirm_prefix")}{" "}
                  <Text style={{ fontWeight: "700", color: "#c9a84c" }}>{t("register_screen.age_confirm_highlight")}</Text>
                  {" "}{t("register_screen.age_confirm_suffix")}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 2 && (
            <View style={styles.stepContainer}>
              <Text style={styles.stepTitle}>{t("register_screen.step2_title")}</Text>
              <Text style={styles.stepSubtitle}>{t("register_screen.step2_subtitle")}</Text>
              <View style={styles.areasGrid}>
                {AREAS.map((area) => (
                  <TouchableOpacity
                    key={area}
                    style={[styles.areaChip, selectedAreas.includes(area) && styles.areaChipActive]}
                    onPress={() => toggleArea(area)}
                  >
                    <Text style={[styles.areaChipText, selectedAreas.includes(area) && styles.areaChipTextActive]}>
                      {area}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <FormField icon={undefined} value={company} onChangeText={setCompany} placeholder={t("register_screen.placeholder_company")} />
              <FormField icon={undefined} value={role} onChangeText={setRole} placeholder={t("register_screen.placeholder_role")} />

              {/* Bio */}
              <View style={styles.bioWrap}>
                <View style={styles.fieldWrap}>
                  <Feather name="file-text" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                  <TextInput
                    style={[styles.textInput, { flex: 1, height: 80, textAlignVertical: "top", paddingTop: 10 }]}
                    placeholder={t("register_screen.placeholder_bio")}
                    placeholderTextColor="#8fa3b8"
                    value={bio}
                    onChangeText={(v) => { if (v.length <= 200) setBio(v); }}
                    multiline
                    maxLength={200}
                  />
                </View>
                <Text style={styles.bioCount}>{bio.length}/200</Text>
              </View>

              {/* Certificações */}
              <View style={{ gap: 8 }}>
                <Text style={styles.certLabel}>{t("register_screen.certifications_label")}</Text>
                <View style={styles.certInputRow}>
                  <View style={[styles.fieldWrap, { flex: 1 }]}>
                    <Feather name="award" size={16} color="#8fa3b8" style={styles.fieldIcon} />
                    <TextInput
                      ref={certInputRef}
                      style={styles.textInput}
                      placeholder="Ex: WSET Level 3"
                      placeholderTextColor="#8fa3b8"
                      value={certInput}
                      onChangeText={setCertInput}
                      onSubmitEditing={addCertification}
                      returnKeyType="done"
                      blurOnSubmit={false}
                    />
                  </View>
                  <TouchableOpacity style={styles.certAddBtn} onPress={addCertification} activeOpacity={0.75}>
                    <Feather name="plus" size={18} color="#0d1b2a" />
                  </TouchableOpacity>
                </View>
                {/* Chips rendered BELOW the input so they appear in viewport even with keyboard open */}
                {certifications.length > 0 && (
                  <View style={styles.certChips}>
                    {certifications.map((cert) => (
                      <View key={cert} style={styles.certChipItem}>
                        <Text style={styles.certChipLabel} numberOfLines={1}>{cert}</Text>
                        <TouchableOpacity
                          onPress={() => removeCertification(cert)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel={`Remover ${cert}`}
                        >
                          <Feather name="x" size={13} color="#8fa3b8" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          )}

          {step === 3 && (
            <View style={styles.stepContainer}>
              <Text style={styles.stepTitle}>{t("register_screen.step3_title")}</Text>
              <Text style={styles.stepSubtitle}>{t("register_screen.step3_subtitle")}</Text>

              {plansLoading ? (
                <View style={{ alignItems: "center", paddingVertical: 24 }}>
                  <ActivityIndicator color="#c9a84c" />
                  <Text style={{ color: "#8fa3b8", fontSize: 13, marginTop: 8 }}>{t("register_screen.loading_plans")}</Text>
                </View>
              ) : (
                <View style={styles.plansContainer}>
                  {paidPlans.map((plan, idx) => {
                    const isSelected    = selectedPlan === plan.id;
                    const isPopular     = idx === 0;
                    const price         = formatPlanPrice(plan);
                    const originalPrice = formatOriginalPrice(plan);
                    const discount      = calcDiscount(plan);
                    const generalFeats  = plan.features.filter(f => !f.startsWith("mercado:"));

                    return (
                      <TouchableOpacity
                        key={plan.id}
                        style={[styles.planCard, isSelected && styles.planCardActive]}
                        onPress={() => setSelectedPlan(plan.id)}
                        activeOpacity={0.8}
                      >
                        {isPopular && !isSelected && (
                          <View style={styles.popularBadge}>
                            <Text style={styles.popularBadgeText}>{t("register_screen.badge_popular")}</Text>
                          </View>
                        )}
                        {isSelected && (
                          <View style={[styles.popularBadge, { backgroundColor: "#c9a84c" }]}>
                            <Text style={styles.popularBadgeText}>✓ {t("register_screen.badge_selected")}</Text>
                          </View>
                        )}
                        <View style={styles.planHeader}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.planName}>{plan.name}</Text>
                            <Text style={styles.planSubtitle2}>{plan.subtitle}</Text>
                          </View>
                          <View style={{ alignItems: "flex-end" }}>
                            {originalPrice && (
                              <Text style={{ fontSize: 11, color: "#8fa3b8", textDecorationLine: "line-through" }}>
                                {t("register_screen.price_from")}: {originalPrice}
                              </Text>
                            )}
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                              <Text style={styles.planPrice}>{price.main}</Text>
                              {discount && (
                                <View style={{ backgroundColor: "#d1fae5", paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5 }}>
                                  <Text style={{ fontSize: 9, fontWeight: "800", color: "#065f46" }}>-{discount}%</Text>
                                </View>
                              )}
                            </View>
                            {price.period && <Text style={{ color: "#8fa3b8", fontSize: 11 }}>{price.period}</Text>}
                          </View>
                        </View>
                        <View style={{
                          flexDirection: "row", alignItems: "center", alignSelf: "flex-start",
                          gap: 7, marginTop: 10, paddingHorizontal: 10, paddingVertical: 7,
                          borderRadius: 9, backgroundColor: "rgba(201,168,76,0.14)",
                          borderWidth: 1, borderColor: "rgba(201,168,76,0.42)",
                        }}>
                          <Feather name="zap" size={13} color="#c9a84c" />
                          <Text style={{ color: "#c9a84c", fontSize: 18, fontWeight: "900" }}>{plan.ai_search_credits ?? 0}</Text>
                          <Text style={{ color: "#d7e0ea", fontSize: 11, fontWeight: "800" }}>créditos de IA / mês</Text>
                        </View>
                        {plan.description && (
                          <Text style={{ fontSize: 12, color: "#8fa3b8", fontStyle: "italic", marginBottom: 6, lineHeight: 17 }}>
                            {plan.description}
                          </Text>
                        )}
                        {generalFeats.length > 0 && (
                          <View style={styles.planFeatures}>
                            {generalFeats.map((feat) => (
                              <View key={feat} style={styles.planFeatureRow}>
                                <Feather name="check" size={13} color="#c9a84c" />
                                <Text style={styles.planFeatureText}>{feat}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.planCard, selectedPlan === "empresarial" && styles.planCardActive, { backgroundColor: "#10243a" }]}
                    onPress={() => setSelectedPlan("empresarial")}
                    activeOpacity={0.8}
                  >
                    <View style={styles.planHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.planName, { color: "#fff" }]}>EMPRESARIAL</Text>
                        <Text style={[styles.planSubtitle2, { color: "#d7e0ea" }]}>Plano sob medida para equipes e negócios</Text>
                      </View>
                      <Text style={[styles.planPrice, { color: "#e8c87a", fontSize: 14 }]}>Fale com vendas</Text>
                    </View>
                    <Text style={{ fontSize: 12, color: "#d7e0ea", lineHeight: 17 }}>Múltiplos usuários, condições comerciais e suporte dedicado.</Text>
                  </TouchableOpacity>
                </View>
              )}

              {selectedPlan === "empresarial" && (
                <View style={[styles.paymentNotice, { alignItems: "stretch", gap: 10 }]}>
                  <Text style={{ color: "#0d1b2a", fontWeight: "800" }}>Dados para contato comercial</Text>
                  <TextInput style={[styles.textInput, { backgroundColor: "#fff", borderRadius: 9, paddingHorizontal: 12 }]} value={enterpriseCnpj} onChangeText={setEnterpriseCnpj} placeholder="CNPJ" placeholderTextColor="#8fa3b8" />
                  <TextInput style={[styles.textInput, { backgroundColor: "#fff", borderRadius: 9, paddingHorizontal: 12 }]} value={enterpriseSeats} onChangeText={(v) => setEnterpriseSeats(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="Quantidade de usuários" placeholderTextColor="#8fa3b8" />
                  <TextInput style={[styles.textInput, { backgroundColor: "#fff", borderRadius: 9, paddingHorizontal: 12, height: 82, textAlignVertical: "top" }]} value={enterpriseMessage} onChangeText={setEnterpriseMessage} multiline placeholder="Qual é o objetivo de uso?" placeholderTextColor="#8fa3b8" />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {(["whatsapp", "phone", "email"] as const).map((option) => <TouchableOpacity key={option} onPress={() => setEnterpriseContact(option)} style={{ paddingVertical: 7, paddingHorizontal: 9, borderRadius: 7, backgroundColor: enterpriseContact === option ? "#c9a84c" : "#fff" }}><Text style={{ fontSize: 12, color: "#0d1b2a" }}>{option === "whatsapp" ? "WhatsApp" : option === "phone" ? "Telefone" : "E-mail"}</Text></TouchableOpacity>)}
                  </View>
                  <Text style={styles.paymentNoticeText}>O envio não ativa uma assinatura. Nossa equipe entrará em contato.</Text>
                </View>
              )}
              {selectedPlan !== "empresarial" && selectedPlan !== (freePlan?.id ?? "gratuito") && (
                <View style={styles.paymentNotice}>
                  <Feather name="credit-card" size={14} color="#c9a84c" />
                  <Text style={styles.paymentNoticeText}>
                    {t("register_screen.payment_notice")}
                  </Text>
                </View>
              )}
            </View>
          )}

          <TouchableOpacity
            style={[styles.continueBtn, loading && { opacity: 0.7 }]}
            onPress={nextStep}
            disabled={loading}
          >
            {loading ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ActivityIndicator color="#0d1b2a" />
                <Text style={[styles.continueBtnText, { fontSize: 14 }]}>{loadingMsg}</Text>
              </View>
            ) : (
              <Text style={styles.continueBtnText}>
                {step === TOTAL_STEPS
                   ? (selectedPlan !== "empresarial" && selectedPlan !== (freePlan?.id ?? "gratuito") ? t("register_screen.btn_pay") : selectedPlan === "empresarial" ? "Enviar interesse" : t("register_screen.btn_finish"))
                  : t("register_screen.btn_continue")
                }
              </Text>
            )}
          </TouchableOpacity>

          {/* Discreet free plan option — bottom of step 3 */}
          {step === TOTAL_STEPS && (
            <TouchableOpacity
              style={{ paddingVertical: 14, alignItems: "center" }}
               onPress={() => { setSelectedPlan(freePlan?.id ?? "gratuito"); nextStep(); }}
              disabled={loading}
            >
              <Text style={{ color: "#8fa3b8", fontSize: 13, textDecorationLine: "underline" }}>
                {freePlan
                  ? t("register_screen.btn_free_named", { name: freePlan.name })
                  : t("register_screen.btn_free")
                }
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Modal — País de Origem */}
      <Modal
        visible={showOriginCountryPicker}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowOriginCountryPicker(false)}
      >
        <View style={styles.pickerModal}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>País de origem</Text>
            <TouchableOpacity onPress={() => setShowOriginCountryPicker(false)} style={styles.pickerClose}>
              <Feather name="x" size={22} color="#f5f0e8" />
            </TouchableOpacity>
          </View>

          <View style={styles.pickerSearch}>
            <Feather name="search" size={16} color="#8fa3b8" />
            <TextInput
              style={styles.pickerSearchInput}
              placeholder="Buscar país..."
              placeholderTextColor="#8fa3b8"
              value={originCountrySearch}
              onChangeText={setOriginCountrySearch}
              autoFocus
            />
            {originCountrySearch.length > 0 && (
              <TouchableOpacity onPress={() => setOriginCountrySearch("")}>
                <Feather name="x" size={16} color="#8fa3b8" />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={filteredOriginCountries}
            keyExtractor={(item) => item.code}
            renderItem={({ item }) => {
              const isSelected = item.code === selectedOriginCountry.code;
              return (
                <TouchableOpacity
                  style={[styles.pickerRow, isSelected && styles.pickerRowActive]}
                  onPress={() => {
                    setSelectedOriginCountry(item);
                    setShowOriginCountryPicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pickerFlag}>{item.flag}</Text>
                  <Text style={styles.pickerCountryName}>{item.name}</Text>
                  {isSelected && <Feather name="check" size={18} color="#c9a84c" />}
                </TouchableOpacity>
              );
            }}
            ItemSeparatorComponent={() => <View style={styles.pickerSeparator} />}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
        </View>
      </Modal>

      {/* Modal — Código do país (telefone) */}
      <Modal
        visible={showCountryPicker}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowCountryPicker(false)}
      >
        <View style={styles.pickerModal}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>{t("register_screen.picker_title")}</Text>
            <TouchableOpacity onPress={() => setShowCountryPicker(false)} style={styles.pickerClose}>
              <Feather name="x" size={22} color="#f5f0e8" />
            </TouchableOpacity>
          </View>

          <View style={styles.pickerSearch}>
            <Feather name="search" size={16} color="#8fa3b8" />
            <TextInput
              style={styles.pickerSearchInput}
              placeholder={t("register_screen.picker_search_placeholder")}
              placeholderTextColor="#8fa3b8"
              value={countrySearch}
              onChangeText={setCountrySearch}
              autoFocus
            />
            {countrySearch.length > 0 && (
              <TouchableOpacity onPress={() => setCountrySearch("")}>
                <Feather name="x" size={16} color="#8fa3b8" />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={filteredCountries}
            keyExtractor={(item) => item.ddi + item.name}
            renderItem={({ item }) => {
              const isSelected = item.name === selectedCountry.name;
              return (
                <TouchableOpacity
                  style={[styles.pickerRow, isSelected && styles.pickerRowActive]}
                  onPress={() => {
                    setSelectedCountry(item);
                    setPhone("");
                    setShowCountryPicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pickerFlag}>{item.flag}</Text>
                  <Text style={styles.pickerCountryName}>{item.name}</Text>
                  <Text style={styles.pickerDdi}>{item.ddi}</Text>
                  {isSelected && <Feather name="check" size={18} color="#c9a84c" />}
                </TouchableOpacity>
              );
            }}
            ItemSeparatorComponent={() => <View style={styles.pickerSeparator} />}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
        </View>
      </Modal>
    </View>
  );
}

function FormField({
  icon,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
  secureTextEntry,
}: {
  icon?: keyof typeof Feather.glyphMap;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  keyboardType?: any;
  autoCapitalize?: any;
  secureTextEntry?: boolean;
}) {
  return (
    <View style={styles.fieldWrap}>
      {icon && <Feather name={icon} size={16} color="#8fa3b8" style={styles.fieldIcon} />}
      <TextInput
        style={[styles.textInput, !icon && { paddingLeft: 2 }]}
        placeholder={placeholder}
        placeholderTextColor="#8fa3b8"
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? "words"}
        secureTextEntry={secureTextEntry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0d1b2a" },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  backBtn: { width: 32, height: 32, justifyContent: "center" },
  headerTitle: { color: "#f5f0e8", fontSize: 17, fontWeight: "700" },
  progressRow: { flexDirection: "row", gap: 6, paddingHorizontal: 20, marginBottom: 4 },
  progressBar: { flex: 1, height: 3, borderRadius: 2 },
  scroll: { paddingHorizontal: 20, paddingTop: 20, gap: 14 },
  errorBox: { backgroundColor: "rgba(231,76,60,0.15)", padding: 12, borderRadius: 10 },
  errorText: { color: "#e74c3c", fontSize: 13 },
  stepContainer: { gap: 14 },
  stepTitle: { color: "#f5f0e8", fontSize: 24, fontWeight: "800", letterSpacing: -0.3 },
  stepSubtitle: { color: "#8fa3b8", fontSize: 14, lineHeight: 20, marginTop: -6 },
  avatarPicker: { alignSelf: "center", position: "relative", marginBottom: 4 },
  avatarPlaceholder: {
    width: 90, height: 90, borderRadius: 45,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center",
  },
  avatarImage: { width: 90, height: 90, borderRadius: 45 },
  avatarEditBadge: {
    position: "absolute", bottom: 2, right: 2,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "#c9a84c",
    alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: "#0d1b2a",
  },
  fieldWrap: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 10, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14, minHeight: 52,
  },
  fieldIcon: { marginRight: 10 },
  textInput: {
    flex: 1, color: "#f5f0e8", fontSize: 15,
    paddingVertical: Platform.OS === "android" ? 14 : 0,
  },
  fieldHint: { fontSize: 12, marginTop: 5, marginLeft: 4 },
  hintSuccess: { color: "#2ecc71" },
  hintError: { color: "#e74c3c" },
  originCountryLabel: {
    color: "#8fa3b8", fontSize: 12, fontWeight: "600",
    textTransform: "uppercase", letterSpacing: 0.6,
    marginBottom: -6,
  },
  originCountryBtn: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 10, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14, paddingVertical: 14, minHeight: 52,
  },
  originCountryFlag: { fontSize: 22 },
  originCountryName: { flex: 1, color: "#f5f0e8", fontSize: 15 },
  phoneRow: { flexDirection: "row", gap: 10 },
  countryBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 10, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 12, paddingVertical: 14, minHeight: 52,
  },
  countryFlag: { fontSize: 22 },
  countryDdi: { color: "#f5f0e8", fontSize: 14, fontWeight: "600" },
  termsRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginTop: 4 },
  checkbox: {
    width: 20, height: 20, borderRadius: 5,
    borderWidth: 1.5, borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center", justifyContent: "center",
    marginTop: 1, flexShrink: 0,
  },
  checkboxActive: { backgroundColor: "#c9a84c", borderColor: "#c9a84c" },
  termsText: { color: "#8fa3b8", fontSize: 13, lineHeight: 19, flex: 1 },
  termsLink: { color: "#c9a84c", fontWeight: "600" },
  areasGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  areaChip: {
    paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 8, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  areaChipActive: { borderColor: "#c9a84c", backgroundColor: "rgba(201,168,76,0.12)" },
  areaChipText: { color: "#8fa3b8", fontSize: 14, fontWeight: "500" },
  areaChipTextActive: { color: "#c9a84c", fontWeight: "700" },
  plansContainer: { gap: 12 },
  planCard: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 14, borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 18, gap: 14, position: "relative",
  },
  planCardActive: { borderColor: "#c9a84c", backgroundColor: "rgba(201,168,76,0.06)" },
  popularBadge: {
    position: "absolute", top: -1, right: 14,
    backgroundColor: "#c9a84c",
    paddingHorizontal: 10, paddingVertical: 4,
    borderBottomLeftRadius: 8, borderBottomRightRadius: 8,
  },
  popularBadgeText: { color: "#0d1b2a", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  planHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  planName: { color: "#f5f0e8", fontSize: 18, fontWeight: "800" },
  planSubtitle2: { color: "#8fa3b8", fontSize: 12, marginTop: 2 },
  planPrice: { color: "#f5f0e8", fontSize: 16, fontWeight: "800" },
  planFeatures: { gap: 8 },
  planFeatureRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  planFeatureText: { color: "#c9d4de", fontSize: 14 },
  continueBtn: {
    backgroundColor: "#c9a84c", borderRadius: 10,
    paddingVertical: 17, alignItems: "center", marginTop: 8,
  },
  continueBtnText: { color: "#0d1b2a", fontSize: 16, fontWeight: "800" },
  pickerModal: { flex: 1, backgroundColor: "#0d1b2a" },
  pickerHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingTop: Platform.OS === "android" ? 20 : 24,
    paddingHorizontal: 20, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)",
    position: "relative",
  },
  pickerTitle: { color: "#f5f0e8", fontSize: 17, fontWeight: "700" },
  pickerClose: {
    position: "absolute", right: 20,
    top: Platform.OS === "android" ? 18 : 22, padding: 4,
  },
  pickerSearch: {
    flexDirection: "row", alignItems: "center", gap: 10,
    margin: 16, backgroundColor: "rgba(255,255,255,0.07)",
    borderRadius: 10, borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14, paddingVertical: 11,
  },
  pickerSearchInput: { flex: 1, color: "#f5f0e8", fontSize: 15 },
  pickerRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 20, paddingVertical: 15, gap: 14,
  },
  pickerRowActive: { backgroundColor: "rgba(201,168,76,0.08)" },
  pickerFlag: { fontSize: 26 },
  pickerCountryName: { flex: 1, color: "#f5f0e8", fontSize: 15, fontWeight: "500" },
  pickerDdi: { color: "#8fa3b8", fontSize: 14, fontWeight: "600", marginRight: 4 },
  pickerSeparator: { height: 1, backgroundColor: "rgba(255,255,255,0.06)", marginHorizontal: 20 },
  paymentNotice: {
    flexDirection: "row", alignItems: "flex-start", gap: 10,
    backgroundColor: "rgba(201,168,76,0.1)", borderRadius: 10,
    borderWidth: 1, borderColor: "rgba(201,168,76,0.25)",
    padding: 12, marginTop: 4,
  },
  paymentNoticeText: { flex: 1, color: "#c9a84c", fontSize: 13, lineHeight: 18 },
  bioWrap: { gap: 4 },
  bioCount: { color: "#8fa3b8", fontSize: 11, textAlign: "right", marginTop: 2 },
  certLabel: { color: "#8fa3b8", fontSize: 13, fontWeight: "600", marginBottom: 0 },
  certChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  certChipItem: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "rgba(201,168,76,0.1)", borderWidth: 1,
    borderColor: "rgba(201,168,76,0.3)", borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 7,
  },
  certChipLabel: { color: "#c9a84c", fontSize: 13, fontWeight: "600" },
  certInputRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  certAddBtn: {
    width: 52, height: 52, borderRadius: 10,
    backgroundColor: "#c9a84c",
    alignItems: "center", justifyContent: "center",
  },
});
