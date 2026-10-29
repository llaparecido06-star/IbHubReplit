import { createRequire } from "node:module";
const { Client } = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url))("pg");

export async function openExternalSupabase(applicationName) {
  const url = new URL(process.env.SUPABASE_DB_URL);
  const ref = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  if (!(url.hostname === `db.${ref}.supabase.co` || decodeURIComponent(url.username).endsWith(`.${ref}`))) {
    throw Error("External database identity mismatch");
  }
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("ssl")) url.searchParams.delete(key);
  const ca = await fetch("https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt", { signal: AbortSignal.timeout(15000) });
  if (!ca.ok) throw Error("Official CA unavailable");
  const db = new Client({ connectionString: url.toString(), ssl: { ca: await ca.text(), rejectUnauthorized: true },
    connectionTimeoutMillis: 12000, statement_timeout: 30000, application_name: applicationName });
  await db.connect();
  return db;
}
