import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { createHash } from "node:crypto";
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
}, "background");

export interface MarketAiAuditedSession {
  session_id: string;
  user_id: string;
  user_name: string;
  title: string | null;
  updated_at: string;
  cases: Array<MarketConversationAuditCase & {
    finding_id: string;
    review_status: "pending" | "confirmed" | "false_positive" | "corrected";
    review_note: string | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
    manual_credit_adjustment: number | null;
  }>;
}

export interface MarketAiAuditSnapshot {
  generated_at: string;
  since: string;
  sessions_scanned: number;
  sessions_flagged: number;
  critical_cases: number;
  warning_cases: number;
  by_code: Record<string, number>;
  review_counts: {
    pending: number;
    confirmed: number;
    false_positive: number;
    corrected: number;
  };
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
  review_counts: { pending: 0, confirmed: 0, false_positive: 0, corrected: 0 },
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
    snapshot = { ...snapshot, generated_at: new Date().toISOString(), since, sessions_scanned: 0, sessions_flagged: 0, critical_cases: 0, warning_cases: 0, by_code: {}, review_counts: { pending: 0, confirmed: 0, false_positive: 0, corrected: 0 }, sessions: [] };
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
  const detected: Array<{
    session: any;
    cases: Array<MarketConversationAuditCase & { finding_key: string }>;
  }> = [];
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
    detected.push({
      session: raw,
      cases: cases.map(item => ({
        ...item,
        finding_key: `${item.code}:${item.message_index ?? -1}:${createHash("sha256").update(item.detail).digest("hex").slice(0, 16)}`,
      })),
    });
  }
  const now = new Date().toISOString();
  const rawFindingRows = detected.flatMap(({ session, cases }) => cases.map(item => ({
    session_id: session.id,
    finding_key: item.finding_key,
    code: item.code,
    severity: item.severity,
    message_index: item.message_index ?? null,
    detail: item.detail,
    last_detected_at: now,
    updated_at: now,
  })));
  const findingRows = [...new Map(
    rawFindingRows.map(row => [`${row.session_id}:${row.finding_key}`, row]),
  ).values()];
  if (findingRows.length > 0) {
    const { error } = await supabaseAdmin
      .from("market_ai_audit_findings")
      .upsert(findingRows, { onConflict: "session_id,finding_key" });
    if (error) throw error;
  }
  const { data: storedFindings, error: storedFindingsError } = await supabaseAdmin
    .from("market_ai_audit_findings")
    .select("id, session_id, finding_key, status, review_note, reviewed_by, reviewed_at, manual_credit_adjustment")
    .in("session_id", ids);
  if (storedFindingsError) throw storedFindingsError;
  const storedByKey = new Map(
    (storedFindings ?? []).map((item: any) => [`${item.session_id}:${item.finding_key}`, item])
  );
  const reviewCounts = { pending: 0, confirmed: 0, false_positive: 0, corrected: 0 };
  const flagged: MarketAiAuditedSession[] = detected.map(({ session: raw, cases }) => ({
    session_id: raw.id,
    user_id: raw.user_id,
    user_name: userNames.get(String(raw.user_id)) ?? "Usuário sem nome",
    title: raw.title,
    updated_at: raw.updated_at,
    cases: cases.map(({ finding_key, ...item }) => {
      const stored: any = storedByKey.get(`${raw.id}:${finding_key}`);
      const status = (stored?.status ?? "pending") as keyof typeof reviewCounts;
      reviewCounts[status] += 1;
      return {
        ...item,
        finding_id: stored.id,
        review_status: status,
        review_note: stored.review_note ?? null,
        reviewed_by: stored.reviewed_by ?? null,
        reviewed_at: stored.reviewed_at ?? null,
        manual_credit_adjustment: stored.manual_credit_adjustment ?? null,
      };
    }),
  }));
  snapshot = {
    generated_at: new Date().toISOString(),
    since,
    sessions_scanned: ids.length,
    sessions_flagged: flagged.length,
    critical_cases: critical,
    warning_cases: warning,
    by_code: byCode,
    review_counts: reviewCounts,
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