/**
 * Private blind review workflow:
 *   MARKET_AI_PILOT_SEED=... node scripts/market-ai-pilot-review.mjs export /private/cases.json
 *   node scripts/market-ai-pilot-review.mjs report /private/labels.json
 * Never commit either file. Export includes private conversation text and
 * deliberately excludes arm; report reads labels only after review is frozen.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { writeFileSync, readFileSync } from "node:fs";

const [mode, path] = process.argv.slice(2);
if (!["export", "report"].includes(mode) || !path) throw new Error("Usage: market-ai-pilot-review.mjs export|report /private/file.json");
if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase service connection unavailable");
const db = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const load = async (table, columns, query) => {
  const { data, error } = await query(db.from(table).select(columns));
  if (error) throw new Error(`${table}: ${error.message}`);
  return data ?? [];
};
const events = [];
for (let offset = 0;; offset += 500) {
  const page = await load("market_ai_pilot_events",
    "id,session_id,arm,base,intent,complexity,response_kind,status_code,elapsed_ms,paid_turn_id,debit_valid,answer_digest,feedback,created_at",
    q => q.eq("version", "focused-v1").order("created_at").order("id").range(offset, offset + 499));
  events.push(...page);
  if (page.length < 500) break;
}
if (mode === "export") {
  if (!process.env.MARKET_AI_PILOT_SEED) throw new Error("Export needs the original pilot seed to pair messages");
  const hmac = text => createHash("sha256").update(process.env.MARKET_AI_PILOT_SEED).update("\0").update(text).digest("hex");
  const sessionCache = new Map();
  const cases = [];
  let unpaired = 0;
  // Stable ID ordering hides both assignment and cohort balance from reviewers.
  for (const event of events.sort((a, b) => a.id.localeCompare(b.id))) {
    if (!event.session_id || !event.answer_digest || event.status_code !== 200) continue;
    if (!sessionCache.has(event.session_id)) {
      const messages = await load("market_ai_messages", "id,role,content,created_at",
        q => q.eq("session_id", event.session_id).order("created_at").order("id").limit(1000));
      sessionCache.set(event.session_id, messages);
    }
    const messages = sessionCache.get(event.session_id);
    const matches = messages
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => message.role === "assistant"
        && hmac(message.content) === event.answer_digest
        && new Date(message.created_at).getTime() <= new Date(event.created_at).getTime() + 5000);
    if (matches.length !== 1) { unpaired++; continue; }
    const { message, index } = matches[0];
    const priorUser = messages.slice(0, index).reverse().find(m => m.role === "user");
    if (!priorUser) { unpaired++; continue; }
    cases.push({
      case_id: event.id,
      question: priorUser.content,
      answer: message.content,
      // Read only the short local context needed to adjudicate follow-ups.
      prior_context: messages.slice(Math.max(0, index - 5), index - 1).map(m => ({ role: m.role, content: m.content })),
      review: { useful_first_attempt: null, scope_correct: null, complete: null, avoidable_refusal: null, out_of_base: null, notes: "" },
    });
  }
  writeFileSync(path, JSON.stringify({ rubric: "Fill boolean review fields blind to arm; leave null when not verifiable. Preserve case_id. Do not infer numerical truth from plausible prose.", cases }, null, 2), { mode: 0o600, flag: "wx" });
  process.stdout.write(JSON.stringify({ exported: cases.length, unpaired, private_file_created: true }) + "\n");
} else {
  const review = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(review.cases)) throw new Error("Expected blind review cases array");
  const labels = new Map(review.cases.map(c => [c.case_id, c.review]));
  const firstBySession = new Map();
  const stepsBySession = new Map();
  for (const event of events.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    if (!event.session_id) continue;
    if (!firstBySession.has(event.session_id)) firstBySession.set(event.session_id, event);
    stepsBySession.set(event.session_id, [...(stepsBySession.get(event.session_id) ?? []), event]);
  }
  const percentile = (numbers, p) => {
    if (!numbers.length) return null;
    const sorted = numbers.slice().sort((a, b) => a - b);
    return sorted[Math.ceil(p * sorted.length) - 1];
  };
  const wilson = (successes, total) => {
    if (!total) return null;
    const z = 1.96, p = successes / total, denom = 1 + z * z / total;
    const center = (p + z * z / (2 * total)) / denom;
    const margin = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / denom;
    return [Math.max(0, center - margin), Math.min(1, center + margin)];
  };
  const groups = new Map();
  for (const [sessionId, first] of firstBySession) {
    const key = [first.arm, first.base, first.complexity, first.intent].join("|");
    const group = groups.get(key) ?? { arm: first.arm, base: first.base, complexity: first.complexity, intent: first.intent,
      sessions: 0, reviewed_first: 0, useful_first: 0, scope_reviewed: 0, scope_correct: 0,
      completeness_reviewed: 0, complete: 0, refusal_reviewed: 0, avoidable_refusal: 0,
      clarification_cycles_2_plus: 0, abandoned_after_clarification: 0, censored: 0, steps: [], wall_ms: [], server_ms: [],
      debit_events: 0, valid_debits: 0, invalid_debits: 0, positive: 0, negative: 0 };
    const turns = stepsBySession.get(sessionId);
    const firstAnswerIndex = turns.findIndex(e => e.response_kind === "answer" && e.status_code === 200);
    const terminal = firstAnswerIndex < 0 ? turns : turns.slice(0, firstAnswerIndex + 1);
    const label = labels.get(first.id);
    group.sessions++;
    if (label && typeof label.useful_first_attempt === "boolean") {
      group.reviewed_first++;
      group.useful_first += Number(label.useful_first_attempt);
    }
    if (label && typeof label.scope_correct === "boolean") {
      group.scope_reviewed++;
      group.scope_correct += Number(label.scope_correct === true);
    }
    if (label && typeof label.complete === "boolean") {
      group.completeness_reviewed++;
      group.complete += Number(label.complete === true);
    }
    if (label && typeof label.avoidable_refusal === "boolean") {
      group.refusal_reviewed++;
      group.avoidable_refusal += Number(label.avoidable_refusal === true);
    }
    group.out_of_base ??= { reviewed: 0, useful_first: 0 };
    if (label?.out_of_base === true && typeof label.useful_first_attempt === "boolean") {
      group.out_of_base.reviewed++;
      group.out_of_base.useful_first += Number(label.useful_first_attempt);
    }
    if (firstAnswerIndex >= 0) {
      group.steps.push(terminal.length);
      group.wall_ms.push(new Date(terminal.at(-1).created_at) - new Date(first.created_at) + first.elapsed_ms);
      group.server_ms.push(terminal.reduce((n, e) => n + e.elapsed_ms, 0));
    } else if (turns.at(-1).response_kind === "clarification") {
      if (Date.now() - new Date(turns.at(-1).created_at) >= 24 * 3600e3) group.abandoned_after_clarification++;
      else group.censored++;
    }
    if (turns.some((e, i) => i > 0 && e.response_kind === "clarification" && turns[i - 1].response_kind === "clarification")) group.clarification_cycles_2_plus++;
    for (const turn of turns) {
      if (turn.paid_turn_id) {
        group.debit_events++;
        group.valid_debits += Number(turn.debit_valid === true);
        group.invalid_debits += Number(turn.debit_valid === false);
      }
      group.positive += Number(turn.feedback === "positive");
      group.negative += Number(turn.feedback === "negative");
    }
    groups.set(key, group);
  }
  const summary = [...groups.values()].map(g => ({
    ...g, useful_first_ci95: wilson(g.useful_first, g.reviewed_first),
    out_of_base: { ...g.out_of_base, useful_first_ci95: wilson(g.out_of_base.reviewed ? g.out_of_base.useful_first : 0, g.out_of_base.reviewed) },
    steps_p50: percentile(g.steps, .5), steps_p95: percentile(g.steps, .95),
    wall_ms_p50: percentile(g.wall_ms, .5), wall_ms_p95: percentile(g.wall_ms, .95),
    server_ms_p50: percentile(g.server_ms, .5), server_ms_p95: percentile(g.server_ms, .95),
    steps: undefined, wall_ms: undefined, server_ms: undefined,
  }));
  const paired = new Map();
  for (const group of summary) {
    const key = [group.base, group.complexity, group.intent].join("|");
    paired.set(key, { ...paired.get(key), [group.arm]: group });
  }
  const comparisons = [...paired].flatMap(([stratum, arms]) => {
    if (!arms.control?.reviewed_first || !arms.focused?.reviewed_first) return [];
    const control = arms.control, focused = arms.focused;
    return [{
      stratum, control_n: control.reviewed_first, focused_n: focused.reviewed_first,
      useful_first_difference: focused.useful_first / focused.reviewed_first - control.useful_first / control.reviewed_first,
      // Conservative difference bound from two individual Wilson intervals.
      difference_ci95_conservative: [
        focused.useful_first_ci95[0] - control.useful_first_ci95[1],
        focused.useful_first_ci95[1] - control.useful_first_ci95[0],
      ],
    }];
  });
  process.stdout.write(JSON.stringify({ version: "focused-v1", event_count: events.length,
    events_without_session: events.filter(e => !e.session_id).length,
    labeled_cases: labels.size, strata: summary, comparisons }, null, 2) + "\n");
}