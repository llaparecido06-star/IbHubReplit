import React from "react";
import { Switch, Route, Redirect, Router as WouterRouter, useLocation, useParams } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { PermissionsProvider } from "@/context/PermissionsContext";
import { MarketFeedBadgeProvider } from "@/context/MarketFeedBadgeContext";
import LandingPage from "@/pages/LandingPage";
import LoginPage from "@/pages/LoginPage";
import CadastroPage from "@/pages/CadastroPage";
import RecuperarSenhaPage from "@/pages/RecuperarSenhaPage";
import RedefinirSenhaPage from "@/pages/RedefinirSenhaPage";
import AuthCallbackPage from "@/pages/AuthCallbackPage";
import AppFeedPage from "@/pages/AppFeedPage";
import OportunidadesPage from "@/pages/app/OportunidadesPage";
import OportunidadeDetalhe from "@/pages/app/OportunidadeDetalhe";
import AdegaPage from "@/pages/app/AdegaPage";
import MercadoPage from "@/pages/app/MercadoPage";
import { MercadoIAPage } from "@/pages/app/MercadoIAPage";
import MensagensPage from "@/pages/app/MensagensPage";
import GruposPage from "@/pages/app/GruposPage";
import GrupoChatPage from "@/pages/app/GrupoChatPage";
import GrupoConfiguracoesPage from "@/pages/app/GrupoConfiguracoesPage";
import ItensSalvosPage from "@/pages/app/ItensSalvosPage";
import MeuPerfilPage from "@/pages/app/MeuPerfilPage";
import PerfilUsuarioPage from "@/pages/app/PerfilUsuarioPage";
import EmpresaPage from "@/pages/app/EmpresaPage";
import EventoDetalhe from "@/pages/app/EventoDetalhe";
import NotificacoesPage from "@/pages/app/NotificacoesPage";
import BuscaPage from "@/pages/app/BuscaPage";
import ArticlesPage from "@/pages/app/ArticlesPage";
import ArticleDetailPage from "@/pages/app/ArticleDetailPage";
import ArticleComposerPage from "@/pages/app/ArticleComposerPage";
import MyArticlesPage from "@/pages/app/MyArticlesPage";
import WineHubPage from "@/pages/app/WineHubPage";
import WineDetailPage from "@/pages/app/WineDetailPage";
import ConexoesPage from "@/pages/app/ConexoesPage";
import PostDetalhePage from "@/pages/app/PostDetalhePage";
import CertificacoesPage from "@/pages/app/CertificacoesPage";
import UsuariosBloqueadosPage from "@/pages/app/UsuariosBloqueadosPage";
import AnalyticsPage from "@/pages/app/AnalyticsPage";
import ReferralPage from "@/pages/app/ReferralPage";
import ReferralDashboard from "@/pages/app/ReferralDashboard";
import GerenciarEmpresaPage from "@/pages/app/GerenciarEmpresaPage";
import CriarEmpresaPage from "@/pages/app/CriarEmpresaPage";
import EmpresaAdminPage from "@/pages/app/EmpresaAdminPage";
import MeusEventosPage from "@/pages/app/MeusEventosPage";
import MinhasEmpresasPage from "@/pages/app/MinhasEmpresasPage";
import EventosPage from "@/pages/app/EventosPage";
import SettingsPage from "@/pages/app/SettingsPage";
import NotificationSettingsPage from "@/pages/app/NotificationSettingsPage";
import PrivacySegurancaPage from "@/pages/app/PrivacySegurancaPage";
import ReportarBugPage from "@/pages/app/ReportarBugPage";
import ContatoPage from "@/pages/app/ContatoPage";
import MeusReportsPage from "@/pages/app/MeusReportsPage";
import AdminDashboard from "@/pages/admin/AdminDashboard";
import AdminLogs from "@/pages/admin/AdminLogs";
import AdminModeracao from "@/pages/admin/AdminModeracao";
import AdminPublicacoes from "@/pages/admin/AdminPublicacoes";
import AdminMomentos from "@/pages/admin/AdminMomentos";
import AdminEventos from "@/pages/admin/AdminEventos";
import AdminMarketplace from "@/pages/admin/AdminMarketplace";
import AdminSlidesMercado from "@/pages/admin/AdminSlidesMercado";
import AdminCRM from "@/pages/admin/AdminCRM";
import AdminIndicacoes from "@/pages/admin/AdminIndicacoes";
import AdminFinanceiro from "@/pages/admin/AdminFinanceiro";
import AdminPlanBuilder from "@/pages/admin/AdminPlanBuilder";
import AdminComunicacao from "@/pages/admin/AdminComunicacao";
import AdminAdmins from "@/pages/admin/AdminAdmins";
import AdminConfiguracoes from "@/pages/admin/AdminConfiguracoes";
import AdminMarketAi from "@/pages/admin/AdminMarketAi";
import AdminEmpresasFeed from "@/pages/admin/AdminEmpresasFeed";
import AdminArticlesAccessPage from "@/pages/admin/AdminArticlesAccessPage";
import AdminArticlesPage from "@/pages/admin/AdminArticlesPage";
import AdminBadges from "@/pages/admin/AdminBadges";
import AdminEmpresasCRM from "@/pages/admin/AdminEmpresasCRM";
import CorporateInvitationsPage from "@/pages/CorporateInvitationsPage";
import AdminCorporateContracts from "@/pages/admin/AdminCorporateContracts";
import { canReadCorporateContracts } from "@/services/corporateAccess";
import AdminEventRegistrations from "@/pages/admin/AdminEventRegistrations";
import AdminCreditsMercado from "@/pages/admin/AdminCreditsMercado";
import WineImportPage from "@/pages/admin/WineImportPage";
import AssinarPage from "@/pages/AssinarPage";
import LancamentoPage from "@/pages/LancamentoPage";
import AssinarComunidadePage from "@/pages/AssinarComunidadePage";
import AssinarSucessoPage from "@/pages/AssinarSucessoPage";
import AssinarCanceladoPage from "@/pages/AssinarCanceladoPage";
import MinhaContaPage from "@/pages/MinhaContaPage";
import PoliticaPrivacidadePage from "@/pages/PoliticaPrivacidadePage";
import TermosUsoPage from "@/pages/TermosUsoPage";
import ExcluirContaPage from "@/pages/ExcluirContaPage";
import NotFound from "@/pages/not-found";
import GrupoRedirect from "@/pages/GrupoRedirect";
import PublicProfilePage from "@/pages/PublicProfilePage";
import PublicPostPage from "@/pages/PublicPostPage";
import PublicMercadoPage from "@/pages/PublicMercadoPage";
import SocialCompletePage from "@/pages/SocialCompletePage";
import { AdminShell } from "@/components/layout/AdminShell";
import { FeatureFlagsProvider, useFeatureFlags } from "@/context/FeatureFlagsContext";
import { AdminAccessProvider, useAdminAccess } from "@/context/AdminAccessContext";
import MaintenancePage from "@/pages/MaintenancePage";
import { supabase } from "@/lib/supabase";
import { useEffect } from "react";
import { captureUtm } from "@/lib/utm";
import AdminCampanhas from "@/pages/admin/AdminCampanhas";
import AdminIAFeedback from "@/pages/admin/AdminIAFeedback";
import AdminEnterpriseLeads from "@/pages/admin/AdminEnterpriseLeads";
import AdminMarketAiAudit from "@/pages/admin/AdminMarketAiAudit";
import AdminRetailCoverage from "@/pages/admin/AdminRetailCoverage";
import AdminPageViews from "@/pages/admin/AdminPageViews";
import { trackPageView } from "@/lib/analytics";

