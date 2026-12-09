import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { createCheckoutSession, createAnnualCheckoutSession } from "@/services/stripe";
import { submitEnterpriseInterest, type PreferredEnterpriseContact } from "@/services/enterpriseLeads";
import { hasPlanAccess } from "@/utils/entitlement";
import { usePlans, formatPlanPrice, formatOriginalPrice, calcDiscount, formatCents, getAnnualPlanOptions } from "@/hooks/usePlans";
import { subscriptionReturnPath, checkoutModeFromSearch, annualTotalCents } from "@/lib/planBilling";
import { CALCULATOR_FEATURE } from "@workspace/import-tax";
import "./landing.css";
import "./assinar.css";

const NAVY  = "#0d1b2a";
const DEEP  = "#0d1f35";
const GOLD  = "#c9a84c";

interface PlanFeature {
  label: string;
  desc: string;
  included: boolean;
}

interface PlanCopy {
  tag: string;
  tagline: string;
  features: PlanFeature[];
}

export const PLAN_COPY: Record<string, PlanCopy> = {
  starter: {
    tag: "Para acompanhar o mercado",
    tagline: "Acesso ao Mercado, sem créditos de IA de Mercado.",
    features: [
      { label: "Acesso ao Mercado", desc: "Consulte os conteúdos disponíveis no plano Starter", included: true },
      { label: "Créditos de IA de Mercado", desc: "Este plano não inclui créditos para pesquisas com IA", included: false },
    ],
  },
  basico: {
    tag: "Para começar no setor",
    tagline: "O essencial para se conectar e acompanhar o mercado.",
    features: [
      { label: "Rede profissional", desc: "Conexões com quem movimenta o vinho", included: true },
      { label: "Feed da comunidade", desc: "Conteúdos e oportunidades do setor", included: true },
      { label: "Créditos de IA", desc: "Buscas inteligentes na plataforma", included: true },
      { label: "Inteligência de mercado", desc: "Gráficos e KPIs avançados", included: false },
      { label: "Página corporativa e reveals", desc: "Ferramentas comerciais para empresas", included: false },
    ],
  },
  profissional: {
    tag: "Profissional individual",
    tagline: "Inteligência de mercado e dados exclusivos do setor.",
    features: [
      { label: "Tudo do Basic", desc: "Mais recursos para sua rotina profissional", included: true },
      { label: "Feed exclusivo da Ideal.BI", desc: "Conteúdo privilegiado para profissionais", included: true },
      { label: "Inteligência de mercado", desc: "Slides, gráficos e KPIs do setor", included: true },
      { label: "Créditos de IA", desc: "Respostas e oportunidades com mais precisão", included: true },
      { label: "Página corporativa e reveals", desc: "Ferramentas comerciais para empresas", included: false },
    ],
  },
  empresa: {
    tag: "Importadoras · Distribuidoras · Produtoras",
    tagline: "Presença corporativa e ferramentas de negócio.",
    features: [
      { label: "Tudo do Professional", desc: "Inteligência e rede em um só lugar", included: true },
      { label: "Página corporativa", desc: "Vitrine oficial da sua marca na rede", included: true },
      { label: "Vagas e apresentações", desc: "Atraia talentos e destaque seu negócio", included: true },
      { label: "Análises e reveals", desc: "Dados regionais e volume de exportação", included: true },
      { label: "Ideal 360 mensal", desc: "Gestão multiusuário e implantação dedicada", included: false },
    ],
  },
  executivo: {
    tag: "Líderes e gestores",
    tagline: "Poder total. Sem restrições.",
    features: [
      { label: "Tudo do Exclusive", desc: "A experiência completa para acelerar decisões", included: true },
      { label: "Conteúdo sem limitações", desc: "Acesso imediato e consumo no seu ritmo", included: true },
      { label: "Créditos de IA ampliados", desc: "Pesquisas para decisões estratégicas", included: true },
      { label: "Reveals ampliados", desc: "Mais acesso a dados e decisores", included: true },
      { label: "Ideal 360 mensal", desc: "Acesso para toda a equipe e implantação", included: true },
    ],
  },
};

