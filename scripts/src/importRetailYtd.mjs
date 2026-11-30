/**
 * Controlled Retail YTD import.
 * Default is read-only preflight. Writes require --apply and the exact input SHA-256.
 */
import { createHash } from "node:crypto";
import { readFile, mkdir, open } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openExternalSupabase } from "./externalSupabaseConnection.mjs";

export const YTD_TABLE = "market_ai_brasil_retail_ytd";
export const MONTHLY_TABLE = "market_ai_brasil_retail_mensal";
export const TARGET_YEAR = 2026;
export const TARGET_LABEL = "JAN-NOV";
export const EXPECTED_ROWS = 30_568;
export const HEADERS = [
  "ANO", "MÊS", "DATA", "Código Barras SKU", "Nome SKU", "NACIONAL / IMPORTADO", "ORIGEM",
  "REGIAO", "DOC", "CATEGORIA", "FINO / MESA / SIDRA", "TIPO", "UVA", "TIPO ESPUMANTE",
  "Marca SKU", "EMPRESA", "FORMATO_EMBALAGEM", "TAM. EMBALAGEM (ML)", "TAM. GARRAFA (L)",
  "GARRAFAS", "LITROS", "CX9L", "PREÇO", "FATURAMENTO", "SEG PRECO RETAIL",
];
const NUMERIC_FIELDS = new Set([
  "TAM. EMBALAGEM (ML)", "TAM. GARRAFA (L)", "GARRAFAS", "LITROS", "CX9L", "PREÇO", "FATURAMENTO",
]);
const quote = value => `"${value.replaceAll('"', '""')}"`;
const digest = value => createHash("sha256").update(value).digest("hex");

/** Parse quoted semicolon-delimited CSV without converting source text to locale-dependent numbers. */
export function parseRetailYtdCsv(source) {
  const text = source.replace(/^\uFEFF/, "");
  const records = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
      continue;
    }
    if (char === '"' && field === "") quoted = true;
    else if (char === ";") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(value => value !== "")) records.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw Error("unterminated_csv_quote");
  if (field.length || row.length) { row.push(field); records.push(row); }
  if (!records.length) throw Error("empty_csv");
  const headers = records.shift().map(value => value.trim());
  if (JSON.stringify(headers) !== JSON.stringify(HEADERS)) throw Error("unexpected_csv_headers");
  return records.map(values => {
    if (values.length !== headers.length) throw Error("unexpected_csv_columns");
    const record = Object.fromEntries(headers.map((key, index) => [key, values[index]]));
    for (const key of NUMERIC_FIELDS) record[key] = normalizeBrazilianNumber(record[key]);
    return record;
  });
}

function normalizeBrazilianNumber(value) {
  const input = String(value ?? "").trim();
  if (!input) throw Error("empty_numeric_value");
  let normalized;
  if (input.includes(",")) {
    if (!/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(input)) throw Error("invalid_numeric_value");
    normalized = input.replaceAll(".", "").replace(",", ".");
  } else if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(input)) {
    normalized = input.replaceAll(".", "");
  } else if (/^[+-]?\d+(?:\.\d+)?$/.test(input)) {
    normalized = input;
  } else throw Error("invalid_numeric_value");
  if (!Number.isFinite(Number(normalized))) throw Error("invalid_numeric_value");
  return normalized;
}

