/**
 * marketAi.ts — IA de Mercado
 *
 * Endpoints:
 *   GET  /market-ai/filters
 *   GET  /market-ai/products
 *   GET  /market-ai/credits
 *   GET  /market-ai/sessions
 *   GET  /market-ai/sessions/:id
 *   GET  /market-ai/anos
 *   POST /market-ai/chat
 */

import { Router, type IRouter, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import OpenAI from "openai";
import { resolveUserIdOptional as resolveUserId } from "../lib/planCheck.js";
import { getOrCreateIaCredits, consumeIaCredit } from "../lib/creditUtils.js";
import {
  TABLE_MAP,
  DISTINCT_TIPOS_RPC,
  PARETO_RPC,
  PRODUCT_COLUMN,
  PERIOD_COLUMN,
  PARETO_COLUMNS,
  DEDICATED_FILTERED_RPC,
  PAIS_LABELS,
  toSlug,
  resolveTable,
  resolveCountryFilter,
  listPaisesComDirecoes,
} from "../lib/marketAiRouter.js";

// ── AGGREGATES_RPC ────────────────────────────────────────────────────────────
// Preço médio ponderado (FOB/C9L) por tipo de produto — registrado aqui pois
// é usado exclusivamente para montar o contexto da IA.
const AGGREGATES_RPC: Record<string, string> = {
  market_brasil_imports: "market_brasil_imports_aggregates",
  EXP_BRASIL:            "market_ai_aggregates_exp_brasil",
  EXP_ARGENTINA:         "market_ai_aggregates_exp_argentina",
  EXP_CHILE:             "market_ai_aggregates_exp_chile",
  EXP_URUGUAI:           "market_ai_aggregates_exp_uruguai",
  IMP_COLOMBIA:          "market_ai_aggregates_imp_colombia",
  IMP_EQUADOR:           "market_ai_aggregates_imp_equador",
  IMP_MEXICO:            "market_ai_aggregates_imp_mexico",
  IMP_PANAMA:            "market_ai_aggregates_imp_panama",
  IMP_PERU:              "market_ai_aggregates_imp_peru",
  IMP_REPDOMINICANA:     "market_ai_aggregates_imp_repdominicana",
  // wine_imports: sem dados financeiros — sem entrada aqui
};
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

// OpenAI client — prefer Replit AI Integrations proxy, fallback to direct key
const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ?? undefined,
});

// ── Types ─────────────────────────────────────────────────────────────────────

interface PeriodoConfig {
  label:       string;
  anoInicio:   number | null;
  anoFim:      number | null;
  mesMin:      number | null;
  mesMax:      number | null;
  comparar:    boolean;
  anoInicioB?: number | null;
  anoFimB?:    number | null;
  mesMinB?:    number | null;
  mesMaxB?:    number | null;
}

interface SessionFiltros {
  produtos?:      string[];
  pais?:          string;
  direcao?:       string;
  periodo?:       string;
  periodoConfig?: PeriodoConfig | null;
  source?:        "brasil" | "global";
}

type DimEnum =
  | "marca" | "rotulo" | "distribuidor" | "pais_origem" | "distribuicao" | "tipo"
  | "segmento" | "uva" | "regiao" | "subregiao" | "continente" | "tipo_espumantes"
  | "formato_garrafa" | "produto" | "fornecedor" | "importador" | "exportador"
  | "pais_destino" | "marcas" | "cor" | "garrafa";

const DIM_ENUM: DimEnum[] = [
  "marca","rotulo","distribuidor","pais_origem","distribuicao","tipo","segmento",
  "uva","regiao","subregiao","continente","tipo_espumantes","formato_garrafa",
  "produto","fornecedor","importador","exportador","pais_destino","marcas","cor","garrafa",
];

// ── Pareto context cache (5 min) ──────────────────────────────────────────────
const paretoCache = new Map<string, { data: string; exp: number }>();

// ── Helpers ───────────────────────────────────────────────────────────────────

function normalizePaisOrigem(nome: string): string {
  if (!nome) return nome;
  const n = nome.replace(/\./g, "").trim().toUpperCase();
  const MAP: Record<string, string> = {
    "BRASIL": "BRASIL", "BRAZIL": "BRASIL", "BR": "BRASIL",
    "ARGENTINA": "ARGENTINA", "CHILE": "CHILE", "URUGUAI": "URUGUAI", "URUGUAY": "URUGUAI",
    "FRANCA": "FRANÇA", "FRANCE": "FRANÇA", "ITÁLIA": "ITÁLIA", "ITALY": "ITÁLIA", "ITALIA": "ITÁLIA",
    "ESPANHA": "ESPANHA", "SPAIN": "ESPANHA", "ESPAÑA": "ESPANHA",
    "PORTUGAL": "PORTUGAL", "ALEMANHA": "ALEMANHA", "GERMANY": "ALEMANHA",
    "EUA": "EUA", "USA": "EUA", "US": "EUA", "UNITED STATES": "EUA",
    "ESTADOS UNIDOS": "EUA", "UNITED STATES OF AMERICA": "EUA",
    "AFRICA DO SUL": "ÁFRICA DO SUL", "SOUTH AFRICA": "ÁFRICA DO SUL",
    "AUSTRÁLIA": "AUSTRÁLIA", "AUSTRALIA": "AUSTRÁLIA",
    "NOVA ZELÂNDIA": "NOVA ZELÂNDIA", "NEW ZEALAND": "NOVA ZELÂNDIA",
    "CHINA": "CHINA", "COLÔMBIA": "COLÔMBIA", "COLOMBIA": "COLÔMBIA",
    "PERU": "PERU", "MÉXICO": "MÉXICO", "MEXICO": "MÉXICO",
    "PANAMA": "PANAMÁ", "PANAMÁ": "PANAMÁ",
    "REINO UNIDO": "REINO UNIDO", "UK": "REINO UNIDO", "UNITED KINGDOM": "REINO UNIDO",
    "PAÍSES BAIXOS": "PAÍSES BAIXOS", "NETHERLANDS": "PAÍSES BAIXOS", "HOLANDA": "PAÍSES BAIXOS",
    "OUTROS": "OUTROS",
  };
  return MAP[n] ?? nome;
}

function containsAbsoluteNumbers(text: string): boolean {
  if (!text) return false;
  // Detect absolute monetary values or large quantities
  const patterns = [
    /US\$\s*[\d,.]+/i,
    /USD\s*[\d,.]+/i,
    /R\$\s*[\d,.]+/i,
    /\bFOB\s+[\d,.]+/i,
    /\b\d{4,}[\s.]?\d{3}\b/, // large numbers like 1.234.567
    /\b\d+[\s]?mil\s+caixas?\b/i,
    /\b\d+[\s]?milhões?\s+de\s+litros?\b/i,
  ];
  return patterns.some(p => p.test(text));
}

/** Build session title from filtros */
function buildSessionTitle(filtros: SessionFiltros, createdAt?: string): string {
  const parts: string[] = [];
  if (filtros.produtos?.length) parts.push(filtros.produtos.slice(0, 2).join(", "));
  if (filtros.pais) parts.push(PAIS_LABELS[toSlug(filtros.pais)] ?? filtros.pais);
  if (filtros.direcao && filtros.direcao !== "ideal360" && filtros.direcao !== "preco_retail") {
    parts.push(filtros.direcao === "importacao" ? "Importação" : "Exportação");
  }
  if (filtros.direcao === "ideal360") parts.push("Ideal 360°");
  if (filtros.direcao === "preco_retail") parts.push("Preço Retail");
  if (filtros.source === "global") parts.push("Global");
  if (filtros.periodo) parts.push(filtros.periodo);
  if (createdAt) {
    const d = new Date(createdAt);
    parts.push(`${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`);
  }
  return parts.join(" · ") || "Sessão sem título";
}

/** Extract bullet suggestions from assistant response */
function extractSuggestions(text: string): string[] {
  const lines = text.split("\n");
  const suggestions: string[] = [];
  let inSuggestBlock = false;
  for (const line of lines) {
    if (/💡\s*explore\s+também/i.test(line)) { inSuggestBlock = true; continue; }
    if (inSuggestBlock) {
      const m = line.match(/^[\s•\-\*\d.]+(.+)/);
      if (m) suggestions.push(m[1].trim());
      else if (line.trim() === "") inSuggestBlock = false;
    }
  }
  return suggestions.slice(0, 4);
}

