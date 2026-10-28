import React, { useEffect } from "react";
import { useLocation } from "wouter";
import { Check, CalendarDays, Monitor, Users, Mail, TrendingUp, ArrowRight } from "lucide-react";
import confirmationBackground from "@assets/ChatGPT_Image_18_de_set._de_2026,_14_43_01_1789753437871.png";
import { LanguageSelector, useI18n, localeRoute } from "../i18n";

const BASE = import.meta.env.BASE_URL;

export default function Confirmation() {
   const { t, locale } = useI18n();
  const [, setLocation] = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen flex flex-col text-white font-sans relative selection:bg-[#D1A859]/30 bg-black">
      
      {/* ── BACKGROUND ── */}
      <div 
        className="fixed inset-0 z-0 bg-black bg-[length:auto_100vh] bg-top bg-no-repeat opacity-80 md:bg-[length:100%_auto] md:opacity-90" 
        style={{ backgroundImage: `url(${confirmationBackground})` }}
      ></div>
      
      {/* ── GRADIENTS ── */}
      <div className="fixed inset-0 z-0 bg-gradient-to-b from-black/35 via-black/72 to-[#050505]"></div>
      
      {/* ── HEADER ── */}
      <header className="py-6 px-6 md:px-12 relative z-50 flex items-center justify-between">
        <div className="flex items-center gap-5">
          <img 
            src={`${BASE}idealbi-logo2-transparent.png`} 
            alt="IDEAL.BI" 
            className="h-18 opacity-100 md:h-28"
          />
          <div className="w-px h-4 bg-white/20"></div>
          <img 
            src={`${BASE}ibhub-logo-white-transparent.png`} 
            alt="IBHub" 
            className="h-8 md:h-10 opacity-90" 
          />
        </div>
        
        <div className="flex items-center gap-4">
        <div className="hidden md:flex flex-col text-right">
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">{t("Mercado de vinhos.")}</span>
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">{t("Dados reais.")}</span>
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">{t("Mais oportunidades.")}</span>
        </div>
        <LanguageSelector />
        </div>
      </header>

      {/* ── HERO ── */}
      <section className="relative z-10 flex w-full flex-col items-center px-6 pb-12 pt-6 md:pb-16 md:pt-12">
        
        <div className="w-16 h-16 rounded-full border border-[#D1A859] flex items-center justify-center mb-8">
          <Check className="w-7 h-7 text-[#D1A859]" strokeWidth={1.5} />
        </div>

        <div className="flex items-center gap-4 mb-6">
          <div className="h-px bg-[#D1A859]/40 w-12 md:w-24"></div>
          <span className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-[#D1A859] md:text-[11px] md:tracking-[0.25em]">
             {t("O futuro do mercado de vinhos")}
          </span>
          <div className="h-px bg-[#D1A859]/40 w-12 md:w-24"></div>
        </div>

        <h1 className="text-4xl md:text-6xl lg:text-[72px] font-['Playfair_Display',serif] text-white text-center leading-[1.1] mb-6 tracking-wide drop-shadow-2xl">
           {t("SUA VAGA ESTÁ")}<br />
           <span className="text-[#D1A859]">{t("GARANTIDA.")}</span>
        </h1>

        <p className="mb-9 flex max-w-xl flex-wrap items-center justify-center gap-x-2 text-center text-lg font-medium text-zinc-300 md:mb-10 md:text-xl">
           <span>{t("Você agora faz parte do lançamento oficial do")}</span>
          <img
            src={`${BASE}ibhub-logo-white-transparent.png`}
            alt="IBHub"
            className="h-8 w-auto opacity-100 md:h-6 md:opacity-95"
          />
          <span aria-hidden="true">.</span>
        </p>

        {/* ── EVENT DETAILS STRIP ── */}
        <div className="flex w-full max-w-4xl flex-col items-center justify-center gap-5 border-b border-white/10 pb-9 md:flex-row md:gap-16 md:pb-10">
          <div className="flex items-center gap-3">
            <CalendarDays className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
             <span className="text-sm font-semibold uppercase tracking-[0.08em] md:tracking-[0.1em]">{t("28 de Outubro de 2026")}</span>
          </div>
          <div className="hidden md:block w-px h-6 bg-white/10"></div>
          <div className="flex items-center gap-3">
            <Monitor className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
             <span className="text-sm font-semibold uppercase tracking-[0.1em]">{t("Online")}</span>
          </div>
          <div className="hidden md:block w-px h-6 bg-white/10"></div>
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
             <span className="text-sm font-semibold uppercase tracking-[0.1em]">{t("Gratuito")}</span>
          </div>
        </div>

        {/* ── CONFIRMATION BOX ── */}
        <div className="mt-9 flex w-full max-w-3xl flex-col items-center gap-5 rounded-xl border border-green-500/30 bg-[#091509]/70 p-6 shadow-2xl backdrop-blur-md transition-colors hover:bg-[#091509]/85 md:mt-10 md:flex-row md:items-start md:gap-6 md:p-8">
          <div className="w-12 h-12 rounded-full bg-green-900/30 border border-green-500/40 flex items-center justify-center shrink-0">
            <Check className="w-6 h-6 text-[#4ade80]" strokeWidth={2} />
          </div>
          <div className="text-center md:text-left flex-1">
             <h3 className="text-[#4ade80] text-lg font-bold mb-2">{t("Inscrição confirmada!")}</h3>
            <p className="text-base leading-relaxed text-green-100/80">
               {t("Sua inscrição foi confirmada. Acesse o webinar pelo botão abaixo.")}
            </p>
            <a
              href="https://us06web.zoom.us/j/86123624156"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-lg bg-[#D1A859] px-6 py-4 text-base font-bold text-black transition-colors hover:bg-[#e0ba73] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D1A859]"
            >
              <Monitor className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t("Entrar no webinar")}
              <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="https://us06web.zoom.us/j/86123624156"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 block break-all text-sm text-[#D1A859] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D1A859]"
            >
              https://us06web.zoom.us/j/86123624156
            </a>
          </div>
        </div>

        {/* ── AGORA FAÇA O SEGUINTE ── */}
        <div className="mb-8 mt-12 flex w-full items-center justify-center gap-6 md:mb-10 md:mt-14">
          <div className="h-px bg-[#D1A859]/30 w-16 md:w-32"></div>
          <span className="text-center text-xs font-bold uppercase tracking-[0.18em] text-[#D1A859] md:tracking-[0.2em]">
             {t("Agora faça o seguinte:")}
          </span>
          <div className="h-px bg-[#D1A859]/30 w-16 md:w-32"></div>
        </div>

        {/* ── NEXT STEPS GRID ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-5xl">
          
          <div className="group relative flex flex-col items-center overflow-hidden rounded-xl border border-[#D1A859]/30 bg-black/40 p-6 text-center shadow-xl backdrop-blur-md transition-all duration-300 hover:border-[#D1A859]/60 hover:bg-[#D1A859]/5 md:p-8">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              01
            </div>
            <div className="mb-4 mt-2 flex h-16 w-16 items-center justify-center rounded-full border border-[#D1A859]/50 bg-black/50 transition-transform duration-500 group-hover:scale-110">
              <CalendarDays className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
             <h4 className="mb-3 text-base font-bold uppercase tracking-wide text-white md:text-sm md:tracking-wider">{t("Reserve a Data")}</h4>
            <p className="text-base leading-relaxed text-zinc-300 md:text-sm md:text-zinc-400">
               {t("Marque o dia 28 de outubro de 2026 na sua agenda para não perder este momento.")}
            </p>
          </div>

          <div className="group relative flex flex-col items-center overflow-hidden rounded-xl border border-[#D1A859]/30 bg-black/40 p-6 text-center shadow-xl backdrop-blur-md transition-all duration-300 hover:border-[#D1A859]/60 hover:bg-[#D1A859]/5 md:p-8">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              02
            </div>
            <div className="mb-4 mt-2 flex h-16 w-16 items-center justify-center rounded-full border border-[#D1A859]/50 bg-black/50 transition-transform duration-500 group-hover:scale-110">
              <Mail className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
             <h4 className="mb-3 text-base font-bold uppercase tracking-wide text-white md:text-sm md:tracking-wider">{t("Fique de olho no seu e-mail")}</h4>
            <p className="text-base leading-relaxed text-zinc-300 md:text-sm md:text-zinc-400">
               {t("O link de acesso também será enviado ao seu e-mail junto com a confirmação.")}
            </p>
          </div>

          <div className="group relative flex flex-col items-center overflow-hidden rounded-xl border border-[#D1A859]/30 bg-black/40 p-6 text-center shadow-xl backdrop-blur-md transition-all duration-300 hover:border-[#D1A859]/60 hover:bg-[#D1A859]/5 md:p-8">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              03
            </div>
            <div className="mb-4 mt-2 flex h-16 w-16 items-center justify-center rounded-full border border-[#D1A859]/50 bg-black/50 transition-transform duration-500 group-hover:scale-110">
              <TrendingUp className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
             <h4 className="mb-3 text-base font-bold uppercase tracking-wide text-white md:text-sm md:tracking-wider">{t("Prepare-se para um novo ciclo")}</h4>
            <p className="text-base leading-relaxed text-zinc-300 md:text-sm md:text-zinc-400">
               {t("Dados, inteligência, conexões e oportunidades reunidos em um novo ecossistema para o mercado de vinhos.")}
            </p>
          </div>

        </div>

        {/* ── FOOTER TAGLINE ── */}
        <div className="mt-14 flex w-full items-center justify-center gap-4 md:mt-16">
          <div className="h-px bg-[#D1A859]/30 w-10 md:w-32"></div>
          <span className="text-center text-xs font-semibold uppercase tracking-[0.16em] text-[#D1A859] md:tracking-[0.2em]">
             {t("Dados reais. Pessoas reais. Oportunidades reais.")}
          </span>
          <div className="h-px bg-[#D1A859]/30 w-10 md:w-32"></div>
        </div>
        
        <div className="mb-0 mt-5 flex items-center justify-center text-center text-sm tracking-wide text-white/80 md:mt-6 md:text-base">
           {t("Nos vemos no lançamento do")} <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="ibhub" className="h-4 md:h-5 inline-block ml-2 opacity-90" />
        </div>

      </section>
      
      {/* ── REAL FOOTER ── */}
      <footer className="relative z-10 flex w-full flex-col-reverse items-center justify-between gap-5 border-t border-white/5 bg-black/80 px-6 py-6 backdrop-blur-xl md:flex-row md:px-12">
        <div className="text-center md:text-left">
          <p className="mb-2 text-sm text-zinc-300 md:text-xs md:text-zinc-400">
             {t("Dúvidas? Fale com a gente:")} <a href="mailto:contato@ibhub.com.br" className="text-[#D1A859] hover:text-white transition-colors">contato@ibhub.com.br</a>
          </p>
          <p className="text-xs text-zinc-500 md:text-[10px] md:text-zinc-600">{t("© 2026 IBHub. Todos os direitos reservados.")}</p>
        </div>
        
        <div className="flex flex-col items-center gap-4 md:items-end">
          <button 
            onClick={() => setLocation(localeRoute(locale))}
            className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.12em] text-zinc-300 transition-colors hover:bg-white/5 hover:text-white md:tracking-[0.15em] md:text-zinc-400"
          >
             {t("Voltar ao início")} <ArrowRight className="w-3 h-3" />
          </button>
          
          <div className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center text-white/20 font-['Playfair_Display',serif] text-lg select-none">
            IB
          </div>
        </div>
      </footer>
    </div>
  );
}
