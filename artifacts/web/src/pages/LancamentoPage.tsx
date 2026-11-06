import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { createCheckoutSession } from "@/services/stripe";
import { hasExistingLaunchSubscription } from "@/lib/launchSubscriptionGuard";
import { usePlans, formatCents, type DbPlan } from "@/hooks/usePlans";
import { LAUNCH_SOCIAL } from "@/lib/launchSocialMetadata";
import { consumeLaunchCheckoutIntent, readLaunchCheckoutIntent, saveLaunchCheckoutIntent } from "@/lib/launchCheckoutIntent";
import { readLaunchReferral, readLaunchCoupon, saveLaunchCoupon, launchCouponForReferral } from "@/lib/launchReferral";
import "./lancamento.css";

const BASE = import.meta.env.BASE_URL;
function pageReferral() {
  try { return readLaunchReferral(localStorage, window.location.search); }
  catch { return new URLSearchParams(window.location.search).get("ref")?.toLowerCase() ?? undefined; }
}
const DEADLINE = Date.parse("2026-11-07T02:59:00.000Z");
const ORDER = ["starter", "basico", "professional", "empresa", "executivo"];
const DISPLAY: Record<string, string> = { starter: "Starter", basico: "Basic", professional: "Professional", empresa: "Exclusive", executivo: "Enterprise" };
const FOR: Record<string, string> = {
  starter: "Para acompanhar o Mercado sem pesquisas com IA.",
  basico: "Para entrar na rede e começar a pesquisar com IA.",
  professional: "Para quem decide com frequência e quer mais profundidade.",
  empresa: "Para empresas que querem presença profissional e inteligência de mercado.",
  executivo: "Para líderes que querem o Mercado ampliado e cotas maiores.",
};
const PERKS: Record<string, string[]> = {
  starter: ["Acesso ao conteúdo analítico do Mercado", "Calculadora de importação pós-reforma", "Sem créditos de IA de Mercado"],
  basico: ["Rede profissional B2B do vinho", "Calculadora de importação pós-reforma", "Pesquisas com IA de Mercado", "Reveals mensais"],
  professional: ["Rede profissional B2B do vinho", "Calculadora de importação pós-reforma", "Cota maior de IA para análises recorrentes", "Página da empresa e publicação de vagas"],
  empresa: ["Página da empresa e publicação de vagas", "Calculadora de importação pós-reforma", "Pesquisas com IA para decisões comerciais", "Leituras e pesquisas trimestrais e anuais do Mercado"],
  executivo: ["Maiores cotas de IA e reveals", "Calculadora de importação pós-reforma", "Mercado ampliado: apresentações, Ideal.BI, KPIs e gráficos", "Tendências por região, variedade e período"],
};

const ROLES: { id: string; label: string; scene: string; asks: string[] }[] = [
  { id: "importador", label: "Importador", scene: "Você precisa decidir qual origem ou faixa de preço merece o próximo contêiner, antes de comprometer capital.",
    asks: ["Como evoluiu a participação dos vinhos chilenos nas importações brasileiras?", "Como se distribuem as faixas de preço FOB/C9L dos vinhos portugueses?"] },
  { id: "distribuidor", label: "Distribuidor", scene: "Sua margem está pressionada e você precisa revisar o mix sem perder relevância com o varejo e o on-trade.",
    asks: ["Quais são os principais espumantes nacionais por participação em valor no Retail?", "Quais são os SKUs de Garzon no Retail, ordenados por volume?"] },
  { id: "produtor", label: "Produtor", scene: "Você quer entrar ou crescer no Brasil e precisa escolher com quem conversar, e com qual argumento de preço.",
    asks: ["Quais são os principais importadores de vinhos argentinos no Brasil?", "Quais rótulos da Santa Carolina são importados pela Casa Flora?"] },
  { id: "profissional", label: "Profissional", scene: "Você assessora, compra ou vende e precisa chegar à reunião com contexto de mercado, não só opinião.",
    asks: ["Quais são as principais regiões da França nas importações brasileiras?", "Quais são os principais espumantes nacionais por participação em volume no Retail?"] },
];

