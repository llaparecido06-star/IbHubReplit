/**
 * marketAiBaseInfo.ts — Perfil e cobertura temporal de cada base da IA de Mercado.
 *
 * - BASE_PROFILE: o que cada base contém (dimensões e métricas reais, verificadas
 *   coluna a coluna no Supabase).
 * - getBaseCoverage(): último ANO e último MÊS carregados (cache em memória, 6 h).
 * - buildBaseIntro(): mensagem de boas-vindas exibida ao abrir um chat da base.
 * - buildCoverageNote(): bloco injetado no system prompt para blindar respostas
 *   sobre período disponível e cálculo de preço médio.
 */

import { createSupabaseClient as createClient } from "./supabase.js";
import OpenAI from "openai";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";
import { MARKET_AI_OPENAI_MODEL } from "./marketAiModels.js";
import {
  COUNTRY_TRADE_MIN_YEAR,
  isCountryTradePeriodRestricted,
} from "./marketAiPeriodAvailability.js";

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
);

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ?? undefined,
  timeout: PROVIDER_TIMEOUTS_MS.openAi,
});

// ── Colunas de período por tabela (verificadas no banco) ─────────────────────
// mes: valores no formato "A - JAN" / "E-MAI" — a letra (A..L) dá o nº do mês.
const COVERAGE_CFG: Record<string, { ano: string; mes: string | null }> = {
  market_global:         { ano: "ANO",  mes: "MÊS" },
  market_brasil_imports: { ano: "ANO",  mes: "MÊS" },
  EXP_BRASIL:            { ano: "ANO",  mes: "MES" },
  EXP_ARGENTINA:         { ano: "ANO",  mes: "Data" },  // col "Data" contém "F - JUN"
  EXP_CHILE:             { ano: "YER",  mes: "MONTH" },
  EXP_URUGUAI:           { ano: "ANO",  mes: "MÊS" },
  IMP_COLOMBIA:          { ano: "ANO",  mes: "MES" },
  IMP_EQUADOR:           { ano: "ANO",  mes: "MES" },
  IMP_MEXICO:            { ano: "Ano",  mes: "Mês" },
  IMP_PANAMA:            { ano: "ANO",  mes: "MÊS" },
  IMP_PERU:              { ano: "ANO",  mes: "MÊS" },
  IMP_REPDOMINICANA:     { ano: "ANO",  mes: "MÊS" },
  // wine_imports: catálogo sem período — sem cobertura
};

const MES_NOMES = ["", "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export interface BaseCoverage {
  anoMin: number | null;
  anoMax: number | null;
  ultimoMes: number | null;       // 1-12
  ultimoMesNome: string | null;   // "junho"
  /**
   * IdealBI 360° is document based rather than a dated trade table. This is
   * extracted from the title of the most recently indexed source document.
   */
  referenciaRelatorio?: string | null;
}

const coverageCache = new Map<string, { at: number; data: BaseCoverage }>();
const COVERAGE_TTL_MS = 6 * 60 * 60 * 1000; // 6 h

/** Converte "A - JAN" / "E-MAI" / "L-DEZ" → nº do mês via letra A..L. */
function parseMesLetter(raw: unknown): number | null {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s) return null;
  const c = s.charCodeAt(0);
  if (c >= 65 && c <= 76) return c - 64; // A=1 .. L=12
  const n = parseInt(s, 10);
  return n >= 1 && n <= 12 ? n : null;
}

/**
 * Turns a real IdealBI 360 document name into a user-facing reporting period.
 * Do not infer a year from the upload date: the document's own name is the
 * source of truth for the period covered by the report.
 */
export function extractIdeal360ReportReference(fileName: unknown): string | null {
  const name = String(fileName ?? "").replace(/\.[a-z0-9]+$/i, "").trim();
  const years = name.match(/\b20\d{2}\b/g) ?? [];
  const year = years.at(-1);
  if (!year) return null;

  if (/(?:fechamento|anual|ano\s*completo|year[\s-]*end)/i.test(name)) {
    return `Relatório de fechamento do ano ${year}`;
  }
  if (/(?:1\s*(?:º|°)?\s*(?:semestre|sem)|1\s*semestre|1semestre|primeiro\s+semestre)/i.test(name)) {
    return `Relatório do 1º semestre de ${year}`;
  }
  if (/(?:2\s*(?:º|°)?\s*(?:semestre|sem)|2\s*semestre|2semestre|segundo\s+semestre)/i.test(name)) {
    return `Relatório do 2º semestre de ${year}`;
  }
  return `Relatório IdealBI 360 de ${year}`;
}

