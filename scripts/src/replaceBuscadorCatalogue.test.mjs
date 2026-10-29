import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATALOGUE_COLUMNS, prepareCatalogue, replaceCatalogue } from "./replaceBuscadorCatalogue.mjs";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");

test("catalogue replacement is exact, private, repeatable and atomic (isolated SQL)", { timeout: 90000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "buscador-fixture-"));
  const cluster = join(dir, "pg");
  let db, started = false;
  try {
    execFileSync("initdb", ["-D", cluster, "-U", "fixture", "-A", "trust", "--no-locale"], { stdio: "ignore" });
    execFileSync("pg_ctl", ["-D", cluster, "-l", join(dir, "server.log"),
      "-o", `-k ${dir} -p 55443 -h ''`, "-w", "start"], { stdio: "ignore" });
    started = true;
    db = new Client({ host: dir, port: 55443, user: "fixture", database: "postgres" });
    await db.connect();
    await db.query("create role anon;create role authenticated;create role service_role;");
    for (const [table, columns] of Object.entries(CATALOGUE_COLUMNS)) {
      await db.query(`create table ${table}(id ${table === "wine_imports" ? "bigserial" : "uuid default gen_random_uuid()"} primary key,
        created_at timestamptz not null default now(),${columns.map(c => `${c} text`).join(",")})`);
    }
    for (const table of ["profiles", "ai_search_credits", "ai_ia_credits", "bi_reveal_credits", "bi_produtores",
      "bi_exportadores_financeiro", "bi_reveal_log", "ai_credit_usage_log"])
      await db.query(`create table ${table}(id int primary key, preserved text);
        insert into ${table} values(1,'unchanged')`);
    await db.query(`insert into wine_imports(id,marca_completa,exportador,importador,pais_de_origem)
      values(100,'RÓTULO A','EXPORTADOR','IMPORTADOR','CHILE'),
      (101,'rótulo a','EXPORTADOR','IMPORTADOR','CHILE'),
      (999,'ANTIGO','ANTIGO','ANTIGO','CHILE')`);
    await db.query("insert into bi_exportadores(name,origem_exportador,distribuidor) values('EXPORTADOR','CHILE','IMPORTADOR')");
    await db.query("insert into bi_importadores(name,pais,segmentos,exportador) values('IMPORTADOR','CHILE','DISTRIBUIDOR','EXPORTADOR')");
    const input = {
      sourceSha256: "a".repeat(64), sourceFile: "fixture.xlsx",
      summary: { sourceRows: 80210, years: { "2025": 80210 } },
      data: {
        wine_imports: [["RÓTULO A", "EXPORTADOR", "IMPORTADOR", "CHILE"],
          ["rótulo a", "EXPORTADOR", "IMPORTADOR", "CHILE"], ["NOVO", "NOVO", "NOVO", "PORTUGAL"]],
        bi_exportadores: [["EXPORTADOR", "CHILE", "IMPORTADOR"], ["NOVO", "PORTUGAL", "NOVO"]],
        bi_importadores: [["IMPORTADOR", "CHILE", "DISTRIBUIDOR", "EXPORTADOR"],
          ["NOVO", "PORTUGAL", "DISTRIBUIDOR", "NOVO"]],
      },
    };
    const state = async () => (await db.query("select jsonb_agg(to_jsonb(t) order by id) rows from wine_imports t")).rows[0].rows;
    const before = await state();
    assert.equal(prepareCatalogue(input).wine_imports.length, 2);
    assert.throws(() => prepareCatalogue({ ...input, data: { ...input.data, bi_produtores: [] } }), /source contract/);
    assert.throws(() => prepareCatalogue({ ...input, data: { ...input.data, wine_imports: [] } }), /Unsafe catalogue size/);
    assert.throws(() => prepareCatalogue({ ...input, data: { ...input.data, wine_imports: [["", "", "", ""]] } }), /invalid/);
    const check = await replaceCatalogue(db, input);
    assert.equal(check.applied, false);
    assert.deepEqual(await state(), before);
    await assert.rejects(replaceCatalogue(db, input, { apply: true, failAfterWrite: true }), /rollback/);
    assert.deepEqual(await state(), before);
    assert.equal((await db.query("select to_regnamespace('ibhub_catalogue_backups') is null absent")).rows[0].absent, true);
    const done = await replaceCatalogue(db, input, { apply: true });
    assert.equal(done.backupCreated, true);
    assert.equal(done.protectedDataUnchanged, true);
    const after = await state();
    assert.equal(after.length, 2);
    assert.equal(after.find(r => r.marca_completa === "RÓTULO A").id, 100);
    assert.ok(after.find(r => r.marca_completa === "NOVO").id > 999, "removed IDs must not be reused");
    assert.equal(after.find(r => r.id === 100).created_at, before.find(r => r.id === 100).created_at);
    const backup = (await db.query("select catalogues from ibhub_catalogue_backups.snapshots")).rows[0].catalogues;
    assert.deepEqual(backup.wine_imports, before);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await db.query("select has_schema_privilege($1,'ibhub_catalogue_backups','usage') ok", [role])).rows[0].ok, false);
      assert.equal((await db.query("select has_table_privilege($1,'ibhub_catalogue_backups.snapshots','select') ok", [role])).rows[0].ok, false);
    }
    assert.equal((await replaceCatalogue(db, input, { apply: true })).backupCreated, false);
    assert.deepEqual(await state(), after);
    assert.equal((await db.query("select count(*)::int n from ibhub_catalogue_backups.snapshots")).rows[0].n, 1);
    await db.query(`create function fixture_unwanted_write() returns trigger language plpgsql as $$
      begin update ai_search_credits set preserved='changed';return new;end;$$;
      create trigger unwanted_write after insert on wine_imports for each row execute function fixture_unwanted_write()`);
    const changed = structuredClone(input);
    changed.data.wine_imports.push(["TERCEIRO", "NOVO", "NOVO", "PORTUGAL"]);
    await assert.rejects(replaceCatalogue(db, changed, { apply: true }), /Protected data changed/);
    assert.deepEqual(await state(), after);
    assert.equal((await db.query("select preserved from ai_search_credits")).rows[0].preserved, "unchanged");
  } finally {
    if (db) await db.end();
    if (started) execFileSync("pg_ctl", ["-D", cluster, "-m", "immediate", "-w", "stop"], { stdio: "ignore" });
    await rm(dir, { recursive: true, force: true });
  }
});
