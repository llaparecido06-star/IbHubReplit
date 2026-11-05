import { supabase, getCachedSession } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

async function adminFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const session = await getCachedSession();
  const token = session?.access_token ?? "";
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers ?? {}),
    },
  });
}

async function timedAdminFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      adminFetch(path, { ...options, signal: controller.signal }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Request outcome could not be confirmed")); }, 15_000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

export interface LegacyAdminStory {
  id: string; user_id: string; image_url: string | null; expires_at: string | null;
  created_at: string; profile?: { full_name: string | null; username: string | null }[] | { full_name: string | null; username: string | null } | null;
}
export interface LegacyAdminEvent {
  id: string; title: string; description: string | null; start_date: string; end_date: string | null;
  location: string | null; location_type: string | null; entry_type: string | null;
  image_url: string | null; created_at: string; user_id: string; capacity: number | null;
  attendees_count: number;
}
export interface LegacyAdminOpportunity {
  id: string; title: string; description: string | null; type: "vaga" | "marketplace" | "servico";
  is_active: boolean; created_at: string; user_id: string; price_cents?: number | null;
}

export async function fetchAdminMomentos(): Promise<{ stories: LegacyAdminStory[]; viewsCount: number; likesCount: number }> {
  const res = await adminFetch("/admin/momentos");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}
export async function deleteAdminMomento(id: string): Promise<boolean> {
  const res = await adminFetch(`/admin/momentos/${id}`, { method: "DELETE" });
  return res.ok;
}
export async function fetchAdminEventos(): Promise<{ events: LegacyAdminEvent[]; totalAttendances: number }> {
  const res = await adminFetch("/admin/eventos");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}
export async function fetchAdminMarketplace(): Promise<{ opportunities: LegacyAdminOpportunity[]; applicationsCount: number }> {
  const res = await adminFetch("/admin/marketplace");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}
export async function setAdminMarketplaceActive(id: string, is_active: boolean): Promise<boolean> {
  const res = await adminFetch(`/admin/marketplace/${id}`, { method: "PATCH", body: JSON.stringify({ is_active }) });
  return res.ok;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AdminStats {
  totalUsers: number;
  totalPosts: number;
  activeStories: number;
  activeSubscribers: number;
  todaySignups: number;
  yesterdaySignups: number;
  weekSignups: number;
}

export interface PlanPoint {
  plan: string;
  count: number;
}

export interface UserGrowthPoint {
  date: string;
  count: number;
}

export interface PostsByTypePoint {
  label: string;
  v: number;
}

export interface AdminUser {
  id: string;
  full_name: string | null;
  username: string | null;
  email: string | null;
  plan: string;
  courtesy_until: string | null;
  is_admin: boolean;
  is_banned: boolean;
  is_shadowbanned: boolean;
  areas_of_expertise: string[] | null;
  created_at: string;
  avatar_url?: string | null;
  market_ai_access_granted: boolean;
  market_ai_access: boolean;
}

export interface AdminUsersSummary {
  totalUsers: number;
  contractedPlans: number;
  courtesyPlans: number;
  admins: number;
  banned: number;
  newLast30Days: number;
  plans: PlanPoint[];
}

export interface MarketAiAdminSettings {
  global_enabled: boolean;
  updated_at: string | null;
}

export interface MarketAiKnowledgeDocument {
  id: string;
  original_name: string;
  mime_type: string;
  byte_size: number;
  status: "uploading" | "processing" | "ready" | "failed";
  chunk_count: number;
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
  uploaded_by: string;
}

export interface ModerationPost {
  id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
  user_id: string;
  author_name?: string | null;
  is_pinned?: boolean;
}

export interface BroadcastParams {
  title: string;
  body: string;
  segment: "all" | "gratuito" | "profissional" | "basico" | "empresa" | "executivo";
  deepLink?: string;
}

export interface NotificationLog {
  id: string;
  title: string;
  body: string;
  segment: string;
  sent_at: string;
  sent_count?: number;
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export async function fetchAdminStats(): Promise<AdminStats> {
  const res = await adminFetch("/admin/dashboard/stats");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json() as AdminStats;
}

function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export async function fetchUserGrowth(): Promise<UserGrowthPoint[]> {
  const res = await adminFetch("/admin/dashboard/growth");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return (await res.json() as { growth: UserGrowthPoint[] }).growth;
}

export async function fetchPlanBreakdown(): Promise<PlanPoint[]> {
  const res = await adminFetch("/admin/dashboard/plans");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return (await res.json() as { plans: PlanPoint[] }).plans;
}

// ─── Credit Analytics ─────────────────────────────────────────────────────────

export interface CreditDailyPoint {
  date: string;
  ai_search: number;
  bi_reveal: number;
  market_ia?: number;
  total: number;
}

export interface CreditUserStat {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  plan: string | null;
  ai_search: number;
  bi_reveal: number;
  market_ia?: number;
  total: number;
  last_used: string;
}

export interface IaCreditUser {
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  plan: string | null;
  credits_remaining: number;
  credits_total: number;
  updated_at: string | null;
}

export interface IaCreditPackage {
  id: string;
  code: string;
  label: string;
  credits: number;
  price_brl: number;
  stripe_price_id: string | null;
  sort_order: number;
  active: boolean;
}

export interface IaCreditOverview {
  total_users: number;
  total_remaining: number;
  distribution: { zero: number; low: number; medium: number; high: number };
  packages: IaCreditPackage[];
}

export interface IaCreditUsersResult {
  users: IaCreditUser[];
  schemaMissing: boolean;
  error: boolean;
}

export async function fetchIaCreditUsers(): Promise<IaCreditUsersResult> {
  try {
    const res = await adminFetch(`/admin/ia-credits/users`);
    if (!res.ok) return { users: [], schemaMissing: false, error: true };
    const json = await res.json() as { users: IaCreditUser[]; schema_missing?: boolean };
    return { users: json.users ?? [], schemaMissing: !!json.schema_missing, error: false };
  } catch {
    return { users: [], schemaMissing: false, error: true };
  }
}

export async function fetchIaCreditOverview(): Promise<IaCreditOverview | null> {
  try {
    const res = await adminFetch(`/admin/ia-credits/overview`);
    if (!res.ok) return null;
    return await res.json() as IaCreditOverview;
  } catch {
    return null;
  }
}

export async function adjustIaCredits(userId: string, amount: number): Promise<{ ok: boolean; credits_remaining?: number }> {
  const res = await timedAdminFetch(`/admin/users/${userId}/ia-credits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) return { ok: false };
  return await res.json() as { ok: boolean; credits_remaining: number };
}

export async function createIaPackage(pkg: { code: string; label: string; credits: number; price_brl: number; stripe_price_id?: string | null; sort_order?: number }): Promise<boolean> {
  const res = await adminFetch(`/admin/ia-credits/packages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pkg),
  });
  return res.ok;
}

export async function updateIaPackage(id: string, updates: Partial<Pick<IaCreditPackage, "label" | "credits" | "price_brl" | "stripe_price_id" | "sort_order" | "active">>): Promise<boolean> {
  const res = await adminFetch(`/admin/ia-credits/packages/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  return res.ok;
}

export async function fetchCreditDailyStats(days = 30): Promise<CreditDailyPoint[]> {
  try {
    const res = await adminFetch(`/admin/dashboard/credits/daily?days=${days}`);
    if (!res.ok) return [];
    const json = await res.json() as { daily: CreditDailyPoint[] };
    return json.daily ?? [];
  } catch {
    return [];
  }
}

export async function fetchCreditTopUsers(days = 30, limit = 20): Promise<CreditUserStat[]> {
  try {
    const res = await adminFetch(`/admin/credits/top-users?days=${days}&limit=${limit}`);
    if (!res.ok) return [];
    const json = await res.json() as { users: CreditUserStat[] };
    return json.users ?? [];
  } catch {
    return [];
  }
}

export async function fetchPostsByType(): Promise<PostsByTypePoint[]> {
  const res = await adminFetch("/admin/dashboard/posts-by-type");
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return (await res.json() as { posts: PostsByTypePoint[] }).posts;
}

// ─── Users ────────────────────────────────────────────────────────────────────

export interface AdminUserFilters {
  search?: string;
  plan?: string;
  account?: string;
  status?: string;
  period?: string;
}

export interface CrmEmailDraft {
  scope: "individual" | "filtered";
  userId?: string;
  filters?: AdminUserFilters;
  subject: string;
  message: string;
}

export interface CrmEmailPreview {
  previewId: string;
  recipientCount: number;
  excludedCount: number;
  sample: Array<{ name: string | null; email: string }>;
  expiresAt: string;
  sender: { name: string; email: string };
}

export interface CrmEmailCampaign {
  campaignId: string;
  status: "queued" | "processing" | "completed" | "completed_with_errors" | "failed";
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  pendingCount: number;
  skippedCount: number;
  error?: string;
}

export class CrmEmailRequestError extends Error {
  constructor(message: string, public readonly safeToRestart: boolean) {
    super(message);
    this.name = "CrmEmailRequestError";
  }
}

async function crmEmailRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await adminFetch(path, options);
  const body = await response.json().catch(() => null) as (T & { error?: string; safeToRestart?: boolean }) | null;
  if (!response.ok || !body) {
    throw new CrmEmailRequestError(
      body?.error ?? `Não foi possível concluir a solicitação (${response.status}).`,
      body?.safeToRestart === true,
    );
  }
  return body;
}

function normalizeCrmEmailFilters(filters: AdminUserFilters): AdminUserFilters {
  return Object.fromEntries(Object.entries(filters)
    .filter(([, value]) => value && value !== "all")
    .map(([key, value]) => [key, value!.trim()]));
}

export async function previewCrmEmail(draft: CrmEmailDraft): Promise<CrmEmailPreview> {
  return crmEmailRequest("/admin/users/email/preview", {
    method: "POST",
    body: JSON.stringify({
      ...draft,
      ...(draft.filters ? { filters: normalizeCrmEmailFilters(draft.filters) } : {}),
    }),
  });
}

export async function sendCrmEmail(previewId: string, confirmationCount: number): Promise<{
  campaignId: string; queuedCount: number; status: "queued";
}> {
  return crmEmailRequest("/admin/users/email/send", {
    method: "POST", body: JSON.stringify({ previewId, confirmationCount }),
  });
}

export async function fetchCrmEmailCampaign(campaignId: string): Promise<CrmEmailCampaign> {
  return crmEmailRequest(`/admin/users/email/campaigns/${encodeURIComponent(campaignId)}`);
}

export async function exportAdminContacts(filters: AdminUserFilters): Promise<{ blob: Blob; count: number }> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== "all") params.set(key, value.trim());
  }
  const res = await adminFetch(`/admin/users/export?${params.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `Erro ${res.status} ao exportar os contatos.`);
  }
  if (!res.headers.get("content-type")?.includes("text/csv")) {
    throw new Error("O servidor não retornou um arquivo CSV válido.");
  }
  return { blob: await res.blob(), count: Number(res.headers.get("X-Export-Count") ?? 0) };
}

export async function fetchAdminUsers(filters: AdminUserFilters = {}): Promise<AdminUser[]> {
  const params = new URLSearchParams({ limit: "200" });
  if (filters.search) params.set("search", filters.search);
  if (filters.plan && filters.plan !== "all") params.set("plan", filters.plan);
  if (filters.account && filters.account !== "all") params.set("account", filters.account);
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.period && filters.period !== "all") params.set("period", filters.period);
  const url = `/admin/users?${params.toString()}`;
  const res = await adminFetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => res.statusText);
    throw new Error(`Erro ${res.status}: ${body}`);
  }
  const json = await res.json() as { users: AdminUser[] };
  return json.users ?? [];
}