const queryClient = new QueryClient();

function LoadingScreen() {
  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#0d1b2a", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{
        width: 40, height: 40,
        border: "3px solid rgba(201,168,76,0.3)", borderTopColor: "#c9a84c",
        borderRadius: "50%", animation: "spin 1s linear infinite",
      }} />
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// A página da Comunidade Exclusiva está desativada por enquanto: o endereço redireciona para a página inicial.
// Para reativar, mude para true.
const COMUNIDADE_EXCLUSIVA_ATIVA = false;

function PrivateRoute({ component: Component }: { component: React.ComponentType }) {
  const { session, loading, profileChecked, mustChangePassword, needsProfileCompletion } = useAuth();
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      setLocation("/login");
    } else if (mustChangePassword && location !== "/redefinir-senha") {
      setLocation("/redefinir-senha");
    } else if (needsProfileCompletion && location !== "/completar-perfil") {
      setLocation("/completar-perfil");
    }
  }, [loading, session, profileChecked, mustChangePassword, needsProfileCompletion, location, setLocation]);

  // Show loading while: global loading OR session exists but profile hasn't been checked yet.
  // The second condition prevents a flash of app content for new OAuth users between SIGNED_IN
  // and the first fetchProfile resolution (window where needsProfileCompletion is falsely false).
  if (loading || (!!session && !profileChecked)) return <LoadingScreen />;
  if (!session) return null;
  if (mustChangePassword) return null;
  if (needsProfileCompletion) return null;

  return <Component />;
}

