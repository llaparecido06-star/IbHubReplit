/**
 * One-off, explicitly authorized July replacement in the app's external DB.
 * Default is read-only inspection; --apply performs one atomic transaction.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import pg from "../../lib/db/node_modules/pg/lib/index.js";

const [payloadPath, outputDir, flag] = process.argv.slice(2);
assert(payloadPath && outputDir, "Supply payload and output directory");
const payload = JSON.parse(fs.readFileSync(payloadPath, "utf8"));
assert.equal(payload.period, 202607);
assert.equal(payload.rows.length, 7309);
const dbUrl = new URL(process.env.SUPABASE_DB_URL);
const appRef = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
assert(
  dbUrl.hostname.includes(appRef) || decodeURIComponent(dbUrl.username).endsWith(`.${appRef}`),
  "Database target does not match the app"
);
const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  connectionTimeoutMillis: 8000,
  query_timeout: 180000,
});
const quote = (value) => `"${value.replaceAll('"', '""')}"`;
const july = `"ANO" = 2026 AND ("DATA" = 202607 OR public._mkt_mes("MÊS") = 7)`;
const metrics = [
  ["FOB US$", "fob"], ["C9L", "c9l"],
  ["GARRAFAS", "bottles"], ["LITRO TOTAL", "liters"],
];
const historySql = `
  SELECT "ANO", "MÊS", COUNT(*)::text AS rows,
    md5(string_agg(md5(to_jsonb(t)::text), '' ORDER BY "ID")) AS fingerprint
  FROM public.market_brasil_imports t
  WHERE NOT COALESCE((${july}), false)
  GROUP BY 1,2 ORDER BY 1,2`;
const saveJson = (name, value) => fs.writeFileSync(
  `${outputDir}/${name}`, JSON.stringify(value, null, 2), {mode: 0o600}
);
let committed = false;
let phase = "schema";

try {
  await client.connect();
  await client.query(flag === "--apply" ? "BEGIN" : "BEGIN READ ONLY");
  await client.query("SET LOCAL statement_timeout = '150s'");
  await client.query("SET LOCAL lock_timeout = '10s'");
  const schema = (await client.query(`
    SELECT column_name, data_type FROM information_schema.columns
    WHERE table_schema='public' AND table_name='market_brasil_imports'
    ORDER BY ordinal_position
  `)).rows;
  const columns = schema.map((column) => column.column_name);
  const inputColumns = columns.filter((column) => column !== "ID");
  for (const row of payload.rows) {
    assert.deepEqual(Object.keys(row).sort(), [...inputColumns].sort(), "Payload/schema mismatch");
    assert.equal(row.DATA, 202607);
    assert.equal(row.ANO, 2026);
    assert.equal(row["MÊS"], "G-JUL");
  }
  if (flag !== "--apply") {
    const current = (await client.query(
      `SELECT COUNT(*)::text AS rows FROM public.market_brasil_imports WHERE ${july}`
    )).rows[0];
    await client.query("ROLLBACK");
    console.log(JSON.stringify({mode: "read_only", target_matches_app: true, current_july: current.rows, incoming: payload.rows.length}));
  } else {
    fs.mkdirSync(outputDir, {recursive: true});
    await client.query("LOCK TABLE public.market_brasil_imports IN SHARE ROW EXCLUSIVE MODE");
    phase = "history-backup";
    const beforeHistory = (await client.query(historySql)).rows;
    const oldJuly = (await client.query(
      `SELECT * FROM public.market_brasil_imports WHERE ${july} ORDER BY "ID"`
    )).rows;
    saveJson("july-2026-before.json", {period: 202607, rows: oldJuly});
    saveJson("history-before.json", beforeHistory);
    const maxId = (await client.query(
      'SELECT COALESCE(MAX("ID"),0)::text AS id FROM public.market_brasil_imports'
    )).rows[0].id;
    const definitions = schema.filter((column) => column.column_name !== "ID").map((column) => {
      assert(["text", "numeric", "integer", "bigint"].includes(column.data_type));
      return `${quote(column.column_name)} ${column.data_type}`;
    }).join(", ");
    phase = "stage";
    await client.query(
      "CREATE TEMP TABLE july_import_stage (LIKE public.market_brasil_imports INCLUDING DEFAULTS) ON COMMIT DROP"
    );
    await client.query(`
      INSERT INTO july_import_stage (${columns.map(quote).join(", ")})
      SELECT $2::bigint + a.ordinality, ${inputColumns.map((column) => `r.${quote(column)}`).join(", ")}
      FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS a(data, ordinality)
      CROSS JOIN LATERAL jsonb_to_record(a.data) AS r(${definitions})
    `, [JSON.stringify(payload.rows), maxId]);
    const stageTotals = (await client.query(`
      SELECT COUNT(*)::text AS rows,
        ${metrics.map(([column, alias]) => `SUM(${quote(column)})::text AS ${alias}`).join(", ")}
      FROM july_import_stage
    `)).rows[0];
    assert.equal(Number(stageTotals.rows), 7309);
    phase = "source-totals";
    for (const [column, alias] of metrics) {
      const equal = (await client.query("SELECT $1::numeric = $2::numeric AS equal", [
        stageTotals[alias], payload.totals[column],
      ])).rows[0].equal;
      assert(equal, `Source total mismatch: ${column}`);
    }
    if (oldJuly.length) {
      await client.query(`DELETE FROM public.market_brasil_imports WHERE ${july}`);
    }
    phase = "insert";
    const inserted = await client.query(`
      INSERT INTO public.market_brasil_imports (${columns.map(quote).join(", ")})
      SELECT ${columns.map(quote).join(", ")} FROM july_import_stage ORDER BY "ID"
    `);
    assert.equal(inserted.rowCount, 7309);
    phase = "record-comparison";
    const mismatches = (await client.query(`
      SELECT COUNT(*)::text AS rows FROM (
        (SELECT * FROM july_import_stage EXCEPT ALL
         SELECT * FROM public.market_brasil_imports WHERE ${july})
        UNION ALL
        (SELECT * FROM public.market_brasil_imports WHERE ${july}
         EXCEPT ALL SELECT * FROM july_import_stage)
      ) differences
    `)).rows[0].rows;
    assert.equal(mismatches, "0", "Inserted records differ from staging");
    phase = "history-comparison";
    const afterHistory = (await client.query(historySql)).rows;
    assert.deepEqual(afterHistory, beforeHistory, "Historical records changed");
    phase = "ranking";
    const ranking = (await client.query(`
      SELECT * FROM public.market_brasil_imports_filtered(
        p_dimension := 'pais_origem', p_ano_corte := 2026, p_ano_fim := 2026,
        p_mes_min := 7, p_mes_max := 7, p_top_n := 5, p_rank_by := 'fob'
      )
    `)).rows;
    assert(ranking.length > 0, "Ranking RPC returned no data");
    assert(ranking.every((row) => typeof row.entity === "string" && row.entity.length > 0
      && Number.isFinite(Number(row.share_pct)) && Number(row.share_pct) >= 0
      && Number(row.share_pct) <= 100), "Ranking RPC returned invalid rows");
    phase = "export";
    const exports = (await client.query(
      'SELECT * FROM july_import_stage ORDER BY "ID"'
    )).rows;
    const csvCell = (value) => {
      const text = value == null ? "" : String(value);
      return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const csv = [columns.map(csvCell).join(","), ...exports.map((row) =>
      columns.map((column) => csvCell(row[column])).join(",")
    )].join("\r\n") + "\r\n";
    fs.writeFileSync(`${outputDir}/brasil-importacao-julho-2026.csv`, csv, {mode: 0o600});
    const report = {
      status: "validated_before_commit",
      source_sha256: payload.source_sha256,
      csv_sha256: crypto.createHash("sha256").update(csv).digest("hex"),
      period: 202607, replaced_rows: oldJuly.length, inserted_rows: inserted.rowCount,
      source_totals_match: true, history_unchanged: true, ranking_rpc_ok: true,
      ranking_rows: ranking.length,
      corrected_c9l: payload.corrected_c9l,
      repeated_rows_preserved: payload.repeated_rows_preserved,
      id_min: exports[0].ID, id_max: exports.at(-1).ID,
      totals: stageTotals,
    };
    saveJson("import-report.json", report);
    phase = "commit";
    await client.query("COMMIT");
    committed = true;
    report.status = "committed";
    saveJson("import-report.json", report);
    console.log(JSON.stringify({...report, totals: undefined}));
  }
} catch (error) {
  if (!committed) await client.query("ROLLBACK").catch(() => {});
  // Do not print connection details, payload rows, or secrets on failures.
  console.error(JSON.stringify({
    status: committed ? "committed_report_error" : "rolled_back",
    code: error.code || error.name, phase,
    assertion: error.code === "ERR_ASSERTION" ? error.message.split("\n")[0] : undefined,
  }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}