export async function fetchAdminUsersSummary(): Promise<AdminUsersSummary> {
  const res = await adminFetch("/admin/users/summary");
  if (!res.ok) {
    const body = await res.text().catch(() => res.statusText);
    throw new Error(`Erro ${res.status}: ${body}`);
  }
  return await res.json() as AdminUsersSummary;
}

export async function fetchMarketAiAdminSettings(): Promise<MarketAiAdminSettings> {
  const res = await adminFetch("/admin/market-ai/settings");
  const json = await res.json() as MarketAiAdminSettings & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Erro ao carregar configuração da IA de Mercado");
  return json;
}

export async function setMarketAiGlobalAccess(enabled: boolean): Promise<MarketAiAdminSettings> {
  const res = await adminFetch("/admin/market-ai/settings", {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
  const json = await res.json() as MarketAiAdminSettings & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Erro ao alterar lançamento da IA de Mercado");
  return json;
}

export async function fetchAdminFeatureFlags(): Promise<Array<{ key: string; enabled: boolean }>> {
  const res = await adminFetch("/admin/settings/feature-flags");
  const json = await res.json() as { flags?: Array<{ key: string; enabled: boolean }>; error?: string };
  if (!res.ok) throw new Error(json.error ?? "Erro ao carregar configurações");
  return json.flags ?? [];
}

export async function setAdminFeatureFlag(key: string, enabled: boolean): Promise<void> {
  const res = await adminFetch("/admin/settings/feature-flags", {
    method: "PUT", body: JSON.stringify({ key, enabled }),
  });
  if (!res.ok) {
    const json = await res.json() as { error?: string };
    throw new Error(json.error ?? "Erro ao salvar configuração");
  }
}

export interface AdminPlanBuilderData {
  plans: Array<Record<string, unknown>>;
  permissions: Array<Record<string, unknown>>;
  packages: Array<Record<string, unknown>>;
}
export async function fetchAdminPlanBuilder(): Promise<AdminPlanBuilderData> {
  const [plans, permissions, packages] = await Promise.all([
    adminFetch("/admin/plan-builder/plans"),
    adminFetch("/admin/plan-builder/market-permissions"),
    adminFetch("/admin/plan-builder/credit-packages"),
  ]);
  if (!plans.ok || !permissions.ok || !packages.ok) throw new Error("Erro ao carregar construtor de planos");
  return {
    plans: (await plans.json() as { plans: Array<Record<string, unknown>> }).plans ?? [],
    permissions: (await permissions.json() as { permissions: Array<Record<string, unknown>> }).permissions ?? [],
    packages: (await packages.json() as { packages: Array<Record<string, unknown>> }).packages ?? [],
  };
}
async function planBuilderMutation(path: string, method: string, payload?: unknown): Promise<Record<string, unknown>> {
  const res = await adminFetch(path, { method, body: payload === undefined ? undefined : JSON.stringify(payload) });
  const json = await res.json() as Record<string, unknown> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Erro no construtor de planos");
  return json;
}
export const createAdminPlan = (plan: Record<string, unknown>) => planBuilderMutation("/admin/plan-builder/plans", "POST", plan);
export const updateAdminPlan = (id: string, plan: Record<string, unknown>) => planBuilderMutation(`/admin/plan-builder/plans/${id}`, "PATCH", plan);
export const deleteAdminPlan = (id: string) => planBuilderMutation(`/admin/plan-builder/plans/${id}`, "DELETE");
export const createAdminCreditPackage = (pkg: Record<string, unknown>) => planBuilderMutation("/admin/plan-builder/credit-packages", "POST", pkg);
export const updateAdminCreditPackage = (id: string, pkg: Record<string, unknown>) => planBuilderMutation(`/admin/plan-builder/credit-packages/${id}`, "PATCH", pkg);
export const deleteAdminCreditPackage = (id: string) => planBuilderMutation(`/admin/plan-builder/credit-packages/${id}`, "DELETE");

export async function setMarketAiUserAccess(
  userId: string,
  enabled: boolean,
): Promise<{ granted: boolean; effective_access: boolean }> {
  const res = await timedAdminFetch(`/admin/users/${userId}/market-ai-access`, {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
  const json = await res.json() as {
    granted?: boolean;
    effective_access?: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error ?? "Erro ao alterar acesso à IA de Mercado");
  return {
    granted: !!json.granted,
    effective_access: !!json.effective_access,
  };
}

export async function fetchMarketAiKnowledgeDocuments(): Promise<MarketAiKnowledgeDocument[]> {
  const res = await adminFetch("/admin/market-ai/documents");
  const json = await res.json() as { documents?: MarketAiKnowledgeDocument[]; error?: string };
  if (!res.ok) throw new Error(json.error ?? "Erro ao carregar os documentos do Ideal 360°");
  return json.documents ?? [];
}

function documentMimeType(file: File): string {
  if (file.type) return file.type;
  return file.name.toLowerCase().endsWith(".docx")
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : "application/pdf";
}

export async function uploadMarketAiKnowledgeDocument(file: File): Promise<void> {
  const contentType = documentMimeType(file);
  const request = await adminFetch("/admin/market-ai/documents/upload-request", {
    method: "POST",
    body: JSON.stringify({ name: file.name, size: file.size, contentType }),
  });
  const prepared = await request.json() as {
    document?: MarketAiKnowledgeDocument;
    upload_url?: string;
    error?: string;
  };
  if (!request.ok || !prepared.document || !prepared.upload_url) {
    throw new Error(prepared.error ?? "Não foi possível preparar o upload do documento.");
  }

  const upload = await fetch(prepared.upload_url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!upload.ok) throw new Error("O envio do arquivo privado falhou. Tente novamente.");

  const process = await adminFetch(`/admin/market-ai/documents/${prepared.document.id}/process`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const processed = await process.json() as { error?: string; detail?: string };
  if (!process.ok) throw new Error(processed.detail ?? processed.error ?? "Não foi possível indexar o documento.");
}

export async function reprocessMarketAiKnowledgeDocument(id: string): Promise<void> {
  const res = await adminFetch(`/admin/market-ai/documents/${id}/process`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const json = await res.json() as { error?: string; detail?: string };
  if (!res.ok) throw new Error(json.detail ?? json.error ?? "Não foi possível reprocessar o documento.");
}

export async function deleteMarketAiKnowledgeDocument(id: string): Promise<void> {
  const res = await adminFetch(`/admin/market-ai/documents/${id}`, { method: "DELETE" });
  const json = await res.json() as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Não foi possível remover o documento.");
}

export async function banUser(userId: string, ban: boolean): Promise<boolean> {
  try {
    const res = await adminFetch("/admin/ban-user", {
      method: "POST",
      body: JSON.stringify({ userId, ban }),
    });
    if (!res.ok) return false;
    const json = await res.json() as { success?: boolean };
    return !!json.success;
  } catch {
    return false;
  }
}

export async function changeUserPlan(userId: string, plan: string, isCourtesy?: boolean): Promise<boolean> {
  try {
    const res = await timedAdminFetch("/admin/change-plan", {
      method: "POST",
      body: JSON.stringify({ userId, plan, isCourtesy }),
    });
    if (!res.ok) return false;
    const json = await res.json() as { success?: boolean };
    return !!json.success;
  } catch {
    return false;
  }
}

export async function shadowbanUser(userId: string, shadowban: boolean): Promise<boolean> {
  try {
    const res = await adminFetch("/admin/shadowban-user", {
      method: "POST",
      body: JSON.stringify({ userId, shadowban }),
    });
    if (!res.ok) return false;
    const json = await res.json() as { success?: boolean };
    return !!json.success;
  } catch {
    return false;
  }
}

export type MarketModule = "market" | "presentations";
export type AccessAuditModule = MarketModule | "market_ai";
export interface AccessAuditEvent {
  id: number;
  actor_id: string;
  target_user_id: string;
  module: AccessAuditModule;
  action: "grant" | "revoke";
  changed: boolean;
  occurred_at: string;
}
export async function getUserAccessHistory(userId: string, module: AccessAuditModule, before?: number):
  Promise<{ events: AccessAuditEvent[]; next_cursor: number | null }> {
  const query = new URLSearchParams({ module });
  if (before !== undefined) query.set("before", String(before));
  const response = await timedAdminFetch(`/admin/users/${encodeURIComponent(userId)}/access-history?${query}`);
  if (!response.ok) throw new Error("Access history unavailable");
  const data = await response.json();
  if (!Array.isArray(data.events) || !(data.next_cursor === null || Number.isSafeInteger(data.next_cursor))
    || data.events.some((event: AccessAuditEvent) => event.target_user_id !== userId || event.module !== module
      || !Number.isSafeInteger(event.id) || typeof event.actor_id !== "string"
      || !["grant", "revoke"].includes(event.action) || typeof event.changed !== "boolean"
      || !Number.isFinite(Date.parse(event.occurred_at)))) throw new Error("Invalid access history");
  return data;
}
export async function getUserModuleAccess(userId: string): Promise<MarketModule[]> {
  const response = await timedAdminFetch(`/admin/users/${encodeURIComponent(userId)}/module-access`);
  if (!response.ok) throw new Error("Module access unavailable");
  const data = await response.json();
  if (!Array.isArray(data.grants)) throw new Error("Invalid module access");
  return data.grants.filter((value: unknown) => value === "market" || value === "presentations");
}
export async function setUserModuleAccess(userId: string, module: MarketModule, enabled: boolean): Promise<boolean> {
  const response = await timedAdminFetch(`/admin/users/${encodeURIComponent(userId)}/module-access/${module}`, {
    method: "POST", body: JSON.stringify({ enabled }),
  });
  if (!response.ok) throw new Error("Module access update unavailable");
  const data = await response.json();
  if (data.granted !== enabled) throw new Error("Invalid module access update");
  return data.granted;
}

export async function getUserRegistrationEmail(userId: string, signal: AbortSignal): Promise<string | null> {
  const response = await adminFetch(`/admin/users/${encodeURIComponent(userId)}/registration-email`, { signal });
  if (!response.ok) throw new Error("Registration email unavailable");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("email" in result)
    || (result.email !== null && typeof result.email !== "string")) {
    throw new Error("Invalid registration email response");
  }
  return result.email as string | null;
}

export async function setUserPassword(userId: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Bound session lookup too, and do not let a late session resolution send
    // a password change after the UI has already reported a timeout.
    const session = await Promise.race([
      getCachedSession(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Session timeout")), 8000); }),
    ]);
    clearTimeout(timer);
    if (!session?.access_token) return { success: false, error: "Sessão expirada" };
    const res = await fetch(`${API_BASE}/admin/set-password`, {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ userId, newPassword }),
    });
    const json = await res.json() as { success?: boolean; error?: string };
    if (!res.ok) return { success: false, error: json.error ?? "Erro ao definir senha" };
    return { success: true };
  } catch {
    return { success: false, error: "Erro de rede" };
  } finally {
    clearTimeout(timer);
  }
}

export async function resetUserPassword(userId: string): Promise<{ success: boolean; resetLink?: string; error?: string }> {
  try {
    const res = await adminFetch("/admin/reset-password", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
    const json = await res.json() as { resetLink?: string; error?: string };
    if (!res.ok) return { success: false, error: json.error ?? "Erro ao gerar link" };
    return { success: true, resetLink: json.resetLink };
  } catch {
    return { success: false, error: "Erro de rede" };
  }
}

// ─── Reports (Denúncias) ──────────────────────────────────────────────────────

export interface AppReportPost {
  id: string;
  content: string | null;
  user_id: string;
}

export interface AppReportUser {
  id: string;
  full_name: string | null;
  avatar_url?: string | null;
}

export interface AppReport {
  id: string;
  post_id: string | null;
  reported_user_id?: string | null;
  reported_by: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reporter?: AppReportUser | null;
  post?: AppReportPost | null;
  reported_user?: AppReportUser | null;
}

export async function fetchPendingReports(): Promise<AppReport[]> {
  try {
    const { data, error } = await supabase
      .from("reports")
      .select("id, post_id, reported_user_id, reported_by, reason, status, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error || !data || data.length === 0) return [];

    const rows = data as Array<{ id: string; post_id: string | null; reported_user_id: string | null; reported_by: string; reason: string; status: string; created_at: string }>;
    const reporterIds = [...new Set(rows.map(r => r.reported_by).filter(Boolean))];
    const reportedUserIds = [...new Set(rows.map(r => r.reported_user_id).filter(Boolean) as string[])];
    const postIds = [...new Set(rows.map(r => r.post_id).filter(Boolean) as string[])];
    const allProfileIds = [...new Set([...reporterIds, ...reportedUserIds])];

    const [profilesRes, postsRes] = await Promise.all([
      allProfileIds.length > 0
        ? supabase.from("profiles").select("id, full_name, avatar_url").in("id", allProfileIds)
        : Promise.resolve({ data: [] as Array<{ id: string; full_name: string | null; avatar_url: string | null }> }),
      postIds.length > 0
        ? supabase.from("posts").select("id, content, user_id").in("id", postIds)
        : Promise.resolve({ data: [] as Array<{ id: string; content: string | null; user_id: string }> }),
    ]);

    const profileMap = new Map((profilesRes.data ?? []).map((p: { id: string; full_name: string | null; avatar_url: string | null }) => [p.id, p]));
    const postMap = new Map((postsRes.data ?? []).map((p: { id: string; content: string | null; user_id: string }) => [p.id, p]));

    return rows.map(r => ({
      ...r,
      reporter:      r.reported_by       ? (profileMap.get(r.reported_by)       ?? null) : null,
      reported_user: r.reported_user_id  ? (profileMap.get(r.reported_user_id!) ?? null) : null,
      post:          r.post_id           ? (postMap.get(r.post_id!)              ?? null) : null,
    })) as AppReport[];
  } catch (e) {
    console.warn("fetchPendingReports:", e);
    return [];
  }
}

export async function updateReportStatus(reportId: string, status: "approved" | "rejected"): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("reports")
      .update({ status })
      .eq("id", reportId)
      .select("id");
    if (error || !data || (data as unknown[]).length === 0) return false;
    return true;
  } catch {
    return false;
  }
}

// ─── Content Moderation ───────────────────────────────────────────────────────

export async function fetchRecentPosts(limit = 100, search?: string): Promise<ModerationPost[]> {
  try {
    const params = new URLSearchParams({ limit: String(limit) });
    if (search) params.set("search", search);
    const res = await adminFetch(`/admin/posts?${params}`);
    if (!res.ok) throw new Error(await res.text());
    const json = await res.json() as { posts: ModerationPost[] };
    return json.posts ?? [];
  } catch {
    return [];
  }
}

export async function deletePost(postId: string): Promise<boolean> {
  try {
    const res = await adminFetch(`/admin/posts/${postId}`, { method: "DELETE" });
    if (!res.ok) return false;
    const json = await res.json() as { success?: boolean };
    return !!json.success;
  } catch {
    return false;
  }
}

export async function pinPost(postId: string, isPinned: boolean): Promise<boolean> {
  try {
    const res = await adminFetch(`/admin/posts/${postId}/pin`, {
      method: "PATCH",
      body: JSON.stringify({ is_pinned: isPinned }),
    });
    if (!res.ok) return false;
    const json = await res.json() as { success?: boolean };
    return !!json.success;
  } catch {
    return false;
  }
}

// ─── Notifications Broadcast ──────────────────────────────────────────────────

export async function fetchNotificationLogs(): Promise<NotificationLog[]> {
  const { data, error } = await supabase
    .from("notification_broadcasts")
    .select("id, title, body, segment, sent_at, sent_count")
    .order("sent_at", { ascending: false })
    .limit(50);

  if (error || !data) return [];
  return data as NotificationLog[];
}

export async function sendBroadcastNotification(params: BroadcastParams): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await adminFetch("/admin/broadcast-notification", {
      method: "POST",
      body: JSON.stringify({ title: params.title, body: params.body, segment: params.segment }),
    });
    const json = await res.json() as { success?: boolean; message?: string; count?: number; error?: string };
    if (!res.ok) return { success: false, message: json.error ?? "Erro ao enviar notificação." };
    return {
      success: true,
      message: json.message ?? `Notificação enviada para ${json.count ?? 0} usuário(s).`,
    };
  } catch {
    return { success: false, message: "Erro de rede ao enviar notificação." };
  }
}

export async function sendBroadcastPush(params: BroadcastParams): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await adminFetch("/admin/broadcast-push", {
      method: "POST",
      body: JSON.stringify({
        title: params.title,
        body: params.body,
        segment: params.segment,
        deepLink: params.deepLink ?? null,
      }),
    });
    const json = await res.json() as { success?: boolean; sent?: number; total?: number; error?: string };
    if (!res.ok) return { success: false, message: json.error ?? "Erro ao enviar push." };
    return {
      success: true,
      message: `Push enviado para ${json.sent ?? 0}/${json.total ?? 0} dispositivo(s).`,
    };
  } catch {
    return { success: false, message: "Erro de rede ao enviar push." };
  }
}