const FAQ: [string, string][] = [
  ["O que acontece depois do primeiro mês?", "A assinatura renova automaticamente todo mês pelo preço normal do plano, exibido em cada card, até que você cancele."],
  ["O plano Starter inclui créditos de IA?", "Não. O Starter dá acesso ao Mercado e inclui zero créditos de IA de Mercado."],
  ["Qual a diferença entre Mercado, IA e rede?", "O Mercado reúne conteúdo analítico pronto para leitura. A IA de Mercado pesquisa as bases disponíveis a partir das suas perguntas, usando créditos quando entrega dados. Respostas sem dados e falhas técnicas não consomem crédito. A rede conecta você e sua empresa a profissionais do setor; os recursos corporativos variam por plano."],
  ["A IBHub garante aumento de vendas ou margem?", "Não. A plataforma ajuda a investigar margem, mix, preços, concorrentes e parceiros com mais evidência. As decisões e seus resultados continuam sendo do seu negócio."],
  ["Quem pode usar a oferta?", "A oferta vale para novas assinaturas dos cinco planos mensais, sujeita à validação do cupom no checkout. Quem já tem assinatura ativa não é elegível e pode gerenciar o plano em Assinar."],
  ["Como o desconto é aplicado?", "O servidor aplica o cupom automaticamente ao abrir o checkout da Stripe. Se o desconto não puder ser aplicado, o checkout promocional não é aberto e nada é cobrado; não há troca automática para o preço cheio."],
  ["Minha empresa precisa de um contrato corporativo?", "Contratos corporativos para equipes são personalizados e diferentes dos planos individuais desta página, com condições definidas com o time comercial."],
];

function useMeta() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = LAUNCH_SOCIAL.title;
    const desc = LAUNCH_SOCIAL.description;
    const set = (attr: string, key: string, val: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      const created = !el;
      if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
      const prev = el.getAttribute("content");
      el.setAttribute("content", val);
      return () => { if (created) el!.remove(); else if (prev !== null) el!.setAttribute("content", prev); };
    };
    const undo = [
      set("name", "description", desc),
      set("property", "og:type", "website"),
      set("property", "og:url", LAUNCH_SOCIAL.url),
      set("property", "og:title", document.title),
      set("property", "og:description", desc),
      set("property", "og:image", LAUNCH_SOCIAL.image),
      set("property", "og:image:secure_url", LAUNCH_SOCIAL.image),
      set("property", "og:image:type", "image/jpeg"),
      set("property", "og:image:width", String(LAUNCH_SOCIAL.width)),
      set("property", "og:image:height", String(LAUNCH_SOCIAL.height)),
      set("property", "og:image:alt", LAUNCH_SOCIAL.imageAlt),
      set("name", "twitter:card", "summary_large_image"),
      set("name", "twitter:title", LAUNCH_SOCIAL.title),
      set("name", "twitter:description", desc),
      set("name", "twitter:image", LAUNCH_SOCIAL.image),
      set("name", "twitter:image:alt", LAUNCH_SOCIAL.imageAlt),
    ];
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const hadCanonical = !!canonical;
    const previousCanonical = canonical?.getAttribute("href") ?? null;
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.appendChild(canonical); }
    canonical.href = LAUNCH_SOCIAL.url;
    undo.push(() => {
      if (!hadCanonical) canonical!.remove();
      else if (previousCanonical !== null) canonical!.setAttribute("href", previousCanonical);
      else canonical!.removeAttribute("href");
    });
    return () => { document.title = prevTitle; undo.forEach((u) => u()); };
  }, []);
}

