import { describe, expect, it } from "vitest";
import { isRankingMoreQuestion, nextRankingPage, rankingEntitiesFromAnswer, selectRankingPage } from "../lib/marketAiRankingPagination.js";
import { buildValidatedToolArgs, parseStoredValidatedRankingIntent, sameMarketIntentScope, type ValidatedRankingIntent } from "../lib/marketAiIntent.js";
import { createMarketAiExecutionPlan } from "../lib/marketAiPaidTurn.js";

const plan: ValidatedRankingIntent = {
  action: "ranking", dimension: "rotulo", dimensions: ["rotulo"],
  filters: [{ dim: "pais_origem", val: "FRANCA" }, { dim: "regiao", val: "BORDEAUX" }],
  rank_by: "volume", ano: 2025, mes: 1, mes_fim: 6, top_n: 50,
};
const rows = Array.from({ length: 156 }, (_, i) => ({ entity: `RÓTULO ${String(i + 1).padStart(3, "0")}`, share_pct: 20 - i / 10 }));
const answer = (start: number, end: number) => rows.slice(start, end)
  .map((row, i) => `${start + i + 1}. ${row.entity} — ${row.share_pct.toFixed(1)}% do volume (C9L) | US$ 40.00/C9L`).join("\n");

describe("continuação server-side de rankings, sem pesquisas pagas", () => {
  it.each(["Ver mais", "Mostrar mais opções.", "Pode mostrar mais opções?", "Quero os próximos 50", "Mais produtores", "Show more results", "Mostrar más opciones", "Afficher plus de résultats", "Mostra altri risultati"])("reconhece %s", question => {
    expect(isRankingMoreQuestion(question)).toBe(true);
  });
  it.each(["Mostre mais produtores do Chile", "Quais são as maiores regiões da França?", "Mais volume em 2026", "Mudar o país para Itália"])("não confunde novo recorte: %s", question => {
    expect(isRankingMoreQuestion(question)).toBe(false);
  });
  it("acrescenta 51–100 e depois 101–150, sem interseções", () => {
    const next = nextRankingPage(plan, answer(0, 50), "Ver mais")!;
    expect(next.ranking_page!.offset).toBe(50);
    const second = selectRankingPage(rows.slice(0, 101), next.ranking_page!, next.top_n);
    expect(second.rows).toEqual(rows.slice(50, 100));
    expect(second.hasMore).toBe(true);
    const thirdPlan = nextRankingPage(next, answer(50, 100), "Ver mais")!;
    const third = selectRankingPage(rows.slice(0, 151), thirdPlan.ranking_page!, thirdPlan.top_n);
    expect(third.rows).toEqual(rows.slice(100, 150));
    expect(new Set([...second.rows, ...third.rows].map(row => row.entity)).size).toBe(100);
  });
  it("preserva filtros, período, dimensão e métrica; não muta o plano anterior", () => {
    const before = structuredClone(plan);
    const next = nextRankingPage(plan, answer(0, 50), "Mais 20")!;
    expect(next.top_n).toBe(20);
    expect({ ...next, ranking_page: undefined, top_n: 50 }).toEqual({ ...plan, ranking_page: undefined });
    expect(plan).toEqual(before);
  });
  it("marca a última página parcial e o esgotamento sem repetir registros", () => {
    const cursor = nextRankingPage(plan, answer(0, 50), "Ver mais")!.ranking_page!;
    expect(selectRankingPage(rows.slice(0, 57), cursor, 50)).toEqual({ rows: rows.slice(50, 57), hasMore: false });
    expect(selectRankingPage(rows.slice(0, 50), cursor, 50)).toEqual({ rows: [], hasMore: false });
  });
  it("exclui entidades já entregues mesmo com empate ou mudança na ordem da RPC", () => {
    const cursor = nextRankingPage(plan, answer(0, 50), "Ver mais")!.ranking_page!;
    const page = selectRankingPage([...rows.slice(40, 100), ...rows.slice(0, 40), rows[65]], cursor, 50);
    expect(page.rows).toEqual(rows.slice(50, 100));
  });
  it("não tenta adivinhar o cursor sem plano ou sem evidência do ranking", () => {
    expect(nextRankingPage(null, answer(0, 50), "Ver mais")).toBeNull();
    expect(nextRankingPage(plan, "Confira sua pesquisa antes de consultar.", "Ver mais")).toBeNull();
    expect(rankingEntitiesFromAnswer("1. Exemplo de pergunta\n2. Outro exemplo")).toEqual([]);
  });
  it("não transforma uma análise composta em uma lista de outro escopo", () => {
    expect(nextRankingPage({ ...plan, dimensions: ["rotulo", "produtor"] }, answer(0, 50), "Ver mais")).toBeNull();
    expect(nextRankingPage({ ...plan, comparison_years: [2024, 2025] }, answer(0, 50), "Ver mais")).toBeNull();
  });
  it("o cursor integra a identidade do plano e sobrevive à restauração da sessão", () => {
    const next = nextRankingPage(plan, answer(0, 50), "Ver mais")!;
    expect(parseStoredValidatedRankingIntent(next, "market_brasil_imports")).toMatchObject(next);
    expect(buildValidatedToolArgs(next, "market_brasil_imports").ranking_page).toEqual(next.ranking_page);
    expect(sameMarketIntentScope(plan, next)).toBe(false);
    const make = (intent: ValidatedRankingIntent) => createMarketAiExecutionPlan({ tableName: "market_brasil_imports", mode: "standard", question: "Ver mais", intent });
    expect(make(next).plan_hash).not.toBe(make(plan).plan_hash);
  });
});
