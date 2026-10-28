import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { createCheckoutSession } from "@/services/stripe";
import { hasPlanAccess } from "@/utils/entitlement";
import { usePlans, formatCents, type DbPlan } from "@/hooks/usePlans";
import "./lancamento.css";

const BASE = import.meta.env.BASE_URL;
const DEADLINE = Date.parse("2026-11-07T02:59:00.000Z");
const ORDER = ["starter", "basico", "professional", "empresa", "executivo"];
const DISPLAY: Record<string, string> = { starter: "Starter", basico: "Basic", professional: "Professional", empresa: "Exclusive", executivo: "Enterprise" };
const PITCH: Record<string, string> = {
  starter: "Acesso ao Mercado para acompanhar o setor. Não inclui créditos de IA.",
  basico: "Rede profissional e feed do setor para começar a se conectar.",
  professional: "Inteligência de mercado para decisões individuais mais bem informadas.",
  empresa: "Presença corporativa e ferramentas de negócio para sua empresa.",
  executivo: "A experiência mais completa para líderes e equipes.",
};

const FAQ: [string, string][] = [
  ["O que acontece depois do primeiro mês?", "A assinatura renova automaticamente todo mês pelo preço normal do plano, exibido em cada card, até que você cancele."],
  ["O plano Starter inclui créditos de IA?", "Não. O Starter dá acesso ao Mercado e inclui zero créditos de IA de Mercado."],
  ["Como funcionam os créditos de IA?", "Cada plano tem uma quantidade mensal de créditos de IA de Mercado, mostrada no card do plano. Os recursos disponíveis variam por plano; nem todos os módulos fazem parte de todos os planos."],
  ["Quem pode usar a oferta?", "A oferta vale para novas assinaturas dos cinco planos mensais, sujeita à validação do cupom no checkout. Quem já tem assinatura ativa não é elegível e pode gerenciar o plano em Assinar."],
  ["Como o desconto é aplicado?", "O servidor aplica o cupom automaticamente ao abrir o checkout da Stripe. Se o desconto não puder ser aplicado, o checkout promocional não é aberto e nada é cobrado; não há troca automática para o preço cheio."],
  ["Minha empresa precisa de um contrato corporativo?", "Contratos corporativos são personalizados e diferentes dos planos individuais desta página, com condições definidas com o time comercial."],
];

function useMeta() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = "Lançamento IBHub | 50% no primeiro mês dos planos mensais";
    const desc = "IBHub: rede profissional B2B do vinho com inteligência de mercado para produtores, importadores e profissionais. 50% no primeiro mês até 06/11/2026.";
    const set = (attr: string, key: string, val: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      const created = !el;
      if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
      const prev = el.getAttribute("content");
      el.setAttribute("content", val);
      return () => { if (created) el!.remove(); else if (prev !== null) el!.setAttribute("content", prev); };
    };
    const img = new URL(`${BASE}opengraph.jpg`, window.location.origin).toString();
    const undo = [
      set("name", "description", desc),
      set("property", "og:title", document.title),
      set("property", "og:description", desc),
      set("property", "og:image", img),
      set("name", "twitter:card", "summary_large_image"),
      set("name", "twitter:image", img),
    ];
    return () => { document.title = prevTitle; undo.forEach((u) => u()); };
  }, []);
}

