import { createClient } from "@supabase/supabase-js";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import {
  auditMarketAiConversation,
  parseStoredValidatedRankingIntent,
  type MarketConversationAuditCase,
  type StoredMarketValidationReceipt,
} from "../lib/marketAiIntent.js";

const supabaseAdmin = createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export interface MarketAiAuditedSession {
  session_id: string;
  user_id: string;
  user_name: string;
  title: string | null;
  updated_at: string;
  cases: MarketConversationAuditCase[];
}

export interface MarketAiAuditSnapshot {
  generated_at: string;
  since: string;
  sessions_scanned: number;
  sessions_flagged: number;
  critical_cases: number;
  warning_cases: number;
  by_code: Record<string, number>;
  sessions: MarketAiAuditedSession[];
}

let snapshot: MarketAiAuditSnapshot = {
  generated_at: new Date(0).toISOString(),
  since: new Date(0).toISOString(),
  sessions_scanned: 0,
  sessions_flagged: 0,
  critical_cases: 0,
  warning_cases: 0,
  by_code: {},
  sessions: [],
};

export function getMarketAiAuditSnapshot(): MarketAiAuditSnapshot {
  return snapshot;
}

export async function marketAiConversationAuditJob(hours = 12): Promise<MarketAiAuditSnapshot> {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const sessions: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabaseAdmin
      .from("market_ai_sessions")
      .select("id, user_id, title, filtros, updated_at")
      .gte("updated_at", since)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + 499);
    if (error) throw error;
    sessions.push(...(data ?? []));
    if ((data ?? []).length < 500) break;
  }
  const ids = sessions.map((session: any) => session.id);
  if (ids.length === 0) {
    snapshot = { ...snapshot, generated_at: new Date().toISOString(), since, sessions_scanned: 0, sessions_flagged: 0, critical_cases: 0, warning_cases: 0, by_code: {}, sessions: [] };
    return snapshot;
  }
  const [messagesResult, usageResult] = await Promise.all([
    supabaseAdmin.from("market_ai_messages").select("session_id, role, content, created_at").in("session_id", ids).gte("created_at", since).order("created_at", { ascending: true }),
    supabaseAdmin.from("ai_credit_usage_log").select("session_id, credits_used, created_at").in("session_id", ids).eq("credit_type", "market_ia").gte("created_at", since),
  ]);
  if (messagesResult.error) throw messagesResult.error;
  if (usageResult.error) throw usageResult.error;
  const userIds = [...new Set(sessions.map((session: any) => String(session.user_id)).filter(Boolean))];
  const [profilesByIdResult, profilesByUserIdResult] = await Promise.all([
    supabaseAdmin.from("profiles").select("id, user_id, full_name, username").in("id", userIds),
    supabaseAdmin.from("profiles").select("id, user_id, full_name, username").in("user_id", userIds),
  ]);
  if (profilesByIdResult.error) throw profilesByIdResult.error;
  if (profilesByUserIdResult.error) throw profilesByUserIdResult.error;
  const userNames = new Map<string, string>();
  for (const profile of [...(profilesByIdResult.data ?? []), ...(profilesByUserIdResult.data ?? [])] as any[]) {
    const name = String(profile.full_name ?? profile.username ?? "").trim();
    if (!name) continue;
    if (profile.id) userNames.set(String(profile.id), name);
    if (profile.user_id) userNames.set(String(profile.user_id), name);
  }
  const messagesBySession = new Map<string, Array<{ role: string; content: string }>>();
  for (const message of messagesResult.data ?? []) {
    const list = messagesBySession.get((message as any).session_id) ?? [];
    list.push({ role: String((message as any).role), content: String((message as any).content ?? "") });
    messagesBySession.set((message as any).session_id, list);
  }
  const usageBySession = new Map<string, number>();
  for (const usage of usageResult.data ?? []) {
    const id = String((usage as any).session_id);
    const amount = Number((usage as any).credits_used);
    if (Number.isFinite(amount) && amount > 0) {
      usageBySession.set(id, (usageBySession.get(id) ?? 0) + amount);
    }
  }
  const flagged: MarketAiAuditedSession[] = [];
  const byCode: Record<string, number> = {};
  let critical = 0;
  let warning = 0;
  for (const session of sessions) {
    const raw = session as any;
    const cases = auditMarketAiConversation({
      messages: messagesBySession.get(raw.id) ?? [],
      intent: parseStoredValidatedRankingIntent(raw.filtros?._validatedRankingIntent, "market_brasil_imports"),
      receipts: Array.isArray(raw.filtros?._marketAiValidationReceipts)
        ? (raw.filtros._marketAiValidationReceipts as StoredMarketValidationReceipt[])
          .filter(receipt => receipt.created_at >= since)
        : [],
      usageCount: usageBySession.get(raw.id) ?? 0,
    });
    if (!cases.length) continue;
    for (const item of cases) {
      byCode[item.code] = (byCode[item.code] ?? 0) + 1;
      if (item.severity === "critical") critical += 1;
      else warning += 1;
    }
    flagged.push({
      session_id: raw.id,
      user_id: raw.user_id,
      user_name: userNames.get(String(raw.user_id)) ?? "Usuário sem nome",
      title: raw.title,
      updated_at: raw.updated_at,
      cases,
    });
  }
  snapshot = {
    generated_at: new Date().toISOString(),
    since,
    sessions_scanned: ids.length,
    sessions_flagged: flagged.length,
    critical_cases: critical,
    warning_cases: warning,
    by_code: byCode,
    sessions: flagged,
  };
  logger.info({
    sessionsScanned: snapshot.sessions_scanned,
    sessionsFlagged: snapshot.sessions_flagged,
    criticalCases: critical,
    warningCases: warning,
  }, "market-ai conversation audit completed");
  return snapshot;
}