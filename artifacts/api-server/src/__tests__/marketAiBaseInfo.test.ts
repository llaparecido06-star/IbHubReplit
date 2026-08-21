import { describe, expect, it } from "vitest";
import {
  buildBaseIntro,
  extractIdeal360ReportReference,
} from "../lib/marketAiBaseInfo.js";

describe("Mensagens de boas-vindas por base", () => {
  const coberturaTemporal = {
    anoMin: 2020,
    anoMax: 2026,
    ultimoMes: 5,
    ultimoMesNome: "maio",
  };

  it("organiza a abertura de Brasil Importação como uma ficha de consulta", () => {
    const intro = buildBaseIntro("market_brasil_imports", "Brasil — Importações", coberturaTemporal);

    expect(intro).toContain("**BRASIL**");
    expect(intro).toContain("mercado brasileiro de vinhos importados. Fonte: Ideal.BI");
    expect(intro).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(intro).toContain("Categoria (NCM)");
    expect(intro).toContain("Região e DOC");
    expect(intro).toContain("caixas equivalentes de 9 litros (C9L)");
    expect(intro).toContain("**Modelo de Pergunta objetiva:**");
    expect(intro).toContain("Qual o portfólio do distribuidor Casa Flora?");
    expect(intro).toContain("Atualizada até:** maio de 2026 (histórico desde 2020)");
    expect(intro).toContain("até 3 perguntas de acompanhamento dentro do mesmo tema");
  });

  it("organiza a abertura de Varejo como uma ficha de consulta", () => {
    const intro = buildBaseIntro("market_brasil_retail", "Brasil — Preço Retail", {
      anoMin: null,
      anoMax: null,
      ultimoMes: null,
      ultimoMesNome: null,
    });

    expect(intro).toContain("mercado brasileiro no Varejo. Fonte: Ideal.BI");
    expect(intro).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(intro).toContain("código de barras EAN");
    expect(intro).toContain("Segmentação de Preço de Venda");
    expect(intro).toContain("**📅 Atualização:** recorte móvel dos últimos 24 meses");
    expect(intro).toContain("**Modelo de Pergunta objetiva:**");
    expect(intro).toContain("Casillero del Diablo");
    expect(intro).toContain("até 3 perguntas de acompanhamento dentro do mesmo tema");
  });

  it("mostra a referência extraída do relatório IdealBI 360 mais recente", () => {
    const intro = buildBaseIntro("_ideal360", "Brasil — IdealBI 360°", {
      anoMin: null,
      anoMax: null,
      ultimoMes: null,
      ultimoMesNome: null,
      referenciaRelatorio: "Relatório de fechamento do ano 2025",
    });

    expect(intro).toContain("IdealBI 360°");
    expect(intro).toContain("conteúdo dos relatórios");
    expect(intro).toContain("Relatório de fechamento do ano 2025");
    expect(intro).toContain("até **3 perguntas de acompanhamento**");
  });

  it("reconhece relatórios de fechamento e semestre diretamente pelo nome do arquivo", () => {
    expect(extractIdeal360ReportReference("IdealBI 360 - fechamento 2025.pdf"))
      .toBe("Relatório de fechamento do ano 2025");
    expect(extractIdeal360ReportReference("IDEAL 360 1SEMESTRE - 2026 1.pdf"))
      .toBe("Relatório do 1º semestre de 2026");
    expect(extractIdeal360ReportReference("relatorio-sem-periodo.pdf")).toBeNull();
  });

  it("cria apresentações específicas para Brasil Exportação e Global Importação", () => {
    const exportacao = buildBaseIntro("EXP_BRASIL", "Brasil — Exportações", coberturaTemporal);
    const global = buildBaseIntro("market_global", "Global (63 países)", coberturaTemporal);

    expect(exportacao).toContain("Brasil Exportação");
    expect(exportacao).toContain("país de destino");
    expect(exportacao).toContain("Atualizada até:** maio de 2026 (histórico desde 2020)");
    expect(exportacao).toContain("até **3 perguntas de acompanhamento**");
    expect(global).toContain("Global Importação");
    expect(global).toContain("63 países");
    expect(global).toContain("código e descrição HTS");
    expect(global).toContain("Atualizada até:** maio de 2026 (histórico desde 2020)");
    expect(global).toContain("até **3 perguntas de acompanhamento**");
  });
});