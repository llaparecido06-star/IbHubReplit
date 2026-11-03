// External Supabase integration check. All fixture writes are rolled back.
// No real messages or notification jobs survive this test.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";

let db;
try {
  db = await openExternalSupabase("chat-transaction-rollback-check");
  await db.query("begin");
  const triggers = await db.query(`select pg_get_functiondef(t.tgfoid) body
    from pg_trigger t where not t.tgisinternal and t.tgenabled != 'D'
    and t.tgrelid in ('public.messages'::regclass,'public.conversations'::regclass,
      'public.conversation_participants'::regclass,'public.artifact_queue'::regclass)`);
  assert(!triggers.rows.some(r => /http|net\.|dblink|supabase_functions/i.test(r.body)),
    "Do not test when a fixture write could invoke an external service");
  const { rows: users } = await db.query(`select distinct on (coalesce(user_id,id)) id,user_id
    from public.profiles where profile_type='pessoa' order by coalesce(user_id,id) limit 3`);
  assert.equal(users.length, 3);
  const conversation = randomUUID(), messageId = randomUUID();
  await db.query("insert into public.conversations(id,is_group) values($1,false)", [conversation]);
  await db.query(`insert into public.conversation_participants(conversation_id,user_id,accepted)
    values($1,$2,true),($1,$3,true)`, [conversation, users[0].id, users[1].id]);
  const message = { id: messageId, conversation_id: conversation, sender_id: users[0].id,
    content: "Transactional fixture, always rolled back", message_type: "text" };
  const actor = users[0].user_id || users[0].id;
  const call = async (payload, caller) => (await db.query(
    "select public.persist_chat_message_with_outbox($1::jsonb,$2::uuid) result",
    [JSON.stringify(payload), caller])).rows[0].result;
  const first = await call(message, actor);
  const replay = await call(message, actor);
  const jobCount = async () => +(await db.query(
    "select count(*) n from public.artifact_queue where idempotency_key like $1",
    [`message:${conversation}:%`])).rows[0].n;
  assert.equal(first.data.id, messageId);
  assert.equal(replay.replayed, true);
  assert.equal(await jobCount(), 2);
  async function rejects(payload, caller, code) {
    await db.query("savepoint expected_rejection");
    let actual;
    try { await call(payload, caller); } catch (error) { actual = error.code; }
    await db.query("rollback to savepoint expected_rejection");
    assert.equal(actual, code);
  }
  await rejects({ ...message, content: "Conflicting retry" }, actor, "23505");
  await rejects({ ...message, id: randomUUID(), sender_id: users[2].id },
    users[2].user_id || users[2].id, "42501");
  await rejects({ ...message, id: randomUUID(), message_type: "invalid_fixture_type" }, actor, "23514");
  assert.equal(await jobCount(), 2);
  await db.query("rollback");
  console.log(JSON.stringify({ persistedWithinTransaction: true, replayDidNotDuplicate: true,
    messageAndTwoJobsAtomic: true, conflictingRetryRejected: true, nonparticipantRejected: true,
    invalidMessageRejected: true, rolledBack: true, realNotificationsSent: 0 }));
} catch (error) {
  console.error(JSON.stringify({ verificationFailed: true, code: error.code ?? "assertion" }));
  process.exitCode = 1;
} finally {
  if (db) {
    await db.query("rollback").catch(() => {});
    await db.end();
  }
}
