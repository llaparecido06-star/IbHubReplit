#!/usr/bin/env node
/**
 * Export only the 759 newest user turns, with a bounded same-session context.
 * The default output is /tmp; writing inside the workspace requires --output.
 */
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const outputIndex = args.indexOf("--output");
const output = outputIndex >= 0 ? args[outputIndex + 1] : `/tmp/market-ai-regression-759-${process.pid}.json`;
const contextTurns = Math.min(2, Math.max(0, Number(args[args.indexOf("--context-turns") + 1] ?? 2) || 2));
if (outputIndex >= 0 && (!output || output.startsWith("/tmp/") === false) && !args.includes("--allow-workspace-output")) {
  throw new Error("Workspace output requires --allow-workspace-output; default output is /tmp");
}

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Supabase environment is not configured");
const db = createClient(url, key, { auth: { persistSession: false } });

const redactPatterns = [
  { re: /[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu, value: "[REDACTED_EMAIL]" },
  { re: /\b(?:\+?\d[\s().-]*){8,}\b/gu, value: "[REDACTED_PHONE]" },
  { re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, value: "[REDACTED_IP]" },
  { re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu, value: "[REDACTED_UUID]" },
  { re: /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/g, value: "[REDACTED_TOKEN]" },
  { re: /\b(?:sk|rk|pk)[-_][\w-]{12,}\b/giu, value: "[REDACTED_SECRET]" },
  { re: /\b(?:cpf|cnpj)\s*[:#-]?\s*\d[\d./ -]{8,}\d/giu, value: "[REDACTED_DOCUMENT]" },
  { re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, value: "[REDACTED_DOCUMENT]" },
  { re: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, value: "[REDACTED_DOCUMENT]" },
  { re: /\b(?:rua|avenida|av\.?|alameda|travessa|estrada|rodovia|praça)\s+[\p{L}0-9][\p{L}0-9 .'-]{2,}\s*,?\s*\d+\b/giu, value: "[REDACTED_ADDRESS]" },
  { re: /\bcep\s*[:=-]?\s*\d{5}-?\d{3}\b/giu, value: "[REDACTED_ADDRESS]" },
  { re: /\b(?:meu\s+nome\s+[ée]|nome\s+completo|cliente|usuário|consumidor|pessoa)\s*[:=-]?\s*[\p{L}'-]+(?:\s+[\p{L}'-]+){1,3}/giu, value: "[REDACTED_PERSON]" },
];

function sanitizeText(input) {
  let text = String(input ?? "").normalize("NFC");
  const removed = new Set();
  for (const { re, value } of redactPatterns) {
    if (re.test(text)) removed.add(value.slice(10, -1).toLowerCase());
    re.lastIndex = 0;
    text = text.replace(re, value);
  }
  return { text: text.replace(/\s{2,}/g, " ").trim(), removed: [...removed].sort() };
}

const selectorKeys = new Set([
  "pais", "pais_origem", "pais_destino", "direcao", "produtos", "produto",
  "mercado", "modalidade", "submercado", "incoterm", "moeda", "unidade",
]);
function sanitizeSelectors(raw) {
  const result = {};
  const removed = new Set();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { result, removed };
  for (const [key, value] of Object.entries(raw)) {
    if (!selectorKeys.has(key) || key.startsWith("_")) continue;
    if (typeof value === "string") {
      const clean = sanitizeText(value);
      result[key] = clean.text;
      clean.removed.forEach(item => removed.add(item));
    } else if (Array.isArray(value) && value.every(item => typeof item === "string")) {
      result[key] = value.map(item => sanitizeText(item).text);
    }
  }
  return { result, removed };
}

function statusFor(question) {
  if (/^\s*(?:alterar pesquisa|refazer|corrigir|cancelar|confirmar(?: e consultar)?|sim|não|nao)\s*[.!?]*\s*$/iu.test(question)) return "control";
  if (/(?:não entendi|nao entendi|pode explicar|o que você quis dizer|qual período|qual periodo)\b/iu.test(question)) return "clarification";
  if (question.trim().length < 3) return "no_valid_query";
  return "unreviewed";
}

const { data: newest, error: newestError } = await db
  .from("market_ai_messages")
  .select("id,session_id,created_at,content")
  .eq("role", "user")
  .order("created_at", { ascending: false })
  .order("id", { ascending: false })
  .limit(759);
if (newestError) throw newestError;
if (!newest || newest.length !== 759) throw new Error(`Expected 759 user interactions, received ${newest?.length ?? 0}`);
const selected = [...newest].reverse();
const sessionIds = [...new Set(selected.map(row => row.session_id))];

const sessions = new Map();
for (let offset = 0; offset < sessionIds.length; offset += 100) {
  const { data, error } = await db.from("market_ai_sessions").select("id,filtros").in("id", sessionIds.slice(offset, offset + 100));
  if (error) throw error;
  for (const row of data ?? []) sessions.set(row.id, row);
}

const messagesBySession = new Map();
for (let offset = 0; offset < sessionIds.length; offset += 100) {
  const { data, error } = await db.from("market_ai_messages")
    .select("id,session_id,role,content,created_at")
    .in("session_id", sessionIds.slice(offset, offset + 100))
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;
  for (const row of data ?? []) {
    if (!messagesBySession.has(row.session_id)) messagesBySession.set(row.session_id, []);
    messagesBySession.get(row.session_id).push(row);
  }
}

const cases = [];
for (let index = 0; index < selected.length; index++) {
  const row = selected[index];
  const question = sanitizeText(row.content);
  const sessionMessages = messagesBySession.get(row.session_id) ?? [];
  const messageIndex = sessionMessages.findIndex(item => item.id === row.id);
  const context = [];
  for (const prior of sessionMessages.slice(Math.max(0, messageIndex - contextTurns), messageIndex)) {
    const clean = sanitizeText(prior.content);
    if (clean.text) context.push({ role: prior.role, text: clean.text });
  }
  const selectors = sanitizeSelectors(sessions.get(row.session_id)?.filtros);
  const removed = new Set([...question.removed, ...selectors.removed]);
  const status = statusFor(question.text);
  cases.push({
    id: `case-${String(index + 1).padStart(3, "0")}-${row.created_at.slice(0, 16).replace(/[-:T]/g, "")}`,
    question: question.text || "[REDACTED_EMPTY_QUERY]",
    ...(context.length ? { context } : {}),
    ...(Object.keys(selectors.result).length ? { base_selectors: selectors.result } : {}),
    sanitization: { sanitized: true, removed_fields: [...removed].sort() },
    expected: { status, plan: null, confirmation_required: null, charge: null, answer: null },
  });
}

const corpus = {
  version: 1,
  expected_count: cases.length,
  source: {
    selected_count: cases.length,
    source_role: "user",
    newest_created_at: selected.at(-1).created_at,
    oldest_created_at: selected[0].created_at,
  },
  provenance: {
    source_type: "historical_export",
    sanitized: true,
    schema_revision: "stage4-extractor-v1",
    no_person_user_ids: true,
  },
  cases,
};
await writeFile(output, `${JSON.stringify(corpus, null, 2)}\n`, "utf8");
console.log(JSON.stringify({
  output,
  selected_count: cases.length,
  distinct_sessions: sessionIds.length,
  newest_created_at: selected.at(-1).created_at,
  oldest_created_at: selected[0].created_at,
  context_turn_limit: contextTurns,
}));