import React from "react";
import { useLocation } from "wouter";
import { CheckCircle2, Calendar, Globe, Mail, Bell, ArrowRight } from "lucide-react";

const BASE = import.meta.env.BASE_URL;

const Container = ({ children, className = "" }: any) => (
  <div className={`max-w-4xl mx-auto px-6 md:px-12 ${className}`}>
    {children}
  </div>
);

export default function Confirmation() {
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen flex flex-col text-white font-sans bg-[#05070a] selection:bg-yellow-500/30">
      
      {/* ── HEADER ── */}
      <header className="py-5 px-6 md:px-12 border-b border-white/5 bg-[#0a0d14]/80 backdrop-blur-md sticky top-0 z-50 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <img src={`${BASE}idealbi-logo2-transparent.png`} alt="IDEAL.BI" className="h-6 md:h-8 opacity-90" />
          
          <div className="w-px h-6 bg-gradient-to-b from-transparent via-yellow-500/50 to-transparent"></div>
          
          <img src={`${BASE}ibhub-logo-white-transparent.png`} alt="IBHub" className="h-5 md:h-6 opacity-90" />
        </div>
      </header>

      {/* ── HERO ── */}
      <section className="flex-1 flex flex-col items-center pt-16 pb-24 md:py-24 relative overflow-hidden" style={{
        backgroundImage: `radial-gradient(ellipse at top, rgba(234,179,8,0.08) 0%, transparent 70%)`
      }}>
        {/* Subtle grid pattern background */}
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHBhdGggZD0iTTE5IDE5SDBWMGgxOXYxOXoiIGZpbGw9Im5vbmUiIHN0cm9rZT0icmdiYSgyNTUsMjU1LDI1NSwwLjAyKSIgc3Ryb2tlLXdpZHRoPSIxIi8+PC9zdmc+')] [mask-image:linear-gradient(to_bottom,white,transparent)] opacity-40 z-0"></div>

        <Container className="relative z-10 w-full text-center flex flex-col items-center">
          
          <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-gradient-to-br from-yellow-500 to-yellow-300 shadow-[0_0_0_8px_rgba(234,179,8,0.1),0_0_0_16px_rgba(234,179,8,0.05)] flex items-center justify-center mb-10 text-black">
            <CheckCircle2 className="w-10 h-10 md:w-12 md:h-12" />
          </div>

          <div className="text-[10px] md:text-xs text-yellow-500 font-bold tracking-[0.2em] uppercase mb-4 px-4 py-1.5 rounded-full border border-yellow-500/20 bg-yellow-500/10 backdrop-blur-sm">
            O futuro do mercado de vinhos
          </div>

          <h1 className="text-5xl md:text-7xl font-black font-[Barlow\ Condensed] uppercase tracking-wide leading-none mb-6">
            INSCRIÇÃO <br className="md:hidden" /><span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-500 to-yellow-200">CONFIRMADA!</span>
          </h1>

          <p className="text-xl md:text-2xl text-white font-medium mb-10">
            Você já está dentro.
          </p>

          <div className="inline-flex items-center gap-3 bg-green-500/10 border border-green-500/20 rounded-full px-5 py-3 text-sm text-green-400 mb-16 shadow-[0_0_20px_rgba(34,197,94,0.1)]">
            <Mail className="w-4 h-4 shrink-0" />
            <span>Sua confirmação foi enviada ao seu e-mail. <span className="text-green-400/60 hidden md:inline">Os dados de acesso serão enviados por lá.</span></span>
          </div>

          {/* ── EVENT DETAILS CARD ── */}
          <div className="w-full max-w-2xl bg-white/5 border border-white/10 rounded-2xl p-6 md:p-8 backdrop-blur-md mb-12 shadow-2xl relative overflow-hidden text-left">
            <div className="absolute top-0 left-10 right-10 h-px bg-gradient-to-r from-transparent via-yellow-500/50 to-transparent"></div>
            
            <h2 className="text-2xl font-black font-[Barlow\ Condensed] uppercase tracking-wide mb-6 flex items-center gap-3">
              <span className="w-2 h-6 bg-yellow-500 rounded-sm"></span>
              Detalhes do Lançamento
            </h2>
            
            <div className="grid sm:grid-cols-2 gap-6">
              <div className="flex items-start gap-4 p-4 rounded-xl bg-black/40 border border-white/5">
                <div className="w-10 h-10 rounded-lg bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5 text-yellow-500" />
                </div>
                <div>
                  <p className="text-xs text-zinc-400 font-bold uppercase tracking-wider mb-1">Data</p>
                  <p className="font-semibold text-white">01 de Outubro de 2026</p>
                </div>
              </div>
              
              <div className="flex items-start gap-4 p-4 rounded-xl bg-black/40 border border-white/5">
                <div className="w-10 h-10 rounded-lg bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5 text-yellow-500" />
                </div>
                <div>
                  <p className="text-xs text-zinc-400 font-bold uppercase tracking-wider mb-1">Formato</p>
                  <p className="font-semibold text-white">100% Online & Gratuito</p>
                </div>
              </div>
            </div>
            
            <div className="mt-6 pt-6 border-t border-white/10">
              <p className="text-sm text-zinc-300 leading-relaxed">
                Prepare-se para conhecer o <strong className="text-white">IBHub</strong>, o ecossistema que conectará produtores, importadores, atacadistas e todo o mercado com a inteligência de dados da IDEAL.BI. 
              </p>
            </div>
          </div>
          
          {/* ── PRÓXIMOS PASSOS ── */}
          <div className="w-full max-w-2xl text-left">
            <h3 className="text-lg font-bold mb-6 flex items-center gap-3">
              <Bell className="w-5 h-5 text-yellow-500" /> Agora faça o seguinte:
            </h3>
            
            <div className="space-y-4">
              {[
                { n: "01", title: "Reserve na sua agenda", desc: "Marque o dia 01 de outubro para não perder este momento." },
                { n: "02", title: "Verifique seu e-mail", desc: "Enviamos o link da transmissão e os lembretes por lá." },
                { n: "03", title: "Prepare-se para o futuro", desc: "A inteligência de mercado será transformada." },
              ].map((step, i) => (
                <div key={i} className="flex items-start gap-5 p-5 rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.04] transition-colors">
                  <div className="text-3xl font-black font-[Barlow\ Condensed] text-yellow-500/30 leading-none pt-1">{step.n}</div>
                  <div>
                    <h4 className="font-bold text-white mb-1">{step.title}</h4>
                    <p className="text-sm text-zinc-400">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          
          <div className="mt-16">
            <button 
              onClick={() => setLocation("/")}
              className="text-sm text-zinc-500 hover:text-white flex items-center gap-2 transition-colors uppercase tracking-wider font-bold"
            >
              Voltar ao início <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          
        </Container>
      </section>
      
      {/* ── FOOTER ── */}
      <footer className="py-8 text-center border-t border-white/5 bg-[#030508] relative z-10">
        <p className="text-xs text-zinc-600 mb-2">
          Dúvidas? Fale com a gente:{" "}
          <a href="mailto:contato@ibhub.com.br" className="text-yellow-500/80 hover:text-yellow-500 transition-colors font-semibold">
            contato@ibhub.com.br
          </a>
        </p>
        <p className="text-[10px] text-zinc-700">© 2026 IBHub. Todos os direitos reservados.</p>
      </footer>
    </div>
  );
}
