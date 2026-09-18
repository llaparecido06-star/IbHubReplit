import React, { useState, useEffect } from "react";
import { useLocation } from "wouter";
import {
  Calendar, MapPin, CheckCircle2, ChevronRight, Globe, Lock, TrendingUp, 
  Users, Briefcase, BarChart3, Grape, Truck, Store, UserCheck, Landmark, Wine, 
  Send, Database, FileText, Eye
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;

const Section = ({ children, className = "", style = {}, id = "" }: any) => (
  <section id={id} className={`w-full relative overflow-hidden ${className}`} style={style}>
    {children}
  </section>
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
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "ALREADY_REGISTERED"
          ? "Este e-mail já está inscrito."
          : data.message || "Erro ao processar inscrição.");
        setLoading(false);
        return;
      }
      setLocation("/confirmacao");
    } catch {
      setError("Erro de conexão. Tente novamente.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen text-white font-sans bg-[#05070a] selection:bg-yellow-500/30">
      {/* ================= HERO ================= */}
      <Section className="flex flex-col justify-start pt-6 pb-5 md:min-h-[82dvh] md:pt-8 md:pb-12 border-b border-white/5" style={{
        backgroundImage: `url(${BASE}bg-hero-market-sunset.png)`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}>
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
            <div className="inline-flex items-center gap-2 md:gap-4 px-4 md:px-5 py-1.5 md:py-2 rounded-full border border-[#F1D574]/60 bg-[#D1A859]/20 text-[#F1D574] text-[10px] md:text-base font-bold tracking-[0.2em] uppercase backdrop-blur-sm shadow-[0_0_22px_rgba(209,168,89,0.2)]">
              <span>16 DE OUTUBRO DE 2026</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#F1D574] shadow-[0_0_8px_rgba(241,213,116,0.75)]"></span>
              <span>EVENTO ONLINE</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#F1D574] shadow-[0_0_8px_rgba(241,213,116,0.75)]"></span>
              <span>GRATUITO</span>
            </div>
            
            <h1 className="mt-3 md:hidden text-[2.4rem] font-bold leading-[1.2] tracking-tight uppercase font-serif text-white drop-shadow-2xl">
              <span className="block whitespace-nowrap">O MERCADO DE</span>
              <span className="block whitespace-nowrap">VINHOS ESTÁ</span>
              <span className="block whitespace-nowrap">ENTRANDO EM</span>
              <span className="block whitespace-nowrap text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">
                UM NOVO CICLO
              </span>
            </h1>

            <h1 className="hidden md:block md:text-5xl lg:text-[3.5rem] font-bold leading-[0.98] tracking-tight uppercase font-serif text-white drop-shadow-2xl">
              <span className="block md:whitespace-nowrap">O MERCADO DE VINHOS</span>
              <span className="block md:whitespace-nowrap">ESTÁ ENTRANDO EM</span>
              <span className="block md:whitespace-nowrap text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">
                UM NOVO CICLO
              </span>
            </h1>
            
            <p className="text-center md:text-left text-xl md:text-2xl text-zinc-300 max-w-lg leading-[1.45] tracking-[0.08em] uppercase">
              Você está preparado<br />
              para o que vem a seguir?
            </p>

            <div className="flex flex-col items-center md:items-start gap-4">
              <div className="mx-auto md:mx-0 h-px w-20 bg-[#D1A859]" aria-hidden="true" />
              <div className="flex items-center justify-center md:justify-start gap-4">
                <span className="text-base md:text-lg font-normal uppercase tracking-[.06em] text-[#D1A859]">
                  Lançamento oficial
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
                GARANTIR MINHA VAGA GRATUITA <ChevronRight className="w-5 h-5" />
              </Button>
              <div className="flex flex-col items-center gap-2 text-center text-sm text-zinc-300 font-medium md:flex-row md:items-center md:gap-4 md:text-left md:text-sm md:text-zinc-400">
                <span className="flex items-center gap-2"><Calendar className="w-5 h-5 md:w-4 md:h-4 text-[#D1A859]" /> Vagas limitadas</span>
                <span className="hidden md:block w-px h-4 bg-zinc-700"></span>
                <span className="flex items-center gap-2"><Globe className="w-5 h-5 md:w-4 md:h-4 text-[#D1A859]" /> Participação 100% online</span>
              </div>
            </div>
          </div>
        </Container>
      </Section>
      {/* ================= DESAFIOS DO MERCADO ================= */}
      <Section id="desafios" className="bg-[#060707] pt-6 pb-10 md:pt-5 md:pb-14 text-white border-b border-white/10" style={{
        backgroundImage: `url(${BASE}bg-desafios-market-office.png)`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}>
        <div
          className="absolute inset-0 md:hidden"
          style={{
            backgroundImage:
              "linear-gradient(to bottom, rgba(5,7,10,0.68) 0%, rgba(5,7,10,0.82) 55%, rgba(5,7,10,0.9) 100%)",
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
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 65% 15%, rgba(209,168,89,.18), transparent 35%)",
            backgroundSize: "auto, 280px 280px, 280px 280px",
          }}
        />
        <img
          src={`${BASE}ibhub-logo-white.png`}
          alt=""
          aria-hidden="true"
          className="absolute left-[64.9%] top-[38%] z-20 hidden h-7 w-auto md:block lg:h-8"
          style={{
            transform: "perspective(180px) rotateY(-12deg) rotateZ(-0deg) skewY(-1deg)",
            transformOrigin: "left center",
          }}
        />
        <Container className="relative z-10">
          <div className="max-w-3xl mb-4 md:mb-5">
            <p className="mb-4 text-center md:text-left text-sm md:text-base font-bold uppercase tracking-[.24em] text-[#D1A859]">Por que este evento é essencial para você?</p>
            <div className="mx-auto mb-7 h-px w-20 bg-[#D1A859] md:mx-0" aria-hidden="true" />
            <h2 className="text-center md:text-left font-serif text-[2rem] md:text-5xl lg:text-6xl font-bold uppercase leading-[0.95] tracking-tight">
              O mercado está em
              <br />
              <span className="text-[#D1A859]">transformação.</span>
            </h2>
            <div className="mt-3 max-w-2xl rounded-2xl border border-[#D1A859]/20 bg-gradient-to-b from-black/70 via-black/55 to-black/75 px-4 py-4 md:rounded-none md:border-0 md:bg-none md:p-0">
              <p className="text-base leading-[1.8] md:text-lg md:leading-relaxed text-zinc-300">
                Mudanças no consumo, pressão sobre margens, custo de estoque, maior competição e novas formas de fazer negócios estão transformando o mercado de vinhos.
              </p>
              <p className="mt-2 text-base leading-[1.8] md:text-lg md:leading-relaxed text-zinc-300">
                <strong className="font-bold text-white">No dia 16 de outubro</strong>, vamos discutir os movimentos que podem definir o próximo ciclo do setor e apresentar uma nova ferramenta criada para ajudar profissionais e empresas a transformar <strong className="text-[#F1D574]">inteligência, conexões e oportunidades em melhores decisões.</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-0 lg:rounded-2xl lg:bg-gradient-to-r lg:from-black/75 lg:via-black/45 lg:to-black/70 lg:backdrop-blur-[2px] lg:ring-1 lg:ring-white/5">
            {[
              {
                icon: Users,
                title: "Conexões",
                text: "Encontrar os profissionais, empresas, fornecedores, parceiros e clientes certos.",
              },
              {
                icon: Eye,
                title: "Visibilidade",
                text: "Fazer seu trabalho, sua empresa ou seus produtos chegarem a quem realmente importa.",
              },
              {
                icon: FileText,
                title: "Informação",
                text: "Encontrar conteúdo e informações relevantes sem depender de inúmeras fontes diferentes.",
              },
              {
                icon: BarChart3,
                title: "Inteligência",
                text: "Transformar dados de mercado em respostas que ajudem nas decisões.",
              },
              {
                icon: TrendingUp,
                title: "Oportunidades",
                text: "Descobrir novos contatos, mercados e possibilidades de negócio.",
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
                <span className="text-[#D1A859]">um único lugar?</span>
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
      <Section id="inteligencia-idealbi" className="bg-[#05070a] bg-cover bg-center bg-no-repeat pt-2 pb-[11px] md:pt-3 md:pb-[14px] relative flex items-center min-h-[600px] xl:min-h-[520px] xl:bg-[length:100%_auto] xl:bg-top border-y border-white/5" style={{
        backgroundImage: `url(${BASE}bg-idealbi-ibhub-globe.png)`,
      }}>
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
        
        <Container className="relative z-10 w-full">
          <div className="flex flex-col min-[900px]:flex-row items-start justify-between gap-5 min-[900px]:gap-6">
            
            {/* Left Col */}
            <div className="min-[900px]:w-[36%] flex flex-col items-center text-center min-[900px]:items-start min-[900px]:text-left">
              <p className="mb-4 text-sm md:text-base font-bold uppercase tracking-[0.3em] text-[#D1A859]">Por trás de tudo,</p>
              <div className="mx-auto min-[900px]:mx-0 mb-7 h-px w-20 bg-[#D1A859]" aria-hidden="true" />
              <h2 className="font-serif text-[28px] sm:text-[2rem] md:text-[2.35rem] lg:text-[2.5rem] font-bold uppercase tracking-wide leading-[1.02] mb-0 text-zinc-100 drop-shadow-2xl">
                 <span className="md:whitespace-nowrap">Uma inteligência</span><br /> que o mercado<br />
                 <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">já confia.</span>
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
                  <div className="font-sans font-black text-[17px] xl:text-2xl text-white tracking-tight whitespace-nowrap min-[900px]:mb-2">63 PAÍSES</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">que representam 93% da importação global de vinhos</div>
              </div>
              
              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <div className="mb-3 flex items-center justify-center gap-3 min-[900px]:mb-0 min-[900px]:block">
                  <BarChart3 className="w-8 h-8 text-[#E2B85F] min-[900px]:mb-5 drop-shadow-[0_0_10px_rgba(226,184,95,0.35)] group-hover:scale-110 transition-transform duration-500" strokeWidth={1.7} />
                  <div className="font-sans font-black text-[17px] xl:text-2xl text-white tracking-tight whitespace-nowrap min-[900px]:mb-2">+10 ANOS</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">de construção de inteligência e dados de mercado</div>
              </div>
              
              <div className="min-[900px]:min-h-[210px] bg-[linear-gradient(145deg,rgba(10,10,8,0.98),rgba(3,4,6,0.96))] min-[900px]:bg-[linear-gradient(145deg,rgba(25,21,13,0.92),rgba(5,7,10,0.9))] backdrop-blur-md border border-[#D1A859]/45 rounded-2xl p-5 lg:p-6 shadow-[0_12px_36px_rgba(209,168,89,0.14)] transition-all duration-500 hover:-translate-y-1 hover:border-[#E8C56F]/75 hover:shadow-[0_14px_44px_rgba(209,168,89,0.28)] group">
                <div className="mb-3 flex items-center justify-center gap-3 min-[900px]:mb-0 min-[900px]:block">
                  <Database className="w-8 h-8 text-[#E2B85F] min-[900px]:mb-5 drop-shadow-[0_0_10px_rgba(226,184,95,0.35)] group-hover:scale-110 transition-transform duration-500" strokeWidth={1.7} />
                  <div className="font-sans font-black text-2xl text-white tracking-tight min-[900px]:mb-2">MILHÕES</div>
                </div>
                <div className="text-center min-[900px]:text-left text-base min-[900px]:text-xs text-zinc-100 min-[900px]:text-zinc-300 leading-relaxed tracking-[0.035em] min-[900px]:tracking-normal font-medium">de registros e transações monitorados continuamente</div>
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
      <Section className="bg-[#050706] text-white pt-6 pb-6 md:pt-8 md:pb-9 relative overflow-hidden" style={{
        backgroundImage: `linear-gradient(90deg,rgba(2,4,4,.96) 0%,rgba(2,4,4,.82) 42%,rgba(2,4,4,.42) 100%), linear-gradient(0deg,rgba(2,4,4,.86),rgba(2,4,4,.08) 58%), url(${BASE}bg-ecosystem-global-vineyard.png)`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}>
        <Container className="relative z-10">
          <div className="mb-8 text-center md:text-left">
            <p className="mb-4 text-sm font-bold uppercase tracking-[0.32em] text-[#D1A859] md:text-base">
              Ecossistema iBHub
            </p>
            <div className="mx-auto mb-7 h-px w-20 bg-[#D1A859] md:mx-0" aria-hidden="true" />
            <h2 className="max-w-none font-serif text-[2rem] font-bold uppercase leading-[1.02] tracking-wide text-white drop-shadow-2xl md:text-[2.25rem] lg:text-[2.75rem]">
              <span className="md:block md:whitespace-nowrap">
                O iBHub <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#D1A859] to-[#F1D574]">conecta</span> todo o ecossistema
              </span>
              <span className="md:block md:whitespace-nowrap">do mercado de vinhos em um só lugar.</span>
          </h2>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-zinc-200 md:text-lg">
              Pessoas, empresas, conteúdo, inteligência e negócios trabalhando juntos<br className="hidden md:block" />
              {' '}para um mercado de vinhos mais conectado, eficiente e cheio de oportunidades.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-0 lg:rounded-2xl lg:bg-gradient-to-r lg:from-black/75 lg:via-black/45 lg:to-black/70 lg:backdrop-blur-[2px] lg:ring-1 lg:ring-white/5">
            {[
              { icon: <Users />, title: "PESSOAS", desc: "Conecte-se com profissionais e especialistas do setor." },
              { icon: <Store />, title: "EMPRESAS", desc: "Encontre fornecedores, parceiros e clientes." },
              { icon: <FileText />, title: "CONTEÚDO", desc: "Acesse artigos, análises e tendências relevantes." },
              { icon: <Database />, title: "INTELIGÊNCIA", desc: "Use dados e IA para decisões mais seguras." },
              { icon: <Briefcase />, title: "NEGÓCIOS", desc: "Descubra e gere oportunidades reais." }
            ].map((col, i) => (
              <article
                key={i}
                className={`group text-center px-4 py-4 rounded-2xl lg:rounded-none bg-black/35 lg:bg-transparent border border-[#D1A859]/20 lg:border-y-0 lg:border-l-0 ${
                  i < 4 ? "lg:border-r" : ""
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
      <Section className="bg-[#040608] py-20 md:py-32 relative overflow-hidden border-b border-white/5" style={{
        backgroundImage: `linear-gradient(90deg,rgba(3,5,6,.97),rgba(3,5,6,.88) 47%,rgba(3,5,6,.5)), url(${BASE}bg-market-ai-laptop-vineyard.png)`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}>
        <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-yellow-500/10 to-transparent blur-3xl opacity-50 pointer-events-none"></div>
        <Container>
          <div className="grid md:grid-cols-2 gap-16 items-center">
            {/* Left Content */}
            <div className="order-2 md:order-1 relative z-10">
              <p className="mb-4 text-xs font-bold uppercase tracking-[.32em] text-yellow-500">IA de mercado</p>
              <h2 className="text-4xl md:text-5xl font-bold font-serif uppercase tracking-wide leading-[1.02] mb-6">
                A INTELIGÊNCIA DA IDEAL.BI.<br/>
                <span className="text-yellow-500">AGORA, É SÓ PERGUNTAR.</span>
              </h2>
              <p className="text-lg text-zinc-300 mb-8 max-w-md">
                Conheça a IA de Mercado do IBHub, conectada aos dados e à inteligência de mercado da Ideal.BI.
              </p>
              
              <ul className="space-y-4 mb-10">
                {[
                  "Dados globais e do varejo brasileiro",
                  "Respostas objetivas e confiáveis",
                  "Informação que vira vantagem para você"
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-zinc-200 font-medium">
                    <div className="w-6 h-6 rounded-full bg-yellow-500 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4 text-black" />
                    </div>
                    {item}
                  </li>
                ))}
              </ul>
              
              <Button onClick={scrollToForm}>VER A IA EM AÇÃO <ChevronRight className="w-5 h-5" /></Button>
            </div>
            
            {/* Right Chat UI Mockup */}
            <div className="order-1 md:order-2 relative perspective-1000 z-10">
              <div className="transform rotate-y-[-5deg] rotate-x-[2deg] shadow-2xl rounded-2xl overflow-hidden border border-white/10 bg-[#0a0d14]">
                {/* Chat Header */}
                <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-white/5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-yellow-500/20 border border-yellow-500/40 flex items-center justify-center font-bold text-yellow-500 text-xs">IB</div>
                    <span className="font-semibold text-sm">IA de Mercado</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <span className="w-2 h-2 rounded-full bg-green-500"></span> Online
                  </div>
                </div>
                
                {/* Chat Body */}
                <div className="p-5 space-y-6 bg-gradient-to-b from-[#0a0d14] to-[#121826]">
                  {/* User message */}
                  <div className="flex justify-end">
                    <div className="bg-white/10 border border-white/5 rounded-2xl rounded-tr-none px-4 py-3 text-sm max-w-[85%]">
                      Quais os principais países importadores do mundo?
                    </div>
                  </div>
                  
                  {/* AI message */}
                  <div className="flex justify-start">
                    <div className="bg-gradient-to-br from-white/5 to-transparent border border-white/10 rounded-2xl rounded-tl-none px-5 py-4 text-sm max-w-[90%] shadow-lg">
                      <p className="mb-4 text-zinc-200">Os principais países importadores de vinhos em 2024 foram:</p>
                      <div className="space-y-3 mb-4">
                        {[
                          { n: "1", f: "US", t: "Estados Unidos" },
                          { n: "2", f: "DE", t: "Alemanha" },
                          { n: "3", f: "GB", t: "Reino Unido" },
                          { n: "4", f: "CN", t: "China" },
                          { n: "5", f: "CA", t: "Canadá" }
                        ].map((r) => (
                          <div key={r.n} className="flex items-center gap-3">
                            <span className="text-yellow-500 font-bold w-4">{r.n}</span>
                            <span className="inline-flex min-w-7 justify-center rounded border border-white/10 bg-white/5 px-1 py-0.5 text-[10px] font-bold text-zinc-400">{r.f}</span>
                            <span className="font-medium">{r.t}</span>
                          </div>
                        ))}
                      </div>
                      
                      {/* Faux Chart */}
                      <div className="flex items-end gap-1.5 h-16 mt-6 opacity-80">
                        {[40, 55, 30, 45, 70, 60, 85, 100, 90, 75, 50, 65].map((h, i) => (
                          <div key={i} className="flex-1 bg-gradient-to-t from-yellow-500 to-yellow-300 rounded-t-sm" style={{ height: `${h}%` }}></div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Chat Input */}
                <div className="p-4 border-t border-white/10 bg-[#0a0d14]">
                  <div className="flex items-center bg-white/5 border border-white/10 rounded-full px-4 py-2">
                    <span className="text-zinc-500 text-sm flex-1">Faça sua pergunta sobre o mercado...</span>
                    <div className="w-8 h-8 rounded-full bg-yellow-500 flex items-center justify-center text-black">
                      <Send className="w-4 h-4 ml-[-2px]" />
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Decorative glows */}
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-yellow-500/20 blur-[50px] rounded-full z-0 pointer-events-none"></div>
              <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-blue-500/20 blur-[60px] rounded-full z-0 pointer-events-none"></div>
            </div>
          </div>
          
          {/* Questions Callout */}
          <div className="mt-20 border-t border-white/10 pt-16">
            <h3 className="text-yellow-500 text-xl font-bold mb-8 text-center md:text-left">Perguntas que você poderá fazer no lançamento:</h3>
            <div className="grid md:grid-cols-3 gap-6">
              {[
                { icon: <Database className="w-6 h-6 text-yellow-500" />, q: "Quais os principais países importadores do mundo?" },
                { icon: <TrendingUp className="w-6 h-6 text-yellow-500" />, q: "Qual a evolução das importações da China 2024 x 2025?" },
                { icon: <BarChart3 className="w-6 h-6 text-yellow-500" />, q: "Qual a posição do Brasil em volume e valor no ranking global?" }
              ].map((item, i) => (
                <div key={i} className="bg-white/5 border border-white/10 rounded-xl p-5 flex items-start gap-4 hover:bg-white/10 transition-colors cursor-pointer group">
                  <div className="mt-1">{item.icon}</div>
                  <p className="text-sm font-medium text-zinc-200 group-hover:text-white transition-colors leading-relaxed">{item.q}</p>
                  <ChevronRight className="w-4 h-4 text-zinc-500 ml-auto mt-1 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </Container>
      </Section>
      {/* ================= O QUE VOCÊ VAI DESCOBRIR ================= */}
      <Section className="bg-[#070806] text-white py-20 md:py-32" style={{
        backgroundImage: `linear-gradient(rgba(4,5,4,.84),rgba(4,5,4,.96)), url(${BASE}bg-footer.jpg)`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}>
        <Container>
          <div className="text-center mb-16">
            <h2 className="text-4xl md:text-5xl font-black font-[Barlow\ Condensed] uppercase tracking-wide mb-4">
              O que você vai <span className="text-yellow-500">conquistar</span> com o IBHub
            </h2>
            <p className="text-lg text-zinc-300 max-w-2xl mx-auto">
              Uma nova perspectiva para tomar melhores decisões, identificar oportunidades reais e se posicionar à frente.
            </p>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            {[
              { num: "01", title: "VISÃO GLOBAL E LOCAL", desc: "Acompanhe movimentos do mercado mundial e entenda os impactos no Brasil.", img: "card-1.jpg" },
              { num: "02", title: "DECISÕES MAIS SEGURAS", desc: "Baseie suas estratégias em dados confiáveis e análises inteligentes.", img: "card-2.jpg" },
              { num: "03", title: "IDENTIFICAÇÃO DE OPORTUNIDADES", desc: "Descubra mercados, produtos e regiões com maior potencial de crescimento.", img: "card-3.jpg" },
              { num: "04", title: "VANTAGEM COMPETITIVA", desc: "Antecipe tendências e se posicione à frente da concorrência.", img: "card-4.jpg" },
              { num: "05", title: "CONEXÕES ESTRATÉGICAS", desc: "Aproxime-se de profissionais, empresas e mercados certos.", img: "card-5.jpg" },
            ].map((card, i) => (
              <div key={i} className="bg-black text-white rounded-2xl overflow-hidden shadow-2xl flex flex-col group hover:-translate-y-2 transition-transform duration-300">
                <div className="h-40 overflow-hidden relative">
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors z-10"></div>
                  <img src={`${BASE}${card.img}`} alt={card.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                </div>
                <div className="p-6 flex-1 flex flex-col">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="text-yellow-500 font-black text-3xl font-[Barlow\ Condensed] leading-none">{card.num}</span>
                    <h3 className="font-bold text-sm uppercase tracking-wider">{card.title}</h3>
                  </div>
                  <p className="text-sm text-zinc-400 leading-relaxed">{card.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </Section>
      {/* ================= PÚBLICOS ================= */}
      <Section className="bg-[#05070a] py-20 md:py-24 border-b border-white/5 relative overflow-hidden" style={{
        backgroundImage: `radial-gradient(ellipse at bottom, rgba(234,179,8,0.15) 0%, transparent 60%)`
      }}>
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-yellow-500 to-transparent opacity-50"></div>
        <Container className="relative z-10">
          <p className="mb-4 text-center text-xs font-bold uppercase tracking-[.32em] text-yellow-500">Para quem é este lançamento</p>
          <h2 className="font-serif text-3xl md:text-5xl text-center font-bold mb-5 text-zinc-100 leading-tight">
            Se você faz parte do mercado de vinhos,<br/>
            <span className="text-yellow-500">este lançamento é para você.</span>
          </h2>
          <p className="mx-auto mb-14 max-w-3xl text-center text-sm text-zinc-400">O IBHub foi criado para conectar toda a cadeia do vinho e oferecer inteligência de mercado para cada perfil, do produtor ao consumidor final.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
            {[
              { icon: <Grape />, label: "Produtores e Vinícolas", desc: "Entenda o mercado, encontre novos clientes e amplie sua presença global." },
              { icon: <Truck />, label: "Importadores e Distribuidores", desc: "Identifique oportunidades, acompanhe tendências e tome decisões mais assertivas." },
              { icon: <Store />, label: "Atacadistas e Varejistas", desc: "Conheça a demanda, compare mercados e encontre os melhores fornecedores." },
              { icon: <UserCheck />, label: "Profissionais e Consultores", desc: "Acesse dados confiáveis para embasar análises e gerar valor aos seus clientes." },
              { icon: <Landmark />, label: "Investidores e Empreendedores", desc: "Avalie o potencial do mercado e identifique novos negócios com dados reais." },
              { icon: <Wine />, label: "Entusiastas e Apreciadores", desc: "Acompanhe o mercado, descubra regiões, rótulos e tendências do vinho." },
            ].map((item, i) => (
              <div key={i} className="flex min-h-64 flex-col items-center rounded-xl border border-yellow-500/30 bg-black/45 px-4 py-7 group cursor-default">
                <div className="w-16 h-16 rounded-full border border-yellow-500/60 flex items-center justify-center mb-5 text-yellow-500 group-hover:bg-yellow-500 group-hover:text-black transition-all duration-300 shadow-[0_0_15px_rgba(234,179,8,0.1)]">
                  {React.cloneElement(item.icon as any, { className: "w-8 h-8" })}
                </div>
                <span className="text-sm font-semibold text-zinc-300 px-2 leading-tight">{item.label}</span>
                <p className="mt-3 text-xs leading-relaxed text-zinc-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>
      {/* ================= PARCEIROS ================= */}
      <Section className="bg-[#faf9f6] border-b border-black/5 py-12 md:py-8">
        <Container>
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8 lg:gap-16">
            <div className="flex flex-col sm:flex-row items-center gap-6 border-b lg:border-b-0 lg:border-r border-black/10 pb-8 lg:pb-0 lg:pr-16 w-full lg:w-auto justify-center text-center sm:text-left">
              <img src={`${BASE}idealbi-logo2-transparent.png`} alt="IDEAL.BI" className="h-10 opacity-90 invert" />
              <p className="text-xs font-semibold text-zinc-600 leading-snug sm:border-l border-black/20 sm:pl-4 sm:py-1 max-w-[200px]">
                Referência em inteligência de mercado para o setor
              </p>
            </div>
            
            <div className="text-center flex-1">
              <p className="font-black text-xl mb-1 text-black">"Do dado à decisão."</p>
              <p className="text-sm text-zinc-600">Agora levamos essa inteligência para um ecossistema completo de conexões e oportunidades.</p>
            </div>
            
            <div className="flex flex-col items-center border-t lg:border-t-0 lg:border-l border-black/10 pt-8 lg:pt-0 lg:pl-16 w-full lg:w-auto">
              <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-4">Apoiadores e parceiros</p>
              <div className="flex items-center gap-8 opacity-80 grayscale hover:grayscale-0 transition-all">
                <span className="font-black text-xl tracking-tighter text-blue-900">KDS</span>
                <div className="flex flex-col items-center leading-none">
                  <Wine className="mb-1 h-6 w-6 text-blue-800" />
                  <span className="text-[10px] font-bold text-blue-800">ProWine</span>
                </div>
                <div className="w-12 h-12 rounded-full border-2 border-red-900 flex items-center justify-center text-red-900 font-bold text-[10px]">ABS</div>
              </div>
            </div>
          </div>
        </Container>
      </Section>
      {/* ================= FOOTER CTA FORM ================= */}
      <Section id="inscricao" className="relative pb-10 min-h-[600px] flex items-center" style={{
        backgroundImage: `linear-gradient(to bottom, rgba(5,7,10,0.8), rgba(5,7,10,1)), url(${BASE}bg-footer.jpg)`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}>
        {/* The top gradient fade */}
        <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-[#faf9f6] to-transparent"></div>
        
        <Container className="relative z-10 pt-20">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            
            {/* Left Copy */}
            <div className="text-left">
              <p className="text-yellow-500 font-bold tracking-widest text-sm uppercase mb-4">Faça parte do início</p>
              <h2 className="text-4xl md:text-5xl font-black font-[Barlow\ Condensed] uppercase tracking-wide leading-tight mb-6 drop-shadow-lg">
                Garanta sua vaga no lançamento oficial do <span className="text-yellow-500">IBHub</span>
              </h2>
              <p className="text-xl text-zinc-300 mb-10 drop-shadow-md">
                e acompanhe a nova fase do mercado de vinhos.
              </p>
              
              <ul className="space-y-4 mb-12 drop-shadow-md">
                {[
                  "Participação gratuita e online",
                  "Conteúdo exclusivo",
                  "Certificado de participação"
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-lg font-medium">
                    <CheckCircle2 className="w-6 h-6 text-yellow-500 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
              
               <div className="inline-flex flex-col items-start gap-2 rounded-xl border border-yellow-500/20 bg-black/60 px-5 py-4 backdrop-blur-md shadow-[0_4px_20px_rgba(0,0,0,0.5)]">
                 <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-yellow-500">O grande dia está chegando</p>
                 <div className="flex items-center gap-3">
                   <Calendar className="h-6 w-6 text-yellow-500" />
                   <div>
                    <div className="font-[Barlow\ Condensed] text-2xl font-black uppercase text-white">16 de outubro de 2026</div>
                     <div className="text-xs text-zinc-400">Online e gratuito · acesso enviado por e-mail</div>
                   </div>
                 </div>
              </div>
            </div>
            
            {/* Right Form */}
            <div className="bg-[#0b0f16]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-6 sm:p-10 shadow-2xl relative">
              {/* Form subtle glow */}
              <div className="absolute -top-px left-10 right-10 h-px bg-gradient-to-r from-transparent via-yellow-500/50 to-transparent"></div>
              
              <h3 className="text-2xl font-black text-center mb-8 uppercase tracking-wide font-[Barlow\ Condensed]">Inscreva-se Gratuitamente</h3>
              
              <form onSubmit={submit} className="space-y-5">
                <div className="space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5 ml-1">Nome completo <span className="text-red-500">*</span></label>
                    <input
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Seu nome completo"
                      data-testid="input-name"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all"
                    />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-400 mb-1.5 ml-1">E-mail <span className="text-red-500">*</span></label>
                      <input
                        name="email"
                        type="email"
                        required
                         autoComplete="email"
                        placeholder="seu@email.com"
                        data-testid="input-email"
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-400 mb-1.5 ml-1">WhatsApp <span className="text-red-500">*</span></label>
                      <input
                        name="whatsapp"
                        type="tel"
                        required
                         autoComplete="tel"
                         inputMode="tel"
                        placeholder="(11) 99999-9999"
                        data-testid="input-whatsapp"
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all"
                      />
                    </div>
                  </div>
                  
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1.5 ml-1">Empresa</label>
                    <input
                      name="company"
                      type="text"
                      placeholder="Nome da empresa (opcional)"
                      autoComplete="organization"
                      data-testid="input-company"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-yellow-500 focus:ring-1 focus:ring-yellow-500 transition-all"
                    />
                  </div>
                </div>

                <div className="pt-4">
                  <Button type="submit" disabled={loading} className="w-full py-5 text-sm md:text-base" data-testid="button-submit">
                    {loading ? "Processando..." : (
                      <>
                        <Lock className="w-4 h-4 mr-1" /> GARANTIR MINHA VAGA <ChevronRight className="w-5 h-5 ml-1" />
                      </>
                    )}
                  </Button>
                </div>
                
                {error && (
                  <p className="text-sm text-red-400 text-center flex items-center justify-center gap-2 mt-4 bg-red-500/10 py-2 rounded-lg border border-red-500/20" data-testid="text-error">
                    <CheckCircle2 className="w-4 h-4" /> {error}
                  </p>
                )}
                
                <p className="text-xs text-zinc-500 text-center mt-6">
                  Vagas limitadas. Não fique de fora.
                </p>
              </form>
            </div>
            
          </div>
        </Container>
      </Section>
      {/* ================= TRUE FOOTER ================= */}
      <footer className="bg-black border-t border-white/5 py-8">
        <Container>
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-6">
              <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="IBHub" className="h-6" onError={(e) => { e.currentTarget.style.display='none'; }} />
              <div className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider leading-relaxed border-l border-white/10 pl-6">
                Conectado ao mercado de vinhos<br/>
                com inteligência de mercado Ideal.BI<br/>
                <span className="text-zinc-600 capitalize text-[9px] mt-1 block">© 2026 IBHub. Todos os direitos reservados.</span>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center text-zinc-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-xs font-bold font-serif">
                in
              </div>
              <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center text-zinc-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-xs font-bold font-serif">
                ig
              </div>
              <div className="w-10 h-10 rounded-full border border-white/10 flex items-center justify-center text-zinc-400 hover:bg-white/5 hover:text-white transition-colors cursor-pointer text-xs font-bold font-serif">
                yt
              </div>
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
