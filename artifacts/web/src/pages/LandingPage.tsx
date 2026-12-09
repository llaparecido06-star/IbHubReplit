import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { usePlans, formatPlanPrice } from "@/hooks/usePlans";
import { PLAN_COPY, PLAN_COPY_ALIASES, PriceDisplay, Mark } from "./AssinarPage";
import "./landing.css";
import "./assinar.css";

const base = import.meta.env.BASE_URL;
const EDGES = 14; // stacked slabs give the phone real thickness when it turns
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* Under-damped spring: overshoots a little before settling, which reads as weight. */
type Spring = { x: number; v: number };
const spring = (x0: number): Spring => ({ x: x0, v: 0 });
const step = (s: Spring, target: number, dt: number, k = 90, c = 11) => {
  s.v += (-k * (s.x - target) - c * s.v) * dt;
  s.x += s.v * dt;
  return s.x;
};

/* Indicators shown in the app's Mercado screen (Ideal.BI, 2025). Edit here if they change. */
const TICKER = [
  { key: "landing_ticker_imports_value", value: "US$ 550.6M", delta: "6.3%" },
  { key: "landing_ticker_imports_volume", value: "165M L", delta: "4%" },
  { key: "landing_ticker_domestic", value: "326.4M L", delta: "10.1%" },
];

