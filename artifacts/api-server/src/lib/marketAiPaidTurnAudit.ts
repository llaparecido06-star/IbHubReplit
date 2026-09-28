import { createHash } from "node:crypto";

type Message = { id: string; role: string; content: string; paid_turn_id?: string | null };
type Usage = { id: string; paid_turn_id?: string | null; credits_used: number; session_id?: string };
type Turn = {
  turn_id: string; session_id: string; answer_content?: string | null;
  receipt?: Record<string, unknown> | null;
  user_message_id?: string | null; assistant_message_id?: string | null;
  usage_log_id?: string | null;
};

export function auditMarketAiPaidTurn(turn: Turn, messages: Message[], usage: Usage[]) {
  const linked = usage.filter(row => row.paid_turn_id === turn.turn_id);
  const exactAnswers = messages.filter(row => row.role === "assistant" && row.content === turn.answer_content);
  const receipt = turn.receipt ?? {};
  const hashMatches = typeof turn.answer_content === "string"
    && createHash("sha256").update(turn.answer_content).digest("hex") === receipt.answer_hash;
  const assistant = messages.find(row => row.id === turn.assistant_message_id);
  const user = messages.find(row => row.id === turn.user_message_id);
  const debit = usage.find(row => row.id === turn.usage_log_id);
  const hasIds = Boolean(turn.assistant_message_id || turn.user_message_id || turn.usage_log_id);
  const receiptIdsMatch = receipt.assistant_message_id === turn.assistant_message_id
    && receipt.user_message_id === turn.user_message_id
    && receipt.usage_log_id === turn.usage_log_id;
  const verified = Boolean(
    turn.assistant_message_id && turn.user_message_id && turn.usage_log_id
    && assistant?.paid_turn_id === turn.turn_id && assistant.content === turn.answer_content
    && user?.paid_turn_id === turn.turn_id && user.content === receipt.question
    && debit?.paid_turn_id === turn.turn_id && debit.credits_used === 1
    && debit.session_id === turn.session_id && linked.length === 1
    && hashMatches && receiptIdsMatch
  );
  const status = verified ? "verified"
    : hasIds ? "integrity_error"
    : linked.length === 0 && exactAnswers.length === 0 ? "legacy_missing_evidence"
    : linked.length !== 1 || linked[0]?.credits_used !== 1 || !hashMatches
      ? "legacy_incomplete"
      : exactAnswers.length > 1 ? "legacy_ambiguous_answer"
      : exactAnswers.length === 1 ? "legacy_text_match_only"
      : "legacy_incomplete";
  return {
    status,
    assistant_message_id: turn.assistant_message_id ?? null,
    user_message_id: turn.user_message_id ?? null,
    usage_log_id: turn.usage_log_id ?? null,
    linked_debits: linked.length,
    exact_answer_matches: exactAnswers.length,
    answer_hash_matches: hashMatches,
  };
}