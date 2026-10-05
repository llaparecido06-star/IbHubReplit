import { describe, expect, it } from "vitest";
import {
  inferImporterPortuguesePortfolio, recoverImporterPortfolioQuestion,
  groupImporterProducers, queryImporterPortfolio,
} from "../lib/marketAiImporterPortfolio.js";
import {
  captureBrasilImportsExplicitIntentConstraints, enforceBrasilImportsExplicitIntentConstraints,
  validateMarketQueryIntent, validateBrasilImportsPreQueryReceipt, parseStoredValidatedRankingIntent,
} from "../lib/marketAiIntent.js";

const question = "Apresenta uma lista das 15 maiores importadores de vinho do brasil no ano de 2025, da maior para a menor, dizendo quantas vinicolas portuguesas têm cada uma e quais as vinicolas/empresas que importam";
const raw = inferImporterPortuguesePortfolio(question)!;
const validation = validateMarketQueryIntent(raw, "market_brasil_imports");
if (validation.status !== "ready") throw new Error("Fixture not ready");
const intent = validation.intent;

describe("Importer ranking and Portuguese producer details", () => {
  it("keeps destination Brasil and Portuguese suppliers out of the global ranking filters", () => {
    expect(raw).toMatchObject({ dimension: "distribuidor", top_n: 15, ano: 2025, producer_portfolio_country: "PORTUGAL" });
    expect(raw.filters).toEqual([{ dim: "descricao_ncm", val: "VINHOS" }]);
    expect(validateBrasilImportsPreQueryReceipt(question, intent).ok).toBe(true);
  });
  it("restores the complete server-owned intent and rejects the original wrong label/origin", () => {
    const constraints = captureBrasilImportsExplicitIntentConstraints(question, raw);
    const repaired = enforceBrasilImportsExplicitIntentConstraints({
      ...raw, dimension: "rotulo", dimensions: ["rotulo"],
      filters: [{ dim: "rotulo", val: "BRASIL NO ANO DE 2025..." }, { dim: "pais_origem", val: "BRASIL" }],
    }, constraints).intent;
    expect(repaired.dimension).toBe("distribuidor");
    expect(repaired.filters).toEqual(raw.filters);
    expect(validateBrasilImportsPreQueryReceipt(question, { ...intent, producer_portfolio_country: undefined }).ok).toBe(false);
  });
  it("preserves the detail contract when restoring stored validated plans", () => {
    expect(parseStoredValidatedRankingIntent(intent, "market_brasil_imports")?.producer_portfolio_country).toBe("PORTUGAL");
  });
  it("recovers the full user question after no data, not the assistant's erroneous receipt", () => {
    expect(recoverImporterPortfolioQuestion("Procure opções semelhantes que realmente existam nesta base.", [
      { role: "user", content: question },
      { role: "assistant", content: "país de origem BRASIL; rótulo BRASIL..." },
    ])).toBe(question);
  });
  it("does not reuse a portfolio from before a newer unrelated analytical request", () => {
    expect(recoverImporterPortfolioQuestion("Procure opções semelhantes", [
      { role: "user", content: question },
      { role: "user", content: "Quais são os principais rótulos argentinos em 2024?" },
      { role: "assistant", content: "Não encontrei dados." },
    ])).toBeNull();
  });
  it("does not hijack ordinary importer rankings or unrelated portfolios", () => {
    expect(inferImporterPortuguesePortfolio("Top 15 importadores de vinho do Brasil em 2025")).toBeNull();
    expect(inferImporterPortuguesePortfolio("Quais produtores portugueses a Cantu importa?")).toBeNull();
  });
  it("counts distinct identified companies, not wine labels, rows, or unknown entries", () => {
    const groups = groupImporterProducers([
      { importer: " CANTU ", producer: "ADEGA A" },
      { importer: "CANTU", producer: "adega a " },
      { importer: "CANTU", producer: "ADEGA B" },
      { importer: "CANTU", producer: "" },
      { importer: "CANTU", producer: "Outros (sem especificação)" },
    ], "importer", "producer");
    expect(groups.get("CANTU")).toEqual(["ADEGA A", "ADEGA B"]);
  });

  const columns: Record<string, string> = {
    distribuidor: "importer", produtor: "producer", pais_origem: "origin", descricao_ncm: "category",
  };
  function mockDb(rows: any[], sourceError: unknown = null, pageCap = 1000) {
    const calls: any[] = [];
    return {
      calls,
      rpc: async (_name: string, params: any) => {
        calls.push(["rpc", params]);
        return { data: [{ entity: "CANTU", share_pct: 12.3 }, { entity: "SEM PORTUGUESES", share_pct: 10 }], error: null };
      },
      from: (table: string) => {
        calls.push(["from", table]);
        let start = 0;
        let end = 999;
        const chain: any = {};
        for (const name of ["select", "order", "ilike", "gte", "lte", "in"]) chain[name] = (...args: any[]) => {
          calls.push([name, ...args]); return chain;
        };
        chain.range = (a: number, b: number) => { start = a; end = b; return chain; };
        chain.then = (resolve: any, reject: any) => Promise.resolve({
          data: rows.slice(start, Math.min(end + 1, start + pageCap)), error: sourceError, count: rows.length,
        }).then(resolve, reject);
        return chain;
      },
    };
  }
  it("lists all suppliers beyond Top 15 and paginates beyond 1000 rows", async () => {
    const rows = Array.from({ length: 1101 }, (_, i) => ({ importer: "CANTU", producer: `PRODUTOR ${i % 31}`, origin: " PORTUGAL " }));
    const db = mockDb(rows);
    const params = { p_dimension: "distribuidor", p_ano_corte: 2025, p_ano_fim: 2025, p_top_n: 15 };
    const result = await queryImporterPortfolio({ db, intent, rankingParams: params, columnFor: dim => columns[dim], lang: "pt" });
    expect(result.complete).toBe(true);
    expect(result.blocks).toHaveLength(2);
    expect(result.answer).toContain("**31**");
    expect(result.answer).toContain("**0**");
    expect(result.answer).toContain("PRODUTOR 30");
    expect(db.calls.filter(call => call[0] === "from")).toHaveLength(2);
    expect(db.calls).toContainEqual(["ilike", "origin", "%PORTUGAL%"]);
    expect(db.calls).toContainEqual(["gte", "ANO", 2025]);
    expect(db.calls).toContainEqual(["lte", "ANO", 2025]);
    expect((db.calls[0][1] as any).p_filter1_dim).toBeUndefined();
  });
  it("fails the entire result if producer data fails instead of presenting or charging a partial result", async () => {
    await expect(queryImporterPortfolio({
      db: mockDb([], new Error("source unavailable")), intent,
      rankingParams: { p_ano_corte: 2025, p_ano_fim: 2025 },
      columnFor: dim => columns[dim], lang: "pt",
    })).rejects.toThrow("source unavailable");
  });
  it("does not assume a full response when the provider caps pages below the requested size", async () => {
    const db = mockDb(Array.from({ length: 215 }, (_, i) => ({
      importer: "CANTU", producer: `ADEGA ${i}`, origin: "PORTUGAL",
    })), null, 100);
    const result = await queryImporterPortfolio({ db, intent,
      rankingParams: { p_ano_corte: 2025, p_ano_fim: 2025 }, columnFor: dim => columns[dim], lang: "pt" });
    expect(result.answer).toContain("**215**");
    expect(result.complete).toBe(true);
    expect(db.calls.filter(call => call[0] === "from")).toHaveLength(3);
  });
});
