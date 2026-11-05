/**
 * Controlled external-Supabase Retail refresh.
 * Default: read-only preflight. --apply also requires the exact approved file SHA.
 * No app startup imports, paid queries, wallet writes, provider sends or publishing.
 */
import { createHash } from "node:crypto";
import { readFile, mkdir, open } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";

const TABLES = {
  consolidated: "market_brasil_retail",
  monthly: "market_ai_brasil_retail_mensal",
};
const SCOPE = "replace_all_consolidated_replace_202609_add_202610";
const quote = value => `"${value.replaceAll('"', '""')}"`;
const digest = value => createHash("sha256").update(value).digest("hex");

export function validatePrepared(data) {
  if (data?.manifest?.scope !== SCOPE || data.manifest.consolidated_source !== "SCANTECH") {
    throw Error("unapproved_scope");
  }
  if (data.consolidated?.length !== 31695 || data.monthly?.length !== 9620) throw Error("unexpected_counts");
  const periods = {};
  for (const row of data.consolidated) {
    if (row.FONTE !== "SCANTECH" || row.PERIODO !== "24M" || row.DATA !== "24-26"
      || !/^\d{8,14}$/.test(row["CODIGO BARRA"]) || !row["DESCRICAO COMPLETA"]?.trim()) {
      throw Error("invalid_consolidated_row");
    }
  }
  const seen = new Set();
  for (const row of data.monthly) {
    if (String(row.ANO) !== "2026"
      || !({ SETEMBRO: "202609", OUTUBRO: "202610" }[row["MÊS"]] === row.DATA)
      || !/^\d{8,14}$/.test(row["Código Barras SKU"]) || !row["Nome SKU"]?.trim()) {
      throw Error("invalid_monthly_row");
    }
    const key = `${row.DATA}/${row["Código Barras SKU"]}`;
    if (seen.has(key)) throw Error("duplicate_monthly_identity");
    seen.add(key);
    periods[row.DATA] = (periods[row.DATA] ?? 0) + 1;
  }
  if (periods["202609"] !== 5223 || periods["202610"] !== 4397) throw Error("incomplete_periods");
}

async function durableJson(path, data) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const bytes = gzipSync(Buffer.from(JSON.stringify(data)));
  const file = await open(path, "wx", 0o600);
  try { await file.writeFile(bytes); await file.sync(); }
  finally { await file.close(); }
  if (digest(await readFile(path)) !== digest(bytes)) throw Error("backup_verification");
  return digest(bytes);
}

async function securityState(db) {
  return (await db.query(`SELECT c.relname,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity,
    (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.policyname),'[]'::jsonb)
      FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname = ANY($1::text[]) ORDER BY c.relname`,
  [Object.values(TABLES)])).rows;
}

async function inventory(db) {
  const consolidated = (await db.query(`SELECT "FONTE",count(*)::int AS rows
    FROM public.market_brasil_retail GROUP BY "FONTE" ORDER BY "FONTE"`)).rows;
  const monthly = (await db.query(`SELECT "ANO","MÊS",count(*)::int AS rows
    FROM public.market_ai_brasil_retail_mensal GROUP BY "ANO","MÊS" ORDER BY "ANO","MÊS"`)).rows;
  return { consolidated, monthly };
}

