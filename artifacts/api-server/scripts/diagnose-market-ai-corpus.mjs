/**
 * Read-only, privacy-preserving corpus audit. Prints aggregate JSON only.
 * Usage: node scripts/diagnose-market-ai-corpus.mjs > /tmp/market-ai-diagnosis.json
 * Never persist raw questions, answers, identifiers or database credentials.
 */
import pg from "pg";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const cutoff = process.argv[2] ?? "2026-09-28T13:18:51Z";
if (!Number.isFinite(Date.parse(cutoff))) throw new Error("Invalid UTC cutoff");
// Download the project's CA certificate from Supabase Database settings.
// Never use rejectUnauthorized:false or trust a certificate obtained from an
// unverified connection to the same database (TOFU).
if (!process.env.MARKET_AI_AUDIT_CA_FILE) {
  throw new Error("MARKET_AI_AUDIT_CA_FILE must point to the trusted Supabase CA certificate");
}
const ca = readFileSync(process.env.MARKET_AI_AUDIT_CA_FILE, "utf8");
if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("Invalid CA certificate file");
if (!process.env.SUPABASE_DB_URL) throw new Error("SUPABASE_DB_URL is required");
const databaseUrl = new URL(process.env.SUPABASE_DB_URL);
if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) throw new Error("Expected a PostgreSQL URL");
// pg's connection-string parser can override the explicit TLS options when
// sslmode/sslrootcert appears in the URL; the audited CA must always win.
for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) databaseUrl.searchParams.delete(key);
const db = new pg.Client({
  connectionString: databaseUrl.toString(),
  ssl: { ca, rejectUnauthorized: true },
  connectionTimeoutMillis: 15000,
});
const tally = (rows, fn) => Object.fromEntries([...rows.reduce((m, row) => {
  for (const key of [fn(row)].flat()) m.set(key, (m.get(key) ?? 0) + 1);
  return m;
}, new Map())].sort((a, b) => b[1] - a[1]));
const norm = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const base = f => {
  const p = f?.pais ?? "";
  const d = f?.direcao ?? "";
  if (p === "Brasil") return ({ importacao: "Brasil importação", exportacao: "Brasil exportação", retail: "Brasil varejo", ideal360: "Ideal 360" })[d] ?? "Brasil/outro";
  return ["Global", "Argentina", "Chile", "Uruguai", "Colômbia", "Equador", "México", "Panamá", "Peru", "Rep. Dominicana"].includes(p)
    ? `${p} ${d || "indefinido"}` : "não identificada";
};
function language(s) {
  const t = norm(s);
  const pt = (t.match(/\b(?:qual|quais|como|voce|sobre|vinhos|mercado|preco|nao|os|dos|para)\b/g) ?? []).length;
  const es = (t.match(/\b(?:cuales|como|vinos|mercado|precio|cuanto|los|del|para)\b/g) ?? []).length;
  const en = (t.match(/\b(?:what|which|how|wine|market|price|the|and|for|please)\b/g) ?? []).length;
  if (Math.max(pt, es, en) < 2 || [pt, es, en].filter(v => v === Math.max(pt, es, en)).length > 1) return "indeterminado";
  return pt > es && pt > en ? "pt" : es > en ? "es" : "en";
}
function intent(q) {
  const t = norm(q);
  if (/^(?:sim|nao|yes|no|si|ok|isso|correcto|correto|confirmo|pode|continue|seguir)[.!?\s]*$/.test(t)) return "confirmação/correção curta";
  if (/\b(?:evolu|cresci|tendenc|histor|variac|yoy)\w*/.test(t)) return "evolução";
  if (/\b(?:compar|versus| vs | entre )\w*/.test(t)) return "comparação";
  if (/\b(?:ranking|top|principais|maiores|lider|share|participa)\w*/.test(t)) return "ranking/share";
  if (/\b(?:preco|price|precio|quanto custa)\b/.test(t)) return "preço";
  if (/\b(?:total|volume|valor|fob|cif|quanto foi)\b/.test(t)) return "total/métrica";
  if (/\b(?:resumo|destaque|perfil|oportunidade|shopper|relatorio)\b/.test(t)) return "documental/síntese";
  return "outro/indeterminado";
}
function signal(answer) {
  const t = norm(answer);
  if (!t.trim()) return "vazia";
  if (/\b(?:erro ao consultar|falha na consulta|inconsistencia tecnica|consulta nao disponivel|nao consegui gerar|internal server error|timeout|erro tecnico)\b/.test(t)) return "falha técnica aparente";
  if (/\b(?:nao encontrado na base|nao ha registros|sem dados|nao encontrei|nao localizei|nao consta|nao existem dados|nao consigo divulgar|fora da base|nao disponivel nesta base)\b/.test(t)) return "negativa/ausência aparente";
  if (/\b(?:voce quis dizer|poderia esclarecer|preciso que voce|qual(?:is)? (?:pais|periodo|metrica|dimensao|tipo|regiao)|confirme|confirma|para continuar|escolha uma|escolha entre|antes de consultar|deseja analisar)\b/.test(t) && !/(?:\d+[,.]\d+\s*%|^#{2,3} )/m.test(t)) return "esclarecimento/confirmação aparente";
  return "resposta sem sinal de falha";
}
function shape(q) {
  const t = norm(q);
  const slots = [/\b20\d{2}\b|\b(?:mes|ano|ultimos|periodo)\b/, /\b(?:chile|argentina|brasil|franca|portugal|espanha|mexico|peru|global)\b/, /\b(?:marca|produtor|rotulo|distribuidor|importador|exportador|uva|regiao|doc)\b/, /\b(?:fob|cif|volume|valor|preco|share|c9l)\b/].filter(re => re.test(t)).length;
  return { size: q.length <= 60 ? "curta ≤60" : q.length <= 180 ? "média 61–180" : "longa >180",
    complexity: /(?:\be\b|\band\b|\by\b|\bcompar|;)/.test(t) && slots >= 2 ? "composta provável" : slots >= 2 ? "multifiltro provável" : "simples/indeterminada" };
}
const responseHash = a => createHash("sha256").update(a).digest("hex");
const rec = v => Array.isArray(v?._marketAiValidationReceipts) ? v._marketAiValidationReceipts : [];

try {
  await db.connect();
  await db.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const queries = [
    "select id, filtros, created_at from market_ai_sessions where created_at <= $1",
    "select id, session_id, role, content, created_at from market_ai_messages where created_at <= $1 order by session_id, created_at, case role when 'user' then 0 else 1 end, id",
    "select session_id, type, question, ai_response from market_ai_feedback where created_at <= $1",
    "select session_id, paid_turn_id, credits_used from ai_credit_usage_log where credit_type='market_ia' and created_at <= $1",
    "select turn_id, session_id, receipt, answer_content from market_ai_paid_turns where created_at <= $1",
  ];
  const results = [];
  for (const query of queries) results.push(await db.query(query, [cutoff]));
  const [sessionsResult, messagesResult, feedbackResult, usageResult, turnsResult] = results;
  const sessions = new Map(sessionsResult.rows.map(v => [v.id, v]));
  const grouped = new Map();
  for (const msg of messagesResult.rows) {
    if (!sessions.has(msg.session_id)) continue;
    const list = grouped.get(msg.session_id) ?? [];
    list.push(msg);
    grouped.set(msg.session_id, list);
  }
  const pairs = [];
  let orphans = 0, multipleAssistants = 0, introMessages = 0;
  for (const [id, msgs] of grouped) {
    let pending = null, lastAnswer = "";
    for (const msg of msgs) {
      if (msg.role === "user") {
        if (pending) orphans++;
        pending = msg;
      } else if (msg.role === "assistant") {
        if (!pending) { introMessages++; continue; }
        const q = pending.content ?? "", a = msg.content ?? "";
        if (pending.created_at.getTime() !== msg.created_at.getTime()) {
          throw new Error("Message pairing assumption failed: timestamps differ");
        }
        const row = { id, q, a, qid: pending.id, aid: msg.id,
          period: pending.created_at.toISOString().slice(0, 7),
          base: base(sessions.get(id).filtros), lang: language(q), intent: intent(q), ...shape(q),
          response: signal(a), repeatedAnswer: a === lastAnswer && !!a,
          repeatedQuestion: pairs.length && pairs.at(-1).id === id && norm(pairs.at(-1).q).trim() === norm(q).trim(),
          assistantAt: msg.created_at,
        };
        pairs.push(row);
        lastAnswer = a;
        pending = null;
      } else multipleAssistants++;
    }
    if (pending) orphans++;
  }
  const risks = pairs.filter(x => x.response !== "resposta sem sinal de falha" || x.repeatedAnswer || x.repeatedQuestion);
  const positives = pairs.filter(x => !risks.includes(x));
  const perSession = new Map();
  for (const row of pairs) {
    const list = perSession.get(row.id) ?? [];
    list.push(row);
    perSession.set(row.id, list);
  }
  const first = [...perSession.values()].map(rows => rows[0]);
  const clarificationCycles = [...perSession.values()].map(rows => {
    let longest = 0, current = 0;
    for (const row of rows) {
      current = row.response === "esclarecimento/confirmação aparente" ? current + 1 : 0;
      longest = Math.max(longest, current);
    }
    return longest;
  });
  // Deterministic representative cases from each base, response, intent and size cell.
  const cells = new Map();
  for (const x of positives) {
    const k = `${x.base}|${x.lang}|${x.intent}|${x.size}`;
    if (!cells.has(k)) cells.set(k, x);
  }
  const paidById = new Map(turnsResult.rows.map(x => [x.turn_id, x]));
  const usageByTurn = new Map();
  for (const log of usageResult.rows) if (log.paid_turn_id) {
    const list = usageByTurn.get(log.paid_turn_id) ?? [];
    list.push(log);
    usageByTurn.set(log.paid_turn_id, list);
  }
  const paidChecks = turnsResult.rows.map(turn => {
    const receipt = turn.receipt ?? {};
    const logs = usageByTurn.get(turn.turn_id) ?? [];
    const answers = pairs.filter(x => x.id === turn.session_id && x.a === turn.answer_content);
    return {
      logs: logs.length, exactAnswers: answers.length,
      approved: receipt.pre_ok === true && receipt.post_ok === true && receipt.charged === true,
      answerHashMatch: receipt.answer_hash === responseHash(turn.answer_content ?? ""),
      sessionMatch: logs.every(log => log.session_id === turn.session_id),
      amount: logs.reduce((n, log) => n + log.credits_used, 0),
    };
  });
  const feedbackMatches = feedbackResult.rows.map(item => {
    const matches = pairs.filter(x => x.id === item.session_id && x.q === item.question && x.a === item.ai_response);
    return { type: item.type, exact: matches.length === 1, ambiguous: matches.length > 1 };
  });
  const flagsByBase = tally(risks, x => x.base);
  const shard = x => createHash("sha256").update(x.qid).digest()[0] % 4;
  const breakdown = keys => pairs.reduce((acc, x) => {
    const k = keys.map(key => x[key]).join(" / ");
    const item = acc[k] ?? { total: 0, negative: 0, clarification: 0, technical: 0, repetition: 0 };
    item.total++;
    if (x.response === "negativa/ausência aparente") item.negative++;
    if (x.response === "esclarecimento/confirmação aparente") item.clarification++;
    if (["falha técnica aparente", "vazia"].includes(x.response)) item.technical++;
    if (x.repeatedAnswer || x.repeatedQuestion) item.repetition++;
    acc[k] = item;
    return acc;
  }, {});
  const output = {
    cutoff, snapshot: "repeatable-read read-only", sessions: sessionsResult.rowCount, messages: messagesResult.rowCount, paired: pairs.length,
    unmatchedUserMessages: orphans, assistantWithoutPendingUser: introMessages, otherRoles: multipleAssistants,
    byBase: breakdown(["base"]), byMonth: breakdown(["period"]), byLanguage: breakdown(["lang"]),
    byIntent: breakdown(["intent"]), bySize: breakdown(["size"]), byComplexity: breakdown(["complexity"]),
    byBaseMonth: breakdown(["base", "period"]),
    risks: { count: risks.length, byBase: flagsByBase, bySignal: tally(risks, x => [x.response, ...(x.repeatedAnswer ? ["repeated answer"] : []), ...(x.repeatedQuestion ? ["repeated question"] : [])]) },
    reviewShardCounts: Array.from({ length: 4 }, (_, i) => ({
      shard: i, flagged: risks.filter(x => shard(x) === i).length,
      controls: [...cells.values()].filter(x => shard(x) === i).length,
    })),
    firstAttempt: { sessionsWithPairs: first.length, withApparentAnswer: first.filter(x => x.response === "resposta sem sinal de falha").length,
      clarification: first.filter(x => x.response === "esclarecimento/confirmação aparente").length,
      negative: first.filter(x => x.response === "negativa/ausência aparente").length,
      technicalOrEmpty: first.filter(x => ["falha técnica aparente", "vazia"].includes(x.response)).length,
      sessionsWithTwoOrMoreConsecutiveClarifications: clarificationCycles.filter(n => n >= 2).length },
    successSample: { deterministicStrata: cells.size, sampled: cells.size, strategy: "one per base × language × intent × size, not a random population estimate" },
    feedback: { total: feedbackResult.rowCount, types: tally(feedbackResult.rows, x => x.type), exactUnique: feedbackMatches.filter(x => x.exact).length, ambiguous: feedbackMatches.filter(x => x.ambiguous).length },
    usage: { total: usageResult.rowCount, withSession: usageResult.rows.filter(x => x.session_id).length,
      withoutSession: usageResult.rows.filter(x => !x.session_id).length,
      withPaidTurn: usageResult.rows.filter(x => x.paid_turn_id).length,
      legacySessionOnly: usageResult.rows.filter(x => x.session_id && !x.paid_turn_id).length,
      paidTurns: turnsResult.rowCount, paidTurnsWithOneLogAndAnswer: paidChecks.filter(x => x.logs === 1 && x.exactAnswers === 1 && x.sessionMatch).length,
      paidTurnsWithoutUniqueAnswer: paidChecks.filter(x => x.exactAnswers !== 1).length,
      approvedWithMatchedHash: paidChecks.filter(x => x.approved && x.answerHashMatch).length,
      anomalyBreakdown: {
        noLog: paidChecks.filter(x => x.logs === 0).length,
        multipleLogs: paidChecks.filter(x => x.logs > 1).length,
        amountNotOne: paidChecks.filter(x => x.logs && x.amount !== 1).length,
        receiptNotApproved: paidChecks.filter(x => !x.approved).length,
        answerHashMismatch: paidChecks.filter(x => !x.answerHashMatch).length,
        sessionMismatch: paidChecks.filter(x => !x.sessionMatch).length,
        noAnswerMatch: paidChecks.filter(x => x.exactAnswers === 0).length,
        multipleAnswerMatches: paidChecks.filter(x => x.exactAnswers > 1).length,
      },
      anomalousPaidTurns: paidChecks.filter(x => x.logs !== 1 || x.amount !== 1 || !x.approved || !x.answerHashMatch || !x.sessionMatch || x.exactAnswers !== 1).length,
      orphanTurnLogs: usageResult.rows.filter(x => x.paid_turn_id && !paidById.has(x.paid_turn_id)).length },
  };
  console.log(JSON.stringify(output, null, 2));
  await db.query("ROLLBACK");
} catch (error) {
  console.error("Audit failed:", error.message);
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
}