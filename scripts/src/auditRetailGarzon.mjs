// Read-only diagnosis against the application's external Supabase, not a paid AI call.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { inspectRetailEanQuality, selectRetailRowsForProductList } from "../../artifacts/api-server/src/lib/marketAiRetailQuality.ts";
const { Client } = createRequire(resolve(process.cwd(), "artifacts/api-server/package.json"))("pg");
let client;
try {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw new Error("Target mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.toLowerCase().startsWith("ssl")) url.searchParams.delete(key);
  const certificate = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt",
    { signal: AbortSignal.timeout(15_000) });
  if (!certificate.ok) throw new Error("Certificate unavailable");
  client = new Client({ connectionString: url.toString(), ssl: { ca: await certificate.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12_000, statement_timeout: 30_000 });
  await client.connect();
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  if ((await client.query("SHOW transaction_read_only")).rows[0].transaction_read_only !== "on") throw new Error("Read-only required");
  const { rows } = await client.query(`
    WITH candidates AS (
      SELECT DISTINCT "FONTE", "CODIGO BARRA" FROM public.market_brasil_retail
      WHERE "MARCA" ILIKE '%GARZ%'
    )
    SELECT r.* FROM public.market_brasil_retail r
    JOIN candidates c ON r."FONTE" IS NOT DISTINCT FROM c."FONTE"
      AND r."CODIGO BARRA" IS NOT DISTINCT FROM c."CODIGO BARRA"
    ORDER BY r.id LIMIT 10001`);
  if (rows.length > 10000) throw new Error("Evidence safety cap exceeded");
  const bySource = ["SCANTECH", "VAREJO"].map((source, index) => {
    const group = rows.filter(row => row.FONTE === source);
    const quality = inspectRetailEanQuality(group);
    const available = selectRetailRowsForProductList(group);
    return { label: `Conjunto ${index === 0 ? "A" : "B"}`, rows: group.length,
      summary: quality.summary, issues: quality.issues,
      availableForListing: available.rows.length, excludedDescriptionEans: available.excludedDescriptionEans,
      records: group.map(row => ({ id: row.id, ean: String(row["CODIGO BARRA"]), brand: row.MARCA,
        description: row["DESCRICAO COMPLETA"], size: row["TAM. EMBALAGEM"],
        type: row.TIPO, category: row.CATEGORIA, origin: row["PAIS DE ORIGEM"] })),
    };
  });
  // Only non-personal product fields in the diagnostic; no sessions, customers or financial events queried.
  await writeFile("/tmp/retail-garzon-diagnostic.json", JSON.stringify({ readOnly: true, bySource }, null, 2));
  console.log(JSON.stringify({ readOnly: true, bySource: bySource.map(({ records, ...summary }) => summary) }, null, 2));
} catch {
  console.error("Read-only Garzon diagnosis failed; no credentials or raw provider errors logged.");
  process.exitCode = 1;
} finally {
  if (client) {
    await client.query("ROLLBACK").catch(() => {});
    await client.end().catch(() => {});
  }
}
