import { Link } from "wouter";
import { useState, useEffect } from "react";

function useIsMobile() {
  const [mobile, setMobile] = useState(typeof window !== "undefined" ? window.innerWidth < 768 : false);
  useEffect(() => {
    const h = () => setMobile(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return mobile;
}

/* ─── Paleta ─────────────────────────────── */
const navy  = "#0d1b2a";
const gold  = "#c9a84c";
const bg    = "#f5f5f0";
const white = "#ffffff";

/* ─── Dados ──────────────────────────────── */
const FEATURES = [
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
        <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
    title: "Rede Profissional",
    desc:  "Conecte-se com produtores, sommeliers, importadores e mais profissionais do vinho.",
  },
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/>
        <line x1="6" y1="20" x2="6" y2="14"/><polyline points="22 12 18 8 14 12"/>
      </svg>
    ),
    title: "Dados de Mercado",
    desc:  "Acesse indicadores, apresentações e análises exclusivas do mercado vitivinícola.",
  },
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
        <line x1="12" y1="12" x2="12" y2="16"/><line x1="10" y1="14" x2="14" y2="14"/>
      </svg>
    ),
    title: "Oportunidades",
    desc:  "Vagas, marketplace B2B e negócios diretos entre profissionais do setor.",
  },
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>
        <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
      </svg>
    ),
    title: "Eventos",
    desc:  "Descubra e participe de degustações, feiras e encontros do mundo do vinho.",
  },
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M8 22H5a2 2 0 0 1-2-2V6l3-3h14a2 2 0 0 1 2 2v5"/>
        <polyline points="3 6 5 6 5 3"/><circle cx="16" cy="16" r="6"/>
        <polyline points="16 13 16 16 18 16"/>
      </svg>
    ),
    title: "Adega Digital",
    desc:  "Gerencie sua coleção de vinhos, avaliações e notas de degustação.",
  },
  {
    svg: (
      <svg width="28" height="28" fill="none" stroke={gold} strokeWidth="1.8" viewBox="0 0 24 24">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
      </svg>
    ),
    title: "Chat & Grupos",
    desc:  "Converse e colabore com sua rede em tempo real.",
  },
];

const TESTIMONIALS = [
  {
    stars: 5,
    text: '"O ibhub transformou como conecto com importadores. Fechei 3 parcerias no primeiro mês."',
    name: "Maria Santos",
    role: "Sommelier Certificada · São Paulo, SP",
    initials: "MS",
    avatarBg: "#722f37",
  },
  {
    stars: 5,
    text: '"Os dados de mercado me ajudam a tomar decisões estratégicas para minha vinícola. Economizo horas de pesquisa toda semana."',
    name: "João Oliveira",
    role: "Produtor Vitivinícola · Serra Gaúcha, RS",
    initials: "JO",
    avatarBg: "#2d6a4f",
  },
  {
    stars: 5,
    text: '"Encontro os melhores profissionais do setor em um só lugar. Indispensável para quem trabalha sério com vinho!"',
    name: "Ana Costa",
    role: "Importadora · Rio de Janeiro, RJ",
    initials: "AC",
    avatarBg: "#1e3a8a",
  },
];

const FAQS = [
  { q: "O ibhub é gratuito?",         a: "Sim! Você pode criar sua conta gratuitamente e usar as funcionalidades básicas sem custo. Planos pagos oferecem recursos adicionais como conexões ilimitadas, dados de mercado e muito mais." },
  { q: "Quem pode usar o ibhub?",     a: "O ibhub é voltado para qualquer profissional do universo do vinho: sommeliers, produtores, importadores, distribuidores, varejistas e entusiastas que queiram se conectar ao mercado de forma profissional." },
  { q: "Posso criar uma página empresarial?", a: "Sim, as páginas empresariais estão disponíveis no plano Empresa. Com elas você pode publicar produtos, vagas de emprego e gerenciar contatos de negócios." },
  { q: "Como funciona o marketplace?", a: "O marketplace B2B do ibhub permite que produtores, importadores e distribuidores negociem diretamente, com visibilidade de preços, regiões e condições comerciais." },
];

