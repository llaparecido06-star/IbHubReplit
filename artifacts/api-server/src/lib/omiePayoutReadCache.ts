import { createHash } from "node:crypto";

// Omie rejects identical queries repeated within 60 seconds (even queries use POST).
// Share only these fixed READS across payout preview and approval. A credential change
// changes the digest; raw credentials, bodies and response text are never logged.
const reads = new Set(["ListarEmpresas","ListarCategorias","ListarContasCorrentes","ListarLancCC",
  "ConsultarContaReceber","ListarMovimentos","ConsultaLancCC"]);
export function createPayoutReadCache(fetchImpl: typeof fetch = globalThis.fetch, now = () => Date.now()) {
  const cache = new Map<string, { at: number; response: Promise<Response> }>();
  return (async (url, init) => {
    const body = typeof init?.body === "string" ? init.body : "";
    let method: string;
    try { method = JSON.parse(body).call; } catch { throw Error("payout_read_method_not_allowed"); }
    const target = new URL(String(url));
    if (target.origin !== "https://app.omie.com.br" || !target.pathname.startsWith("/api/v1/")
      || init?.method !== "POST" || !reads.has(method)) throw Error("payout_read_method_not_allowed");
    const key = createHash("sha256").update(`${target.href}:${body}`).digest("hex");
    const prior = cache.get(key);
    if (prior && now() - prior.at < 65_000) return (await prior.response).clone();
    for (const [k,v] of cache) if (now() - v.at >= 65_000) cache.delete(k);
    if (cache.size >= 2000) throw Error("payout_read_cache_capacity");
    const response = fetchImpl(url,init);
    // Store rejected reads too: repeating a throttled/uncertain query is not evidence.
    cache.set(key,{ at: now(), response });
    return (await response).clone();
  }) as typeof fetch;
}
export const payoutReadFetch = createPayoutReadCache();
