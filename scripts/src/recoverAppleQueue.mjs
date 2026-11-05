/**
 * Explicit recovery of ONE original dead-letter after the legacy wallet fix.
 * Default read-only; --apply requeues, never marks a job completed by hand.
 * Does not purchase, synthesize provider events, change plans or assign credits.
 */
import { createRequire } from "node:module";
import { fetchRevenueCatSubscriber } from "../../artifacts/api-server/src/lib/revenuecatClient.ts";
import { verifyRevenueCatSnapshot } from "../../artifacts/api-server/src/lib/revenuecatSubscription.ts";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");
let db, committed = false;
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) throw Error();
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const cert = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", {
    signal: AbortSignal.timeout(15_000),
  });
  if (!cert.ok) throw Error();
  db = new Client({ connectionString: url.toString(), ssl: { ca: await cert.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 15_000 });
  await db.connect();
  const jobs = (await db.query(`SELECT id,payload,attempts FROM public.artifact_queue
    WHERE type='revenuecatSubscriptionSync' AND status='dead'
    AND last_error=$1 ORDER BY created_at LIMIT 2`,
  ['RevenueCat subscription commit failed: record "c" has no field "one_time_credits"'])).rows;
  if (jobs.length !== 1) throw Error();
  const job = jobs[0], ids = job.payload?.userIds, event = job.payload?.eventId;
  if (!Array.isArray(ids) || ids.length !== 1 || typeof event !== "string"
    || !/^[0-9a-f-]{36}$/i.test(ids[0])) throw Error();
  const response = await fetchRevenueCatSubscriber(ids[0]);
  if (!response.ok || verifyRevenueCatSnapshot(await response.json()).plan === "gratuito") throw Error();
  async function wallets() {
    const rows = {};
    for (const table of ["ai_ia_credits", "ai_search_credits", "bi_reveal_credits"]) {
      rows[table] = (await db.query(`SELECT to_jsonb(w)-'updated_at'-'user_id'-'id' AS wallet
        FROM public.${table} w WHERE user_id=$1::uuid`, [ids[0]])).rows;
    }
    return JSON.stringify(rows);
  }
  const before = await wallets();
  if (!process.argv.includes("--apply")) {
    console.log(JSON.stringify({ readOnly: true, eligibleJobs: 1, previousAttempts: job.attempts, purchaseVerified: true }));
  } else {
    await db.query("BEGIN");
    const changed = await db.query(`UPDATE public.artifact_queue SET status='pending',attempts=0,
      available_at=now(),lease_owner=NULL,lease_expires_at=NULL,updated_at=now()
      WHERE id=$1 AND status='dead' AND type='revenuecatSubscriptionSync'
      AND last_error=$2 RETURNING id`,
    [job.id, 'RevenueCat subscription commit failed: record "c" has no field "one_time_credits"']);
    if (changed.rowCount !== 1) throw Error();
    await db.query("COMMIT"); committed = true;
    let state;
    for (let i = 0; i < 30; i++) {
      state = (await db.query(`SELECT q.status,q.attempts,q.completed_at,
        EXISTS(SELECT 1 FROM public.revenuecat_subscription_events e
          WHERE e.event_id=$2 AND e.user_id=$3::uuid) AS receipt_recorded
        FROM public.artifact_queue q WHERE q.id=$1`, [job.id, event, ids[0]])).rows[0];
      if (state?.status === "completed" || state?.status === "done" || state?.status === "dead") break;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    const unchanged = before === await wallets();
    console.log(JSON.stringify({ requeued: true, worker: state, balancesUnchanged: unchanged }));
    if (!state?.completed_at || !state?.receipt_recorded || !unchanged) process.exitCode = 1;
  }
} catch {
  if (db && !committed) await db.query("ROLLBACK").catch(() => {});
  console.error(JSON.stringify({ failed: true, requeued: committed,
    reason: "Recovery requires review; inspect existing job state before any repeat" }));
  process.exitCode = 1;
} finally { if (db) await db.end().catch(() => {}); }