const STORES = [
  {
    key: "app",
    name: "App Store",
    href: "https://apps.apple.com/br/app/ibhub-a-rede-do-vinho/id6764379485",
    labelKey: "landing_store_app_label",
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.3.05-2.28-1.32-3.11-2.54C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
      </svg>
    ),
  },
  {
    key: "play",
    name: "Google Play",
    href: "https://play.google.com/store/apps/details?id=br.com.ibhub",
    labelKey: "landing_store_play_label",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M3.609 1.814L13.792 12 3.61 22.186A1.5 1.5 0 0 1 3 21V3a1.5 1.5 0 0 1 .609-1.186z" fill="#EA4335" />
        <path d="M13.792 12l3.542 3.542-9.73 5.535a1.5 1.5 0 0 1-1.994-.891L13.792 12z" fill="#FBBC04" />
        <path d="M20.055 9.007l-2.72 1.547L13.79 12l3.544-3.543 2.72 1.547a1.5 1.5 0 0 1 0 2.003l-.001-.001z" fill="#4285F4" />
        <path d="M13.792 12 5.61 3.814a1.5 1.5 0 0 1 1.994-.891l9.73 5.534L13.792 12z" fill="#34A853" />
      </svg>
    ),
  },
];

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function Up() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function Phone({ shots, alts, active, className, innerRef }: {
  shots: string[]; alts: string[]; active: number; className: string; innerRef: React.Ref<HTMLDivElement>;
}) {
  return (
    <div className="phone-wrap">
      <div ref={innerRef} className={`phone ${className}`}>
        {Array.from({ length: EDGES }, (_, i) => (
          <i key={i} className="edge" style={{ transform: `translateZ(${-(i + 1) * 2}px)` }} />
        ))}
        <div className="face">
          <div className="screen">
            {shots.map((s, i) => (
              <img key={s} src={`${base}${s}`} alt={alts[i]} aria-hidden={i !== active} data-on={i === active} width={720} height={1467} />
            ))}
            <span className="island" />
            <span className="glare" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { t, i18n } = useTranslation();
  const { paidPlans, loading: plansLoading, error: plansError } = usePlans();
  const showPlans = !plansLoading && !plansError && paidPlans.length > 0;
  const planCopyInPt = !!i18n.language?.startsWith("pt"); // plan feature copy is Portuguese only (same as /assinar)
  const root = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const stagePhone = useRef<HTMLDivElement>(null);
  const closePhone = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const manifestoEl = useRef<HTMLDivElement>(null);
  const closing = useRef<HTMLElement>(null);
  const [idx, setIdx] = useState(0);
  const [reduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const steps = [
    { img: "screenshot-mercado.jpg", title: t("landing_feat_market"), desc: t("landing_feat_market_desc") },
    { img: "screenshot-ia.jpg", title: t("landing_feat_ai"), desc: t("landing_feat_ai_desc") },
    { img: "screenshot-feed.jpg", title: t("landing_showcase_feed_title"), desc: t("landing_showcase_feed_desc") },
    { img: "screenshot-perfil.jpg", title: t("landing_showcase_profiles_title"), desc: t("landing_showcase_profiles_desc") },
    { img: "screenshot-empresa.jpg", title: t("landing_feat_jobs"), desc: t("landing_feat_jobs_desc") },
  ];
  const words = ["network", "events", "cellar", "chat"].map((k) => t(`landing_feat_${k}_desc`)).join(" ").split(/\s+/);
  const faqs = [1, 2, 3, 4].map((n) => ({ q: t(`landing_faq${n}_q`), a: t(`landing_faq${n}_a`) }));
  const tickerItems = (
    <>
      <div className="ticker-item"><span className="ticker-src">{t("landing_ticker_source")}</span></div>
      {TICKER.map((it) => (
        <div key={it.key} className="ticker-item">
          <span className="lab">{t(it.key)}</span>
          <span className="num">{it.value}</span>
          <span className="dlt"><Up />{it.delta}</span>
        </div>
      ))}
    </>
  );

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.classList.add("ready");

    const spans = Array.from(manifestoEl.current?.querySelectorAll("span") ?? []) as HTMLElement[];
    if (reduced) return;

    let px = 0, py = 0, raf = 0, prev = performance.now(), lastStep = -1, lastLit = -1;
    // start tilted back and turned away, so the page opens with the phones settling into place
    const F = { rx: spring(34), ry: spring(-42), y: spring(60) };
    const B = { rx: spring(34), ry: spring(48), y: spring(80) };
    const S = { ry: spring(-22) };
    const C = { rx: spring(14), ry: spring(-34) };
    const onMove = (e: PointerEvent) => { px = (e.clientX / innerWidth - 0.5) * 2; py = (e.clientY / innerHeight - 0.5) * 2; };
    addEventListener("pointermove", onMove, { passive: true });

    const tick = (now: number) => {
      const dt = Math.min((now - prev) / 1000, 1 / 30);
      prev = now;
      const vh = innerHeight;
      const hs = clamp(scrollY / (vh * 0.9), 0, 1);

      const f = front.current, b = back.current;
      if (f && b) {
        const fl = Math.sin(now / 1500) * 5;
        f.style.transform = `translateY(${step(F.y, fl - hs * 36, dt, 60, 9)}px) rotateX(${step(F.rx, 5 - hs * 5 - py * 4, dt)}deg) rotateY(${step(F.ry, -15 + px * 8 + hs * 10, dt)}deg)`;
        b.style.transform = `translateY(${step(B.y, Math.sin(now / 1500 + 2) * 5 - hs * 16, dt, 60, 9)}px) rotateX(${step(B.rx, 5 - hs * 5 - py * 4, dt, 80, 10)}deg) rotateY(${step(B.ry, 20 + px * 6 - hs * 14, dt, 80, 10)}deg)`;
        f.style.setProperty("--gx", `${70 - px * 45 - hs * 40}%`);
        b.style.setProperty("--gx", `${30 + px * 40}%`);
      }

      const st = stage.current, sp = stagePhone.current;
      if (st && sp) {
        const r = st.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) {
          const s = clamp(-r.top / (r.height - vh), 0, 0.9999) * steps.length;
          const i = Math.floor(s);
          if (i !== lastStep) { lastStep = i; setIdx(i); }
          const ry = step(S.ry, (i % 2 === 0 ? -22 : 22) + (s - i - 0.5) * 16, dt, 70, 9);
          sp.style.transform = `rotateX(7deg) rotateY(${ry}deg) rotateZ(${-ry * 0.07}deg)`;
          sp.style.setProperty("--gx", `${60 - ry * 2.2}%`);
        }
      }

      const cl = closing.current, cp = closePhone.current;
      if (cl && cp) {
        const r = cl.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) {
          const q = clamp((vh - r.top) / (vh * 0.95), 0, 1);
          cp.style.transform = `rotateX(${step(C.rx, 12 * (1 - q), dt)}deg) rotateY(${step(C.ry, -34 + q * 28 + px * 4, dt)}deg)`;
          cp.style.setProperty("--gx", `${80 - q * 60}%`);
        }
      }

      const m = manifestoEl.current;
      if (m) {
        const r = m.getBoundingClientRect();
        const lit = Math.round(clamp((vh * 0.82 - r.top) / (r.height + vh * 0.3), 0, 1) * spans.length);
        if (lit !== lastLit) { lastLit = lit; spans.forEach((w, i) => { w.dataset.on = String(i < lit); }); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); removeEventListener("pointermove", onMove); };
  }, [reduced, steps.length]);

  // reveal-on-scroll; re-runs when the plans section appears after its data loads
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { (e.target as HTMLElement).dataset.in = "true"; io.unobserve(e.target); } }),
      { threshold: 0.18, rootMargin: "0px 0px -6% 0px" },
    );
    el.querySelectorAll("[data-reveal]:not([data-in])").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [showPlans]);

  return (
    <div className="ap" ref={root}>
      {/* ── Navegação ── */}
      <header className="nav">
        <nav className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-4 px-6 md:px-10">
          <Link href="/" aria-label="ibhub"><img src={`${base}logo-ibhub-branco.png`} alt="ibhub" width={96} height={48} style={{ height: 30, width: "auto" }} /></Link>
          <div className="hidden items-center gap-8 md:flex">
            <a className="link" href="#recursos">{t("landing_nav_recursos")}</a>
            <a className="link" href="#como">{t("landing_nav_como")}</a>
            {showPlans && <a className="link" href="#planos">{t("landing_nav_planos")}</a>}
            <a className="link" href="#faq">{t("landing_nav_faq")}</a>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login" className="link" style={{ color: "var(--ivory)", textDecoration: "none", fontSize: "0.92rem", fontWeight: 500 }}>{t("landing_login_btn")}</Link>
            <Link href="/cadastro" className="btn btn-sm">{t("landing_register_btn")}</Link>
          </div>
        </nav>
      </header>

      {/* ── Hero: texto à esquerda, dois celulares com os dados de mercado à direita ── */}
      <section className="relative overflow-hidden">
        <div className="stage-light" style={{ left: "70%" }} />
        <div className="relative mx-auto grid max-w-[1240px] items-center gap-6 px-6 pb-20 pt-12 md:px-10 lg:min-h-[calc(100svh-3.5rem)] lg:grid-cols-[1fr_1.05fr] lg:gap-4 lg:pb-16 lg:pt-8">
          <div className="text-center lg:text-left">
            <h1 className="rise d1" style={{ fontSize: "clamp(2.5rem, 5.6vw, 4.6rem)", lineHeight: 1.02 }}>{t("landing_hero_title")}</h1>
            <p className="rise d2 mx-auto mt-6 max-w-[40ch] lg:mx-0" style={{ fontSize: "clamp(1.1rem, 1.8vw, 1.35rem)", lineHeight: 1.5, color: "var(--ivory-dim)" }}>{t("landing_hero_subtitle")}</p>
            <div className="rise d3 mt-9 flex flex-wrap items-center justify-center gap-x-7 gap-y-3 lg:justify-start">
              <Link href="/cadastro" className="btn">{t("landing_hero_cta_start")}</Link>
              <Link href="/login" className="more">{t("landing_hero_cta_login")} <Chevron /></Link>
            </div>
          </div>
          <div className="rise d4 relative">
            <div className="cluster">
              <div className="slot-back"><Phone shots={["screenshot-feed.jpg"]} alts={[t("landing_showcase_feed_title")]} active={0} className="pw-back" innerRef={back} /></div>
              <div className="slot-front"><Phone shots={["screenshot-mercado.jpg"]} alts={[t("landing_feat_market")]} active={0} className="pw-front" innerRef={front} /></div>
              <div className="floor" />
            </div>
          </div>
        </div>
      </section>

      {/* ── Indicadores reais do app ── */}
      <div className="ticker" aria-label={t("landing_ticker_source")}>
        <div className="ticker-track">
          {tickerItems}
          {!reduced && <div style={{ display: "contents" }} aria-hidden="true">{tickerItems}</div>}
        </div>
      </div>

      {/* ── Cena presa à rolagem ── */}
      {reduced ? (
        <section className="mx-auto grid max-w-[1000px] gap-16 px-6 py-20" style={{ background: "var(--bg-2)" }}>
          {steps.map((s) => (
            <figure key={s.img} className="grid items-center gap-8 md:grid-cols-2">
              <img src={`${base}${s.img}`} alt={s.title} width={720} height={1467} loading="lazy" style={{ borderRadius: 28, maxWidth: 320, margin: "0 auto" }} />
              <figcaption>
                <h2 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", lineHeight: 1.05 }}>{s.title}</h2>
                <p className="mt-4" style={{ color: "var(--ivory-dim)", lineHeight: 1.6, fontSize: "1.15rem" }}>{s.desc}</p>
              </figcaption>
            </figure>
          ))}
        </section>
      ) : (
        <section ref={stage} className="relative" style={{ height: `${steps.length * 100}vh`, background: "var(--bg-2)" }}>
          <div className="sticky top-14 h-[calc(100svh-3.5rem)] overflow-hidden">
            <div className="stage-light" style={{ opacity: 0.7 }} />
            <div className="relative mx-auto grid h-full max-w-[1240px] grid-cols-1 grid-rows-[52%_48%] gap-2 px-6 md:grid-cols-2 md:grid-rows-1 md:gap-10 md:px-10">
              <div className="flex items-center justify-center">
                <Phone shots={steps.map((s) => s.img)} alts={steps.map((s) => s.title)} active={idx} className="pw-stage" innerRef={stagePhone} />
              </div>
              <div className="relative h-[230px] self-start md:h-[440px] md:self-center">
                {steps.map((s, i) => (
                  <div key={s.img} className="scene-text" data-on={i === idx} aria-hidden={i !== idx}>
                    <h2 style={{ fontSize: "clamp(1.9rem, 4.2vw, 3.4rem)", lineHeight: 1.04 }}>{s.title}</h2>
                    <p className="mt-4 max-w-[34ch]" style={{ fontSize: "clamp(1rem, 1.5vw, 1.25rem)", lineHeight: 1.55, color: "var(--ivory-dim)" }}>{s.desc}</p>
                  </div>
                ))}
                <div className="ticks absolute bottom-0 left-0" aria-hidden="true">
                  {steps.map((s, i) => <i key={s.img} data-on={i === idx} />)}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Tudo em um lugar: um texto que acende ao rolar ── */}
      <section id="recursos" className="mx-auto max-w-[1100px] scroll-mt-16 px-6 py-28 md:py-40">
        <h2 data-reveal style={{ fontSize: "clamp(1rem, 1.4vw, 1.15rem)", fontWeight: 600, letterSpacing: "0.01em", color: "var(--gold)" }}>{t("landing_features_title")}</h2>
        <div ref={manifestoEl} className="manifesto mt-8" aria-label={words.join(" ")}>
          {words.map((w, i) => <span key={i} aria-hidden="true">{w}{" "}</span>)}
        </div>
      </section>

      {/* ── Como funciona ── */}
      <section id="como" className="mx-auto max-w-[1240px] scroll-mt-16 px-6 py-24 md:px-10 md:py-32">
        <h2 data-reveal style={{ fontSize: "clamp(2.2rem, 5vw, 4rem)", lineHeight: 1.03 }}>{t("landing_how_title")}</h2>
        <ol className="how mt-14 grid gap-12 md:grid-cols-4 md:gap-8">
          {[1, 2, 3, 4].map((n) => (
            <li key={n} data-reveal style={{ "--rd": `${n * 0.08}s` } as CSSProperties}>
              <span className="how-n" aria-hidden="true">{n}</span>
              <h3>{t(`landing_how_${n}_t`)}</h3>
              <p>{t(`landing_how_${n}_d`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ── Para quem é ── */}
      <section className="py-24 md:py-32" style={{ background: "var(--bg-2)" }}>
        <div className="mx-auto max-w-[1240px] px-6 md:px-10">
          <h2 data-reveal style={{ fontSize: "clamp(2.2rem, 5vw, 4rem)", lineHeight: 1.03 }}>{t("landing_who_title")}</h2>
          <div className="who mt-14">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} data-reveal>
                <h3>{t(`landing_who_${n}_t`)}</h3>
                <p>{t(`landing_who_${n}_d`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Planos (mesmos dados do /assinar; o pagamento fica lá) ── */}
      {showPlans && (
        <section id="planos" className="scroll-mt-16 px-6 py-24 md:py-32">
          <div className="mx-auto max-w-[1240px]">
            <div className="mb-12 text-center">
              <h2 data-reveal style={{ fontSize: "clamp(2.2rem, 5vw, 4rem)", lineHeight: 1.03 }}>{t("plans_invest_growth")}</h2>
              <p data-reveal className="mx-auto mt-4 max-w-[40ch]" style={{ "--rd": "0.1s", color: "var(--ivory-dim)", fontSize: "1.1rem" } as CSSProperties}>{t("plans_no_fine_print")}</p>
            </div>
            <div className="as" data-reveal>
              <div className="as-plans" data-n={paidPlans.length}>
                {[...paidPlans].sort((a, b) => a.price_cents - b.price_cents).map((plan) => {
                  const planKey = plan.name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
                  const isPopular = plan.id === "empresa" || planKey.includes("exclusive") || plan.price_cents === 37500;
                  const copy = PLAN_COPY[plan.id] ?? PLAN_COPY[planKey] ?? PLAN_COPY[PLAN_COPY_ALIASES[planKey] ?? ""] ?? null;
                  const price = formatPlanPrice(plan);
                  const highlights = planCopyInPt ? (copy?.features.filter((f) => f.included).slice(0, 4) ?? []) : [];
                  return (
                    <article key={plan.id} className={`as-card${isPopular ? " pop" : ""}`}>
                      {isPopular && <span className="as-flag">{t("landing_plans_rec")}</span>}
                      <h3 className="as-name">{plan.name}</h3>
                      {planCopyInPt && copy?.tagline && <p className="as-tagline">{copy.tagline}</p>}
                      <p className="as-credits">{(plan.ai_search_credits ?? 0) > 0 ? t("landing_plans_credits", { n: plan.ai_search_credits }) : t("landing_plans_no_credits")}</p>
                      <div className="as-price">
                        <PriceDisplay priceStr={price.main} />
                        {price.period && <div className="per">{price.period}</div>}
                      </div>
                      {highlights.length > 0 && (
                        <ul className="as-feats">
                          {highlights.map((f) => (
                            <li key={f.label}><Mark ok /><div><strong>{f.label}</strong></div></li>
                          ))}
                        </ul>
                      )}
                      <a href="/assinar#planos" className={`${isPopular ? "btn btn-ink" : "btn btn-ghost"} block`} style={{ marginTop: "auto" }}>{t("landing_plans_cta")}</a>
                    </article>
                  );
                })}
              </div>
            </div>
            <p className="mt-10 flex flex-wrap items-center justify-center gap-x-3 text-center" style={{ color: "var(--ivory-dim)" }}>
              {t("landing_plans_free")}
              <Link href="/cadastro" className="more">{t("landing_cta_full")} <Chevron /></Link>
            </p>
          </div>
        </section>
      )}

      {/* ── FAQ ── */}
      <section id="faq" className="scroll-mt-16 py-28" style={{ background: "var(--bg-2)" }}>
        <div className="mx-auto grid max-w-[1100px] gap-12 px-6 lg:grid-cols-[0.8fr_1.2fr]">
          <h2 data-reveal style={{ fontSize: "clamp(2.2rem, 4.6vw, 3.6rem)", lineHeight: 1.04 }}>{t("landing_faq_title")}</h2>
          <div data-reveal>
            {faqs.map((f) => (
              <details key={f.q} className="faq">
                <summary><span>{f.q}</span><span className="plus" aria-hidden="true" /></summary>
                <p className="ans">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Fechamento: o celular vira de frente ── */}
      <section ref={closing} className="relative overflow-hidden">
        <div className="stage-light" style={{ top: "auto", bottom: 0, transform: "translateX(-50%) scaleY(-1)", opacity: 0.8 }} />
        <div className="relative mx-auto grid max-w-[1240px] items-center gap-10 px-6 py-24 md:px-10 lg:grid-cols-2 lg:py-32">
          <div className="text-center lg:text-left">
            <h2 data-reveal style={{ fontSize: "clamp(2.4rem, 5.6vw, 4.6rem)", lineHeight: 1.02 }}>{t("landing_cta_title")}</h2>
            <p data-reveal className="mx-auto mt-6 max-w-[40ch] lg:mx-0" style={{ "--rd": "0.1s", fontSize: "1.25rem", lineHeight: 1.5, color: "var(--ivory-dim)" } as CSSProperties}>{t("landing_cta_subtitle")}</p>
            <div data-reveal className="mt-10" style={{ "--rd": "0.2s" } as CSSProperties}>
              <Link href="/cadastro" className="btn btn-xl">{t("landing_cta_full")}</Link>
            </div>
            <div data-reveal className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start" style={{ "--rd": "0.3s" } as CSSProperties}>
              {STORES.map((s) => (
                <a key={s.key} className="store" href={s.href} target="_blank" rel="noopener noreferrer">
                  {s.icon}
                  <span><small>{t(s.labelKey)}</small><strong>{s.name}</strong></span>
                </a>
              ))}
            </div>
          </div>
          <div className="cluster" style={{ height: "auto", ["--pwc" as string]: "clamp(190px, 22vw, 290px)" } as CSSProperties}>
            <Phone shots={["screenshot-login.jpg"]} alts={["ibhub"]} active={0} className="pw-front" innerRef={closePhone} />
          </div>
        </div>
      </section>

      {/* ── Rodapé ── */}
      <footer style={{ background: "var(--bg-3)", borderTop: "1px solid var(--line)" }}>
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-5 px-6 py-8 md:px-10">
          <div className="flex flex-wrap items-center gap-5">
            <img src={`${base}logo-ibhub-branco.png`} alt="ibhub" width={96} height={48} style={{ height: 26, width: "auto" }} />
            <span style={{ fontSize: "0.85rem", color: "var(--ivory-dim)" }}>{t("landing_footer_rights")}</span>
          </div>
          <div className="flex gap-6">
            <Link href="/termos-de-uso" className="link" style={{ color: "var(--ivory-dim)", textDecoration: "none", fontSize: "0.88rem" }}>{t("landing_footer_terms")}</Link>
            <Link href="/politica-de-privacidade" className="link" style={{ color: "var(--ivory-dim)", textDecoration: "none", fontSize: "0.88rem" }}>{t("landing_footer_privacy")}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
