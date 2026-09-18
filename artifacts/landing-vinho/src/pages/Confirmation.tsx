import React, { useEffect } from "react";
import { useLocation } from "wouter";
import { Check, CalendarDays, Monitor, Users, Mail, TrendingUp, ArrowRight } from "lucide-react";
import confirmationBackground from "@assets/ChatGPT_Image_18_de_set._de_2026,_14_43_01_1789753437871.png";

const BASE = import.meta.env.BASE_URL;

export default function Confirmation() {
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
            className="h-auto w-28 opacity-90 brightness-0 invert md:w-32" 
          />
          <div className="w-px h-4 bg-white/20"></div>
          <img 
            src={`${BASE}ibhub-logo-white-transparent.png`} 
            alt="IBHub" 
            className="h-8 md:h-10 opacity-90" 
          />
        </div>
        
        <div className="hidden md:flex flex-col text-right">
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">Mercado de vinhos.</span>
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">Dados reais.</span>
          <span className="text-[9px] text-zinc-400 tracking-[0.15em] uppercase leading-relaxed">Mais oportunidades.</span>
        </div>
      </header>

      {/* ── HERO ── */}
      <section className="flex-1 flex flex-col items-center pt-8 md:pt-16 pb-24 relative z-10 w-full px-6">
        
        <div className="w-16 h-16 rounded-full border border-[#D1A859] flex items-center justify-center mb-8">
          <Check className="w-7 h-7 text-[#D1A859]" strokeWidth={1.5} />
        </div>

        <div className="flex items-center gap-4 mb-6">
          <div className="h-px bg-[#D1A859]/40 w-12 md:w-24"></div>
          <span className="text-[#D1A859] text-[10px] md:text-[11px] font-semibold tracking-[0.25em] uppercase text-center">
            O futuro do mercado de vinhos
          </span>
          <div className="h-px bg-[#D1A859]/40 w-12 md:w-24"></div>
        </div>

        <h1 className="text-4xl md:text-6xl lg:text-[72px] font-['Playfair_Display',serif] text-white text-center leading-[1.1] mb-6 tracking-wide drop-shadow-2xl">
          SUA VAGA ESTÁ<br />
          <span className="text-[#D1A859]">GARANTIDA.</span>
        </h1>

        <p className="text-lg md:text-xl text-zinc-300 font-medium text-center mb-12 max-w-xl text-balance">
          Você agora faz parte do lançamento oficial do <strong className="text-white">IBHub</strong>.
        </p>

        {/* ── EVENT DETAILS STRIP ── */}
        <div className="flex flex-col md:flex-row items-center justify-center gap-5 md:gap-16 pb-12 border-b border-white/10 w-full max-w-4xl">
          <div className="flex items-center gap-3">
            <CalendarDays className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
            <span className="text-xs md:text-sm font-semibold tracking-[0.1em] uppercase">16 de Outubro de 2026</span>
          </div>
          <div className="hidden md:block w-px h-6 bg-white/10"></div>
          <div className="flex items-center gap-3">
            <Monitor className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
            <span className="text-xs md:text-sm font-semibold tracking-[0.1em] uppercase">Online</span>
          </div>
          <div className="hidden md:block w-px h-6 bg-white/10"></div>
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#D1A859]" strokeWidth={1.5} />
            <span className="text-xs md:text-sm font-semibold tracking-[0.1em] uppercase">Gratuito</span>
          </div>
        </div>

        {/* ── CONFIRMATION BOX ── */}
        <div className="mt-12 w-full max-w-3xl bg-[#091509]/70 border border-green-500/30 rounded-xl p-6 md:p-8 flex flex-col md:flex-row items-center md:items-start gap-6 backdrop-blur-md shadow-2xl hover:bg-[#091509]/85 transition-colors">
          <div className="w-12 h-12 rounded-full bg-green-900/30 border border-green-500/40 flex items-center justify-center shrink-0">
            <Check className="w-6 h-6 text-[#4ade80]" strokeWidth={2} />
          </div>
          <div className="text-center md:text-left flex-1">
            <h3 className="text-[#4ade80] text-lg font-bold mb-2">Inscrição confirmada!</h3>
            <p className="text-green-100/80 text-sm md:text-base leading-relaxed">
              Sua confirmação foi enviada ao seu e-mail. Os dados de acesso serão enviados por lá.
            </p>
          </div>
        </div>

        {/* ── AGORA FAÇA O SEGUINTE ── */}
        <div className="mt-20 mb-12 w-full flex items-center justify-center gap-6">
          <div className="h-px bg-[#D1A859]/30 w-16 md:w-32"></div>
          <span className="text-[#D1A859] text-[10px] md:text-xs font-bold tracking-[0.2em] uppercase text-center">
            Agora faça o seguinte:
          </span>
          <div className="h-px bg-[#D1A859]/30 w-16 md:w-32"></div>
        </div>

        {/* ── NEXT STEPS GRID ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-5xl">
          
          <div className="border border-[#D1A859]/30 rounded-xl p-8 md:p-10 flex flex-col items-center text-center bg-black/40 hover:bg-[#D1A859]/5 hover:border-[#D1A859]/60 transition-all duration-300 group relative overflow-hidden backdrop-blur-md shadow-xl">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              01
            </div>
            <div className="w-16 h-16 rounded-full border border-[#D1A859]/50 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500 mt-2 bg-black/50">
              <CalendarDays className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
            <h4 className="text-white text-sm font-bold uppercase tracking-wider mb-4">Reserve a Data</h4>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Marque o dia 16 de outubro de 2026 na sua agenda para não perder este momento.
            </p>
          </div>

          <div className="border border-[#D1A859]/30 rounded-xl p-8 md:p-10 flex flex-col items-center text-center bg-black/40 hover:bg-[#D1A859]/5 hover:border-[#D1A859]/60 transition-all duration-300 group relative overflow-hidden backdrop-blur-md shadow-xl">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              02
            </div>
            <div className="w-16 h-16 rounded-full border border-[#D1A859]/50 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500 mt-2 bg-black/50">
              <Mail className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
            <h4 className="text-white text-sm font-bold uppercase tracking-wider mb-4">Fique de olho no seu e-mail</h4>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Enviaremos o link de acesso ao evento e todas as informações importantes por lá.
            </p>
          </div>

          <div className="border border-[#D1A859]/30 rounded-xl p-8 md:p-10 flex flex-col items-center text-center bg-black/40 hover:bg-[#D1A859]/5 hover:border-[#D1A859]/60 transition-all duration-300 group relative overflow-hidden backdrop-blur-md shadow-xl">
            <div className="absolute top-4 left-4 w-8 h-8 rounded-full border border-[#D1A859]/50 flex items-center justify-center text-[#D1A859] text-xs font-bold font-sans">
              03
            </div>
            <div className="w-16 h-16 rounded-full border border-[#D1A859]/50 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-500 mt-2 bg-black/50">
              <TrendingUp className="w-6 h-6 text-[#D1A859]" strokeWidth={1.5} />
            </div>
            <h4 className="text-white text-sm font-bold uppercase tracking-wider mb-4">Prepare-se para um novo ciclo</h4>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Dados, inteligência, conexões e oportunidades reunidos em um novo ecossistema para o mercado de vinhos.
            </p>
          </div>

        </div>

        {/* ── FOOTER TAGLINE ── */}
        <div className="mt-24 flex items-center justify-center gap-4 w-full">
          <div className="h-px bg-[#D1A859]/30 w-10 md:w-32"></div>
          <span className="text-[#D1A859] text-[9px] md:text-xs font-semibold tracking-[0.2em] uppercase text-center">
            Dados reais. Pessoas reais. Oportunidades reais.
          </span>
          <div className="h-px bg-[#D1A859]/30 w-10 md:w-32"></div>
        </div>
        
        <div className="mt-8 mb-4 text-center text-white/80 text-sm md:text-base tracking-wide flex items-center justify-center">
          Nos vemos no lançamento do <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="ibhub" className="h-4 md:h-5 inline-block ml-2 opacity-90" />
        </div>

      </section>
      
      {/* ── REAL FOOTER ── */}
      <footer className="w-full border-t border-white/5 py-8 px-6 md:px-12 flex flex-col-reverse md:flex-row items-center justify-between gap-8 relative z-10 bg-black/80 backdrop-blur-xl">
        <div className="text-center md:text-left">
          <p className="text-xs text-zinc-400 mb-2">
            Dúvidas? Fale com a gente: <a href="mailto:contato@ibhub.com.br" className="text-[#D1A859] hover:text-white transition-colors">contato@ibhub.com.br</a>
          </p>
          <p className="text-[10px] text-zinc-600">© 2026 IBHub. Todos os direitos reservados.</p>
        </div>
        
        <div className="flex flex-col items-center md:items-end gap-6">
          <button 
            onClick={() => setLocation("/")}
            className="text-[10px] md:text-xs text-zinc-400 hover:text-white flex items-center gap-2 transition-colors uppercase tracking-[0.15em] font-bold border border-white/10 px-4 py-2.5 rounded-full hover:bg-white/5"
          >
            Voltar ao início <ArrowRight className="w-3 h-3" />
          </button>
          
          <div className="w-12 h-12 rounded-full border border-white/10 flex items-center justify-center text-white/20 font-['Playfair_Display',serif] text-lg select-none">
            IB
          </div>
        </div>
      </footer>
    </div>
  );
}
