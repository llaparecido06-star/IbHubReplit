import { describe, expect, it } from "vitest";
import {
  BASE_PROFILE,
  buildBaseIntro,
  buildCoverageNote,
  extractIdeal360ReportReference,
} from "../lib/marketAiBaseInfo.js";
import { listPaisesComDirecoes, resolveTable } from "../lib/marketAiRouter.js";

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
    expect(intro).toContain("• Métricas: preço médio retail R$");
    expect(intro).toContain("**📅 Atualização:** espumantes cobrem os últimos 12 meses");
    expect(intro).toContain("as demais categorias cobrem os últimos 24 meses");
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

    expect(intro).toContain("Ideal.BI 360°");
    expect(intro).toContain("Relatório de fechamento do ano 2025");
    expect(intro).toContain("mercado brasileiro Ideal.BI 360°");
    expect(intro).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(intro).toContain("• Perguntas analíticas");
    expect(intro).toContain("não há filtros estruturados por coluna");
    expect(intro).toContain("**📅 Atualizada até:** Relatório de fechamento do ano 2025");
    expect(intro).toContain("Qual o perfil do shopper brasileiro para vinhos brancos?");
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

    expect(exportacao).toContain("mercado de exportação brasileiro. Fonte: Ideal.BI");
    expect(exportacao).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(exportacao).toContain("• Destino: País de destino, Estado de origem");
    expect(exportacao).toContain("• Produto: Tipo");
    expect(exportacao).toContain("• Métricas: FOB US$");
    expect(exportacao).toContain("Quais os principais destinos das exportações brasileiras?");
    expect(exportacao).toContain("Atualizada até:** maio de 2026 (período consultável desde 2024)");
    expect(exportacao).toContain("até 3 perguntas de acompanhamento dentro do mesmo tema");
    expect(global).toContain("**GLOBAL**");
    expect(global).toContain("mercado de importação Global. Fonte: Ideal.BI");
    expect(global).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(global).toContain("código e descrição HTS");
    expect(global).toContain("País importador e País de origem");
    expect(global).toContain("• Métricas: FOB US$");
    expect(global).toContain("Qual a posição do Brasil?");
    expect(global).toContain("preço médio FOB das importações de espumantes pelo Canadá");
    expect(global).toContain("Atualizada até:** maio de 2026 (histórico desde 2020)");
    expect(global).toContain("até 3 perguntas de acompanhamento dentro do mesmo tema");
  });

  it("aplica o mesmo formato às demais bases de importação e exportação", () => {
    const argentina = buildBaseIntro("EXP_ARGENTINA", "Argentina — Exportações", coberturaTemporal);
    const colombia = buildBaseIntro("IMP_COLOMBIA", "Colômbia — Importações", coberturaTemporal);

    expect(argentina).toContain("mercado de exportação de Argentina. Fonte: Ideal.BI");
    expect(argentina).toContain("**Filtros e Dimensões de Pesquisa:**");
    expect(argentina).toContain("• Período (Ano/Mês)");
    expect(argentina).toContain("• Geografia: país de destino");
    expect(argentina).toContain("**Modelo de Pergunta objetiva:**");
    expect(argentina).toContain("Quais os principais exportadores argentinos por market share?");
    expect(argentina).toContain("período consultável desde 2024");
    expect(argentina).not.toContain("histórico desde 2020");
    expect(argentina).toContain("até 3 perguntas de acompanhamento dentro do mesmo tema");
    const argentinaCoverage = buildCoverageNote("EXP_ARGENTINA", coberturaTemporal);
    expect(argentinaCoverage).toContain("Dados anteriores não estão disponíveis para resposta");
    expect(argentinaCoverage).toContain("(início consultável: 2024)");
    expect(argentinaCoverage).not.toContain("(início consultável: 2020)");

    expect(colombia).toContain("mercado de importação de Colômbia. Fonte: Ideal.BI");
    expect(colombia).toContain("• Geografia: país de origem, país de procedência");
    expect(colombia).toContain("• Produto e empresas: importador, fornecedor, tipo");
  });

  it("gera intro específica e exemplos para cada base exposta no wizard", () => {
    for (const [pais, direcoes] of Object.entries(listPaisesComDirecoes())) {
      for (const direcao of direcoes) {
        const tableName = resolveTable(pais, direcao);
        expect(tableName, `${pais}/${direcao}`).toBeTruthy();
        const profile = BASE_PROFILE[tableName!];
        expect(profile, `${pais}/${direcao}`).toBeDefined();
        expect(profile.exemplos?.length, `${pais}/${direcao}`).toBeGreaterThan(0);

        const intro = buildBaseIntro(tableName!, `${pais} — ${direcao}`, coberturaTemporal);
        expect(intro, `${pais}/${direcao}`).toContain("**Filtros e Dimensões de Pesquisa:**");
        expect(intro, `${pais}/${direcao}`).not.toContain("pronta para consulta. Pergunte à vontade!");
      }
    }
  });
});