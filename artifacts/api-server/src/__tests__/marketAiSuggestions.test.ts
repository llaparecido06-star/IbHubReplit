import { describe, expect, it } from "vitest";
import { extractSuggestions } from "../routes/marketAi.js";
import type { ValidatedRankingIntent } from "../lib/marketAiIntent.js";

describe("market AI suggestions", () => {
  it("keeps only executable Brasil Imports follow-ups for a Chablis ranking", () => {
    const intent: ValidatedRankingIntent = {
      action: "ranking",
      dimension: "rotulo",
      dimensions: ["rotulo"],
      filters: [
        { dim: "pais_origem", val: "FRANÇA" },
        { dim: "doc", val: "CHABLIS" },
        { dim: "descricao_ncm", val: "VINHOS" },
      ],
      rank_by: "value",
      top_n: 15,
    };
    const answer = `Resposta baseada na consulta.

💡 Explore também:
1. Quais as melhores safras dos vinhos de Chablis?
2. Como o preço médio dos vinhos de Chablis varia no Brasil?
3. Quais as características dos vinhos da região de Chablis?`;

    expect(extractSuggestions(answer, "market_brasil_imports", intent)).toEqual([
      "Como o preço médio dos vinhos de Chablis varia no Brasil?",
      "Quais são os principais produtores neste mesmo recorte?",
      "Quais são os principais distribuidores neste mesmo recorte?",
    ]);
  });

  it("removes brand and label suggestions from Argentina exports", () => {
    const answer = `Resposta baseada na consulta.

💡 Explore também:
1. Quais as top marcas exportadas pela Argentina?
2. Quais os principais destinos do vinho argentino?
3. Quais os principais tipos de vinho exportados?`;

    expect(extractSuggestions(answer, "EXP_ARGENTINA")).toEqual([
      "Quais os principais destinos do vinho argentino?",
      "Quais os principais tipos de vinho exportados?",
    ]);
  });
});