function AdminRoute({ component: Component }: { component: React.ComponentType }) {
  const { session, profile, loading } = useAuth();
  const { isLoading: accessLoading, is_super_admin, hasPermission, permissions } = useAdminAccess();
  const [location, setLocation] = useLocation();
  const corporateAllowed = canReadCorporateContracts({ is_super_admin, permissions });

  useEffect(() => {
    if (loading || accessLoading) return;
    if (!session) {
      setLocation("/login");
    } else if (profile) {
      const isGlobalAdmin = profile.is_admin || is_super_admin;
      const requiredPermission = ADMIN_ROUTE_PERMISSIONS[location.split("?")[0]];
      if (!isGlobalAdmin && (!requiredPermission || !hasPermission(requiredPermission)
        || location.split("?")[0] === "/admin/contratos-corporativos" && !corporateAllowed)) {
        const firstAllowed = ADMIN_NAV_ROUTES.find(route => hasPermission(route.permission)
          && (route.path !== "/admin/contratos-corporativos" || corporateAllowed))?.path ?? "/app";
        setLocation(firstAllowed, { replace: true });
      }
    }
  }, [loading, accessLoading, session, profile, is_super_admin, hasPermission, location, setLocation, corporateAllowed]);

  if (loading || accessLoading) return <LoadingScreen />;
  if (!session) return null;
  if (!profile) return <LoadingScreen />;

  const isGlobalAdmin = profile.is_admin || is_super_admin;
  const requiredPermission = ADMIN_ROUTE_PERMISSIONS[location.split("?")[0]];
  if (!isGlobalAdmin && (!requiredPermission || !hasPermission(requiredPermission)
    || location.split("?")[0] === "/admin/contratos-corporativos" && !corporateAllowed)) return null;

  return <Component />;
}

function PublicOnlyRoute({ component: Component, showWhileLoading = false }: { component: React.ComponentType; showWhileLoading?: boolean }) {
  const { session, loading } = useAuth();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && session) {
      setLocation("/app");
    }
  }, [loading, session, setLocation]);

  if (loading) return showWhileLoading ? <Component /> : null;
  if (session) return null;

  return <Component />;
}