function getIdeal360ReportPeriodOrder(fileName: unknown): number {
  const name = String(fileName ?? "").replace(/\.[a-z0-9]+$/i, "").trim();
  const years = name.match(/\b20\d{2}\b/g) ?? [];
  const year = Number(years.at(-1));
  if (!Number.isFinite(year)) return -1;
  if (/(?:fechamento|anual|ano\s*completo|year[\s-]*end)/i.test(name)) return year * 10 + 3;
  if (/(?:2\s*(?:º|°)?\s*(?:semestre|sem)|2\s*semestre|2semestre|segundo\s+semestre)/i.test(name)) return year * 10 + 2;
  if (/(?:1\s*(?:º|°)?\s*(?:semestre|sem)|1\s*semestre|1semestre|primeiro\s+semestre)/i.test(name)) return year * 10 + 1;
  return year * 10;
}

export async function getBaseCoverage(tableName: string): Promise<BaseCoverage> {
  const cached = coverageCache.get(tableName);
  if (cached && Date.now() - cached.at < COVERAGE_TTL_MS) return cached.data;

  const empty: BaseCoverage = {
    anoMin: null, anoMax: null, ultimoMes: null, ultimoMesNome: null, referenciaRelatorio: null,
  };
  if (tableName === "_ideal360") {
    try {
      const { data } = await supabaseAdmin
        .from("market_ai_knowledge_documents" as any)
        .select("original_name")
        .eq("status", "ready")
        .limit(100);
      const referenciaRelatorio = (data as Array<{ original_name?: string }> ?? [])
        .map(doc => ({
          reference: extractIdeal360ReportReference(doc.original_name),
          order: getIdeal360ReportPeriodOrder(doc.original_name),
        }))
        .filter((report): report is { reference: string; order: number } => Boolean(report.reference))
        .sort((a, b) => b.order - a.order)[0]?.reference ?? null;
      const result = { ...empty, referenciaRelatorio };
      coverageCache.set(tableName, { at: Date.now(), data: result });
      return result;
    } catch {
      return empty;
    }
  }
  const cfg = COVERAGE_CFG[tableName];
  if (!cfg) return empty;

  try {
    const [maxRes, minRes] = await Promise.all([
      supabaseAdmin.from(tableName as any).select(`"${cfg.ano}"`).order(cfg.ano, { ascending: false }).limit(50),
      supabaseAdmin.from(tableName as any).select(`"${cfg.ano}"`).order(cfg.ano, { ascending: true }).limit(50),
    ]);
    const parseAnos = (rows: any[] | null) =>
      (rows ?? []).map(r => parseInt(String(r[cfg.ano]).trim(), 10)).filter(n => n >= 2000 && n <= 2100);
    const maxAnos = parseAnos(maxRes.data as any[]);
    const minAnos = parseAnos(minRes.data as any[]);
    const anoMax = maxAnos.length ? Math.max(...maxAnos) : null;
    const anoMin = minAnos.length ? Math.min(...minAnos) : null;

    let ultimoMes: number | null = null;
    if (cfg.mes && anoMax) {
      // Letra A..L ordena igual ao mês → order desc dá o último mês carregado.
      const { data } = await supabaseAdmin
        .from(tableName as any)
        .select(`"${cfg.mes}"`)
        .in(cfg.ano, [anoMax, String(anoMax)] as any)
        .order(cfg.mes, { ascending: false })
        .limit(1);
      ultimoMes = parseMesLetter((data as any[])?.[0]?.[cfg.mes]);
    }

    const result: BaseCoverage = {
      anoMin, anoMax, ultimoMes,
      ultimoMesNome: ultimoMes ? MES_NOMES[ultimoMes] : null,
    };
    coverageCache.set(tableName, { at: Date.now(), data: result });
    return result;
  } catch {
    return empty;
  }
}

// ── Perfil de cada base (dimensões e métricas REAIS — não inventar) ──────────
export interface BaseProfile {
  descricao: string;
  dimensoes: string[];
  /**
   * Dimensões lógicas aceitas pelas ferramentas da IA.
   * Diferente de `dimensoes`, esta lista é estável e própria para validação
   * server-side (sem depender dos rótulos amigáveis exibidos ao usuário).
   */
  queryDimensions?: string[];
  metricas: string[];
  observacoes?: string;
  /** Fórmula do preço médio da caixa (default: FOB US$ ÷ caixas 9L). */
  precoFormula?: string;
  /** Perguntas sugeridas mostradas como chips na mensagem de boas-vindas. */
  exemplos?: string[];
  /** Perguntas-modelo apresentadas no bloco de orientação inicial da base. */
  objetivos?: string[];
}