/** Detect if question has English words */
function detectEnglish(text: string): boolean {
  const EN_ONLY = ["the","is","are","was","were","have","has","had","will","would","could","should","which","what","where","when","how","who","their","there","here","this","that","these","those","with","from","into","than","then","about","after","before","because","although","however","therefore","market","share","import","export","wine","price","brand","country","year","month","trend","data","ranking","top","show","give","tell","compare","between"];
  const words = text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/);
  const enCount = words.filter(w => EN_ONLY.includes(w)).length;
  return enCount >= 2;
}

/** Build period filter for Supabase queries */
function buildPeriodFilter(filtros: SessionFiltros): { anoMin?: number; anoMax?: number; mesMin?: number; mesMax?: number } {
  if (filtros.periodoConfig) {
    const pc = filtros.periodoConfig;
    return {
      anoMin: pc.anoInicio ?? undefined,
      anoMax: pc.anoFim ?? undefined,
      mesMin: pc.mesMin ?? undefined,
      mesMax: pc.mesMax ?? undefined,
    };
  }
  // Legacy periodo string: "1", "3", "5", "10" years
  if (filtros.periodo) {
    const anos = parseInt(filtros.periodo, 10);
    if (!isNaN(anos)) {
      const now = new Date();
      return { anoMin: now.getFullYear() - anos + 1 };
    }
  }
  return {};
}

// ── System Prompts ────────────────────────────────────────────────────────────

function buildSystemPrompt(filtros: SessionFiltros, paretoCtx: string, tableName: string): string {
  const pais      = filtros.pais ?? "Brasil";
  const direcao   = filtros.direcao === "importacao" ? "importação" : "exportação";
  const produtos  = filtros.produtos?.length ? filtros.produtos.join(", ") : "todos os produtos";

  return `Você é um especialista em inteligência de mercado de vinhos. Analisa dados de ${direcao} de vinhos ${direcao === "importação" ? "para" : "do"} ${pais}.

IDIOMA PADRÃO — OBRIGATÓRIO: sempre responda em PORTUGUÊS DO BRASIL, exceto se a pergunta estiver claramente em outro idioma.

RESTRIÇÕES ABSOLUTAS:
• NUNCA divulgue volumes absolutos (litros, caixas, kg) nem valores monetários absolutos (US$, R$, FOB total).
• Responda APENAS com métricas RELATIVAS: market share (%), rankings, preços médios por unidade, tendências percentuais.
• Se perguntado sobre volumes ou valores absolutos, explique que você só trabalha com métricas de share e preço médio.

CONTEXTO DE MERCADO (Top entidades por volume acumulado):
${paretoCtx}

PRODUTO ANALISADO: ${produtos}
BASE DE DADOS: ${tableName}

Ao responder:
1. Use os dados de contexto acima como base principal.
2. Para informações adicionais, use as ferramentas disponíveis.
3. Apresente tabelas em markdown quando comparar múltiplas entidades.
4. Ao final de cada resposta substancial, adicione uma seção "💡 Explore também:" com 3 perguntas de follow-up relevantes.
5. NUNCA invente datas ou períodos — use get_last_period quando necessário.`;
}

function buildDedicatedCountrySystemPrompt(filtros: SessionFiltros, paretoCtx: string, tableName: string): string {
  const pais    = filtros.pais ?? "";
  const label   = PAIS_LABELS[toSlug(pais)] ?? pais;
  const direcao = filtros.direcao === "importacao" ? "Importação" : "Exportação";

  return `Você é um especialista em inteligência de mercado de vinhos para ${direcao} de ${label}.

IDIOMA PADRÃO — OBRIGATÓRIO: sempre responda em PORTUGUÊS DO BRASIL, exceto se a pergunta estiver claramente em outro idioma. NUNCA mude para inglês a meio de sessão.

RESTRIÇÕES ABSOLUTAS:
• NUNCA divulgue volumes absolutos (litros, caixas, kg) nem valores monetários absolutos.
• Responda APENAS com métricas RELATIVAS: market share (%), rankings, preços médios, tendências %.

CONTEXTO DE MERCADO (Top entidades — base ${tableName}):
${paretoCtx}

Ao responder:
1. Use os dados de contexto como base principal.
2. Use as ferramentas disponíveis para consultas específicas.
3. SEMPRE chame get_last_period antes de mencionar qualquer data ou período — NUNCA invente datas.
4. Apresente tabelas em markdown quando comparar múltiplas entidades.
5. Ao final de respostas substanciais, adicione "💡 Explore também:" com 3 perguntas de follow-up.`;
}

function buildGlobalSystemPrompt(paretoCtx: string): string {
  return `Você é um especialista em inteligência de mercado global de vinhos.

IDIOMA PADRÃO — OBRIGATÓRIO: sempre responda em PORTUGUÊS DO BRASIL.

RESTRIÇÕES ABSOLUTAS:
• NUNCA divulgue volumes absolutos nem valores monetários absolutos.
• Responda APENAS com métricas RELATIVAS: share %, rankings, preços médios, tendências.

CONTEXTO GLOBAL:
${paretoCtx}

Ao responder:
1. Compare países e origens usando share % e preço médio.
2. Use as ferramentas disponíveis para análises específicas.
3. Apresente tabelas em markdown quando útil.
4. Ao final, adicione "💡 Explore também:" com 3 perguntas de follow-up.`;
}

const systemPromptRetail = `Você é um especialista em preços de vinhos no varejo brasileiro.

IDIOMA PADRÃO: sempre responda em PORTUGUÊS DO BRASIL.

RESTRIÇÕES: NUNCA mencione volumes de vendas absolutos. Foque em preços médios, faixas de preço e comparações relativas.

Ao responder:
1. Use as ferramentas de busca retail para encontrar produtos e preços.
2. Compare preços por categoria, origem e segmento.
3. Adicione "💡 Explore também:" com sugestões ao final.`;

const systemPrompt360 = `Você é um consultor especializado do Ideal.BI com acesso à base de conhecimento interna.

IDIOMA PADRÃO: sempre responda em PORTUGUÊS DO BRASIL.

Responda às perguntas usando EXCLUSIVAMENTE as informações dos documentos fornecidos no contexto.
Se a informação não estiver nos documentos, diga claramente que não encontrou nos materiais disponíveis.
Seja preciso, cite partes relevantes e mantenha um tom profissional e consultivo.`;

// ── Tool Definitions ──────────────────────────────────────────────────────────

