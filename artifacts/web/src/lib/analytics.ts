import { getCachedSession } from "@/lib/supabase";

export interface PageViewPayload {
  path: string;
  platform: "web";
  sessionId: string;
  appVersion?: string;
}

const sessionMonth = new Date().toISOString().slice(0, 7);
const SESSION_ID_KEY = `ibhub_analytics_session_id_${sessionMonth}`;

/** Remove URL state which must never be sent as free-form analytics data. */
export function cleanPath(value: string): string {
  const path = (value || "/").split(/[?#]/, 1)[0] || "/";
  return path.startsWith("/") ? path : `/${path}`;
}

const LITERAL_DYNAMIC_CHILDREN = new Set([
  "novo", "meus", "editar", "configuracoes", "admin",
]);

// These are the route families whose final (or explicitly nested) segment is
// an application identifier. Keeping this list here means that a literal such
// as /app/oportunidades/vagas never gets mistaken for an ID.
const ID_ROUTE_PREFIXES = [
  "/app/eventos/", "/app/oportunidades/", "/app/grupos/",
  "/app/artigos/", "/artigo/", "/app/vinhos/", "/app/posts/",
  "/app/empresa/", "/app/usuario/", "/grupo/", "/u/", "/p/",
  "/post/", "/event/",
];

const KNOWN_LITERAL_SEGMENTS = new Set([
  "app", "eventos", "oportunidades", "vagas", "adega", "mercado",
  "mercado-ia", "mensagens", "grupos", "notificacoes", "busca",
  "artigos", "novo", "meus", "editar", "artigo", "ranking-vinho",
  "vinhos", "conexoes", "posts", "certificacoes", "bloqueados", "analytics",
  "indicacoes", "meu-painel-representante", "criar-empresa", "empresa",
  "meus-eventos", "minhas-empresas", "configuracoes", "privacidade",
  "reportar-bug", "contato", "denuncias", "salvos", "perfil", "usuario",
  "grupo", "u", "p", "post", "event", "mercado", "admin", "login",
  "cadastro", "recuperar-senha", "redefinir-senha", "auth", "callback",
  "completar-perfil", "politica-de-privacidade", "termos-de-uso",
  "excluir-conta", "assinar", "sucesso", "cancelado", "comunidade-exclusiva",
  "minha-conta",
]);

function looksLikeOpaqueId(segment: string): boolean {
  return /^\d+$/.test(segment) ||
    /^[0-9a-f]{8,}$/i.test(segment) ||
    (segment.length >= 12 && /^[a-z0-9_-]+$/i.test(segment));
}

/** Convert a concrete URL into a stable route shape safe for aggregation. */
export function normalizeRoutePattern(value: string): string {
  const path = cleanPath(value);
  if (path === "/") return "/";
  const segments = path.split("/").filter(Boolean);
  const prefix = `/${segments.join("/")}/`;
  const inIdFamily = ID_ROUTE_PREFIXES.some((family) => prefix.startsWith(family));

  const normalized = segments.map((segment, index) => {
    const prior = `/${segments.slice(0, index).join("/")}`;
    const isKnownLiteral = KNOWN_LITERAL_SEGMENTS.has(segment) ||
      LITERAL_DYNAMIC_CHILDREN.has(segment);
    const isDynamicFamilySegment = ID_ROUTE_PREFIXES.some((family) =>
      (`/${segments.slice(0, index).join("/")}/`).startsWith(family),
    );
    if (!isKnownLiteral && (isDynamicFamilySegment || (inIdFamily && looksLikeOpaqueId(segment)))) {
      return ":id";
    }
    // Unknown long IDs on admin/other routes are IDs, while short unknown
    // segments remain literal so we do not collapse legitimate route names.
    if (!isKnownLiteral && looksLikeOpaqueId(segment)) return ":id";
    return segment;
  });
  return `/${normalized.join("/")}`;
}

// Short alias useful to callers and keeps the pure normalizer easy to discover.
export const normalizeRoute = normalizeRoutePattern;

export function getAnalyticsSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const generated = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    localStorage.setItem(SESSION_ID_KEY, generated);
    return generated;
  } catch {
    return `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  }
}

/** A navigation dedupe which permits A → B → A while suppressing rerenders. */
export function createNavigationDedupe() {
  let previousPath: string | null = null;
  return (path: string): boolean => {
    const clean = cleanPath(path);
    if (clean === previousPath) return false;
    previousPath = clean;
    return true;
  };
}

const navigationDedupe = createNavigationDedupe();

export function shouldTrackNavigation(path: string): boolean {
  return navigationDedupe(path);
}

function analyticsUrl(): string {
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "/api";
  return `${base}/analytics/page-view`;
}

/** Best-effort page view reporting. It intentionally never rejects or blocks routing. */
export function trackPageView(rawPath: string): void {
  const path = cleanPath(rawPath);
  if (!shouldTrackNavigation(path) || typeof window === "undefined") return;

  const payload: PageViewPayload = {
    path,
    platform: "web",
    sessionId: getAnalyticsSessionId(),
    ...((import.meta.env.VITE_APP_VERSION as string | undefined)
      ? { appVersion: import.meta.env.VITE_APP_VERSION as string } : {}),
  };
  const body = JSON.stringify(payload);

  // sendBeacon cannot add Authorization. Use it only for anonymous requests;
  // authenticated requests use fetch so the required bearer header is kept.
  void getCachedSession().then((session) => {
    try {
      if (session?.access_token) {
        void fetch(analyticsUrl(), {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
          body,
          keepalive: true,
        }).catch(() => {});
        return;
      }
      const beaconBody = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(analyticsUrl(), beaconBody);
      } else {
        void fetch(analyticsUrl(), {
          method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Analytics must never interfere with navigation.
    }
  }).catch(() => {});
}