export const BASE_PROFILE: Record<string, BaseProfile> = {
  market_brasil_imports: {
    descricao: "Importações de vinhos, espumantes e champagnes. Fonte Ideal.BI.",
    dimensoes: ["ano", "mês", "NCM (descrição)", "país de origem", "continente", "produtor", "uva", "tipo", "região", "DOC", "segmentação de preço (FOB/C9L)", "provável distribuidor", "tipo de espumante"],
    queryDimensions: ["produtor", "rotulo", "distribuidor", "pais_origem", "distribuicao", "tipo", "descricao_ncm", "segmento", "seg", "uva", "regiao", "doc", "continente", "tipo_espumantes", "formato_garrafa"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L)", "garrafas", "litros", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais países de origem por market share?",
      "Quais as top 10 marcas de vinho tinto?",
      "Como evoluiu o preço médio US$/C9L nos últimos anos?",
    ],
    objetivos: [
      "Quais os principais distribuidores do Chile?",
      "Quais os principais produtores da Argentina?",
      "Como se divide a segmentação de preços de Portugal?",
      "Quais os principais rótulos do Alentejo?",
      "Quais as principais marcas de Chablis?",
      "Qual o share dos principais tipos de vinho no Brasil?",
      "Qual o portfólio do distribuidor Casa Flora?",
    ],
  },
  market_global: {
    descricao: "Base de Importação Global com 63 países, cobrindo 93% da importação global de vinho.",
    dimensoes: ["ano", "mês", "país base", "direção (importação/exportação)", "código e descrição HTS", "país de origem"],
    queryDimensions: ["pais_base", "pais_origem", "categoria_hts", "codigo_hts"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    observacoes: "País-base, país de origem, categoria HTS e código HTS podem receber share. Ano, mês e direção são recortes; sem marca, uva, região ou importador.",
    exemplos: [
      "Quais países mais importam vinho no mundo?",
      "Qual o market share dos países de origem nas importações globais?",
      "Como evoluiu o preço médio global nos últimos anos?",
    ],
    objetivos: [
      "Apresentar os principais países importadores.",
      "Qual a posição do Brasil?",
      "Quais as principais categorias de importação dos Estados Unidos?",
      "Qual o preço médio FOB das importações de espumantes pelo Canadá?",
      "Quais as principais origens para o Reino Unido?",
    ],
  },
  EXP_BRASIL: {
    descricao: "Exportações de vinho do Brasil, embarque a embarque.",
    dimensoes: ["ano", "mês", "tipo", "país de destino", "porto", "estado", "segmentação de preço"],
    queryDimensions: ["tipo", "pais_destino", "estado", "segmento"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    observacoes: "Sem nomes de exportadores, importadores ou marcas nesta base — análises por empresa não estão disponíveis; use país de destino e tipo.",
    exemplos: [
      "Quais os principais países de destino do vinho brasileiro?",
      "Qual o market share por tipo de vinho exportado?",
      "Como evoluiu o preço médio de exportação nos últimos anos?",
    ],
    objetivos: [
      "Quais os principais destinos das exportações brasileiras?",
      "Qual o preço médio de exportação de espumantes?",
      "Quais os principais tipos exportados?",
      "Existe uma análise das exportações para o Paraguai?",
      "Quais os principais estados de origem?",
    ],
  },
  EXP_ARGENTINA: {
    descricao: "Exportações de vinho da Argentina, embarque a embarque.",
    dimensoes: ["ano", "mês", "exportador", "país de destino", "tipo", "segmentação de preço"],
    queryDimensions: ["exportador", "pais_destino", "tipo", "segmento"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    observacoes: "Sem marca ou rótulo individual confiável nesta base; não substitua pedidos de marcas por rankings de exportadores.",
    exemplos: [
      "Quais os principais exportadores argentinos por market share?",
      "Quais os tipos de vinho mais exportados pela Argentina?",
      "Quais os principais destinos do vinho argentino?",
    ],
  },
  EXP_CHILE: {
    descricao: "Exportações de vinho do Chile, embarque a embarque.",
    dimensoes: ["ano", "mês", "exportador", "destino", "tipo", "uva", "cor", "marca", "segmentação de valor"],
    queryDimensions: ["exportador", "pais_destino", "tipo", "uva", "cor", "marca", "segmento"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais exportadores chilenos por market share?",
      "Quais as uvas mais exportadas pelo Chile?",
      "Quais os principais destinos do vinho chileno?",
    ],
  },
  EXP_URUGUAI: {
    descricao: "Exportações de vinho do Uruguai, embarque a embarque.",
    dimensoes: ["ano", "mês", "exportador", "país de destino", "tipo", "segmentação de preço"],
    queryDimensions: ["exportador", "pais_destino", "tipo", "segmento"],
    metricas: ["FOB US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais exportadores uruguaios por market share?",
      "Quais os principais destinos do vinho uruguaio?",
      "Como evoluiu o preço médio de exportação do Uruguai?",
    ],
  },
  IMP_COLOMBIA: {
    descricao: "Importações de vinho da Colômbia, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "país de procedência", "tipo"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "tipo", "segmento"],
    metricas: ["FOB US$", "CIF US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais importadores da Colômbia por market share?",
      "Quais países de origem lideram as importações colombianas?",
      "Como evoluiu o preço médio das importações da Colômbia?",
    ],
  },
  IMP_EQUADOR: {
    descricao: "Importações de vinho do Equador, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "tipo", "marca"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "tipo", "marca", "segmento"],
    metricas: ["FOB US$", "CIF US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais importadores do Equador por market share?",
      "Quais as top marcas importadas pelo Equador?",
      "Quais países de origem lideram as importações equatorianas?",
    ],
  },
  IMP_MEXICO: {
    descricao: "Importações de vinho do México, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "tipo"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "tipo", "segmento"],
    metricas: ["CIF US$ (esta base usa CIF, não FOB)", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    precoFormula: "CIF US$ ÷ caixas 9L (esta base não tem FOB)",
    exemplos: [
      "Quais os principais importadores do México por market share?",
      "Quais países de origem lideram as importações mexicanas?",
      "Como evoluiu o preço médio das importações do México?",
    ],
  },
  IMP_PANAMA: {
    descricao: "Importações de vinho do Panamá, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "país de procedência", "tipo"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "tipo", "segmento"],
    metricas: ["FOB US$", "CIF US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais importadores do Panamá por market share?",
      "Quais países de origem lideram as importações panamenhas?",
      "Como evoluiu o preço médio das importações do Panamá?",
    ],
  },
  IMP_PERU: {
    descricao: "Importações de vinho do Peru, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "marca", "tipo"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "marca", "tipo", "segmento"],
    metricas: ["FOB US$", "CIF US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais importadores do Peru por market share?",
      "Quais as top marcas importadas pelo Peru?",
      "Quais países de origem lideram as importações peruanas?",
    ],
  },
  IMP_REPDOMINICANA: {
    descricao: "Importações de vinho da República Dominicana, embarque a embarque.",
    dimensoes: ["ano", "mês", "importador", "fornecedor", "país de origem", "tipo", "cor"],
    queryDimensions: ["importador", "fornecedor", "pais_origem", "tipo", "cor", "segmento"],
    metricas: ["FOB US$", "CIF US$", "caixas equivalentes de 9 litros (C9L/CX9L)", "preço médio US$/C9L"],
    exemplos: [
      "Quais os principais importadores da República Dominicana?",
      "Quais países de origem lideram as importações dominicanas?",
      "Como evoluiu o preço médio das importações dominicanas?",
    ],
  },
  market_brasil_retail: {
    descricao: "Preços e posicionamento no varejo brasileiro. Fonte Ideal.BI, com recorte móvel dos últimos 24 meses.",
    dimensoes: ["rótulo/descrição do produto", "código de barras (EAN)", "marca", "fabricante", "categoria", "tipo", "fino ou mesa", "nacional ou importado", "país de origem", "tamanho da garrafa", "segmento de preço"],
    metricas: ["preço médio retail R$"],
    exemplos: [
      "Qual o preço retail médio dos vinhos por segmento?",
      "Quais as marcas mais presentes no varejo brasileiro e seus preços?",
      "Qual o preço retail de vinhos do Chile?",
    ],
    objetivos: [
      "Qual o preço médio de venda da marca Casillero del Diablo?",
      "Quais os SKUs mais vendidos de Periquita?",
      "Quais as marcas mais vendidas de vinhos brasileiros?",
      "Quais os vinhos de mesa mais vendidos?",
      "Qual a segmentação de preço do vinho fino brasileiro?",
      "Qual o segmento de preço de vinhos argentinos?",
      "Quais os principais fabricantes de vinhos brasileiros?",
    ],
  },
  _ideal360: {
    descricao: "Relatórios e análises proprietárias do Ideal.BI 360°.",
    dimensoes: ["temas, indicadores e mercados que constam nos relatórios disponíveis"],
    queryDimensions: [],
    metricas: [],
    observacoes: "A consulta é feita pelo conteúdo dos relatórios; não há filtros estruturados por coluna nesta base.",
    exemplos: [
      "Quais foram os principais destaques do relatório mais recente?",
      "O que o relatório aponta sobre o mercado brasileiro de vinhos?",
      "Quais tendências e oportunidades foram identificadas?",
    ],
    objetivos: [
      "Realizar um resumo sobre o mercado brasileiro.",
      "Quais as principais categorias de produto?",
      "Qual o perfil do shopper brasileiro?",
      "Qual o perfil do shopper brasileiro para vinhos brancos?",
      "Quais as principais tendências?",
      "Listar os principais destaques do mercado em 2025.",
    ],
  },
  wine_imports: {
    descricao: "Catálogo de marcas importadas/exportadas por país (sem valores nem período).",
    dimensoes: ["marca", "importador", "exportador", "país de origem", "direção (importação/exportação)"],
    metricas: [],
    observacoes: "Base de catálogo: não contém FOB, volume nem ano.",
    exemplos: [
      "Quais marcas são importadas pelos Estados Unidos?",
      "Quem importa determinada marca em cada país?",
      "Quais exportadores atendem determinado país?",
    ],
  },
};

const WELCOME_GREETINGS: Record<string, string> = {
  market_brasil_imports: "👋 Olá! Você está na **IA de Mercado · Brasil Importação**.",
  market_brasil_retail: "👋 Olá! Você está na **IA de Mercado · Brasil Varejo**.",
  _ideal360: "👋 Olá! Você está no **IdealBI 360°**.",
  EXP_BRASIL: "👋 Olá! Você está na **IA de Mercado · Brasil Exportação**.",
  market_global: "👋 Olá! Você está na **IA de Mercado · Global Importação**.",
};

function buildUpdateLine(tableName: string, cov: BaseCoverage): string {
  if (tableName === "_ideal360") {
    return cov.referenciaRelatorio
      ? `**📅 Atualizada até:** ${cov.referenciaRelatorio}.`
      : "**📅 Atualização:** não foi possível identificar o relatório mais recente disponível.";
  }

  // Retail has category-dependent rolling windows and no physical month/year
  // field, so a calendar date here would be invented.
  if (tableName === "market_brasil_retail") {
    return "**📅 Atualização:** espumantes cobrem os últimos 12 meses; as demais categorias cobrem os últimos 24 meses. A tabela não expõe mês e ano de referência.";
  }

  if (isCountryTradePeriodRestricted(tableName) && cov.anoMax) {
    const mesTxt = cov.ultimoMesNome ? `${cov.ultimoMesNome} de ${cov.anoMax}` : `${cov.anoMax}`;
    return `**📅 Atualizada até:** ${mesTxt} (período consultável desde ${COUNTRY_TRADE_MIN_YEAR}).`;
  }

  if (cov.anoMax) {
    const mesTxt = cov.ultimoMesNome ? `${cov.ultimoMesNome} de ${cov.anoMax}` : `${cov.anoMax}`;
    const inicio = cov.anoMin && cov.anoMin !== cov.anoMax ? ` (histórico desde ${cov.anoMin})` : "";
    return `**📅 Atualizada até:** ${mesTxt}${inicio}.`;
  }
  return "**📅 Atualização:** não foi possível confirmar o período carregado agora.";
}

/** Mensagem de boas-vindas exibida quando o usuário abre o chat de uma base. */
export function buildBaseIntro(tableName: string, label: string, cov: BaseCoverage): string {
  const p = BASE_PROFILE[tableName];
  if (!p) return `Base **${label}** pronta para consulta. Pergunte à vontade!`;

  const greeting = WELCOME_GREETINGS[tableName];
  if (greeting || /^(?:IMP|EXP)_/.test(tableName)) {
    if (tableName === "market_brasil_imports") {
      const linhas = [
        "**BRASIL**",
        "",
        "> 🔎 Você está consultando o mercado brasileiro de vinhos importados. Fonte: Ideal.BI.",
        "",
        "**Filtros e Dimensões de Pesquisa:**",
        "• Período (Ano e Mês) e Categoria (NCM)",
        "• Origem: Continente, País, Região e DOC",
        "• Produto: Produtor/Marca, Rótulo, Tipo (tinto, branco ou rosé) e Uva",
        "• Inteligência Comercial: Segmentação de Preço (FOB/C9L) e Distribuidor",
        "",
        `**Métricas disponíveis:** ${p.metricas.join(", ")}.`,
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      ];
      for (const objetivo of p.objetivos ?? []) linhas.push(`• ${objetivo}`);
      linhas.push(
        "",
        "**A IA está configurada para aprofundar suas análises em até 3 perguntas de acompanhamento dentro do mesmo tema. Para pesquisar um novo assunto, inicie uma nova consulta.**",
      );
      return linhas.join("\n");
    }
    if (tableName === "market_brasil_retail") {
      const linhas = [
        "> 🔎 Você está consultando o mercado brasileiro no Varejo. Fonte: Ideal.BI.",
        "",
        "**Filtros e Dimensões de Pesquisa:**",
        "• Origem: País",
        "• Produto: Marcas, fabricante, código de barras EAN e origem",
        "• Inteligência Comercial: Segmentação de Preço de Venda e categoria de produto",
        `• Métricas: ${p.metricas.join(", ")}`,
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      ];
      for (const objetivo of p.objetivos ?? []) linhas.push(`• ${objetivo}`);
      linhas.push(
        "",
        "**A IA está configurada para aprofundar suas análises em até 3 perguntas de acompanhamento dentro do mesmo tema. Para pesquisar um novo assunto, inicie uma nova consulta.**",
      );
      return linhas.join("\n");
    }
    if (tableName === "_ideal360") {
      const linhas = [
        "> 🔎 Você está consultando o mercado brasileiro Ideal.BI 360°. Fonte: Ideal.BI.",
        "",
        "**Filtros e Dimensões de Pesquisa:**",
        "• Perguntas analíticas",
        `• Consulta: ${p.observacoes}`,
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      ];
      for (const objetivo of p.objetivos ?? []) linhas.push(`• ${objetivo}`);
      return linhas.join("\n");
    }
    if (tableName === "EXP_BRASIL") {
      const linhas = [
        "> 🔎 Você está consultando o mercado de exportação brasileiro. Fonte: Ideal.BI.",
        "",
        "**Filtros e Dimensões de Pesquisa:**",
        "• Período (Ano/Mês)",
        "• Destino: País de destino, Estado de origem",
        "• Produto: Tipo",
        `• Métricas: ${p.metricas.join(", ")}`,
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      ];
      for (const objetivo of p.objetivos ?? []) linhas.push(`• ${objetivo}`);
      linhas.push(
        "",
        "**A IA está configurada para aprofundar suas análises em até 3 perguntas de acompanhamento dentro do mesmo tema. Para pesquisar um novo assunto, inicie uma nova consulta.**",
      );
      return linhas.join("\n");
    }
    if (tableName === "market_global") {
      const linhas = [
        "**GLOBAL**",
        "",
        "> 🔎 Você está consultando o mercado de importação Global. Fonte: Ideal.BI.",
        "",
        "**Filtros e Dimensões de Pesquisa:**",
        "• Período (Ano/Mês) e Categoria (código e descrição HTS)",
        "• Origem: País importador e País de origem",
        `• Métricas: ${p.metricas.join(", ")}`,
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      ];
      for (const objetivo of p.objetivos ?? []) linhas.push(`• ${objetivo}`);
      linhas.push(
        "",
        "**A IA está configurada para aprofundar suas análises em até 3 perguntas de acompanhamento dentro do mesmo tema. Para pesquisar um novo assunto, inicie uma nova consulta.**",
      );
      return linhas.join("\n");
    }

    if (/^(?:IMP|EXP)_/.test(tableName)) {
      const isExport = tableName.startsWith("EXP_");
      const marketType = isExport ? "exportação" : "importação";
      const country = label.split(" — ")[0] || label;
      const periodDimensions = p.dimensoes.filter(d => /\bano\b|\bm[eê]s\b/i.test(d));
      const geographyDimensions = p.dimensoes.filter(d => /pa[ií]s|destino|proced[eê]ncia|estado|porto|origem/i.test(d));
      const commercialDimensions = p.dimensoes.filter(d => /segmenta[çc][ãa]o|pre[çc]o/i.test(d));
      const productDimensions = p.dimensoes.filter(d =>
        !periodDimensions.includes(d) &&
        !geographyDimensions.includes(d) &&
        !commercialDimensions.includes(d),
      );
      const linhas = [
        `> 🔎 Você está consultando o mercado de ${marketType} de ${country}. Fonte: Ideal.BI.`,
        "",
        "**Filtros e Dimensões de Pesquisa:**",
      ];
      if (periodDimensions.length) {
        const formattedPeriod = periodDimensions.map(d => {
          if (/^ano$/i.test(d)) return "Ano";
          if (/^m[eê]s$/i.test(d)) return "Mês";
          return d;
        });
        linhas.push(`• Período (${formattedPeriod.join("/")})`);
      }
      if (geographyDimensions.length) linhas.push(`• Geografia: ${geographyDimensions.join(", ")}`);
      if (productDimensions.length) linhas.push(`• Produto e empresas: ${productDimensions.join(", ")}`);
      if (commercialDimensions.length) linhas.push(`• Inteligência Comercial: ${commercialDimensions.join(", ")}`);
      if (p.metricas.length) linhas.push(`• Métricas: ${p.metricas.join(", ")}`);
      linhas.push(
        "",
        buildUpdateLine(tableName, cov),
        "",
        "**Modelo de Pergunta objetiva:**",
      );
      for (const exemplo of p.exemplos ?? []) linhas.push(`• ${exemplo}`);
      linhas.push(
        "",
        "**A IA está configurada para aprofundar suas análises em até 3 perguntas de acompanhamento dentro do mesmo tema. Para pesquisar um novo assunto, inicie uma nova consulta.**",
      );
      return linhas.join("\n");
    }

    const linhas = [
      greeting,
      "",
      `**Fonte:** Ideal.BI. ${p.descricao}`,
      "",
      `**Filtros e dimensões disponíveis:** ${p.dimensoes.join(", ")}.`,
    ];
    if (p.metricas.length) linhas.push(`**Métricas:** ${p.metricas.join(", ")}.`);
    if (p.observacoes) linhas.push(`ℹ️ ${p.observacoes}`);
    linhas.push("", "**Exemplos de perguntas:**");
    for (const exemplo of p.exemplos ?? []) linhas.push(`• ${exemplo}`);
    linhas.push("", buildUpdateLine(tableName, cov));
    linhas.push("**Como continuar:** após a primeira pergunta, você pode fazer até **3 perguntas de acompanhamento** mantendo ou ajustando o mesmo recorte.");
    return linhas.join("\n");
  }

  const linhas: string[] = [];
  linhas.push(`👋 Você está consultando a base **${label}**.`);
  linhas.push("");
  linhas.push(p.descricao);
  linhas.push("");
  linhas.push(`**O que dá para perguntar:** ${p.dimensoes.join(", ")}.`);
  if (p.metricas.length) linhas.push(`**Métricas:** ${p.metricas.join(", ")}.`);
  if (cov.anoMax) linhas.push(buildUpdateLine(tableName, cov));
  if (p.observacoes) linhas.push(`ℹ️ ${p.observacoes}`);
  return linhas.join("\n");
}

// ── Tradução da intro (idiomas suportados pelo app) ──────────────────────────
// pt-BR é o texto master; es/en/fr/it são traduzidos via IA e cacheados em
// memória. Idioma fora da lista → mantém português.
const INTRO_LANGS: Record<string, string> = {
  es: "espanhol", en: "inglês", fr: "francês", it: "italiano",
};
const introCache = new Map<string, { at: number; text: string }>();
const introInflight = new Map<string, Promise<string>>();
const INTRO_TTL_MS = 24 * 60 * 60 * 1000; // 24 h

/** "pt-BR" → "pt", "EN-us" → "en". */
export function normalizeIntroLang(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase().split("-")[0];
}

/**
 * Traduz a intro para um idioma suportado (es/en/fr/it), com cache em memória.
 * Chaves são limitadas (nº de bases × 4 idiomas), então o custo é contido mesmo
 * sendo um endpoint público. Em erro, devolve o texto em português.
 */
export async function translateIntro(intro: string, lang: string, cacheKey: string): Promise<string> {
  const l = normalizeIntroLang(lang);
  const idioma = INTRO_LANGS[l];
  if (!idioma) return intro;

  const key = `${cacheKey}:${l}`;
  const cached = introCache.get(key);
  if (cached && Date.now() - cached.at < INTRO_TTL_MS) return cached.text;

  const inflight = introInflight.get(key);
  if (inflight) return inflight;

  const job = (async () => {
    try {
      const r = await openai.chat.completions.create({
        model: MARKET_AI_OPENAI_MODEL,
        max_completion_tokens: 1200,
        messages: [
          { role: "system", content: `Traduza a mensagem a seguir do português para ${idioma}. Preserve EXATAMENTE a formatação markdown (negritos, emojis, quebras de linha), números, anos e siglas (FOB, CIF, C9L, NCM, HTS, US$). Responda SOMENTE com a tradução.` },
          { role: "user", content: intro },
        ],
      });
      const text = r.choices[0]?.message?.content?.trim();
      if (!text) return intro;
      introCache.set(key, { at: Date.now(), text });
      return text;
    } catch {
      return intro;
    } finally {
      introInflight.delete(key);
    }
  })();
  introInflight.set(key, job);
  return job;
}

// ── Detecção simples de idioma (pt/es/en/fr/it) por stopwords ────────────────
const LANG_HINTS: Record<string, string[]> = {
  pt: ["não", "que", "como", "qual", "quais", "mais", "para", "preço", "ano", "país", "vinho", "importações", "exportações", "é", "dos", "das", "então", "você"],
  es: ["qué", "cuál", "cuáles", "cómo", "más", "precio", "año", "país", "vino", "importaciones", "exportaciones", "los", "las", "del", "por", "es", "y"],
  en: ["what", "which", "how", "the", "price", "year", "country", "wine", "imports", "exports", "top", "most", "and", "of", "in", "is", "are"],
  fr: ["quel", "quels", "quelle", "comment", "prix", "année", "pays", "vin", "importations", "exportations", "les", "des", "est", "pour", "plus", "et"],
  it: ["quale", "quali", "come", "prezzo", "anno", "paese", "vino", "importazioni", "esportazioni", "gli", "dei", "delle", "sono", "più", "che", "perché"],
};

/** Detecta o idioma predominante de um texto. Retorna "" se inconclusivo. */
export function detectLangFromText(text: string): string {
  const words = text.toLowerCase().normalize("NFC").split(/[^\p{L}$]+/u).filter(Boolean);
  if (words.length < 2) return "";
  const set = new Map<string, number>();
  for (const w of words) set.set(w, (set.get(w) ?? 0) + 1);
  let best = ""; let bestScore = 0;
  for (const [lang, hints] of Object.entries(LANG_HINTS)) {
    let score = 0;
    for (const h of hints) score += set.get(h) ?? 0;
    if (score > bestScore) { bestScore = score; best = lang; }
  }
  return bestScore >= 2 ? best : "";
}

/** Bloco injetado no system prompt: cobertura + regras de blindagem. */
export function buildCoverageNote(tableName: string, cov: BaseCoverage): string {
  const p = BASE_PROFILE[tableName];
  const linhas: string[] = ["", "COBERTURA DA BASE (fatos verificados — NUNCA contradiga isto):"];
  if (isCountryTradePeriodRestricted(tableName)) {
    linhas.push(`• Período consultável: ${COUNTRY_TRADE_MIN_YEAR} em diante. Dados anteriores não estão disponíveis para resposta; não estime nem cite dados de 2014–2023.`);
  }
  if (cov.anoMax) {
    const mesTxt = cov.ultimoMesNome ? `${cov.ultimoMesNome}/${cov.anoMax}` : String(cov.anoMax);
    const visibleMinYear = isCountryTradePeriodRestricted(tableName)
      ? COUNTRY_TRADE_MIN_YEAR
      : cov.anoMin;
    linhas.push(`• Dados carregados até ${mesTxt}${visibleMinYear ? ` (início consultável: ${visibleMinYear})` : ""}. Se perguntarem por período posterior, diga claramente que a base ainda não tem esses dados — não estime.`);
    if (cov.ultimoMes) linhas.push(`• O último ano (${cov.anoMax}) é PARCIAL (até o mês ${cov.ultimoMes}); avise isso ao comparar anos.`);
  }
  if (p) {
    linhas.push(`• Dimensões disponíveis: ${p.dimensoes.join(", ")}.`);
    if (p.metricas.length) linhas.push(`• Métricas disponíveis: ${p.metricas.join(", ")}.`);
    linhas.push("• Se perguntarem por uma dimensão que NÃO está na lista acima, diga que esta base não tem essa informação (e indique qual base tem, se souber).");
    if (p.observacoes) linhas.push(`• ${p.observacoes}`);
  }
  if (!p || p.metricas.length) {
    const formula = p?.precoFormula ?? "FOB US$ ÷ caixas 9L (US$/C9L)";
    linhas.push(`• Preço médio da caixa: SEMPRE ${formula}. Nunca use outra fórmula nem invente preços.`);
  }
  return linhas.join("\n");
}