export const PLAN_COPY_ALIASES: Record<string, string> = {
  basic: "basico",
  professional: "profissional",
  exclusive: "empresa",
  enterprise: "executivo",
};

const FAQS = [
  { q: "Posso cancelar a qualquer momento?",  a: "Sim. Você pode cancelar sua assinatura quando quiser, sem taxas ou multas. O acesso continua até o fim do período pago." },
  { q: "Como funciona o pagamento?",          a: "O pagamento é processado de forma segura via Stripe, com cartão de crédito. Você recebe o recibo por e-mail." },
  { q: "Posso mudar de plano depois?",        a: "Sim. Você pode fazer upgrade ou downgrade do seu plano a qualquer momento na sua conta." },
  { q: "Existe período de teste gratuito?",   a: "Oferecemos o plano Gratuito sem custo por tempo ilimitado. Você pode explorar o ibhub antes de decidir pelo Pro." },
];

const TRUST = ["Pagamento seguro via Stripe", "Cartão de crédito", "Cancele quando quiser", "Preços em reais", "Recibo por e-mail"];

export function PriceDisplay({ priceStr }: { priceStr: string }) {
  if (priceStr === "Grátis") return <span className="price-free">{priceStr}</span>;
  const parts   = priceStr.replace("R$ ", "").split(",");
  const integer = parts[0] ?? "0";
  const decimal = parts[1] ?? "00";
  return (
    <div className="price">
      <span className="cur">R$</span>
      <span className="int">{integer}</span>
      <span className="dec">,{decimal}</span>
    </div>
  );
}

export function Mark({ ok }: { ok: boolean }) {
  return (
    <svg className="mark" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ok ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 12h12" />}
    </svg>
  );
}

