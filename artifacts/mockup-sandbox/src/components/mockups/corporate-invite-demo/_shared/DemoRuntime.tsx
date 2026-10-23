import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export interface ReceivedInvitation {
  id: string;
  version: number;
  company_name: string;
  plan_name: string;
  seat_number: number;
  expires_at: string;
  contract_state: "draft" | "active";
}

export interface SuggestedProfile {
  id: string;
  full_name: string;
  headline: string;
  avatar_url?: string | null;
  is_company?: boolean;
  company_match?: boolean;
  match_score: number;
  is_following?: boolean;
}

export class CorporateApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CorporateApiError";
    this.status = status;
  }
}

const DEMO_USER = { id: "demo-profile-local", full_name: "Seu perfil" };
const INVITATION: ReceivedInvitation = {
  id: "demo-invitation-exclusive",
  version: 4,
  company_name: "Empresa Exemplo",
  plan_name: "Exclusive",
  seat_number: 1,
  expires_at: "2027-06-30T23:59:00.000Z",
  contract_state: "active",
};

// This variable is deliberately process-memory only. No browser storage or network access.
let acceptedInMemory = false;
let requestSequence = 0;

export function resetDemoMemory(): void {
  acceptedInMemory = false;
  requestSequence = 0;
}

export async function fetchMyCorporateInvitations(signal?: AbortSignal): Promise<ReceivedInvitation[]> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return acceptedInMemory ? [] : [{ ...INVITATION }];
}

export async function acceptMyCorporateInvitation(
  id: string,
  version: number,
  _requestKey: string,
): Promise<{ state: "active" | "draft"; version: number; replayed?: boolean }> {
  if (id !== INVITATION.id || version !== INVITATION.version || acceptedInMemory) {
    throw new CorporateApiError(409, "Convite demonstrativo indisponível.");
  }
  acceptedInMemory = true;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("demo-invitation-accepted"));
  return { state: INVITATION.contract_state, version: INVITATION.version };
}

export function corporateRequestId(): string {
  requestSequence += 1;
  return `demo-request-${requestSequence}`;
}

interface RuntimeContextValue {
  location: string;
  setLocation: (path: string) => void;
}

const RuntimeContext = createContext<RuntimeContextValue | null>(null);

export function DemoRuntimeProvider({ children }: { children: ReactNode }) {
  const [location, setCurrentLocation] = useState("/app");
  const setLocation = useCallback((path: string) => setCurrentLocation(path), []);
  const value = useMemo(() => ({ location, setLocation }), [location, setLocation]);
  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}

export function useLocation(): [string, (path: string) => void] {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error("DemoRuntimeProvider is required.");
  return [runtime.location, runtime.setLocation];
}

export function useAuth() {
  return { user: DEMO_USER };
}

export function useCorporateAccess() {
  return { refresh: async () => undefined };
}

export function usePendingCorporateInvitations(_userId?: string | null) {
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(async () => {
    await Promise.resolve();
    setRevision((current) => current + 1);
  }, []);
  const items = useMemo(() => (acceptedInMemory ? [] : [{ ...INVITATION }]), [revision]);
  return { items, error: false, refresh };
}

const PT_COPY: Record<string, string> = {
  corp_banner_title: "Convite corporativo",
  corp_banner_body: "Você recebeu um convite para uma vaga em plano empresarial. Revise e aceite quando quiser.",
  corp_banner_cta: "Ver convite",
  corp_banner_error: "Não foi possível verificar convites.",
  corp_banner_retry: "Tentar de novo",
  feed_people_you_know: "Pessoas que você pode conhecer",
  feed_same_company: "Mesma empresa",
  feed_areas_match: "{{n}} área em comum",
  feed_areas_match_plural: "{{n}} áreas em comum",
};

export function useTranslation() {
  return {
    t: (key: string, vars?: Record<string, string | number>) => {
      let result = PT_COPY[key] ?? key;
      for (const [name, value] of Object.entries(vars ?? {})) {
        result = result.replace(`{{${name}}}`, String(value));
      }
      return result;
    },
  };
}

export function Avatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return src ? (
    <img src={src} alt={name} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover" }} />
  ) : (
    <span aria-label={name} style={{
      width: size, height: size, flex: `0 0 ${size}px`, borderRadius: "50%",
      display: "grid", placeItems: "center", background: "#e8e4d8", color: "#67572f",
      fontSize: Math.max(11, size * 0.28), fontWeight: 800,
    }}>{initials}</span>
  );
}

export function ConnectBtn({ profile, onConnect, onFollow }: {
  profile: SuggestedProfile;
  onConnect: (id: string) => void;
  onFollow?: (id: string, isCurrentlyFollowing: boolean) => void;
  viewingAsCompany?: boolean;
}) {
  const [connected, setConnected] = useState(false);
  return (
    <button
      type="button"
      aria-label={`${connected ? "Conectado" : "Conectar"} com ${profile.full_name}`}
      onClick={() => {
        setConnected(true);
        onConnect(profile.id);
        onFollow?.(profile.id, false);
      }}
      style={{
        flexShrink: 0, padding: "6px 9px", border: "1px solid #dedfd8", borderRadius: 6,
        background: connected ? "#f0eee5" : "#fffefa", color: "#59656f", fontSize: 10,
        fontWeight: 700, cursor: "pointer",
      }}
    >{connected ? "Conectado" : "Conectar"}</button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return <div className="demo-invitations-shell">{children}</div>;
}
