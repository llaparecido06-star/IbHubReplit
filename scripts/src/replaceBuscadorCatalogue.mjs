import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";

export const CATALOGUE_COLUMNS = {
  wine_imports: ["marca_completa", "exportador", "importador", "pais_de_origem"],
  bi_exportadores: ["name", "origem_exportador", "distribuidor"],
  bi_importadores: ["name", "pais", "segmentos", "exportador"],
};
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const normalized = value => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleUpperCase("pt-BR");
const rowKey = values => JSON.stringify(values.map(normalized));

export function prepareCatalogue(input) {
  if (!/^[a-f0-9]{64}$/.test(input.sourceSha256 ?? "") || !input.sourceFile
      || input.summary?.sourceRows !== 80210 || Object.keys(input.summary?.years ?? {}).join() !== "2025"
      || Object.keys(input.data ?? {}).sort().join() !== Object.keys(CATALOGUE_COLUMNS).sort().join())
    throw Error("Unexpected authorized source contract");
  const prepared = {};
  for (const [table, columns] of Object.entries(CATALOGUE_COLUMNS)) {
    const unique = new Map();
    for (const values of input.data[table]) {
      if (!Array.isArray(values) || values.length !== columns.length
        || values.some(v => typeof v !== "string" || !v.trim() || v.includes("\0")))
        throw Error("Incomplete or invalid catalogue relationship");
      const key = rowKey(values);
      if (!unique.has(key)) unique.set(key, values.map(v => v.trim().replace(/\s+/gu, " ")));
    }
    if (!unique.size || unique.size > 100000) throw Error("Unsafe catalogue size");
    prepared[table] = [...unique.values()];
  }
  return prepared;
}

async function protectedState(db) {
  const tables = ["profiles", "ai_search_credits", "ai_ia_credits", "bi_reveal_credits",
    "bi_produtores", "bi_exportadores_financeiro", "bi_reveal_log", "ai_credit_usage_log"];
  const hashes = {};
  for (const table of tables) {
    const exists = (await db.query("select to_regclass($1) is not null present", [`public.${table}`])).rows[0].present;
    if (exists) hashes[table] = (await db.query(`select md5(coalesce(string_agg(h,'' order by h),'')) hash
      from (select md5(to_jsonb(t)::text) h from public.${table} t) s`)).rows[0].hash;
  }
  return hashes;
}

