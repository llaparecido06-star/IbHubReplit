import { guardedFetch, getSessionSafe } from "./api/_shared";
import { API_URL } from "@/constants/backendConfig";

async function getAdminHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await getSessionSafe();
  const token = session?.access_token ?? "";
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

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

export interface IaCreditUsersResult {
  users: IaCreditUser[];
  schemaMissing: boolean;
  error: boolean;
}

export async function fetchIaCreditUsers(): Promise<IaCreditUsersResult> {
  try {
    const headers = await getAdminHeaders();
    const res = await guardedFetch(`${API_URL}/admin/ia-credits/users`, { headers });
    if (!res.ok) return { users: [], schemaMissing: false, error: true };
    const json = await res.json() as { users: IaCreditUser[]; schema_missing?: boolean };
    return { users: json.users ?? [], schemaMissing: !!json.schema_missing, error: false };
  } catch {
    return { users: [], schemaMissing: false, error: true };
  }
}

export async function adjustIaCredits(userId: string, amount: number): Promise<{ ok: boolean; credits_remaining?: number }> {
  const headers = await getAdminHeaders();
  const res = await guardedFetch(`${API_URL}/admin/users/${userId}/ia-credits`, {
    method: "POST",
    headers,
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) return { ok: false };
  return await res.json();
}

export async function fetchCreditDailyStats(days = 30): Promise<CreditDailyPoint[]> {
  try {
    const headers = await getAdminHeaders();
    const res = await guardedFetch(`${API_URL}/admin/credits/daily?days=${days}`, { headers });
    if (!res.ok) return [];
    const json = await res.json() as { daily: CreditDailyPoint[] };
    return json.daily ?? [];
  } catch {
    return [];
  }
}

export async function fetchCreditTopUsers(days = 30, limit = 20): Promise<CreditUserStat[]> {
  try {
    const headers = await getAdminHeaders();
    const res = await guardedFetch(`${API_URL}/admin/credits/top-users?days=${days}&limit=${limit}`, { headers });
    if (!res.ok) return [];
    const json = await res.json() as { users: CreditUserStat[] };
    return json.users ?? [];
  } catch {
    return [];
  }
}

export interface MarketAiAdminSession {
  id: string;
  user_id: string;
  filtros: any;
  title: string;
  created_at: string;
  updated_at: string;
  user_name?: string | null;
  user_email?: string | null;
  plan?: string | null;
}

export async function fetchMarketAiAdminSessions(audience: "all" | "clients" | "admins" = "all", limit = 25, offset = 0): Promise<{ sessions: MarketAiAdminSession[]; total: number; has_more: boolean }> {
  const headers = await getAdminHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset), audience });
  const res = await guardedFetch(`${API_URL}/market-ai/admin/sessions?${params}`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

export interface MarketAiAdminMessage {
  id: string;
  session_id: string;
  role: "system" | "user" | "assistant";
  content: string;
  created_at: string;
}

export interface MarketAiAdminStats {
  totals: {
    sessions: number;
    messages: number;
    users: number;
    credits_consumed: number;
  };
  top_users: Array<{
    user_id: string;
    name: string;
    sessions: number;
    messages: number;
    credits_remaining: number | null;
    credits_total: number | null;
  }>;
  by_direction: Record<string, number>;
  by_base: Record<string, number>;
  recent_sessions: MarketAiAdminSession[];
}

export async function fetchMarketAiAdminStats(): Promise<MarketAiAdminStats> {
  const headers = await getAdminHeaders();
  const res = await guardedFetch(`${API_URL}/market-ai/admin/stats`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

// ── MARKET AI AUDIT ────────────────────────────────────────────────────────────

export interface MarketAiAuditCase {
  finding_id: string;
  message_index: number;
  code: string;
  severity: "critical" | "warning" | "info";
  detail: string;
  review_status: "pending" | "confirmed" | "false_positive" | "corrected";
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  manual_credit_adjustment: number | null;
}

export interface MarketAiAuditedSession {
  session_id: string;
  title: string | null;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  updated_at: string;
  cases: MarketAiAuditCase[];
}

export interface MarketAiAuditSnapshot {
  sessions_scanned: number;
  sessions_flagged: number;
  critical_cases: number;
  warning_cases: number;
  by_code: Record<string, number>;
  review_counts: { pending: number; confirmed: number; false_positive: number; corrected: number };
  sessions: MarketAiAuditedSession[];
}

export async function fetchMarketAiAudit(params: { hours: number; refresh: boolean }): Promise<MarketAiAuditSnapshot> {
  const headers = await getAdminHeaders();
  const query = new URLSearchParams({ hours: String(params.hours), refresh: String(params.refresh) });
  const res = await guardedFetch(`${API_URL}/market-ai/admin/audit?${query}`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

export interface MarketAiValidationReceipt {
  created_at: string | null;
  question: string;
  pre_ok: boolean;
  post_ok: boolean;
  charged: boolean;
  reasons: string[];
}

export interface MarketAiAuditSessionDetail {
  session: {
    id: string;
    user_id: string;
    title: string | null;
    created_at: string;
    updated_at: string;
    user_name: string | null;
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
}

export async function fetchMarketAiAdminSessionDetail(id: string): Promise<MarketAiAuditSessionDetail> {
  const headers = await getAdminHeaders();
  const res = await guardedFetch(`${API_URL}/market-ai/admin/sessions/${encodeURIComponent(id)}`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

export async function fetchMarketAiAuditSession(id: string): Promise<MarketAiAuditSessionDetail> {
  const headers = await getAdminHeaders();
  const res = await guardedFetch(`${API_URL}/market-ai/admin/sessions/${encodeURIComponent(id)}`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

export async function updateMarketAiAuditFinding(
  findingId: string,
  updates: { status: string; review_note: string | null; manual_credit_adjustment: number | null }
): Promise<void> {
  const headers = await getAdminHeaders();
  const res = await guardedFetch(`${API_URL}/market-ai/admin/audit/${encodeURIComponent(findingId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
}

// ── IA FEEDBACK ────────────────────────────────────────────────────────────

export interface IaFeedbackItem {
  id: string;
  session_id: string | null;
  user_id: string;
  user_name: string;
  type: "positive" | "negative";
  question: string;
  ai_response: string;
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
  const headers = await getAdminHeaders();
  const params = new URLSearchParams();
  if (typeFilter) params.set("type", typeFilter);
  const res = await guardedFetch(`${API_URL}/market-ai/admin/feedback?${params}`, { headers });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return await res.json();
}