// ─── Activity Logs ────────────────────────────────────────────────────────────

export type ActivityType =
  | "Cadastro"
  | "Curtida"
  | "Comentário"
  | "Publicação"
  | "Conexão"
  | "Seguiu"
  | "Chat"
  | "Mercado";

export interface ActivityLog {
  id: string;
  type: ActivityType;
  initial: string;
  text: string;
  iconColor: string;
  created_at: string;
  detail?: string | null;
}

export interface ActivityCounts {
  cadastros: number;
  curtidas: number;
  comentarios: number;
  publicacoes: number;
  conexoes: number;
  seguiu: number;
  chat: number;
  mercado: number;
}

function getLogInitial(name: string | null | undefined): string {
  if (!name) return "?";
  return name.trim().charAt(0).toUpperCase();
}

function resolveProfileName(profile: unknown): string | null {
  if (!profile) return null;
  if (Array.isArray(profile)) return (profile as Array<{ full_name: string | null }>)[0]?.full_name ?? null;
  return (profile as { full_name: string | null }).full_name;
}

function truncateDetail(s: string | null | undefined, max = 220): string | null {
  if (!s?.trim()) return null;
  const clean = s.trim();
  return clean.length > max ? clean.slice(0, max) + "…" : clean;
}

export async function fetchActivityLogs(days = 7): Promise<ActivityLog[]> {
  const since = days === 0 ? null : new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function withPeriod(q: any): any {
    return since ? q.gte("created_at", since) : q;
  }

  const [regsRes, likesRes, followsRes, connRes, commentsRes, postsRes, messagesRes, marketRes] = await Promise.all([
    withPeriod(supabase.from("profiles").select("id, full_name, created_at")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("likes").select("id, created_at, post_id, profile:profiles!likes_user_id_fkey(full_name)")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("follows").select("id, created_at, following_id, profile:profiles!follows_follower_id_fkey(full_name)")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("connections").select("id, created_at, receiver_id, profile:profiles!connections_requester_id_fkey(full_name)")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("comments").select("id, created_at, user_id, content")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("posts").select("id, created_at, user_id, content")).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("messages").select("id, created_at, sender_id, content").is("deleted_at", null)).order("created_at", { ascending: false }).limit(100),
    withPeriod(supabase.from("market_posts").select("id, created_at, author_id, content")).order("created_at", { ascending: false }).limit(100),
  ]);

  const directUserIds = [
    ...(commentsRes.data ?? []).map((r: any) => r.user_id),
    ...(postsRes.data ?? []).map((r: any) => r.user_id),
    ...(messagesRes.data ?? []).map((r: any) => r.sender_id),
    ...(marketRes.data ?? []).map((r: any) => r.author_id),
  ].filter(Boolean) as string[];

  const likedPostIds = [...new Set((likesRes.data ?? []).map((r: any) => r.post_id).filter(Boolean))] as string[];
  const followingIds = [...new Set((followsRes.data ?? []).map((r: any) => r.following_id).filter(Boolean))] as string[];
  const receiverIds  = [...new Set((connRes.data ?? []).map((r: any) => r.receiver_id).filter(Boolean))] as string[];

  const [profilesRes, likedPostsRes, followingProfilesRes, receiverProfilesRes] = await Promise.all([
    directUserIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", [...new Set(directUserIds)])
      : Promise.resolve({ data: [] as Array<{ id: string; full_name: string | null }> }),
    likedPostIds.length > 0
      ? supabase.from("posts").select("id, content").in("id", likedPostIds)
      : Promise.resolve({ data: [] as Array<{ id: string; content: string | null }> }),
    followingIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", followingIds)
      : Promise.resolve({ data: [] as Array<{ id: string; full_name: string | null }> }),
    receiverIds.length > 0
      ? supabase.from("profiles").select("id, full_name").in("id", receiverIds)
      : Promise.resolve({ data: [] as Array<{ id: string; full_name: string | null }> }),
  ]);

  const profileMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Array<{ id: string; full_name: string | null }>) {
    profileMap.set(p.id, p.full_name ?? "Usuário");
  }
  const likedPostMap = new Map<string, string | null>();
  for (const p of (likedPostsRes.data ?? []) as Array<{ id: string; content: string | null }>) {
    likedPostMap.set(p.id, p.content);
  }
  const followingProfileMap = new Map<string, string>();
  for (const p of (followingProfilesRes.data ?? []) as Array<{ id: string; full_name: string | null }>) {
    followingProfileMap.set(p.id, p.full_name ?? "Usuário");
  }
  const receiverProfileMap = new Map<string, string>();
  for (const p of (receiverProfilesRes.data ?? []) as Array<{ id: string; full_name: string | null }>) {
    receiverProfileMap.set(p.id, p.full_name ?? "Usuário");
  }

  const logs: ActivityLog[] = [];

  for (const row of ((regsRes.data ?? []) as Array<{ id: string; full_name: string | null; created_at: string }>)) {
    logs.push({ id: `reg-${row.id}`, type: "Cadastro", initial: getLogInitial(row.full_name), text: `${row.full_name ?? "Usuário"} se cadastrou na plataforma`, iconColor: "#059669", created_at: row.created_at, detail: null });
  }
  for (const row of ((likesRes.data ?? []) as Array<{ id: string; created_at: string; post_id: string | null; profile: unknown }>)) {
    const name = resolveProfileName(row.profile);
    const postContent = row.post_id ? likedPostMap.get(row.post_id) : null;
    logs.push({ id: `like-${row.id}`, type: "Curtida", initial: getLogInitial(name), text: `${name ?? "Usuário"} curtiu uma publicação`, iconColor: "#e11d48", created_at: row.created_at, detail: truncateDetail(postContent) });
  }
  for (const row of ((followsRes.data ?? []) as Array<{ id: string; created_at: string; following_id: string | null; profile: unknown }>)) {
    const name = resolveProfileName(row.profile);
    const targetName = row.following_id ? followingProfileMap.get(row.following_id) : null;
    logs.push({ id: `follow-${row.id}`, type: "Seguiu", initial: getLogInitial(name), text: `${name ?? "Usuário"} seguiu alguém`, iconColor: "#059669", created_at: row.created_at, detail: targetName ? `Seguiu: ${targetName}` : null });
  }
  for (const row of ((connRes.data ?? []) as Array<{ id: string; created_at: string; receiver_id: string | null; profile: unknown }>)) {
    const name = resolveProfileName(row.profile);
    const targetName = row.receiver_id ? receiverProfileMap.get(row.receiver_id) : null;
    logs.push({ id: `conn-${row.id}`, type: "Conexão", initial: getLogInitial(name), text: `${name ?? "Usuário"} enviou pedido de conexão`, iconColor: "#7c3aed", created_at: row.created_at, detail: targetName ? `Pedido enviado para: ${targetName}` : null });
  }
  for (const row of ((commentsRes.data ?? []) as Array<{ id: string; created_at: string; user_id: string; content: string | null }>)) {
    const name = profileMap.get(row.user_id) ?? "Usuário";
    logs.push({ id: `comment-${row.id}`, type: "Comentário", initial: getLogInitial(name), text: `${name} comentou em uma publicação`, iconColor: "#0ea5e9", created_at: row.created_at, detail: truncateDetail(row.content) });
  }
  for (const row of ((postsRes.data ?? []) as Array<{ id: string; created_at: string; user_id: string; content: string | null }>)) {
    const name = profileMap.get(row.user_id) ?? "Usuário";
    logs.push({ id: `post-${row.id}`, type: "Publicação", initial: getLogInitial(name), text: `${name} publicou no feed`, iconColor: "#f59e0b", created_at: row.created_at, detail: truncateDetail(row.content) });
  }
  for (const row of ((messagesRes.data ?? []) as Array<{ id: string; created_at: string; sender_id: string; content: string | null }>)) {
    const name = profileMap.get(row.sender_id) ?? "Usuário";
    logs.push({ id: `msg-${row.id}`, type: "Chat", initial: getLogInitial(name), text: `${name} enviou uma mensagem no chat`, iconColor: "#6366f1", created_at: row.created_at, detail: truncateDetail(row.content) });
  }
  for (const row of ((marketRes.data ?? []) as Array<{ id: string; created_at: string; author_id: string; content: string | null }>)) {
    const name = profileMap.get(row.author_id) ?? "Usuário";
    logs.push({ id: `market-${row.id}`, type: "Mercado", initial: getLogInitial(name), text: `${name} publicou no Mercado`, iconColor: "#c9a84c", created_at: row.created_at, detail: truncateDetail(row.content) });
  }

  logs.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return logs;
}