function AdminNotFound() {
  return (
    <AdminShell>
      <div style={{ textAlign: "center", padding: "80px 24px" }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>😕</div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0d1b2a", margin: "0 0 8px" }}>Página não encontrada</h2>
        <p style={{ fontSize: 14, color: "#8a93a2" }}>Esta seção do admin não existe.</p>
      </div>
    </AdminShell>
  );
}

// Admin sub-routes — uses direct location comparison to avoid wouter Switch quirks
const ADMIN_SUB_ROUTES: Record<string, React.ComponentType> = {
  "/admin/logs":                  AdminLogs,
  "/admin/momentos":              AdminMomentos,
  "/admin/eventos":               AdminEventos,
  "/admin/marketplace":           AdminMarketplace,
  "/admin/slides-mercado":        AdminSlidesMercado,
  // Legacy URL intentionally lands on the consolidated presentation workflow.
  "/admin/presentation-slides":   AdminSlidesMercado,
  "/admin/publicacoes":           AdminPublicacoes,
  "/admin/moderacao":             AdminModeracao,
  "/admin/crm":                   AdminCRM,
  "/admin/indicacoes":            AdminIndicacoes,
  "/admin/financeiro":            AdminFinanceiro,
  "/admin/plan-builder":          AdminPlanBuilder,
  "/admin/comunicacao":           AdminComunicacao,
  "/admin/admins":                AdminAdmins,
  "/admin/configuracoes":         AdminConfiguracoes,
  "/admin/ia-mercado":            AdminMarketAi,
  "/admin/ia-auditoria":          AdminMarketAiAudit,
  "/admin/retail-cobertura":      AdminRetailCoverage,
  "/admin/empresas-feed":         AdminEmpresasFeed,
  "/admin/artigos-acesso":        AdminArticlesAccessPage,
  "/admin/artigos":               AdminArticlesPage,
  "/admin/badges":                AdminBadges,
  "/admin/empresas-crm":          AdminEmpresasCRM,
  "/admin/contratos-corporativos": AdminCorporateContracts,
  "/admin/inscricoes-evento":     AdminEventRegistrations,
  "/admin/creditos-mercado":      AdminCreditsMercado,
  "/admin/wine-import":           WineImportPage,
  "/admin/campanhas":             AdminCampanhas,
  "/admin/analytics-pages":       AdminPageViews,
  "/admin/ia-feedback":           AdminIAFeedback,
  "/admin/interesses-empresarial": AdminEnterpriseLeads,
};

const ADMIN_NAV_ROUTES = [
  { path: "/admin", permission: "admin.dashboard" },
  { path: "/admin/logs", permission: "admin.logs" },
  { path: "/admin/momentos", permission: "admin.momentos" },
  { path: "/admin/eventos", permission: "admin.eventos" },
  { path: "/admin/marketplace", permission: "admin.marketplace" },
  { path: "/admin/wine-import", permission: "admin.wine_import" },
  { path: "/admin/slides-mercado", permission: "admin.market" },
  { path: "/admin/creditos-mercado", permission: "admin.market_ai_credits" },
  { path: "/admin/ia-mercado", permission: "admin.market_ai" },
  { path: "/admin/ia-auditoria", permission: "admin.market_ai_audit" },
  { path: "/admin/retail-cobertura", permission: "admin.market_ai_audit" },
  { path: "/admin/ia-feedback", permission: "admin.market_ai_feedback" },
  { path: "/admin/empresas-feed", permission: "admin.companies_feed" },
  { path: "/admin/artigos", permission: "admin.articles" },
  { path: "/admin/artigos-acesso", permission: "admin.articles" },
  { path: "/admin/presentation-slides", permission: "admin.presentation_slides" },
  { path: "/admin/publicacoes", permission: "admin.publications" },
  { path: "/admin/moderacao", permission: "admin.moderation" },
  { path: "/admin/campanhas", permission: "admin.campaigns" },
  { path: "/admin/analytics-pages", permission: "admin.campaigns" },
  { path: "/admin/crm", permission: "admin.crm_users" },
  { path: "/admin/inscricoes-evento", permission: "admin.event_registrations" },
  { path: "/admin/empresas-crm", permission: "admin.crm_companies" },
  { path: "/admin/contratos-corporativos", permission: "admin.crm_companies" },
  { path: "/admin/badges", permission: "admin.badges" },
  { path: "/admin/indicacoes", permission: "admin.referrals" },
  { path: "/admin/financeiro", permission: "finance.read" },
  { path: "/admin/plan-builder", permission: "admin.plan_builder" },
  { path: "/admin/interesses-empresarial", permission: "admin.enterprise_leads" },
  { path: "/admin/comunicacao", permission: "admin.communication" },
  { path: "/admin/configuracoes", permission: "admin.settings" },
] as const;
const ADMIN_ROUTE_PERMISSIONS: Record<string, string> = Object.fromEntries(
  ADMIN_NAV_ROUTES.map(route => [route.path, route.permission]),
);

function AdminSubRouter() {
  const [location] = useLocation();
  const path = location.split("?")[0];
  const Component = ADMIN_SUB_ROUTES[path] ?? AdminNotFound;
  return <AdminRoute component={Component} />;
}

function EventRedirect() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  React.useEffect(() => { setLocation(`/app/eventos/${id}`, { replace: true }); }, [id, setLocation]);
  return null;
}

function RankingVinhoRedirect() {
  const [, setLocation] = useLocation();
  React.useEffect(() => { setLocation("/app/vinhos", { replace: true }); }, [setLocation]);
  return null;
}

function MaintenanceGuard({ children }: { children: React.ReactNode }) {
  const { isEnabled, isLoading } = useFeatureFlags();
  const { profile, loading, session } = useAuth();
  const [location] = useLocation();
  const manutencao = isEnabled("manutencao");

  // Auth paths that must remain reachable during maintenance so admins can sign in
  const isAuthPath = location === "/login" || location === "/cadastro" ||
    location === "/recuperar-senha" || location === "/redefinir-senha" ||
    location === "/auth/callback" || location.startsWith("/u/") || location.startsWith("/p/");

  useEffect(() => {
    if (loading || isLoading) return;
    if (!manutencao) return;
    if (!session) return;
    if (profile?.is_admin) return;
    // Non-admin authenticated user: sign out, they'll see MaintenancePage next render
    supabase.auth.signOut();
  }, [manutencao, isLoading, loading, session, profile?.is_admin]);

  if (loading || isLoading) return <LoadingScreen />;
  // Auth routes pass through regardless of maintenance (admin login path must work).
  // All other routes: block everyone except admins when maintenance is on.
  if (manutencao && !profile?.is_admin && !isAuthPath) {
    return <MaintenancePage />;
  }
  return <>{children}</>;
}