/* ─── Phone frame helper ────────────────────── */
function PhoneFrame({ src, alt, style = {} }: { src: string; alt: string; style?: React.CSSProperties }) {
  return (
    <div style={{
      width: 252, borderRadius: 44,
      background: "linear-gradient(160deg, #1a1a1a 0%, #0a0a0a 60%)",
      border: "2px solid rgba(255,255,255,0.14)",
      padding: "12px 9px 10px",
      boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.04)",
      position: "relative",
      ...style,
    }}>
      {/* notch */}
      <div style={{
        width: 80, height: 22, borderRadius: 100,
        background: "#050505", margin: "0 auto 8px",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
      }}>
        <div style={{ width: 5, height: 5, borderRadius: "50%", background: "#111" }} />
        <div style={{ width: 9, height: 9, borderRadius: "50%", background: "#111", border: "1.5px solid rgba(255,255,255,0.06)" }} />
      </div>
      {/* screen */}
      <div style={{ borderRadius: 28, overflow: "hidden", lineHeight: 0 }}>
        <img
          src={src}
          alt={alt}
          style={{ width: "100%", display: "block", objectFit: "cover", objectPosition: "top" }}
        />
      </div>
      {/* home bar */}
      <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
        <div style={{ width: 72, height: 3.5, borderRadius: 2, background: "rgba(255,255,255,0.14)" }} />
      </div>
    </div>
  );
}

/* ─── Phone mockup ──────────────────────────── */
function PhoneMockup() {
  const base = import.meta.env.BASE_URL;
  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      {/* ambient glow */}
      <div style={{
        position: "absolute", inset: "-20%", borderRadius: "50%", pointerEvents: "none",
        background: "radial-gradient(ellipse at 50% 60%, rgba(114,47,55,0.28) 0%, rgba(201,168,76,0.07) 50%, transparent 72%)",
      }} />
      <div style={{
        filter: "drop-shadow(0 36px 72px rgba(0,0,0,0.70)) drop-shadow(0 0 48px rgba(201,168,76,0.18))",
      }}>
        <PhoneFrame src={`${base}screenshot-mercado.jpg`} alt="Tela Mercado ibhub" />
      </div>
    </div>
  );
}

/* ─── Componente FAQ accordion ─────────────── */
function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      style={{
        backgroundColor: white,
        border: "1px solid #e8e8e3",
        borderRadius: 12,
        overflow: "hidden",
        cursor: "pointer",
      }}
      onClick={() => setOpen(!open)}
    >
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "18px 24px",
      }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: navy }}>{q}</span>
        <svg
          width="18" height="18" fill="none" stroke={navy} strokeWidth="2" viewBox="0 0 24 24"
          style={{ transition: "transform 0.2s", transform: open ? "rotate(90deg)" : "rotate(0deg)", flexShrink: 0 }}
        >
          <polyline points="9 18 15 12 9 6"/>
        </svg>
      </div>
      {open && (
        <div style={{ padding: "0 24px 18px", fontSize: 14, color: "#5a6577", lineHeight: 1.7 }}>
          {a}
        </div>
      )}
    </div>
  );
}

