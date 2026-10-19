/**
 * External Supabase inventory. No application startup imports and no DB writes.
 * Run with node --experimental-strip-types scripts/src/auditRetailQuality.mjs.
 */
import { createRequire } from "node:module";
import { writeFile, readFile, mkdir } from "node:fs/promises";
import { inspectRetailEanQuality } from "../../artifacts/api-server/src/lib/marketAiRetailQuality.ts";

const require = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const { Client } = require("pg");

async function main() {
  if (process.argv.includes("--export")) {
    const data = JSON.parse(await readFile("/tmp/retail-quality-inventory.json", "utf8"));
    const csv = value => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const headers = ["EAN_OU_GTIN", "TIPO_ALERTA", "QUANTIDADE_REGISTROS", "IDS_FONTE",
      "CAMPOS_DIVERGENTES", "VALORES_OBSERVADOS", "FONTES", "DESCRICOES"];
    const lines = [headers];
    for (const issue of data.issues.filter(i => i.ean)) {
      lines.push([issue.ean, issue.code, issue.rowCount, issue.rowIds.join(" | "),
        issue.fields.join(" | "), JSON.stringify(issue.values), issue.sources.join(" | "),
        JSON.stringify(issue.descriptions)]);
    }
    for (const row of data.invalidEanEvidence) {
      lines.push([row.ean, "outside_current_8_to_13_digit_contract", 1, row.id,
        "CODIGO BARRA", "GTIN-14: validar unidade comercial; não converter automaticamente",
        row.source, row.description]);
    }
    for (const group of data.compatibleRepeatedEvidence) {
      lines.push([group.ean, "compatible_identity_period_unverified", group.rowCount,
        group.rowIds.join(" | "), "", "", group.sources.join(" | "), ""]);
    }
    await mkdir("generated-artifacts/retail-quality", { recursive: true });
    const path = "generated-artifacts/retail-quality/inventario-retail-2026-10-19.csv";
    await writeFile(path, "\uFEFF" + lines.map(line => line.map(csv).join(";")).join("\r\n"));
    console.log(JSON.stringify({ path, evidenceRows: lines.length - 1, observedAt: data.observedAt }));
    return;
  }
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co`
    || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Database identity mismatch");
  }
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("ssl")) url.searchParams.delete(key);
  }
  const certificate = await fetch(
    "https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!certificate.ok) throw new Error("Trusted certificate unavailable");
  const client = new Client({
    connectionString: url.toString(), ssl: { ca: await certificate.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 60_000,
    application_name: "ibhub-read-only-retail-quality-audit",
  });
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    if ((await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only !== "on") {
      throw new Error("Read-only protection unavailable");
    }
    const columns = (await client.query(`SELECT column_name,data_type FROM information_schema.columns
      WHERE table_schema='public' AND table_name='market_brasil_retail' ORDER BY ordinal_position`)).rows;
    const { rows: [meta] } = await client.query(
      "SELECT now() AS observed_at, count(*)::int AS rows FROM public.market_brasil_retail");
    if (process.argv.includes("--schema")) {
      console.log(JSON.stringify({ meta, columns }, null, 2));
      return;
    }
    if (meta.rows > 500_000) throw new Error("Inventory row safety cap exceeded");
    const wanted = ["id", "CODIGO BARRA", "MARCA", "FABRICANTE", "PAIS DE ORIGEM",
      "TAM. EMBALAGEM", "CATEGORIA", "TIPO", "FINO / MESA", "NAC / IMP", "DESCRICAO COMPLETA",
      "CONTEUDO", "TAM. GARRAFA", "IMP 24 MESES", "PRECO RETAIL", "GARRAFAS", "FONTE",
      "PRECO POR LITRO", "PRECO POR LITRO_1", "LITROS TOTAIS", "CX9L", "SEG PRECO RETAIL",
      "FATURAMENTO TOTAL"];
    const names = new Set(columns.map(c => c.column_name));
    if (!wanted.every(name => names.has(name))) throw new Error("Unexpected Retail schema");
    const projection = wanted.map(name => `"${name.replaceAll('"', '""')}"`).join(",");
    const rows = (await client.query(`SELECT ${projection} FROM public.market_brasil_retail ORDER BY id`)).rows;
    if (rows.length !== meta.rows) throw new Error("Incomplete inventory");
    const result = inspectRetailEanQuality(rows);
    const fold = value => String(value ?? "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    const missing = value => /^(?:|[-?]+|N\/?A|N\/D|NULL|NAO INFORMAD[OA]|SEM (?:INFORMACAO|DESCRICAO|ESPECIFICACAO))$/.test(fold(value));
    const groups = new Map();
    for (const row of rows) {
      const ean = String(row["CODIGO BARRA"] ?? "").trim();
      const group = groups.get(ean) ?? [];
      group.push(row);
      groups.set(ean, group);
    }
    const issues = result.issues.map(issue => {
      const group = groups.get(issue.ean) ?? [];
      return { ...issue, rowIds: group.map(r => r.id),
        values: Object.fromEntries(issue.fields.map(field => [field,
          [...new Set(group.map(r => r[field]))]])),
        sources: [...new Set(group.map(r => r.FONTE))],
        descriptions: [...new Set(group.map(r => r["DESCRICAO COMPLETA"]))],
      };
    });
    const problemEans = new Set(result.issues.map(i => i.ean));
    const blankRows = rows.filter(r => missing(r["DESCRICAO COMPLETA"]));
    const affectedRows = rows.filter(r => !/^\d{8,13}$/.test(String(r["CODIGO BARRA"] ?? ""))
      || problemEans.has(String(r["CODIGO BARRA"])));
    const duplicateSignatures = new Map();
    for (const row of rows) {
      const signature = JSON.stringify(wanted.filter(f => f !== "id").map(f => row[f]));
      duplicateSignatures.set(signature, (duplicateSignatures.get(signature) ?? 0) + 1);
    }
    const sourceProfiles = [...new Set(rows.map(r => r.FONTE))].map(source => {
      const subset = rows.filter(r => r.FONTE === source);
      return { source, rows: subset.length, missingDescriptions: subset.filter(r => missing(r["DESCRICAO COMPLETA"])).length,
        values: Object.fromEntries(["NAC / IMP", "TIPO", "TAM. EMBALAGEM", "TAM. GARRAFA", "IMP 24 MESES"]
          .map(f => [f, [...new Set(subset.map(r => r[f]))]])),
      };
    });
    const output = {
      observedAt: meta.observed_at, source: "external_application_supabase",
      readOnly: true, complete: true, columns,
      summary: { ...result.summary,
        affectedRows: affectedRows.length,
        missingDescriptionRows: blankRows.length,
        missingDescriptionRecoverableRows: blankRows.filter(r => !problemEans.has(String(r["CODIGO BARRA"]))).length,
        repeatedEanGroups: [...groups.values()].filter(g => g.length > 1).length,
        rowsInRepeatedEanGroups: [...groups.values()].filter(g => g.length > 1).reduce((n,g) => n+g.length,0),
        exactDuplicateGroupsExcludingId: [...duplicateSignatures.values()].filter(n => n > 1).length,
        exactDuplicateExcessRowsExcludingId: [...duplicateSignatures.values()].reduce((n,c) => n+Math.max(c-1,0),0),
        missingByColumn: Object.fromEntries(wanted.filter(f => f !== "id").map(f =>
          [f, rows.filter(r => missing(r[f])).length])),
        sources: [...new Set(rows.map(r => r.FONTE))],
      }, issues, sourceProfiles,
      invalidEanEvidence: rows.filter(r => !/^\d{8,13}$/.test(String(r["CODIGO BARRA"] ?? "")))
        .map(r => ({ id: r.id, ean: r["CODIGO BARRA"], source: r.FONTE, description: r["DESCRICAO COMPLETA"] })),
      compatibleRepeatedEvidence: [...groups.entries()]
        .filter(([ean, g]) => g.length > 1 && /^\d{8,13}$/.test(ean) && !problemEans.has(ean))
        .map(([ean, g]) => ({ ean, rowCount: g.length, rowIds: g.map(r => r.id),
          sources: [...new Set(g.map(r => r.FONTE))] })),
      exactDuplicateEvidence: [...duplicateSignatures.entries()].filter(([, n]) => n > 1)
        .map(([signature, count]) => ({ count, values: JSON.parse(signature) })),
    };
    await writeFile("/tmp/retail-quality-inventory.json", JSON.stringify(output, null, 2));
    console.log(JSON.stringify({ observedAt: output.observedAt, summary: output.summary,
      issueCounts: Object.fromEntries([...new Set(result.issues.map(i => i.code))]
        .map(code => [code, result.issues.filter(i => i.code === code).length])),
      output: "/tmp/retail-quality-inventory.json" }, null, 2));
  } finally {
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}

main().catch(() => {
  // Deliberately never print provider errors, connection URLs or credentials.
  console.error("Inventário não concluído; nenhuma alteração realizada. Verificar conexão, prazo e esquema.");
  process.exitCode = 1;
});
