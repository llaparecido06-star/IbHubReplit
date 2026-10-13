import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { localeRoute, useI18n } from "../i18n";
import {
  Calendar, MapPin, CheckCircle2, ChevronRight, Globe, Lock, TrendingUp, 
  Users, Briefcase, BarChart3, Grape, Truck, Store, UserCheck, Landmark, Wine, 
  Database, FileText, Eye
} from "lucide-react";
import { LanguageSelector } from "../i18n";

const BASE = import.meta.env.BASE_URL;
const REFERRAL_STORAGE_KEY = "ibhub_event_referral";
const REFERRAL_SESSION_KEY = "ibhub_event_referral_session";

function getReferralCode(): string | null {
  const fromUrl = new URLSearchParams(window.location.search).get("ref")?.trim().toLowerCase() ?? "";
  if (/^[a-z0-9][a-z0-9-]{2,63}$/.test(fromUrl)) {
    localStorage.setItem(REFERRAL_STORAGE_KEY, fromUrl);
    return fromUrl;
  }
  const stored = localStorage.getItem(REFERRAL_STORAGE_KEY) ?? "";
  return /^[a-z0-9][a-z0-9-]{2,63}$/.test(stored) ? stored : null;
}

function getReferralSessionId(): string {
  const existing = sessionStorage.getItem(REFERRAL_SESSION_KEY);
  if (existing) return existing;
  const created = crypto.randomUUID();
  sessionStorage.setItem(REFERRAL_SESSION_KEY, created);
  return created;
}

const Section = ({ children, className = "", style = {}, id = "", overflowVisible = false }: any) => (
  <section
    id={id}
    className={`w-full relative ${overflowVisible ? "overflow-visible" : "overflow-hidden"} ${className}`}
    style={style}
  >
    {children}
  </section>
);

const TransitionBackground = ({ backgroundImage, className = "", style = {} }: any) => (
  <div
    className={`pointer-events-none absolute inset-x-0 -top-[40px] bottom-0 bg-cover bg-center ${className}`}
    style={{
      backgroundImage,
      WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
      maskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
      ...style,
    }}
    aria-hidden="true"
  />
);

const Container = ({ children, className = "" }: any) => (
  <div className={`max-w-7xl mx-auto px-6 md:px-12 ${className}`}>
    {children}
  </div>
);