/* ─── Landing Page ───────────────────────── */
export default function LandingPage() {
  const isMobile = useIsMobile();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif", color: navy, backgroundColor: bg, margin: 0, padding: 0 }}>

      {/* ── Navbar ─────────────────────────── */}
      <nav style={{
        backgroundColor: white,
        padding: isMobile ? "0 16px" : "0 32px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        height: 58, position: "sticky", top: 0, zIndex: 200,
        flexWrap: "wrap",
      }}>
        {/* Logo */}
        <img src={`${import.meta.env.BASE_URL}logo-ibhub.png`} alt="ibhub" style={{ height: 40, objectFit: "contain" }} />

        {isMobile ? (
          /* ── Mobile: Entrar + Hambúrguer ── */
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Link href="/login" style={{ fontSize: 13, fontWeight: 600, color: navy, textDecoration: "none" }}>Entrar</Link>
            <Link href="/cadastro" style={{
              fontSize: 13, fontWeight: 700, color: navy, textDecoration: "none",
              backgroundColor: gold, padding: "7px 14px", borderRadius: 8,
            }}>Cadastrar</Link>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              style={{ background: "none", border: "none", cursor: "pointer", padding: "6px", display: "flex", flexDirection: "column", gap: 5, marginLeft: 4 }}
              aria-label="Menu"
            >
              <span style={{ display: "block", width: 22, height: 2, backgroundColor: menuOpen ? gold : navy, borderRadius: 2, transition: "background 0.2s" }} />
              <span style={{ display: "block", width: 22, height: 2, backgroundColor: menuOpen ? gold : navy, borderRadius: 2, transition: "background 0.2s" }} />
              <span style={{ display: "block", width: 16, height: 2, backgroundColor: menuOpen ? gold : navy, borderRadius: 2, transition: "background 0.2s" }} />
            </button>
          </div>
        ) : (
          /* ── Desktop: links + ações ── */
          <>
            <div style={{ display: "flex", gap: 36, alignItems: "center" }}>
              {["Recursos", "Depoimentos", "FAQ"].map((l) => (
                <a key={l} href={`#${l.toLowerCase()}`}
                  style={{ fontSize: 14, color: "#555", textDecoration: "none", fontWeight: 500 }}
                >{l}</a>
              ))}
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Link href="/login" style={{ fontSize: 14, fontWeight: 600, color: navy, textDecoration: "none" }}>Entrar</Link>
              <Link href="/cadastro" style={{
                fontSize: 14, fontWeight: 700, color: navy, textDecoration: "none",
                backgroundColor: gold, padding: "8px 20px", borderRadius: 8,
              }}>Cadastrar-se</Link>
            </div>
          </>
        )}

        {/* ── Mobile dropdown menu ── */}
        {isMobile && menuOpen && (
          <div style={{
            width: "100%", backgroundColor: white,
            borderTop: "1px solid #eaeae5",
            padding: "12px 0 16px",
          }}>
            {["Recursos", "Depoimentos", "FAQ"].map((l) => (
              <a
                key={l}
                href={`#${l.toLowerCase()}`}
                onClick={() => setMenuOpen(false)}
                style={{
                  display: "block", padding: "12px 16px",
                  fontSize: 15, fontWeight: 500, color: navy,
                  textDecoration: "none", borderBottom: "1px solid #f0f0eb",
                }}
              >{l}</a>
            ))}
          </div>
        )}
      </nav>

      {/* ── Hero ───────────────────────────── */}
      <section style={{
        backgroundColor: navy,
        padding: isMobile ? "52px 24px 44px" : "48px 48px 48px",
        position: "relative",
        overflow: "hidden",
      }}>
        {/* subtle grid overlay */}
        <div style={{
          position: "absolute", inset: 0, pointerEvents: "none",
          backgroundImage: `radial-gradient(circle at 1px 1px, rgba(201,168,76,0.06) 1px, transparent 0)`,
          backgroundSize: "32px 32px",
        }} />
        {/* top-right glow */}
        <div style={{
          position: "absolute", top: -120, right: -80, width: 480, height: 480,
          borderRadius: "50%", pointerEvents: "none",
          background: "radial-gradient(circle, rgba(201,168,76,0.07) 0%, transparent 65%)",
        }} />

        <div style={{
          position: "relative", maxWidth: 1160, margin: "0 auto",
          display: "flex",
          alignItems: "center",
          gap: isMobile ? 48 : 64,
          flexDirection: isMobile ? "column" : "row",
        }}>
          {/* ── Left: text ── */}
          <div style={{ flex: 1, minWidth: 0, textAlign: isMobile ? "center" : "left" }}>
            {/* badge */}
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 8,
              backgroundColor: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 100, padding: "7px 18px", marginBottom: 20,
            }}>
              <svg width="14" height="14" fill="none" stroke={gold} strokeWidth="2" viewBox="0 0 24 24">
                <path d="M8 22H5a2 2 0 0 1-2-2V6l3-3h14a2 2 0 0 1 2 2v5"/><circle cx="16" cy="16" r="6"/>
              </svg>
              <span style={{ color: "rgba(255,255,255,0.85)", fontSize: 13, fontWeight: 600 }}>A rede do vinho</span>
            </div>

            {/* headline */}
            <h1 style={{
              fontSize: isMobile ? "clamp(34px, 10vw, 48px)" : "clamp(38px, 4.5vw, 60px)",
              fontWeight: 900, lineHeight: 1.08,
              color: white, letterSpacing: -1.5, margin: "0 0 16px",
            }}>
              Conecte-se ao<br />mundo do<br />
              <span style={{ color: gold }}>vinho profissional</span>
            </h1>

            {/* subtitle */}
            <p style={{
              fontSize: 16, color: "rgba(255,255,255,0.62)", lineHeight: 1.65,
              maxWidth: 480, margin: isMobile ? "0 auto 24px" : "0 0 24px",
            }}>
              A plataforma onde sommeliers, produtores, importadores e entusiastas
              se encontram para networking, dados de mercado e oportunidades de negócio.
            </p>

            {/* CTA buttons */}
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: isMobile ? "center" : "flex-start" }}>
              <Link href="/cadastro" style={{
                backgroundColor: gold, color: navy, fontWeight: 800, fontSize: 15,
                textDecoration: "none", padding: "14px 30px", borderRadius: 10,
                display: "inline-flex", alignItems: "center", gap: 8,
                boxShadow: "0 4px 20px rgba(201,168,76,0.35)",
              }}>
                Comece gratuitamente →
              </Link>
              <Link href="/login" style={{
                backgroundColor: "rgba(255,255,255,0.08)", color: white, fontWeight: 700, fontSize: 15,
                textDecoration: "none", padding: "14px 30px", borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.16)", display: "inline-block",
              }}>
                Já tenho conta
              </Link>
            </div>

            {/* social proof numbers */}
            <div style={{
              display: "flex", alignItems: "center", gap: 0, marginTop: 24, flexWrap: "wrap",
              justifyContent: isMobile ? "center" : "flex-start",
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.10)",
              borderRadius: 14, padding: "16px 24px",
              width: "fit-content",
            }}>
              {[
                { n: "2.400+", l: "profissionais" },
                { n: "150+",   l: "empresas" },
                { n: "4,9★",  l: "avaliação" },
              ].map(({ n, l }, i) => (
                <div key={l} style={{ display: "flex", alignItems: "center" }}>
                  {i > 0 && (
                    <div style={{ width: 1, height: 36, background: "rgba(255,255,255,0.12)", margin: "0 20px" }} />
                  )}
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 24, fontWeight: 900, color: gold, lineHeight: 1, letterSpacing: -0.5 }}>{n}</div>
                    <div style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", marginTop: 5, fontWeight: 500, letterSpacing: 0.3 }}>{l}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* app store badges */}
            <div style={{
              display: "flex", gap: 12, marginTop: 14, flexWrap: "wrap",
              justifyContent: isMobile ? "center" : "flex-start",
            }}>
              {[
                {
                  store: "App Store", sub: "Baixe na", href: "#",
                  icon: (
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="white">
                      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.3.05-2.28-1.32-3.11-2.54C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
                    </svg>
                  ),
                },
                {
                  store: "Google Play", sub: "Disponível no", href: "https://play.google.com/store/apps/details?id=br.com.ibhub",
                  icon: (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                      <path d="M3.609 1.814L13.792 12 3.61 22.186A1.5 1.5 0 0 1 3 21V3a1.5 1.5 0 0 1 .609-1.186z" fill="#EA4335"/>
                      <path d="M13.792 12l3.542 3.542-9.73 5.535a1.5 1.5 0 0 1-1.994-.891L13.792 12z" fill="#FBBC04"/>
                      <path d="M20.055 9.007l-2.72 1.547L13.79 12l3.544-3.543 2.72 1.547a1.5 1.5 0 0 1 0 2.003l-.001-.001z" fill="#4285F4"/>
                      <path d="M13.792 12 5.61 3.814a1.5 1.5 0 0 1 1.994-.891l9.73 5.534L13.792 12z" fill="#34A853"/>
                    </svg>
                  ),
                },
              ].map(({ store, sub, icon, href }) => (
                <a key={store} href={href} target="_blank" rel="noopener noreferrer" style={{
                  display: "inline-flex", alignItems: "center", gap: 12,
                  backgroundColor: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.18)",
                  borderRadius: 12, padding: "11px 20px", textDecoration: "none",
                  minWidth: 148,
                }}>
                  <div style={{ flexShrink: 0 }}>{icon}</div>
                  <div>
                    <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.5)", lineHeight: 1, marginBottom: 3, fontWeight: 500, letterSpacing: 0.4, textTransform: "uppercase" }}>{sub}</div>
                    <div style={{ fontSize: 14, color: white, fontWeight: 700, lineHeight: 1, letterSpacing: -0.2 }}>{store}</div>
                  </div>
                </a>
              ))}
            </div>
          </div>

          {/* ── Right: phone mockup ── */}
          {!isMobile && (
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flexShrink: 0 }}>
              <PhoneMockup />
            </div>
          )}
        </div>
      </section>

      {/* ── Features ───────────────────────── */}
      <section id="recursos" style={{ padding: isMobile ? "56px 24px" : "64px 24px 56px", backgroundColor: bg }}>
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <h2 style={{ fontSize: isMobile ? 28 : 34, fontWeight: 900, color: navy, marginBottom: 10, letterSpacing: -0.5 }}>
              Tudo que você precisa em um só lugar
            </h2>
            <p style={{ fontSize: 15, color: "#7a8494", maxWidth: 500, margin: "0 auto", lineHeight: 1.6 }}>
              Ferramentas projetadas para profissionais do vinho crescerem sua rede e seus negócios.
            </p>
          </div>

          {/* ── Showcase rows ── */}
          {[
            {
              img: "screenshot-feed.jpg",
              title: "Feed Profissional do Vinho",
              desc: "Acompanhe em tempo real o que sommeliers, produtores e importadores estão compartilhando. Publique degustações, insights de mercado e oportunidades para toda a comunidade.",
              badge: "Rede Social",
              reverse: false,
            },
            {
              img: "screenshot-perfil.jpg",
              title: "Perfis para pessoas e empresas",
              desc: "Crie seu perfil profissional ou a página da sua empresa. Mostre certificações, portfólio, vagas e conecte-se diretamente com sommeliers, produtores, importadores e distribuidores.",
              badge: "Perfis & Empresas",
              reverse: !isMobile,
            },
          ].map(({ img, title, desc, badge, reverse }) => (
            <div key={title} style={{
              display: "flex",
              flexDirection: isMobile ? "column" : reverse ? "row-reverse" : "row",
              alignItems: "center",
              gap: isMobile ? 24 : 48,
              marginBottom: isMobile ? 40 : 56,
            }}>
              {/* screenshot */}
              <div style={{ flexShrink: 0, display: "flex", justifyContent: "center" }}>
                <div style={{
                  width: isMobile ? 200 : 240,
                  borderRadius: 24,
                  overflow: "hidden",
                  boxShadow: "0 20px 56px rgba(0,0,0,0.13), 0 2px 8px rgba(0,0,0,0.06)",
                  border: "1px solid #eaeae5",
                }}>
                  <img
                    src={`${import.meta.env.BASE_URL}${img}`}
                    alt={title}
                    style={{ width: "100%", display: "block" }}
                  />
                </div>
              </div>
              {/* text */}
              <div style={{ flex: 1, minWidth: 0, textAlign: isMobile ? "center" : "left" }}>
                <div style={{
                  display: "inline-block",
                  backgroundColor: `${gold}18`,
                  color: "#8a6420",
                  fontSize: 12, fontWeight: 700, letterSpacing: 0.5,
                  padding: "4px 12px", borderRadius: 100, marginBottom: 12,
                }}>{badge}</div>
                <h3 style={{ fontSize: isMobile ? 22 : 27, fontWeight: 900, color: navy, marginBottom: 10, letterSpacing: -0.5 }}>{title}</h3>
                <p style={{ fontSize: 15, color: "#6a7585", lineHeight: 1.7, margin: 0 }}>{desc}</p>
              </div>
            </div>
          ))}

          {/* ── Feature cards (remaining) ── */}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 16 }}>
            {FEATURES.slice(2).map((f) => (
              <div key={f.title} style={{
                backgroundColor: white,
                border: "1px solid #eaeae5",
                borderRadius: 14,
                padding: "22px 20px",
              }}>
                <div style={{
                  width: 46, height: 46, borderRadius: 11,
                  backgroundColor: `${gold}14`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  marginBottom: 14,
                }}>{f.svg}</div>
                <h3 style={{ fontSize: 16, fontWeight: 800, color: navy, marginBottom: 6 }}>{f.title}</h3>
                <p style={{ fontSize: 13.5, color: "#7a8494", lineHeight: 1.6, margin: 0 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Depoimentos ────────────────────── */}
      <section id="depoimentos" style={{ padding: "96px 24px", backgroundColor: white }}>
        <div style={{ maxWidth: 1080, margin: "0 auto" }}>
          <h2 style={{ fontSize: 36, fontWeight: 900, color: navy, marginBottom: 56, textAlign: "center", letterSpacing: -0.5 }}>
            O que dizem nossos membros
          </h2>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 24 }}>
            {TESTIMONIALS.map((t) => (
              <div key={t.name} style={{
                backgroundColor: white,
                border: "1px solid #eaeae5",
                borderRadius: 16,
                padding: "28px 24px",
                display: "flex", flexDirection: "column",
              }}>
                {/* stars */}
                <div style={{ display: "flex", gap: 3, marginBottom: 18 }}>
                  {Array.from({ length: t.stars }).map((_, i) => (
                    <svg key={i} width="16" height="16" viewBox="0 0 24 24" fill={gold}>
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                  ))}
                </div>
                {/* quote */}
                <p style={{ fontSize: 14.5, color: "#3a4555", lineHeight: 1.75, marginBottom: 24, fontStyle: "italic", flex: 1 }}>{t.text}</p>
                {/* author with avatar */}
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
                    backgroundColor: t.avatarBg,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: white, fontSize: 15, fontWeight: 800, letterSpacing: 0.5,
                  }}>{t.initials}</div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: navy }}>{t.name}</div>
                    <div style={{ fontSize: 12, color: "#7a8494", marginTop: 2 }}>{t.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────── */}
      <section id="faq" style={{ padding: "96px 24px", backgroundColor: bg }}>
        <div style={{ maxWidth: 720, margin: "0 auto" }}>
          <h2 style={{ fontSize: 36, fontWeight: 900, color: navy, marginBottom: 48, textAlign: "center", letterSpacing: -0.5 }}>
            Perguntas Frequentes
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {FAQS.map((faq) => <FaqItem key={faq.q} q={faq.q} a={faq.a} />)}
          </div>
        </div>
      </section>

      {/* ── CTA Final ──────────────────────── */}
      <section style={{ padding: "96px 24px", backgroundColor: bg }}>
        <div style={{ maxWidth: 900, margin: "0 auto" }}>
          <div style={{
            backgroundColor: navy,
            borderRadius: 20,
            padding: "72px 48px",
            textAlign: "center",
          }}>
            <h2 style={{
              fontSize: "clamp(26px, 4vw, 42px)", fontWeight: 900,
              color: white, marginBottom: 16, letterSpacing: -0.8,
            }}>
              Pronto para expandir sua rede no mundo do vinho?
            </h2>
            <p style={{ fontSize: 16, color: "rgba(255,255,255,0.6)", marginBottom: 40 }}>
              Junte-se a milhares de profissionais que já estão conectados no ibhub.
            </p>
            <Link href="/cadastro" style={{
              backgroundColor: gold, color: navy, fontWeight: 800, fontSize: 15,
              textDecoration: "none", padding: "15px 36px", borderRadius: 10,
              display: "inline-flex", alignItems: "center", gap: 8,
            }}>
              Criar conta gratuita →
            </Link>
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────── */}
      <footer style={{
        backgroundColor: white,
        borderTop: "1px solid #eaeae5",
        padding: isMobile ? "20px 16px" : "24px 32px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        flexWrap: "wrap", gap: 12,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <img src={`${import.meta.env.BASE_URL}logo-ibhub.png`} alt="ibhub" style={{ height: 24, objectFit: "contain" }} />
          <span style={{ fontSize: 13, color: "#9a9a8e" }}>© 2026 ibhub. Todos os direitos reservados.</span>
        </div>
        <div style={{ display: "flex", gap: 24 }}>
          <Link href="/termos-de-uso" style={{ fontSize: 13, color: "#7a8494", textDecoration: "none" }}>Termos</Link>
          <Link href="/politica-de-privacidade" style={{ fontSize: 13, color: "#7a8494", textDecoration: "none" }}>Privacidade</Link>
        </div>
      </footer>
    </div>
  );
}