export default function LancamentoPage() {
  useMeta();
  const { session, profile, loading: authLoading, profileChecked, mustChangePassword, needsProfileCompletion } = useAuth();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { paidPlans, loading, error, refetch } = usePlans();
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [referralCoupon, setReferralCoupon] = useState(() => {
    try { return readLaunchCoupon(sessionStorage, pageReferral()); }
    catch { return launchCouponForReferral(pageReferral()); }
  });
  useEffect(() => {
    try { setReferralCoupon(readLaunchCoupon(sessionStorage, pageReferral())); }
    catch { setReferralCoupon(launchCouponForReferral(pageReferral())); }
  }, [search]);
  const [selected, setSelected] = useState<string | null>(() => new URLSearchParams(window.location.search).get("plano"));
  const [role, setRole] = useState(ROLES[0].id);
  const [showSticky, setShowSticky] = useState(false);
  const busy = useRef(false);
  const heroRef = useRef<HTMLElement>(null);
  const plansRef = useRef<HTMLElement>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const expired = now > DEADLINE;
  const subscribed = !!session && hasExistingLaunchSubscription(profile, now);

  const plans = useMemo(
    () => ORDER.map((id) => paidPlans.find((p) => p.id === id)).filter((p): p is DbPlan => !!p),
    [paidPlans],
  );
  const lowest = useMemo(() => plans.length ? Math.min(...plans.map((p) => Math.floor(p.price_cents / 2))) : null, [plans]);

  useEffect(() => {
    if (!selected || loading) return;
    document.getElementById(`plano-${selected}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selected, loading]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const vis = { hero: true, plans: false };
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.target === heroRef.current) vis.hero = e.isIntersecting; else vis.plans = e.isIntersecting; });
      setShowSticky(!vis.hero && !vis.plans);
    });
    if (heroRef.current) obs.observe(heroRef.current);
    if (plansRef.current) obs.observe(plansRef.current);
    return () => obs.disconnect();
  }, []);

  const choose = useCallback(async (plan: DbPlan) => {
    if (busy.current || expired) return;
    setCheckoutError(null);
    if (!session) {
      try {
        // Keep source through sign-in without letting a plan URL trigger a charge.
        const ref = new URLSearchParams(window.location.search).get("ref");
        if (ref && /^[a-z0-9][a-z0-9-]{2,63}$/i.test(ref)) {
          localStorage.setItem("ibhub_launch_referral", JSON.stringify({ code: ref.toLowerCase(), at: Date.now() }));
        }
        saveLaunchCoupon(sessionStorage, pageReferral(), referralCoupon.trim().toUpperCase());
      } catch { /* The current URL is also retained below. */ }
      saveLaunchCheckoutIntent(sessionStorage, plan.id);
      const referral = new URLSearchParams(window.location.search).get("ref");
      sessionStorage.setItem("redirect_after_login", `/lancamento?plano=${encodeURIComponent(plan.id)}${referral ? `&ref=${encodeURIComponent(referral)}` : ""}`);
      setLocation("/login");
      return;
    }
    if (subscribed) {
      setCheckoutError("Sua conta já possui uma assinatura em andamento ou acesso anual vigente. Para evitar uma segunda contratação, gerencie seu plano pelo link Assinar no aviso abaixo.");
      return;
    }
    busy.current = true;
    setPending(plan.id);
    setSelected(plan.id);
    try {
      const { url } = await createCheckoutSession(session.access_token, plan.id, {
        launchOffer: true, referralCoupon: referralCoupon.trim().toUpperCase() || undefined,
      });
      window.location.href = url;
    } catch (e) {
      setCheckoutError(e instanceof Error ? e.message : "Não foi possível iniciar o checkout promocional. Nenhuma cobrança foi feita.");
      busy.current = false;
      setPending(null);
    }
  }, [expired, session, subscribed, setLocation, referralCoupon]);

  useEffect(() => {
    if (!session || authLoading || !profileChecked || loading || error || busy.current
      || mustChangePassword || needsProfileCompletion) return;
    const intendedPlan = readLaunchCheckoutIntent(sessionStorage);
    if (!intendedPlan || intendedPlan !== selected) return;
    // Consume before any async work: rerenders, refreshes and failed requests
    // must not start a second automatic attempt.
    consumeLaunchCheckoutIntent(sessionStorage);
    if (expired || subscribed) return;
    if (!profile || (profile.id !== session.user.id && profile.user_id !== session.user.id)) {
      setCheckoutError("Não foi possível confirmar sua conta. Atualize a página antes de tentar novamente.");
      return;
    }
    const plan = plans.find((item) => item.id === intendedPlan);
    if (!plan) {
      setCheckoutError("O plano selecionado não está disponível. Escolha outro plano abaixo.");
      return;
    }
    void choose(plan);
  }, [session, authLoading, profileChecked, loading, error, mustChangePassword,
    needsProfileCompletion, selected, expired, subscribed, profile, plans, choose]);

  const scrollPlans = () => document.getElementById("planos")?.scrollIntoView({ behavior: "smooth" });
  const activeRole = ROLES.find((r) => r.id === role)!;

  return (
    <div className="lc">
      <nav className="lc-nav" aria-label="Navegação principal">
        <div className="lc-wrap">
          <button className="lc-plain" onClick={() => setLocation("/")} aria-label="Ir para a página inicial" data-testid="link-home">
            <img src={`${BASE}logo-ibhub-branco.png`} alt="IBHub" style={{ height: 28 }} />
          </button>
          <div className="lc-nav-r">
            <span className="lc-nav-deadline">{expired ? "Oferta encerrada" : "50% no 1º mês até 06/11"}</span>
            <button className="lc-btn lc-gold lc-btn-sm" onClick={scrollPlans} data-testid="button-nav-plans">Ver planos</button>
          </div>
        </div>
      </nav>

      <header className="lc-hero" ref={heroRef}>
        <div className="lc-wrap lc-hero-grid">
          <div className="lc-fade">
            <span className="lc-eyebrow">IA de Mercado + Mercado</span>
            <h1 className="lc-h1 lc-serif">Pergunte ao mercado. Leia o mercado. <em>Decida com evidência.</em></h1>
            <p className="lc-lead">O IBHub é a plataforma de inteligência para profissionais do vinho. Duas razões para assinar:</p>
            <ul className="lc-pillars" aria-label="Funções principais">
              <li><b>IA de Mercado</b><span>Pesquisa de dados a partir das suas perguntas comerciais. Usa créditos, a partir do Basic.</span></li>
              <li><b>Mercado</b><span>Análises prontas para leitura: rankings, indicadores e leituras do setor. Desde o Starter.</span></li>
            </ul>
            <div className="lc-cta-row">
              <button className="lc-btn lc-gold lc-btn-lg" onClick={scrollPlans} disabled={expired} data-testid="button-hero-cta">
                {expired ? "Oferta encerrada" : "Escolher meu plano com 50%"}
              </button>
              <button className="lc-textlink" onClick={() => setLocation("/assinar")} data-testid="button-hero-assinar">Comparar planos regulares</button>
            </div>
            <dl className="lc-offer-strip">
              <div><dt>Primeiro mês</dt><dd>50% off{lowest != null && !expired ? <span>, a partir de {formatCents(lowest)}</span> : null}</dd></div>
              <div><dt>Prazo</dt><dd>06/11/2026, 23h59 BRT</dd></div>
              <div><dt>Cupom</dt><dd>Aplicado no checkout</dd></div>
            </dl>
          </div>
          <div className="lc-fade lc-hero-media" style={{ animationDelay: ".15s" }}>
            <div className="lc-frame">
              <div className="lc-frame-bar" aria-hidden="true"><i /><i /><i /><span>Mercado</span></div>
              <img src={`${BASE}screenshot-mercado.jpg`} alt="Tela do Mercado no IBHub com análises do setor de vinho" />
            </div>
          </div>
        </div>
      </header>

      <section className="lc-proof" aria-label="Quem está por trás do IBHub">
        <div className="lc-wrap lc-proof-grid">
          <div><b className="lc-serif">+10 anos</b><span>de experiência da Ideal Consulting / Ideal.BI em inteligência de mercado</span></div>
          <div><b className="lc-serif">+100</b><span>clientes globais e locais atendidos pela Ideal Consulting</span></div>
          <div><b className="lc-serif">1999</b><span>ano em que Felipe Galtaroça, fundador, começou no setor de vinho</span></div>
          <div><b className="lc-serif">+500</b><span>inscritos no evento de lançamento</span></div>
        </div>
      </section>

      <section className="lc-sec" aria-labelledby="ponte">
        <div className="lc-wrap lc-split">
          <div>
            <span className="lc-eyebrow">Do evento para a pesquisa</span>
            <h2 id="ponte" className="lc-h2 lc-serif">O diagnóstico já foi feito. Agora as perguntas são suas.</h2>
            <p className="lc-body">As importações brasileiras de vinho cresceram 104% entre 2015 e 2025, segundo os dados da apresentação de lançamento. Em um mercado em transformação, vale entender quem ganha espaço, como os preços se posicionam e quais parceiros fazem sentido para o seu negócio. No IBHub, a IA de Mercado pesquisa essas perguntas nas bases disponíveis, e o Mercado entrega análises prontas para acompanhar o contexto.</p>
          </div>
          <ol className="lc-list">
            {[
              ["Pressão de margem", "Investigue onde preço e posicionamento ainda deixam espaço."],
              ["Mix de portfólio", "Veja concentração por origem, estilo e faixa de preço."],
              ["Preços e concorrentes", "Compare rótulos e players que disputam o mesmo cliente."],
              ["Escolha de parceiros", "Pesquise importadores e rótulos com a IA; depois, converse com eles na rede."],
            ].map(([t, d], i) => (
              <li key={t}><span className="lc-num">0{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="lc-sec lc-roles" aria-labelledby="cenarios">
        <div className="lc-wrap">
          <span className="lc-eyebrow">Cenários de decisão</span>
          <h2 id="cenarios" className="lc-h2 lc-serif">Qual decisão está na sua mesa?</h2>
          <div className="lc-tabs" role="tablist" aria-label="Escolha seu perfil">
            {ROLES.map((r) => (
              <button key={r.id} role="tab" id={`tab-${r.id}`} aria-selected={role === r.id} aria-controls="painel-cenario" className="lc-tab" tabIndex={role === r.id ? 0 : -1} onClick={() => setRole(r.id)} onKeyDown={(event) => {
                const index = ROLES.findIndex(item => item.id === r.id);
                const next = event.key === "ArrowRight" ? (index + 1) % ROLES.length
                  : event.key === "ArrowLeft" ? (index + ROLES.length - 1) % ROLES.length
                  : event.key === "Home" ? 0 : event.key === "End" ? ROLES.length - 1 : null;
                if (next === null) return;
                event.preventDefault();
                setRole(ROLES[next].id);
                document.getElementById(`tab-${ROLES[next].id}`)?.focus();
              }} data-testid={`tab-role-${r.id}`}>{r.label}</button>
            ))}
          </div>
          <div id="painel-cenario" role="tabpanel" aria-labelledby={`tab-${role}`} className="lc-scene" key={role}>
            <div>
              <span className="lc-tag">Situação</span>
              <p className="lc-scene-text lc-serif">{activeRole.scene}</p>
            </div>
            <div>
              <span className="lc-tag">Perguntas que você poderia levar à IA de Mercado</span>
              <ul className="lc-asks">
                {activeRole.asks.map((q) => <li key={q}><span aria-hidden="true">?</span>{q}</li>)}
              </ul>
              <p className="lc-note">Exemplos ilustrativos de perguntas. As respostas dependem dos dados disponíveis; pesquisas que entregam dados consomem créditos do plano.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="lc-sec" aria-labelledby="camadas">
        <div className="lc-wrap">
          <span className="lc-eyebrow">Duas funções principais, e a rede como apoio</span>
          <h2 id="camadas" className="lc-h2 lc-serif" style={{ maxWidth: 720 }}>Perguntar ao mercado e ler o mercado. Depois, falar com ele.</h2>
          <div className="lc-layers">
            <article className="lc-layer lc-layer-main">
              <span className="lc-num">01 · Principal</span>
              <h3>IA de Mercado</h3>
              <p>Pesquisa orientada por perguntas: você pergunta, a IA busca os dados nas bases disponíveis. Pesquisas que entregam dados usam créditos do plano, a partir do Basic. O Starter não inclui créditos.</p>
            </article>
            <article className="lc-layer lc-layer-main">
              <span className="lc-num">02 · Principal</span>
              <h3>Mercado</h3>
              <p>Conteúdo analítico pronto: leituras, rankings e indicadores do setor para acompanhar o movimento sem formular perguntas. Disponível desde o Starter; a profundidade varia por plano.</p>
            </article>
            <article className="lc-layer">
              <span className="lc-num">03 · Apoio</span>
              <h3>Rede e presença</h3>
              <p>Para agir sobre o que você descobriu: feed e conexões B2B só com profissionais do vinho. Conforme o plano, sua empresa ganha página própria, vagas e reveals para identificar oportunidades.</p>
            </article>
          </div>
          <div className="lc-feature">
            <div className="lc-fimg"><img src={`${BASE}screenshot-feed.jpg`} alt="Feed profissional do IBHub" loading="lazy" /></div>
            <div>
              <span className="lc-eyebrow">Rede</span>
              <h3 className="lc-h3 lc-serif">Não é rede social genérica nem loja de vinho.</h3>
              <p className="lc-body">É um ambiente de trabalho: quem aparece no seu feed compra, vende, importa, distribui ou produz vinho.</p>
            </div>
          </div>
          <div className="lc-feature rev">
            <div className="lc-fimg"><img src={`${BASE}screenshot-empresa.jpg`} alt="Página corporativa no IBHub" loading="lazy" /></div>
            <div>
              <span className="lc-eyebrow">Presença corporativa</span>
              <h3 className="lc-h3 lc-serif">Sua empresa encontrável por quem procura parceiros.</h3>
              <p className="lc-body">Nos planos que incluem presença corporativa, sua marca tem página própria e publica vagas. Combine essa presença com as pesquisas da IA de Mercado e as análises disponíveis no seu plano.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="planos" ref={plansRef} className="lc-sec lc-plans" aria-labelledby="planos-titulo">
        <div className="lc-wrap">
          <span className="lc-eyebrow">Oferta de lançamento</span>
          <h2 id="planos-titulo" className="lc-h2 lc-serif">IA de Mercado e Mercado, com 50% na primeira mensalidade.</h2>
          <div className="lc-guide" aria-label="Como escolher">
            <p><b>Só quer ler as análises do Mercado?</b> Starter, sem IA.</p>
            <p><b>Quer pesquisar com a IA de Mercado?</b> Basic ou Professional.</p>
            <p><b>Presença da empresa e inteligência de mercado?</b> Exclusive.</p>
            <p><b>Maiores cotas de IA e Mercado ampliado?</b> Enterprise.</p>
          </div>

          {expired && <div className="lc-notice" role="status" data-testid="status-offer-expired">A oferta de lançamento foi encerrada. Os planos continuam disponíveis com preço normal em <button className="lc-inline" onClick={() => setLocation("/assinar")}>Assinar</button>.</div>}
          {subscribed && !expired && <div className="lc-notice" role="status" data-testid="status-subscriber">Você já tem uma assinatura ativa. A oferta é para novas assinaturas; para mudar de plano, use a página <button className="lc-inline" onClick={() => setLocation("/assinar")}>Assinar</button>.</div>}
          {selected && !session && <div className="lc-notice" role="status">Entre na sua conta para continuar com o plano selecionado.</div>}
          {!expired && <div className="lc-notice">
            <label htmlFor="launch-representative-code">Código do representante (opcional)</label>
            <input id="launch-representative-code" data-testid="input-representative-code"
              placeholder="Ex.: JEAN50" value={referralCoupon} maxLength={64}
              disabled={!!pending} autoComplete="off"
              onChange={event => {
                const value = event.target.value.toUpperCase();
                setReferralCoupon(value);
                try { saveLaunchCoupon(sessionStorage, pageReferral(), value); } catch { /* Optional storage. */ }
              }}
              style={{ display: "block", marginTop: 8, padding: "12px 14px", borderRadius: 8, border: "1px solid #D1A859", background: "#0d1b2a", color: "white", width: "100%", maxWidth: 320 }}
            />
            <small>Se você entrou pelo link do representante, a identificação é automática. O código não acumula descontos.</small>
          </div>}
          {checkoutError && <div className="lc-err" role="alert" style={{ marginTop: 20 }} data-testid="text-checkout-error">{checkoutError}</div>}

          {loading ? (
            <div className="lc-grid" aria-busy="true" aria-label="Carregando planos">{ORDER.map((id) => <div key={id} className="lc-skel" />)}</div>
          ) : error ? (
            <div className="lc-err lc-err-row" role="alert">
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
                  <article key={plan.id} id={`plano-${plan.id}`} className={`lc-card${hl ? " hl" : ""}${isSel ? " sel" : ""}`} data-testid={`card-plan-${plan.id}`} aria-label={`Plano ${DISPLAY[plan.id] ?? plan.name}`}>
                    {hl && <span className="lc-badge">Para empresas</span>}
                    {isSel && !hl && <span className="lc-badge">Selecionado</span>}
                    <h3 className="lc-serif lc-card-t">{DISPLAY[plan.id] ?? plan.name}</h3>
                    <p className="lc-card-for">{FOR[plan.id]}</p>
                    <div className="lc-price" data-testid={`text-price-${plan.id}`}>{formatCents(expired ? plan.price_cents : half)}</div>
                    <div className="lc-price-sub">{expired ? "por mês" : <>no 1º mês, depois <span className="lc-strike-n">{formatCents(plan.price_cents)}</span>/mês</>}</div>
                    <div className="lc-credits">
                      <b>{credits ?? "-"}</b> créditos de IA de Mercado/mês
                      {plan.reveal_credits != null && plan.reveal_credits > 0 && <><br /><b>{plan.reveal_credits}</b> reveals/mês (separados da IA)</>}
                    </div>
                    <ul className="lc-perks">
                      {(PERKS[plan.id] ?? []).map((f) => <li key={f}>{f}</li>)}
                    </ul>
                    <p className="lc-disc" data-testid={`text-disclosure-${plan.id}`}>
                      {expired
                        ? <>Cobrança mensal de {formatCents(plan.price_cents)}.</>
                        : <>Hoje {formatCents(half)}. Depois {formatCents(plan.price_cents)}/mês com renovação automática até cancelar.</>}
                    </p>
                    <button
                      className={`lc-btn ${hl ? "lc-gold" : "lc-ghost"}`}
                      style={{ marginTop: "auto", width: "100%" }}
                      disabled={expired || pending !== null}
                      aria-busy={pending === plan.id}
                      onClick={() => void choose(plan)}
                      data-testid={`button-checkout-${plan.id}`}
                    >
                      {expired ? "Oferta encerrada" : pending === plan.id ? "Abrindo checkout..." : subscribed ? "Verificar assinatura existente" : !session ? "Entrar e assinar" : "Assinar com 50%"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
          <p className="lc-legal">
            Pagamento processado pela Stripe. Válido até 06/11/2026, 23h59 (Brasília), para novas assinaturas mensais; assinaturas ativas e contratos anuais não são elegíveis. Cupom aplicado automaticamente pelo servidor e sujeito a validação: se não puder ser aplicado, o checkout promocional não abre e nada é cobrado. Nenhuma cobrança antes da sua confirmação. Contratos corporativos para equipes são tratados à parte. Preços conforme cadastro atual dos planos.
          </p>
        </div>
      </section>

      <section className="lc-sec" aria-labelledby="faq-titulo">
        <div className="lc-wrap lc-split">
          <div>
            <span className="lc-eyebrow">Antes de assinar</span>
            <h2 id="faq-titulo" className="lc-h2 lc-serif">Perguntas diretas, respostas diretas.</h2>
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

      <section className="lc-final" aria-labelledby="final-titulo">
        <div className="lc-wrap">
          <h2 id="final-titulo" className="lc-h2 lc-serif">Sua próxima pergunta de mercado começa aqui.</h2>
          <p>50% na primeira mensalidade, para novas assinaturas mensais, até 06/11/2026 às 23h59.</p>
          <button className="lc-btn lc-gold lc-btn-lg" onClick={scrollPlans} disabled={expired} data-testid="button-final-cta">{expired ? "Oferta encerrada" : "Escolher meu plano"}</button>
        </div>
      </section>

      <footer className="lc-foot">
        <div className="lc-wrap">
          <img src={`${BASE}logo-ibhub.png`} alt="IBHub" style={{ height: 26 }} />
          <div style={{ display: "flex", gap: 18 }}>
            <button className="lc-plain" onClick={() => setLocation("/termos-de-uso")} data-testid="link-terms">Termos de uso</button>
            <button className="lc-plain" onClick={() => setLocation("/politica-de-privacidade")} data-testid="link-privacy">Privacidade</button>
          </div>
        </div>
      </footer>

      {!expired && (
        <div className={`lc-sticky${showSticky ? " on" : ""}`} aria-hidden={!showSticky}>
          <span><b>50% no 1º mês</b> até 06/11</span>
          <button className="lc-btn lc-gold lc-btn-sm" onClick={scrollPlans} tabIndex={showSticky ? 0 : -1} data-testid="button-sticky-cta">Ver planos</button>
        </div>
      )}
    </div>
  );
}