export function computeActivityCounts(logs: ActivityLog[]): ActivityCounts {
  let cadastros = 0, curtidas = 0, comentarios = 0, publicacoes = 0, conexoes = 0, seguiu = 0, chat = 0, mercado = 0;
  for (const log of logs) {
    if (log.type === "Cadastro") cadastros++;
    else if (log.type === "Curtida") curtidas++;
    else if (log.type === "Comentário") comentarios++;
    else if (log.type === "Publicação") publicacoes++;
    else if (log.type === "Conexão") conexoes++;
    else if (log.type === "Seguiu") seguiu++;
    else if (log.type === "Chat") chat++;
    else if (log.type === "Mercado") mercado++;
  }
  return { cadastros, curtidas, comentarios, publicacoes, conexoes, seguiu, chat, mercado };
}

export interface UserCredits {
  credits_remaining: number;
  credits_total: number;
}

export interface MarketIaUserCredits extends UserCredits {
  one_time_credits: number;
}

export async function getUserIaCredits(userId: string): Promise<MarketIaUserCredits> {
  const res = await timedAdminFetch(`/admin/users/${userId}/ia-credits`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<MarketIaUserCredits>;
}

export async function getUserCredits(userId: string): Promise<UserCredits> {
  const res = await adminFetch(`/admin/users/${userId}/credits`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<UserCredits>;
}

export async function addUserCredits(userId: string, amount: number): Promise<UserCredits> {
  const res = await adminFetch(`/admin/users/${userId}/credits`, {
    method: "POST",
    body: JSON.stringify({ amount }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as UserCredits;
}

export async function getUserRevealCredits(userId: string): Promise<UserCredits> {
  const res = await adminFetch(`/admin/users/${userId}/reveal-credits`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<UserCredits>;
}

export async function addUserRevealCredits(userId: string, amount: number): Promise<UserCredits> {
  const res = await adminFetch(`/admin/users/${userId}/reveal-credits`, {
    method: "POST",
    body: JSON.stringify({ amount }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as UserCredits;
}

export async function deleteUser(userId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await adminFetch("/admin/delete-user", {
      method: "DELETE",
      body: JSON.stringify({ userId }),
    });
    const json = await res.json() as { success?: boolean; error?: string };
    if (!res.ok) return { success: false, error: json.error ?? `HTTP ${res.status}` };
    return { success: true };
  } catch {
    return { success: false, error: "Erro de rede" };
  }
}

// ─── Badges ───────────────────────────────────────────────────────────────────

export interface UserBadgeRow {
  id: string;
  user_id: string;
  badge_key: string;
  granted_by: string | null;
  notes: string | null;
  granted_at: string;
}

export async function fetchAllUserBadges(): Promise<UserBadgeRow[]> {
  const { data, error } = await supabase
    .from("user_badges")
    .select("*")
    .order("granted_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as UserBadgeRow[];
}

export async function fetchUserBadgesByUserId(userId: string): Promise<UserBadgeRow[]> {
  const { data, error } = await supabase
    .from("user_badges")
    .select("*")
    .eq("user_id", userId)
    .order("granted_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as UserBadgeRow[];
}

export async function grantBadge(
  userId: string,
  badgeKey: string,
  grantedBy: string,
  notes?: string,
): Promise<boolean> {
  const { error } = await supabase
    .from("user_badges")
    .insert({ user_id: userId, badge_key: badgeKey, granted_by: grantedBy, notes: notes ?? null });
  return !error;
}

export async function revokeBadge(badgeId: string): Promise<boolean> {
  const { error } = await supabase.from("user_badges").delete().eq("id", badgeId);
  return !error;
}

export interface BadgeDefinition {
  id: string;
  key: string;
  icon: string;
  label: string;
  description: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export async function fetchBadgeDefinitions(): Promise<BadgeDefinition[]> {
  const { data, error } = await supabase
    .from("badge_definitions")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as BadgeDefinition[];
}

export async function createBadgeDefinition(
  def: Pick<BadgeDefinition, "key" | "icon" | "label" | "description">,
  sortOrder: number,
): Promise<BadgeDefinition | null> {
  const { data, error } = await supabase
    .from("badge_definitions")
    .insert({ ...def, is_active: true, sort_order: sortOrder })
    .select()
    .single();
  if (error) return null;
  return data as BadgeDefinition;
}

export async function updateBadgeDefinition(
  id: string,
  updates: Partial<Pick<BadgeDefinition, "icon" | "label" | "description" | "is_active" | "sort_order">>,
): Promise<boolean> {
  const { error } = await supabase
    .from("badge_definitions")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id);
  return !error;
}

export async function deleteBadgeDefinition(id: string): Promise<boolean> {
  const { error } = await supabase.from("badge_definitions").delete().eq("id", id);
  return !error;
}

export interface DailyLoginEntry {
  id: string;
  full_name: string;
  avatar_url: string | null;
  last_sign_in_at: string | null;
}

export interface DailyLoginStats {
  todayCount: number;
  recentCount: number;
  recentLogins: DailyLoginEntry[];
}

export async function fetchDailyLoginStats(): Promise<DailyLoginStats> {
  const res = await adminFetch("/admin/daily-logins");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<DailyLoginStats>;
}

export function relativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

// ─── IA Feedback ─────────────────────────────────────────────────────────────

export interface IaFeedbackItem {
  id: string;
  user_id: string;
  user_name: string;
  user_avatar: string | null;
  session_id: string | null;
  question: string;
  ai_response: string;
  type: "positive" | "negative";
  created_at: string;
}

export interface IaFeedbackTotals {
  total: number;
  positives: number;
  negatives: number;
}

export async function fetchIaFeedback(
  typeFilter?: "positive" | "negative"
): Promise<{ items: IaFeedbackItem[]; totals: IaFeedbackTotals }> {
  const params = new URLSearchParams();
  if (typeFilter) params.set("type", typeFilter);
  const res = await adminFetch(`/market-ai/admin/feedback?${params}`);
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json() as Promise<{ items: IaFeedbackItem[]; totals: IaFeedbackTotals }>;
}

// ─── IA de Mercado audit ─────────────────────────────────────────────────────

export type MarketAiAuditCode =
  | "explicit_entity_absent"
  | "explicit_year_ignored"
  | "specific_query_became_general"
  | "error_mixed_with_data"
  | "duplicate_blocks"
  | "repeated_corrections"
  | "charge_without_approved_receipt";

export interface MarketAiAuditCase {
  code: MarketAiAuditCode;
  severity: "warning" | "critical";
  message_index?: number;
  detail: string;
  finding_id: string;
  review_status: "pending" | "confirmed" | "false_positive" | "corrected";
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  manual_credit_adjustment: number | null;
}

export interface MarketAiAuditedSession {
  session_id: string;
  user_id: string;
  user_name: string;
  title: string;
  updated_at: string;
  cases: MarketAiAuditCase[];
}

export interface MarketAiAuditSnapshot {
  generated_at: string;
  since: string;
  sessions_scanned: number;
  sessions_flagged: number;
  critical_cases: number;
  warning_cases: number;
  by_code: Partial<Record<MarketAiAuditCode, number>>;
  review_counts: {
    pending: number;
    confirmed: number;
    false_positive: number;
    corrected: number;
  };
  sessions: MarketAiAuditedSession[];
}

export interface MarketAiValidationReceipt {
  created_at: string | null;
  question: string;
  pre_ok: boolean;
  post_ok: boolean;
  charged: boolean;
  reasons: string[];
}

export interface MarketAiAdminMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
  suggestions: string[];
}

export interface MarketAiAuditSessionDetail {
  session: {
    id: string;
    user_id: string;
    title: string;
    created_at: string;
    updated_at: string;
    user_name: string;
    user_email: string | null;
    active_plan: string;
    credits_spent: number | null;
    credits_remaining: number | null;
    credits_total: number | null;
    filtros: Record<string, unknown>;
  };
  messages: MarketAiAdminMessage[];
  audit: MarketAiAuditedSession | null;
  receipts: MarketAiValidationReceipt[];
  correction: {
    status: "not_available";
    answer: null;
    reason: string;
  };
}

async function parseAdminResponse<T>(res: Response, fallback: string): Promise<T> {
  if (res.ok) return res.json() as Promise<T>;
  const payload = await res.json().catch(() => null) as { error?: string } | null;
  throw new Error(payload?.error || `${fallback} (${res.status})`);
}

export async function fetchMarketAiAudit(options: {
  hours?: number;
  refresh?: boolean;
} = {}): Promise<MarketAiAuditSnapshot> {
  const params = new URLSearchParams();
  params.set("hours", String(options.hours ?? 12));
  if (options.refresh) params.set("refresh", "1");
  const res = await adminFetch(`/market-ai/admin/audit?${params.toString()}`);
  return parseAdminResponse<MarketAiAuditSnapshot>(res, "Erro ao carregar auditoria");
}

export async function fetchMarketAiAuditSession(id: string): Promise<MarketAiAuditSessionDetail> {
  const res = await adminFetch(`/market-ai/admin/sessions/${encodeURIComponent(id)}`);
  return parseAdminResponse<MarketAiAuditSessionDetail>(res, "Erro ao carregar sessão");
}

export async function updateMarketAiAuditFinding(
  findingId: string,
  input: {
    status: MarketAiAuditCase["review_status"];
    review_note: string | null;
    manual_credit_adjustment: number | null;
  }
): Promise<{ finding: {
  id: string;
  session_id: string;
  status: MarketAiAuditCase["review_status"];
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  manual_credit_adjustment: number | null;
} }> {
  const res = await adminFetch(`/market-ai/admin/audit/${encodeURIComponent(findingId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseAdminResponse(res, "Erro ao salvar revisão");
}

// ─── Brevo sync ───────────────────────────────────────────────────────────────
export async function syncBrevoContacts(): Promise<{ ok: boolean; synced?: number; error?: string }> {
  try {
    const res = await adminFetch("/admin/dashboard/brevo-sync", { method: "POST" });
    const data = await res.json() as any;
    if (!res.ok) return { ok: false, error: data?.error ?? "Erro desconhecido" };
    return { ok: true, synced: data.synced };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Falha de rede" };
  }
}

// ─── Event Registrations ───────────────────────────────────────────────────────
export interface EventRegistration {
  id: string;
  event_slug: string;
  name: string;
  email: string;
  whatsapp: string | null;
  company: string | null;
  created_at: string;
  brevo_synced_at: string | null;
  confirmation_email_sent_at: string | null;
  referral_link_id: string | null;
  referral_origin?: {
    status: "recorded" | "unrecorded" | "unavailable";
    label: string;
    code: string | null;
    detail: string;
  };
}

export interface EventRegistrationsSummary {
  total: number;
  brevoSynced: number;
  confirmationsSent: number;
}

export interface EventRegistrationsResponse {
  registrations: EventRegistration[];
  summary: EventRegistrationsSummary;
}

export async function fetchEventRegistrations(eventSlug: string, search: string = "", syncStatus: "all" | "synced" | "pending" = "all"): Promise<EventRegistrationsResponse> {
  const params = new URLSearchParams({ eventSlug });
  if (search) params.set("search", search);
  if (syncStatus && syncStatus !== "all") params.set("syncStatus", syncStatus);
  const res = await adminFetch(`/admin/event-registrations?${params.toString()}`);
  return parseAdminResponse<EventRegistrationsResponse>(res, "Erro ao carregar inscrições");
}

export async function syncEventRegistrationsToBrevo(eventSlug: string): Promise<{ success: boolean; total: number; synced: number; failed: number; error?: string }> {
  try {
    const res = await adminFetch("/admin/event-registrations/sync-brevo", {
      method: "POST",
      body: JSON.stringify({ eventSlug })
    });
    const data = await res.json() as any;
    if (!res.ok) return { success: false, total: 0, synced: 0, failed: 0, error: data?.error ?? "Erro desconhecido" };
    return {
      success: !!data.success,
      total: data.total ?? 0,
      synced: data.synced ?? 0,
      failed: data.failed ?? 0,
      error: data.success ? undefined : "Alguns contatos não puderam ser sincronizados",
    };
  } catch (e: any) {
    return { success: false, total: 0, synced: 0, failed: 0, error: e?.message ?? "Falha de rede" };
  }
}

export interface EventReferral {
  id: string;
  event_slug: string;
  code: string;
  display_name: string;
  role: "representative" | "ambassador";
  owner_user_id: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  owner: { id: string; full_name: string | null; username: string | null } | null;
  visits: number;
  registrations: number;
  /** Percentage points, e.g. 14.7 means 14.7%, not a 0–1 ratio. */
  conversionRate: number;
  url: string;
  salesUrl?: string;
  sales?: {
    closings: number; monthly: number; annual: number; renewals: number;
    initialPaidCents: number; renewalPaidCents: number; refundedCents: number; netCents: number;
  };
}

export interface EventReferralsResponse {
  referrals: EventReferral[];
  summary: { links: number; activeLinks: number; visits: number; registrations: number };
}

export async function fetchEventReferrals(eventSlug: string): Promise<EventReferralsResponse> {
  const res = await adminFetch(`/admin/event-referrals?eventSlug=${encodeURIComponent(eventSlug)}`);
  return parseAdminResponse<EventReferralsResponse>(res, "Erro ao carregar links rastreáveis");
}

export async function createEventReferral(input: {
  eventSlug: string;
  code: string;
  displayName: string;
  role: "representative" | "ambassador";
  ownerUserId?: string | null;
}): Promise<EventReferral> {
  const res = await adminFetch("/admin/event-referrals", {
    method: "POST",
    body: JSON.stringify(input),
  });
  const parsed = await parseAdminResponse<{ referral: EventReferral }>(res, "Erro ao criar link rastreável");
  return parsed.referral;
}

export async function updateEventReferral(
  id: string,
  input: Partial<{
    code: string;
    displayName: string;
    role: "representative" | "ambassador";
    ownerUserId: string | null;
    active: boolean;
  }>,
): Promise<EventReferral> {
  const res = await adminFetch(`/admin/event-referrals/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  const parsed = await parseAdminResponse<{ referral: EventReferral }>(res, "Erro ao atualizar link rastreável");
  return parsed.referral;
}

// ─── Finance ──────────────────────────────────────────────────────────────────

export interface FinanceOverview {
  apple_mrr_cents?: number;
  apple_unverified?: number;
  mrr_cents: number;
  received_month_cents: number;
  pending_cents: number;
  active_subscribers: number;
  active_courtesies: number;
  canceling_subscribers: number;
  failed_payments_month: number;
  currency: string;
}

export interface FinanceSubscriber {
  financial_verified?: boolean;
  user_id: string;
  full_name: string | null;
  username: string | null;
  email_masked: string | null;
  plan: string;
  source: string | null;
  subscription_status: string | null;
  amount_cents: number;
  interval: string | null;
  next_invoice_at: string | null;
  cancel_at_period_end: boolean;
  courtesy_until: string | null;
  last_payment_at: string | null;
}

export interface FinanceDetail {
  subscriber: FinanceSubscriber;
  subscription: {
    id_masked: string;
    status: string;
    cancel_at_period_end: boolean;
    current_period_end: string;
    created_at: string;
  } | null;
  balances: {
    search_remaining: number;
    search_total: number;
    ia_remaining: number;
    ia_total: number;
  } | null;
  fiscal_data: {
    name: string | null;
    email: string | null;
    phone: string | null;
    tax_ids: Array<{
      type: string;
      value: string;
      verification_status: string | null;
    }>;
    address: {
      line1: string | null;
      line2: string | null;
      city: string | null;
      state: string | null;
      postal_code: string | null;
      country: string | null;
    } | null;
  } | null;
  invoices: Array<{
    id: string;
    status: string;
    amount_paid_cents: number;
    amount_due_cents: number;
    currency: string;
    created_at: string;
    due_at: string | null;
    hosted_invoice_url: string | null;
    invoice_pdf: string | null;
  }>;
}

export async function fetchFinanceOverview(): Promise<{ overview: FinanceOverview; subscribers: FinanceSubscriber[] }> {
  const res = await adminFetch("/admin/finance/overview");
  if (!res.ok) throw new Error("Erro ao carregar visão geral financeira");
  return res.json();
}

export async function fetchFinanceSubscriber(userId: string): Promise<FinanceDetail> {
  const res = await adminFetch(`/admin/finance/subscribers/${userId}`);
  if (!res.ok) throw new Error("Erro ao carregar detalhes do assinante");
  return res.json();
}

export async function mutateFinanceSubscription(userId: string, action: "cancel_at_period_end" | "cancel_immediately" | "reactivate" | "resync"): Promise<void> {
  const res = await adminFetch(`/admin/finance/subscribers/${userId}/action`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
  if (!res.ok) {
    const errorBody = await res.text().catch(() => "");
    throw new Error(`Erro ao executar ação na assinatura. ${errorBody}`);
  }
}
