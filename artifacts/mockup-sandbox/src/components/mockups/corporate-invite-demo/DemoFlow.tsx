import { useEffect, useState } from "react";
import "./_group.css";
import { Bell, BriefcaseBusiness, Check, Heart, Home, MessageCircle, MoreHorizontal, Search, ShieldCheck, Users } from "lucide-react";
import { CorporateInvitationBanner } from "./_shared/CorporateInvitationBanner";
import CorporateInvitationsPage from "./_shared/CorporateInvitationsPage";
import { SuggestionsPanel } from "./_shared/SuggestionsPanel";
import { Avatar, DemoRuntimeProvider, resetDemoMemory, useAuth, useLocation, type SuggestedProfile } from "./_shared/DemoRuntime";

const suggestions: SuggestedProfile[] = [
  {
    id: "demo-profile-vinicultura",
    full_name: "Produtores da Serra",
    headline: "Viticultura · Vale dos Vinhedos",
    is_company: true,
    company_match: true,
    match_score: 2,
  },
  {
    id: "demo-profile-enologia",
    full_name: "Equipe de Enologia",
    headline: "Enologia · Vinhos de altitude",
    match_score: 1,
  },
];

function StepProgress({ step, complete = false }: { step: number; complete?: boolean }) {
  const labels = ["Banner", "Convite", "Confirmar"];
  return (
    <section className="demo-progress" aria-label="Etapas da demonstração">
      <div className="demo-progress-head">
        <span className="demo-progress-title">Percorra o fluxo de convite</span>
        <span className="demo-progress-caption">A demonstração não altera sua conta</span>
      </div>
      <div className="demo-steps">
        {labels.map((label, index) => {
          const number = index + 1;
          const done = complete || number < step;
          return (
            <div className={`demo-step${number === step && !complete ? " is-current" : ""}${done ? " is-done" : ""}`} key={label}>
              <span className="demo-step-number">{done ? <Check size={12} /> : number}</span>
              <span>{label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Notice({ invitation = false }: { invitation?: boolean }) {
  return (
    <div className="demo-notice" role="note">
      <ShieldCheck size={15} />
      <span>DEMONSTRAÇÃO — nenhuma alteração real</span>
      <small>{invitation ? "Confirmação simulada somente nesta tela" : "Sem convites enviados, emails ou chamadas externas"}</small>
    </div>
  );
}

function Navigation({ invitation }: { invitation: boolean }) {
  const [, setLocation] = useLocation();
  return (
    <nav className="demo-sidebar" aria-label="Navegação principal">
      <button className={`demo-nav-item${!invitation ? " is-active" : ""}`} onClick={() => setLocation("/app")}><Home size={17} /> Início</button>
      <button className="demo-nav-item" onClick={() => setLocation("/app")}><BriefcaseBusiness size={17} /> Oportunidades</button>
      <button className="demo-nav-item" onClick={() => setLocation("/app")}><Users size={17} /> Minha rede</button>
      <div className="demo-sidebar-caption">Minha conta</div>
      <button className="demo-nav-item" onClick={() => setLocation("/app")}><ShieldCheck size={17} /> Seu perfil</button>
      <div className="demo-sidebar-foot">Conectando pessoas e negócios do mercado do vinho.</div>
    </nav>
  );
}

function FeedPost() {
  return (
    <>
      <div className="demo-composer">
        <Avatar name="Seu perfil" size={38} />
        <div className="demo-composer-input">Compartilhe algo com sua rede</div>
        <MoreHorizontal size={18} color="#7d8990" />
      </div>
      <article className="demo-feed-post">
        <div className="demo-post-meta">
          <Avatar name="Adega do Horizonte" size={38} />
          <div>
            <div className="demo-post-name">Adega do Horizonte</div>
            <div className="demo-post-sub">Produtor de vinhos · há 2 h</div>
          </div>
          <MoreHorizontal size={18} color="#89939a" style={{ marginLeft: "auto" }} />
        </div>
        <p className="demo-post-copy">
          A nova colheita começa no campo. Um brinde às parcerias que aproximam quem cultiva, produz e compartilha o vinho.
        </p>
        <div className="demo-post-image" role="img" aria-label="Paisagem ilustrativa de vinhedo em tons suaves">
          <div className="demo-post-image-label">
            <strong>Terra, tempo e encontro.</strong>
            <span>Notas do vinhedo · Edição de outono</span>
          </div>
        </div>
        <div className="demo-post-actions">
          <span><Heart size={13} /> Curtir</span>
          <span><MessageCircle size={13} /> Comentar</span>
          <span><BriefcaseBusiness size={13} /> Compartilhar</span>
        </div>
      </article>
    </>
  );
}

function ProfileCard() {
  return (
    <section className="demo-profile-card">
      <div className="demo-profile-cover" />
      <div className="demo-profile-summary">
        <Avatar name="Seu perfil" size={49} />
        <span className="demo-button">Ver perfil</span>
      </div>
      <div className="demo-profile-title">Seu perfil</div>
      <div className="demo-profile-sub">Profissional do mercado do vinho<br />Sua rede começa aqui</div>
    </section>
  );
}

function InvitationPage({ onRestart }: { onRestart: () => void }) {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    const markAccepted = () => setAccepted(true);
    window.addEventListener("demo-invitation-accepted", markAccepted);
    return () => window.removeEventListener("demo-invitation-accepted", markAccepted);
  }, []);

  return (
    <div>
      <Notice invitation />
      <StepProgress step={accepted ? 3 : 2} complete={accepted} />
      <div className="demo-invite-context">
        Este exemplo usa um contrato ativo. Com contrato em rascunho, confirmar registra apenas a reserva da licença — sem ativar benefícios.
      </div>
      <CorporateInvitationsPage />
      {accepted && (
        <div className="demo-success-actions" aria-label="Ações após a confirmação demonstrativa">
          <button className="demo-button" type="button" onClick={() => window.dispatchEvent(new Event("demo-return-to-feed"))}>Voltar ao feed</button>
          <button className="demo-button demo-button-primary" type="button" onClick={onRestart}>Reiniciar demonstração</button>
        </div>
      )}
    </div>
  );
}

function DemoScreen() {
  const [location, setLocation] = useLocation();
  const { user } = useAuth();
  const [accepted, setAccepted] = useState(false);
  const invitationRoute = location === "/convites-corporativos";

  useEffect(() => {
    const returnToFeed = () => setLocation("/app");
    window.addEventListener("demo-return-to-feed", returnToFeed);
    return () => window.removeEventListener("demo-return-to-feed", returnToFeed);
  }, [setLocation]);

  const restart = () => {
    resetDemoMemory();
    setAccepted(false);
    setLocation("/app");
  };

  useEffect(() => {
    const markAccepted = () => setAccepted(true);
    window.addEventListener("demo-invitation-accepted", markAccepted);
    return () => window.removeEventListener("demo-invitation-accepted", markAccepted);
  }, []);

  return (
    <div className="corporate-demo">
      <header className="demo-topbar">
        <div className="demo-topbar-inner">
          <div className="demo-wordmark" aria-label="ibhub">
            <span className="demo-brand-mark">i</span><span>ibhub</span>
          </div>
          <div className="demo-search"><Search size={15} /> Buscar no ibhub</div>
          <div className="demo-top-actions">
            <span className="demo-top-icon"><Bell size={18} /></span>
            <span className="demo-profile-pill">Seu perfil</span>
          </div>
        </div>
      </header>
      <div className="demo-layout">
        <Navigation invitation={invitationRoute} />
        <main className="demo-content">
          {invitationRoute ? (
            <InvitationPage onRestart={restart} />
          ) : (
            <>
              <Notice />
              <div className="demo-main-grid">
                <section className="demo-feed-column" aria-label="Feed de demonstração">
                  <StepProgress step={accepted ? 3 : 1} complete={accepted} />
                  {accepted && (
                    <div className="demo-invite-context">
                      Convite confirmado nesta demonstração. A licença fica disponível porque o contrato está ativo.
                      <button className="demo-button" type="button" onClick={restart} style={{ marginLeft: 10 }}>Reiniciar demonstração</button>
                    </div>
                  )}
                  <FeedPost />
                </section>
                <aside className="demo-rail" aria-label="Perfil e sugestões">
                  <ProfileCard />
                  <SuggestionsPanel suggestions={suggestions} onConnect={() => undefined} />
                  <CorporateInvitationBanner userId={user?.id} />
                </aside>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function DemoFlow() {
  return <DemoRuntimeProvider><DemoScreen /></DemoRuntimeProvider>;
}