async function stageRows(db, name, rows) {
  const table = TABLES[name];
  const temp = `retail_refresh_${name}`;
  const columns = Object.keys(rows[0]);
  const known = new Set((await db.query(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name=$1`, [table])).rows.map(r => r.column_name));
  if (!columns.every(column => known.has(column))
    || !rows.every(row => JSON.stringify(Object.keys(row)) === JSON.stringify(columns))) {
    throw Error("unexpected_column_mapping");
  }
  await db.query(`CREATE TEMP TABLE ${quote(temp)} (LIKE public.${quote(table)}) ON COMMIT DROP`);
  const projection = columns.map(quote).join(",");
  for (let offset = 0; offset < rows.length; offset += 750) {
    await db.query(`INSERT INTO ${quote(temp)} (${projection})
      SELECT ${projection} FROM jsonb_populate_recordset(NULL::public.${quote(table)},$1::jsonb)`,
    [JSON.stringify(rows.slice(offset, offset + 750))]);
  }
  const count = Number((await db.query(`SELECT count(*) FROM ${quote(temp)}`)).rows[0].count);
  if (count !== rows.length) throw Error("staging_count_mismatch");
}

export async function applyRefresh(db, data, { backupPath, inputDigest, migrationSql }) {
  await db.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  let committed = false;
  try {
    await db.query("SET LOCAL lock_timeout = '15s'");
    await db.query("SET LOCAL statement_timeout = '120s'");
    await db.query(`LOCK TABLE public.market_brasil_retail,
      public.market_ai_brasil_retail_mensal IN SHARE ROW EXCLUSIVE MODE`);
    const before = await inventory(db);
    const security = await securityState(db);
    const replication = (await db.query(`SELECT relname,relreplident FROM pg_class
      WHERE oid IN ('public.market_brasil_retail'::regclass,
        'public.market_ai_brasil_retail_mensal'::regclass) ORDER BY relname`)).rows;
    const oldConsolidated = (await db.query("SELECT * FROM public.market_brasil_retail ORDER BY id")).rows;
    const oldMonthly = (await db.query(`SELECT * FROM public.market_ai_brasil_retail_mensal
      ORDER BY "ANO","MÊS","Código Barras SKU"`)).rows;
    const backupSha256 = await durableJson(backupPath, {
      capturedAt: new Date().toISOString(), scope: SCOPE, inputDigest, before, security, replication,
      tables: { market_brasil_retail: oldConsolidated, market_ai_brasil_retail_mensal: oldMonthly },
    });
    // Add columns only after the verified backup, in the SAME transaction as data replacement.
    // This specific additive migration contains only plain ALTER/NOTIFY statements.
    for (const statement of migrationSql.replace(/^\s*--.*$/gm, "").split(";").filter(sql => sql.trim())) {
      await db.query(statement);
    }
    let id = BigInt((await db.query("SELECT coalesce(max(id),0)::text AS id FROM public.market_brasil_retail")).rows[0].id);
    const rows = data.consolidated.map(row => ({ ...row, id: String(++id) }));
    await stageRows(db, "consolidated", rows);
    await stageRows(db, "monthly", data.monthly);
    // Preserve all unrelated monthly snapshots, even if another month was added since preflight.
    await db.query(`CREATE TEMP TABLE retail_refresh_untouched ON COMMIT DROP AS
      SELECT * FROM public.market_ai_brasil_retail_mensal
      WHERE NOT ("ANO"=2026 AND "MÊS" IN ('SETEMBRO','OUTUBRO'))
        OR "ANO" IS NULL OR "MÊS" IS NULL`);
    await db.query("DELETE FROM public.market_brasil_retail");
    await db.query("INSERT INTO public.market_brasil_retail SELECT * FROM retail_refresh_consolidated");
    await db.query(`DELETE FROM public.market_ai_brasil_retail_mensal
      WHERE "ANO"=2026 AND "MÊS" IN ('SETEMBRO','OUTUBRO')`);
    await db.query("INSERT INTO public.market_ai_brasil_retail_mensal SELECT * FROM retail_refresh_monthly");
    for (const [name, table] of Object.entries(TABLES)) {
      const predicate = name === "monthly" ? ` WHERE "ANO"=2026 AND "MÊS" IN ('SETEMBRO','OUTUBRO')` : "";
      const result = await db.query(`SELECT count(*)::int AS differences FROM (
        (SELECT * FROM public.${quote(table)}${predicate} EXCEPT ALL SELECT * FROM ${quote(`retail_refresh_${name}`)})
        UNION ALL
        (SELECT * FROM ${quote(`retail_refresh_${name}`)} EXCEPT ALL SELECT * FROM public.${quote(table)}${predicate})
      ) differences`);
      if (result.rows[0].differences !== 0) throw Error("loaded_content_mismatch");
    }
    const unaffected = (await db.query(`SELECT count(*)::int AS differences FROM (
      (SELECT * FROM retail_refresh_untouched EXCEPT ALL
        SELECT * FROM public.market_ai_brasil_retail_mensal
        WHERE NOT ("ANO"=2026 AND "MÊS" IN ('SETEMBRO','OUTUBRO')) OR "ANO" IS NULL OR "MÊS" IS NULL)
      UNION ALL
      (SELECT * FROM public.market_ai_brasil_retail_mensal
        WHERE NOT ("ANO"=2026 AND "MÊS" IN ('SETEMBRO','OUTUBRO')) OR "ANO" IS NULL OR "MÊS" IS NULL
        EXCEPT ALL SELECT * FROM retail_refresh_untouched)
    ) differences`)).rows[0].differences;
    if (unaffected !== 0) throw Error("unrelated_period_changed");
    if (JSON.stringify(await securityState(db)) !== JSON.stringify(security)) throw Error("security_metadata_changed");
    const after = await inventory(db);
    await db.query("COMMIT");
    committed = true;
    return { committed: true, before, after, backupPath, backupSha256, inputDigest,
      verification: "exact_row_multiset_in_transaction_acl_and_rls_unchanged" };
  } finally {
    if (!committed) await db.query("ROLLBACK");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const path = args[args.indexOf("--input") + 1];
  if (!args.includes("--input") || !resolve(path).startsWith(resolve("generated-artifacts/retail-refresh") + "/")) {
    throw Error("expected_private_staging_path");
  }
  const bytes = await readFile(path);
  const inputDigest = digest(bytes);
  const data = JSON.parse(bytes);
  validatePrepared(data);
  const apply = args.includes("--apply");
  if (apply && args[args.indexOf("--approved-sha256") + 1] !== inputDigest) throw Error("approval_digest_mismatch");
  const db = await openExternalSupabase("ibhub-authorized-retail-refresh");
  try {
    if (!apply) {
      await db.query("BEGIN READ ONLY");
      try { console.log(JSON.stringify({ readOnly: true, inputDigest, prepared: data.manifest, current: await inventory(db) })); }
      finally { await db.query("ROLLBACK"); }
      return;
    }
    const backupPath = `${dirname(path)}/backup-${new Date().toISOString().replaceAll(/[:.]/g, "-")}.json.gz`;
    const migrationSql = await readFile("supabase/migrations/v220_retail_standardized_columns.sql", "utf8");
    const result = await applyRefresh(db, data, { backupPath, inputDigest, migrationSql });
    await durableJson(`${dirname(path)}/receipt-${Date.now()}.json.gz`, result);
    console.log(JSON.stringify(result));
  } finally { await db.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    // Never serialize connection errors, SQL values, credentials or source rows.
    console.error(JSON.stringify({ ok: false, error: error.code ?? error.name }));
    process.exitCode = 1;
  });
}