function Router() {
  const [location] = useLocation();

  // Capture UTM params on app boot so campaign attribution is available at
  // sign-up time even if the user navigates away from the landing URL first.
  useEffect(() => { captureUtm(); }, []);
  useEffect(() => { trackPageView(location); }, [location]);

  return (
    <MaintenanceGuard>
    <Switch>
      <Route path="/">
        <PublicOnlyRoute component={LandingPage} showWhileLoading />
      </Route>
      <Route path="/login">
        <PublicOnlyRoute component={LoginPage} />
      </Route>
      <Route path="/cadastro">
        <PublicOnlyRoute component={CadastroPage} />
      </Route>
      <Route path="/recuperar-senha">
        <PublicOnlyRoute component={RecuperarSenhaPage} />
      </Route>
      <Route path="/redefinir-senha" component={RedefinirSenhaPage} />
      <Route path="/auth/callback" component={AuthCallbackPage} />
      <Route path="/completar-perfil" component={SocialCompletePage} />

      {/* App routes */}
      <Route path="/app/eventos/:id">
        <PrivateRoute component={EventoDetalhe} />
      </Route>
      {/* Literal sub-paths must come before :id wildcard */}
      <Route path="/app/oportunidades/vagas">
        <PrivateRoute component={OportunidadesPage} />
      </Route>
      <Route path="/app/oportunidades/eventos">
        <PrivateRoute component={OportunidadesPage} />
      </Route>
      <Route path="/app/oportunidades/:id">
        <PrivateRoute component={OportunidadeDetalhe} />
      </Route>
      <Route path="/app/oportunidades">
        <PrivateRoute component={OportunidadesPage} />
      </Route>
      <Route path="/app/adega">
        <PrivateRoute component={AdegaPage} />
      </Route>
      <Route path="/app/mercado">
        <PrivateRoute component={MercadoPage} />
      </Route>
      <Route path="/app/mercado-ia">
        <MercadoIAPage />
      </Route>
      <Route path="/app/mensagens">
        <PrivateRoute component={MensagensPage} />
      </Route>
      <Route path="/app/grupos/:id/configuracoes">
        <PrivateRoute component={GrupoConfiguracoesPage} />
      </Route>
      <Route path="/app/grupos/:id">
        <PrivateRoute component={GrupoChatPage} />
      </Route>
      <Route path="/app/grupos">
        <PrivateRoute component={GruposPage} />
      </Route>
      <Route path="/app/notificacoes">
        <PrivateRoute component={NotificacoesPage} />
      </Route>
      <Route path="/app/busca">
        <PrivateRoute component={BuscaPage} />
      </Route>
      {/* Articles — literal/nested paths must precede the :slug wildcard */}
      <Route path="/app/artigos/novo">
        <PrivateRoute component={ArticleComposerPage} />
      </Route>
      <Route path="/app/artigos/meus">
        <PrivateRoute component={MyArticlesPage} />
      </Route>
      <Route path="/app/artigos/:slug/editar">
        <PrivateRoute component={ArticleComposerPage} />
      </Route>
      <Route path="/app/artigos/:slug">
        <ArticleDetailPage />
      </Route>
      {/* Share link landing: /artigo/:slug → renders article (same page, canonical SPA path) */}
      <Route path="/artigo/:slug">
        <ArticleDetailPage />
      </Route>
      <Route path="/app/artigos">
        <PrivateRoute component={ArticlesPage} />
      </Route>
      <Route path="/app/ranking-vinho">
        <RankingVinhoRedirect />
      </Route>
      <Route path="/app/vinhos/:id">
        <PrivateRoute component={WineDetailPage} />
      </Route>
      <Route path="/app/vinhos">
        <PrivateRoute component={WineHubPage} />
      </Route>
      <Route path="/app/conexoes">
        <PrivateRoute component={ConexoesPage} />
      </Route>
      <Route path="/app/posts/:id">
        <PrivateRoute component={PostDetalhePage} />
      </Route>
      <Route path="/app/certificacoes">
        <PrivateRoute component={CertificacoesPage} />
      </Route>
      <Route path="/app/bloqueados">
        <PrivateRoute component={UsuariosBloqueadosPage} />
      </Route>
      <Route path="/app/analytics">
        <PrivateRoute component={AnalyticsPage} />
      </Route>
      <Route path="/app/indicacoes">
        <PrivateRoute component={ReferralPage} />
      </Route>
      <Route path="/app/meu-painel-representante">
        <PrivateRoute component={ReferralDashboard} />
      </Route>
      <Route path="/app/criar-empresa">
        <PrivateRoute component={CriarEmpresaPage} />
      </Route>
      <Route path="/app/empresa/:id/editar">
        <PrivateRoute component={GerenciarEmpresaPage} />
      </Route>
      <Route path="/app/empresa/:id/admin">
        <PrivateRoute component={EmpresaAdminPage} />
      </Route>
      <Route path="/app/meus-eventos">
        <PrivateRoute component={MeusEventosPage} />
      </Route>
      <Route path="/app/minhas-empresas">
        <PrivateRoute component={MinhasEmpresasPage} />
      </Route>
      <Route path="/app/eventos">
        <PrivateRoute component={EventosPage} />
      </Route>
      <Route path="/app/configuracoes/notificacoes">
        <PrivateRoute component={NotificationSettingsPage} />
      </Route>
      <Route path="/app/configuracoes/privacidade">
        <PrivateRoute component={PrivacySegurancaPage} />
      </Route>
      <Route path="/app/configuracoes/reportar-bug">
        <PrivateRoute component={ReportarBugPage} />
      </Route>
      <Route path="/app/configuracoes/contato">
        <PrivateRoute component={ContatoPage} />
      </Route>
      <Route path="/app/configuracoes/denuncias">
        <PrivateRoute component={MeusReportsPage} />
      </Route>
      <Route path="/app/configuracoes">
        <PrivateRoute component={SettingsPage} />
      </Route>
      <Route path="/app/salvos">
        <PrivateRoute component={ItensSalvosPage} />
      </Route>
      <Route path="/app/perfil">
        <PrivateRoute component={MeuPerfilPage} />
      </Route>
      <Route path="/app/usuario/:id">
        <PrivateRoute component={PerfilUsuarioPage} />
      </Route>
      <Route path="/app/empresa/:id">
        <PrivateRoute component={EmpresaPage} />
      </Route>
      <Route path="/app">
        <PrivateRoute component={AppFeedPage} />
      </Route>

      {/* Public pages — no auth required */}
      <Route path="/grupo/:id" component={GrupoRedirect} />
      <Route path="/u/:id" component={PublicProfilePage} />
      <Route path="/p/:id" component={PublicPostPage} />
      {/* Canonical post share URL: /post/:id (mirrors mobile share helper). */}
      <Route path="/post/:id" component={PublicPostPage} />
      {/* Public market teaser — visible without login */}
      <Route path="/mercado" component={PublicMercadoPage} />
      {/* Event share URL: /event/:id — redirects to the authenticated event detail page. */}
      <Route path="/event/:id" component={EventRedirect} />
      <Route path="/politica-de-privacidade" component={PoliticaPrivacidadePage} />
      <Route path="/termos-de-uso" component={TermosUsoPage} />
      <Route path="/excluir-conta" component={ExcluirContaPage} />

      {/* Subscription & account */}
      <Route path="/assinar/sucesso" component={AssinarSucessoPage} />
      <Route path="/assinar/cancelado" component={AssinarCanceladoPage} />
      <Route path="/lancamento" component={LancamentoPage} />
      <Route path="/assinar">
        <AssinarPage />
      </Route>
      <Route path="/comunidade-exclusiva">
        {COMUNIDADE_EXCLUSIVA_ATIVA ? <PrivateRoute component={AssinarComunidadePage} /> : <Redirect to="/" />}
      </Route>
      <Route path="/convites-corporativos">
        <PrivateRoute component={CorporateInvitationsPage} />
      </Route>
      <Route path="/minha-conta">
        <PrivateRoute component={MinhaContaPage} />
      </Route>

      {/* Admin routes — AdminSubRouter uses direct location matching for reliability */}
      <Route path="/admin">
        <AdminRoute component={AdminDashboard} />
      </Route>
      <Route path="/admin/:rest*">
        <AdminSubRouter />
      </Route>

      <Route component={NotFound} />
    </Switch>
    </MaintenanceGuard>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FeatureFlagsProvider>
          <PermissionsProvider>
            <MarketFeedBadgeProvider>
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                <AdminAccessProvider>
                  <Router />
                </AdminAccessProvider>
              </WouterRouter>
            </MarketFeedBadgeProvider>
          </PermissionsProvider>
        </FeatureFlagsProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
