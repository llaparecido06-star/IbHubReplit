import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { applyRetailYtd, HEADERS, parseRetailYtdCsv, validateRetailYtdRows } from "./importRetailYtd.mjs";

const { PGlite } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("@electric-sql/pglite");
const quote = value => `"${value.replaceAll('"', '""')}"`;
const base = (barcode, name) => Object.fromEntries(HEADERS.map(column => [column, ({
  ANO: "2026", "MÊS": "JAN-NOV", DATA: "2026-11-01", "Código Barras SKU": barcode,
  "Nome SKU": name, "NACIONAL / IMPORTADO": "IMPORTADO", ORIGEM: "PORTUGAL",
  REGIAO: "DOURO", DOC: "OUTROS", CATEGORIA: "VINHO", "FINO / MESA / SIDRA": "VINHO FINO",
  TIPO: "TINTO", UVA: "TOURIGA", "TIPO ESPUMANTE": "NAO APLICADO", "Marca SKU": "MARCA",
  EMPRESA: "PRODUTOR", FORMATO_EMBALAGEM: "GARRAFA PADRAO (750ML)",
  "TAM. EMBALAGEM (ML)": "750", "TAM. GARRAFA (L)": "0.750", GARRAFAS: "10",
  LITROS: "7.5", CX9L: "0.833333", PREÇO: "80.50", FATURAMENTO: "805.00", "SEG PRECO RETAIL": "B",
})[column]]));
const migrationSql = await readFile("supabase/migrations/v221_retail_ytd_source.sql", "utf8");

async function fixture() {
  const db = new PGlite();
  await db.waitReady;
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  const columns = HEADERS.map(name => `${quote(name)} ${name === "ANO" ? "bigint"
    : name === "Código Barras SKU" ? "bigint" : "text"}`).join(",");
  await db.exec(`CREATE TABLE public.market_ai_brasil_retail_mensal (${columns});
    ALTER TABLE public.market_ai_brasil_retail_mensal ENABLE ROW LEVEL SECURITY;
    INSERT INTO public.market_ai_brasil_retail_mensal ("ANO","MÊS","DATA","Código Barras SKU","Nome SKU")
      VALUES (2026,'OUTUBRO','202610',12345678,'MENSAL PRESERVADO');
    CREATE TABLE public.market_ai_brasil_retail_ytd (${columns});
    ALTER TABLE public.market_ai_brasil_retail_ytd
      ALTER COLUMN "Código Barras SKU" TYPE text USING "Código Barras SKU"::text;
    INSERT INTO public.market_ai_brasil_retail_ytd ("ANO","MÊS","DATA","Código Barras SKU","Nome SKU")
      VALUES (2025,'JAN-NOV','2025-11-01','00123456','YTD PRESERVADO'),
             (2026,'JAN-NOV','2026-11-01','0','YTD ANTIGO');`);
  const root = await mkdtemp(join(tmpdir(), "retail-ytd-import-"));
  return {
    db, root, close: async () => { await db.close(); await rm(root, { recursive: true, force: true }); },
    options: { backupPath: join(root, "backup.json.gz"), inputDigest: "fixture-only", migrationSql, expectedRows: 2 },
  };
}

test("CSV parser retains source barcode text and normalizes Brazilian decimals", () => {
  const first = base("00123456", "VINHO; ESPECIAL");
  const csvRow = HEADERS.map(key => {
    const value = key === "PREÇO" ? "1.234,50" : first[key];
    return `"${String(value).replaceAll('"', '""')}"`;
  }).join(";");
  const rows = parseRetailYtdCsv(`\uFEFF${HEADERS.join(";")}\r\n${csvRow}\r\n`);
  assert.equal(rows[0]["Código Barras SKU"], "00123456");
  assert.equal(rows[0]["Nome SKU"], "VINHO; ESPECIAL");
  assert.equal(rows[0]["PREÇO"], "1234.50");
  assert.equal(validateRetailYtdRows([rows[0], { ...rows[0], "Código Barras SKU": "0" }], 2).invalidIdentityRows, 1);
});

test("replaces only the same YTD snapshot, preserves monthly and other-year rows, and verifies backup", async () => {
  const f = await fixture();
  try {
    const rows = [base("00123456", "VINHO NOVO"), base("0", "VINHO SEM EAN")];
    const result = await applyRetailYtd(f.db, rows, f.options);
    assert.equal(result.loadedRows, 2);
    assert.equal(result.preservedInvalidBarcodeRows, 1);
    assert.deepEqual(result.before, result.after);
    const loaded = (await f.db.query(`SELECT "Código Barras SKU","Nome SKU" FROM market_ai_brasil_retail_ytd
      WHERE "ANO"=2026 AND "MÊS"='JAN-NOV' ORDER BY "Código Barras SKU"`)).rows;
    assert.deepEqual(loaded, [
      { "Código Barras SKU": "0", "Nome SKU": "VINHO SEM EAN" },
      { "Código Barras SKU": "00123456", "Nome SKU": "VINHO NOVO" },
    ]);
    assert.equal((await f.db.query(`SELECT "Nome SKU" FROM market_ai_brasil_retail_ytd
      WHERE "ANO"=2025 AND "MÊS"='JAN-NOV'`)).rows[0]["Nome SKU"], "YTD PRESERVADO");
    assert.equal((await f.db.query(`SELECT "Nome SKU" FROM market_ai_brasil_retail_mensal
      WHERE "MÊS"='OUTUBRO'`)).rows[0]["Nome SKU"], "MENSAL PRESERVADO");
    const backup = JSON.parse(gunzipSync(await readFile(f.options.backupPath)));
    assert.equal(backup.oldYtdRows.length, 2);
    assert.equal(backup.tableExisted, true);
    assert.equal((await f.db.query(`SELECT relrowsecurity FROM pg_class
      WHERE oid='public.market_ai_brasil_retail_ytd'::regclass`)).rows[0].relrowsecurity, true);
  } finally { await f.close(); }
});

test("failed YTD replacement rolls back and leaves old snapshot intact", async () => {
  const f = await fixture();
  try {
    const db = { query: async (sql, params) => {
      if (sql.startsWith('INSERT INTO public."market_ai_brasil_retail_ytd"')) throw Error("fixture_failure");
      return f.db.query(sql, params);
    } };
    await assert.rejects(applyRetailYtd(db, [base("00123456", "VINHO NOVO"), base("0", "VINHO SEM EAN")],
      f.options), /fixture_failure/);
    const rows = (await f.db.query(`SELECT "Nome SKU" FROM market_ai_brasil_retail_ytd
      WHERE "ANO"=2026 AND "MÊS"='JAN-NOV'`)).rows;
    assert.deepEqual(rows.map(row => row["Nome SKU"]), ["YTD ANTIGO"]);
    const backup = JSON.parse(gunzipSync(await readFile(f.options.backupPath)));
    assert.equal(backup.oldYtdRows.length, 2);
  } finally { await f.close(); }
});