function FeatureList({ features, calculatorIncluded }: { features: PlanFeature[]; calculatorIncluded: boolean }) {
  const rows = [...features, { label: CALCULATOR_FEATURE, desc: "Simule o impacto no custo da importação, no caixa e no preço de venda", included: calculatorIncluded }];
  return (
    <ul className="as-feats">
      {rows.map((feature) => (
        <li key={feature.label} data-off={!feature.included}>
          <Mark ok={feature.included} />
          <div>
            <strong>{feature.label}</strong>
            <span>{feature.desc}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface EnterpriseFormState {
  fullName: string;
  company: string;
  cnpj: string;
  email: string;
  phone: string;
  preferredContact: PreferredEnterpriseContact;
  seats: string;
  interestMessage: string;
}

function EnterpriseInterestModal({ token, onClose }: { token: string; onClose: () => void }) {
  const [form, setForm] = useState<EnterpriseFormState>({
    fullName: "",
    company: "",
    cnpj: "",
    email: "",
    phone: "",
    preferredContact: "whatsapp",
    seats: "10",
    interestMessage: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fieldStyle = {
    width: "100%",
    border: "1px solid #d7dce3",
    borderRadius: 10,
    padding: "12px 13px",
    fontSize: 14,
    color: NAVY,
    background: "#fff",
    outline: "none",
    fontFamily: "inherit",
  } as const;

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      await submitEnterpriseInterest(token, {
        fullName: form.fullName.trim(),
        company: form.company.trim(),
        cnpj: form.cnpj.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        preferredContact: form.preferredContact,
        seats: Number(form.seats),
        interestMessage: form.interestMessage.trim(),
      });
      setSubmitted(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar seu interesse.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="enterprise-interest-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 500,
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: 20, background: "rgba(3,10,19,0.78)", backdropFilter: "blur(8px)",
      }}
    >
      <div style={{
        width: "100%", maxWidth: 680, maxHeight: "calc(100vh - 40px)", overflowY: "auto",
        borderRadius: 24, padding: "32px 34px",
        background: "#f9f8f6", color: NAVY,
        boxShadow: "0 24px 100px rgba(0,0,0,0.45)",
      }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 20, marginBottom: 24 }}>
          <div>
            <h2 id="enterprise-interest-title" style={{ fontSize: 30, lineHeight: 1.15, margin: 0, letterSpacing: "-0.03em", fontWeight: 700 }}>
              Plano Empresarial: vamos crescer juntos
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Fechar"
            style={{ border: "none", background: "transparent", color: "#7b8490", fontSize: 24, lineHeight: 1, cursor: "pointer" }}
          >
            ×
          </button>
        </div>

        {submitted ? (
          <div style={{ padding: "28px 0 8px", textAlign: "center" }}>
            <div style={{ width: 64, height: 64, margin: "0 auto 18px", borderRadius: "50%", background: `${GOLD}22`, color: GOLD, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 900 }}>✓</div>
            <h3 style={{ fontSize: 22, margin: "0 0 10px" }}>Interesse recebido!</h3>
            <p style={{ color: "#6b7280", lineHeight: 1.6, margin: "0 auto 24px", maxWidth: 480 }}>
              Nossa equipe comercial vai entrar em contato para entender seu cenário e apresentar a melhor solução para sua empresa.
            </p>
            <button type="button" onClick={onClose} style={{ border: "none", borderRadius: 12, padding: "13px 28px", background: GOLD, color: DEEP, fontWeight: 900, cursor: "pointer" }}>
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); void handleSubmit(); }}>
            <p style={{ color: "#6b7280", fontSize: 14, lineHeight: 1.6, margin: "0 0 24px" }}>
              Conte um pouco sobre sua operação. O plano Empresarial é personalizado para equipes que precisam de mais alcance, usuários e suporte comercial.
            </p>

            <div className="enterprise-interest-form-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                Seu nome
                <input required minLength={2} value={form.fullName} onChange={(event) => setForm((prev) => ({ ...prev, fullName: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Nome completo" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                Empresa
                <input required minLength={2} value={form.company} onChange={(event) => setForm((prev) => ({ ...prev, company: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="Nome da empresa" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                CNPJ
                <input required value={form.cnpj} onChange={(event) => setForm((prev) => ({ ...prev, cnpj: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="00.000.000/0000-00" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                E-mail
                <input required type="email" value={form.email} onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="voce@empresa.com.br" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                WhatsApp ou telefone
                <input required value={form.phone} onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} placeholder="(11) 99999-9999" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                Pessoas na equipe
                <input required type="number" min={1} max={100000} value={form.seats} onChange={(event) => setForm((prev) => ({ ...prev, seats: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }} />
              </label>
              <label style={{ fontSize: 12, fontWeight: 800 }}>
                Melhor canal
                <select value={form.preferredContact} onChange={(event) => setForm((prev) => ({ ...prev, preferredContact: event.target.value as PreferredEnterpriseContact }))} style={{ ...fieldStyle, display: "block", marginTop: 6 }}>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">E-mail</option>
                  <option value="phone">Telefone</option>
                </select>
              </label>
            </div>

            <label style={{ display: "block", fontSize: 12, fontWeight: 800, marginTop: 14 }}>
              O que sua empresa precisa?
              <textarea required minLength={10} value={form.interestMessage} onChange={(event) => setForm((prev) => ({ ...prev, interestMessage: event.target.value }))} style={{ ...fieldStyle, display: "block", marginTop: 6, minHeight: 96, resize: "vertical" }} placeholder="Ex.: precisamos de acesso para o time comercial e mais visibilidade para nosso portfólio." />
            </label>

            {error && <p style={{ color: "#b91c1c", background: "#fee2e2", borderRadius: 10, padding: "10px 12px", fontSize: 13, margin: "16px 0 0" }}>{error}</p>}

            <button type="submit" disabled={submitting} style={{ width: "100%", marginTop: 22, border: "none", borderRadius: 12, padding: "15px 20px", background: GOLD, color: DEEP, fontWeight: 900, fontSize: 14, cursor: submitting ? "wait" : "pointer", opacity: submitting ? 0.7 : 1 }}>
              {submitting ? "Enviando interesse…" : "Falar com o time comercial"}
            </button>
            <p style={{ color: "#9ca3af", fontSize: 11, textAlign: "center", margin: "12px 0 0" }}>
              Sem cobrança agora. Este formulário apenas registra seu interesse.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default function AssinarPage() {
  const { t } = useTranslation();
  const { session, profile } = useAuth();
  const [, setLocation]      = useLocation();
  const [loading, setLoading]             = useState<string | null>(null);
  const [error, setError]                 = useState<string | null>(null);
  const [billingCycle, setBillingCycle]   = useState<"monthly" | "annual">("monthly");
  const [enterpriseModalOpen, setEnterpriseModalOpen] = useState(false);
  const autoTriggered                     = useRef(false);

  const { paidPlans, freePlan, getPlanLabel, loading: plansLoading, error: plansError } = usePlans();

  const currentPlan  = profile?.plan ?? "gratuito";
  const hasActiveSub = hasPlanAccess(profile);
  const isFree       = !hasActiveSub;
  const hasAnnualPlans = paidPlans.some((plan) => getAnnualPlanOptions(plan).length > 0);
  const displayedPaidPlans = [...(billingCycle === "annual"
    ? paidPlans.filter((plan) => getAnnualPlanOptions(plan).length > 0)
    : paidPlans)].sort((a, b) => {
      const priceA = billingCycle === "annual"
        ? getAnnualPlanOptions(a)[0]?.priceCents ?? Number.MAX_SAFE_INTEGER
        : a.price_cents;
      const priceB = billingCycle === "annual"
        ? getAnnualPlanOptions(b)[0]?.priceCents ?? Number.MAX_SAFE_INTEGER
        : b.price_cents;
      return priceA - priceB;
    });

  function openEnterpriseInterest() {
    if (!session) {
      sessionStorage.setItem("redirect_after_login", "/assinar?interesse=empresarial");
      setLocation("/login");
      return;
    }
    setEnterpriseModalOpen(true);
  }

  async function handleAssinar(planId: string, mode: "monthly" | "onetime" | "recurring" = "monthly") {
    if (!session) {
      sessionStorage.setItem("redirect_after_login", subscriptionReturnPath(planId, mode));
      setLocation("/login");
      return;
    }
    const key = mode === "monthly" ? planId : `${planId}-${mode}`;
    setLoading(key);
    setError(null);
    try {
      let url: string;
      if (mode === "onetime" || mode === "recurring") {
        const result = await createAnnualCheckoutSession(session.access_token, planId, mode);
        url = result.url;
      } else {
        const result = await createCheckoutSession(session.access_token, planId);
        url = result.url;
      }
      window.location.href = url;
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : "Erro ao iniciar checkout. Tente novamente.";
      const message = raw.toLowerCase().includes("no such price")
        ? "Erro de configuração: price ID anual não configurado no Plan Builder."
        : raw;
      setError(message);
    } finally {
      setLoading(null);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("ciclo") === "anual") setBillingCycle("annual");
  }, []);

  useEffect(() => {
    if (autoTriggered.current || !session || plansLoading || paidPlans.length === 0) return;
    const params     = new URLSearchParams(window.location.search);
    const planoParam = params.get("plano");
    if (!planoParam) return;
    const plan = paidPlans.find(p => p.id === planoParam);
    if (!plan) return;
    autoTriggered.current = true;
    let mode: "monthly" | "onetime" | "recurring";
    try {
      mode = checkoutModeFromSearch(params);
      if (mode !== "monthly" && !getAnnualPlanOptions(plan).some(o => o.mode === mode && o.checkoutAvailable)) {
        throw new Error("Esta modalidade anual não está disponível. Escolha uma opção abaixo.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Modalidade de pagamento indisponível.");
      return;
    }
    window.history.replaceState({}, "", window.location.pathname);
    handleAssinar(planoParam, mode);
  }, [session, plansLoading, paidPlans]);

  return (
    <div className="ap as">
      {/* ── Header ── */}
      <header className="nav">
        <nav className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-4 px-6 md:px-10">
          <button onClick={() => setLocation(session ? "/app" : "/")} className="as-brand">
            <img src={`${import.meta.env.BASE_URL}logo-ibhub-branco.png`} alt="ibhub" width={96} height={48} style={{ height: 30, width: "auto" }} />
            <span className="as-crumb">Planos</span>
          </button>
          <div className="flex items-center gap-3">
            {session && currentPlan !== "gratuito" && hasActiveSub && (
              <span className="as-active">{getPlanLabel(currentPlan)} · Ativo</span>
            )}
            {!session && <button onClick={() => setLocation("/login")} className="btn btn-sm btn-ghost">Entrar</button>}
          </div>
        </nav>
      </header>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden px-6 pb-16 pt-20 text-center md:pb-24 md:pt-28">
        <div className="stage-light" />
        <div className="relative mx-auto max-w-[880px]">
          <h1 className="rise d1" style={{ fontSize: "clamp(2.5rem, 6.6vw, 5rem)", lineHeight: 1.02 }}>Sua carreira no vinho merece mais.</h1>
          <p className="rise d2 mx-auto mt-6 max-w-[44ch]" style={{ fontSize: "clamp(1.1rem, 1.8vw, 1.35rem)", lineHeight: 1.5, color: "var(--ivory-dim)" }}>
            Acesse inteligência de mercado exclusiva, crie conexões reais e expanda seus negócios.
          </p>
          <div className="rise d3 mt-9">
            <a href="#planos" className="btn">Ver planos e preços</a>
          </div>
        </div>
      </section>

      {/* ── Plans ── */}
      <section id="planos" className="relative scroll-mt-16 px-6 pb-24 pt-8" style={{ background: "var(--bg-2)" }}>
        <div className="mx-auto max-w-[1240px] pt-16">
          <div className="mb-12 text-center">
            <h2 style={{ fontSize: "clamp(2rem, 4.6vw, 3.4rem)", lineHeight: 1.05 }}>{t("plans_invest_growth")}</h2>
            <p className="mx-auto mt-4 max-w-[40ch]" style={{ color: "var(--ivory-dim)", fontSize: "1.05rem" }}>{t("plans_no_fine_print")}</p>
          </div>

          {hasAnnualPlans && (
            <div className="mb-8 flex justify-center">
              <div className="seg" role="group" aria-label="Ciclo de cobrança">
                {(["monthly", "annual"] as const).map((cycle) => (
                  <button key={cycle} onClick={() => setBillingCycle(cycle)} data-on={billingCycle === cycle} aria-pressed={billingCycle === cycle}>
                    {cycle === "monthly" ? t("plans_monthly") : (<>{t("plans_yearly")} <small>{t("plans_save_up_to")}</small></>)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {billingCycle === "annual" && (
            <div className="as-annual">
              <div>
                <strong>Cerca de 2 meses de economia no plano anual</strong>
                <p>Pague o valor anual de uma vez e aproveite 12 meses de acesso. Renovação automática anual, cancelável para o próximo período.</p>
              </div>
              <span>12 pelo preço de 10</span>
            </div>
          )}

          {(error || plansError) && <div className="as-error" role="alert">{error || plansError}</div>}

          {plansLoading ? (
            <p className="py-20 text-center" style={{ color: "var(--ivory-dim)" }}>Carregando planos…</p>
          ) : (
            <>
              <div className="as-plans" data-n={displayedPaidPlans.length}>
                {displayedPaidPlans.map((plan) => {
                  const isCurrent  = plan.id === currentPlan && hasActiveSub;
                  const isLoading  = loading === plan.id;
                  const planKey    = plan.name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
                  const isPopular  = plan.id === "empresa"
                    || planKey.includes("exclusive")
                    || plan.price_cents === 37500;
                  const price      = formatPlanPrice(plan);
                  const origPrice  = formatOriginalPrice(plan);
                  const discount   = calcDiscount(plan);
                  const copy       = PLAN_COPY[plan.id]
                    ?? PLAN_COPY[planKey]
                    ?? PLAN_COPY[PLAN_COPY_ALIASES[planKey] ?? ""]
                    ?? null;

                  const annualOptions = getAnnualPlanOptions(plan);
                  const primaryAnnual = annualOptions[0];
                  const isAnnual = billingCycle === "annual" && !!primaryAnnual;
                  const displayPrice = isAnnual && primaryAnnual
                    ? { main: formatCents(primaryAnnual.priceCents), period: primaryAnnual.period }
                    : price;
                  const displayOrigPrice = isAnnual ? null : origPrice;
                  const displayDiscount = isAnnual ? null : discount;
                  const annualTotalStr = primaryAnnual
                    ? formatCents(annualTotalCents(primaryAnnual))
                    : "";
                  const primaryBtn = isPopular ? "btn btn-ink block" : "btn btn-ghost block";

                  return (
                    <article key={plan.id} className={`as-card${isPopular ? " pop" : ""}`}>
                      {isCurrent
                        ? <span className="as-flag current">Seu plano atual</span>
                        : isPopular && <span className="as-flag">Recomendado</span>}

                      <h3 className="as-name">{plan.name}</h3>
                      {copy?.tagline && <p className="as-tagline">{copy.tagline}</p>}
                      <p className="as-credits">{(plan.ai_search_credits ?? 0) > 0 ? <><b>{plan.ai_search_credits}</b> créditos de IA por mês</> : "Sem créditos de IA"}</p>

                      <div className="as-price">
                        {displayOrigPrice && <div className="orig">De {displayOrigPrice}/mês</div>}
                        <div className="flex items-center gap-3">
                          <PriceDisplay priceStr={displayPrice.main} />
                          {displayDiscount && <span className="disc">−{displayDiscount}%</span>}
                        </div>
                        {displayPrice.period && <div className="per">{displayPrice.period}</div>}
                        {isAnnual && <div className="per">Total anual: {annualTotalStr}</div>}
                      </div>

                      <FeatureList features={copy?.features ?? []} calculatorIncluded={plan.features.includes(CALCULATOR_FEATURE)} />

                      {isCurrent ? (
                        <div className="as-current">Plano atual</div>
                      ) : isAnnual ? (
                        <div className="flex flex-col gap-2">
                          {annualOptions.map((option, index) => (
                            <button
                              key={option.mode}
                              onClick={() => handleAssinar(plan.id, option.mode)}
                              disabled={!!loading || !option.checkoutAvailable}
                              className={index === 0 ? primaryBtn : "btn btn-ghost block"}
                              style={{ opacity: (!!loading && loading !== `${plan.id}-${option.mode}`) ? 0.55 : 1 }}
                            >
                              {loading === `${plan.id}-${option.mode}`
                                ? "Redirecionando…"
                                : option.checkoutAvailable
                                  ? `${option.mode === "onetime" ? "Pagar" : "Assinar"} ${formatCents(option.priceCents)}${option.period} · ${option.label}`
                                  : `${formatCents(option.priceCents)}${option.period} · Em breve`}
                            </button>
                          ))}
                          <p className="as-note">
                            {primaryAnnual?.period === "/ano" && primaryAnnual.mode === "recurring"
                              ? "Uma cobrança integral por ano · 12 meses de acesso · renovação automática anual"
                              : "Condições anuais configuradas para este plano"}
                          </p>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleAssinar(plan.id)}
                          disabled={isLoading || !!loading}
                          className={primaryBtn}
                          style={{ opacity: (isLoading || (!!loading && loading !== plan.id)) ? 0.55 : 1 }}
                        >
                          {isLoading ? "Redirecionando…" : `Assinar ${plan.name}`}
                        </button>
                      )}
                      {!isCurrent && !isAnnual && <p className="as-note">Cancele quando quiser · Sem fidelidade</p>}
                    </article>
                  );
                })}
              </div>

              <div className="as-ent">
                <div>
                  <h3>Empresarial</h3>
                  <p>Para empresas que precisam escalar presença, inteligência e colaboração em equipe.</p>
                </div>
                <ul>
                  {[
                    "Usuários e acessos para toda a equipe",
                    "Créditos de IA sob medida para a operação",
                    "Página corporativa com maior destaque",
                    "Suporte comercial e implantação dedicada",
                  ].map((benefit) => (
                    <li key={benefit}><Mark ok />{benefit}</li>
                  ))}
                </ul>
                <div className="as-ent-cta">
                  <strong>Preço personalizado</strong>
                  <button type="button" className="btn" onClick={openEnterpriseInterest}>Falar com vendas</button>
                  <span>Sem checkout automático</span>
                </div>
              </div>

              {freePlan && (
                <p className="mt-10 text-center" style={{ fontSize: "0.95rem", color: "var(--ivory-dim)" }}>
                  {isFree
                    ? <>Você está no plano <strong style={{ color: "var(--ivory)" }}>{freePlan.name}</strong> · Acesso básico à plataforma</>
                    : <>Ou continue com o plano <strong style={{ color: "var(--ivory)" }}>{freePlan.name}</strong> gratuitamente</>}
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* ── Confiança ── */}
      <div className="as-trust">
        {TRUST.map((item) => <span key={item}>{item}</span>)}
      </div>

      {/* ── Sem risco ── */}
      <section className="px-6 py-24 text-center md:py-32">
        <div className="mx-auto max-w-[620px]">
          <h2 style={{ fontSize: "clamp(2rem, 4.2vw, 3rem)", lineHeight: 1.05 }}>Sem risco para você</h2>
          <p className="mt-5" style={{ color: "var(--ivory-dim)", lineHeight: 1.7, fontSize: "1.1rem" }}>
            Se por qualquer motivo você não ficar satisfeito, basta cancelar quando quiser — sem perguntas, sem multas. Seu acesso continua ativo até o fim do período já pago.
          </p>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="px-6 py-24" style={{ background: "var(--bg-2)" }}>
        <div className="mx-auto max-w-[760px]">
          <h2 className="mb-10" style={{ fontSize: "clamp(2rem, 4.2vw, 3rem)", lineHeight: 1.05 }}>Dúvidas frequentes</h2>
          {FAQS.map((faq) => (
            <details key={faq.q} className="faq">
              <summary><span>{faq.q}</span><span className="plus" aria-hidden="true" /></summary>
              <p className="ans">{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── Fechamento ── */}
      <section className="relative overflow-hidden px-6 py-28 text-center md:py-36">
        <div className="stage-light" style={{ top: "auto", bottom: 0, transform: "translateX(-50%) scaleY(-1)", opacity: 0.8 }} />
        <div className="relative mx-auto max-w-[760px]">
          <h2 style={{ fontSize: "clamp(2.2rem, 5.2vw, 4rem)", lineHeight: 1.04 }}>Pronto para elevar sua carreira?</h2>
          <p className="mx-auto mt-5 max-w-[40ch]" style={{ color: "var(--ivory-dim)", fontSize: "1.15rem", lineHeight: 1.5 }}>
            Escolha seu plano e comece a conectar seu negócio ao mercado do vinho.
          </p>
          <div className="mt-9"><a href="#planos" className="btn btn-xl">Ver planos</a></div>
          <p className="mt-8" style={{ fontSize: "0.9rem", color: "var(--ivory-dim)" }}>
            Dúvidas? <a href="mailto:contato@ibhub.com.br" style={{ color: "var(--ivory)", textUnderlineOffset: 4 }}>contato@ibhub.com.br</a>
          </p>
        </div>
      </section>
      {enterpriseModalOpen && session?.access_token && (
        <EnterpriseInterestModal
          token={session.access_token}
          onClose={() => setEnterpriseModalOpen(false)}
        />
      )}
    </div>
  );
}