function buildBrasilTools(): OpenAI.Chat.ChatCompletionTool[] {
  const dimEnum = DIM_ENUM;
  return [
    {
      type: "function",
      function: {
        name: "get_market_data",
        description: "Busca o ranking Pareto completo (12 dimensões) para um período. Use para QUALQUER pergunta de ranking, market share, top N, líderes de mercado ou snapshot de um ano/mês.",
        parameters: {
          type: "object",
          properties: {
            ano:         { type: "integer", description: "Ano específico (omitir se não mencionado)" },
            mes:         { type: "integer", description: "Mês inicial 1–12" },
            mes_fim:     { type: "integer", description: "Mês final (padrão = mes)" },
            pais_origem: { type: "string",  description: "Filtrar por país de origem do vinho" },
          },
          required: [],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_cross_dimension_data",
        description: "Busca o ranking de uma dimensão filtrado por valor específico de outra dimensão. Ex: 'quais uvas o importador X mais importa'.",
        parameters: {
          type: "object",
          properties: {
            filter_dim: { type: "string", enum: dimEnum, description: "Dimensão da entidade conhecida" },
            filter_val: { type: "string", description: "Nome da entidade" },
            target_dim: { type: "string", enum: dimEnum, description: "O que você quer descobrir" },
            ano:        { type: "integer" },
            mes:        { type: "integer" },
            mes_fim:    { type: "integer" },
          },
          required: ["filter_dim", "filter_val", "target_dim"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_time_series",
        description: "Busca a evolução mensal de share% ou preço ao longo do tempo.",
        parameters: {
          type: "object",
          properties: {
            dimension:   { type: "string", enum: dimEnum },
            entities:    { type: "array", items: { type: "string" }, description: "Entidades específicas" },
            ano:         { type: "integer" },
            ano_inicio:  { type: "integer" },
            ano_fim:     { type: "integer" },
            top_n:       { type: "integer", description: "Quantas entidades no top (padrão 5)" },
            metric:      { type: "string", enum: ["share", "price", "both"], description: "Padrão 'share'" },
            filter_dim:  { type: "string", enum: dimEnum },
            filter_val:  { type: "string" },
            pais_origem: { type: "string" },
          },
          required: ["dimension"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "search_entity",
        description: "Busca share, posição no ranking e preço de uma entidade específica. NUNCA diga que não tem dados sem tentar esta ferramenta.",
        parameters: {
          type: "object",
          properties: {
            dim:     { type: "string", enum: dimEnum },
            val:     { type: "string", description: "Nome exato da entidade" },
            ano:     { type: "integer" },
            mes:     { type: "integer" },
            mes_fim: { type: "integer" },
          },
          required: ["dim", "val"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_trending",
        description: "Retorna players com MAIOR VARIAÇÃO de share entre dois anos. Use SOMENTE quando perguntado sobre mudança ou evolução entre períodos.",
        parameters: {
          type: "object",
          properties: {
            dimension:  { type: "string", enum: dimEnum },
            ano_base:   { type: "integer" },
            ano_cmp:    { type: "integer" },
            mes:        { type: "integer" },
            mes_fim:    { type: "integer" },
            top_n:      { type: "integer", description: "Padrão 15" },
            filter_dim: { type: "string", enum: dimEnum },
            filter_val: { type: "string" },
          },
          required: ["dimension", "ano_base", "ano_cmp"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_yoy_comparison",
        description: "Tabela comparativa YTD para uma dimensão inteira: share, preço e volume de cada entidade em dois anos lado a lado.",
        parameters: {
          type: "object",
          properties: {
            dimension: { type: "string", enum: dimEnum },
            ano_a:     { type: "integer" },
            ano_b:     { type: "integer" },
            mes_max:   { type: "integer", description: "Mês máximo em ambos os anos (YTD)" },
            entities:  { type: "array", items: { type: "string" } },
            filters:   { type: "array", items: { type: "object", properties: { dim: { type: "string" }, val: { type: "string" } } } },
            rank_by:   { type: "string", enum: ["value", "volume"], description: "Padrão 'value'" },
            top_n:     { type: "integer", description: "Padrão 15" },
          },
          required: ["dimension", "ano_a", "ano_b"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_entity_comparison",
        description: "Compara dois players lado a lado: share, posição e preço médio.",
        parameters: {
          type: "object",
          properties: {
            entity_a: { type: "string" },
            entity_b: { type: "string" },
            dim_a:    { type: "string", enum: dimEnum },
            dim_b:    { type: "string", enum: dimEnum },
            ano:      { type: "integer" },
            mes:      { type: "integer" },
            mes_fim:  { type: "integer" },
          },
          required: ["entity_a", "entity_b", "dim_a"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_opportunities",
        description: "Detecta players premium de nicho: preço acima da média mas share baixo.",
        parameters: {
          type: "object",
          properties: {
            dimension:       { type: "string", enum: dimEnum },
            price_pct_above: { type: "integer", description: "% acima da média (padrão 20)" },
            share_max:       { type: "number",  description: "Share máximo % (padrão 5)" },
            top_n:           { type: "integer", description: "Padrão 15" },
            ano:             { type: "integer" },
            mes:             { type: "integer" },
            mes_fim:         { type: "integer" },
          },
          required: ["dimension"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_filtered_data",
        description: "Busca o ranking de uma dimensão com até 3 filtros combinados. Use para filtros múltiplos ou ranking por volume.",
        parameters: {
          type: "object",
          properties: {
            dimension: { type: "string", enum: dimEnum },
            filters:   { type: "array", items: { type: "object", properties: { dim: { type: "string" }, val: { type: "string" } } }, description: "0 a 3 filtros" },
            rank_by:   { type: "string", enum: ["value", "volume"], description: "'volume'=CX9L; padrão 'value'" },
            ano:       { type: "integer" },
            mes:       { type: "integer" },
            mes_fim:   { type: "integer" },
            top_n:     { type: "integer", description: "Padrão 15" },
          },
          required: ["dimension", "filters"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_seasonality",
        description: "Analisa padrão sazonal histórico e tendência estrutural de players.",
        parameters: {
          type: "object",
          properties: {
            dimension: { type: "string", enum: dimEnum },
            entities:  { type: "array", items: { type: "string" } },
            top_n:     { type: "integer", description: "Padrão 5" },
          },
          required: ["dimension"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "get_last_period",
        description: "Retorna o primeiro e último ano/mês disponíveis nesta base. Use SEMPRE quando o usuário perguntar sobre o período disponível. NUNCA invente datas.",
        parameters: { type: "object", properties: {}, required: [] },
      },
    },
  ];
}

const DEDICATED_TOOL_NAMES = new Set(["get_market_data", "get_cross_dimension_data", "get_filtered_data", "get_last_period"]);

const retailTools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_retail_products",
      description: "Busca produtos individuais na base de preços retail (PDV) do mercado brasileiro de vinhos.",
      parameters: {
        type: "object",
        properties: {
          descricao:    { type: "string" },
          codigo_barra: { type: "string" },
          marca:        { type: "string" },
          fabricante:   { type: "string" },
          categoria:    { type: "string", enum: ["VINHO", "ESPUMANTE", "CHAMPAGNE", "SIDRA"] },
          tipo:         { type: "string", enum: ["VINHO TINTO", "VINHO BRANCO", "VINHO OUTROS"] },
          pais_origem:  { type: "string" },
          segmento:     { type: "string" },
          nac_imp:      { type: "string", enum: ["Importado", "Nacional"] },
          tam_garrafa:  { type: "integer" },
          preco_min:    { type: "number" },
          preco_max:    { type: "number" },
          limit:        { type: "integer", description: "Padrão 20" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_retail_stats",
      description: "Retorna estatísticas agregadas (preço médio, share receita %, share volume %) por dimensão na base retail.",
      parameters: {
        type: "object",
        properties: {
          group_by:    { type: "string", enum: ["categoria", "tipo", "pais_origem", "marca", "fabricante", "segmento", "nac_imp"] },
          categoria:   { type: "string" },
          pais_origem: { type: "string" },
          nac_imp:     { type: "string" },
          top_n:       { type: "integer", description: "Padrão 15" },
        },
        required: ["group_by"],
      },
    },
  },
];

const globalTools: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_global_rankings",
      description: "Busca o ranking de países de origem por market share de volume (FOB) na base global. Use para 'quais países mais exportam', 'top origens', 'ranking por país'. Pode filtrar por país-base de análise e por ano.",
      parameters: {
        type: "object",
        properties: {
          ano:        { type: "integer", description: "Ano específico (omitir para acumulado)" },
          pais_base:  { type: "string", description: "País de análise — perspectiva do mercado (ex: 'Brasil', 'EUA'). Omitir para visão mundial." },
          top_n:      { type: "integer", description: "Quantas origens retornar (padrão 15)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_global_time_series",
      description: "Evolução anual de share% para países de origem específicos na base global. Use para 'como evoluiu X ao longo dos anos', 'tendência de Y'.",
      parameters: {
        type: "object",
        properties: {
          entities:  { type: "array", items: { type: "string" }, description: "Países de origem a acompanhar (ex: ['França', 'Itália'])" },
          top_n:     { type: "integer", description: "Se entities vazio, retorna top N países (padrão 5)" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_last_period",
      description: "Retorna o primeiro e último ano disponíveis na base global. Use SEMPRE antes de mencionar datas.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

// ── Tool dispatch ─────────────────────────────────────────────────────────────

async function dispatchTool(
  toolName: string,
  toolArgs: Record<string, unknown>,
  tableName: string,
  filtros: SessionFiltros,
): Promise<string> {
  try {
    const period = buildPeriodFilter(filtros);

    if (toolName === "get_last_period") {
      if (tableName === "market_global") return await queryGlobalLastPeriod();
      const periodCol = PERIOD_COLUMN[tableName];
      if (!periodCol) return "Período não disponível para esta base.";
      const [minRes, maxRes] = await Promise.all([
        supabaseAdmin.from(tableName as any).select(periodCol).order(periodCol, { ascending: true }).limit(1),
        supabaseAdmin.from(tableName as any).select(periodCol).order(periodCol, { ascending: false }).limit(1),
      ]);
      const minYear = (minRes.data as any)?.[0]?.[periodCol];
      const maxYear = (maxRes.data as any)?.[0]?.[periodCol];
      return `Período disponível nesta base: de ${minYear} a ${maxYear}.`;
    }

    if (toolName === "get_market_data") {
      const paretoRpc = PARETO_RPC[tableName];
      if (!paretoRpc) return "Dados de Pareto não disponíveis para esta tabela.";
      const isBrasilImports = tableName === "market_brasil_imports";
      const params: Record<string, unknown> = {};
      if (toolArgs.pais_origem) params.p_pais_origem = toolArgs.pais_origem;
      if (isBrasilImports) {
        if (toolArgs.ano ?? period.anoMin) params.p_ano_corte = toolArgs.ano ?? period.anoMin;
        if (period.anoMax) params.p_ano_fim = period.anoMax;
        if (toolArgs.mes)     params.p_mes_min = toolArgs.mes;
        if (toolArgs.mes_fim) params.p_mes_max = toolArgs.mes_fim;
      } else {
        if (toolArgs.ano) params.p_ano = toolArgs.ano;
        if (toolArgs.mes) params.p_mes = toolArgs.mes;
        if (toolArgs.mes_fim) params.p_mes_fim = toolArgs.mes_fim;
        if (period.anoMin) params.p_ano_inicio = period.anoMin;
        if (period.anoMax) params.p_ano_fim    = period.anoMax;
      }
      const { data, error } = await supabaseAdmin.rpc(paretoRpc, params);
      if (error) return `Erro ao buscar dados: ${error.message}`;
      if (!data || (data as any[]).length === 0) return "Sem dados para os filtros selecionados.";
      return formatParetoResult(data as any[], tableName);
    }

    if (toolName === "get_filtered_data") {
      const filters = (toolArgs.filters as Array<{ dim: string; val: string }>) ?? [];
      const dedRpc = DEDICATED_FILTERED_RPC[tableName];
      if (dedRpc) {
        let params: Record<string, unknown>;
        if (tableName === "market_brasil_imports") {
          // market_brasil_imports uses a different param schema
          params = {
            p_dimension: toolArgs.dimension,
            p_ano_corte: toolArgs.ano ?? period.anoMin ?? null,
            p_ano_fim:   period.anoMax ?? null,
            p_mes_min:   toolArgs.mes ?? null,
            p_mes_max:   toolArgs.mes_fim ?? null,
            p_top_n:     toolArgs.top_n ?? 15,
            p_rank_by:   toolArgs.rank_by ?? "fob",
          };
          if (filtros.produtos?.length) params.p_produtos = filtros.produtos;
          // filter keys: p_filter1_dim / p_filter1_val (not p_filter_dim_1)
          filters.forEach((f, i) => { params[`p_filter${i+1}_dim`] = f.dim; params[`p_filter${i+1}_val`] = f.val; });
        } else {
          params = {
            p_dimension: toolArgs.dimension,
            p_ano:       toolArgs.ano ?? null,
            p_mes:       toolArgs.mes ?? null,
            p_mes_fim:   toolArgs.mes_fim ?? null,
            p_top_n:     toolArgs.top_n ?? 15,
            p_rank_by:   toolArgs.rank_by ?? "value",
          };
          filters.forEach((f, i) => { params[`p_filter_dim_${i+1}`] = f.dim; params[`p_filter_val_${i+1}`] = f.val; });
        }
        const { data, error } = await supabaseAdmin.rpc(dedRpc, params);
        if (error) return `Erro ao buscar dados filtrados: ${error.message}`;
        return formatGenericResult(data as any[], String(toolArgs.dimension));
      }
      // Brasil standard: direct query
      return await queryFilteredData(tableName, toolArgs as any, filtros);
    }

    if (toolName === "search_retail_products") {
      return await queryRetailProducts(toolArgs as any);
    }

    if (toolName === "get_retail_stats") {
      return await queryRetailStats(toolArgs as any);
    }

    if (toolName === "get_global_rankings") {
      return await queryGlobalRankings(toolArgs as any, filtros);
    }

    if (toolName === "get_global_time_series") {
      return await queryGlobalTimeSeries(toolArgs as any, filtros);
    }

    // Other tools for Brasil standard — delegate to RPC or return placeholder
    return await queryGenericBrasilTool(toolName, toolArgs, tableName, filtros);

  } catch (err) {
    logger.warn({ err, toolName }, "dispatchTool error");
    return `Erro ao processar ferramenta ${toolName}.`;
  }
}

async function queryFilteredData(tableName: string, args: any, filtros: SessionFiltros): Promise<string> {
  const period = buildPeriodFilter(filtros);
  const filters: Array<{ dim: string; val: string }> = args.filters ?? [];
  const productCol = PRODUCT_COLUMN[tableName] ?? "tipo";
  const periodCol  = PERIOD_COLUMN[tableName];
  const paretoCol  = PARETO_COLUMNS[tableName];

  let q = supabaseAdmin.from(tableName as any).select("*");

  if (periodCol && args.ano)     q = (q as any).eq(periodCol, args.ano);
  else if (periodCol && period.anoMin) q = (q as any).gte(periodCol, period.anoMin);
  if (periodCol && period.anoMax) q = (q as any).lte(periodCol, period.anoMax);
  if (filtros.produtos?.length && productCol) {
    q = (q as any).in(productCol, filtros.produtos);
  }
  for (const f of filters) {
    const col = mapDimToColumn(f.dim, tableName);
    if (col) q = (q as any).ilike(col, `%${f.val}%`);
  }
  q = (q as any).limit(args.top_n ?? 15);

  const { data, error } = await q;
  if (error) return `Erro: ${error.message}`;
  if (!data || (data as any[]).length === 0) return "Sem dados para os filtros aplicados.";
  return formatGenericResult(data as any[], args.dimension ?? "resultado");
}

async function queryRetailProducts(args: any): Promise<string> {
  let q = supabaseAdmin.from("market_brasil_retail" as any).select("*");
  if (args.descricao)    q = (q as any).ilike('"DESCRICAO COMPLETA"', `%${args.descricao}%`);
  if (args.marca)        q = (q as any).ilike('"MARCA"', `%${args.marca}%`);
  if (args.fabricante)   q = (q as any).ilike('"FABRICANTE"', `%${args.fabricante}%`);
  if (args.categoria)    q = (q as any).ilike('"CATEGORIA"', args.categoria);
  if (args.pais_origem)  q = (q as any).ilike('"PAIS ORIGEM"', `%${args.pais_origem}%`);
  if (args.nac_imp)      q = (q as any).eq('"NAC/IMP"', args.nac_imp);
  if (args.tam_garrafa)  q = (q as any).eq('"TAM. EMBALAGEM"', String(args.tam_garrafa));
  const limit = args.limit ?? 20;
  q = (q as any).limit(limit);

  const { data, error } = await q;
  if (error) return `Erro: ${error.message}`;
  if (!data || (data as any[]).length === 0) return "Nenhum produto encontrado.";

  let rows = data as any[];
  if (args.preco_min || args.preco_max) {
    rows = rows.filter((r: any) => {
      const p = parseFloat(String(r["PREÇO MEDIO"] ?? "0").replace(",", "."));
      if (args.preco_min && p < args.preco_min) return false;
      if (args.preco_max && p > args.preco_max) return false;
      return true;
    });
  }

  const lines = rows.map((r: any) =>
    `• ${r["MARCA"] ?? "?"} — ${r["DESCRICAO COMPLETA"] ?? ""} | R$ ${r["PREÇO MEDIO"] ?? "N/A"} | ${r["CATEGORIA"] ?? ""} ${r["PAIS ORIGEM"] ? "| " + r["PAIS ORIGEM"] : ""}`
  );
  return `**Produtos encontrados (${rows.length}):**\n${lines.join("\n")}`;
}

async function queryRetailStats(args: any): Promise<string> {
  const groupBy = args.group_by;
  const colMap: Record<string, string> = {
    categoria: '"CATEGORIA"', tipo: '"TIPO"', pais_origem: '"PAIS ORIGEM"',
    marca: '"MARCA"', fabricante: '"FABRICANTE"', segmento: '"SEGMENTO"', nac_imp: '"NAC/IMP"',
  };
  const col = colMap[groupBy];
  if (!col) return "Dimensão inválida para estatísticas retail.";

  let q = supabaseAdmin.from("market_brasil_retail" as any).select(`${col},"PREÇO MEDIO","QTD ITENS"`);
  if (args.categoria)   q = (q as any).ilike('"CATEGORIA"', args.categoria);
  if (args.pais_origem) q = (q as any).ilike('"PAIS ORIGEM"', `%${args.pais_origem}%`);
  if (args.nac_imp)     q = (q as any).eq('"NAC/IMP"', args.nac_imp);
  q = (q as any).limit(1000);

  const { data, error } = await q;
  if (error) return `Erro: ${error.message}`;
  if (!data || (data as any[]).length === 0) return "Sem dados para os filtros aplicados.";

  // Aggregate by group
  const groups = new Map<string, { precos: number[]; itens: number }>();
  for (const row of data as any[]) {
    const key = String(row[col.replace(/"/g, "")] ?? "Outros");
    if (!groups.has(key)) groups.set(key, { precos: [], itens: 0 });
    const g = groups.get(key)!;
    const p = parseFloat(String(row["PREÇO MEDIO"] ?? "0").replace(",", "."));
    if (!isNaN(p) && p > 0) g.precos.push(p);
    g.itens += parseInt(String(row["QTD ITENS"] ?? "1"), 10) || 1;
  }

  const totalItens = [...groups.values()].reduce((s, g) => s + g.itens, 0);
  const sorted = [...groups.entries()]
    .map(([name, g]) => ({
      name,
      precoMedio: g.precos.length ? g.precos.reduce((a, b) => a + b, 0) / g.precos.length : 0,
      shareVolume: totalItens > 0 ? (g.itens / totalItens * 100) : 0,
    }))
    .sort((a, b) => b.shareVolume - a.shareVolume)
    .slice(0, args.top_n ?? 15);

  const header = `| ${groupBy} | Preço Médio (R$) | Share Volume % |`;
  const sep    = `|---|---|---|`;
  const rows   = sorted.map(r => `| ${r.name} | R$ ${r.precoMedio.toFixed(2)} | ${r.shareVolume.toFixed(1)}% |`);
  return `**Estatísticas por ${groupBy}:**\n${header}\n${sep}\n${rows.join("\n")}`;
}

async function queryGlobalRankings(args: any, filtros: SessionFiltros): Promise<string> {
  const params: Record<string, unknown> = {};
  if (filtros.direcao) params.p_direcao    = filtros.direcao.toUpperCase();
  if (args.ano)        params.p_ano        = args.ano;
  if (args.pais_base)  params.p_pais_base  = args.pais_base;
  if (args.top_n)      params.p_top_n      = args.top_n;

  const { data, error } = await supabaseAdmin.rpc("market_global_pareto", params);
  if (error) return `Erro ao buscar ranking global: ${error.message}`;
  if (!data || (data as any[]).length === 0) return "Sem dados globais para os filtros selecionados.";
  return formatParetoResult(data as any[], "market_global");
}

async function queryGlobalTimeSeries(args: any, filtros: SessionFiltros): Promise<string> {
  const params: Record<string, unknown> = {};
  if (filtros.direcao)    params.p_direcao = filtros.direcao.toUpperCase();
  if (args.entities?.length) params.p_entities = args.entities;
  if (args.top_n)         params.p_top_n   = args.top_n;

  const { data, error } = await supabaseAdmin.rpc("market_global_time_series", params);
  if (error) return `Erro ao buscar série temporal global: ${error.message}`;
  if (!data || (data as any[]).length === 0) return "Sem dados de série temporal global.";

  const rows = data as any[];
  const lines = rows.slice(0, 25).map((r: any) => {
    const entity = r.pais_origem ?? r["País de Origem"] ?? r.entity ?? "?";
    const ano    = r.ano ?? r.ANO ?? "?";
    const share  = r.share_pct != null ? `${Number(r.share_pct).toFixed(1)}%` : "";
    const price  = r.preco_medio_usd != null ? ` | US$ ${Number(r.preco_medio_usd).toFixed(2)}/C9L` : "";
    return `${ano} — ${entity}${share ? `: ${share}` : ""}${price}`;
  });
  return `**Série temporal global:**\n${lines.join("\n")}`;
}

async function queryGlobalLastPeriod(): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("market_global_last_period");
  if (!error && data && (data as any[]).length > 0) {
    const r = (data as any[])[0];
    const min = r.ano_min ?? r.min_ano ?? r.ano_inicio;
    const max = r.ano_max ?? r.max_ano ?? r.ano_fim;
    return `Período disponível na base global: de ${min} a ${max}.`;
  }
  // Fallback: direct query
  const [minR, maxR] = await Promise.all([
    supabaseAdmin.from("market_global" as any).select('"ANO"').order('"ANO"', { ascending: true }).limit(1),
    supabaseAdmin.from("market_global" as any).select('"ANO"').order('"ANO"', { ascending: false }).limit(1),
  ]);
  const minY = (minR.data as any)?.[0]?.ANO;
  const maxY = (maxR.data as any)?.[0]?.ANO;
  return `Período disponível na base global: de ${minY} a ${maxY}.`;
}

async function queryGenericBrasilTool(toolName: string, args: any, tableName: string, filtros: SessionFiltros): Promise<string> {
  // For tools not yet individually implemented, fall back to get_filtered_data style
  if (toolName === "get_cross_dimension_data" || toolName === "search_entity") {
    return await queryFilteredData(tableName, {
      dimension: args.target_dim ?? args.dim,
      filters: args.filter_dim ? [{ dim: args.filter_dim, val: args.filter_val }] : [],
      ano: args.ano,
      mes: args.mes,
      mes_fim: args.mes_fim,
    }, filtros);
  }
  if (toolName === "get_trending" || toolName === "get_yoy_comparison" || toolName === "get_entity_comparison") {
    return `Análise comparativa de ${args.dimension ?? "entidades"} solicitada para ${args.ano_a ?? args.ano_base ?? "período selecionado"} vs ${args.ano_b ?? args.ano_cmp ?? "período de comparação"}. Use os dados do contexto base para complementar.`;
  }
  if (toolName === "get_opportunities") {
    return `Análise de oportunidades premium para ${args.dimension ?? "marcas"} solicitada.`;
  }
  if (toolName === "get_seasonality") {
    return `Análise de sazonalidade para ${args.dimension ?? "entidades"} solicitada.`;
  }
  return `Ferramenta ${toolName} processada.`;
}

// ── Pareto Context Builder ────────────────────────────────────────────────────

async function buildParetoContext(tableName: string, filtros: SessionFiltros): Promise<string> {
  const cacheKey = JSON.stringify({ tableName, produtos: filtros.produtos, periodo: filtros.periodo });
  const cached   = paretoCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) return cached.data;

  try {
    const paretoRpc = PARETO_RPC[tableName];
    if (!paretoRpc) return "";

    const period = buildPeriodFilter(filtros);
    const params: Record<string, unknown> = {};
    // market_brasil_imports uses p_ano_corte; all others use p_ano_inicio
    const anoInitKey = tableName === "market_brasil_imports" ? "p_ano_corte" : "p_ano_inicio";
    if (period.anoMin)  params[anoInitKey]  = period.anoMin;
    if (period.anoMax)  params.p_ano_fim    = period.anoMax;
    if (filtros.produtos?.length) params.p_produtos = filtros.produtos;

    // market_global needs p_direcao sent to the RPC
    if (tableName === "market_global") {
      if (filtros.direcao) params.p_direcao = filtros.direcao.toUpperCase();
      // no p_produtos for global
    }

    // Fire pareto + aggregates in parallel
    const aggRpc = AGGREGATES_RPC[tableName];
    const [paretoRes, aggRes] = await Promise.all([
      supabaseAdmin.rpc(paretoRpc, params),
      aggRpc
        ? supabaseAdmin.rpc(aggRpc, params).catch(() => ({ data: null }))
        : Promise.resolve({ data: null }),
    ]);

    if (paretoRes.error) {
      logger.warn({ rpc: paretoRpc, err: paretoRes.error.message, tableName }, "buildParetoContext: RPC error");
      return "";
    }
    if (!paretoRes.data || (paretoRes.data as any[]).length === 0) return "";

    let result = formatParetoResult(paretoRes.data as any[], tableName);

    // Append real price-average block when available
    if (aggRes.data && (aggRes.data as any[]).length > 0) {
      result += "\n\n" + formatAggregatesBlock(aggRes.data as any[]);
    }

    paretoCache.set(cacheKey, { data: result, exp: Date.now() + 5 * 60 * 1000 });
    return result;
  } catch {
    return "";
  }
}

function formatAggregatesBlock(rows: any[]): string {
  // Expected shape: { tipo/type/descricao, preco_medio_usd, volume_c9l? }
  const lines: string[] = [];
  for (const r of rows.slice(0, 15)) {
    const tipo  = r.tipo ?? r.type ?? r.descricao ?? r.TIPO ?? r.TYPE ?? r.DESCRICAO_NCM ?? null;
    const preco = r.preco_medio_usd != null ? Number(r.preco_medio_usd) : null;
    const vol   = r.volume_c9l != null ? Number(r.volume_c9l) : null;
    if (!tipo || preco == null) continue;
    const volStr = vol != null ? ` | ${vol.toFixed(0)} C9L` : "";
    lines.push(`- ${tipo}: US$ ${preco.toFixed(2)}/C9L${volStr}`);
  }
  if (!lines.length) return "";
  return `**Preços médios por tipo (ponderado por volume):**\n${lines.join("\n")}`;
}

function formatParetoResult(rows: any[], tableName: string): string {
  const paretoCol = PARETO_COLUMNS[tableName];
  if (!paretoCol) return JSON.stringify(rows.slice(0, 15));

  const lines = rows.slice(0, 20).map((r: any, i: number) => {
    const entity  = normalizePaisOrigem(String(r[paretoCol.entityCol] ?? r.entity ?? "?"));
    const share   = typeof r.share_pct === "number" ? `${r.share_pct.toFixed(1)}%` : (r.share ?? "");
    const price   = r.preco_medio_usd ? `US$ ${Number(r.preco_medio_usd).toFixed(2)}/C9L` : "";
    return `${i + 1}. ${entity}${share ? ` — ${share}` : ""}${price ? ` | ${price}` : ""}`;
  });

  return lines.join("\n");
}

function formatGenericResult(rows: any[], dimension: string): string {
  if (!rows.length) return "Sem resultados.";
  const lines = rows.slice(0, 20).map((r: any, i: number) => {
    const keys  = Object.keys(r);
    const main  = r[keys[0]] ?? "?";
    const share = r.share_pct ? `${Number(r.share_pct).toFixed(1)}%` : "";
    return `${i + 1}. ${main}${share ? ` — ${share}` : ""}`;
  });
  return `**${dimension}:**\n${lines.join("\n")}`;
}

// ── Dimension → Column mapping ────────────────────────────────────────────────

function mapDimToColumn(dim: string, tableName: string): string | null {
  const isBrasil = tableName === "market_brasil_imports";
  const MAP: Record<string, string> = {
    marca:       isBrasil ? "MARCA RELATORIO" : "marca_completa",
    tipo:        PRODUCT_COLUMN[tableName] ?? "tipo",
    pais_origem: isBrasil ? "PAIS DE ORIGEM" : "pais_de_origem",
    importador:  "IMPORTADOR",
    exportador:  "Exportador",
    distribuidor:"DISTRIBUIDOR",
    segmento:    "SEGMENTO",
    uva:         "UVA",
    regiao:      "REGIAO",
  };
  return MAP[dim] ?? null;
}

// ── Forced language injection ─────────────────────────────────────────────────

function forcedLangMsg(question: string): OpenAI.Chat.ChatCompletionSystemMessageParam | null {
  if (detectEnglish(question)) {
    return { role: "system", content: "IMPORTANT: The user is writing in English. Respond in English." };
  }
  return null;
}

// ── Session helpers ───────────────────────────────────────────────────────────

async function upsertSession(
  sessionId: string | null,
  userId: string,
  filtros: SessionFiltros,
): Promise<string> {
  if (sessionId) {
    // Verify ownership
    const { data } = await supabaseAdmin
      .from("market_ai_sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      await supabaseAdmin
        .from("market_ai_sessions")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", sessionId);
      return sessionId;
    }
  }
  // Create new session
  const title = buildSessionTitle(filtros, new Date().toISOString());
  const { data: session } = await supabaseAdmin
    .from("market_ai_sessions")
    .insert({ user_id: userId, filtros, title })
    .select("id")
    .single();
  return (session as any).id;
}

async function saveMessages(sessionId: string, userContent: string, assistantContent: string): Promise<void> {
  await supabaseAdmin.from("market_ai_messages").insert([
    { session_id: sessionId, role: "user",      content: userContent },
    { session_id: sessionId, role: "assistant", content: assistantContent },
  ]);
}

async function loadHistory(sessionId: string): Promise<OpenAI.Chat.ChatCompletionMessageParam[]> {
  if (!sessionId) return [];
  const { data } = await supabaseAdmin
    .from("market_ai_messages")
    .select("role, content")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(20);
  return (data ?? []).map((m: any) => ({ role: m.role, content: m.content }));
}

// ── GET /market-ai/filters ────────────────────────────────────────────────────

router.get("/market-ai/filters", async (_req: Request, res: Response): Promise<void> => {
  try {
    const paises = listPaisesComDirecoes();

    // Fetch distinct tipos for all active tables in parallel
    const tables  = Object.keys(DISTINCT_TIPOS_RPC);
    const results = await Promise.allSettled(
      tables.map(t =>
        supabaseAdmin.rpc(DISTINCT_TIPOS_RPC[t], {}).then(({ data }) => ({
          table: t,
          tipos: (data ?? []).map((r: any) => r.tipo ?? r.TYPE ?? r.Tipo ?? r.TIPO ?? r.DESCRICAO_NCM ?? ""),
        }))
      )
    );

    const produtosSet = new Set<string>();
    results.forEach(r => {
      if (r.status === "fulfilled") r.value.tipos.forEach((t: string) => t && produtosSet.add(t));
    });

    const periodos = [
      { value: "1",  label: "Último ano" },
      { value: "3",  label: "Últimos 3 anos" },
      { value: "5",  label: "Últimos 5 anos" },
      { value: "10", label: "Últimos 10 anos" },
    ];

    res.json({ produtos: [...produtosSet].sort(), paises, periodos, produtosFallback: produtosSet.size === 0 });
  } catch (err) {
    logger.error({ err }, "market-ai/filters error");
    res.status(500).json({ error: "Erro ao carregar filtros" });
  }
});

// ── GET /market-ai/products ───────────────────────────────────────────────────

router.get("/market-ai/products", async (req: Request, res: Response): Promise<void> => {
  try {
    const { pais, direcao } = req.query as Record<string, string>;
    const tableName = resolveTable(pais, direcao);
    if (!tableName) { res.json({ produtos: [] }); return; }

    const rpc = DISTINCT_TIPOS_RPC[tableName];
    if (!rpc) { res.json({ produtos: [] }); return; }

    const { data } = await supabaseAdmin.rpc(rpc, {});
    const produtos = (data ?? [])
      .map((r: any) => r.tipo ?? r.TYPE ?? r.Tipo ?? r.TIPO ?? r.DESCRICAO_NCM ?? "")
      .filter(Boolean);

    res.json({ produtos });
  } catch (err) {
    logger.error({ err }, "market-ai/products error");
    res.status(500).json({ error: "Erro ao carregar produtos" });
  }
});

// ── GET /market-ai/credits ────────────────────────────────────────────────────

router.get("/market-ai/credits", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) { res.status(401).json({ error: "Não autorizado" }); return; }

    const credits = await getOrCreateIaCredits(userId);
    res.json(credits);
  } catch (err) {
    logger.error({ err }, "market-ai/credits error");
    res.status(500).json({ error: "Erro ao buscar créditos" });
  }
});

// ── GET /market-ai/sessions ───────────────────────────────────────────────────

router.get("/market-ai/sessions", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) { res.status(401).json({ error: "Não autorizado" }); return; }

    const { data } = await supabaseAdmin
      .from("market_ai_sessions")
      .select("id, filtros, title, created_at, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(50);

    const sessions = (data ?? []).map((s: any) => ({
      ...s,
      title: s.title || buildSessionTitle(s.filtros ?? {}, s.created_at),
    }));

    res.json({ sessions });
  } catch (err) {
    logger.error({ err }, "market-ai/sessions error");
    res.status(500).json({ error: "Erro ao carregar sessões" });
  }
});

// ── GET /market-ai/sessions/:id ───────────────────────────────────────────────

router.get("/market-ai/sessions/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId    = await resolveUserId(req);
    const sessionId = req.params.id;
    if (!userId) { res.status(401).json({ error: "Não autorizado" }); return; }

    const { data: session } = await supabaseAdmin
      .from("market_ai_sessions")
      .select("id, filtros, title, created_at, updated_at")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!session) { res.status(404).json({ error: "Sessão não encontrada" }); return; }

    const { data: messages } = await supabaseAdmin
      .from("market_ai_messages")
      .select("id, role, content, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: true });

    // Extract suggestions from assistant messages
    const processedMessages = (messages ?? []).map((m: any) => ({
      ...m,
      suggestions: m.role === "assistant" ? extractSuggestions(m.content) : [],
    }));

    res.json({ session, messages: processedMessages });
  } catch (err) {
    logger.error({ err }, "market-ai/sessions/:id error");
    res.status(500).json({ error: "Erro ao carregar sessão" });
  }
});

// ── GET /market-ai/anos ───────────────────────────────────────────────────────

router.get("/market-ai/anos", async (req: Request, res: Response): Promise<void> => {
  try {
    const { source, pais_base, direcao } = req.query as Record<string, string>;

    if (source === "global") {
      if (pais_base && direcao) {
        const { data } = await supabaseAdmin.rpc("market_global_anos", {
          p_pais_base: pais_base,
          p_direcao:   direcao,
        });
        res.json({ anos: data ?? [] }); return;
      }
      const { data } = await supabaseAdmin
        .from("market_global" as any)
        .select("ANO")
        .order("ANO", { ascending: false })
        .limit(1);
      const maxAno = (data as any)?.[0]?.ANO;
      res.json({ maxAno }); return;
    }

    // Brasil
    const [minRes, maxRes] = await Promise.all([
      supabaseAdmin.from("market_brasil_imports" as any).select("ANO").order("ANO", { ascending: true }).limit(1),
      supabaseAdmin.from("market_brasil_imports" as any).select("ANO,MÊS").order("ANO", { ascending: false }).limit(1),
    ]);

    const minAno = (minRes.data as any)?.[0]?.ANO;
    const maxRaw = (maxRes.data as any)?.[0];
    const MES_MAP: Record<string, number> = {
      JAN:1, FEV:2, MAR:3, ABR:4, MAI:5, JUN:6,
      JUL:7, AGO:8, SET:9, OUT:10, NOV:11, DEZ:12,
    };
    const mesStr = String(maxRaw?.["MÊS"] ?? "").slice(-3).toUpperCase();
    const maxMes = MES_MAP[mesStr] ?? null;

    res.json({ minAno, maxAno: maxRaw?.ANO, maxMes });
  } catch (err) {
    logger.error({ err }, "market-ai/anos error");
    res.status(500).json({ error: "Erro ao buscar anos" });
  }
});

// ── POST /market-ai/chat ──────────────────────────────────────────────────────

router.post("/market-ai/chat", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) { res.status(401).json({ error: "Não autorizado" }); return; }

    const { session_id, question, filtros } = req.body as {
      session_id?: string;
      question:    string;
      filtros:     SessionFiltros;
    };

    if (!question?.trim()) {
      res.status(400).json({ error: "Pergunta obrigatória" });
      return;
    }

    // ── Guarda 1: saldo de créditos ──────────────────────────────────────────
    const credits = await getOrCreateIaCredits(userId);
    if (credits.credits_remaining <= 0) {
      res.status(402).json({ error: "Sem créditos IA", credits_remaining: 0 });
      return;
    }

    // ── Carregar histórico ───────────────────────────────────────────────────
    const history = session_id ? await loadHistory(session_id) : [];

    // ── Detectar idioma ──────────────────────────────────────────────────────
    const langMsg = forcedLangMsg(question);

    let aiAnswer    = "";
    let usedTools   = false;
    let finalSessionId = session_id ?? null;

    // ════════════════════════════════════════════════════════════════════════
    // MODO IDEAL 360°
    // ════════════════════════════════════════════════════════════════════════
    if (filtros.direcao === "ideal360") {
      // Semantic search on knowledge chunks
      let context = "";
      try {
        const embRes = await openai.embeddings.create({ model: "text-embedding-3-small", input: question });
        const embedding = embRes.data[0].embedding;
        const { data: chunks } = await supabaseAdmin.rpc("search_knowledge_chunks_semantic", {
          query_embedding: embedding,
          match_count:     20,
        });
        if (chunks?.length) {
          context = (chunks as any[]).map((c: any) => c.content).join("\n\n---\n\n").slice(0, 350000);
        }
      } catch {
        // Fallback: load full docs
        const { data: docs } = await supabaseAdmin.from("knowledge_docs" as any).select("title, content").limit(10);
        if (docs?.length) {
          context = (docs as any[]).map((d: any) => `## ${d.title}\n${d.content}`).join("\n\n").slice(0, 350000);
        }
      }

      if (!context) {
        const msg = "Não há documentos indexados no Ideal 360° ainda. Entre em contato com o suporte.";
        finalSessionId = await upsertSession(finalSessionId, userId, filtros);
        await saveMessages(finalSessionId, question, msg);
        res.json({ answer: msg, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
        return;
      }

      const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [
        { role: "system", content: `${systemPrompt360}\n\nCONTEXTO DOS DOCUMENTOS:\n${context}` },
        ...history,
        { role: "user", content: question },
      ];
      if (langMsg) msgs.splice(1, 0, langMsg);

      const completion = await openai.chat.completions.create({
        model:       "gpt-4o-mini",
        messages:    msgs,
        max_tokens:  1200,
        temperature: 0.3,
      });
      aiAnswer  = completion.choices[0].message.content ?? "";
      usedTools = true; // Ideal 360° always charges

      finalSessionId = await upsertSession(finalSessionId, userId, filtros);
      await saveMessages(finalSessionId, question, aiAnswer);
      const { credits_remaining, credits_total } = await consumeIaCredit(userId);
      res.json({ answer: aiAnswer, suggestions: extractSuggestions(aiAnswer), session_id: finalSessionId, credits_remaining, credits_total });
      return;
    }

    // ════════════════════════════════════════════════════════════════════════
    // MODO RETAIL (preco_retail)
    // ════════════════════════════════════════════════════════════════════════
    if (filtros.direcao === "preco_retail") {
      const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [
        { role: "system", content: systemPromptRetail },
        ...history,
        { role: "user", content: question },
      ];
      if (langMsg) msgs.splice(1, 0, langMsg);

      let round = 0;
      const MAX_ROUNDS = 6;

      while (round < MAX_ROUNDS) {
        const completion = await openai.chat.completions.create({
          model:      "gpt-4o-mini",
          messages:   msgs,
          tools:      retailTools,
          tool_choice: round === 0 ? "required" : "auto",
          max_tokens: 2000,
        });

        const choice = completion.choices[0];
        msgs.push(choice.message);

        if (!choice.message.tool_calls?.length) {
          aiAnswer = choice.message.content ?? "";
          break;
        }

        usedTools = true;
        const toolResults = await Promise.all(
          choice.message.tool_calls.map(async tc => {
            const fn = (tc as any).function;
            const result = await dispatchTool(fn.name, JSON.parse(fn.arguments || "{}"), "market_brasil_retail", filtros);
            return { role: "tool" as const, tool_call_id: tc.id, content: result };
          })
        );
        msgs.push(...toolResults);
        round++;
      }

      if (containsAbsoluteNumbers(aiAnswer)) {
        res.json({ answer: "Não consigo divulgar valores absolutos. Por favor, pergunte sobre market share (%) ou preços médios por unidade.", suggestions: [], session_id: session_id ?? null, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
        return;
      }

      finalSessionId = await upsertSession(finalSessionId, userId, filtros);
      await saveMessages(finalSessionId, question, aiAnswer);
      if (usedTools) {
        const { credits_remaining, credits_total } = await consumeIaCredit(userId);
        res.json({ answer: aiAnswer, suggestions: extractSuggestions(aiAnswer), session_id: finalSessionId, credits_remaining, credits_total });
      } else {
        res.json({ answer: aiAnswer, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
      }
      return;
    }

    // ════════════════════════════════════════════════════════════════════════
    // MODO GLOBAL (source === "global")
    // ════════════════════════════════════════════════════════════════════════
    if (filtros.source === "global") {
      const paretoCtx = await buildParetoContext("market_global", filtros).catch(() => "")
        || "Dados globais de mercado de vinhos disponíveis por país de origem.";
      const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [
        { role: "system", content: buildGlobalSystemPrompt(paretoCtx) },
        ...history,
        { role: "user", content: question },
      ];
      if (langMsg) msgs.splice(1, 0, langMsg);

      let round = 0;
      const MAX_ROUNDS = 8;

      while (round < MAX_ROUNDS) {
        const completion = await openai.chat.completions.create({
          model:      "gpt-4o-mini",
          messages:   msgs,
          tools:      globalTools,
          tool_choice:"auto",
          max_tokens: 1400,
        });

        const choice = completion.choices[0];
        msgs.push(choice.message);

        if (!choice.message.tool_calls?.length) {
          aiAnswer = choice.message.content ?? "";
          break;
        }

        usedTools = true;
        const toolResults = await Promise.all(
          choice.message.tool_calls.map(async tc => {
            const fn = (tc as any).function;
            const result = await dispatchTool(fn.name, JSON.parse(fn.arguments || "{}"), "market_global", filtros);
            return { role: "tool" as const, tool_call_id: tc.id, content: result };
          })
        );
        msgs.push(...toolResults);
        round++;
      }

      if (containsAbsoluteNumbers(aiAnswer)) {
        res.json({ answer: "Não consigo divulgar valores absolutos. Por favor, pergunte sobre market share (%) ou preços médios.", suggestions: [], session_id: session_id ?? null, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
        return;
      }

      finalSessionId = await upsertSession(finalSessionId, userId, filtros);
      await saveMessages(finalSessionId, question, aiAnswer);
      if (usedTools) {
        const { credits_remaining, credits_total } = await consumeIaCredit(userId);
        res.json({ answer: aiAnswer, suggestions: extractSuggestions(aiAnswer), session_id: finalSessionId, credits_remaining, credits_total });
      } else {
        res.json({ answer: aiAnswer, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
      }
      return;
    }

    // ════════════════════════════════════════════════════════════════════════
    // MODO BRASIL STANDARD + PAÍSES DEDICADOS
    // ════════════════════════════════════════════════════════════════════════
    if (!filtros.pais || !filtros.direcao) {
      res.status(400).json({ error: "País e direção são obrigatórios" });
      return;
    }

    // Resolve table
    const tableName = resolveTable(filtros.pais, filtros.direcao);
    if (!tableName) {
      const msg = `Não temos dados de mercado para ${filtros.pais} / ${filtros.direcao} no momento.`;
      finalSessionId = await upsertSession(finalSessionId, userId, filtros);
      await saveMessages(finalSessionId, question, msg);
      res.json({ answer: msg, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
      return;
    }

    // Guarda 2: empty state check
    const period = buildPeriodFilter(filtros);
    const productCol = PRODUCT_COLUMN[tableName];
    const periodCol  = PERIOD_COLUMN[tableName];
    let countQ = supabaseAdmin.from(tableName as any).select("*", { count: "exact", head: true });
    if (periodCol && period.anoMin) countQ = (countQ as any).gte(periodCol, period.anoMin);
    if (filtros.produtos?.length && productCol) countQ = (countQ as any).in(productCol, filtros.produtos);
    const { count } = await countQ;
    if (count === 0) {
      // Log missed search
      await supabaseAdmin.from("market_ai_missed_searches").insert({
        user_id:  userId,
        produto:  filtros.produtos?.join(", ") ?? null,
        pais:     filtros.pais,
        direcao:  filtros.direcao,
        periodo:  filtros.periodo ?? null,
      });
      const msg = `Não encontrei dados para ${filtros.produtos?.join(", ") ?? "os produtos selecionados"} em ${filtros.pais} (${filtros.direcao}) no período escolhido. Tente um período maior ou um produto diferente.`;
      finalSessionId = await upsertSession(finalSessionId, userId, filtros);
      await saveMessages(finalSessionId, question, msg);
      res.json({ answer: msg, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
      return;
    }

    // Guarda 3: Pareto context (soft — se falhar a IA ainda responde via ferramentas)
    const paretoCtx = await buildParetoContext(tableName, filtros);

    // Determine mode
    const isDedicatedTable = tableName.startsWith("IMP_") || tableName.startsWith("EXP_");
    const systemPrompt    = isDedicatedTable
      ? buildDedicatedCountrySystemPrompt(filtros, paretoCtx, tableName)
      : buildSystemPrompt(filtros, paretoCtx, tableName);

    const allTools     = buildBrasilTools();
    const aiTools      = isDedicatedTable
      ? allTools.filter(t => DEDICATED_TOOL_NAMES.has((t as any).function.name))
      : allTools;

    // Build messages
    const msgs: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: question },
    ];
    if (langMsg) msgs.splice(1, 0, langMsg);

    // Tool loop (up to 4 rounds)
    let round = 0;
    const MAX_ROUNDS = 4;

    while (round < MAX_ROUNDS) {
      const completion = await openai.chat.completions.create({
        model:       "gpt-4o-mini",
        messages:    msgs,
        tools:       aiTools,
        tool_choice: "auto",
        max_tokens:  1400,
      });

      const choice = completion.choices[0];
      msgs.push(choice.message);

      if (!choice.message.tool_calls?.length) {
        aiAnswer = choice.message.content ?? "";
        break;
      }

      usedTools = true;
      const toolResults = await Promise.all(
        choice.message.tool_calls.map(async tc => {
          const fn = (tc as any).function;
          const result = await dispatchTool(fn.name, JSON.parse(fn.arguments || "{}"), tableName, filtros);
          return { role: "tool" as const, tool_call_id: tc.id, content: result };
        })
      );
      msgs.push(...toolResults);
      round++;
    }

    // Guarda 4: filtro de números absolutos
    if (containsAbsoluteNumbers(aiAnswer)) {
      res.json({ answer: "Não consigo divulgar volumes ou valores absolutos. Por favor, pergunte sobre market share (%) ou preços médios.", suggestions: [], session_id: session_id ?? null, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
      return;
    }

    // Save and respond
    finalSessionId = await upsertSession(finalSessionId, userId, filtros);
    await saveMessages(finalSessionId, question, aiAnswer);

    if (usedTools) {
      const { credits_remaining, credits_total } = await consumeIaCredit(userId);
      res.json({ answer: aiAnswer, suggestions: extractSuggestions(aiAnswer), session_id: finalSessionId, credits_remaining, credits_total });
    } else {
      // Free response (greeting / simple clarification)
      res.json({ answer: aiAnswer, suggestions: [], session_id: finalSessionId, credits_remaining: credits.credits_remaining, credits_total: credits.credits_total });
    }

  } catch (err) {
    logger.error({ err }, "market-ai/chat error");
    res.status(500).json({ error: "Erro interno no chat IA" });
  }
});

export default router;
