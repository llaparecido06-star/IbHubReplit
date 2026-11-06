/** Authorized additive catalogue update only; default is a dry run. No billing writes. */
const FEATURE = "Calculadora de importação pós-reforma";
const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) throw Error("Configured Supabase credentials unavailable");
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const call = async (query, options = {}) => {
  const response = await fetch(`${base}/rest/v1/plans?${query}`, {
    ...options, headers: { ...headers, ...options.headers }, signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error(`Catalogue request failed: ${response.status}`);
  return response.json();
};
const rows = await call("select=id,name,price_cents,features&order=sort_order");
if (!rows.some(p => p.id === "starter") || !rows.some(p => p.id === "gratuito")) throw Error("Unexpected catalogue target");
const paid = rows.filter(p => Number(p.price_cents) > 0);
for (const plan of paid) {
  const current = Array.isArray(plan.features) ? plan.features : [];
  if (current.includes(FEATURE)) { console.log(JSON.stringify({ id: plan.id, status: "already_enabled" })); continue; }
  if (!process.argv.includes("--apply")) { console.log(JSON.stringify({ id: plan.id, status: "would_enable" })); continue; }
  // PostgREST text[] equality makes this a compare-and-swap: preserve concurrent admin edits.
  const arrayLiteral = `{${current.map(v => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
  const query = new URLSearchParams({ id: `eq.${plan.id}`, features: `eq.${arrayLiteral}`, select: "id,features" });
  const updated = await call(query, {
    method: "PATCH", headers: { Prefer: "return=representation" },
    body: JSON.stringify({ features: [...current, FEATURE] }),
  });
  if (updated.length !== 1 || !updated[0].features?.includes(FEATURE)) throw Error(`Concurrent catalogue change for ${plan.id}; review before retry`);
  console.log(JSON.stringify({ id: plan.id, status: "enabled" }));
}
const verified = await call("select=id,price_cents,features");
const missing = verified.filter(p => Number(p.price_cents) > 0 && !p.features?.includes(FEATURE));
if (process.argv.includes("--apply") && missing.length) throw Error("Paid catalogue verification failed");
const unchangedFree = rows.filter(p => Number(p.price_cents) === 0);
for (const before of unchangedFree) {
  const after = verified.find(p => p.id === before.id);
  if (JSON.stringify(after?.features) !== JSON.stringify(before.features)) throw Error("Free-plan features changed during operation");
}
console.log(JSON.stringify({ paidPlans: paid.length, freePlansPreserved: unchangedFree.length, mode: process.argv.includes("--apply") ? "applied" : "dry_run" }));