export async function replaceCatalogue(db, input, { apply = false, failAfterWrite = false } = {}) {
  const source = prepareCatalogue(input);
  const snapshot = {}, staged = {}, changes = {};
  await db.query(`begin isolation level repeatable read${apply ? "" : " read only"}`);
  try {
    await db.query("set local lock_timeout='5s'");
    await db.query("set local statement_timeout='60s'");
    if (apply) await db.query(`lock table ${Object.keys(CATALOGUE_COLUMNS).map(t => `public.${t}`).join(",")} in share row exclusive mode`);
    const before = await protectedState(db);
    for (const [table, columns] of Object.entries(CATALOGUE_COLUMNS)) {
      const actual = (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1", [table])).rows.map(r => r.column_name);
      if (actual.sort().join() !== ["id", "created_at", ...columns].sort().join())
        throw Error(`Published catalogue contract changed: ${table}`);
      snapshot[table] = (await db.query(`select to_jsonb(t) data from public.${table} t order by id`)).rows.map(r => r.data);
      const old = new Map();
      for (const row of snapshot[table]) {
        const key = rowKey(columns.map(c => row[c] ?? ""));
        if (!old.has(key)) old.set(key, row);
      }
      let added = 0, updated = 0, retained = 0;
      staged[table] = source[table].map(values => {
        const existing = old.get(rowKey(values));
        if (existing) {
          retained++;
          if (columns.some((c, i) => existing[c] !== values[i])) updated++;
        } else added++;
        return { id: existing ? String(existing.id) : null, ...Object.fromEntries(columns.map((c, i) => [c, values[i]])) };
      });
      changes[table] = { before: snapshot[table].length, after: staged[table].length,
        retained, inserted: added, removed: snapshot[table].length - retained, updated };
    }
    let backupId = null;
    if (apply && Object.values(changes).some(c => c.inserted || c.removed || c.updated)) {
      // Structured database snapshots, not uploaded file bytes. This schema is
      // outside public/PostgREST; only its SQL owner can read the backup.
      await db.query("create schema if not exists ibhub_catalogue_backups");
      await db.query("revoke all on schema ibhub_catalogue_backups from public,anon,authenticated,service_role");
      await db.query(`create table if not exists ibhub_catalogue_backups.snapshots(
        id uuid primary key,created_at timestamptz not null default now(),
        source_file text not null,source_sha256 text not null,snapshot_sha256 text not null,
        changes jsonb not null,catalogues jsonb not null)`);
      await db.query("revoke all on ibhub_catalogue_backups.snapshots from public,anon,authenticated,service_role");
      backupId = randomUUID();
      await db.query(`insert into ibhub_catalogue_backups.snapshots
        (id,source_file,source_sha256,snapshot_sha256,changes,catalogues) values($1,$2,$3,$4,$5,$6)`,
      [backupId, input.sourceFile, input.sourceSha256, digest(snapshot), JSON.stringify(changes), JSON.stringify(snapshot)]);
      const backup = (await db.query("select catalogues from ibhub_catalogue_backups.snapshots where id=$1", [backupId])).rows[0].catalogues;
      // JSONB reorders object keys, so compare table rows canonically.
      for (const table of Object.keys(snapshot)) {
        if (digest(backup[table].map(r => Object.keys(r).sort().map(k => [k, r[k]])))
          !== digest(snapshot[table].map(r => Object.keys(r).sort().map(k => [k, r[k]]))))
          throw Error("Backup verification failed");
      }
      for (const [table, columns] of Object.entries(CATALOGUE_COLUMNS)) {
        const stage = `stage_${table}`;
        await db.query(`create temp table ${stage}(id text,${columns.map(c => `${c} text not null`).join(",")}) on commit drop`);
        await db.query(`insert into ${stage} select * from jsonb_to_recordset($1::jsonb)
          as s(id text,${columns.map(c => `${c} text`).join(",")})`, [JSON.stringify(staged[table])]);
        await db.query(`delete from public.${table} where id::text not in (select id from ${stage} where id is not null)`);
        await db.query(`update public.${table} p set (${columns.join(",")})=(${columns.map(c => `s.${c}`).join(",")})
          from ${stage} s where p.id::text=s.id and (${columns.map(c => `p.${c}`).join(",")})
          is distinct from (${columns.map(c => `s.${c}`).join(",")})`);
        const seq = (await db.query("select pg_get_serial_sequence($1,'id') seq", [`public.${table}`])).rows[0].seq;
        if (seq) {
          // Never reuse a removed historical ID, even if a prior CSV load left
          // the sequence behind and the highest old row was just removed.
          const max = snapshot[table].reduce((highest, row) => BigInt(row.id) > highest ? BigInt(row.id) : highest, 0n).toString();
          const current = (await db.query("select last_value from pg_sequences where schemaname=split_part($1,'.',1) and sequencename=split_part($1,'.',2)", [seq])).rows[0]?.last_value;
          if (BigInt(current ?? 0) < BigInt(max)) await db.query("select setval($1::regclass,$2::bigint,true)", [seq, max]);
        }
        await db.query(`insert into public.${table}(${columns.join(",")})
          select ${columns.join(",")} from ${stage} where id is null`);
        const actual = (await db.query(`select ${columns.join(",")} from public.${table}`)).rows;
        if (actual.length !== staged[table].length
          || digest(actual.map(r => rowKey(columns.map(c => r[c]))).sort()) !== digest(source[table].map(rowKey).sort()))
          throw Error(`Post-load catalogue verification failed: ${table}`);
      }
      if (failAfterWrite) throw Error("Fixture requested rollback");
    }
    if (digest(await protectedState(db)) !== digest(before)) throw Error("Protected data changed; rolling back");
    await db.query(apply ? "commit" : "rollback");
    return { applied: apply, sourceYear: 2025, changes, backupCreated: !!backupId,
      protectedDataUnchanged: true, credentialsExposed: false };
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let db;
  try {
    const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, "").split("=")));
    if (!["check", "apply"].includes(args.mode) || !args.source || !args.staging) throw Error("Explicit source, staging and mode required");
    const input = JSON.parse(await readFile(args.staging, "utf8"));
    const hash = createHash("sha256").update(await readFile(args.source)).digest("hex");
    if (hash !== input.sourceSha256 || basename(args.source) !== input.sourceFile) throw Error("Source fingerprint mismatch");
    const prepared = prepareCatalogue(input);
    const expected = { wine_imports: 21562, bi_exportadores: 7020, bi_importadores: 7062 };
    if (Object.entries(expected).some(([table, count]) => prepared[table].length !== count))
      throw Error("Relationship counts differ from the reviewed source");
    db = await openExternalSupabase("ibhub-authorized-buscador-2025-replacement");
    console.log(JSON.stringify(await replaceCatalogue(db, input, { apply: args.mode === "apply" }), null, 2));
  } catch (error) {
    console.error(JSON.stringify({ replacementFailed: true, code: error.code ?? "catalogue_check_failed",
      reason: error.code ? "Database operation rejected" : error.message, changesCommitted: false }));
    process.exitCode = 1;
  } finally { if (db) await db.end(); }
}
