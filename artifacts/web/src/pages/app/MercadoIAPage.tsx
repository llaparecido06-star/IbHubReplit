import { useTranslation } from "react-i18next";
import { useMarketAiAccess } from "@/hooks/useMarketAiAccess";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { getCachedSession, bustSessionCache } from "@/lib/supabase";
import { CreditShopModal } from "@/components/CreditShopModal";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";
import { WalletSelector } from "@/components/WalletSelector";
import { useCompanyWallets } from "@/hooks/useCompanyWallets";
import { MarketAiHistoryRow } from "@/components/MarketAiHistoryRow";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

// ── Constants ──────────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BG     = "#f5f4f0";
const WHITE  = "#ffffff";
const BORDER = "#e5e2d9";
const MUTED  = "#8a8a7a";
const TEXT   = "#1a1a14";

function CompanyWalletBlockedNotice({
  message,
  retrying,
  onRetry,
  onUsePersonal,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
  onUsePersonal: () => void;
}) {
  return (
    <div role="alert" data-testid="status-company-wallet-blocked" style={{ backgroundColor: "#fef2f2", color: "#991b1b", padding: "12px 14px", borderRadius: 10, border: "1px solid #fca5a5", marginBottom: 10 }}>
      <div style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 10 }}><Icon name="alert" size={16} style={{ marginRight: 6 }} />{message}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" data-testid="button-retry-company-wallet" onClick={onRetry} disabled={retrying} style={{ padding: "7px 12px", borderRadius: 7, border: "1px solid #b91c1c", backgroundColor: WHITE, color: "#991b1b", fontWeight: 700, fontSize: 12, cursor: retrying ? "default" : "pointer", opacity: retrying ? 0.65 : 1 }}>
          {retrying ? "Validando…" : "Tentar novamente"}
        </button>
        <button type="button" data-testid="button-use-personal-wallet" onClick={onUsePersonal} style={{ padding: "7px 12px", borderRadius: 7, border: "1px solid #b91c1c", backgroundColor: "#991b1b", color: WHITE, fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
          Usar minha carteira pessoal
        </button>
      </div>
    </div>
  );
}