const Button = ({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    {...props}
    className={`inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#D1A859] to-[#F1D574] hover:from-[#E0BE74] hover:to-[#F6E19A] text-black font-black uppercase tracking-widest text-sm py-4 px-8 rounded-2xl shadow-[0_4px_24px_rgba(209,168,89,0.32)] transition-all duration-300 transform hover:scale-[1.02] active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed ${className}`}
  >
    {children}
  </button>
);

export default function Registration() {
  const { t, locale } = useI18n();
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [referralCode] = useState(() => getReferralCode());

  useEffect(() => {
    if (!referralCode) return;
    fetch("/api/event-referrals/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: referralCode, sessionId: getReferralSessionId() }),
      keepalive: true,
    }).catch(() => {
      // Attribution is best-effort and must never block the landing page.
    });
  }, [referralCode]);
  
  const scrollToForm = (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById("inscricao")?.scrollIntoView({ behavior: "smooth" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);
    try {
      const res = await fetch("/api/event-registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          whatsapp: formData.get("whatsapp"),
          company: formData.get("company"),
          referralCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "ALREADY_REGISTERED"
          ? t("Este e-mail já está inscrito.")
          : data.message || t("Erro ao processar inscrição."));
        setLoading(false);
        return;
      }
      setLocation(localeRoute(locale, true));
    } catch {
      setError(t("Erro de conexão. Tente novamente."));
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-white font-sans bg-[#05070a] selection:bg-yellow-500/30">
      {/* ================= HERO ================= */}
      <Section className="flex flex-col justify-start pt-6 pb-5 md:min-h-[82dvh] md:pt-8 md:pb-12" style={{
        backgroundImage: `url(${BASE}bg-hero-market-sunset.png)`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}>
        <div className="absolute right-10 top-6 z-30 hidden md:block"><LanguageSelector /></div>
        <div
          className="absolute inset-0 md:hidden"
          style={{
            backgroundImage:
              "linear-gradient(to bottom, rgba(5,7,10,0.48) 0%, rgba(5,7,10,0.72) 52%, rgba(5,7,10,0.9) 100%), linear-gradient(to right, rgba(5,7,10,0.72), rgba(5,7,10,0.42))",
          }}
          aria-hidden="true"
        />
        <div
          className="absolute inset-0 hidden md:block"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(5,7,10,1) 0%, rgba(5,7,10,0.9) 34%, rgba(5,7,10,0.58) 48%, rgba(5,7,10,0) 62%)",
          }}
          aria-hidden="true"
        />
        <Container className="relative z-10 grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-12 items-center">
          <div className="flex flex-col items-center text-center md:items-start md:text-left gap-6 animate-in slide-in-from-bottom-8 duration-700 fade-in">
            <div className="self-center md:hidden"><LanguageSelector /></div>
            <div className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-[#F1D574]/60 bg-[#D1A859]/20 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[#F1D574] shadow-[0_0_22px_rgba(209,168,89,0.2)] backdrop-blur-sm min-[380px]:text-[10px] md:flex-nowrap md:gap-4 md:px-5 md:py-2 md:text-base md:tracking-[0.2em]">
               <span>{t("28 DE OUTUBRO DE 2026")} {t("ÀS")} <span className="normal-case">{t("15h")}</span></span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#F1D574] shadow-[0_0_8px_rgba(241,213,116,0.75)]"></span>
               <span>{t("EVENTO ONLINE")}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#F1D574] shadow-[0_0_8px_rgba(241,213,116,0.75)]"></span>
               <span>{t("GRATUITO")}</span>
            </div>
            
            <h1 className="mt-3 md:hidden text-[2.4rem] font-bold leading-[1.2] tracking-tight uppercase font-serif text-white drop-shadow-2xl">
               <span className="block whitespace-nowrap">{t("O MERCADO DE")}</span>
               <span className="block whitespace-nowrap">{t("VINHOS ESTÁ")}</span>
               <span className="block whitespace-nowrap">{t("ENTRANDO EM")}</span>
              <span className="block whitespace-nowrap text-[clamp(1.8rem,8.5vw,2.4rem)] text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">
                 {t("UM NOVO CICLO")}
              </span>
            </h1>

            <h1 className="hidden md:block md:text-5xl lg:text-[3.5rem] font-bold leading-[0.98] tracking-tight uppercase font-serif text-white drop-shadow-2xl">
               <span className="block md:whitespace-nowrap">{t("O MERCADO DE VINHOS")}</span>
               <span className="block md:whitespace-nowrap">{t("ESTÁ ENTRANDO EM")}</span>
              <span className="block md:whitespace-nowrap text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">
                 {t("UM NOVO CICLO")}
              </span>
            </h1>
            
            <p className="text-center md:text-left text-xl md:text-2xl text-zinc-300 max-w-lg leading-[1.45] tracking-[0.08em] uppercase">
               {t("Você está preparado")}<br />
               {t("para o que vem a seguir?")}
            </p>

            <div className="flex flex-col items-center md:items-start gap-4">
              <div className="mx-auto md:mx-0 h-px w-20 bg-[#D1A859]" aria-hidden="true" />
              <div className="flex items-center justify-center md:justify-start gap-4">
                <span className="text-base md:text-lg font-normal uppercase tracking-[.06em] text-[#D1A859]">
                   {t("Lançamento oficial")}
                </span>
                <div>
                  <img
                    src={`${BASE}ibhub-logo-white.png`}
                    alt="IBHub"
                    className="h-12 md:h-14 w-auto"
                  />
                </div>
              </div>
            </div>
            
            <div className="flex flex-col items-center md:items-start gap-4 mt-4 w-full sm:w-auto">
              <Button onClick={scrollToForm} className="w-full sm:w-auto px-10 py-5 text-sm">
                 {t("GARANTIR MINHA VAGA GRATUITA")} <ChevronRight className="w-5 h-5" />
              </Button>
              <div className="flex flex-col items-center gap-2 text-center text-sm text-zinc-300 font-medium md:flex-row md:items-center md:gap-4 md:text-left md:text-sm md:text-zinc-400">
                 <span className="flex items-center gap-2"><Calendar className="w-5 h-5 md:w-4 md:h-4 text-[#D1A859]" /> {t("Vagas limitadas")}</span>
                <span className="hidden md:block w-px h-4 bg-zinc-700"></span>
                 <span className="flex items-center gap-2"><Globe className="w-5 h-5 md:w-4 md:h-4 text-[#D1A859]" /> {t("Participação 100% online")}</span>
              </div>
            </div>
          </div>
        </Container>
      </Section>
      {/* ================= DESAFIOS DO MERCADO ================= */}
      <Section overflowVisible id="desafios" className="bg-[#060707] pt-6 pb-10 md:pt-5 md:pb-14 text-white border-b border-white/10">
        <div
          className="pointer-events-none absolute inset-x-0 -top-[40px] bottom-0"
          style={{
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
            maskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
          }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${BASE}bg-desafios-market-office.png)` }}
          />
          <div
            className="absolute inset-0 md:hidden"
            style={{
              backgroundImage:
                "linear-gradient(to bottom, rgba(5,7,10,0.68) 0%, rgba(5,7,10,0.82) 55%, rgba(5,7,10,0.9) 100%)",
            }}
          />
          <div
            className="absolute inset-0 hidden md:block"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(5,7,10,1) 0%, rgba(5,7,10,0.9) 34%, rgba(5,7,10,0.58) 48%, rgba(5,7,10,0) 62%)",
            }}
          />
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                "radial-gradient(circle at 65% 15%, rgba(209,168,89,.18), transparent 35%)",
              backgroundSize: "auto, 280px 280px, 280px 280px",
            }}
          />
        </div>
        <img
          src={`${BASE}ibhub-logo-white.png`}
          alt=""  
          aria-hidden="true"
          className="absolute left-[65.4%] top-[35.3%] z-20 hidden h-7 w-auto md:block lg:h-8"
          style={{
            transform: "perspective(200px) rotateY(-3deg) rotateZ(-1deg) skewY(-1deg)",
            transformOrigin: "left center",
          }}
        />
        <Container className="relative z-10">
          <div className="max-w-3xl mb-4 md:mb-5">
            <p className="mb-4 text-center md:text-left text-sm md:text-base font-bold uppercase tracking-[.24em] text-[#D1A859]">{t("Por que este evento é essencial para você?")}</p>
            <div className="mx-auto mb-7 h-px w-20 bg-[#D1A859] md:mx-0" aria-hidden="true" />
            <h2 className="text-center md:text-left font-serif text-[2rem] md:text-5xl lg:text-6xl font-bold uppercase leading-[0.95] tracking-tight">
              {t("O mercado está em")}
              <br />
              <span className="text-[#D1A859]">{t("transformação.")}</span>
            </h2>
            <div className="mt-3 max-w-2xl rounded-2xl border border-[#D1A859]/20 bg-gradient-to-b from-black/70 via-black/55 to-black/75 px-4 py-4 md:rounded-none md:border-0 md:bg-none md:p-0">
              <p className="text-base leading-[1.8] md:text-lg md:leading-relaxed text-zinc-300">
                {t("Mudanças no consumo, pressão sobre margens, custo de estoque, maior competição e novas formas de fazer negócios estão transformando o mercado de vinhos.")}
              </p>
              <p className="mt-2 text-base leading-[1.8] md:text-lg md:leading-relaxed text-zinc-300">
                <strong className="font-bold text-white">{t("No dia 28 de outubro")}</strong>, {t("vamos discutir os movimentos que podem definir o próximo ciclo do setor e apresentar uma nova ferramenta criada para ajudar profissionais e empresas a transformar")} <strong className="text-[#F1D574]">{t("inteligência, conexões e oportunidades em melhores decisões.")}</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-0 lg:rounded-2xl lg:bg-gradient-to-r lg:from-black/75 lg:via-black/45 lg:to-black/70 lg:backdrop-blur-[2px] lg:ring-1 lg:ring-white/5">
            {[
              {
                icon: Users,
                title: t("Conexões"),
                text: t("Encontrar os profissionais, empresas, fornecedores, parceiros e clientes certos."),
              },
              {
                icon: Eye,
                title: t("Visibilidade"),
                text: t("Fazer seu trabalho, sua empresa ou seus produtos chegarem a quem realmente importa."),
              },
              {
                icon: FileText,
                title: t("Informação"),
                text: t("Encontrar conteúdo e informações relevantes sem depender de inúmeras fontes diferentes."),
              },
              {
                icon: BarChart3,
                title: t("Inteligência"),
                text: t("Transformar dados de mercado em respostas que ajudem nas decisões."),
              },
              {
                icon: TrendingUp,
                title: t("Oportunidades"),
                text: t("Descobrir novos contatos, mercados e possibilidades de negócio."),
              },
            ].map(({ icon: Icon, title, text }, index) => (
              <article
                key={title}
                className={`group text-center px-4 py-4 rounded-2xl lg:rounded-none bg-black/35 lg:bg-transparent border border-[#D1A859]/20 lg:border-y-0 lg:border-l-0 ${
                  index < 4 ? "lg:border-r" : ""
                } transition-all duration-300 hover:bg-white/[.06] hover:-translate-y-1`}
              >
                <div className="w-12 h-12 mx-auto mb-3 rounded-full border border-[#D1A859] flex items-center justify-center shadow-sm">
                  <Icon className="w-6 h-6 text-[#D1A859]" strokeWidth={1.8} />
                </div>
                <h3 className="font-[Barlow\ Condensed] text-xl font-black uppercase mb-1 text-white">
                  {title}
                </h3>
                <p className="text-sm leading-snug text-zinc-300">{text}</p>
              </article>
            ))}
          </div>

          <div className="mt-7 md:mt-8 flex items-center gap-5">
            <span className="hidden md:block h-px flex-1 bg-gradient-to-r from-transparent to-[#D1A859]" />
            <div className="text-center max-w-3xl">
              <h3 className="rounded-2xl border border-[#D1A859]/20 bg-gradient-to-r from-black/70 via-black/55 to-black/75 px-5 py-3 font-serif text-2xl md:text-4xl font-bold uppercase leading-tight md:rounded-xl md:border-0 md:from-transparent md:via-black/80 md:to-transparent">
                E se tudo isso estivesse conectado em{" "}
                <span className="text-[#D1A859]">{t("um único lugar?")}</span>
              </h3>
              <Button onClick={scrollToForm} className="mt-4 px-8 md:px-10">
                Quero conhecer o IBHub <ChevronRight className="w-5 h-5" />
              </Button>
            </div>
            <span className="hidden md:block h-px flex-1 bg-gradient-to-l from-transparent to-[#D1A859]" />
          </div>
        </Container>
      </Section>
      {/* ================= IDEAL.BI X IBHUB BANNER ================= */}
      <Section overflowVisible id="inteligencia-idealbi" className="bg-[#05070a] pt-2 pb-[11px] md:pt-3 md:pb-[14px] relative flex items-center min-h-[600px] xl:min-h-[520px]">
        <div
          className="pointer-events-none absolute inset-x-0 -top-[40px] bottom-0"
          style={{
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
            maskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
          }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat xl:bg-[length:100%_auto] xl:bg-top"
            style={{ backgroundImage: `url(${BASE}bg-idealbi-ibhub-globe.png)` }}
          />
          <div 
            className="absolute inset-0 hidden xl:block" 
            style={{
              backgroundImage: "linear-gradient(to right, rgba(5,7,10,1) 0%, rgba(5,7,10,0.95) 30%, rgba(5,7,10,0.6) 60%, rgba(5,7,10,0) 100%)"
            }} 
          />
          <div 
            className="absolute inset-0 hidden md:block xl:hidden" 
            style={{
              backgroundImage: "linear-gradient(to bottom, rgba(5,7,10,0.98) 0%, rgba(5,7,10,0.85) 40%, rgba(5,7,10,0.7) 70%, rgba(5,7,10,0.95) 100%)"
            }} 
          />
          <div 
            className="absolute inset-0 md:hidden" 
            style={{
              backgroundImage: "linear-gradient(to bottom, rgba(5,7,10,0.98) 0%, rgba(5,7,10,0.9) 40%, rgba(5,7,10,0.7) 70%, rgba(5,7,10,0.95) 100%)"
            }} 
          />
        </div>
        
        <Container className="relative z-10 w-full">
          <div className="flex flex-col min-[900px]:flex-row items-start justify-between gap-5 min-[900px]:gap-6">
            
            {/* Left Col */}
            <div className="min-[900px]:w-[36%] flex flex-col items-center text-center min-[900px]:items-start min-[900px]:text-left">
              <p className="mb-4 text-sm md:text-base font-bold uppercase tracking-[0.3em] text-[#D1A859]">{t("Por trás de tudo,")}</p>
              <div className="mx-auto min-[900px]:mx-0 mb-7 h-px w-20 bg-[#D1A859]" aria-hidden="true" />
              <h2 className="font-serif text-[28px] sm:text-[2rem] md:text-[2.35rem] lg:text-[2.5rem] font-bold uppercase tracking-wide leading-[1.02] mb-0 text-zinc-100 drop-shadow-2xl">
                 <span className="md:whitespace-nowrap">{t("Uma inteligência")}</span><br /> {t("que o mercado")}<br />
                 <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">{t("já confia.")}</span>
              </h2>
              
              <div className="flex items-center justify-center min-[900px]:justify-start gap-6 mb-4">
                <img src={`${BASE}idealbi-logo2-transparent.png`} alt="IDEAL.BI" className="h-[100px] min-[900px]:h-20 opacity-100 drop-shadow-lg" />
                <span className="text-zinc-500 font-light text-xl">✕</span>
                <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="IBHub" className="h-10 min-[900px]:h-8 opacity-100 drop-shadow-lg" />
              </div>
              
              <div className="max-w-lg rounded-xl border border-[#D1A859]/40 bg-[#05070A]/80 p-5 text-center shadow-[0_10px_35px_rgba(209,168,89,0.14)] backdrop-blur-sm min-[900px]:rounded-none min-[900px]:border-y-0 min-[900px]:border-r-0 min-[900px]:border-l-2 min-[900px]:bg-transparent min-[900px]:p-0 min-[900px]:pl-5 min-[900px]:text-left min-[900px]:shadow-none min-[900px]:backdrop-blur-none">
                <p className="text-[17px] min-[900px]:text-base font-semibold min-[900px]:font-normal text-white min-[900px]:text-zinc-300 leading-[1.65]">
                  A experiência e a inteligência de mercado da IDEAL.BI agora se conecta a um novo ecossistema criado para aproximar pessoas, empresas, dados e oportunidades.
                </p>
              </div>
              <button
                type="button"
                onClick={scrollToForm}
                className="mt-3 min-[900px]:hidden rounded-full border border-[#FFD86A]/80 bg-gradient-to-r from-[#C99735] via-[#FFD86A] to-[#C99735] px-5 py-3 text-center text-sm font-black uppercase tracking-[0.06em] leading-snug text-[#171006] shadow-[0_8px_24px_rgba(255,216,106,0.28)] transition-transform active:scale-[0.98]"
              >
                Dados reais. Pessoas reais. Oportunidades reais.
              </button>
              <p className="mt-6 hidden min-[900px]:block text-left text-sm font-bold uppercase tracking-[0.1em] leading-relaxed text-[#FFD86A] drop-shadow-[0_0_12px_rgba(255,216,106,0.65)] whitespace-nowrap">
                Dados reais. Pessoas reais. Oportunidades reais.
              </p>
            </div>
            
            {/* Right Col Grid */}
            <div className="min-[900px]:w-[64%] min-[900px]:self-center grid grid-cols-1 sm:grid-cols-4 gap-3 mt-4 min-[900px]:mt-0 w-full">
              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <div className="mb-3 flex items-center justify-center gap-3 min-[900px]:mb-0 min-[900px]:block">
                  <Globe className="w-8 h-8 text-[#E2B85F] min-[900px]:mb-5 drop-shadow-[0_0_10px_rgba(226,184,95,0.35)] group-hover:scale-110 transition-transform duration-500" strokeWidth={1.7} />
                <div className="font-sans font-black text-[17px] xl:text-2xl text-white tracking-tight whitespace-nowrap min-[900px]:mb-2">{t("63 PAÍSES")}</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">{t("que representam 93% da importação global de vinhos")}</div>
              </div>
              
              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <div className="mb-3 flex items-center justify-center gap-3 min-[900px]:mb-0 min-[900px]:block">
                  <BarChart3 className="w-8 h-8 text-[#E2B85F] min-[900px]:mb-5 drop-shadow-[0_0_10px_rgba(226,184,95,0.35)] group-hover:scale-110 transition-transform duration-500" strokeWidth={1.7} />
                <div className="font-sans font-black text-[17px] xl:text-2xl text-white tracking-tight whitespace-nowrap min-[900px]:mb-2">{t("+10 ANOS")}</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">{t("de construção de inteligência e dados de mercado")}</div>
              </div>
              
              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <div className="mb-3 flex items-center justify-center gap-3 min-[900px]:mb-0 min-[900px]:block">
                  <Database className="w-8 h-8 text-[#E2B85F] min-[900px]:mb-5 drop-shadow-[0_0_10px_rgba(226,184,95,0.35)] group-hover:scale-110 transition-transform duration-500" strokeWidth={1.7} />
                  <div className="font-sans font-black text-2xl text-white tracking-tight min-[900px]:mb-2">{t("MILHÕES")}</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">{t("de registros e transações monitorados continuamente")}</div>
              </div>

              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 flex flex-col justify-center shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <ul className="space-y-4">
                  {['Mais dados', 'Mais conexões', 'Mais oportunidades', 'Uma nova experiência'].map((item, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-lg bg-[#D1A859]/[0.07] px-3 py-2 text-base min-[900px]:rounded-none min-[900px]:bg-transparent min-[900px]:px-0 min-[900px]:py-0 min-[900px]:text-[13px] font-bold text-white min-[900px]:text-zinc-200 group-hover:text-white transition-colors duration-300">
                      <CheckCircle2 className="w-5 h-5 min-[900px]:w-4 min-[900px]:h-4 text-[#F6C85F] shrink-0 drop-shadow-[0_0_8px_rgba(246,200,95,0.45)]" strokeWidth={2.5} />
                      <span>
                        {item.slice(0, item.lastIndexOf(' ') + 1)}
                        <span className="text-[#FFC94A] drop-shadow-[0_0_10px_rgba(255,201,74,0.6)]">
                          {item.slice(item.lastIndexOf(' ') + 1)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            
          </div>
        </Container>
      </Section>
      {/* ================= ECOSSISTEMA ================= */}
      <Section overflowVisible className="bg-[#050706] text-white pt-6 pb-6 md:pt-8 md:pb-9 relative">
        <TransitionBackground backgroundImage={`linear-gradient(90deg,rgba(2,4,4,.96) 0%,rgba(2,4,4,.82) 42%,rgba(2,4,4,.42) 100%), linear-gradient(0deg,rgba(2,4,4,.86),rgba(2,4,4,.08) 58%), url(${BASE}bg-ecosystem-global-vineyard.png)`} />
        <Container className="relative z-10">
          <div className="mb-8 text-center md:text-left">
            <p className="mb-4 text-sm font-bold uppercase tracking-[0.32em] text-[#D1A859] md:text-base">
              Ecossistema iBHub
            </p>
            <div className="mx-auto mb-7 h-px w-20 bg-[#D1A859] md:mx-0" aria-hidden="true" />
            <h2 className="max-w-none font-serif text-[2rem] font-bold uppercase leading-[1.02] tracking-wide text-white drop-shadow-2xl md:text-[2.25rem] lg:text-[2.75rem]">
              <span className="md:block md:whitespace-nowrap">
                {t("O iBHub")} <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">{t("conecta")}</span> {t("todo o ecossistema")}
              </span>
              <span className="md:block md:whitespace-nowrap">{t("do mercado de vinhos em um só lugar.")}</span>
          </h2>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-zinc-200 md:text-lg">
              Pessoas, empresas, conteúdo, inteligência e negócios trabalhando juntos<br className="hidden md:block" />
              {' '}para um mercado de vinhos mais conectado, eficiente e cheio de oportunidades.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-0 lg:rounded-2xl lg:bg-gradient-to-r lg:from-black/75 lg:via-black/45 lg:to-black/70 lg:backdrop-blur-[2px] lg:ring-1 lg:ring-white/5">
            {[
              { icon: <Users />, title: t("PESSOAS"), desc: t("Conecte-se com profissionais e especialistas do setor.") },
              { icon: <Store />, title: t("EMPRESAS"), desc: t("Encontre fornecedores, parceiros e clientes.") },
              { icon: <FileText />, title: t("CONTEÚDO"), desc: t("Acesse artigos, análises e tendências relevantes.") },
              { icon: <Database />, title: t("INTELIGÊNCIA"), desc: t("Use dados e IA para decisões mais seguras.") },
              { icon: <Briefcase />, title: t("NEGÓCIOS"), desc: t("Descubra e gere oportunidades reais.") }
            ].map((col, i) => (
              <article
                key={i}
                className={`group text-center px-4 py-4 rounded-2xl lg:rounded-none bg-black/35 lg:bg-transparent border border-[#D1A859]/20 lg:border-y-0 lg:border-l-0 ${
                  i < 4 ? "lg:border-r" : ""
                } ${
                  i === 4 ? "sm:col-span-2 lg:col-span-1" : ""
                } transition-all duration-300 hover:bg-white/[.06] hover:-translate-y-1`}
              >
                <div className="w-12 h-12 mx-auto mb-3 rounded-full border border-[#D1A859] flex items-center justify-center shadow-sm">
                  {React.cloneElement(col.icon as any, { className: "w-6 h-6 text-[#D1A859]", strokeWidth: 1.8 })}
                </div>
                <h3 className="font-[Barlow\ Condensed] text-xl font-black uppercase mb-1 text-white">{col.title}</h3>
                <p className="text-sm leading-snug text-zinc-300">{col.desc}</p>
              </article>
            ))}
          </div>

          <p className="mt-8 text-center text-xs md:text-sm font-bold uppercase tracking-[0.1em] leading-relaxed text-[#FFD86A] drop-shadow-[0_0_12px_rgba(255,216,106,0.65)] md:whitespace-nowrap">
            Mais conexões. Mais conhecimento. Mais negócios.
          </p>
        </Container>
      </Section>
      {/* ================= IA DE MERCADO ================= */}
      <Section overflowVisible id="ia-de-mercado" className="bg-[#040608] pt-6 pb-0 md:pt-10 relative">
        <div
          className="pointer-events-none absolute inset-x-0 -top-[40px] bottom-0"
          style={{
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
            maskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
          }}
          aria-hidden="true"
        >
          <img
            src={`${BASE}bg-section-5-market-ai-new.png`}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center xl:object-contain"
          />
          <div
            className="absolute inset-0 md:hidden"
            style={{
              backgroundImage: "linear-gradient(to bottom,rgba(3,5,6,.68),rgba(3,5,6,.52) 55%,rgba(3,5,6,.38))",
            }}
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 hidden md:block"
            style={{
              backgroundImage: "linear-gradient(90deg,rgba(3,5,6,.94),rgba(3,5,6,.78) 47%,rgba(3,5,6,.28))",
            }}
            aria-hidden="true"
          />
        </div>
        <Container className="relative z-10">
          <div className="grid md:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] items-center">
            {/* Left Content */}
            <div className="relative z-10 rounded-2xl border border-[#D1A859]/20 bg-gradient-to-b from-black/90 via-black/75 to-black/90 p-5 text-center shadow-[0_16px_45px_rgba(0,0,0,0.45)] backdrop-blur-[2px] md:rounded-none md:border-0 md:bg-none md:p-0 md:text-left md:shadow-none md:backdrop-blur-none">
              <p className="mb-4 text-sm md:text-base font-bold uppercase tracking-[.32em] text-[#D1A859]">{t("IA de mercado")}</p>
              <div className="mx-auto mb-7 h-px w-20 bg-[#D1A859] md:mx-0" aria-hidden="true" />
              <h2 className="mb-4 font-serif text-[2rem] font-bold uppercase leading-[0.98] tracking-wide text-white md:text-[2.75rem]">
                <span className="block whitespace-nowrap">{t("A INTELIGÊNCIA")}</span>
                <span className="block">{t("DA IDEAL.BI.")}</span>
                <span className="block text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#FFD86A]">{t("AGORA, É SÓ PERGUNTAR.")}</span>
              </h2>
              <p className="mx-auto mb-5 max-w-md text-base leading-relaxed text-zinc-200 md:mx-0 md:text-lg">
                Conheça a IA de Mercado do IBHub, conectada aos dados e à inteligência de mercado da Ideal.BI.
              </p>
              
              <ul className="mx-auto mb-6 w-full max-w-sm space-y-3 md:mx-0">
                {[
                  { icon: Globe, text: t("Dados globais e do varejo brasileiro") },
                  { icon: BarChart3, text: t("Respostas objetivas e confiáveis") },
                  { icon: FileText, text: t("Informação que vira vantagem para você") }
                ].map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center justify-start gap-3 text-left text-base font-medium text-zinc-100">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#FFD04F] text-[#FFD04F] shadow-[0_0_12px_rgba(255,208,79,.18)]">
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                    </div>
                    {text}
                  </li>
                ))}
              </ul>
              
              <Button onClick={scrollToForm} className="px-8 py-4">{t("VER A IA EM AÇÃO")} <ChevronRight className="w-5 h-5" /></Button>
            </div>
          </div>
        </Container>

        {/* Questions Callout */}
        <div className="relative z-10 mt-8 border-t border-[#D1A859]/25 bg-black/35 md:bg-black/80 backdrop-blur-[1px]">
          <Container className="py-6 md:py-7">
            <h3 className="mb-4 text-center text-base font-bold text-[#FFD04F] md:text-left md:text-lg">{t("Perguntas que você poderá fazer no lançamento:")}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              {[
                { icon: <Database className="w-6 h-6 text-yellow-500" />, q: t("Quais os principais países importadores do mundo?") },
                { icon: <TrendingUp className="w-6 h-6 text-yellow-500" />, q: t("Qual a evolução das importações da China 2024 x 2025?") },
                { icon: <BarChart3 className="w-6 h-6 text-yellow-500" />, q: t("Qual a posição do Brasil em volume e valor no ranking global?") }
              ].map((item, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={scrollToForm}
                  aria-label={`${item.q} ${t("Ir para a inscrição.")}`}
                  className="group flex w-full cursor-pointer items-center gap-4 rounded-lg border border-[#D1A859]/35 bg-[linear-gradient(145deg,rgba(18,14,8,0.96),rgba(3,4,5,0.98))] p-4 text-left shadow-[0_8px_24px_rgba(0,0,0,0.3)] transition-all duration-300 hover:border-[#FFD04F]/65 hover:bg-[linear-gradient(145deg,rgba(34,25,11,0.96),rgba(5,6,7,0.98))] hover:shadow-[0_10px_30px_rgba(209,168,89,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD04F] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                >
                  <div className="mt-1">{item.icon}</div>
                  <p className="text-sm font-medium leading-snug text-zinc-100 transition-colors group-hover:text-white">{item.q}</p>
                  <ChevronRight className="ml-auto mt-1 h-4 w-4 shrink-0 text-zinc-500 transition-all group-hover:translate-x-1 group-hover:text-[#FFD04F]" />
                </button>
              ))}
            </div>
          </Container>
        </div>
      </Section>
      {/* ================= O QUE VOCÊ VAI DESCOBRIR ================= */}
      <Section overflowVisible className="bg-[#070806] text-white py-6 md:py-10">
        <TransitionBackground backgroundImage={`linear-gradient(rgba(4,5,4,.78),rgba(4,5,4,.92)), url(${BASE}bg-section-6-vineyard.png)`} />
        <Container className="relative z-10">
          <div className="mb-8 text-center">
            <div className="mb-3 flex items-center justify-center gap-4">
              <span className="h-px w-12 bg-[#D1A859]" aria-hidden="true" />
              <p className="text-[0.78rem] font-bold uppercase leading-relaxed tracking-[.3em] text-[#D1A859] md:text-xs md:tracking-[.35em]">{t("No novo ciclo do mercado")}</p>
              <span className="h-px w-12 bg-[#D1A859]" aria-hidden="true" />
            </div>
            <h2 className="mb-2 font-serif text-[2rem] font-bold uppercase leading-none tracking-wide text-white md:text-[3.1rem]">
              {t("O que você vai")} <span className="text-[#D1A859]">{t("conquistar")}</span> {t("com o IBHub")}
            </h2>
            <p className="mx-auto max-w-2xl text-base leading-relaxed text-zinc-200">
              Uma nova perspectiva para tomar melhores decisões, identificar oportunidades reais e se posicionar à frente no mercado de vinhos.
            </p>
          </div>
          
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { num: "01", title: t("VISÃO GLOBAL E LOCAL"), desc: t("Acompanhe movimentos do mercado mundial e entenda os impactos no Brasil."), img: "section6-card-1.png" },
              { num: "02", title: t("DECISÕES MAIS SEGURAS"), desc: t("Baseie suas estratégias em dados confiáveis e análises inteligentes."), img: "section6-card-2.png" },
              { num: "03", title: t("IDENTIFICAÇÃO DE OPORTUNIDADES"), desc: t("Descubra mercados, produtos e regiões com maior potencial de crescimento."), img: "section6-card-3.png" },
              { num: "04", title: t("VANTAGEM COMPETITIVA"), desc: t("Antecipe tendências e se posicione à frente da concorrência."), img: "section6-card-4.png" },
              { num: "05", title: t("CONEXÕES ESTRATÉGICAS"), desc: t("Aproxime-se de profissionais, empresas e mercados certos para gerar mais negócios."), img: "section6-card-5.png" },
            ].map((card, i) => (
              <div key={i} className={`group flex flex-col overflow-hidden rounded-lg border border-[#D1A859]/55 bg-black/85 text-white shadow-[0_12px_30px_rgba(0,0,0,.34)] transition-all duration-300 hover:-translate-y-1 hover:border-[#FFD04F]/80 ${i === 4 ? "sm:col-span-2 lg:col-span-1" : ""}`}>
                <div className="relative h-32 overflow-hidden">
                  <div className="absolute inset-0 z-10 bg-black/15 transition-colors group-hover:bg-transparent"></div>
                  <img src={`${BASE}${card.img}`} alt={card.title} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="mb-3 flex items-center gap-3">
                    <span className="border-b border-[#D1A859] pb-1 font-[Barlow\ Condensed] text-3xl font-black leading-none text-[#D1A859]">{card.num}</span>
                    <h3 className={`font-bold uppercase leading-tight ${i === 2 ? "text-base tracking-wide lg:text-[13px] lg:tracking-normal" : "text-base tracking-wide lg:text-sm"}`}>
                      {i === 2 ? (
                        <>
                          <span className="whitespace-nowrap">{t("Identificação de")}</span><br />
                          <span>{t("oportunidades")}</span>
                        </>
                      ) : card.title}
                    </h3>
                  </div>
                  <p className="text-[0.95rem] leading-relaxed text-zinc-200 lg:text-sm">{card.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-7 text-center">
            <div className="flex items-center justify-center gap-4">
              <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#D1A859] md:w-16" aria-hidden="true" />
              <p className="max-w-xs text-[0.78rem] font-bold uppercase leading-relaxed tracking-[.28em] text-[#D1A859] md:max-w-none md:text-xs md:tracking-[.34em]">{t("Mais informação. Mais estratégia. Mais resultados.")}</p>
              <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#D1A859] md:w-16" aria-hidden="true" />
            </div>
            <Button onClick={scrollToForm} className="mt-5 px-7 py-3">
              {t("GARANTIR MINHA VAGA")} <ChevronRight className="h-5 w-5" />
            </Button>
          </div>
        </Container>
      </Section>
      {/* ================= PÚBLICOS ================= */}
      <Section overflowVisible className="bg-[#05070a] py-8 md:py-10 relative">
        <div
          className="pointer-events-none absolute inset-x-0 -top-[40px] bottom-0"
          style={{
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
            maskImage: "linear-gradient(to bottom, transparent 0, black 40px)",
          }}
          aria-hidden="true"
        >
          <img
            src={`${BASE}bg-section-7-audience.png`}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center xl:object-contain"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#05070a]/80 to-[#05070a]/95" aria-hidden="true" />
        </div>
        <Container className="relative z-10">
          <div className="mb-3 flex items-center justify-center gap-4">
            <span className="h-px w-12 bg-[#D1A859]" aria-hidden="true" />
            <p className="text-center text-[0.78rem] font-bold uppercase leading-relaxed tracking-[.3em] text-[#D1A859] md:text-xs md:tracking-[.34em]">{t("Para quem é este lançamento")}</p>
            <span className="h-px w-12 bg-[#D1A859]" aria-hidden="true" />
          </div>
          <h2 className="mb-3 text-center font-serif text-[2.15rem] font-bold leading-[1.05] text-zinc-100 md:text-[2.65rem]">
            {t("Se você faz parte do mercado de vinhos,")}<br/>
            <span className="text-[#D1A859]">{t("este lançamento é para você.")}</span>
          </h2>
          <p className="mx-auto mb-7 max-w-3xl text-center text-base leading-relaxed text-zinc-200">{t("O IBHub foi criado para conectar toda a cadeia do vinho e oferecer inteligência de mercado para cada perfil, do produtor ao consumidor final.")}</p>
          
          <div className="grid grid-cols-1 gap-3 text-center sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
            {[
              { icon: <Grape />, label: t("Produtores e Vinícolas"), desc: t("Entenda o mercado, encontre novos clientes e amplie sua presença global.") },
              { icon: <Truck />, label: t("Importadores e Distribuidores"), desc: t("Identifique oportunidades, acompanhe tendências e tome decisões mais assertivas.") },
              { icon: <Store />, label: t("Atacadistas e Varejistas"), desc: t("Conheça a demanda, compare mercados e encontre os melhores fornecedores.") },
              { icon: <UserCheck />, label: t("Profissionais e Consultores"), desc: t("Acesse dados confiáveis para embasar análises e gerar valor aos seus clientes.") },
              { icon: <Landmark />, label: t("Investidores e Empreendedores"), desc: t("Avalie o potencial do mercado e identifique novos negócios com dados reais.") },
              { icon: <Wine />, label: t("Entusiastas e Apreciadores"), desc: t("Acompanhe o mercado, descubra regiões, rótulos e tendências do vinho.") },
            ].map((item, i) => (
              <div key={i} className="group flex flex-col items-center rounded-lg border border-[#D1A859]/55 bg-black/65 px-4 py-5 shadow-[0_10px_24px_rgba(0,0,0,.28)] transition-all duration-300 hover:-translate-y-1 hover:border-[#D1A859]/85">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-[#D1A859]/75 text-[#D1A859] shadow-[0_0_15px_rgba(209,168,89,.12)] transition-all duration-300 group-hover:bg-[#D1A859] group-hover:text-black">
                  {React.cloneElement(item.icon as any, { className: "w-6 h-6" })}
                </div>
                <span className="px-1 text-base font-bold uppercase leading-tight text-white lg:text-sm">{item.label}</span>
                <p className="mt-3 text-[0.95rem] leading-relaxed text-zinc-200 lg:text-xs">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-center gap-4 text-center">
            <span className="h-px w-12 bg-gradient-to-r from-transparent to-[#D1A859] md:w-16" aria-hidden="true" />
            <p className="max-w-xs text-[0.84rem] font-bold uppercase leading-relaxed tracking-[.26em] text-[#D1A859] md:max-w-none md:text-xs md:tracking-[.3em]">{t("Dados reais. Pessoas reais. Um mercado mais forte.")}</p>
            <span className="h-px w-12 bg-gradient-to-l from-transparent to-[#D1A859] md:w-16" aria-hidden="true" />
          </div>
        </Container>
      </Section>
      <div
        className="relative bg-[#040608]"
      >
        <TransitionBackground backgroundImage={`url(${BASE}bg-sections-8-9-vineyard.png)`} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/68 via-black/82 to-black/95" aria-hidden="true" />
      {/* ================= PARCEIROS ================= */}
      <Section
        className="relative z-10 py-11 text-white md:py-9"
        style={{
          backgroundImage: "linear-gradient(90deg,rgba(0,0,0,.92),rgba(0,0,0,.72) 50%,rgba(0,0,0,.86))",
        }}
      >
        <Container>
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-16">
            <div className="flex flex-col sm:flex-row items-center gap-6 border-b lg:border-b-0 lg:border-r border-white/15 pb-8 lg:pb-0 lg:pr-16 w-full lg:w-auto justify-center text-center sm:text-left">
              <img src={`${BASE}idealbi-logo2-transparent.png`} alt="IDEAL.BI" className="h-28 opacity-95 md:h-32" />
              <p className="max-w-[240px] text-sm font-semibold leading-relaxed text-zinc-200 sm:border-l sm:border-white/20 sm:py-1 sm:pl-5 md:text-base">
                {t("Referência em inteligência de mercado para o setor")}
              </p>
            </div>
            
            <div className="text-center flex-1">
              <p className="mb-2 whitespace-nowrap text-xl font-black text-white md:text-2xl">{t('"Do dado à decisão."')}</p>
              <p className="mx-auto max-w-2xl text-sm leading-relaxed text-zinc-200 md:text-base">{t("Agora levamos essa inteligência para um ecossistema completo de conexões e oportunidades.")}</p>
            </div>
            
            <div className="flex flex-col items-center border-t lg:border-t-0 lg:border-l border-white/15 pt-8 lg:pt-0 lg:pl-16 w-full lg:w-auto">
              <p className="mb-5 text-sm font-bold uppercase tracking-wider text-[#D1A859] md:text-base">{t("Apoiadores e parceiros")}</p>
              <div className="flex items-center gap-9 text-[#D1A859] opacity-95">
                <span className="text-2xl font-black tracking-tighter md:text-3xl">KDS</span>
                <div className="flex flex-col items-center leading-none">
                  <Wine className="mb-1 h-8 w-8 md:h-9 md:w-9" />
                  <span className="text-xs font-bold md:text-sm">ProWine</span>
                </div>
                <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#D1A859] text-xs font-bold md:h-16 md:w-16 md:text-sm">ABS</div>
              </div>
            </div>
          </div>
        </Container>
      </Section>
      {/* ================= FOOTER CTA FORM ================= */}
      <Section id="inscricao" className="relative z-10">
        <Container className="relative z-10 py-10 md:py-14">
          <div className="grid items-center gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-10">
            {/* Left Copy */}
            <div className="text-left">
              <div className="mb-4 flex items-center gap-4">
                <span className="h-px w-10 bg-[#D1A859]" aria-hidden="true" />
                <p className="text-xs font-bold uppercase tracking-[.3em] text-[#D1A859] md:text-sm">{t("Faça parte do início")}</p>
              </div>
              <h2 className="mb-2 font-serif text-[clamp(1.6rem,6.5vw,3.25rem)] font-black uppercase leading-[.94] text-white drop-shadow-lg">
                <span className="block whitespace-nowrap">{t("Garanta sua vaga")}</span>
                <span className="block whitespace-nowrap">{t("no lançamento")}</span>
                <span className="block whitespace-nowrap">{t("oficial do")} <span className="text-[#D1A859]">IBHub</span></span>
              </h2>
              <p className="mb-5 font-serif text-xl text-zinc-100 drop-shadow-md md:text-2xl">
                e acompanhe a nova fase do mercado de vinhos.
              </p>
              
              <ul className="mb-5 space-y-3 drop-shadow-md">
                {[
                  { icon: <Globe />, title: t("Participação gratuita e online"), desc: t("Acesso de qualquer lugar do mundo") },
                  { icon: <FileText />, title: t("Conteúdo exclusivo"), desc: t("Novas informações, dados e funcionalidades") },
                  { icon: <Eye />, title: t("Certificado de participação"), desc: t("Comprovação da sua presença") },
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D1A859] text-[#D1A859]">
                      {React.cloneElement(item.icon as any, { className: "h-5 w-5" })}
                    </span>
                    <span>
                      <strong className="block text-base font-semibold text-white">{item.title}</strong>
                      <span className="block text-xs text-zinc-300">{item.desc}</span>
                    </span>
                  </li>
                ))}
              </ul>
              
              <div className="grid overflow-hidden rounded-xl border border-[#D1A859]/65 bg-black/70 shadow-[0_4px_24px_rgba(0,0,0,.45)] backdrop-blur-md sm:grid-cols-[1fr_auto_.55fr]">
                <div className="flex items-center gap-4 px-5 py-4">
                  <Calendar className="h-8 w-8 shrink-0 text-[#D1A859]" />
                  <div>
                    <p className="text-[0.65rem] font-bold uppercase tracking-[.2em] text-[#D1A859]">{t("O grande dia está chegando")}</p>
                     <p className="text-xl font-black uppercase text-white">{t("28 de outubro de 2026")}</p>
                     <p className="text-sm font-bold text-[#D1A859]">{t("15h (horário de Brasília)")}</p>
                    <p className="text-xs text-zinc-300">{t("Online e gratuito · acesso enviado por e-mail")}</p>
                  </div>
                </div>
                <span className="hidden w-px bg-[#D1A859]/35 sm:block" aria-hidden="true" />
                <div className="flex items-center px-5 py-4 text-sm font-medium uppercase leading-snug text-zinc-100">
                  Um novo ciclo para o mercado de vinhos.
                </div>
              </div>
            </div>
            
            {/* Right Form */}
            <div className="relative -mx-3 rounded-2xl border border-[#D1A859]/65 bg-black/95 p-6 shadow-2xl backdrop-blur-xl sm:mx-0 sm:p-8">
              <h3 className="mb-3 text-center font-serif text-[2rem] font-black uppercase leading-[1.05] text-white md:text-[2.5rem]">
                {t("Inscreva-se")} <span className="text-[#D1A859]">{t("gratuitamente")}</span>
              </h3>
              <p className="mx-auto mb-6 max-w-lg text-center text-sm leading-relaxed text-zinc-300">
                Preencha seus dados e garanta sua participação no lançamento do IBHub.
              </p>
              
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-4">
                  <div>
                    <label htmlFor="registration-name" className="mb-1.5 ml-1 block text-xs font-semibold text-zinc-300">{t("Nome completo")} <span className="text-red-500">*</span></label>
                    <input
                      id="registration-name"
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder={t("Seu nome completo")}
                      data-testid="input-name"
                      className="w-full rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 transition-all focus:border-[#D1A859] focus:outline-none focus:ring-1 focus:ring-[#D1A859]"
                    />
                  </div>
                  
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label htmlFor="registration-email" className="mb-1.5 ml-1 block text-xs font-semibold text-zinc-300">{t("E-mail")} <span className="text-red-500">*</span></label>
                      <input
                        id="registration-email"
                        name="email"
                        type="email"
                        required
                         autoComplete="email"
                        placeholder={t("seu@email.com")}
                        data-testid="input-email"
                        className="w-full rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 transition-all focus:border-[#D1A859] focus:outline-none focus:ring-1 focus:ring-[#D1A859]"
                      />
                    </div>
                    <div>
                      <label htmlFor="registration-whatsapp" className="mb-1.5 ml-1 block text-xs font-semibold text-zinc-300">{t("WhatsApp")} <span className="text-red-500">*</span></label>
                      <input
                        id="registration-whatsapp"
                        name="whatsapp"
                        type="tel"
                        required
                         autoComplete="tel"
                         inputMode="tel"
                        placeholder={t("(11) 99999-9999")}
                        data-testid="input-whatsapp"
                        className="w-full rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 transition-all focus:border-[#D1A859] focus:outline-none focus:ring-1 focus:ring-[#D1A859]"
                      />
                    </div>
                  </div>
                  
                  <div>
                    <label htmlFor="registration-company" className="mb-1.5 ml-1 block text-xs font-semibold text-zinc-300">{t("Empresa")}</label>
                    <input
                      id="registration-company"
                      name="company"
                      type="text"
                      placeholder={t("Nome da empresa (opcional)")}
                      autoComplete="organization"
                      data-testid="input-company"
                      className="w-full rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-sm text-white placeholder-zinc-600 transition-all focus:border-[#D1A859] focus:outline-none focus:ring-1 focus:ring-[#D1A859]"
                    />
                  </div>
                </div>

                <div className="pt-1">
                  <Button type="submit" disabled={loading} className="w-full rounded-lg py-4 text-sm md:text-base" data-testid="button-submit">
                    {loading ? "Processando..." : (
                      <>
                        <Lock className="w-4 h-4 mr-1" /> {t("GARANTIR MINHA VAGA")} <ChevronRight className="w-5 h-5 ml-1" />
                      </>
                    )}
                  </Button>
                </div>
                
                {error && (
                  <p className="text-sm text-red-400 text-center flex items-center justify-center gap-2 mt-4 bg-red-500/10 py-2 rounded-lg border border-red-500/20" data-testid="text-error">
                    <CheckCircle2 className="w-4 h-4" /> {error}
                  </p>
                )}
                
                <p className="mt-4 text-center text-xs text-zinc-500">
                  Vagas limitadas. Não fique de fora.
                </p>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <span className="h-px w-10 bg-gradient-to-r from-transparent to-[#D1A859]" aria-hidden="true" />
                  <p className="text-center text-[0.62rem] font-bold uppercase tracking-[.22em] text-[#D1A859]">{t("Pessoas reais. Dados reais. Oportunidades reais.")}</p>
                  <span className="h-px w-10 bg-gradient-to-l from-transparent to-[#D1A859]" aria-hidden="true" />
                </div>
              </form>
            </div>
          </div>
        </Container>

        <div className="border-y border-white/10 bg-black/55 backdrop-blur-sm">
          <Container className="grid divide-y divide-white/10 md:grid-cols-3 md:divide-x md:divide-y-0">
            {[
              { icon: <BarChart3 />, title: t("Mais dados"), desc: t("Mais inteligência") },
              { icon: <Users />, title: t("Mais conexões"), desc: t("Mais negócios") },
              { icon: <Globe />, title: t("Um mercado mais forte"), desc: t("Para todos") },
            ].map((item, i) => (
              <div key={i} className="mx-auto flex w-full max-w-[220px] items-center justify-start gap-3 px-5 py-4 md:max-w-none md:justify-center">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D1A859] text-[#D1A859]">
                  {React.cloneElement(item.icon as any, { className: "h-5 w-5" })}
                </span>
                <p className="text-xs uppercase leading-relaxed text-zinc-300">
                  <strong className="block font-semibold text-white">{item.title}</strong>
                  {item.desc}
                </p>
              </div>
            ))}
          </Container>
        </div>
      </Section>
      </div>
      {/* ================= TRUE FOOTER ================= */}
      <footer className="bg-black border-t border-white/5 py-8">
        <Container>
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-6">
              <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="IBHub" className="h-6" onError={(e) => { e.currentTarget.style.display='none'; }} />
              <div className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider leading-relaxed border-l border-white/10 pl-6">
                Conectado ao mercado de vinhos<br/>
                com inteligência de mercado Ideal.BI<br/>
                <span className="text-zinc-600 capitalize text-[9px] mt-1 block">{t("© 2026 IBHub. Todos os direitos reservados.")}</span>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <a
                href="https://www.instagram.com/ibhub.oficial"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("Instagram oficial do IBHub")}
                data-testid="link-instagram"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 font-serif text-xs font-bold text-zinc-400 transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D1A859]"
              >
                ig
              </a>
              <div className="px-4 py-2 rounded-full border border-white/10 text-xs font-medium text-zinc-400 flex items-center gap-2 ml-4">
                <Globe className="w-3 h-3 text-yellow-500" /> Evento 100% online
              </div>
            </div>
          </div>
        </Container>
      </footer>
    </div>
  );
}
