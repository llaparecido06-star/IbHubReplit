/**
 * Read-only adjudication of paid turns with neither linked debit nor matching
 * stored answer. Prints separate, anonymous findings; never guesses a match,
 * updates a wallet or includes private conversation text/identifiers.
 * Run with the service-role environment already configured for the API.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Supabase service connection unavailable");
const db = createClient(url, key, { auth: { persistSession: false } });
const cutoff = "2026-09-28T13:18:51Z";
const load = async (table, columns, filter) => {
  const { data, error } = await filter(db.from(table).select(columns));
  if (error) throw new Error(`${table}: ${error.message}`);
  return data ?? [];
};
const turns = await load("market_ai_paid_turns",
  "turn_id,session_id,receipt,answer_content,created_at",
  q => q.lte("created_at", cutoff).order("created_at").limit(1000));
const findings = [];
for (const turn of turns) {
  const usage = await load("ai_credit_usage_log", "id,credits_used,session_id,created_at",
    q => q.eq("paid_turn_id", turn.turn_id).eq("credit_type", "market_ia").lte("created_at", cutoff));
  if (usage.length) continue;
  const messages = await load("market_ai_messages", "id,role,content,created_at",
    q => q.eq("session_id", turn.session_id).eq("role", "assistant").lte("created_at", cutoff));
  if (messages.some(message => message.content === turn.answer_content)) continue;
  const receipt = turn.receipt ?? {};
  const hash = value => createHash("sha256").update(value).digest("hex");
  findings.push({
    case: findings.length + 1,
    receipt_approved: receipt.pre_ok === true && receipt.post_ok === true && receipt.charged === true,
    stored_answer_present: typeof turn.answer_content === "string",
    stored_answer_hash_matches: typeof turn.answer_content === "string"
      && hash(turn.answer_content) === receipt.answer_hash,
    linked_debit_count: usage.length,
    identical_session_answer_count: 0,
    session_assistant_count: messages.length,
    // A session-only legacy debit is not evidence for this particular turn.
    conclusion: "not_reconciled_do_not_adjust_balance",
  });
}
console.log(JSON.stringify({ cutoff, separately_reviewed: findings.length, findings }, null, 2));