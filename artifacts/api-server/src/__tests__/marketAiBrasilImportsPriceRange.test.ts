import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  calls: [] as Array<{ method: string; args: unknown[] }>,
}));

vi.mock("../lib/marketAiClients.js", () => ({
  supabaseAdmin: {
    from: () => {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      const chain: any = {};
      for (const method of ["select", "order", "range", "or"]) {
        chain[method] = (...args: unknown[]) => {
          state.calls.push({ method, args });
          return chain;
        };
      }
      chain.in = (column: string, values: unknown[]) => {
        state.calls.push({ method: "in", args: [column, values] });
        filters.push(row => values.includes(row[column]));
        return chain;
      };
      chain.eq = (column: string, value: unknown) => {
        state.calls.push({ method: "eq", args: [column, value] });
        filters.push(row => row[column] === value);
        return chain;
      };
      chain.ilike = (column: string, pattern: string) => {
        state.calls.push({ method: "ilike", args: [column, pattern] });
        const needle = pattern.replaceAll("%", "").toLocaleLowerCase();
        filters.push(row => String(row[column] ?? "").toLocaleLowerCase().includes(needle));
        return chain;
      };
      chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({
        data: state.rows.filter(row => filters.every(filter => filter(row))),
        error: null,
      }).then(resolve);
      return chain;
    },
  },
}));

import { queryBrasilImportsPriceRangeFallback } from "../lib/marketAiBrasilImportsQueries.js";

describe("Brasil Importação exact price ranking", () => {
  beforeEach(() => {
    state.calls = [];
    state.rows = [
      {
        "MARCA RELATORIO": "ADEGA DE VINHOS TRANQUILOS",
        "DESCRICAO_NCM": "VINHOS",
        "TIPO": "BRANCO",
        "SEG PREÇO FOB / C9L": "E",
        "FOB US$": 60,
        "C9L": 1,
      },
      {
        "MARCA RELATORIO": "CASA DE CHAMPAGNE",
        "DESCRICAO_NCM": "CHAMPANHA",
        "TIPO": "BRANCO",
        "SEG PREÇO FOB / C9L": "E",
        "FOB US$": 80,
        "C9L": 1,
      },
    ];
  });

  it("uses exact NCM and color filters, and labels MARCA RELATORIO as producer", async () => {
    const result = await queryBrasilImportsPriceRangeFallback(
      {
        dimension: "produtor",
        rank_by: "value",
        top_n: 15,
        preco_min_usd: 40,
        preco_max_usd: 1_000_000,
      },
      { pais: "Brasil", direcao: "importacao", produtos: ["VINHOS"] },
      [
        { dim: "tipo", val: "BRANCO" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
    );

    expect(state.calls).toContainEqual({ method: "eq", args: ["TIPO", "BRANCO"] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["DESCRICAO_NCM", "VINHOS"] });
    expect(result).toContain("**produtor — participação");
    expect(result).toContain("ADEGA DE VINHOS TRANQUILOS");
    expect(result).not.toContain("CASA DE CHAMPAGNE");
    expect(result).not.toContain("**marca —");
  });
});
