import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { applyRefresh } from "./importRetailRefresh.mjs";

const { PGlite } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("@electric-sql/pglite");
const quote = name => `"${name.replaceAll('"', '""')}"`;
const data = {
  consolidated: [{
    FONTE: "SCANTECH", PERIODO: "24M", DATA: "24-26", "CODIGO BARRA": "1234567890123",
    "DESCRICAO COMPLETA": "FIXTURE VINHO", "ID FONTE": "1",
    "GARRAFAS": "10", "LITROS TOTAIS": "7.5", "CX9L": ".8333333",
    REGIAO: "FIXTURE", DOC: "OUTROS", UVA: "OUTROS", "TIPO ESPUMANTE": "NAO APLICADO",
    "FORMATO EMBALAGEM": "GARRAFA PADRAO (750ML)",
  }],
  monthly: [
    { ANO: "2026", "MÊS": "SETEMBRO", DATA: "202609", "Código Barras SKU": "1234567890123", "Nome SKU": "FIXTURE SETEMBRO" },
    { ANO: "2026", "MÊS": "OUTUBRO", DATA: "202610", "Código Barras SKU": "1234567890123", "Nome SKU": "FIXTURE OUTUBRO" },
  ],
};

async function fixture() {
  const db = new PGlite();
  await db.waitReady;
  const root = await mkdtemp(join(tmpdir(), "retail-import-fixture-"));
  const columns = Object.keys(data.consolidated[0]).map(name =>
    `${quote(name)} ${name === "CODIGO BARRA" ? "bigint" : "text"}`).join(",");
  await db.exec(`CREATE TABLE public.market_brasil_retail (id bigint,${columns});
    CREATE TABLE public.market_ai_brasil_retail_mensal
      ("ANO" bigint,"MÊS" text,"DATA" text,"Código Barras SKU" bigint,"Nome SKU" text);
    INSERT INTO public.market_brasil_retail (id,"FONTE","DESCRICAO COMPLETA")
      VALUES (8,'VAREJO','FIXTURE ANTIGA');
    INSERT INTO public.market_ai_brasil_retail_mensal
      VALUES (2026,'SETEMBRO','202609',1234567890123,'FIXTURE SET ANTIGO'),
             (2026,'AGOSTO','202608',1234567890123,'FIXTURE PRESERVADA');`);
  const options = {
    backupPath: join(root, "backup.json.gz"), inputDigest: "fixture-only",
    migrationSql: await readFile("supabase/migrations/v220_retail_standardized_columns.sql", "utf8"),
  };
  return { db, root, options, close: async () => { await db.close(); await rm(root, { recursive: true, force: true }); } };
}

test("atomic full consolidated replacement, separate months, full verified backup and repeat", async () => {
  const f = await fixture();
  try {
    const result = await applyRefresh(f.db, data, f.options);
    assert.equal(result.committed, true);
    const consolidated = (await f.db.query('SELECT * FROM market_brasil_retail')).rows;
    assert.equal(consolidated.length, 1);
    assert.equal(consolidated[0].FONTE, "SCANTECH");
    assert.equal(consolidated[0].id, 9);
    assert.equal(consolidated[0]["GARRAFAS"], "10");
    const monthly = (await f.db.query('SELECT * FROM market_ai_brasil_retail_mensal ORDER BY "DATA"')).rows;
    assert.deepEqual(monthly.map(row => row.DATA), ["202608", "202609", "202610"]);
    assert.equal(monthly[0]["Nome SKU"], "FIXTURE PRESERVADA");
    assert.equal(monthly[1]["Nome SKU"], "FIXTURE SETEMBRO");
    assert.equal((await f.db.query(`SELECT relreplident FROM pg_class
      WHERE oid='public.market_ai_brasil_retail_mensal'::regclass`)).rows[0].relreplident, "f");
    const backup = JSON.parse(gunzipSync(await readFile(f.options.backupPath)));
    assert.equal(backup.tables.market_brasil_retail[0].FONTE, "VAREJO");
    assert.equal(backup.tables.market_ai_brasil_retail_mensal.length, 2);
    await applyRefresh(f.db, data, { ...f.options, backupPath: join(f.root, "backup-repeat.json.gz") });
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM market_brasil_retail")).rows[0].n, 1);
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM market_ai_brasil_retail_mensal")).rows[0].n, 3);
  } finally { await f.close(); }
});

for (const failure of ["INSERT INTO public.market_brasil_retail", "INSERT INTO public.market_ai_brasil_retail_mensal"]) {
  test(`rollback and recoverable backup on fixture failure at ${failure}`, async () => {
    const f = await fixture();
    try {
      const db = { query: async (sql, params) => {
        if (sql.startsWith(failure)) throw Error("fixture_failure");
        return f.db.query(sql, params);
      } };
      await assert.rejects(applyRefresh(db, data, f.options), /fixture_failure/);
      assert.equal((await f.db.query("SELECT \"FONTE\" FROM market_brasil_retail")).rows[0].FONTE, "VAREJO");
      const months = (await f.db.query('SELECT "Nome SKU" FROM market_ai_brasil_retail_mensal ORDER BY "DATA"')).rows;
      assert.deepEqual(months.map(row => row["Nome SKU"]), ["FIXTURE PRESERVADA", "FIXTURE SET ANTIGO"]);
      const backup = JSON.parse(gunzipSync(await readFile(f.options.backupPath)));
      assert.equal(backup.tables.market_brasil_retail.length, 1);
    } finally { await f.close(); }
  });
}

test("backup failure prevents any replacement", async () => {
  const f = await fixture();
  try {
    // Exclusive-create must refuse to overwrite an existing backup.
    const { writeFile } = await import("node:fs/promises");
    await writeFile(f.options.backupPath, "existing");
    await assert.rejects(applyRefresh(f.db, data, f.options), { code: "EEXIST" });
    assert.equal((await f.db.query("SELECT \"FONTE\" FROM market_brasil_retail")).rows[0].FONTE, "VAREJO");
  } finally { await f.close(); }
});