export function validateRetailYtdRows(rows, expectedRows = EXPECTED_ROWS) {
  if (!Array.isArray(rows) || rows.length !== expectedRows) throw Error("unexpected_row_count");
  const seen = new Set();
  let invalidIdentityRows = 0;
  for (const row of rows) {
    if (String(row.ANO) !== String(TARGET_YEAR) || row["MÊS"] !== TARGET_LABEL
      || row.DATA !== "2026-11-01") throw Error("unexpected_ytd_period");
    const ean = String(row["Código Barras SKU"] ?? "");
    if (ean === "0") invalidIdentityRows++;
    else if (!/^\d{8,14}$/.test(ean)) throw Error("invalid_barcode");
    if (seen.has(ean)) throw Error("duplicate_barcode");
    seen.add(ean);
    for (const field of NUMERIC_FIELDS) normalizeBrazilianNumber(row[field]);
    if (Number(row["TAM. EMBALAGEM (ML)"]) <= 0 || Number(row["PREÇO"]) <= 0
      || ["GARRAFAS", "LITROS", "CX9L", "FATURAMENTO"].some(field => Number(row[field]) < 0)) {
      throw Error("invalid_metric");
    }
  }
  if (invalidIdentityRows !== 1) throw Error("unexpected_invalid_identity_count");
  return { rows: rows.length, uniqueBarcodes: seen.size, invalidIdentityRows, year: TARGET_YEAR, period: TARGET_LABEL };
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

async function tableExists(db, table) {
  const result = await db.query(`SELECT EXISTS(SELECT 1 FROM information_schema.tables
    WHERE table_schema='public' AND table_name=$1) AS exists`, [table]);
  return result.rows[0].exists;
}

async function periodInventory(db, table) {
  if (!await tableExists(db, table)) return [];
  return (await db.query(`SELECT "ANO","MÊS",count(*)::int AS rows FROM public.${quote(table)}
    GROUP BY "ANO","MÊS" ORDER BY "ANO","MÊS"`)).rows;
}

async function monthlyDigestSnapshot(db) {
  await db.query(`CREATE TEMP TABLE retail_ytd_monthly_before ON COMMIT DROP AS
    SELECT * FROM public.${quote(MONTHLY_TABLE)}`);
}

async function securityState(db, tables) {
  return (await db.query(`SELECT c.relname,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity,
    (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.policyname),'[]'::jsonb)
      FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname = ANY($1::text[]) ORDER BY c.relname`,
  [tables])).rows;
}

async function stageRows(db, rows) {
  const temp = "retail_ytd_import_stage";
  await db.query(`CREATE TEMP TABLE ${quote(temp)} (LIKE public.${quote(YTD_TABLE)} INCLUDING DEFAULTS) ON COMMIT DROP`);
  const projection = HEADERS.map(quote).join(",");
  for (let offset = 0; offset < rows.length; offset += 500) {
    await db.query(`INSERT INTO ${quote(temp)} (${projection})
      SELECT ${projection} FROM jsonb_populate_recordset(NULL::public.${quote(YTD_TABLE)},$1::jsonb)`,
    [JSON.stringify(rows.slice(offset, offset + 500))]);
  }
  const count = Number((await db.query(`SELECT count(*) FROM ${quote(temp)}`)).rows[0].count);
  if (count !== rows.length) throw Error("staging_count_mismatch");
  return temp;
}

async function exactMultisetDifference(db, table, predicate = "") {
  const projection = HEADERS.map(quote).join(",");
  const result = await db.query(`SELECT count(*)::int AS differences FROM (
    (SELECT ${projection} FROM public.${quote(table)} ${predicate}
      EXCEPT ALL SELECT ${projection} FROM retail_ytd_import_stage)
    UNION ALL
    (SELECT ${projection} FROM retail_ytd_import_stage
      EXCEPT ALL SELECT ${projection} FROM public.${quote(table)} ${predicate})
  ) differences`);
  return result.rows[0].differences;
}

async function unchangedMonthlyRows(db) {
  const columns = (await db.query(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [MONTHLY_TABLE]))
    .rows.map(row => quote(row.column_name)).join(",");
  const result = await db.query(`SELECT count(*)::int AS differences FROM (
    (SELECT ${columns} FROM retail_ytd_monthly_before EXCEPT ALL
      SELECT ${columns} FROM public.${quote(MONTHLY_TABLE)})
    UNION ALL
    (SELECT ${columns} FROM public.${quote(MONTHLY_TABLE)} EXCEPT ALL
      SELECT ${columns} FROM retail_ytd_monthly_before)
  ) differences`);
  return result.rows[0].differences;
}

export async function applyRetailYtd(db, rows, { backupPath, inputDigest, migrationSql, expectedRows = EXPECTED_ROWS }) {
  validateRetailYtdRows(rows, expectedRows);
  await db.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  let committed = false;
  try {
    await db.query("SET LOCAL lock_timeout = '15s'");
    await db.query("SET LOCAL statement_timeout = '120s'");
    await db.query(`LOCK TABLE public.${quote(MONTHLY_TABLE)} IN SHARE ROW EXCLUSIVE MODE`);
    const existed = await tableExists(db, YTD_TABLE);
    if (existed) await db.query(`LOCK TABLE public.${quote(YTD_TABLE)} IN SHARE ROW EXCLUSIVE MODE`);
    const monthlyBefore = await periodInventory(db, MONTHLY_TABLE);
    const monthlySecurity = await securityState(db, [MONTHLY_TABLE]);
    await monthlyDigestSnapshot(db);
    const oldYtd = existed
      ? (await db.query(`SELECT * FROM public.${quote(YTD_TABLE)} ORDER BY "ANO","MÊS","DATA","Código Barras SKU"`)).rows
      : [];
    const backupSha256 = await durableJson(backupPath, {
      capturedAt: new Date().toISOString(), scope: `${TARGET_YEAR}_${TARGET_LABEL}`,
      inputDigest, tableExisted: existed, monthlyBefore, oldYtdRows: oldYtd,
    });
    for (const statement of migrationSql.replace(/^\s*--.*$/gm, "").split(";").filter(sql => sql.trim())) {
      await db.query(statement);
    }
    const physicalColumns = (await db.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`, [YTD_TABLE]))
      .rows.map(row => row.column_name);
    if (physicalColumns.length !== HEADERS.length
      || !HEADERS.every(column => physicalColumns.includes(column))) throw Error("unexpected_ytd_schema");
    await stageRows(db, rows);
    await db.query(`CREATE TEMP TABLE retail_ytd_untouched ON COMMIT DROP AS
      SELECT * FROM public.${quote(YTD_TABLE)}
      WHERE NOT ("ANO"=$1 AND "MÊS"=$2) OR "ANO" IS NULL OR "MÊS" IS NULL`,
    [TARGET_YEAR, TARGET_LABEL]);
    await db.query(`DELETE FROM public.${quote(YTD_TABLE)} WHERE "ANO"=$1 AND "MÊS"=$2`,
      [TARGET_YEAR, TARGET_LABEL]);
    const projection = HEADERS.map(quote).join(",");
    await db.query(`INSERT INTO public.${quote(YTD_TABLE)} (${projection})
      SELECT ${projection} FROM retail_ytd_import_stage`);
    const scope = `WHERE "ANO"=${TARGET_YEAR} AND "MÊS"='${TARGET_LABEL}'`;
    if (await exactMultisetDifference(db, YTD_TABLE, scope) !== 0) throw Error("loaded_content_mismatch");
    const untouched = (await db.query(`SELECT count(*)::int AS differences FROM (
      (SELECT * FROM retail_ytd_untouched EXCEPT ALL
        SELECT * FROM public.${quote(YTD_TABLE)}
        WHERE NOT ("ANO"=${TARGET_YEAR} AND "MÊS"='${TARGET_LABEL}')
          OR "ANO" IS NULL OR "MÊS" IS NULL)
      UNION ALL
      (SELECT * FROM public.${quote(YTD_TABLE)}
        WHERE NOT ("ANO"=${TARGET_YEAR} AND "MÊS"='${TARGET_LABEL}')
          OR "ANO" IS NULL OR "MÊS" IS NULL EXCEPT ALL SELECT * FROM retail_ytd_untouched)
    ) differences`)).rows[0].differences;
    if (untouched !== 0) throw Error("unrelated_ytd_period_changed");
    if (await unchangedMonthlyRows(db) !== 0) throw Error("monthly_source_changed");
    if (JSON.stringify(await securityState(db, [MONTHLY_TABLE])) !== JSON.stringify(monthlySecurity)) {
      throw Error("monthly_security_changed");
    }
    const access = (await db.query(`SELECT c.relrowsecurity,
      has_table_privilege('service_role',$1,'SELECT') AS service_read,
      has_table_privilege('anon',$1,'SELECT') AS anon_read,
      has_table_privilege('authenticated',$1,'SELECT') AS authenticated_read,
      (SELECT count(*)::int FROM pg_policies p
        WHERE p.schemaname='public' AND p.tablename=$2) AS policy_count
      FROM pg_class c WHERE c.oid=$1::regclass`, [`public.${YTD_TABLE}`, YTD_TABLE])).rows[0];
    if (!access?.relrowsecurity || !access.service_read || access.anon_read || access.authenticated_read
      || Number(access.policy_count) !== 0) throw Error("ytd_access_policy_mismatch");
    const loaded = Number((await db.query(`SELECT count(*) FROM public.${quote(YTD_TABLE)}
      WHERE "ANO"=$1 AND "MÊS"=$2`, [TARGET_YEAR, TARGET_LABEL])).rows[0].count);
    if (loaded !== expectedRows) throw Error("loaded_count_mismatch");
    const invalidCodes = Number((await db.query(`SELECT count(*) FROM public.${quote(YTD_TABLE)}
      WHERE "ANO"=$1 AND "MÊS"=$2 AND "Código Barras SKU"='0'`, [TARGET_YEAR, TARGET_LABEL])).rows[0].count);
    if (invalidCodes !== 1) throw Error("invalid_code_preservation_mismatch");
    const after = await periodInventory(db, MONTHLY_TABLE);
    await db.query("COMMIT");
    committed = true;
    return { committed: true, inputDigest, backupSha256, backupPath, before: monthlyBefore,
      after, ytdTable: YTD_TABLE, year: TARGET_YEAR, period: TARGET_LABEL,
      loadedRows: loaded, preservedInvalidBarcodeRows: invalidCodes,
      verification: "exact_ytd_row_multiset_monthly_rows_unchanged_rls_checked" };
  } finally {
    if (!committed) await db.query("ROLLBACK");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const input = args[args.indexOf("--input") + 1];
  if (!input || !resolve(input).startsWith(resolve("attached_assets") + "/")
    && !resolve(input).startsWith(resolve("generated-artifacts/retail-ytd") + "/")) {
    throw Error("expected_retail_ytd_input");
  }
  const bytes = await readFile(input);
  const inputDigest = digest(bytes);
  const rows = parseRetailYtdCsv(bytes.toString("utf8"));
  const validation = validateRetailYtdRows(rows);
  const apply = args.includes("--apply");
  if (apply && args[args.indexOf("--approved-sha256") + 1] !== inputDigest) throw Error("approval_digest_mismatch");
  const db = await openExternalSupabase("ibhub-authorized-retail-ytd-import");
  try {
    if (!apply) {
      await db.query("BEGIN READ ONLY");
      try {
        console.log(JSON.stringify({ readOnly: true, inputDigest, validation,
          monthly: await periodInventory(db, MONTHLY_TABLE), ytdTableExists: await tableExists(db, YTD_TABLE),
          ytd: await periodInventory(db, YTD_TABLE) }));
      } finally { await db.query("ROLLBACK"); }
      return;
    }
    const backupPath = resolve(`generated-artifacts/retail-ytd/backup-${new Date().toISOString().replaceAll(/[:.]/g, "-")}.json.gz`);
    const migrationSql = await readFile("supabase/migrations/v221_retail_ytd_source.sql", "utf8");
    const result = await applyRetailYtd(db, rows, { backupPath, inputDigest, migrationSql });
    await durableJson(resolve(`generated-artifacts/retail-ytd/receipt-${Date.now()}.json.gz`), result);
    console.log(JSON.stringify({ ...result, validation }));
  } finally { await db.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(JSON.stringify({ ok: false, error: error.code ?? error.name }));
    process.exitCode = 1;
  });
}
