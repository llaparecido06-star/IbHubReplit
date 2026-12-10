// Persistência de sessões e mensagens do chat.
import { type SessionFiltros } from "./marketAiQueryBasics.js";
import { PAIS_LABELS, toSlug } from "./marketAiRouter.js";
import { supabaseAdmin } from "./marketAiClients.js";
import OpenAI from "openai";
import { type ValidatedRankingIntent, parseStoredValidatedRankingIntent } from "./marketAiIntent.js";
import { type MarketAiPaidTurnReceipt } from "./marketAiPaidTurn.js";
import { logger } from "./logger.js";

/** Build session title from filtros */
export function buildSessionTitle(filtros: SessionFiltros, createdAt?: string): string {
  const parts: string[] = [];
  if (filtros.produtos?.length) parts.push(filtros.produtos.slice(0, 2).join(", "));
  if (filtros.pais) parts.push(PAIS_LABELS[toSlug(filtros.pais)] ?? filtros.pais);
  if (filtros.direcao && filtros.direcao !== "ideal360" && filtros.direcao !== "retail") {
    parts.push(filtros.direcao === "importacao" ? "Importação" : "Exportação");
  }
  if (filtros.direcao === "ideal360") parts.push("Ideal 360°");
  if (filtros.direcao === "retail") parts.push("Preço Retail");
  if (filtros.source === "global") parts.push("Global");
  if (filtros.periodo) parts.push(filtros.periodo);
  if (createdAt) {
    const d = new Date(createdAt);
    parts.push(`${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`);
  }
  return parts.join(" · ") || "Sessão sem título";
}

export async function upsertSession(
  sessionId: string | null,
  userId: string,
  filtros: SessionFiltros,
): Promise<string> {
  if (sessionId) {
    // Verify ownership
    const { data } = await supabaseAdmin
      .from("market_ai_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      await supabaseAdmin
        .from("market_ai_sessions")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", sessionId);
      return sessionId;
    }
  }
  // Create new session
  const title = buildSessionTitle(filtros, new Date().toISOString());
  const { data: session } = await supabaseAdmin
    .from("market_ai_sessions")
    .insert({ user_id: userId, filtros, title })
    .select("id")
    .single();
  return (session as any).id;
}

export async function saveMessages(sessionId: string, userContent: string, assistantContent: string): Promise<void> {
  // Check if this is the first exchange — if so, update session title with the question
  const { count } = await supabaseAdmin
    .from("market_ai_messages")
    .select("id", { count: "exact", head: true })
    .eq("session_id", sessionId);
  const isFirst = (count ?? 0) === 0;

  const { error: insertError } = await supabaseAdmin.from("market_ai_messages").insert([
    { session_id: sessionId, role: "user",      content: userContent },
    { session_id: sessionId, role: "assistant", content: assistantContent },
  ]);
  if (insertError) throw insertError;

  if (isFirst) {
    const title = userContent.length > 80 ? userContent.slice(0, 77) + "…" : userContent.trim();
    const { error: titleError } = await supabaseAdmin
      .from("market_ai_sessions")
      .update({ title })
      .eq("id", sessionId);
    if (titleError) throw titleError;
  }
}

export async function loadHistory(sessionId: string, userId: string): Promise<OpenAI.Chat.ChatCompletionMessageParam[]> {
  if (!sessionId) return [];
  // Ownership: só carrega histórico se a sessão pertencer ao usuário autenticado
  const { data: owner } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("user_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (!owner || (owner as any).user_id !== userId) return [];
  const { data } = await supabaseAdmin
    .from("market_ai_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(20);
  return (data ?? []).map((m: any) => ({ role: m.role, content: m.content }));
}

export async function loadSessionValidatedIntent(
  sessionId: string | undefined,
  userId: string,
  tableName: string,
): Promise<ValidatedRankingIntent | null> {
  if (!sessionId) return null;
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  return parseStoredValidatedRankingIntent((data as any)?.filtros?._validatedRankingIntent, tableName);
}

export async function appendSessionValidationReceipt(
  sessionId: string,
  userId: string,
  receipt: MarketAiPaidTurnReceipt,
): Promise<void> {
  const { data: appended, error: appendError } = await supabaseAdmin.rpc(
    "append_market_ai_validation_receipt" as any,
    { p_session_id: sessionId, p_user_id: userId, p_receipt: receipt },
  );
  if (!appendError && appended === true) return;
  logger.warn({ error: appendError?.message }, "market-ai validation receipt atomic append unavailable; using compatibility fallback");
  const { data } = await supabaseAdmin
    .from("market_ai_sessions")
    .select("filtros")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return;
  const filtros = (data as any).filtros ?? {};
  const previous = Array.isArray(filtros._marketAiValidationReceipts)
    ? filtros._marketAiValidationReceipts
    : [];
  await supabaseAdmin
    .from("market_ai_sessions")
    .update({
      filtros: {
        ...filtros,
        _marketAiValidationReceipts: [...previous, receipt].slice(-200),
      },
    })
    .eq("id", sessionId)
    .eq("user_id", userId);
}