export default function LancamentoPage() {
  useMeta();
  const { session, profile } = useAuth();
  const [, setLocation] = useLocation();
  const { paidPlans, loading, error, refetch } = usePlans();
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get("plano"));
  const busy = useRef(false);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const expired = now > DEADLINE;
  const subscribed = !!session && hasPlanAccess(profile);

  const plans = useMemo(
    () => ORDER.map((id) => paidPlans.find((p) => p.id === id)).filter((p): p is DbPlan => !!p),
    [paidPlans],
  );

  useEffect(() => {
    if (!selected || loading) return;
    document.getElementById(`plano-${selected}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selected, loading]);

  async function choose(plan: DbPlan) {
    if (busy.current || expired) return;
    setCheckoutError(null);
    if (!session) {
      sessionStorage.setItem("redirect_after_login", `/lancamento?plano=${encodeURIComponent(plan.id)}`);
      setLocation("/login");
      return;
    }
    if (subscribed) { setLocation("/assinar"); return; }
    busy.current = true;
    setPending(plan.id);
    setSelected(plan.id);
    try {
      const { url } = await createCheckoutSession(session.access_token, plan.id, { launchOffer: true });
      window.location.href = url;
    } catch (e) {
      setCheckoutError(e instanceof Error ? e.message : "Não foi possível iniciar o checkout promocional. Nenhuma cobrança foi feita.");
      busy.current = false;
      setPending(null);
    }
  }

  const scrollPlans = () => document.getElementById("planos")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="lc">
      <nav className="lc-nav" aria-label="Navegação principal">
        <div className="lc-wrap">
          <button onClick={() => setLocation("/")} style={{ background: "none", border: 0, cursor: "pointer", padding: 0 }} aria-label="Ir para a página inicial" data-testid="link-home">
            <img src={`${BASE}logo-ibhub-branco.png`} alt="IBHub" style={{ height: 28 }} />
          </button>
          <button className="lc-btn lc-gold" style={{ padding: "10px 18px" }} onClick={scrollPlans} data-testid="button-nav-plans">Ver planos</button>
        </div>
      </nav>

      <header className="lc-hero">
        <div className="lc-wrap lc-hero-grid">
          <div className="lc-fade" style={{ paddingBottom: 8 }}>
            <span className="lc-eyebrow">Lançamento IBHub</span>
            <h1 className="lc-h1 lc-serif">O mercado de vinho mudou. <em>Decida com dados.</em></h1>
            <p className="lc-lead">A rede profissional B2B do vinho, com inteligência de mercado real para produtores, importadores e profissionais do setor.</p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 32 }}>
              <button className="lc-btn lc-gold" onClick={scrollPlans} disabled={expired} data-testid="button-hero-cta">
                {expired ? "Oferta encerrada" : "Garantir 50% no primeiro mês"}
              </button>
              <button className="lc-btn lc-ghost" onClick={() => setLocation("/assinar")} data-testid="button-hero-assinar">Todos os planos</button>
            </div>
            <div className="lc-offer-strip">
              <div><b>50% no 1º mês</b>planos mensais selecionados</div>
              <div><b>Até 06/11/2026</b>23h59 (horário de Brasília)</div>
              <div><b>Cupom automático</b>aplicado no checkout</div>
            </div>
          </div>
          <div className="lc-fade" style={{ animationDelay: ".15s" }}>
            <img className="lc-shot" src={`${BASE}screenshot-mercado.jpg`} alt="Tela de inteligência de mercado do IBHub" />
          </div>
        </div>
      </header>

      <section className="lc-sec" aria-labelledby="contexto">
        <div className="lc-wrap lc-split">
          <div>
            <span className="lc-eyebrow">A última década</span>
            <h2 id="contexto" className="lc-h2 lc-serif">Quem decidia por instinto agora disputa com quem decide por informação.</h2>
            <p style={{ color: "#4a5566", lineHeight: 1.65, fontSize: 16 }}>O setor ficou mais competitivo, mais conectado e mais pressionado em margem. A próxima década favorece quem enxerga o mercado antes e encontra os parceiros certos mais rápido.</p>
          </div>
          <ol className="lc-list">
            {[
              ["Defender margens", "Entenda preços e posicionamento antes de negociar."],
              ["Encontrar parceiros", "Conecte-se com produtores, importadores e distribuidores."],
              ["Pesquisar o mercado", "Consulte participação de mercado, preços e rankings."],
              ["Fazer networking", "Construa relacionamento com profissionais do setor."],
            ].map(([t, d], i) => (
              <li key={t}><span className="lc-num">0{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>
            ))}
          </ol>
        </div>

        <div className="lc-wrap">
          <div className="lc-feature">
            <div className="lc-fimg"><img src={`${BASE}screenshot-feed.jpg`} alt="Feed profissional do IBHub" loading="lazy" /></div>
            <div>
              <span className="lc-eyebrow">Rede</span>
              <h2 className="lc-h2 lc-serif">Uma rede feita só de quem move o vinho.</h2>
              <p style={{ color: "#4a5566", lineHeight: 1.65 }}>Feed, conexões e oportunidades do setor em um ambiente profissional, não em uma loja para consumidor final.</p>
            </div>
          </div>
          <div className="lc-feature rev">
            <div className="lc-fimg"><img src={`${BASE}screenshot-empresa.jpg`} alt="Página corporativa no IBHub" loading="lazy" /></div>
            <div>
              <span className="lc-eyebrow">Presença corporativa</span>
              <h2 className="lc-h2 lc-serif">Sua empresa visível para quem compra e distribui.</h2>
              <p style={{ color: "#4a5566", lineHeight: 1.65 }}>No plano Exclusive, sua marca ganha página corporativa e ferramentas de negócio dentro da rede.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="planos" className="lc-sec lc-plans" aria-labelledby="planos-titulo">
        <div className="lc-wrap">
          <span className="lc-eyebrow">Oferta de lançamento</span>
          <h2 id="planos-titulo" className="lc-h2 lc-serif">50% no primeiro mês. Escolha seu plano.</h2>
          <p style={{ color: "rgba(246,242,234,.65)", maxWidth: 640, lineHeight: 1.6 }}>
            Válido para os planos mensais abaixo até 06/11/2026, 23h59 (Brasília). O desconto vale apenas para a primeira mensalidade; a partir do segundo mês, cobra-se o preço normal do plano.
          </p>

          {expired && <div className="lc-notice" role="status" data-testid="status-offer-expired">A oferta de lançamento foi encerrada. Os planos continuam disponíveis com preço normal em <button onClick={() => setLocation("/assinar")} style={{ background: "none", border: 0, color: "var(--gold)", fontWeight: 800, cursor: "pointer", padding: 0 }}>Assinar</button>.</div>}
          {subscribed && !expired && <div className="lc-notice" role="status" data-testid="status-subscriber">Você já tem uma assinatura ativa. A oferta é para novas assinaturas; para mudar de plano, use a página <button onClick={() => setLocation("/assinar")} style={{ background: "none", border: 0, color: "var(--gold)", fontWeight: 800, cursor: "pointer", padding: 0 }}>Assinar</button>.</div>}
          {selected && !session && <div className="lc-notice" role="status">Entre na sua conta para continuar com o plano selecionado.</div>}
          {checkoutError && <div className="lc-err" role="alert" style={{ marginTop: 20 }} data-testid="text-checkout-error">{checkoutError}</div>}

          {loading ? (
            <div className="lc-grid" aria-busy="true" aria-label="Carregando planos">{ORDER.map((id) => <div key={id} className="lc-skel" />)}</div>
          ) : error ? (
            <div className="lc-err" role="alert" style={{ marginTop: 36, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <span>Não foi possível carregar os planos. {error}</span>
              <button className="lc-btn lc-gold" onClick={() => void refetch()} data-testid="button-retry-plans">Tentar novamente</button>
            </div>
          ) : plans.length === 0 ? (
            <div className="lc-notice">Nenhum plano da oferta está disponível no momento.</div>
          ) : (
            <div className="lc-grid">
              {plans.map((plan) => {
                const half = Math.floor(plan.price_cents / 2);
                const hl = plan.id === "empresa";
                const isSel = selected === plan.id;
                const credits = plan.id === "starter" ? 0 : plan.ai_search_credits;
                return (
                  <article key={plan.id} id={`plano-${plan.id}`} className={`lc-card${hl ? " hl" : ""}${isSel ? " sel" : ""}`} data-testid={`card-plan-${plan.id}`} aria-label={`Plano ${DISPLAY[plan.id]}`}>
                    {hl && <span className="lc-badge">Para empresas</span>}
                    {isSel && !hl && <span className="lc-badge">Selecionado</span>}
                    <h3 className="lc-serif" style={{ fontSize: 24, margin: 0 }}>{DISPLAY[plan.id] ?? plan.name}</h3>
                    <p style={{ fontSize: 13, color: "rgba(246,242,234,.6)", lineHeight: 1.5, minHeight: 58, margin: "8px 0 0" }}>{PITCH[plan.id]}</p>
                    <div className="lc-price" data-testid={`text-price-${plan.id}`}>{formatCents(expired ? plan.price_cents : half)}</div>
                    {!expired && <div><span className="lc-strike">{formatCents(plan.price_cents)}</span> <span style={{ fontSize: 12, color: "rgba(246,242,234,.7)" }}>no 1º mês</span></div>}
                    {credits != null && <p style={{ fontSize: 12, margin: "10px 0 0", color: "rgba(246,242,234,.75)" }}>{credits} créditos de IA de Mercado</p>}
                    {plan.id === "starter" && <p style={{ fontSize: 12, margin: "4px 0 0", color: "rgba(246,242,234,.75)" }}>Inclui acesso ao Mercado</p>}
                    <p className="lc-disc" data-testid={`text-disclosure-${plan.id}`}>
                      {expired
                        ? <>Cobrança mensal de {formatCents(plan.price_cents)}.</>
                        : <>Hoje: {formatCents(half)} pela primeira mensalidade. Depois: {formatCents(plan.price_cents)}/mês, renovação automática até o cancelamento. Desconto para novas assinaturas, sujeito à validação do cupom.</>}
                    </p>
                    <button
                      className={`lc-btn ${hl ? "lc-gold" : "lc-ghost"}`}
                      style={{ marginTop: "auto", width: "100%" }}
                      disabled={expired || pending !== null}
                      aria-busy={pending === plan.id}
                      onClick={() => void choose(plan)}
                      data-testid={`button-checkout-${plan.id}`}
                    >
                      {expired ? "Oferta encerrada" : pending === plan.id ? "Abrindo checkout..." : subscribed ? "Gerenciar em Assinar" : !session ? "Entrar e assinar" : "Assinar com 50%"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
          <p style={{ fontSize: 12, color: "rgba(246,242,234,.5)", marginTop: 24, lineHeight: 1.6 }}>
            Pagamento processado pela Stripe. Oferta válida para novas assinaturas, sujeita à validação do cupom no checkout (aplicado automaticamente pelo servidor); assinaturas ativas não são elegíveis. Se o desconto não puder ser aplicado, o checkout promocional não é aberto e nada é cobrado; nenhuma cobrança é feita antes de você confirmar o pagamento. Preços conforme cadastro atual dos planos.
          </p>
        </div>
      </section>

      <section className="lc-sec" aria-labelledby="faq-titulo">
        <div className="lc-wrap lc-split">
          <div>
            <span className="lc-eyebrow">Antes de assinar</span>
            <h2 id="faq-titulo" className="lc-h2 lc-serif">Perguntas frequentes</h2>
          </div>
          <div className="lc-faq">
            {FAQ.map(([q, a], i) => (
              <details key={q} data-testid={`faq-${i}`}>
                <summary>{q}</summary>
                <p>{a}{i === FAQ.length - 1 && <> Veja as opções em <button className="lc-link" onClick={() => setLocation("/assinar")} data-testid="link-faq-assinar">Assinar</button>.</>}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer style={{ padding: "40px 0", background: "var(--paper)" }}>
        <div className="lc-wrap" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", fontSize: 13, color: "#4a5566" }}>
          <img src={`${BASE}logo-ibhub.png`} alt="IBHub" style={{ height: 26 }} />
          <div style={{ display: "flex", gap: 18 }}>
            <button onClick={() => setLocation("/termos-de-uso")} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }} data-testid="link-terms">Termos de uso</button>
            <button onClick={() => setLocation("/politica-de-privacidade")} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }} data-testid="link-privacy">Privacidade</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
