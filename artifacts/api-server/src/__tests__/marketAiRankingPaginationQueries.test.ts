import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEDICATED_FILTERED_RPC } from "../lib/marketAiRouter.js";

const source = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  error: null as { message: string } | null,
  rpc: vi.fn(),
}));
vi.mock("../lib/supabase.js", () => ({
  createSupabaseClient: () => ({ rpc: source.rpc }),
}));
vi.mock("openai", () => ({
  default: class { chat = { completions: { create: vi.fn(() => { throw new Error("No model calls in ranking fixtures"); }) } }; },
}));
import { queryRankingContinuation, isToolDataResult, formatGenericResult } from "../routes/marketAi.js";
import { nextRankingPage } from "../lib/marketAiRankingPagination.js";
import type { ValidatedRankingIntent } from "../lib/marketAiIntent.js";

beforeEach(() => {
  source.error = null;
  source.rows = Array.from({ length: 121 }, (_, i) => ({
    entity: `ENTIDADE ${String(i + 1).padStart(3, "0")}`,
    share_pct: 2, avg_price_c9l: 40, fob_usd: 400, volume_cx9l: 10,
  }));
  source.rpc.mockReset().mockImplementation(async (_name, params) => ({
    data: source.rows.slice(0, Number(params.p_top_n)), error: source.error,
  }));
});
const fixtures = [
  ["market_brasil_imports", "marca"], ["market_global", "pais_base"],
  ["EXP_BRASIL", "pais_destino"], ["EXP_ARGENTINA", "exportador"],
  ["EXP_CHILE", "exportador"], ["EXP_URUGUAI", "exportador"],
  ["IMP_COLOMBIA", "importador"], ["IMP_EQUADOR", "importador"],
  ["IMP_MEXICO", "importador"], ["IMP_PANAMA", "importador"],
  ["IMP_PERU", "importador"], ["IMP_REPDOMINICANA", "importador"],
] as const;
const previous = (dimension: string): ValidatedRankingIntent => ({
  action: "ranking", dimension, dimensions: [dimension], filters: [], rank_by: "value", ano: 2025, top_n: 50,
});
function next(dimension: string) {
  return nextRankingPage(previous(dimension), formatGenericResult(source.rows.slice(0, 50), dimension), "Ver mais")!;
}

describe("RPCs de continuação isoladas — nenhum dado ou saldo real", () => {
  it.each(fixtures)("traz 51–100 em %s, sem executar outra pesquisa pelo modelo", async (table, dimension) => {
    const intent = next(dimension);
    const result = await queryRankingContinuation({ ...intent }, table, {});
    expect(source.rpc).toHaveBeenCalledWith(DEDICATED_FILTERED_RPC[table], expect.objectContaining({ p_top_n: 101 }));
    expect(result).toContain("51. ENTIDADE 051");
    expect(result).toContain("100. ENTIDADE 100");
    expect(result).not.toContain("1. ENTIDADE 001");
    expect(isToolDataResult(result)).toBe(true);
  });
  it("mantém região, origem, ano, meses, produtos, faixa exata e métrica no Brasil", async () => {
    const intent = next("marca");
    intent.filters = [{ dim: "pais_origem", val: "FRANCA" }, { dim: "regiao", val: "BORDEAUX" }];
    await queryRankingContinuation({ ...intent, mes: 2, mes_fim: 6, rank_by: "volume", preco_min_usd: 20, preco_max_usd: 50 }, "market_brasil_imports", { produtos: ["VINHOS"] });
    expect(source.rpc).toHaveBeenCalledWith("market_brasil_imports_filtered", expect.objectContaining({
      p_ano_corte: 2025, p_ano_fim: 2025, p_mes_min: 2, p_mes_max: 6, p_rank_by: "volume",
      p_filter1_dim: "pais_origem", p_filter1_val: "FRANCA", p_filter2_dim: "regiao", p_filter2_val: "BORDEAUX",
      p_produtos: ["VINHOS"], p_preco_min_usd: 20, p_preco_max_usd: 50,
    }));
  });
  it("fim da lista e falha de fonte não são classificados como entrega de dados", async () => {
    const intent = next("marca");
    source.rows = source.rows.slice(0, 50);
    expect(isToolDataResult(await queryRankingContinuation({ ...intent }, "market_brasil_imports", {}))).toBe(false);
    source.error = { message: "fixture unavailable" };
    expect(isToolDataResult(await queryRankingContinuation({ ...intent }, "market_brasil_imports", {}))).toBe(false);
    expect(intent.ranking_page!.offset).toBe(50);
  });
  it("rejeita cursor inválido antes de consultar a fonte", async () => {
    const result = await queryRankingContinuation({ ...previous("marca"), ranking_page: { offset: 50, seen_entities: [] } }, "market_brasil_imports", {});
    expect(source.rpc).not.toHaveBeenCalled();
    expect(isToolDataResult(result)).toBe(false);
  });
});
