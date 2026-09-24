/**
 * Explicit, opt-in smoke test against the configured Supabase project and the
 * running API. Creates two synthetic accounts, then removes all test data.
 * Never run against a project without permission to create temporary users.
 *
 * Run from artifacts/api-server:
 *   COMPANY_WALLET_LIVE_SMOKE=1 node scripts/smoke-company-wallet-live.mjs
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync, unlinkSync } from "node:fs";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

if (process.env.COMPANY_WALLET_LIVE_SMOKE !== "1") {
  throw new Error("Set COMPANY_WALLET_LIVE_SMOKE=1 after obtaining permission.");
}
const { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: anonKey,
  SUPABASE_SERVICE_ROLE_KEY: serviceKey, SUPABASE_DB_URL: dbUrl } = process.env;
if (!url || !anonKey || !serviceKey || !dbUrl) {
  throw new Error("Supabase URL, anon key, service key, and DB URL are required.");
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const db = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 8000, query_timeout: 15000 });
const users = [];
let companyId = null;
let sessionId = null;
const recoveryFile = `/tmp/company-wallet-smoke-${process.pid}.json`;
const persistRecovery = () => writeFileSync(recoveryFile,
  JSON.stringify({ users: users.map(({ id }) => id), companyId, sessionId }), { mode: 0o600 });
const hash = (text) => createHash("sha256").update(text).digest("hex");
const expectOk = (result, label) => {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
};
const credit = async (userId) => {
  const { rows } = await db.query(
    "SELECT credits_remaining FROM public.ai_search_credits WHERE user_id=$1", [userId]);
  return rows[0]?.credits_remaining ?? null;
};
const api = async (method, path, token, walletId, body) => {
  const response = await fetch(`http://localhost:80/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(walletId ? { "X-Company-Wallet-Id": walletId } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(120000),
  });
  return { status: response.status, body: await response.json() };
};
const transferAs = async (token, pageId, newOwnerId, oldOwnerId) => {
  const response = await fetch(`${url}/rest/v1/rpc/transfer_company_ownership`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`,
      "Content-Type": "application/json" },
    body: JSON.stringify({
      p_page_id: pageId, p_new_owner: newOwnerId, p_old_owner: oldOwnerId,
    }),
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, body: await response.json() };
};
async function createUser(kind) {
  const email = `wallet-smoke-${kind}-${randomUUID()}@example.invalid`;
  const password = `${randomBytes(24).toString("base64url")}aA1!`;
  const result = expectOk(await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: `Wallet smoke ${kind}` },
  }), `create ${kind}`);
  const id = result.user.id;
  users.push({ id, email, password });
  persistRecovery();
  // Prevent the periodic welcome-email sweep from processing this fixture.
  await db.query("UPDATE public.profiles SET welcome_email_sent_at=now() WHERE id=$1", [id]);
  const signedIn = expectOk(await anon.auth.signInWithPassword({ email, password }), `sign in ${kind}`);
  assert.ok(signedIn.session?.access_token, `${kind} has no session`);
  return { id, token: signedIn.session.access_token };
}

try {
  await db.connect();
  const owner = await createUser("owner");
  const member = await createUser("member");
  await db.query(
    "UPDATE public.profiles SET plan='professional', courtesy_until=now()+interval '2 days' WHERE id=$1",
    [owner.id],
  );
  ({ rows: [{ id: companyId }] } = await db.query(
    "INSERT INTO public.company_pages(owner_id,name) VALUES ($1,$2) RETURNING id",
    [owner.id, `Wallet smoke ${randomUUID().slice(0, 8)}`]));
  persistRecovery();
  await db.query(
    "INSERT INTO public.company_page_admins(company_id,user_id,role) VALUES ($1,$2,'editor')",
    [companyId, member.id]);
  await db.query(
    `INSERT INTO public.ai_search_credits(user_id,credits_remaining,credits_total)
     VALUES ($1,5,5) ON CONFLICT (user_id) DO UPDATE SET
       credits_remaining=5, credits_total=5, one_time_credits=0`, [member.id]);

  const before = await api("GET", "/company-wallets/options", member.token);
  assert.equal(before.status, 200, "member wallet options before activation");
  assert.equal(before.body.wallets.find((w) => w.company_id === companyId)?.can_spend, false);
  const forbiddenToggle = await api("PUT", `/company-wallets/${companyId}/sharing`,
    member.token, null, { enabled: true });
  assert.equal(forbiddenToggle.status, 403, "member cannot enable sharing");
  const enabled = await api("PUT", `/company-wallets/${companyId}/sharing`,
    owner.token, null, { enabled: true });
  assert.equal(enabled.status, 200, `owner sharing enable: ${JSON.stringify(enabled.body)}`);
  const options = await api("GET", "/company-wallets/options", member.token);
  assert.equal(options.status, 200, "member wallet options after activation");
  assert.equal(options.body.wallets.find((w) => w.company_id === companyId)?.can_spend, true);
  const ownerBefore = await credit(owner.id);
  const memberBefore = await credit(member.id);
  assert.ok(ownerBefore > 0 && memberBefore > 0, "fixtures need spendable credits");
  const selectedCredits = await api("GET", "/market-ai/credits", member.token, companyId);
  assert.equal(selectedCredits.status, 200, "member can read selected company balance");
  assert.equal(selectedCredits.body.credits_remaining, ownerBefore);
  console.log("PASS: owner/member authenticated, sharing, wallet options and selected balance");

  await db.query("UPDATE public.profiles SET plan='gratuito' WHERE id=$1", [owner.id]);
  const downgradedOptions = await api("GET", "/company-wallets/options", member.token);
  assert.equal(downgradedOptions.body.wallets.find((w) => w.company_id === companyId)?.can_spend, false);
  const downgradedCredits = await api("GET", "/market-ai/credits", member.token, companyId);
  assert.equal(downgradedCredits.status, 409);
  assert.equal(downgradedCredits.body.code, "COMPANY_WALLET_UNAVAILABLE");
  await db.query("UPDATE public.profiles SET plan='professional' WHERE id=$1", [owner.id]);
  console.log("PASS: owner downgrade blocks selected wallet without personal fallback");

  // Real HTTP chat path, using only the fixture's company wallet. A legitimate
  // free clarification need not charge; the validated paid RPC below proves
  // the exact debit and audit independently.
  const filtros = { pais: "Brasil", direcao: "importacao" };
  const chat = await api("POST", "/market-ai/chat", member.token, companyId, {
    question: "Ranking dos 5 países de origem por participação FOB em 2024 para VINHOS",
    filtros, lang: "pt-BR",
  });
  assert.equal(chat.status, 200, `selected-wallet chat HTTP ${chat.status}`);
  assert.ok(typeof chat.body.answer === "string" && chat.body.answer.length > 0,
    "selected-wallet chat must return an answer");
  let finalChat = chat;
  if (chat.body.pending_confirmation) {
    finalChat = await api("POST", "/market-ai/chat", member.token, companyId, {
      session_id: chat.body.session_id,
      question: "Confirmar e consultar",
      turn_id: chat.body.turn_id,
      plan_hash: chat.body.plan_hash,
      filtros, lang: "pt-BR",
    });
    assert.equal(finalChat.status, 200, `confirmed chat HTTP ${finalChat.status}`);
    assert.ok(typeof finalChat.body.answer === "string" && finalChat.body.answer.length > 0,
      "confirmed selected-wallet chat must return an answer");
  }
  assert.ok((await credit(member.id)) >= memberBefore,
    "chat must never debit member personal wallet");
  const { rows: [{ personal_charges: personalCharges }] } = await db.query(
    `SELECT count(*)::int AS personal_charges FROM public.ai_credit_usage_log
      WHERE user_id=$1 AND credit_type='market_ia' AND company_id IS NULL`, [member.id]);
  assert.equal(personalCharges, 0, "chat must not record a personal paid turn");
  if (await credit(owner.id) !== ownerBefore - 1) {
    const { rows: [chatSession] } = await db.query(
      `SELECT filtros->'_marketAiValidationReceipts'->-1 AS last_receipt
       FROM public.market_ai_sessions WHERE id=$1`, [chat.body.session_id]);
    console.log("Unbilled chat metadata:", JSON.stringify({
      responseFields: Object.keys(finalChat.body),
      pending_confirmation: finalChat.body.pending_confirmation ?? false,
      receipt: chatSession?.last_receipt
        ? {
          pre_ok: chatSession.last_receipt.pre_ok,
          post_ok: chatSession.last_receipt.post_ok,
          reasons: chatSession.last_receipt.reasons,
        } : null,
    }));
  }
  assert.equal(await credit(owner.id), ownerBefore - 1,
    "confirmed chat must debit one company credit");
  console.log("PASS: selected-wallet chat and confirmation debited one company credit");

  // Exercise the same v5 atomic RPC used by /market-ai/chat with a validated
  // receipt. Avoid calling an AI provider or querying confidential market data.
  ({ rows: [{ id: sessionId }] } = await db.query(
    "INSERT INTO public.market_ai_sessions(user_id,title) VALUES ($1,'Wallet smoke') RETURNING id",
    [member.id]));
  persistRecovery();
  const question = "Temporary wallet smoke question";
  const answer = "Temporary wallet smoke answer";
  const { rows: [{ canonical }] } = await db.query(
    `SELECT jsonb_build_object('execution',jsonb_build_object('required_blocks',
       jsonb_build_array('totals')),'question',$1::text,'table_name','market_global','version',1)::text AS canonical`,
    [question]);
  const plan = {
    canonical_payload: canonical, execution: { required_blocks: ["totals"] },
    question, table_name: "market_global", version: 1, plan_hash: hash(canonical),
  };
  const receipt = {
    turn_id: randomUUID(), pre_ok: true, post_ok: true, charged: true,
    plan_version: 1, plan_hash: plan.plan_hash, table_name: "market_global",
    question, answer_hash: hash(answer),
    evidence: { used_tools: true, tool_returned_data: true, executed_blocks: ["totals"] },
  };
  const paidArgs = {
    p_actor_id: member.id, p_company_id: companyId, p_session_id: sessionId,
    p_user_content: question, p_assistant_content: answer,
    p_execution_plan: plan, p_receipt: receipt,
  };
  const ownerBeforePaidTurn = await credit(owner.id);
  const first = expectOk(await admin.rpc("commit_market_ai_paid_turn_v5", paidArgs), "paid turn");
  assert.equal(first.replayed, false, "new paid turn must not be a replay");
  assert.equal(await credit(owner.id), ownerBeforePaidTurn - 1, "only owner wallet debited");
  assert.equal(await credit(member.id), memberBefore, "member wallet unchanged");
  const replay = expectOk(await admin.rpc("commit_market_ai_paid_turn_v5", paidArgs), "idempotent replay");
  assert.equal(replay.replayed, true);
  assert.equal(await credit(owner.id), ownerBeforePaidTurn - 1, "retry must not charge again");
  const { rows: audit } = await db.query(
    `SELECT user_id,wallet_owner_id,company_id FROM public.ai_credit_usage_log
      WHERE paid_turn_id=$1`, [receipt.turn_id]);
  assert.equal(audit.length, 1, "one usage log");
  assert.deepEqual([audit[0].user_id, audit[0].wallet_owner_id, audit[0].company_id],
    [member.id, owner.id, companyId], "actor, wallet owner and company audited");
  console.log("PASS: atomic company debit, unchanged personal balance, replay and audit");

  await db.query(
    "DELETE FROM public.company_page_admins WHERE company_id=$1 AND user_id=$2",
    [companyId, member.id]);
  const afterRevoke = await api("GET", "/company-wallets/options", member.token);
  assert.equal(afterRevoke.status, 200);
  assert.equal(afterRevoke.body.wallets.some((w) => w.company_id === companyId), false);
  const rejected = await api("POST", "/market-ai/chat", member.token, companyId,
    { question: "Teste de carteira revogada", filtros: { pais: "Brasil", direcao: "importacao" } });
  assert.equal(rejected.status, 409, `revoked wallet: ${JSON.stringify(rejected.body)}`);
  assert.equal(rejected.body.code, "COMPANY_WALLET_UNAVAILABLE");
  assert.equal(await credit(owner.id), ownerBeforePaidTurn - 1);
  assert.equal(await credit(member.id), memberBefore);
  const rejectedTurn = await admin.rpc("commit_market_ai_paid_turn_v5", {
    ...paidArgs, p_receipt: { ...receipt, turn_id: randomUUID() },
  });
  assert.ok(rejectedTurn.error, "new paid turn must reject revoked member");
  assert.equal(await credit(owner.id), ownerBeforePaidTurn - 1);
  console.log("PASS: revoked member gets HTTP 409 and cannot debit either wallet");

  const disabled = await api("PUT", `/company-wallets/${companyId}/sharing`,
    owner.token, null, { enabled: false });
  assert.equal(disabled.status, 200);
  const ownerOptions = await api("GET", "/company-wallets/options", owner.token);
  assert.equal(ownerOptions.body.wallets.find((w) => w.company_id === companyId)?.can_spend, false);
  console.log("PASS: owner can disable sharing and wallet becomes unspendable");

  const spoofed = await transferAs(member.token, companyId, member.id, owner.id);
  assert.equal(spoofed.status, 200);
  assert.equal(spoofed.body.ok, false, "member cannot impersonate current owner");
  const directOwnerEdit = await fetch(`${url}/rest/v1/company_pages?id=eq.${companyId}`, {
    method: "PATCH",
    headers: { apikey: anonKey, Authorization: `Bearer ${owner.token}`,
      "Content-Type": "application/json" },
    body: JSON.stringify({ owner_id: member.id }),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(directOwnerEdit.status, 403, "direct owner_id update must be forbidden");
  const transferred = await transferAs(owner.token, companyId, member.id, owner.id);
  assert.equal(transferred.status, 200);
  assert.equal(transferred.body.ok, true, "authenticated owner can transfer");
  const { rows: [{ owner_id: newOwner, enabled: shareEnabled }] } = await db.query(
    `SELECT c.owner_id, s.enabled FROM public.company_pages c
      JOIN public.company_ai_wallet_shares s ON s.company_id=c.id WHERE c.id=$1`, [companyId]);
  assert.equal(newOwner, member.id);
  assert.equal(shareEnabled, false);
  console.log("PASS: forged/direct transfer blocked; real transfer disables sharing");
} catch (error) {
  console.error("FAIL:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  // Clean only rows belonging to the generated identities. Keep recovery IDs
  // on disk if deletion fails, so cleanup can be retried without guessing.
  let clean = true;
  if (db._connected) {
    try {
      if (users.length) {
        await db.query("DELETE FROM public.ai_credit_usage_log WHERE user_id=ANY($1::uuid[])",
          [users.map(({ id }) => id)]);
      }
      if (users.length) {
        await db.query("DELETE FROM public.market_ai_sessions WHERE user_id=ANY($1::uuid[])",
          [users.map(({ id }) => id)]);
      }
      if (companyId) await db.query("DELETE FROM public.company_pages WHERE id=$1", [companyId]);
    } catch (error) {
      clean = false;
      console.error("Cleanup of company/session failed:", error.message);
    }
  }
  for (const user of users.reverse()) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      clean = false;
      console.error("Cleanup of synthetic account failed:", error.message);
    }
  }
  await db.end().catch(() => {});
  if (clean) {
    try { unlinkSync(recoveryFile); } catch { /* no state file was created */ }
    console.log("Cleanup: temporary company, sessions and accounts removed");
  } else {
    console.error(`Cleanup incomplete; synthetic IDs saved in ${recoveryFile}`);
    process.exitCode = 1;
  }
}