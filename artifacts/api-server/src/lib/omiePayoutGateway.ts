import { BatchError } from "./omieBatchModel.js";
import type { CashEntry } from "./omiePayoutModel.js";

/** Deliberately read-only. Existing bank credits must never be duplicated by IncluirLancCC. */
export function createPayoutCashReader(options: { fetchImpl?: typeof fetch; key?: string; secret?: string } = {}) {
  return async (): Promise<CashEntry[]> => {
    const key = options.key ?? process.env.OMIE_APP_KEY, secret = options.secret ?? process.env.OMIE_APP_SECRET;
    if (!key || !secret) throw new BatchError("credentials_missing", 503);
    const rows: CashEntry[] = [];
    let count: number | undefined, pages: number | undefined;
    const deadline = Date.now() + 90_000;
    for (let page = 1; page <= 200; page++) {
      if (Date.now() >= deadline) throw new BatchError("payout_read_incomplete", 503);
      let b: any;
      try {
        const response = await (options.fetchImpl ?? fetch)("https://app.omie.com.br/api/v1/financas/contacorrentelancamentos/", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(Math.min(20_000, deadline - Date.now())),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ call: "ListarLancCC", app_key: key, app_secret: secret,
            param: [{ nPagina: page, nRegPorPagina: 50 }] }),
        });
        b = await response.json();
        if (!response.ok || !b || b.faultcode || b.faultstring) throw Error();
      } catch { throw new BatchError("payout_provider_read_unknown", 503); }
      if (!Number.isSafeInteger(b.nTotRegistros) || b.nTotRegistros < 0
        || !Number.isSafeInteger(b.nTotPaginas) || b.nTotPaginas < 0 || b.nPagina !== page
        || b.nTotRegistros > 0 && b.nTotPaginas < 1
        || !Array.isArray(b.listaLancamentos) || b.listaLancamentos.some((r: CashEntry) => !r || !Number.isSafeInteger(r.nCodLanc)))
        throw new BatchError("payout_read_incomplete", 503);
      count ??= b.nTotRegistros; pages ??= b.nTotPaginas;
      if (count !== b.nTotRegistros || pages !== b.nTotPaginas) throw new BatchError("payout_source_changed", 503);
      rows.push(...b.listaLancamentos);
      if (rows.length > count! || rows.length > 10000) throw new BatchError("payout_read_incomplete", 503);
      if (page >= Math.max(1, pages!)) {
        if (rows.length !== count || new Set(rows.map(r => r.nCodLanc)).size !== rows.length)
          throw new BatchError("payout_read_incomplete", 503);
        return rows;
      }
      if (!b.listaLancamentos.length) throw new BatchError("payout_read_incomplete", 503);
    }
    throw new BatchError("payout_read_incomplete", 503);
  };
}