function useWindowWidth() {
  const [w, setW] = useState(window.innerWidth);
  useEffect(() => {
    const h = () => setW(window.innerWidth);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return w;
}

// ── Static base-de-dados definitions ──────────────────────────────────────────
interface BaseOption {
  key: string; code: string; label: string; description: string; isGlobe?: boolean;
}
const BASES: BaseOption[] = [
  { key: "Brasil",          code: "BR", label: "Brasil",           description: "Informações de importação, exportação, preço retail e mercado brasileiro (Ideal.BI)" },
  { key: "Global",          code: "🌍", label: "Global",            description: "Comércio de vinhos de 63 países (Europa, Américas, Ásia)", isGlobe: true },
  { key: "Argentina",       code: "AR", label: "Argentina",         description: "Exportações argentinas de vinho" },
  { key: "Chile",           code: "CL", label: "Chile",             description: "Exportações chilenas de vinho" },
  { key: "Colômbia",        code: "CO", label: "Colômbia",          description: "Importações de vinho na Colômbia" },
  { key: "Equador",         code: "EC", label: "Equador",           description: "Importações de vinho no Equador" },
  { key: "México",          code: "MX", label: "México",            description: "Importações de vinho no México" },
  { key: "Panamá",          code: "PA", label: "Panamá",            description: "Importações de vinho no Panamá" },
  { key: "Peru",            code: "PE", label: "Peru",              description: "Importações de vinho no Peru" },
  { key: "Rep. Dominicana", code: "DO", label: "Rep. Dominicana",   description: "Importações de vinho na Rep. Dominicana" },
  { key: "Uruguai",         code: "UY", label: "Uruguai",           description: "Exportações uruguaias de vinho" },
];

interface DirOption { key: string; label: string; icon: string; }

interface MarketBaseContent {
  titleKey: string;
  descriptionKey: string;
  icon: string;
}

const DIR_META: Record<string, { label: string; icon: string }> = {
  importacao: { label: "Importação",   icon: "↓" },
  exportacao: { label: "Exportação",   icon: "↑" },
  ideal360:   { label: "Ideal 360°",   icon: "🎯" },
  retail:     { label: "Preço Retail", icon: "🏷️" },
};

function getDirections(apiDirecoes?: string[]): DirOption[] {
  if (apiDirecoes?.length) {
    return apiDirecoes.map(d => ({
      key: d,
      label: DIR_META[d]?.label ?? d,
      icon:  DIR_META[d]?.icon  ?? "•",
    }));
  }
  // fallback while API loads
  return [
    { key: "importacao", label: "Importação", icon: "↓" },
    { key: "exportacao", label: "Exportação", icon: "↑" },
  ];
}

function getMarketBaseContent(country: string, direction: string): MarketBaseContent {
  if (country === "Brasil") {
    const brazilOptions: Record<string, MarketBaseContent> = {
      ideal360: {
        titleKey: "market_ai_option_brasil_ideal360_title",
        descriptionKey: "market_ai_option_brasil_ideal360_description",
        icon: "🧭",
      },
      importacao: {
        titleKey: "market_ai_option_brasil_importacao_title",
        descriptionKey: "market_ai_option_brasil_importacao_description",
        icon: "↓",
      },
      exportacao: {
        titleKey: "market_ai_export",
        descriptionKey: "market_ai_option_brasil_exportacao_description",
        icon: "↑",
      },
      retail: {
        titleKey: "market_ai_option_brasil_retail_title",
        descriptionKey: "market_ai_option_brasil_retail_description",
        icon: "🛍️",
      },
    };
    return brazilOptions[direction] ?? {
      titleKey: "market_ai_export",
      descriptionKey: "market_ai_option_generic_exportacao_description",
      icon: "↑",
    };
  }

  if (country === "Global") {
    return direction === "importacao"
      ? { titleKey: "market_ai_import", descriptionKey: "market_ai_option_global_importacao_description", icon: "↓" }
      : { titleKey: "market_ai_export", descriptionKey: "market_ai_option_global_exportacao_description", icon: "↑" };
  }

  if (["Argentina", "Chile", "Uruguai"].includes(country) && direction === "exportacao") {
    return { titleKey: "market_ai_export", descriptionKey: "market_ai_option_cone_sul_exportacao_description", icon: "↑" };
  }

  if (["Colômbia", "Equador", "México", "Panamá", "Peru", "Rep. Dominicana"].includes(country) && direction === "importacao") {
    return { titleKey: "market_ai_import", descriptionKey: "market_ai_option_latam_importacao_description", icon: "↓" };
  }

  if (direction === "retail") {
    return { titleKey: "market_ai_option_brasil_retail_title", descriptionKey: "market_ai_option_generic_retail_description", icon: "🛍️" };
  }
  if (direction === "ideal360") {
    return { titleKey: "market_ai_option_brasil_ideal360_title", descriptionKey: "market_ai_option_generic_ideal360_description", icon: "🧭" };
  }
  if (direction === "importacao") {
    return { titleKey: "market_ai_import", descriptionKey: "market_ai_option_generic_importacao_description", icon: "↓" };
  }
  return { titleKey: "market_ai_export", descriptionKey: "market_ai_option_generic_exportacao_description", icon: "↑" };
}

// ── Types ──────────────────────────────────────────────────────────────────────
interface Filtros { pais: string; direcao: string; periodo: string; produtos: string[]; source?: "global" | "brasil"; }
interface BuilderOption {
  label: string;
  description: string;
}
interface BuilderConfig {
  title: string;
  description: string;
  categories: BuilderOption[];
  analyses: BuilderOption[];
  periods: BuilderOption[];
  metrics: BuilderOption[];
  filterPlaceholder: string;
  limitations?: string;
}

const option = (label: string, description: string): BuilderOption => ({ label, description });
const TRADE_PERIODS = [
  option("Últimos 12 meses", "Janela móvel até o último mês disponível na base."),
  option("Ano atual (YTD)", "Do início do ano até o último mês disponível."),
  option("Ano anterior fechado", "Os 12 meses completos do último ano encerrado."),
  option("Últimos 3 anos", "Comparação da evolução anual dos três anos mais recentes."),
];
const TRADE_METRICS = [
  option("Volume C9L", "Participação e ranking por caixas equivalentes de 9 litros."),
  option("Valor FOB", "Participação e ranking pelo valor aduaneiro FOB em dólares."),
  option("Preço médio US$/C9L", "Valor médio por caixa equivalente de 9 litros."),
];
const IMPORT_CATEGORIES = [
  option("Total do mercado", "Todas as categorias disponíveis nesta base."),
  option("Vinhos", "Vinhos tranquilos classificados na categoria VINHOS."),
  option("Espumantes", "Espumantes, exceto quando classificados como Champagne."),
  option("Champagne", "Categoria aduaneira CHAMPANHA; não aplica região automaticamente."),
];

function getBuilderConfig(pais: string, direcao: string): BuilderConfig {
  if (pais === "Brasil" && direcao === "importacao") {
    return {
      title: "Brasil / Importação",
      description: "Importações brasileiras embarque a embarque, com origem, produtor, provável distribuidor, rótulo, uva, tipo, região, DOC e faixa de preço.",
      categories: IMPORT_CATEGORIES,
      analyses: [
        option("Ranking de Marcas/Rótulos", "Identifica os rótulos líderes por valor ou volume."),
        option("Ranking de Produtores", "Compara produtores presentes nas importações brasileiras."),
        option("Ranking de Importadores", "Compara prováveis distribuidores/importadores."),
        option("Comparativo de Países de Origem", "Compara origens e seus respectivos market shares."),
        option("Comparativo de Tipos de Vinho", "Compara tipos, uvas, regiões, DOCs ou espumantes."),
        option("Segmentação de Preço", "Mostra a distribuição por faixas de preço FOB/C9L."),
        option("Evolução do Mercado", "Acompanha valor, volume e preço médio ao longo do tempo."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: origem Chile, vinho tinto, uva Malbec, região Rioja, produtor específico...",
    };
  }

  if (pais === "Brasil" && direcao === "exportacao") {
    return {
      title: "Brasil / Exportação",
      description: "Exportações brasileiras por destino, tipo, estado, porto e segmentação de preço.",
      categories: [
        option("Total exportado", "Todos os tipos de vinho disponíveis."),
        option("Vinhos", "Recorta os tipos classificados como vinho."),
        option("Espumantes", "Recorta os tipos classificados como espumante."),
      ],
      analyses: [
        option("Ranking de Países de Destino", "Compara os mercados que mais recebem vinho brasileiro."),
        option("Comparativo de Tipos", "Compara os tipos de vinho exportados."),
        option("Ranking de Estados de Origem", "Compara os estados brasileiros de origem."),
        option("Segmentação de Preço", "Distribui as exportações por faixa de preço."),
        option("Evolução das Exportações", "Acompanha o desempenho exportador ao longo do tempo."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: destino Paraguai, estado Rio Grande do Sul, tipo espumante...",
      limitations: "Esta base não contém nomes de exportadores, importadores, marcas ou rótulos.",
    };
  }

  if (pais === "Brasil" && direcao === "retail") {
    return {
      title: "Brasil / Preço Retail",
      description: "Preços e presença de produtos no varejo brasileiro, com marca, fabricante, categoria, origem, tamanho e segmento.",
      categories: [
        option("Total do varejo", "Todos os produtos disponíveis no levantamento."),
        option("Vinhos", "Vinhos de mesa e vinhos finos."),
        option("Espumantes", "Espumantes presentes no varejo."),
        option("Importados", "Produtos classificados como importados."),
        option("Nacionais", "Produtos classificados como nacionais."),
      ],
      analyses: [
        option("Ranking de Marcas", "Compara presença e preço médio das marcas."),
        option("Ranking de Fabricantes", "Compara fabricantes presentes no varejo."),
        option("Ranking de Rótulos/SKUs", "Compara produtos e códigos EAN."),
        option("Comparativo de Países de Origem", "Compara preços e presença por origem."),
        option("Segmentação de Preço", "Distribui produtos pelas faixas de preço retail."),
        option("Comparativo de Tipos", "Compara categorias, tipos e tamanhos de garrafa."),
      ],
      periods: [
        option("Período disponível", "Usa a cobertura disponível para a categoria selecionada."),
        option("Últimos 12 meses", "Disponível para espumantes."),
        option("Últimos 24 meses", "Disponível para as demais categorias."),
      ],
      metrics: [
        option("Preço médio retail R$", "Preço médio ao consumidor em reais."),
        option("Presença no varejo", "Quantidade relativa de produtos/SKUs encontrados."),
      ],
      filterPlaceholder: "Ex.: marca Casillero del Diablo, origem Argentina, garrafa 750 ml, vinho fino...",
      limitations: "Esta base não contém FOB, C9L nem volume de vendas.",
    };
  }

  if (pais === "Brasil" && direcao === "ideal360") {
    return {
      title: "Brasil / IdealBI 360°",
      description: "Pesquisa qualitativa nos relatórios proprietários disponíveis, com tendências, shopper, categorias e destaques de mercado.",
      categories: [
        option("Mercado brasileiro", "Visão geral do mercado brasileiro de vinhos."),
        option("Categorias de produto", "Recorte por categorias analisadas nos relatórios."),
        option("Perfil do shopper", "Comportamento e perfil do consumidor."),
        option("Tendências e oportunidades", "Sinais, mudanças e oportunidades identificadas."),
      ],
      analyses: [
        option("Resumo do Mercado", "Sintetiza os principais dados e conclusões disponíveis."),
        option("Principais Destaques", "Lista os achados mais relevantes dos relatórios."),
        option("Perfil do Shopper", "Detalha perfis, hábitos e comportamentos."),
        option("Tendências", "Identifica movimentos e oportunidades apontados."),
        option("Comparativo entre Relatórios", "Compara evidências entre períodos disponíveis."),
      ],
      periods: [
        option("Relatório mais recente", "Prioriza o documento mais novo disponível."),
        option("Todos os relatórios", "Pesquisa o conjunto completo de documentos indexados."),
        option("Ano específico", "Informe o ano desejado no filtro adicional."),
      ],
      metrics: [
        option("Indicadores citados", "Inclui os indicadores encontrados nos relatórios."),
        option("Evidências e conclusões", "Inclui evidências textuais e conclusões documentadas."),
      ],
      filterPlaceholder: "Ex.: shopper de vinhos brancos, relatório de 2025, oportunidades para espumantes...",
      limitations: "Base documental: as opções dependem do conteúdo dos relatórios e não de colunas estruturadas.",
    };
  }

  if (pais === "Global") {
    return {
      title: `Global / ${direcao === "exportacao" ? "Exportação" : "Importação"}`,
      description: "Comércio global de vinhos em 63 países, com país-base, origem/destino e categorias HTS.",
      categories: [
        option("Total do mercado", "Todas as categorias HTS de vinho disponíveis."),
        option("Vinhos", "Categorias HTS de vinhos tranquilos."),
        option("Espumantes", "Categorias HTS de espumantes."),
        option("Categoria HTS específica", "Informe o código ou a descrição no filtro adicional."),
      ],
      analyses: [
        option("Ranking de Países-base", `Compara os países que mais ${direcao === "exportacao" ? "exportam" : "importam"} vinho.`),
        option(`Ranking de Países de ${direcao === "exportacao" ? "Destino" : "Origem"}`, "Compara os parceiros comerciais do recorte selecionado."),
        option("Comparativo de Categorias HTS", "Compara categorias ou códigos aduaneiros."),
        option("Evolução do Mercado Global", "Acompanha valor, volume e preço médio no tempo."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: país-base Canadá, origem França, código HTS específico...",
      limitations: "Esta base não contém marca, uva, região, produtor ou importador.",
    };
  }

  const isExport = direcao === "exportacao";
  const hasBrand = pais === "Chile" || pais === "Equador" || pais === "Peru";
  const hasGrape = pais === "Chile";
  const isMexico = pais === "México";
  return {
    title: `${pais} / ${isExport ? "Exportação" : "Importação"}`,
    description: isExport
      ? `Exportações de vinho de ${pais}, embarque a embarque, com destino, tipo e segmentação de preço.`
      : `Importações de vinho de ${pais}, embarque a embarque, com importador, fornecedor, origem, tipo e segmentação.`,
    categories: [
      option("Total do mercado", "Todos os tipos disponíveis na base."),
      option("Vinhos", "Produtos classificados como vinho."),
      option("Espumantes", "Produtos classificados como espumante, quando disponíveis."),
    ],
    analyses: [
      ...(isExport
        ? [
            option("Ranking de Exportadores", "Compara as empresas exportadoras identificadas na base."),
            option("Ranking de Países de Destino", "Compara os mercados de destino."),
          ]
        : [
            option("Ranking de Importadores", "Compara as empresas importadoras identificadas na base."),
            option("Ranking de Fornecedores", "Compara os fornecedores internacionais."),
            option("Comparativo de Países de Origem", "Compara as origens dos produtos importados."),
          ]),
      ...(hasBrand ? [option("Ranking de Marcas", "Compara as marcas identificadas nesta base.")] : []),
      ...(hasGrape ? [option("Comparativo de Uvas", "Compara as variedades de uva identificadas.")] : []),
      option("Comparativo de Tipos", "Compara os tipos de vinho disponíveis."),
      option("Segmentação de Preço", "Distribui o mercado por faixa de preço."),
      option("Evolução do Mercado", "Acompanha valor, volume e preço médio ao longo do tempo."),
    ],
    periods: TRADE_PERIODS,
    metrics: [
      option("Volume C9L", "Participação e ranking por caixas equivalentes de 9 litros."),
      option(isMexico ? "Valor CIF" : "Valor FOB", isMexico ? "Valor aduaneiro CIF em dólares." : "Valor aduaneiro FOB em dólares."),
      option("Preço médio US$/C9L", `Calculado por ${isMexico ? "CIF" : "FOB"} dividido por C9L.`),
    ],
    filterPlaceholder: isExport
      ? "Ex.: destino Estados Unidos, tipo tinto, exportador específico..."
      : "Ex.: origem Chile, importador específico, fornecedor ou tipo de vinho...",
    limitations: !hasBrand ? "Esta base não oferece ranking confiável de marcas ou rótulos." : undefined,
  };
}
interface GeographyClarification {
  kind: "geography_dimension";
  place: string;
  options: Array<"regiao" | "doc">;
}
interface ChatMessage {
  retailConfirmation?: { turn_id: string; plan_hash: string };
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestions: string[];
  clarification?: GeographyClarification;
  pendingConfirmation?: boolean;
}
interface Session { id: string; title: string; updated_at: string; }
interface AdminRecentSession extends Session {
  user_id: string;
  user_name: string;
  user_email?: string | null;
  active_plan?: string | null;
  credits_spent?: number | null;
  credits_spent_source?: "session_usage_log" | "legacy_receipts_only" | "untracked";
  credits_remaining?: number | null;
  credits_total?: number | null;
  pais: string;
  direcao: string;
}
type AdminAudience = "all" | "clients" | "admins";
interface AdminAuditMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  suggestions?: string[];
  paid_turn_id?: string | null;
}

interface PaidTurnVerification {
  status: "verified" | "integrity_error" | "legacy_missing_evidence" | "legacy_incomplete"
    | "legacy_ambiguous_answer" | "legacy_text_match_only";
  assistant_message_id: string | null;
  usage_log_id: string | null;
  linked_debits: number;
  exact_answer_matches: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
const apiBase = () =>
  (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return "Agora";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function formatAuditDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Data indisponível";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function formatPlanLabel(plan?: string | null): string {
  const labels: Record<string, string> = {
    gratuito: "Gratuito",
    free: "Gratuito",
    basico: "Básico",
    profissional: "Profissional",
    premium: "Premium",
    empresa: "Empresas",
    empresas: "Empresas",
    business: "Business",
    executivo: "Executivo",
    exclusive: "Exclusive",
  };
  const normalized = String(plan ?? "").trim().toLowerCase();
  return labels[normalized] ?? (plan || "Não informado");
}

function parseSuggestions(text: string): string[] {
  const lines = text.split("\n");
  const sug: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)|^\s*💡\s*$/i.test(line)) { inBlock = true; continue; }
    if (inBlock) {
      if (!line.trim()) continue; // linhas em branco entre itens não encerram o bloco
      const m = line.match(/^[\s•\-\*\d.]+(.+)/);
      if (m) sug.push(m[1].trim().replace(/^\[|\]$/g, "").trim());
      else inBlock = false; // texto normal → bloco acabou
    }
  }
  return sug.slice(0, 4);
}

// Remove o bloco "💡 Explore também: ..." do texto — as sugestões já aparecem
// como botões, não precisamos duplicar em texto.
function stripSuggestionBlock(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)/i.test(line)) { inBlock = true; continue; }
    if (inBlock) {
      if (/^[\s•\-\*\d.]+\S/.test(line)) continue;   // bullet da sugestão
      if (!line.trim()) continue;                     // linha vazia dentro do bloco
      inBlock = false;                                // texto normal → bloco acabou
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

const DATA_READING_BLOCK_RE = /\n{2,}---\n\*\*(Leitura dos dados|Data reading|Lectura de datos|Lecture des données|Lettura dei dati)\*\*\n([\s\S]+)$/iu;

function dataReadingFootnote(heading: string): string {
  const key = heading.toLowerCase();
  if (key.startsWith("data")) return "Interpretation based solely on the numbers shown above.";
  if (key.startsWith("lectura")) return "Interpretación basada únicamente en los datos mostrados arriba.";
  if (key.startsWith("lecture")) return "Interprétation fondée uniquement sur les chiffres affichés ci-dessus.";
  if (key.startsWith("lettura")) return "Interpretazione basata esclusivamente sui numeri mostrati sopra.";
  return "Interpretação baseada somente nos números exibidos acima.";
}

function splitDataReadingBlock(text: string): {
  mainText: string;
  reading: { heading: string; text: string; footnote: string } | null;
} {
  const match = DATA_READING_BLOCK_RE.exec(text);
  if (!match || match.index < 0) return { mainText: text, reading: null };
  const mainText = text.slice(0, match.index).trimEnd();
  const heading = match[1].trim();
  const readingText = match[2].trim();
  if (!readingText) return { mainText, reading: null };
  return {
    mainText,
    reading: { heading, text: readingText, footnote: dataReadingFootnote(heading) },
  };
}

function hasBrazilImportScopeSummary(text: string): boolean {
  return /entendimento validado|validated understanding|comprensi[oó]n validada|vou consultar .+ na base brasil importa[cç][aã]o|consulta(?:\s+a\s+realizar)?\s*\*\*?\s*[-—:]|query to run|search scope|per[ií]odo\s*=|period\s*=|dimens[oõ]es?\s*:|dimensions?\s*:/i.test(text);
}

function isBrazilImportConfirmation(
  pending: boolean,
  answer: string,
  filtros: Filtros | null,
): boolean {
  return pending
    && filtros?.pais === "Brasil"
    && (filtros.direcao === "importacao" || filtros.direcao === "retail")
    && (hasBrazilImportScopeSummary(answer)
      || (filtros.direcao === "retail" && /entendimiento validado|comprensione validata|interprétation validée/i.test(answer)));
}

function confirmationCommand(suggestions: string[], action: "confirm" | "change" | "cancel", _language = "pt"): string {
  const matches = action === "confirm"
    ? suggestions.find(s => /confirm/i.test(s) && /1\s*(?:cr[eé]dito|credit)/i.test(s))
    : action === "change"
      ? suggestions.find(s => /alterar|mudar|change|cambiar|modificar/i.test(s) && /pesquisa|consulta|search|query|b[uú]squeda/i.test(s))
      : suggestions.find(s => /cancelar|cancel|annul/i.test(s));
  if (matches) return matches;
  // The displayed buttons are translated; the server command must remain stable
  // when suggestions are unavailable after restoring a pending receipt.
  return action === "confirm" ? "Confirmar e consultar" : action === "change" ? "Alterar pesquisa" : "Cancelar";
}

function confirmationLabels(language: string) {
  if (language.toLowerCase().startsWith("fr")) {
    return { receipt: "Résumé de la recherche", note: "Aucun crédit débité.", confirm: "Confirmer et consulter (1 crédit)", change: "Modifier la recherche", cancel: "Annuler" };
  }
  if (language.toLowerCase().startsWith("it")) {
    return { receipt: "Riepilogo della ricerca", note: "Nessun credito addebitato.", confirm: "Conferma e consulta (1 credito)", change: "Modifica ricerca", cancel: "Annulla" };
  }
  if (language.toLowerCase().startsWith("es")) {
    return { receipt: "Resumen de la consulta", note: "No se descontaron créditos.", confirm: "Confirmar y consultar (1 crédito)", change: "Cambiar búsqueda", cancel: "Cancelar" };
  }
  if (language.toLowerCase().startsWith("en")) {
    return { receipt: "Search receipt", note: "No credits have been deducted.", confirm: "Confirm and consult (1 credit)", change: "Change search", cancel: "Cancel" };
  }
  return { receipt: "Recibo da pesquisa", note: "Nenhum crédito descontado até a confirmação.", confirm: "Confirmar e consultar (1 crédito)", change: "Alterar pesquisa", cancel: "Cancelar" };
}

function renderMarkdown(text: string): React.ReactNode {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (!tableRows.length) return;
    nodes.push(
      <div key={`tbl-${nodes.length}`} style={{ overflowX: "auto", margin: "10px 0", borderRadius: 8, border: `1px solid ${BORDER}` }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
          <tbody>
            {tableRows.map((row, ri) => (
              <tr key={ri} style={{ borderBottom: ri < tableRows.length - 1 ? `1px solid ${BORDER}` : "none", backgroundColor: ri % 2 === 0 ? WHITE : "#fafaf7" }}>
                {row.map((cell, ci) => (
                  <td key={ci} style={{ padding: "8px 12px", color: ri === 0 ? NAVY : "#374151", fontWeight: ri === 0 ? 700 : 400 }}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("|")) {
      const cells = line.split("|").slice(1, -1).map(c => c.trim());
      if (!cells.every(c => /^[-:]+$/.test(c))) tableRows.push(cells);
      continue;
    } else { flushTable(); }
    if (!line.trim()) { nodes.push(<div key={i} style={{ height: 6 }} />); continue; }
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    nodes.push(
      <p key={i} style={{ margin: "2px 0", color: "#374151", fontSize: 14, lineHeight: 1.65 }}>
        {parts.map((p, j) => p.startsWith("**") && p.endsWith("**") ? <strong key={j} style={{ color: NAVY }}>{p.slice(2, -2)}</strong> : p)}
      </p>
    );
  }
  flushTable();
  return <div>{nodes}</div>;
}

// ── Step Bar ───────────────────────────────────────────────────────────────────
function StepBar({ step, labels }: { step: number; labels: [string, string] }) {
  return (
    <div style={{ display: "flex", alignItems: "center", marginBottom: 28 }}>
      {labels.map((label, i) => {
        const done = i < step, active = i === step, future = i > step;
        return (
          <React.Fragment key={i}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
              <div style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: done ? GOLD : active ? NAVY : "#e5e2d9", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: active ? `0 0 0 3px ${GOLD}40` : "none" }}>
                {done
                  ? <span style={{ fontSize: 15, color: WHITE }}>✓</span>
                  : <span style={{ fontSize: 13, fontWeight: 700, color: future ? MUTED : WHITE }}>{i + 1}</span>}
              </div>
              <span style={{ fontSize: 11, fontWeight: active ? 700 : 500, color: active ? NAVY : done ? GOLD : MUTED }}>{label}</span>
            </div>
            {i < 1 && <div style={{ flex: 1, height: 2, backgroundColor: done ? GOLD : "#e5e2d9", margin: "0 6px", marginBottom: 18 }} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function BaseCard({ base, selected, onClick }: { base: BaseOption; selected: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ display: "flex", alignItems: "flex-start", gap: 16, padding: "16px 20px", borderRadius: 12, textAlign: "left", cursor: "pointer", border: selected ? `2px solid ${GOLD}` : `1.5px solid ${BORDER}`, backgroundColor: selected ? `${GOLD}08` : WHITE, boxShadow: selected ? `0 2px 10px ${GOLD}20` : "0 1px 3px rgba(0,0,0,0.04)", width: "100%", transition: "all 0.15s" }}
      onMouseEnter={e => { if (!selected) { e.currentTarget.style.borderColor = `${GOLD}55`; e.currentTarget.style.backgroundColor = `${GOLD}04`; } }}
      onMouseLeave={e => { if (!selected) { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.backgroundColor = WHITE; } }}>
      <div style={{ width: 48, height: 48, borderRadius: 12, flexShrink: 0, backgroundColor: selected ? `${GOLD}18` : "#f0ede6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: base.isGlobe ? 26 : 15, fontWeight: 800, color: selected ? GOLD : NAVY, letterSpacing: -0.5 }}>
        {base.code}
      </div>
      <div>
        <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 3 }}>{base.label}</div>
        <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.55 }}>{base.description}</div>
      </div>
    </button>
  );
}

function MarketBaseCard({
  dir,
  country,
  selected,
  onClick,
}: {
  dir: DirOption;
  country: string;
  selected: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const content = getMarketBaseContent(country, dir.key);

  return (
    <button
      onClick={onClick}
      aria-pressed={selected}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 14,
        padding: "16px",
        borderRadius: 12,
        cursor: "pointer",
        textAlign: "left",
        border: selected ? `2px solid ${GOLD}` : `1.5px solid ${BORDER}`,
        backgroundColor: selected ? `${GOLD}0d` : WHITE,
        boxShadow: selected ? `0 3px 12px ${GOLD}24` : "0 1px 3px rgba(0,0,0,0.04)",
        color: TEXT,
        transition: "all 0.15s",
      }}
      onMouseEnter={e => {
        if (!selected) {
          e.currentTarget.style.borderColor = `${GOLD}70`;
          e.currentTarget.style.backgroundColor = `${GOLD}05`;
        }
      }}
      onMouseLeave={e => {
        if (!selected) {
          e.currentTarget.style.borderColor = BORDER;
          e.currentTarget.style.backgroundColor = WHITE;
        }
      }}
    >
      <span style={{
        width: 38,
        height: 38,
        borderRadius: 10,
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? `${GOLD}24` : "#f2efe8",
        color: selected ? GOLD : NAVY,
        fontSize: content.icon.length > 1 ? 18 : 24,
        fontWeight: 800,
      }}>
        <EmojiIcon emoji={content.icon} size={16} />
      </span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>{t(content.titleKey)}</span>
          {selected && <span aria-label="Selecionado" style={{ color: GOLD, fontWeight: 900, fontSize: 17 }}>✓</span>}
        </span>
        <span style={{ display: "block", fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
          {t(content.descriptionKey, { country })}
        </span>
      </span>
    </button>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
// ── Coming Soon (não-admins até o lançamento oficial) ─────────────────────────
function MercadoComingSoon() {
  const { t } = useTranslation();
  return (
    <AppShell>
      <div style={{ position: "relative", minHeight: "70vh", borderRadius: 16, overflow: "hidden", background: NAVY }}>
        {/* Mock de chat atrás do blur */}
        <div style={{ padding: 28, display: "flex", flexDirection: "column", gap: 14, height: "70vh", filter: "blur(10px)", opacity: 0.7 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: "50%", background: "rgba(201,168,76,0.5)" }} />
            <div style={{ width: 160, height: 16, borderRadius: 8, background: "rgba(255,255,255,0.3)" }} />
          </div>
          {[0.55, 0.75, 0.45, 0.65, 0.6].map((w, i) => (
            <div key={i} style={{
              width: `${w * 100}%`, height: 52, borderRadius: 14,
              background: i % 2 ? "rgba(201,168,76,0.28)" : "rgba(255,255,255,0.16)",
              alignSelf: i % 2 ? "flex-end" : "flex-start",
            }} />
          ))}
          <div style={{ marginTop: "auto", height: 44, borderRadius: 22, background: "rgba(255,255,255,0.2)" }} />
        </div>
        {/* Selo central */}
        <div style={{
          position: "absolute", inset: 0, display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center", textAlign: "center", padding: 32,
          background: "rgba(13,27,42,0.45)",
        }}>
          <div style={{
            width: 84, height: 84, borderRadius: "50%", display: "flex", alignItems: "center",
            justifyContent: "center", border: `1.5px solid ${GOLD}`, background: "rgba(201,168,76,0.12)",
            fontSize: 36, marginBottom: 18,
          }}><Icon name="brain" size={36} /></div>
          <div style={{ color: WHITE, fontSize: 26, fontWeight: 800, marginBottom: 8 }}>{t("market_ai_title")}</div>
          <div style={{
            color: GOLD, fontSize: 13, fontWeight: 800, letterSpacing: 4,
            border: `1px solid ${GOLD}`, borderRadius: 999, padding: "5px 16px", marginBottom: 14,
          }}>EM BREVE</div>
          <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 15, lineHeight: 1.5, maxWidth: 420 }}>
            Inteligência de dados do mercado de vinhos.<br />Estamos preparando o lançamento.
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function MercadoReconnecting({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <AppShell>
      <div style={{ minHeight: "70vh", borderRadius: 16, background: BG, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 32 }}>
        <div style={{ width: 58, height: 58, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", border: `1.5px solid ${GOLD}`, background: `${GOLD}12`, fontSize: 26, marginBottom: 18 }}><Icon name="brain" size={26} /></div>
        <div style={{ color: NAVY, fontSize: 24, fontWeight: 800, marginBottom: 8 }}>{t("market_ai_title")}</div>
        <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.5, maxWidth: 420 }}>
          Reconectando com a IA de Mercado…
          <br />
          Seu acesso continua ativo. A página será liberada automaticamente.
        </div>
        <button
          type="button"
          onClick={onRetry}
          style={{ marginTop: 20, padding: "10px 18px", borderRadius: 9, border: `1px solid ${GOLD}`, background: WHITE, color: NAVY, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
        >
          Tentar novamente
        </button>
      </div>
    </AppShell>
  );
}

function MercadoAIPublicPreview() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();

  const goToAuth = (path: "/login" | "/cadastro") => {
    sessionStorage.setItem("redirect_after_login", "/app/mercado-ia");
    setLocation(path);
  };

  return (
    <div style={{ minHeight: "100vh", background: BG, color: TEXT }}>
      <header style={{
        height: 68,
        padding: "0 clamp(18px, 5vw, 64px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: NAVY,
        boxSizing: "border-box",
      }}>
        <button
          type="button"
          onClick={() => setLocation("/")}
          style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", color: WHITE, cursor: "pointer", padding: 0 }}
        >
          <span style={{ fontSize: 22 }}>🍷</span>
          <span style={{ fontSize: 18, fontWeight: 900, letterSpacing: 0.4 }}>ibhub</span>
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => goToAuth("/login")}
            style={{ padding: "9px 14px", borderRadius: 9, border: "1px solid rgba(255,255,255,0.3)", background: "transparent", color: WHITE, fontWeight: 700, cursor: "pointer" }}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => goToAuth("/cadastro")}
            style={{ padding: "9px 14px", borderRadius: 9, border: "none", background: GOLD, color: NAVY, fontWeight: 800, cursor: "pointer" }}
          >
            Criar conta
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "54px 20px 48px" }}>
        <section style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.15fr) minmax(280px, 0.85fr)",
          gap: 34,
          alignItems: "center",
          marginBottom: 46,
        }}>
          <div>
            <div style={{ color: GOLD, fontSize: 12, fontWeight: 900, letterSpacing: 2.4, textTransform: "uppercase", marginBottom: 14 }}>
              Ideal.BI × ibhub
            </div>
            <h1 style={{ color: NAVY, fontSize: "clamp(32px, 5vw, 54px)", lineHeight: 1.06, margin: "0 0 18px", letterSpacing: -1.5 }}>
              Inteligência para decisões melhores no mercado de vinhos.
            </h1>
            <p style={{ color: "#5c625f", fontSize: 17, lineHeight: 1.65, maxWidth: 600, margin: "0 0 24px" }}>
              Conheça as bases de dados e encontre respostas sobre importação, exportação, varejo e tendências. Para fazer uma consulta, entre ou crie sua conta gratuitamente.
            </p>
            <button
              type="button"
              onClick={() => goToAuth("/cadastro")}
              style={{ padding: "13px 20px", borderRadius: 10, border: "none", background: GOLD, color: NAVY, fontSize: 15, fontWeight: 900, cursor: "pointer", boxShadow: "0 8px 18px rgba(201,168,76,0.22)" }}
            >
              Começar gratuitamente <span aria-hidden>→</span>
            </button>
          </div>

          <div style={{ position: "relative", minHeight: 260, borderRadius: 22, padding: 22, overflow: "hidden", background: NAVY, boxShadow: "0 18px 40px rgba(13,27,42,0.18)" }}>
            <div style={{ position: "absolute", width: 190, height: 190, borderRadius: "50%", right: -50, top: -60, background: "rgba(201,168,76,0.16)" }} />
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
              <div style={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 13, background: "rgba(201,168,76,0.18)", color: GOLD, fontSize: 22 }}>✦</div>
              <div>
                <div style={{ color: WHITE, fontWeight: 900, fontSize: 16 }}>{t("market_ai_title")}</div>
                <div style={{ color: "rgba(255,255,255,0.58)", fontSize: 12, marginTop: 3 }}>Análise especializada do setor</div>
              </div>
            </div>
            <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 11 }}>
              {[
                ["Qual a evolução das importações?", "left"],
                ["Compare os principais mercados", "right"],
                ["Descubra oportunidades", "left"],
              ].map(([label, align], i) => (
                <div key={i} style={{ alignSelf: align === "right" ? "flex-end" : "flex-start", maxWidth: "88%", padding: "11px 13px", borderRadius: align === "right" ? "14px 14px 4px 14px" : "14px 14px 14px 4px", background: align === "right" ? "rgba(201,168,76,0.2)" : "rgba(255,255,255,0.1)", color: align === "right" ? GOLD : "rgba(255,255,255,0.76)", fontSize: 12, lineHeight: 1.4 }}>
                  {label}
                </div>
              ))}
            </div>
            <div style={{ position: "relative", height: 38, marginTop: 24, borderRadius: 20, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.12)" }} />
          </div>
        </section>

        <section>
          <div style={{ marginBottom: 18 }}>
            <h2 style={{ color: NAVY, fontSize: 24, margin: 0 }}>Explore as bases disponíveis</h2>
            <p style={{ color: MUTED, fontSize: 14, margin: "7px 0 0" }}>Escolha um mercado para ver como a IA pode ajudar.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
            {BASES.map(base => (
              <button
                key={base.key}
                type="button"
                onClick={() => goToAuth("/login")}
                style={{ textAlign: "left", minHeight: 130, padding: 16, borderRadius: 14, border: `1px solid ${BORDER}`, background: WHITE, cursor: "pointer", boxShadow: "0 4px 14px rgba(13,27,42,0.04)" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, color: NAVY, fontSize: 15, fontWeight: 900 }}>
                    <span style={{ fontSize: 18 }}>{base.code}</span>{base.label}
                  </span>
                  <span style={{ color: GOLD, fontSize: 13 }}>↗</span>
                </div>
                <div style={{ color: MUTED, fontSize: 12, lineHeight: 1.45 }}>{base.description}</div>
              </button>
            ))}
          </div>
        </section>

        <div style={{ marginTop: 40, padding: "20px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, flexWrap: "wrap", borderRadius: 14, background: WHITE, border: `1px solid ${BORDER}` }}>
          <div>
            <div style={{ color: NAVY, fontWeight: 900, fontSize: 15 }}>Pronto para consultar o mercado?</div>
            <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Sua conta gratuita já inclui acesso inicial à IA.</div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={() => goToAuth("/login")} style={{ padding: "10px 16px", borderRadius: 9, border: `1px solid ${BORDER}`, background: WHITE, color: NAVY, fontWeight: 800, cursor: "pointer" }}>Entrar</button>
            <button type="button" onClick={() => goToAuth("/cadastro")} style={{ padding: "10px 16px", borderRadius: 9, border: "none", background: NAVY, color: WHITE, fontWeight: 800, cursor: "pointer" }}>Criar conta</button>
          </div>
        </div>
      </main>
      <style>{`@media (max-width: 720px) { main > section:first-child { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}

export function MercadoIAPage() {
  const { session, loading: authLoading } = useAuth();
  const { hasAccess, isLoading, isUnavailable, refresh } = useMarketAiAccess();
  if (authLoading || (session && isLoading)) {
    return (
      <AppShell>
        <div style={{ minHeight: "70vh", borderRadius: 16, background: BG, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: WHITE, border: `1px solid ${BORDER}`, borderRadius: 16, padding: "22px 28px", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 8px 24px rgba(13,27,42,0.06)" }}>
            <div style={{ width: 22, height: 22, border: `3px solid ${GOLD}35`, borderTopColor: GOLD, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            <span style={{ color: NAVY, fontSize: 14, fontWeight: 700 }}>Carregando IA de Mercado…</span>
          </div>
        </div>
      </AppShell>
    );
  }
  if (!session) return <MercadoAIPublicPreview />;
  if (isUnavailable) return <MercadoReconnecting onRetry={() => void refresh()} />;
  if (!hasAccess) return <MercadoComingSoon />;
  return <MercadoIAPageInner />;
}

function MercadoIAPageInner() {
  const { t } = useTranslation();
  const api = apiBase();
  const windowWidth = useWindowWidth();
  const isMobile = windowWidth < 768;
  const receiptLabels = confirmationLabels(localStorage.getItem("ibhub_lang") ?? "pt");
  const { profile } = useAuth();
  const isAdmin = !!(profile as any)?.is_admin;

  // Wizard
  const [step, setStep]                   = useState(0);
  const [selectedBase, setSelectedBase]   = useState<BaseOption | null>(null);
  const [selectedDir, setSelectedDir]     = useState("");
  const [apiDirecoes, setApiDirecoes]     = useState<Record<string, string[]>>({});

  // Chat
  const [filtros, setFiltros]     = useState<Filtros | null>(null);
  const [messages, setMessages]   = useState<ChatMessage[]>([]);
  const introSeqRef = useRef(0);
  const [question, setQuestion]   = useState("");
  const [sending, setSending]     = useState(false);
  const confirmationActionRef = useRef(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions]   = useState<Session[]>([]);
  const [credits, setCredits]     = useState<{ remaining: number; total: number } | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<Set<string>>(new Set());
  const [showShop, setShowShop]   = useState(false);
  const [showHistory, setShowHistory] = useState(false); // mobile drawer
  const bottomRef = useRef<HTMLDivElement>(null);

  // Admin
  const [showAdmin, setShowAdmin]   = useState(false);
  const [adminStats, setAdminStats] = useState<any | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminStatsError, setAdminStatsError] = useState<string | null>(null);
  const [adminSessions, setAdminSessions] = useState<AdminRecentSession[]>([]);
  const [adminSessionsTotal, setAdminSessionsTotal] = useState(0);
  const [adminSessionsHasMore, setAdminSessionsHasMore] = useState(false);
  const [adminSessionsLoading, setAdminSessionsLoading] = useState(false);
  const [adminSessionsError, setAdminSessionsError] = useState<string | null>(null);
  const [adminAudience, setAdminAudience] = useState<AdminAudience>("all");
  const [auditSession, setAuditSession] = useState<AdminRecentSession | null>(null);
  const [auditMessages, setAuditMessages] = useState<AdminAuditMessage[]>([]);
  const [auditPaidTurns, setAuditPaidTurns] = useState<Array<{ turn_id: string; verification: PaidTurnVerification }>>([]);
  const [auditLegacyUsageCount, setAuditLegacyUsageCount] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Builder
  const [showBuilder, setShowBuilder] = useState(false);
  const [bStep, setBStep] = useState(0);
  const [bData, setBData] = useState<{category: string; dimension: string; period: string; metrics: string[]; customFilters: string}>({
    category: "",
    dimension: "",
    period: "",
    metrics: [],
    customFilters: "",
  });
  const builderConfig = getBuilderConfig(filtros?.pais ?? "", filtros?.direcao ?? "");

  const { user } = useAuth();
  const { selectedWalletId, refreshWallets, options, setSelectedWalletId, loading: walletsLoading, isBlocked, error: walletError } = useCompanyWallets(user?.id);

  const authedFetch = useCallback(async (url: string, opts?: RequestInit) => {
    const sess = await getCachedSession();
    const headers = new Headers(opts?.headers);
    if (sess?.access_token) {
      headers.set("Authorization", `Bearer ${sess.access_token}`);
    }
    return fetch(url, { ...opts, headers });
  }, []);

  const refreshCredits = useCallback(async () => {
    if (walletsLoading) return;
    if (isBlocked) {
      setCredits(null);
      return;
    }
    try {
      const sess = await getCachedSession();
      const headers: Record<string, string> = {};
      if (sess?.access_token) headers.Authorization = `Bearer ${sess.access_token}`;
      if (selectedWalletId) headers["X-Company-Wallet-Id"] = selectedWalletId;
      const res = await fetch(`${api}/market-ai/credits`, { headers });
      if (!res.ok) throw new Error("Não foi possível atualizar os créditos.");
      const data = await res.json() as { credits_remaining: number; credits_total: number };
      setCredits({ remaining: data.credits_remaining, total: data.credits_total });
    } catch {
      // Preserve the last successful balance when a background refresh fails.
    }
  }, [api, isBlocked, selectedWalletId, walletsLoading]);

  useEffect(() => {
    authedFetch(`${api}/market-ai/filters`)
      .then(r => r.json())
      .then((d: any) => setApiDirecoes(d.paises ?? {}))
      .catch(() => {});
  }, [api, authedFetch]);

  const loadAdminStats = useCallback(async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    setAdminStatsError(null);
    try {
      const res = await authedFetch(`${api}/market-ai/admin/stats`);
      const data = await res.json() as any;
      if (!res.ok) throw new Error(data.error || "Erro ao carregar estatísticas");
      setAdminStats(data);
    } catch (err) {
      setAdminStatsError(err instanceof Error ? err.message : "Erro ao carregar estatísticas");
    } finally {
      setAdminLoading(false);
    }
  }, [api, authedFetch, isAdmin]);

  const loadAdminSessions = useCallback(async (offset = 0) => {
    if (!isAdmin) return;
    setAdminSessionsLoading(true);
    setAdminSessionsError(null);
    try {
      const res = await authedFetch(`${api}/market-ai/admin/sessions?audience=${adminAudience}&offset=${offset}&limit=25`);
      const data = await res.json() as any;
      if (!res.ok) throw new Error(data.error || "Erro ao carregar histórico");
      const loaded = (data.sessions ?? []) as AdminRecentSession[];
      setAdminSessions(current => offset === 0
        ? loaded
        : [...current, ...loaded.filter(session => !current.some(existing => existing.id === session.id))]);
      setAdminSessionsTotal(Number(data.total ?? 0));
      setAdminSessionsHasMore(Boolean(data.has_more));
    } catch (err) {
      setAdminSessionsError(err instanceof Error ? err.message : "Erro ao carregar histórico");
    } finally {
      setAdminSessionsLoading(false);
    }
  }, [api, authedFetch, isAdmin, adminAudience]);

  useEffect(() => {
    if (!showAdmin) return;
    loadAdminStats();
    void loadAdminSessions(0);
  }, [showAdmin, loadAdminStats, loadAdminSessions]);

  const loadAdminSession = useCallback(async (session: AdminRecentSession) => {
    setAuditSession(session);
    setAuditMessages([]);
    setAuditError(null);
    setAuditLoading(true);
    try {
      const res = await authedFetch(`${api}/market-ai/admin/sessions/${session.id}`);
      const data = await res.json() as any;
      if (!res.ok) throw new Error(data.error || "Erro ao carregar histórico");
      setAuditSession(current => current ? {
        ...current,
        ...data.session,
        user_name: data.session?.user_name || current.user_name,
      } : current);
      setAuditMessages((data.messages ?? []).map((message: any) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        created_at: message.created_at,
        paid_turn_id: message.paid_turn_id,
        suggestions: message.suggestions ?? parseSuggestions(message.content),
      })));
      setAuditPaidTurns(data.paid_turns ?? []);
      setAuditLegacyUsageCount(data.credit_usage?.session_only_legacy_count ?? 0);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : "Erro ao carregar histórico");
    } finally {
      setAuditLoading(false);
    }
  }, [api, authedFetch]);

  const closeAuditSession = useCallback(() => {
    setAuditSession(null);
    setAuditMessages([]);
    setAuditPaidTurns([]);
    setAuditLegacyUsageCount(0);
    setAuditError(null);
    setAuditLoading(false);
  }, []);

  useEffect(() => { void refreshCredits(); }, [refreshCredits]);

  const loadSessions = useCallback(() => {
    authedFetch(`${api}/market-ai/sessions`)
      .then(r => r.json())
      .then((d: any) => setSessions(d.sessions ?? []))
      .catch(() => {});
  }, [api, authedFetch]);

  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const sendFeedback = useCallback(async (msg: ChatMessage, allMsgs: ChatMessage[], type: "positive" | "negative" = "negative") => {
    if (feedbackSent.has(msg.id)) return;
    setFeedbackSent(prev => { const s = new Set(prev); s.add(msg.id); return s; });
    const idx = allMsgs.findIndex(m => m.id === msg.id);
    const prevQuestion = idx > 0 ? allMsgs[idx - 1].content : "";
    try {
      await authedFetch(`${api}/market-ai/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, question: prevQuestion, ai_response: msg.content, type }),
      });
    } catch { /* ignore — feedback is best-effort */ }
  }, [feedbackSent, sessionId, api, authedFetch]);

  const sendMessage = useCallback(async (q: string, geographyChoice?: "regiao" | "doc", receipt?: ChatMessage["retailConfirmation"]) => {
    if (!q.trim() || sending || !filtros || isBlocked) return;
    setSending(true);
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: q, suggestions: [] };
    setMessages(p => [...p, userMsg]);
    setQuestion("");
    try {
      const sess = await getCachedSession();
      // Timeout de 120s — sem isso, uma conexão pendurada (ex.: servidor
      // reiniciando) deixa o chat travado no "pensando" para sempre.
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sess?.access_token}`,
      };
      if (selectedWalletId) {
        headers["X-Company-Wallet-Id"] = selectedWalletId;
      }

      const res  = await fetch(`${api}/market-ai/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          session_id: sessionId,
          question: q,
          filtros,
          lang: localStorage.getItem("ibhub_lang") ?? "pt",
          ...(geographyChoice ? { geography_choice: geographyChoice } : {}),
          ...(receipt ?? {}),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      const data = await res.json() as any;
      if (res.status === 402) {
        setMessages(p => [...p, { id: Date.now().toString() + "_ai", role: "assistant", content: "💳 " + t("market_ai_no_credits"), suggestions: [t("market_ai_buy_more")] }]);
        setShowShop(true);
        return;
      }
      if (res.status === 409 && data.code === "COMPANY_WALLET_UNAVAILABLE" && selectedWalletId) {
        await refreshWallets();
        setMessages(p => [...p, { id: Date.now().toString() + "_ai", role: "assistant", content: `⚠️ ${data.error}`, suggestions: [] }]);
        return;
      }
      if (!res.ok && res.status === 401) {
        // Token expirado — bust cache e tenta refreshar
        bustSessionCache();
        setMessages(p => [...p, { id: Date.now().toString() + "_ai", role: "assistant", content: "⚠️ " + t("market_ai_session_expired"), suggestions: [] }]);
        return;
      }
      if (data.error) { setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: `⚠️ ${data.error}`, suggestions: [] }]); return; }
      setSessionId(data.session_id);
      setCredits({ remaining: data.credits_remaining, total: data.credits_total });
      await refreshWallets();
      setMessages(p => [...p, {
        id: Date.now().toString() + "_ai",
        role: "assistant",
        content: data.answer,
        suggestions: data.suggestions?.length ? data.suggestions : parseSuggestions(data.answer),
        clarification: data.clarification?.kind === "geography_dimension" ? data.clarification : undefined,
        pendingConfirmation: isBrazilImportConfirmation(data.pending_confirmation === true, data.answer, filtros),
        retailConfirmation: data.pending_confirmation && filtros.direcao === "retail"
          ? { turn_id: data.turn_id, plan_hash: data.plan_hash } : undefined,
      }]);
      loadSessions();
    } catch {
      setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: "⚠️ Erro de conexão. Tente novamente.", suggestions: [] }]);
    } finally {
      setSending(false);
      confirmationActionRef.current = false;
    }
  }, [sending, filtros, sessionId, api, loadSessions, refreshWallets, selectedWalletId, isBlocked, t]);

  const sendConfirmationAction = (command: string, receipt?: ChatMessage["retailConfirmation"]) => {
    if (sending || confirmationActionRef.current) return;
    confirmationActionRef.current = true;
    void sendMessage(command, undefined, receipt);
  };

  const loadSession = useCallback(async (s: Session) => {
    try {
      const res  = await authedFetch(`${api}/market-ai/sessions/${s.id}`);
      const data = await res.json() as any;
      setFiltros(data.session?.filtros);
      setSessionId(s.id);
      const loadedMessages: ChatMessage[] = (data.messages ?? []).map((m: any) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        suggestions: m.role === "assistant" ? parseSuggestions(m.content) : [],
      }));
      const pendingConfirmation = data.pending_confirmation === true || data.session?.pending_confirmation === true;
      if (pendingConfirmation) {
        const lastAssistant = [...loadedMessages].reverse().find(message => message.role === "assistant");
        if (lastAssistant && isBrazilImportConfirmation(true, lastAssistant.content, data.session?.filtros ?? data.filtros)) {
          lastAssistant.pendingConfirmation = true;
          lastAssistant.retailConfirmation = data.retail_confirmation ?? undefined;
        }
      }
      if (data.pending_geography_clarification?.kind === "geography_dimension") {
        const lastAssistant = [...loadedMessages].reverse().find(message => message.role === "assistant");
        if (lastAssistant) lastAssistant.clarification = data.pending_geography_clarification;
      }
      setMessages(loadedMessages);
      setStep(-1);
      setShowHistory(false);
    } catch { /* ignore */ }
  }, [api, authedFetch]);

  const resetWizard = () => {
    introSeqRef.current++; // descarta intro em voo da base anterior
    setStep(0); setSelectedBase(null); setSelectedDir("");
    setFiltros(null); setMessages([]); setSessionId(null); setShowHistory(false);
  };

  const startChat = (overrideDir?: string) => {
    if (!selectedBase) return;
    const dir = overrideDir ?? selectedDir;
    const source: "global" | "brasil" | undefined = selectedBase.key === "Global" ? "global" : "brasil";
    setFiltros({ pais: selectedBase.key, direcao: dir, periodo: "3", produtos: [], source });
    setStep(-1);
    // Mensagem de boas-vindas: o que a base contém + última atualização.
    // introSeqRef evita que uma resposta atrasada de uma base anterior apareça
    // no chat de outra base (reset/reabertura do wizard durante o fetch).
    const seq = ++introSeqRef.current;
    const appLang = localStorage.getItem("ibhub_lang") ?? "pt";
    const baseQs = source === "global"
      ? "source=global"
      : `pais=${encodeURIComponent(selectedBase.key)}&direcao=${encodeURIComponent(dir)}`;
    const qs = `${baseQs}&lang=${encodeURIComponent(appLang)}`;
    authedFetch(`${api}/market-ai/base-info?${qs}`, { cache: "no-store" })
      .then(r => r.json())
      .then((d: any) => {
        if (d?.intro && seq === introSeqRef.current) setMessages(prev => prev.length === 0
          ? [{ id: "intro", role: "assistant", content: d.intro, suggestions: d.sugestoes ?? [] }]
          : prev);
      })
      .catch(() => { /* o chat funciona sem a intro */ });
  };

  const dirs = selectedBase ? getDirections(apiDirecoes[selectedBase.key]) : [];
  const direcaoLabel: Record<string, string> = { importacao: "Importação", exportacao: "Exportação", ideal360: "Ideal 360°", retail: "Preço Retail" };

  // ── Admin panel overlay ────────────────────────────────────────────────────
  const adminPanel = showAdmin && (
    <div style={{ position: "fixed", inset: 0, zIndex: 600, display: "flex", alignItems: "flex-start", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", padding: "60px 20px 20px", overflowY: "auto" }}>
      <div style={{ backgroundColor: WHITE, borderRadius: 16, width: "100%", maxWidth: 900, boxShadow: "0 8px 40px rgba(0,0,0,0.25)", overflow: "hidden" }}>
        {/* Header */}
        <div style={{ padding: "18px 24px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 18 }}><Icon name="settings" size={18} /></span>
            <span style={{ fontSize: 17, fontWeight: 800, color: NAVY }}>{t("market_ai_title")}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button onClick={() => { loadAdminStats(); void loadAdminSessions(0); }} disabled={adminLoading || adminSessionsLoading} style={{ fontSize: 12, padding: "5px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, background: WHITE, color: MUTED, cursor: "pointer" }}>
              {adminLoading || adminSessionsLoading ? "Carregando…" : "↺ Atualizar"}
            </button>
            <button onClick={() => setShowAdmin(false)} style={{ background: "none", border: "none", fontSize: 20, color: MUTED, cursor: "pointer" }}>✕</button>
          </div>
        </div>
        <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 24 }}>
          {adminLoading && !adminStats && (
            <div style={{ padding: 20, textAlign: "center", color: MUTED }}>Carregando estatísticas…</div>
          )}
          {adminStatsError && (
            <div style={{ padding: "12px 14px", backgroundColor: "#fff8ed", border: "1px solid #f4cf9c", borderRadius: 8, color: "#934b00", fontSize: 13 }}>
              <div>As estatísticas não puderam ser carregadas. O histórico continua disponível abaixo.</div>
              <button type="button" onClick={() => void loadAdminStats()} style={{ marginTop: 8, padding: "6px 10px", border: `1px solid ${GOLD}`, borderRadius: 7, background: WHITE, color: NAVY, fontWeight: 700, cursor: "pointer" }}>Tentar estatísticas novamente</button>
            </div>
          )}
          {adminStats && (
            <>
            {/* Totals */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
              {[
                { label: "Sessões", value: adminStats.totals.sessions },
                { label: "Perguntas", value: adminStats.totals.messages },
                { label: "Usuários", value: adminStats.totals.users },
                { label: "Créditos gastos", value: adminStats.totals.credits_consumed },
              ].map(t => (
                <div key={t.label} style={{ backgroundColor: BG, borderRadius: 12, padding: "14px 16px", border: `1px solid ${BORDER}` }}>
                  <div style={{ fontSize: 22, fontWeight: 900, color: NAVY }}>{t.value}</div>
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{t.label}</div>
                </div>
              ))}
            </div>
            {/* Breakdown: direction + base */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 8 }}>Por direção</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {Object.entries(adminStats.by_direction as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([dir, count]) => (
                    <div key={dir} style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", backgroundColor: BG, borderRadius: 8, fontSize: 13 }}>
                      <span style={{ color: TEXT }}>{direcaoLabel[dir] ?? dir}</span>
                      <span style={{ fontWeight: 700, color: NAVY }}>{count}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 8 }}>Por base</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {Object.entries(adminStats.by_base as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([base, count]) => (
                    <div key={base} style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", backgroundColor: BG, borderRadius: 8, fontSize: 13 }}>
                      <span style={{ color: TEXT }}>{base}</span>
                      <span style={{ fontWeight: 700, color: NAVY }}>{count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {/* Top users */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 8 }}>Top usuários</div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
                      {["Usuário", "Sessões", "Perguntas", "Créditos restantes"].map(h => (
                        <th key={h} style={{ textAlign: "left", padding: "6px 10px", color: MUTED, fontWeight: 700, fontSize: 11, textTransform: "uppercase" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(adminStats.top_users as any[]).map((u: any, i: number) => (
                      <tr key={u.user_id} style={{ borderBottom: `1px solid ${BORDER}`, backgroundColor: i % 2 === 0 ? WHITE : BG }}>
                        <td style={{ padding: "8px 10px", fontWeight: 600, color: TEXT }}>{u.name}</td>
                        <td style={{ padding: "8px 10px", color: NAVY }}>{u.sessions}</td>
                        <td style={{ padding: "8px 10px", color: NAVY }}>{u.messages}</td>
                        <td style={{ padding: "8px 10px", color: u.credits_remaining != null && u.credits_remaining < 20 ? "#e74c3c" : NAVY }}>
                          {u.credits_remaining != null ? `${u.credits_remaining} / ${u.credits_total}` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            </>
          )}
          {/* Complete session history */}
          <div>
              <div style={{ display: "flex", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase", letterSpacing: 0.7 }}>Filtrar histórico</div>
                <div role="group" aria-label="Filtrar histórico por tipo de usuário" style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {([
                    { value: "all", label: "Todos" },
                    { value: "clients", label: "Clientes" },
                    { value: "admins", label: "Admins" },
                  ] as Array<{ value: AdminAudience; label: string }>).map(option => {
                    const active = adminAudience === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAdminAudience(option.value)}
                        style={{
                          padding: "6px 11px",
                          border: `1px solid ${active ? GOLD : BORDER}`,
                          borderRadius: 8,
                          backgroundColor: active ? `${GOLD}18` : WHITE,
                          color: active ? NAVY : MUTED,
                          fontSize: 12,
                          fontWeight: active ? 800 : 600,
                          cursor: "pointer",
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.7 }}>Histórico completo</div>
                <div style={{ fontSize: 11, color: MUTED }}>{adminSessionsTotal} {adminSessionsTotal === 1 ? "sessão" : "sessões"}</div>
              </div>
              {adminSessionsError && (
                <div style={{ padding: "12px 14px", backgroundColor: "#fff5f5", border: "1px solid #f1b7b7", borderRadius: 8, color: "#b42318", fontSize: 13 }}>
                  <div>{adminSessionsError}</div>
                  <button type="button" onClick={() => void loadAdminSessions(0)} style={{ marginTop: 8, padding: "6px 10px", border: `1px solid ${GOLD}`, borderRadius: 7, background: WHITE, color: NAVY, fontWeight: 700, cursor: "pointer" }}>Tentar novamente</button>
                </div>
              )}
              {!adminSessionsError && adminSessionsLoading && adminSessions.length === 0 && (
                <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>Carregando histórico…</div>
              )}
              {!adminSessionsError && !adminSessionsLoading && adminSessions.length === 0 && (
                <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>Nenhuma sessão registrada.</div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {adminSessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void loadAdminSession(s)}
                      aria-label={`Abrir histórico de ${s.user_name}: ${s.title}`}
                      style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", padding: "8px 12px", backgroundColor: BG, border: `1px solid transparent`, borderRadius: 8, fontSize: 13, cursor: "pointer" }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = `${GOLD}70`; e.currentTarget.style.backgroundColor = `${GOLD}08`; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = "transparent"; e.currentTarget.style.backgroundColor = BG; }}
                    >
                      <span style={{ fontWeight: 700, color: GOLD, minWidth: 90, flexShrink: 0 }}>{s.user_name}</span>
                      <span style={{ color: TEXT, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.title}</span>
                      <span style={{ color: MUTED, flexShrink: 0, fontSize: 11 }}>{s.pais} · {direcaoLabel[s.direcao] ?? s.direcao}</span>
                      <span style={{ color: MUTED, flexShrink: 0, fontSize: 11 }}>{timeAgo(s.updated_at)}</span>
                      <span aria-hidden="true" style={{ color: GOLD, fontWeight: 800, flexShrink: 0 }}>→</span>
                    </button>
                ))}
              </div>
              {adminSessionsHasMore && (
                <button
                  type="button"
                  onClick={() => void loadAdminSessions(adminSessions.length)}
                  disabled={adminSessionsLoading}
                  style={{ width: "100%", marginTop: 10, padding: "9px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, background: WHITE, color: NAVY, fontWeight: 700, fontSize: 12, cursor: adminSessionsLoading ? "wait" : "pointer" }}
                >
                  {adminSessionsLoading ? "Carregando…" : "Carregar mais sessões"}
                </button>
              )}
              {!adminSessionsHasMore && adminSessions.length > 0 && (
                <div style={{ marginTop: 10, textAlign: "center", color: MUTED, fontSize: 11 }}>Fim do histórico</div>
              )}
          </div>
        </div>
      </div>
    </div>
  );

  // ── Admin audit viewer ─────────────────────────────────────────────────────
  const auditViewer = auditSession && (
    <div
      role="presentation"
      style={{ position: "fixed", inset: 0, zIndex: 700, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.58)", padding: isMobile ? 12 : 28 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="market-ai-audit-title"
        style={{ backgroundColor: WHITE, borderRadius: 16, width: "100%", maxWidth: 780, maxHeight: "calc(100dvh - 40px)", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 12px 48px rgba(0,0,0,0.3)" }}
      >
        <div style={{ padding: isMobile ? "15px 16px" : "18px 24px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div id="market-ai-audit-title" style={{ fontSize: isMobile ? 16 : 18, fontWeight: 800, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              Histórico da sessão
            </div>
            <div style={{ marginTop: 4, fontSize: 13, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {auditSession.user_name} · {auditSession.title}
            </div>
          </div>
          <button type="button" onClick={closeAuditSession} aria-label="Fechar histórico" style={{ background: "none", border: "none", fontSize: 21, lineHeight: 1, color: MUTED, cursor: "pointer", padding: 2, flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ padding: isMobile ? "12px 16px" : "14px 24px", backgroundColor: BG, borderBottom: `1px solid ${BORDER}`, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(4, minmax(0, 1fr))", gap: "10px 18px" }}>
          {[
            { label: "Usuário", value: auditSession.user_name },
            { label: "E-mail", value: auditSession.user_email || "Não informado" },
            { label: "Plano ativo", value: formatPlanLabel(auditSession.active_plan) },
            { label: "Créditos gastos", value: auditSession.credits_spent == null
              ? "Não rastreado"
              : auditSession.credits_spent_source === "legacy_receipts_only"
                ? `${auditSession.credits_spent} (recibos antigos; sem log vinculado)`
                : String(auditSession.credits_spent) },
            {
              label: "Créditos restantes",
              value: auditSession.credits_remaining == null
                ? "Não informado"
                : auditSession.credits_total == null
                  ? String(auditSession.credits_remaining)
                  : `${auditSession.credits_remaining} de ${auditSession.credits_total}`,
            },
            { label: "Base", value: auditSession.pais || "—" },
            { label: "Direção", value: direcaoLabel[auditSession.direcao] ?? auditSession.direcao ?? "—" },
            { label: "Atualizada", value: formatAuditDate(auditSession.updated_at) },
          ].map(item => (
            <div key={item.label} style={{ minWidth: 0 }}>
              <div style={{ color: MUTED, fontSize: 10, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.55, marginBottom: 2 }}>{item.label}</div>
              <div title={item.value} style={{ color: NAVY, fontSize: 12, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.value}</div>
            </div>
          ))}
        </div>

        <div style={{ flex: 1, minHeight: 180, overflowY: "auto", padding: isMobile ? "16px" : "20px 24px" }}>
          {!auditLoading && !auditError && (auditPaidTurns.length > 0 || auditLegacyUsageCount > 0) && (
            <div style={{ padding: 12, marginBottom: 18, border: `1px solid ${BORDER}`, borderRadius: 10, fontSize: 12, color: NAVY }}>
              <strong>Verificação de respostas pagas</strong>
              {auditPaidTurns.map(turn => {
                const labels: Record<PaidTurnVerification["status"], string> = {
                  verified: "Vínculo verificado: mensagem, débito e recibo",
                  integrity_error: "Inconsistência nos IDs — revisão necessária",
                  legacy_missing_evidence: "Legado: sem débito vinculado nem resposta correspondente — revisão separada, sem ajuste automático",
                  legacy_incomplete: "Legado: evidência incompleta — não atribuir cobrança à mensagem",
                  legacy_ambiguous_answer: "Legado: texto repetido — não é possível identificar qual mensagem foi paga",
                  legacy_text_match_only: "Legado: texto coincide, mas falta ID da mensagem",
                };
                return <div key={turn.turn_id} style={{ marginTop: 8 }}>
                  {labels[turn.verification.status]} · turno {turn.turn_id}
                  {turn.verification.assistant_message_id && ` · mensagem ${turn.verification.assistant_message_id}`}
                  {turn.verification.usage_log_id && ` · débito ${turn.verification.usage_log_id}`}
                </div>;
              })}
              {auditLegacyUsageCount > 0 && <div style={{ marginTop: 8 }}>
                {auditLegacyUsageCount} débito(s) antigo(s) vinculado(s) somente à sessão; não atribuídos a mensagens.
              </div>}
            </div>
          )}
          {auditLoading && (
            <div style={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, color: MUTED, fontSize: 14 }}>
              <div style={{ width: 18, height: 18, border: `2px solid ${GOLD}35`, borderTopColor: GOLD, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
              Carregando histórico…
            </div>
          )}
          {!auditLoading && auditError && (
            <div style={{ minHeight: 160, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, color: "#b42318", fontSize: 14, textAlign: "center" }}>
              <span style={{ fontSize: 25 }}><Icon name="alert" size={25} /></span>
              <span>{auditError}</span>
              <button type="button" onClick={() => void loadAdminSession(auditSession)} style={{ padding: "8px 14px", borderRadius: 8, border: `1px solid ${GOLD}`, background: WHITE, color: NAVY, fontWeight: 700, cursor: "pointer" }}>Tentar novamente</button>
            </div>
          )}
          {!auditLoading && !auditError && auditMessages.length === 0 && (
            <div style={{ minHeight: 160, display: "flex", alignItems: "center", justifyContent: "center", color: MUTED, fontSize: 14 }}>
              Esta sessão ainda não possui mensagens.
            </div>
          )}
          {!auditLoading && !auditError && auditMessages.map(message => (
            <div key={message.id} style={{ display: "flex", flexDirection: "column", alignItems: message.role === "user" ? "flex-end" : "flex-start", marginBottom: 18 }}>
              <div style={{ marginBottom: 4, fontSize: 11, color: MUTED }}>
                {message.role === "user" ? auditSession.user_name : "IA de Mercado"} · {formatAuditDate(message.created_at)}
                {message.paid_turn_id && auditPaidTurns.some(turn =>
                  turn.turn_id === message.paid_turn_id && turn.verification.status === "verified"
                ) && " · Resposta paga verificada"}
              </div>
              {message.role === "user"
                ? <div style={{ maxWidth: "86%", backgroundColor: NAVY, color: WHITE, padding: "10px 14px", borderRadius: "14px 14px 4px 14px", fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{message.content}</div>
                : <div style={{ maxWidth: "92%", backgroundColor: BG, border: `1px solid ${BORDER}`, padding: isMobile ? "12px 13px" : "13px 16px", borderRadius: "4px 14px 14px 14px" }}>{renderMarkdown(message.content)}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // ── Shared: IA side panel (desktop only) ──────────────────────────────────
  const iaPanel = (
    <div style={{ width: 210, flexShrink: 0, position: "sticky", top: 76, alignSelf: "flex-start", backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden", maxHeight: "calc(100vh - 116px)", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "12px 12px 10px", borderBottom: `1px solid ${BORDER}` }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <span style={{ fontSize: 18 }}><Icon name="brain" size={18} /></span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>{t("market_ai_title")}</div>
            <div style={{ fontSize: 11, color: MUTED }}>Análise vinícola especializada</div>
          </div>
        </div>

        {/* Credits — compact, sem botão */}
        {credits && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 8px", backgroundColor: `${GOLD}10`, borderRadius: 7, border: `1px solid ${GOLD}28`, marginBottom: 8 }}>
            <span style={{ fontSize: 11 }}><Icon name="zap" size={14} /></span>
            <span style={{ fontSize: 11, fontWeight: 700, color: GOLD }}>{credits.remaining} / {credits.total} créditos IA</span>
          </div>
        )}

        <WalletSelector
          options={options}
          selectedWalletId={selectedWalletId}
          onSelect={setSelectedWalletId}
          loading={walletsLoading}
          disabled={sending || auditLoading}
        />

        {/* Nova consulta */}
        <button onClick={resetWizard} style={{ width: "100%", padding: "9px 0", backgroundColor: NAVY, color: WHITE, fontWeight: 700, fontSize: 13, border: "none", borderRadius: 8, cursor: "pointer", marginBottom: 6 }}>
          + Nova consulta
        </button>

        {/* Comprar créditos — botão real */}
        <button onClick={() => setShowShop(true)} style={{ width: "100%", padding: "7px 0", backgroundColor: "transparent", color: GOLD, fontWeight: 700, fontSize: 12, border: `1px solid ${GOLD}60`, borderRadius: 8, cursor: "pointer", marginBottom: isAdmin ? 6 : 0 }}>
          <Icon name="zap" size={16} style={{ marginRight: 6 }} />Comprar créditos
        </button>

        {isAdmin && (
          <button onClick={() => setShowAdmin(true)} style={{ width: "100%", padding: "6px 0", backgroundColor: "transparent", color: MUTED, fontWeight: 600, fontSize: 11, border: `1px solid ${BORDER}`, borderRadius: 8, cursor: "pointer" }}>
            <Icon name="settings" size={16} style={{ marginRight: 6 }} />Painel Admin
          </button>
        )}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <div style={{ padding: "8px 12px 4px", fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8 }}>{t("market_ai_history")}</div>
        {sessions.length === 0
          ? <div style={{ padding: "6px 12px 12px", fontSize: 12, color: MUTED }}>Nenhuma sessão ainda</div>
          : sessions.map(s => (
            <MarketAiHistoryRow key={s.id} item={s} selected={sessionId === s.id} subtitle={timeAgo(s.updated_at)}
              onOpen={() => loadSession(s)}
              onSaved={(id, title) => setSessions(items => items.map(item => item.id === id ? { ...item, title } : item))} />
          ))
        }
      </div>
    </div>
  );

  // ── Wizard card ────────────────────────────────────────────────────────────
  const wizardCard = (
    <div style={{ flex: 1, minWidth: 0, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, padding: isMobile ? "20px 16px" : "32px 36px" }}>
      <StepBar step={step} labels={[t("market_ai_country_label"), t("market_ai_market_label")]} />

      {step === 0 && (
        <>
          <h2 style={{ fontSize: isMobile ? 20 : 24, fontWeight: 900, color: NAVY, margin: "0 0 8px" }}>Escolha a base de dados</h2>
          <p style={{ fontSize: 15, color: MUTED, margin: "0 0 20px" }}>Selecione a fonte de dados que você quer analisar</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {BASES.map(base => <BaseCard key={base.key} base={base} selected={selectedBase?.key === base.key} onClick={() => { setSelectedBase(base); setStep(1); }} />)}
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <h2 style={{ fontSize: isMobile ? 18 : 21, fontWeight: 900, color: NAVY, margin: "0 0 6px" }}>{t("market_ai_select_market")}</h2>
          <p style={{ fontSize: 13, color: MUTED, margin: "0 0 18px" }}>
            {t("market_ai_select_market_subtitle", { country: selectedBase?.label })}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: isMobile || selectedBase?.isGlobe ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {dirs.map(dir => (
              <MarketBaseCard
                key={dir.key}
                dir={dir}
                country={selectedBase?.key ?? ""}
                selected={selectedDir === dir.key}
                onClick={() => {
                  setSelectedDir(dir.key);
                  if (isMobile) startChat(dir.key);
                }}
              />
            ))}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
            <button onClick={() => setStep(0)} style={{ padding: "11px 22px", borderRadius: 10, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, fontSize: 14, fontWeight: 600, color: TEXT, cursor: "pointer" }}>← Voltar</button>
            <button
              onClick={() => { if (selectedDir) startChat(selectedDir); }}
              disabled={!selectedDir}
              style={{ padding: "11px 28px", borderRadius: 10, border: "none", backgroundColor: selectedDir ? GOLD : "#d4ccb5", color: selectedDir ? WHITE : "#a09880", fontSize: 14, fontWeight: 700, cursor: selectedDir ? "pointer" : "not-allowed" }}
            >
              Iniciar chat →
            </button>
          </div>
        </>
      )}
    </div>
  );

  // ── Chat area ──────────────────────────────────────────────────────────────
  const builderArea = (
    <div style={{
      flex: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      height: isMobile ? "calc(100dvh - 130px)" : "calc(100vh - 116px)",
      backgroundColor: WHITE,
      border: isMobile ? "none" : `1px solid ${BORDER}`,
      borderRadius: isMobile ? 0 : 14,
      overflow: "hidden",
      marginBottom: isMobile ? -70 : 0,
    }}>
      <div style={{ padding: isMobile ? "12px 16px" : "12px 20px", borderBottom: `1px solid ${BORDER}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: NAVY }}>Montar pesquisa</div>
        <button onClick={() => setShowBuilder(false)} style={{ background: "none", border: "none", fontSize: 24, lineHeight: 1, color: MUTED, cursor: "pointer" }}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column" }}>
        {/* Accumulated Summary */}
        <div style={{ padding: "16px 20px", backgroundColor: BG, borderBottom: `1px solid ${BORDER}`, flexShrink: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", marginBottom: 8, letterSpacing: 0.5 }}>Resumo da pesquisa</div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{builderConfig.title}</div>
            <div style={{ fontSize: 12, lineHeight: 1.45, color: MUTED, marginTop: 3 }}>{builderConfig.description}</div>
            {builderConfig.limitations && (
              <div style={{ fontSize: 12, lineHeight: 1.4, color: "#7a5a00", marginTop: 7, padding: "7px 9px", backgroundColor: "#fff8dc", border: "1px solid #ead99a", borderRadius: 7 }}>
                {builderConfig.limitations}
              </div>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: WHITE, borderRadius: 6, border: `1px solid ${BORDER}` }}>
              Base: {filtros?.pais} / {direcaoLabel[filtros?.direcao ?? ""] ?? filtros?.direcao}
            </span>
            {bData.category && <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: `${GOLD}15`, borderRadius: 6, border: `1px solid ${GOLD}40` }}>Categoria: {bData.category}</span>}
            {bData.dimension && <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: `${GOLD}15`, borderRadius: 6, border: `1px solid ${GOLD}40` }}>Análise: {bData.dimension}</span>}
            {bData.period && <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: `${GOLD}15`, borderRadius: 6, border: `1px solid ${GOLD}40` }}>Período: {bData.period}</span>}
            {bData.metrics.length > 0 && <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: `${GOLD}15`, borderRadius: 6, border: `1px solid ${GOLD}40` }}>Métricas: {bData.metrics.join(", ")}</span>}
            {bData.customFilters && <span style={{ fontSize: 13, color: NAVY, padding: "4px 8px", backgroundColor: `${GOLD}15`, borderRadius: 6, border: `1px solid ${GOLD}40` }}>Filtros: {bData.customFilters}</span>}
          </div>
        </div>

        <div style={{ padding: "24px 20px", flex: 1 }}>
          {bStep === 0 && (
            <div>
              <h3 style={{ fontSize: 18, color: NAVY, margin: "0 0 16px" }}>Qual categoria deseja analisar?</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {builderConfig.categories.map(opt => (
                  <button
                    key={opt.label}
                    onClick={() => setBData(p => ({ ...p, category: opt.label }))}
                    aria-pressed={bData.category === opt.label}
                    style={{ padding: "13px 16px", textAlign: "left", borderRadius: 10, border: bData.category === opt.label ? `2px solid ${GOLD}` : `1px solid ${BORDER}`, backgroundColor: bData.category === opt.label ? `${GOLD}10` : WHITE, color: NAVY, cursor: "pointer" }}
                  >
                    <span style={{ display: "block", fontWeight: bData.category === opt.label ? 750 : 650 }}>{opt.label}</span>
                    <span style={{ display: "block", color: MUTED, fontSize: 12, lineHeight: 1.4, marginTop: 3 }}>{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {bStep === 1 && (
            <div>
              <h3 style={{ fontSize: 18, color: NAVY, margin: "0 0 16px" }}>O que você deseja analisar?</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {builderConfig.analyses.map(opt => (
                  <button
                    key={opt.label}
                    onClick={() => setBData(p => ({ ...p, dimension: opt.label }))}
                    aria-pressed={bData.dimension === opt.label}
                    style={{ padding: "13px 16px", textAlign: "left", borderRadius: 10, border: bData.dimension === opt.label ? `2px solid ${GOLD}` : `1px solid ${BORDER}`, backgroundColor: bData.dimension === opt.label ? `${GOLD}10` : WHITE, color: NAVY, cursor: "pointer", transition: "all 0.15s" }}
                  >
                    <span style={{ display: "block", fontWeight: bData.dimension === opt.label ? 750 : 650 }}>{opt.label}</span>
                    <span style={{ display: "block", color: MUTED, fontSize: 12, lineHeight: 1.4, marginTop: 3 }}>{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {bStep === 2 && (
            <div>
              <h3 style={{ fontSize: 18, color: NAVY, margin: "0 0 16px" }}>Qual o período da análise?</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {builderConfig.periods.map(opt => (
                  <button
                    key={opt.label}
                    onClick={() => setBData(p => ({ ...p, period: opt.label }))}
                    aria-pressed={bData.period === opt.label}
                    style={{ padding: "13px 16px", textAlign: "left", borderRadius: 10, border: bData.period === opt.label ? `2px solid ${GOLD}` : `1px solid ${BORDER}`, backgroundColor: bData.period === opt.label ? `${GOLD}10` : WHITE, color: NAVY, cursor: "pointer", transition: "all 0.15s" }}
                  >
                    <span style={{ display: "block", fontWeight: bData.period === opt.label ? 750 : 650 }}>{opt.label}</span>
                    <span style={{ display: "block", color: MUTED, fontSize: 12, lineHeight: 1.4, marginTop: 3 }}>{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {bStep === 3 && (
            <div>
              <h3 style={{ fontSize: 18, color: NAVY, margin: "0 0 16px" }}>Quais métricas incluir?</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {builderConfig.metrics.map(opt => {
                  const isSel = bData.metrics.includes(opt.label);
                  return (
                    <button
                      key={opt.label}
                      onClick={() => setBData(p => ({ ...p, metrics: isSel ? p.metrics.filter(m => m !== opt.label) : [...p.metrics, opt.label] }))}
                      aria-pressed={isSel}
                      style={{ padding: "13px 16px", textAlign: "left", borderRadius: 10, border: isSel ? `2px solid ${GOLD}` : `1px solid ${BORDER}`, backgroundColor: isSel ? `${GOLD}10` : WHITE, color: NAVY, cursor: "pointer", transition: "all 0.15s", display: "flex", justifyContent: "space-between", gap: 12 }}
                    >
                      <span>
                        <span style={{ display: "block", fontWeight: isSel ? 750 : 650 }}>{opt.label}</span>
                        <span style={{ display: "block", color: MUTED, fontSize: 12, lineHeight: 1.4, marginTop: 3 }}>{opt.description}</span>
                      </span>
                      {isSel && <span style={{ color: GOLD, fontWeight: 900 }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {bStep === 4 && (
            <div>
              <h3 style={{ fontSize: 18, color: NAVY, margin: "0 0 16px" }}>Algum filtro adicional? (Opcional)</h3>
              <textarea
                value={bData.customFilters}
                onChange={e => setBData(p => ({ ...p, customFilters: e.target.value }))}
                placeholder={builderConfig.filterPlaceholder}
                aria-label="Filtros adicionais da pesquisa"
                rows={4}
                style={{ width: "100%", padding: "14px 16px", borderRadius: 10, border: `1px solid ${BORDER}`, fontSize: 14, fontFamily: "inherit", backgroundColor: WHITE, outline: "none", resize: "none" }}
              />
            </div>
          )}
        </div>
      </div>

      <div style={{ padding: "16px 20px", borderTop: `1px solid ${BORDER}`, display: "flex", justifyContent: "space-between", backgroundColor: BG, flexShrink: 0 }}>
        <button
          onClick={() => bStep > 0 ? setBStep(bStep - 1) : setShowBuilder(false)}
          style={{ padding: "10px 20px", borderRadius: 8, border: `1px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontWeight: 600, cursor: "pointer" }}
        >
          {bStep > 0 ? "Voltar" : "Cancelar"}
        </button>
        {bStep < 4 ? (
          <button
            onClick={() => setBStep(bStep + 1)}
            disabled={(bStep === 0 && !bData.category) || (bStep === 1 && !bData.dimension) || (bStep === 2 && !bData.period) || (bStep === 3 && bData.metrics.length === 0)}
            style={{ padding: "10px 20px", borderRadius: 8, border: "none", backgroundColor: ((bStep === 0 && !bData.category) || (bStep === 1 && !bData.dimension) || (bStep === 2 && !bData.period) || (bStep === 3 && bData.metrics.length === 0)) ? BORDER : GOLD, color: ((bStep === 0 && !bData.category) || (bStep === 1 && !bData.dimension) || (bStep === 2 && !bData.period) || (bStep === 3 && bData.metrics.length === 0)) ? MUTED : WHITE, fontWeight: 700, cursor: ((bStep === 0 && !bData.category) || (bStep === 1 && !bData.dimension) || (bStep === 2 && !bData.period) || (bStep === 3 && bData.metrics.length === 0)) ? "not-allowed" : "pointer" }}
          >
            Próximo
          </button>
        ) : (
          <button
            onClick={() => {
              const dim = bData.dimension || "panorama do mercado";
              const category = bData.category && !bData.category.startsWith("Total")
                ? ` para a categoria ${bData.category}`
                : "";
              const metrics = bData.metrics.length > 0 ? ` considerando ${bData.metrics.join(" e ")}` : "";
              const period = bData.period ? ` no período: ${bData.period}` : "";
              const filters = bData.customFilters ? ` Aplicar os seguintes filtros: ${bData.customFilters}` : "";
              const query = `Por favor, mostre o ${dim}${category}${metrics}${period}.${filters}`.trim();
              sendMessage(query);
              setShowBuilder(false);
              setBStep(0);
              setBData({ category: "", dimension: "", period: "", metrics: [], customFilters: "" });
            }}
            style={{ padding: "10px 20px", borderRadius: 8, border: "none", backgroundColor: GOLD, color: WHITE, fontWeight: 700, cursor: "pointer" }}
          >
            Enviar pesquisa
          </button>
        )}
      </div>
    </div>
  );

  const chatArea = (
    <div style={{
      flex: 1,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      height: isMobile ? "calc(100dvh - 130px)" : "calc(100vh - 116px)",
      backgroundColor: WHITE,
      border: isMobile ? "none" : `1px solid ${BORDER}`,
      borderRadius: isMobile ? 0 : 14,
      overflow: "hidden",
      // AppShell reserves 70px below mobile pages for the fixed tab bar.
      // Let the chat paint through that reserved area so the composer meets it.
      marginBottom: isMobile ? -70 : 0,
    }}>
      {/* Header */}
      <div style={{ padding: isMobile ? "12px 16px" : "12px 20px", borderBottom: `1px solid ${BORDER}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          {isMobile && (
            <button onClick={() => setShowHistory(true)} style={{ background: "none", border: `1px solid ${BORDER}`, borderRadius: 8, padding: "4px 8px", fontSize: 12, color: MUTED, cursor: "pointer", flexShrink: 0 }}>☰</button>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {isMobile ? t("market_ai_title") : `${filtros?.pais} · ${direcaoLabel[filtros?.direcao ?? ""] ?? filtros?.direcao}`}
            </div>
            {filtros && (
              <div style={{ fontSize: 11, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {isMobile
                  ? `${filtros.pais} · ${direcaoLabel[filtros.direcao] ?? filtros.direcao}`
                  : filtros.produtos.length > 0 ? filtros.produtos.join(", ") : null}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {credits && (
            <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}25`, borderRadius: 16 }}>
              <span style={{ fontSize: 13 }}><Icon name="zap" size={14} /></span>
              <span style={{ fontSize: 12, fontWeight: 700, color: GOLD }}>{credits.remaining}</span>
            </div>
          )}
          <button onClick={resetWizard} style={{ fontSize: 12, padding: "5px 10px", border: `1px solid ${BORDER}`, borderRadius: 8, background: WHITE, color: MUTED, cursor: "pointer" }}>Nova consulta</button>
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? "16px" : "20px 24px" }}>
        {messages.length === 0 && (
          <div style={{ textAlign: "center", paddingTop: 48 }}>
            <div style={{ fontSize: 36, marginBottom: 10 }}><Icon name="brain" size={36} /></div>
            <p style={{ color: MUTED, fontSize: 14, marginBottom: 16 }}>
              Pronto para analisar <strong>{filtros?.pais}</strong> · {direcaoLabel[filtros?.direcao ?? ""] ?? filtros?.direcao}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              {["Top marcas 2024", "Market share de importadores em volume", "Tendência dos últimos 3 anos"].map(s => (
                <button key={s} onClick={() => sendMessage(s)} style={{ padding: "8px 14px", backgroundColor: `${GOLD}12`, border: `1px solid ${GOLD}30`, borderRadius: 20, fontSize: 12, color: GOLD, fontWeight: 600, cursor: "pointer" }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map(msg => (
          <div key={msg.id} style={{ display: "flex", gap: 10, marginBottom: 18, justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
            {msg.role === "assistant" && (
              <div style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0, marginTop: 2 }}><Icon name="brain" size={16} /></div>
            )}
            <div style={{ maxWidth: isMobile ? "86%" : "80%" }}>
              {msg.role === "user"
                ? <div style={{ backgroundColor: NAVY, color: WHITE, padding: "10px 16px", borderRadius: "16px 16px 4px 16px", fontSize: 14, lineHeight: 1.5 }}>{msg.content}</div>
                : <div>
                    <div style={{ backgroundColor: BG, border: isMobile ? "none" : `1px solid ${BORDER}`, padding: isMobile ? "13px 14px" : "14px 18px", borderRadius: "4px 16px 16px 16px" }}>
                      {(() => {
                        const cleanedContent = msg.suggestions.length > 0 ? stripSuggestionBlock(msg.content) : msg.content;
                        const { mainText, reading } = splitDataReadingBlock(cleanedContent);
                        return (
                          <>
                            {renderMarkdown(mainText)}
                            {reading && (
                              <section
                                aria-label={reading.heading}
                                style={{
                                  marginTop: 14,
                                  paddingTop: 12,
                                  borderTop: "1px solid #ded9ca",
                                }}
                              >
                                <div style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 7,
                                  marginBottom: 7,
                                  color: "#8a6a16",
                                  fontSize: 10,
                                  fontWeight: 800,
                                  letterSpacing: "0.055em",
                                  textTransform: "uppercase",
                                }}>
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      display: "inline-grid",
                                      width: 19,
                                      height: 19,
                                      placeItems: "center",
                                      borderRadius: 6,
                                      backgroundColor: `${GOLD}2b`,
                                      fontSize: 11,
                                    }}
                                  >
                                    ↗
                                  </span>
                                  <span>{reading.heading}</span>
                                </div>
                                <p style={{ margin: 0, color: "#374151", fontSize: 13.5, lineHeight: 1.6 }}>
                                  {reading.text}
                                </p>
                                <p style={{ margin: "7px 0 0", color: MUTED, fontSize: 11 }}>
                                  {reading.footnote}
                                </p>
                              </section>
                            )}
                          </>
                        );
                      })()}
                      {msg.pendingConfirmation && messages[messages.length - 1]?.id === msg.id ? (
                        <div style={{ marginTop: 12, padding: 12, border: `1px solid ${GOLD}55`, borderRadius: 10, backgroundColor: `${GOLD}0a` }}>
                          {!msg.retailConfirmation && <>
                            <div style={{ fontSize: 12, fontWeight: 800, color: NAVY, marginBottom: 3 }}>{receiptLabels.receipt}</div>
                            <div style={{ fontSize: 11, color: MUTED, marginBottom: 9 }}>{receiptLabels.note}</div>
                          </>}
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            <button type="button" onClick={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "confirm", localStorage.getItem("ibhub_lang") ?? "pt"), msg.retailConfirmation)} disabled={sending} style={{ padding: "9px 12px", backgroundColor: GOLD, border: "none", borderRadius: 9, fontSize: 12, color: NAVY, fontWeight: 800, cursor: sending ? "default" : "pointer", opacity: sending ? 0.6 : 1 }}>
                              {msg.retailConfirmation ? receiptLabels.confirm.replace(/\s*\(1[^)]*\)/, "") : receiptLabels.confirm}
                            </button>
                            <button type="button" onClick={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "change", localStorage.getItem("ibhub_lang") ?? "pt"), msg.retailConfirmation)} disabled={sending} style={{ padding: "8px 11px", backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 9, fontSize: 12, color: NAVY, fontWeight: 700, cursor: sending ? "default" : "pointer", opacity: sending ? 0.6 : 1 }}>
                              {receiptLabels.change}
                            </button>
                            <button type="button" onClick={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "cancel", localStorage.getItem("ibhub_lang") ?? "pt"), msg.retailConfirmation)} disabled={sending} style={{ padding: "8px 11px", backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 9, fontSize: 12, color: MUTED, fontWeight: 700, cursor: sending ? "default" : "pointer", opacity: sending ? 0.6 : 1 }}>
                              {receiptLabels.cancel}
                            </button>
                          </div>
                        </div>
                      ) : msg.suggestions.length > 0 && (
                        <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {msg.suggestions.map((s, i) => (
                            <button key={i} onClick={() => sendMessage(s)} style={{ padding: "5px 10px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}28`, borderRadius: 16, fontSize: 12, color: GOLD, fontWeight: 600, cursor: "pointer" }}>{s}</button>
                          ))}
                        </div>
                      )}
                      {msg.clarification?.kind === "geography_dimension" && (
                        <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${BORDER}`, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                          <span style={{ width: "100%", fontSize: 12, color: MUTED }}>Escolha gratuita — não consome crédito.</span>
                          {msg.clarification.options.map(option => {
                            const label = option === "regiao" ? "Região" : "DOC";
                            return (
                              <button
                                key={option}
                                onClick={() => sendMessage(`Usar como ${label}`, option)}
                                disabled={sending}
                                style={{
                                  padding: "7px 12px",
                                  backgroundColor: option === "regiao" ? NAVY : GOLD,
                                  color: WHITE,
                                  border: "none",
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: sending ? "not-allowed" : "pointer",
                                  opacity: sending ? 0.55 : 1,
                                }}
                              >
                                Usar como {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 2, marginTop: 4 }}>
                      {feedbackSent.has(msg.id) ? (
                        <span style={{ fontSize: 12, color: "#10b981", padding: "2px 6px" }}>✓ obrigado</span>
                      ) : (
                        <>
                          <button
                            onClick={() => sendFeedback(msg, messages, "positive")}
                            title="Resposta correta — boa resposta"
                            style={{ background: "none", border: "none", cursor: "pointer", padding: "2px 6px", fontSize: 13, opacity: 0.5 }}
                          >👍</button>
                          <button
                            onClick={() => sendFeedback(msg, messages, "negative")}
                            title="Resposta incorreta — enviar feedback"
                            style={{ background: "none", border: "none", cursor: "pointer", padding: "2px 6px", fontSize: 13, opacity: 0.5 }}
                          >👎</button>
                        </>
                      )}
                    </div>
                  </div>
              }
            </div>
          </div>
        ))}
        {sending && (
          <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
            <div style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}><Icon name="brain" size={16} /></div>
            <div style={{ backgroundColor: BG, border: isMobile ? "none" : `1px solid ${BORDER}`, padding: "12px 16px", borderRadius: "4px 16px 16px 16px", display: "flex", gap: 5, alignItems: "center" }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: GOLD, opacity: 0.4 + i * 0.25 }} />)}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{ padding: isMobile ? "10px 14px 12px" : "12px 20px", borderTop: isMobile ? "none" : `1px solid ${BORDER}`, flexShrink: 0 }}>
        {isBlocked ? (
          <CompanyWalletBlockedNotice
            message={walletError
              ? `Não foi possível validar a carteira empresarial. O envio está bloqueado. (${walletError})`
              : walletsLoading
                ? "Validando a carteira empresarial selecionada. O envio fica bloqueado até a confirmação."
                : "A carteira empresarial selecionada não está mais disponível. O envio está bloqueado até você escolher outra opção."}
            retrying={walletsLoading}
            onRetry={() => { void refreshWallets(); }}
            onUsePersonal={() => setSelectedWalletId(null)}
          />
        ) : credits?.remaining === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", backgroundColor: "#fffbeb", border: `1px solid ${GOLD}50`, borderRadius: 10 }}>
            <span style={{ fontSize: 20 }}><Icon name="zap" size={20} /></span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>Seus créditos acabaram</div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{t("market_ai_buy_more")}</div>
            </div>
            <button onClick={() => setShowShop(true)} style={{ padding: "8px 16px", backgroundColor: GOLD, color: NAVY, fontWeight: 700, fontSize: 13, border: "none", borderRadius: 8, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
              Comprar créditos
            </button>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
              <button
                onClick={() => {
                  const knownCategory = filtros?.produtos?.join(", ") ?? "";
                  setBStep(knownCategory ? 1 : 0);
                  setBData({ category: knownCategory, dimension: "", period: "", metrics: [], customFilters: "" });
                  setShowBuilder(true);
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 16,
                  border: `1px solid ${GOLD}40`,
                  backgroundColor: `${GOLD}10`,
                  color: NAVY,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = `${GOLD}20`}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = `${GOLD}10`}
              >
                Montar pesquisa passo a passo
              </button>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end", padding: isMobile ? 6 : 0, backgroundColor: isMobile ? BG : "transparent", borderRadius: isMobile ? 24 : 0 }}>
              <textarea aria-label={isBlocked ? "Selecione uma carteira válida" : "Pergunte sobre market share, preços médios, rankings…"}
                value={question}
                onChange={e => setQuestion(e.target.value)}
                placeholder={isBlocked ? "Selecione uma carteira válida" : "Pergunte sobre market share, preços médios, rankings…"}
                disabled={isBlocked}
                rows={2}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(question); } }}
                style={{ flex: 1, resize: "none", border: isMobile ? "none" : `1.5px solid ${BORDER}`, borderRadius: isMobile ? 18 : 10, padding: "10px 12px", fontSize: 14, fontFamily: "inherit", lineHeight: 1.5, outline: "none", backgroundColor: BG, transition: "border-color 0.15s" }}
                onFocus={e => { if (!isMobile) e.currentTarget.style.borderColor = GOLD; }}
                onBlur={e => { if (!isMobile) e.currentTarget.style.borderColor = BORDER; }}
              />
              <button
                onClick={() => sendMessage(question)}
                disabled={!question.trim() || sending || isBlocked}
                style={{ padding: isMobile ? "10px 14px" : "10px 20px", backgroundColor: (!question.trim() || sending || isBlocked) ? "#d4ccb5" : GOLD, color: (!question.trim() || sending || isBlocked) ? "#a09880" : WHITE, fontWeight: 700, fontSize: 14, border: "none", borderRadius: isMobile ? 20 : 10, cursor: (!question.trim() || sending || isBlocked) ? "not-allowed" : "pointer", height: 48, flexShrink: 0 }}
              >
                {sending ? "…" : "Enviar"}
              </button>
            </div>
            {!isMobile && <p style={{ margin: "5px 0 0", fontSize: 11, color: MUTED }}>A IA responde com market share de valor e de volume (%), rankings e preços médios — nunca volumes absolutos.</p>}
          </>
        )}
      </div>
    </div>
  );

  // ── Mobile history drawer ──────────────────────────────────────────────────
  const mobileDrawer = showHistory && (
    <div style={{ position: "fixed", inset: 0, zIndex: 500, display: "flex" }}>
      <div onClick={() => setShowHistory(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} />
      <div style={{ width: 280, backgroundColor: WHITE, display: "flex", flexDirection: "column", boxShadow: "-4px 0 20px rgba(0,0,0,0.15)" }}>
        <div style={{ padding: "16px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{t("market_ai_title")}</div>
          <button onClick={() => setShowHistory(false)} style={{ background: "none", border: "none", fontSize: 18, color: MUTED, cursor: "pointer" }}>✕</button>
        </div>
        {credits && (
          <div style={{ padding: "10px 14px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 13 }}><Icon name="zap" size={14} /></span>
            <span style={{ fontSize: 12, fontWeight: 700, color: GOLD }}>{credits.remaining} / {credits.total} créditos IA</span>
            <button onClick={() => { setShowShop(true); setShowHistory(false); }} style={{ fontSize: 11, fontWeight: 700, color: GOLD, background: "none", border: "none", cursor: "pointer" }}>Comprar</button>
          </div>
        )}
        <div style={{ padding: "10px 14px 0" }}>
          <WalletSelector
            options={options}
            selectedWalletId={selectedWalletId}
            onSelect={setSelectedWalletId}
            loading={walletsLoading}
            disabled={sending || auditLoading}
          />
        </div>
        <button onClick={resetWizard} style={{ margin: "10px 14px", padding: "9px 0", backgroundColor: NAVY, color: WHITE, fontWeight: 700, fontSize: 12, border: "none", borderRadius: 8, cursor: "pointer" }}>
          + Nova consulta
        </button>
        <div style={{ flex: 1, overflowY: "auto" }}>
          <div style={{ padding: "10px 14px 4px", fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8 }}>{t("market_ai_history")}</div>
          {sessions.map(s => (
            <MarketAiHistoryRow key={s.id} item={s} selected={sessionId === s.id} subtitle={timeAgo(s.updated_at)}
              onOpen={() => loadSession(s)}
              onSaved={(id, title) => setSessions(items => items.map(item => item.id === id ? { ...item, title } : item))} />
          ))}
        </div>
      </div>
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <AppShell>
      {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}
      {adminPanel}
      {auditViewer}
      {mobileDrawer}

      {isMobile ? (
        /* ── Mobile layout ─────────────────────────────────── */
        <div style={{ padding: step === -1 ? 0 : "0 0 70px" }}>
          {step !== -1 && (
            <div style={{ backgroundColor: WHITE, borderBottom: `1px solid ${BORDER}`, padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 56, zIndex: 100 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 16 }}><Icon name="brain" size={16} /></span>
                <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>{t("market_ai_title")}</div>
              </div>
              <button onClick={() => setShowHistory(true)} style={{ fontSize: 12, padding: "5px 10px", border: `1px solid ${BORDER}`, borderRadius: 8, background: WHITE, color: MUTED, cursor: "pointer" }}>
                {t("market_ai_history")}
              </button>
            </div>
          )}
          {step === -1 ? (showBuilder ? builderArea : chatArea) : <div style={{ padding: "16px" }}>{wizardCard}</div>}
        </div>
      ) : (
        /* ── Desktop layout ────────────────────────────────── */
        <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
          {iaPanel}
          {step === -1 ? (showBuilder ? builderArea : chatArea) : wizardCard}
        </div>
      )}
    </AppShell>
  );
}
