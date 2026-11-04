import { BatchError } from "./omieBatchModel.js";
import { OMIE_FISCAL_SERVICE, verifyFiscalService } from "./omieFiscalModel.js";

// Deliberate allowlist: no emission, billing, stage-change, contract or bank transfer methods.
export function createOmieFiscalGateway(fetchImpl = globalThis.fetch) {
  async function call(path: "servico" | "os" | "contrato", method: string, param: object): Promise<Record<string, any>> {
    try {
      const r = await fetchImpl(`https://app.omie.com.br/api/v1/servicos/${path}/`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: method, app_key: process.env.OMIE_APP_KEY,
          app_secret: process.env.OMIE_APP_SECRET, param: [param] }),
      });
      const b: any = await r.json();
      if (!r.ok || !b || typeof b !== "object" || Array.isArray(b) || b.faultcode || b.faultstring) throw Error();
      return b;
    } catch { throw new BatchError("fiscal_provider_not_confirmed"); }
  }
  return {
    async service() {
      const s = await call("servico", "ConsultarCadastroServico", { nCodServ: OMIE_FISCAL_SERVICE.id });
      verifyFiscalService(s); return s;
    },
    async orders() {
      const out: any[] = []; let total: number | undefined, pages: number | undefined;
      const end = Date.now() + 60_000;
      for (let page = 1; page <= 200 && Date.now() < end; page++) {
        const b = await call("os", "ListarOS", { pagina: page, registros_por_pagina: 50, apenas_importado_api: "N" });
        if (b.pagina !== page || !Number.isSafeInteger(b.total_de_registros) || b.total_de_registros < 0
          || !Number.isSafeInteger(b.total_de_paginas) || b.total_de_paginas < 0 || !Array.isArray(b.osCadastro)
          || b.total_de_registros > 0 && b.total_de_paginas < 1) throw new BatchError("fiscal_pagination_incomplete");
        total ??= b.total_de_registros; pages ??= b.total_de_paginas;
        if (total !== b.total_de_registros || pages !== b.total_de_paginas) throw new BatchError("fiscal_pagination_incomplete");
        out.push(...b.osCadastro);
        if (out.length > total!) throw new BatchError("fiscal_pagination_incomplete");
        if (page >= Math.max(1, pages!)) {
          if (out.length !== total) throw new BatchError("fiscal_pagination_incomplete");
          return out;
        }
        if (!b.osCadastro.length) throw new BatchError("fiscal_pagination_incomplete");
      }
      throw new BatchError("fiscal_pagination_incomplete");
    },
    async contracts() {
      const out: any[] = []; let total: number | undefined, pages: number | undefined;
      const end = Date.now() + 60_000;
      for (let page = 1; page <= 200 && Date.now() < end; page++) {
        const b = await call("contrato", "ListarContratos", { pagina: page, registros_por_pagina: 50, apenas_importado_api: "N" });
        if (b.pagina !== page || !Number.isSafeInteger(b.total_de_registros) || b.total_de_registros < 0
          || !Number.isSafeInteger(b.total_de_paginas) || b.total_de_paginas < 0 || !Array.isArray(b.contratoCadastro)
          || b.total_de_registros > 0 && b.total_de_paginas < 1) throw new BatchError("fiscal_pagination_incomplete");
        total ??= b.total_de_registros; pages ??= b.total_de_paginas;
        if (total !== b.total_de_registros || pages !== b.total_de_paginas) throw new BatchError("fiscal_pagination_incomplete");
        out.push(...b.contratoCadastro);
        if (out.length > total!) throw new BatchError("fiscal_pagination_incomplete");
        if (page >= Math.max(1,pages!)) {
          if (out.length !== total) throw new BatchError("fiscal_pagination_incomplete");
          return out;
        }
        if (!b.contratoCadastro.length) throw new BatchError("fiscal_pagination_incomplete");
      }
      throw new BatchError("fiscal_pagination_incomplete");
    },
    create: (payload: object) => call("os", "IncluirOS", payload),
    consult: (id: number) => call("os", "ConsultarOS", { nCodOS: id }),
  };
}
