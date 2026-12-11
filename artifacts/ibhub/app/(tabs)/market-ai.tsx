import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Feather } from "@/components/ui/Icon";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/backendConfig";
import { guardedFetch } from "@/services/api/_shared";
import i18n from "@/i18n";
import { useTranslation } from "react-i18next";
import MarketAiAccessGate from "@/components/MarketAiAccessGate";
import { useCompanyWallet } from "@/hooks/useCompanyWallet";
import { CompanyWalletSelector } from "@/components/CompanyWalletSelector";
import appColors from "@/constants/colors";
import {
  buildMarketAiBaseInfoRequest,
  buildMarketAiIntroSuggestionItems,
  parseMarketAiBaseIntroPayload,
  shouldApplyMarketAiIntroResult,
} from "@workspace/api-zod";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Filtros {
  produtos:  string[];
  pais:      string;
  direcao:   string;
  periodo:   string;
  source?:   "brasil" | "global";
}

interface ChatMessage {
  retailConfirmation?: { turn_id: string; plan_hash: string };
  id:          string;
  role:        "user" | "assistant";
  content:     string;
  suggestions: string[];
  pendingConfirmation?: boolean;
}

type IntroStatus = "idle" | "loading" | "loaded" | "error";

interface PaisOption {
  label:    string;
  direcoes: string[];
}

// ── Inline Markdown Renderer ──────────────────────────────────────────────────
function renderInlineMarkdown(text: string, options: { intro?: boolean } = {}): React.ReactNode[] {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  const lastContentIndex = lines.reduce((last, line, index) => line.trim() ? index : last, -1);
  const bodyColor = options.intro ? NAVY : TEXT;
  const boldColor = options.intro ? NAVY : NAVY;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Document-style separators and callouts used by the Brasil Importação intro.
    if (options.intro && /^-{3,}$/.test(line.trim())) {
      nodes.push(<View key={i} style={styles.introRule} />);
      continue;
    }
    if (options.intro && line.trim().startsWith(">")) {
      const calloutText = line.trim().slice(1).trim();
      nodes.push(
        <View key={i} style={styles.introCallout}>
          <Text style={styles.introCalloutText}>{renderMarkdownParts(calloutText, bodyColor, boldColor)}</Text>
        </View>,
      );
      continue;
    }

    // Table rows
    if (line.startsWith("|")) {
      const cells = line.split("|").slice(1, -1).map(c => c.trim());
      const isSep = cells.every(c => /^[-:]+$/.test(c));
      if (!isSep) {
        nodes.push(
          <View key={i} style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDER }}>
            {cells.map((cell, j) => (
              <Text key={j} style={{ flex: 1, color: TEXT, fontSize: 12, padding: 6, lineHeight: 18 }}>
                {cell}
              </Text>
            ))}
          </View>
        );
      }
      continue;
    }

    const introHeading = options.intro ? line.match(/^\*\*([^*]+)\*\*$/) : null;
    const isIntroTitle = introHeading?.[1] === "BRASIL";
    const isIntroNotice = options.intro && i === lastContentIndex;
    if (isIntroTitle) {
      nodes.push(<Text key={i} style={styles.introTitle}>BRASIL</Text>);
      continue;
    }
    if (introHeading) {
      nodes.push(<Text key={i} style={styles.introSectionTitle}>{introHeading[1]}</Text>);
      continue;
    }

    nodes.push(
      <Text
        key={i}
        style={[
          options.intro ? styles.introBody : styles.messageBody,
          isIntroNotice && styles.introNotice,
          { marginBottom: line === "" ? 6 : 0 },
        ]}
      >
        {renderMarkdownParts(
          line,
          isIntroNotice ? INTRO_NOTICE_COLOR : bodyColor,
          isIntroNotice ? INTRO_NOTICE_COLOR : boldColor,
        )}
      </Text>
    );
  }
  return nodes;
}

function renderMarkdownParts(text: string, bodyColor: string, boldColor: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <Text key={index} style={{ fontWeight: "800", color: boldColor }}>{part.slice(2, -2)}</Text>;
    }
    return <Text key={index} style={{ color: bodyColor }}>{part}</Text>;
  });
}

// Remove o bloco "💡 Explore também: ..." do texto — as sugestões já aparecem
// como botões, não precisamos duplicar em texto.
function stripSuggestionBlock(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)|^\s*💡\s*$/i.test(line)) { inBlock = true; continue; }
    if (inBlock) {
      if (/^[\s•\-\*\d.]+\S/.test(line)) continue;
      if (!line.trim()) continue;
      inBlock = false;
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

// ── Suggestion parser ─────────────────────────────────────────────────────────
function parseSuggestions(text: string): string[] {
  const lines = text.split("\n");
  const suggestions: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/💡?\s*explore\s+(?:tamb[eé]m|también|also|aussi|anche)/i.test(line)) { inBlock = true; continue; }
    if (inBlock) {
      if (!line.trim()) continue; // linhas em branco entre itens não encerram o bloco
      const m = line.match(/^[\s•\-\*\d.]+(.+)/);
      if (m) suggestions.push(m[1].trim());
      else inBlock = false; // texto normal → bloco acabou
    }
  }
  return suggestions.slice(0, 4);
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

function isBrazilImportConfirmation(pending: boolean, answer: string, filtros: Filtros): boolean {
  return pending
    && filtros.pais === "Brasil"
    && (filtros.direcao === "importacao" || filtros.direcao === "retail")
    && (hasBrazilImportScopeSummary(answer)
      || (filtros.direcao === "retail" && /entendimiento validado|comprensione validata|interprétation validée/i.test(answer)));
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

function confirmationCommand(suggestions: string[], action: "confirm" | "change" | "cancel", _language = "pt"): string {
  const matches = action === "confirm"
    ? suggestions.find(s => /confirm/i.test(s) && /1\s*(?:cr[eé]dito|credit)/i.test(s))
    : action === "change"
      ? suggestions.find(s => /alterar|mudar|change|cambiar|modificar/i.test(s) && /pesquisa|consulta|search|query|b[uú]squeda/i.test(s))
      : suggestions.find(s => /cancelar|cancel|anular/i.test(s));
  if (matches) return matches;
  // The displayed buttons are translated; the server command must remain stable
  // when suggestions are unavailable after restoring a pending receipt.
  return action === "confirm" ? "Confirmar e consultar" : action === "change" ? "Alterar pesquisa" : "Cancelar";
}

// ── Main Screen ───────────────────────────────────────────────────────────────

const WIZARD_STEPS = ["País", "Direção"];
const BUILDER_STEPS = ["Categoria", "Análise", "Período", "Métricas", "Filtros"];
const THEME = appColors.light;
const GOLD = THEME.gold;
const NAVY = THEME.navy;
const TEXT = THEME.foreground;
const MUTED = THEME.mutedForeground;
const BORDER = THEME.border;
const BACKGROUND = THEME.background;
const WHITE = THEME.card;
const SURFACE = THEME.secondary;
const DANGER = THEME.destructive;
const SOFT_GOLD = `${GOLD}18`;
const SOFT_NAVY = `${NAVY}0A`;
const INTRO_NOTICE_COLOR = DANGER;

type MarketBaseOption = {
  key: string;
  icon: string;
};

type BuilderOption = {
  label: string;
  description: string;
};

type BuilderConfig = {
  title: string;
  description: string;
  categories: BuilderOption[];
  analyses: BuilderOption[];
  periods: BuilderOption[];
  metrics: BuilderOption[];
  filterPlaceholder: string;
  limitations?: string;
};

/**
 * Builder metadata is intentionally kept separate from request values.  The
 * metadata strings are translated at render/config-build time; labels remain
 * display-only and are never sent to the API.
 */
const builderTextKey = (value: string) =>
  `market_ai.builder.${value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
const builderOption = (label: string, description: string): BuilderOption => ({
  label: i18n.t(builderTextKey(label), { defaultValue: label }),
  description: i18n.t(builderTextKey(`${label}_desc`), { defaultValue: description }),
});

const TRADE_PERIODS: BuilderOption[] = [
  builderOption("Últimos 12 meses", "Janela móvel até o último mês disponível."),
  builderOption("Ano atual (YTD)", "Do início do ano até o último mês disponível."),
  builderOption("Ano anterior fechado", "Os 12 meses do último ano encerrado."),
  builderOption("Últimos 3 anos", "Evolução anual dos três anos mais recentes."),
];

const TRADE_METRICS: BuilderOption[] = [
  builderOption("Volume C9L", "Participação por caixas equivalentes de 9 litros."),
  builderOption("Valor FOB", "Participação pelo valor aduaneiro FOB em dólares."),
  builderOption("Preço médio US$/C9L", "Valor médio por caixa equivalente de 9 litros."),
];

const IMPORT_CATEGORIES: BuilderOption[] = [
  builderOption("Total do mercado", "Todas as categorias disponíveis."),
  builderOption("Vinhos", "Produtos classificados na categoria VINHOS."),
  builderOption("Espumantes", "Produtos classificados como espumantes."),
  builderOption("Champagne", "Categoria CHAMPANHA; não aplica região automaticamente."),
];

function getRawBuilderConfig(pais: string, direcao: string): BuilderConfig {
  if (pais === "Brasil" && direcao === "importacao") {
    return {
      title: "Brasil / Importação",
      description: "Origem, produtor, provável distribuidor, rótulo, uva, tipo, região, DOC e faixa de preço.",
      categories: IMPORT_CATEGORIES,
      analyses: [
        builderOption("Ranking de Marcas/Rótulos", "Compara os rótulos líderes por valor ou volume."),
        builderOption("Ranking de Produtores", "Compara produtores presentes nas importações."),
        builderOption("Ranking de Importadores", "Compara prováveis distribuidores/importadores."),
        builderOption("Comparativo de Países de Origem", "Compara origens e market share."),
        builderOption("Comparativo de Tipos de Vinho", "Compara tipos, uvas, regiões ou DOCs."),
        builderOption("Segmentação de Preço", "Distribui o mercado por faixa FOB/C9L."),
        builderOption("Evolução do Mercado", "Acompanha valor, volume e preço médio."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: origem Chile, vinho tinto, uva Malbec, região Rioja...",
    };
  }

  if (pais === "Brasil" && direcao === "exportacao") {
    return {
      title: "Brasil / Exportação",
      description: "Exportações brasileiras por destino, tipo, estado, porto e faixa de preço.",
      categories: [
        builderOption("Total exportado", "Todos os tipos disponíveis."),
        builderOption("Vinhos", "Tipos classificados como vinho."),
        builderOption("Espumantes", "Tipos classificados como espumante."),
      ],
      analyses: [
        builderOption("Ranking de Países de Destino", "Compara os mercados de destino."),
        builderOption("Comparativo de Tipos", "Compara os tipos exportados."),
        builderOption("Ranking de Estados de Origem", "Compara os estados brasileiros."),
        builderOption("Segmentação de Preço", "Distribui por faixa de preço."),
        builderOption("Evolução das Exportações", "Acompanha o desempenho no tempo."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: destino Paraguai, estado Rio Grande do Sul, espumantes...",
      limitations: "Sem nomes de exportadores, importadores, marcas ou rótulos.",
    };
  }

  if (pais === "Brasil" && direcao === "retail") {
    return {
      title: "Brasil / Preço Retail",
      description: "Preços e presença no varejo por marca, fabricante, produto, origem, tamanho e segmento.",
      categories: [
        builderOption("Total do varejo", "Todos os produtos disponíveis."),
        builderOption("Vinhos", "Vinhos de mesa e vinhos finos."),
        builderOption("Espumantes", "Espumantes presentes no varejo."),
        builderOption("Importados", "Produtos classificados como importados."),
        builderOption("Nacionais", "Produtos classificados como nacionais."),
      ],
      analyses: [
        builderOption("Ranking de Marcas", "Compara relevância e preço médio das marcas."),
        builderOption("Ranking de Fabricantes", "Compara fabricantes presentes no varejo."),
        builderOption("Ranking de Rótulos/SKUs", "Compara produtos e códigos EAN."),
        builderOption("Comparativo de Países de Origem", "Compara preço e presença por origem."),
        builderOption("Segmentação de Preço", "Distribui os produtos por faixa retail."),
        builderOption("Comparativo de Tipos", "Compara categorias, tipos e tamanhos."),
      ],
      periods: [
        builderOption("Período disponível", "Usa a cobertura disponível da categoria."),
        builderOption("Últimos 12 meses", "Disponível para espumantes."),
        builderOption("Últimos 24 meses", "Disponível para as demais categorias."),
      ],
      metrics: [
        builderOption("Preço médio retail R$", "Preço médio de aquisição no varejo em reais."),
        builderOption("Participação em valor", "Market share percentual em valor."),
        builderOption("Participação em volume", "Market share percentual em garrafas."),
      ],
      filterPlaceholder: "Ex.: marca Casillero del Diablo, origem Argentina, garrafa 750 ml...",
      limitations: "Sem FOB ou C9L. Valores absolutos de faturamento e garrafas não são exibidos.",
    };
  }

  if (pais === "Brasil" && direcao === "ideal360") {
    return {
      title: "Brasil / IdealBI 360°",
      description: "Pesquisa qualitativa em relatórios proprietários sobre mercado, shopper e tendências.",
      categories: [
        builderOption("Mercado brasileiro", "Visão geral do mercado de vinhos."),
        builderOption("Categorias de produto", "Categorias analisadas nos relatórios."),
        builderOption("Perfil do shopper", "Comportamento e perfil do consumidor."),
        builderOption("Tendências e oportunidades", "Mudanças e oportunidades identificadas."),
      ],
      analyses: [
        builderOption("Resumo do Mercado", "Sintetiza dados e conclusões disponíveis."),
        builderOption("Principais Destaques", "Lista os achados mais relevantes."),
        builderOption("Perfil do Shopper", "Detalha hábitos e comportamentos."),
        builderOption("Tendências", "Identifica movimentos e oportunidades."),
        builderOption("Comparativo entre Relatórios", "Compara evidências entre períodos."),
      ],
      periods: [
        builderOption("Relatório mais recente", "Prioriza o documento mais novo."),
        builderOption("Todos os relatórios", "Pesquisa todos os documentos indexados."),
        builderOption("Ano específico", "Informe o ano no filtro adicional."),
      ],
      metrics: [
        builderOption("Indicadores citados", "Inclui indicadores encontrados nos documentos."),
        builderOption("Evidências e conclusões", "Inclui evidências e conclusões documentadas."),
      ],
      filterPlaceholder: "Ex.: shopper de vinhos brancos, relatório de 2025, espumantes...",
      limitations: "Base documental: depende do conteúdo dos relatórios, não de colunas estruturadas.",
    };
  }

  if (pais === "Global") {
    const directionLabel = direcao === "exportacao" ? "Exportação" : "Importação";
    return {
      title: `Global / ${directionLabel}`,
      description: "Comércio de vinhos em 63 países, com país-base, parceiros e categorias HTS.",
      categories: [
        builderOption("Total do mercado", "Todas as categorias HTS disponíveis."),
        builderOption("Vinhos", "Categorias HTS de vinhos tranquilos."),
        builderOption("Espumantes", "Categorias HTS de espumantes."),
        builderOption("Categoria HTS específica", "Informe código ou descrição no filtro."),
      ],
      analyses: [
        builderOption("Ranking de Países-base", `Compara países que mais ${direcao === "exportacao" ? "exportam" : "importam"}.`),
        builderOption(`Ranking de Países de ${direcao === "exportacao" ? "Destino" : "Origem"}`, "Compara os parceiros comerciais."),
        builderOption("Comparativo de Categorias HTS", "Compara categorias ou códigos aduaneiros."),
        builderOption("Evolução do Mercado Global", "Acompanha valor, volume e preço médio."),
      ],
      periods: TRADE_PERIODS,
      metrics: TRADE_METRICS,
      filterPlaceholder: "Ex.: país-base Canadá, origem França, código HTS...",
      limitations: "Sem marca, uva, região, produtor ou importador.",
    };
  }

  const isExport = direcao === "exportacao";
  const hasBrand = pais === "Chile" || pais === "Equador" || pais === "Peru";
  const hasGrape = pais === "Chile";
  const isMexico = pais === "México";
  return {
    title: `${pais} / ${isExport ? "Exportação" : "Importação"}`,
    description: isExport
      ? `Exportações de ${pais} com destino, tipo e faixa de preço.`
      : `Importações de ${pais} com importador, fornecedor, origem, tipo e faixa de preço.`,
    categories: [
      builderOption("Total do mercado", "Todos os tipos disponíveis."),
      builderOption("Vinhos", "Produtos classificados como vinho."),
      builderOption("Espumantes", "Produtos classificados como espumante, quando disponíveis."),
    ],
    analyses: [
      ...(isExport
        ? [
            builderOption("Ranking de Exportadores", "Compara as empresas exportadoras."),
            builderOption("Ranking de Países de Destino", "Compara os mercados de destino."),
          ]
        : [
            builderOption("Ranking de Importadores", "Compara as empresas importadoras."),
            builderOption("Ranking de Fornecedores", "Compara os fornecedores internacionais."),
            builderOption("Comparativo de Países de Origem", "Compara as origens importadas."),
          ]),
      ...(hasBrand ? [builderOption("Ranking de Marcas", "Compara as marcas identificadas.")] : []),
      ...(hasGrape ? [builderOption("Comparativo de Uvas", "Compara as variedades identificadas.")] : []),
      builderOption("Comparativo de Tipos", "Compara os tipos disponíveis."),
      builderOption("Segmentação de Preço", "Distribui por faixa de preço."),
      builderOption("Evolução do Mercado", "Acompanha valor, volume e preço médio."),
    ],
    periods: TRADE_PERIODS,
    metrics: [
      builderOption("Volume C9L", "Participação por caixas equivalentes de 9 litros."),
      builderOption(isMexico ? "Valor CIF" : "Valor FOB", `Valor aduaneiro ${isMexico ? "CIF" : "FOB"} em dólares.`),
      builderOption("Preço médio US$/C9L", `${isMexico ? "CIF" : "FOB"} dividido por C9L.`),
    ],
    filterPlaceholder: isExport
      ? "Ex.: destino Estados Unidos, tipo tinto, exportador específico..."
      : "Ex.: origem Chile, importador, fornecedor ou tipo de vinho...",
    limitations: !hasBrand ? "Sem ranking confiável de marcas ou rótulos nesta base." : undefined,
  };
}

function getBuilderConfig(pais: string, direcao: string): BuilderConfig {
  const config = getRawBuilderConfig(pais, direcao);
  return {
    ...config,
    title: i18n.t(builderTextKey(config.title), { defaultValue: config.title }),
    description: i18n.t(builderTextKey(`${config.title}_description`), { defaultValue: config.description }),
    filterPlaceholder: i18n.t(builderTextKey(`${config.title}_filter`), { defaultValue: config.filterPlaceholder }),
    limitations: config.limitations
      ? i18n.t(builderTextKey(`${config.title}_limitations`), { defaultValue: config.limitations })
      : undefined,
  };
}

function getMarketBaseOption(pais: string, direcao: string): MarketBaseOption {
  if (pais === "Brasil") {
    const brasilOptions: Record<string, MarketBaseOption> = {
      ideal360:   { key: "brasil_ideal360", icon: "compass" },
      importacao: { key: "brasil_importacao", icon: "download" },
      exportacao: { key: "brasil_exportacao", icon: "upload" },
      retail:     { key: "brasil_retail", icon: "shopping-bag" },
    };
    return brasilOptions[direcao] ?? { key: "generic_exportacao", icon: "upload" };
  }

  if (pais === "Global") {
    return direcao === "importacao"
      ? { key: "global_importacao", icon: "download" }
      : { key: "global_exportacao", icon: "upload" };
  }

  if (["Argentina", "Chile", "Uruguai"].includes(pais) && direcao === "exportacao") {
    return { key: "cone_sul_exportacao", icon: "upload" };
  }

  if (
    ["Colômbia", "Equador", "México", "Panamá", "Peru", "Rep. Dominicana"].includes(pais) &&
    direcao === "importacao"
  ) {
    return { key: "latam_importacao", icon: "download" };
  }

  if (direcao === "retail") return { key: "generic_retail", icon: "shopping-bag" };
  if (direcao === "ideal360") return { key: "generic_ideal360", icon: "compass" };
  return direcao === "importacao"
    ? { key: "generic_importacao", icon: "download" }
    : { key: "generic_exportacao", icon: "upload" };
}

// Gate de lançamento: IA de Mercado visível apenas para admins até o lançamento
// oficial. Não-admins veem a tela "Em breve" (blur).
export default function MarketAIScreen() {
  return (
    <MarketAiAccessGate>
      <MarketAIScreenInner />
    </MarketAiAccessGate>
  );
}

function MarketAIScreenInner() {
  const { t }   = useTranslation();
  const receiptLabels = confirmationLabels(i18n.language);
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();
  const { session, profile } = useAuth();
  const params  = useLocalSearchParams<{ session_id?: string }>();

  // ── Wizard State ────────────────────────────────────────────────────────────
  const [step, setStep]             = useState<number | null>(null); // null = loading, -1 = chat
  const [paises, setPaises]         = useState<PaisOption[]>([]);
  const [filtros, setFiltros]       = useState<Filtros>({
    produtos: [], pais: "", direcao: "", periodo: "3",
  });
  const [filtersLoading, setFiltersLoading] = useState(true);
  const [filtersError, setFiltersError] = useState<string | null>(null);

  // ── Builder State ───────────────────────────────────────────────────────────
  const [builderStep, setBuilderStep] = useState<number | null>(null);
  const [builderCategory, setBuilderCategory] = useState("");
  const [builderDim, setBuilderDim] = useState("");
  const [builderPeriod, setBuilderPeriod] = useState("");
  const [builderMetrics, setBuilderMetrics] = useState<string[]>([]);
  const [builderFilters, setBuilderFilters] = useState("");
  const builderConfig = getBuilderConfig(filtros.pais, filtros.direcao);

  const closeBuilder = useCallback(() => {
    setBuilderStep(null);
    setBuilderCategory("");
    setBuilderDim("");
    setBuilderPeriod("");
    setBuilderMetrics([]);
    setBuilderFilters("");
  }, []);

  const compileResearchQuestion = useCallback(() => {
    const parts = [];
    if (builderDim) parts.push(`uma análise de ${builderDim.toLowerCase()}`);
    if (builderCategory && !builderCategory.startsWith("Total")) {
      parts.push(`para a categoria ${builderCategory.toLowerCase()}`);
    }
    if (builderPeriod) parts.push(`no período de ${builderPeriod.toLowerCase()}`);
    if (builderMetrics.length > 0) parts.push(`considerando as métricas de ${builderMetrics.join(", ").toLowerCase()}`);

    if (parts.length === 0) return "";

    let q = `Quero ver ${parts.join(" ")}`;
    if (builderFilters.trim()) {
      q += `. Considerar os seguintes detalhes ou filtros: ${builderFilters.trim()}`;
    }
    q += ".";
    return q;
  }, [builderCategory, builderDim, builderPeriod, builderMetrics, builderFilters]);

  // ── Chat State ──────────────────────────────────────────────────────────────
  const [messages, setMessages]     = useState<ChatMessage[]>([]);
  const [question, setQuestion]     = useState("");
  const [sending, setSending]       = useState(false);
  const confirmationActionRef = useRef(false);
  const [sessionId, setSessionId]   = useState<string | null>(params.session_id ?? null);
  const { options, selectedWalletId, selectWallet, creditsRemaining, creditsTotal, creditsKnown, refresh: refreshWallet, retrySelection, selectionPendingRef, error, isBlocked, loading: walletLoading } = useCompanyWallet();
  const retryWallet = useCallback(async () => {
    if (selectionPendingRef.current) {
      await retrySelection();
      return;
    }
    await refreshWallet();
  }, [selectionPendingRef, retrySelection, refreshWallet]);
  const credits = { remaining: creditsRemaining, total: creditsTotal };
  const noCredits = creditsKnown && creditsRemaining <= 0;
  const [lowCredits, setLowCredits] = useState(false);
  useEffect(() => { setLowCredits(creditsKnown && creditsRemaining <= 2); }, [creditsKnown, creditsRemaining]);
  const [feedbackSent, setFeedbackSent] = useState<Set<string>>(new Set());
  const [introStatus, setIntroStatus] = useState<IntroStatus>("idle");
  const [introError, setIntroError] = useState<string | null>(null);
  const flatRef = useRef<FlatList>(null);
  const introSeqRef = useRef(0);
  const activeIntroKeyRef = useRef("");
  const chatGenerationRef = useRef(0);

  // ── Load filters ──────────────────────────────────────────────────────────────
  // This route is protected by the Market AI access gate, so the bearer token is
  // required here too. Without it the API returns 401 and the country list would
  // otherwise be rendered as an empty screen.
  const loadFilters = useCallback(async () => {
    const accessToken = session?.access_token;
    if (!accessToken) return;

    setFiltersLoading(true);
    setFiltersError(null);
    try {
      const res = await guardedFetch(`${API_URL}/market-ai/filters`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json() as {
        paises?: Record<string, string[]>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Não foi possível carregar os países.");

      const countryOptions = Object.entries(data.paises ?? {})
        .map(([label, direcoes]) => ({ label, direcoes }));
      if (countryOptions.length === 0) {
        throw new Error("Nenhum país está disponível no momento.");
      }
      setPaises(countryOptions);
    } catch (error) {
      setPaises([]);
      setFiltersError(
        error instanceof Error ? error.message : "Não foi possível carregar os países.",
      );
    } finally {
      setFiltersLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  // ── Resume session if session_id in params ─────────────────────────────────
  useEffect(() => {
    if (!params.session_id || !session?.access_token) return;
    (async () => {
      try {
        const res  = await guardedFetch(`${API_URL}/market-ai/sessions/${params.session_id}`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            ...(selectedWalletId && !isBlocked ? { "X-Company-Wallet-Id": selectedWalletId } : {}),
          },
        });
        const data = await res.json() as {
          session?:  { filtros: Filtros; pending_confirmation?: boolean };
          filtros?: Filtros;
          pending_confirmation?: boolean;
          retail_confirmation?: { turn_id: string; plan_hash: string };
          messages?: Array<{ id: string; role: string; content: string }>;
          error?: string;
        };
        if (!res.ok || !data.session || !Array.isArray(data.messages)) {
          throw new Error(data.error ?? "Sessão não encontrada");
        }
        setFiltros(data.session.filtros);
        const loadedMessages: ChatMessage[] = data.messages.map((m: any) => ({
          id:          m.id,
          role:        m.role,
          content:     m.content,
          suggestions: m.role === "assistant" ? parseSuggestions(m.content) : [],
        }));
        if (data.pending_confirmation === true || data.session.pending_confirmation === true) {
          const lastAssistant = [...loadedMessages].reverse().find(message => message.role === "assistant");
          if (lastAssistant && isBrazilImportConfirmation(true, lastAssistant.content, data.session.filtros ?? data.filtros ?? { pais: "", direcao: "", periodo: "", produtos: [] })) {
            lastAssistant.pendingConfirmation = true;
            lastAssistant.retailConfirmation = data.retail_confirmation;
          }
        }
        setMessages(loadedMessages);
        setStep(-1);
      } catch { setStep(0); }
    })();
  }, [params.session_id, session]);

  // ── Init step ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!filtersLoading && step === null && !params.session_id) setStep(0);
  }, [filtersLoading, step, params.session_id]);

  // ── Scroll to bottom when messages update ───────────────────────────────────
  useEffect(() => {
    if (messages.length > 0 || sending) {
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages, sending]);

  // ── Send message ─────────────────────────────────────────────────────────────
  const sendMessage = useCallback(async (q: string, receipt?: ChatMessage["retailConfirmation"]) => {
    if (!q.trim() || sending || !session?.access_token || isBlocked || selectionPendingRef.current || walletLoading || (noCredits && filtros.direcao !== "retail")) return;
    const generation = chatGenerationRef.current;
    setSending(true);
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: q, suggestions: [] };
    setMessages(prev => [...prev, userMsg]);
    setQuestion("");

    try {
      const res = await guardedFetch(`${API_URL}/market-ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type":  "application/json",
          Authorization:   `Bearer ${session.access_token}`,
          ...(selectedWalletId && !isBlocked ? { "X-Company-Wallet-Id": selectedWalletId } : {}),
        },
        body: JSON.stringify({ session_id: sessionId, question: q, filtros, lang: i18n.language === "pt-BR" ? "pt" : (i18n.language || "pt"), ...(receipt ?? {}) }),
      }, 120_000); // respostas da IA podem levar bem mais que os 15s padrão
      const data = await res.json() as {
        answer:            string;
        suggestions:       string[];
        session_id:        string;
        credits_remaining: number;
        credits_total:     number;
        pending_confirmation?: boolean;
        turn_id?: string;
        plan_hash?: string;
        code?:             string;
        error?:            string;
      };
      if (generation !== chatGenerationRef.current) return;

      if (res.status === 409 && selectedWalletId && data.code === "COMPANY_WALLET_UNAVAILABLE") {
        await refreshWallet();
        setMessages(prev => [...prev, {
          id: Date.now().toString() + "_wallet",
          role: "assistant",
          content: `⚠️ ${data.error ?? "A carteira da empresa não está mais disponível. Tente novamente ou escolha outra carteira."}`,
          suggestions: [],
        }]);
        return;
      }

      if (res.status === 402) {
        setLowCredits(true);
        await refreshWallet();
        setMessages(prev => [...prev, {
          id:          Date.now().toString() + "_ai",
          role:        "assistant",
          content:     "💳 " + t("market_ai_no_credits"),
          suggestions: [t("market_ai_buy_more")],
        }]);
        return;
      }

      if (!res.ok || data.error) {
        const message = data.error ?? `Não foi possível concluir a solicitação (HTTP ${res.status}).`;
        setMessages(prev => [...prev, { id: Date.now().toString(), role: "assistant", content: `⚠️ ${message}`, suggestions: [] }]);
        return;
      }

      setSessionId(data.session_id);
      await refreshWallet();

      const aiMsg: ChatMessage = {
        id:          Date.now().toString() + "_ai",
        role:        "assistant",
        content:     data.answer,
        suggestions: data.suggestions ?? parseSuggestions(data.answer),
        pendingConfirmation: isBrazilImportConfirmation(data.pending_confirmation === true, data.answer, filtros),
        retailConfirmation: data.pending_confirmation && filtros.direcao === "retail" && data.turn_id && data.plan_hash
          ? { turn_id: data.turn_id, plan_hash: data.plan_hash } : undefined,
      };
      setMessages(prev => [...prev, aiMsg]);
    } catch {
      if (generation !== chatGenerationRef.current) return;
      setMessages(prev => [...prev, { id: Date.now().toString(), role: "assistant", content: `⚠️ ${i18n.t("market_ai.connection_error")}`, suggestions: [] }]);
    } finally {
      confirmationActionRef.current = false;
      if (generation === chatGenerationRef.current) setSending(false);
    }
  }, [sending, session, sessionId, filtros, isBlocked, selectionPendingRef, walletLoading, noCredits, selectedWalletId, refreshWallet]);

  const sendConfirmationAction = (command: string, receipt?: ChatMessage["retailConfirmation"]) => {
    if (sending || confirmationActionRef.current) return;
    confirmationActionRef.current = true;
    void sendMessage(command, receipt);
  };

  // ── Wizard helpers ───────────────────────────────────────────────────────────
  const selectedPais = paises.find(p => p.label === filtros.pais);

  // Mensagem de boas-vindas: o que a base contém + última atualização.
  // introSeqRef evita que uma resposta atrasada de uma base anterior apareça
  // no chat de outra base (o usuário pode reiniciar o wizard no meio do fetch).
  const loadBaseIntro = useCallback(async (introFilters: Filtros = filtros) => {
    const seq = ++introSeqRef.current;
    let requestKey = "";
    try {
      const request = buildMarketAiBaseInfoRequest(introFilters, i18n.language || "pt-BR");
      requestKey = request.requestKey;
      activeIntroKeyRef.current = requestKey;
      setIntroStatus("loading");
      setIntroError(null);

      const res = await guardedFetch(`${API_URL}/market-ai/base-info?${request.query}`, {
        headers: {
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          ...(selectedWalletId && !isBlocked ? { "X-Company-Wallet-Id": selectedWalletId } : {}),
        },
      });
      const rawData = await res.json() as Record<string, unknown>;
      if (!res.ok) {
        const apiError = typeof rawData.error === "string" ? rawData.error : `HTTP ${res.status}`;
        throw new Error(apiError);
      }
      const data = parseMarketAiBaseIntroPayload(rawData);
      if (!shouldApplyMarketAiIntroResult(
        seq,
        introSeqRef.current,
        requestKey,
        activeIntroKeyRef.current,
      )) return;

      setMessages(prev => {
        if (prev.some(message => message.id === "intro")) return prev;
        return [{
          id: "intro",
          role: "assistant",
          content: data.intro,
          suggestions: data.suggestions,
        }, ...prev];
      });
      setIntroStatus("loaded");
    } catch (error) {
      if (seq !== introSeqRef.current || (requestKey && requestKey !== activeIntroKeyRef.current)) return;
      const message = error instanceof Error
        ? error.message
        : i18n.t("market_ai.intro_error");
      console.warn("[MarketAI] Falha ao carregar intro da base", {
        pais: introFilters.pais,
        direcao: introFilters.direcao,
        source: introFilters.source ?? null,
        error: message,
      });
      setIntroError(message);
      setIntroStatus("error");
    }
  }, [filtros, session?.access_token, i18n.language, selectedWalletId, isBlocked]);

  const openChatWithFilters = useCallback((nextFilters: Filtros) => {
    chatGenerationRef.current++;
    setFiltros(nextFilters);
    setMessages([]);
    setSessionId(null);
    setSending(false);
    setIntroStatus("loading");
    setIntroError(null);
    setStep(-1);
    setBuilderStep(null);
    void loadBaseIntro(nextFilters);
  }, [loadBaseIntro]);

  const resetWizard = () => {
    introSeqRef.current++; // descarta intro em voo da base anterior
    activeIntroKeyRef.current = "";
    chatGenerationRef.current++;
    setStep(0);
    setFiltros({ produtos: [], pais: "", direcao: "", periodo: "3" });
    setMessages([]);
    setSessionId(null);
    setSending(false);
    setIntroStatus("idle");
    setIntroError(null);
    setLowCredits(false);
    setBuilderStep(null);
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────────

  const topPad = Platform.OS === "ios" ? insets.top : insets.top + 4;
  const botPad = insets.bottom;

  if (step === null || filtersLoading) {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  // ── WIZARD ────────────────────────────────────────────────────────────────────
  if (step >= 0) {
    return (
      <View style={[styles.container, { paddingTop: topPad }]}>
        {/* Header */}
        <View style={styles.wizardHeader}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Feather name="cpu" size={20} color={colors.gold} />
            <Text style={styles.wizardTitle}>IA de Mercado</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push("/market-ai-history" as any)}
            style={styles.historyButton}
            accessibilityRole="button"
            accessibilityLabel="Abrir histórico"
          >
            <Text style={styles.historyButtonText}>Histórico</Text>
          </TouchableOpacity>
        </View>

        {/* Step indicator */}
        <View style={styles.stepRow}>
          {WIZARD_STEPS.map((label, i) => (
            <View key={i} style={styles.stepItem}>
              <View style={[styles.stepDot, { backgroundColor: i <= step ? colors.gold : colors.border }]}>
                {i < step
                  ? <Feather name="check" size={12} color={colors.navy} />
                  : <Text style={[styles.stepNum, { color: i === step ? colors.navy : colors.mutedForeground }]}>{i + 1}</Text>
                }
              </View>
              {i < WIZARD_STEPS.length - 1 && (
                <View style={[styles.stepLine, { backgroundColor: i < step ? colors.gold : colors.border }]} />
              )}
            </View>
          ))}
        </View>
        <Text style={styles.stepLabel}>{WIZARD_STEPS[step]}</Text>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>

          {/* Step 0: Country */}
          {step === 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.stepHint}>Selecione o país</Text>
              {filtersError ? (
                <View style={styles.filtersError}>
                  <Feather name="alert-circle" size={22} color={colors.gold} />
                  <Text style={styles.filtersErrorText}>{filtersError}</Text>
                  <TouchableOpacity
                    style={styles.filtersRetryButton}
                    onPress={() => void loadFilters()}
                    accessibilityRole="button"
                  >
                    <Text style={styles.filtersRetryText}>Tentar novamente</Text>
                  </TouchableOpacity>
                </View>
              ) : paises.map(p => (
                <TouchableOpacity
                  key={p.label}
                  style={[styles.chip, { backgroundColor: filtros.pais === p.label ? `${colors.gold}18` : colors.card, borderColor: filtros.pais === p.label ? colors.gold : colors.border }]}
                  onPress={() => {
                    setFiltros(f => ({
                      ...f,
                      pais: p.label,
                      direcao: "",
                      source: p.label === "Global" ? "global" : "brasil",
                    }));
                    setStep(1);
                  }}
                >
                  <Text style={[styles.chipText, { color: filtros.pais === p.label ? colors.gold : colors.foreground }]}>{p.label}</Text>
                  {filtros.pais === p.label && <Feather name="check" size={14} color={colors.gold} />}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Step 1: Direction */}
          {step === 1 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.stepHint}>{t("market_ai.wizard.select_market")}</Text>
              {(selectedPais?.direcoes ?? ["importacao", "exportacao"]).map(d => {
                const option = getMarketBaseOption(filtros.pais, d);
                const active = filtros.direcao === d;
                const baseKey = `market_ai.wizard.options.${option.key}`;
                return (
                  <TouchableOpacity
                    key={d}
                    testID={`market-base-${d}`}
                    style={[
                      styles.marketOption,
                      {
                        backgroundColor: active ? `${colors.gold}18` : colors.card,
                        borderColor: active ? colors.gold : colors.border,
                      },
                    ]}
                    onPress={() => openChatWithFilters({ ...filtros, direcao: d })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <View style={[styles.marketOptionIcon, { backgroundColor: active ? `${colors.gold}24` : colors.secondary }]}>
                      <Feather name={option.icon as any} size={20} color={active ? colors.gold : colors.mutedForeground} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.marketOptionTitle, { color: active ? colors.gold : colors.foreground }]}>
                        {t(`${baseKey}.title`)}
                      </Text>
                      <Text style={styles.marketOptionDescription}>
                        {t(`${baseKey}.description`, { country: filtros.pais })}
                      </Text>
                    </View>
                    {active && <Feather name="check" size={18} color={GOLD} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

        </ScrollView>

        {step > 0 && (
          <View style={[styles.wizardFooter, { paddingBottom: Math.max(botPad, 16) }]}>
            <TouchableOpacity style={styles.backStepBtn} onPress={() => setStep(0)}>
              <Feather name="arrow-left" size={18} color={colors.mutedForeground} />
              <Text style={styles.backStepText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  // ── CHAT ──────────────────────────────────────────────────────────────────────
  const direcaoLabel = filtros.direcao === "importacao" ? "Importação"
    : filtros.direcao === "exportacao" ? "Exportação"
    : filtros.direcao;

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      {/* Chat Header */}
      <View style={styles.chatHeader}>
        <View style={styles.chatHeaderTop}>
          <TouchableOpacity onPress={resetWizard} style={styles.chatBackButton}>
            <Feather name="arrow-left" size={20} color={colors.gold} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginHorizontal: 10 }}>
            <Text style={styles.chatTitle} numberOfLines={1}>
              IA de Mercado
            </Text>
            <Text style={styles.chatSubtitle} numberOfLines={1}>
              {filtros.pais} · {direcaoLabel}
            </Text>
          </View>
        </View>
        <View style={styles.chatActions}>
          <CompanyWalletSelector
            options={options}
            selectedWalletId={selectedWalletId}
            onSelect={selectWallet}
            onRetry={retryWallet}
            isBlocked={isBlocked}
            disabled={sending || introStatus === "loading"}
            error={error}
          />
          <View style={styles.creditsBadge}>
            <Feather name="zap" size={15} color={colors.gold} />
             <Text style={styles.creditsText} numberOfLines={1}>{creditsKnown ? credits.remaining : "–"}</Text>
             <Text style={styles.creditsLabel} numberOfLines={1}>créditos</Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push((Platform.OS === "ios" ? "/market-ai-credits" : "/credit-shop") as any)}
            style={styles.buyCreditsButton}
            accessibilityRole="button"
            accessibilityLabel="Comprar mais créditos"
          >
            <Feather name="plus" size={13} color={colors.navy} />
            <Text style={styles.buyCreditsButtonText}>Comprar mais</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/market-ai-history" as any)}
            style={styles.historyButton}
            accessibilityRole="button"
            accessibilityLabel="Abrir histórico"
          >
            <Text style={styles.historyButtonText}>Histórico</Text>
          </TouchableOpacity>
        </View>
      </View>

      {builderStep !== null ? (
        <View style={{ flex: 1, backgroundColor: BACKGROUND }}>
          {/* Builder Step indicator */}
          <View style={styles.stepRow}>
            {BUILDER_STEPS.map((label, i) => (
              <View key={i} style={[styles.stepItem, i === BUILDER_STEPS.length - 1 && { flex: 0 }]}>
                <View style={[styles.stepDot, { backgroundColor: i <= builderStep ? colors.gold : colors.border }]}>
                  {i < builderStep
                    ? <Feather name="check" size={12} color={colors.navy} />
                    : <Text style={[styles.stepNum, { color: i === builderStep ? colors.navy : colors.mutedForeground }]}>{i + 1}</Text>
                  }
                </View>
                {i < BUILDER_STEPS.length - 1 && (
                  <View style={[styles.stepLine, { backgroundColor: i < builderStep ? colors.gold : colors.border }]} />
                )}
              </View>
            ))}
          </View>
          <Text style={styles.stepLabel}>{BUILDER_STEPS[builderStep]}</Text>

          {/* Accumulated summary */}
          <View style={styles.builderSummaryBox}>
            <Text style={styles.builderBaseTitle}>{builderConfig.title}</Text>
            <Text style={styles.builderBaseDescription}>{builderConfig.description}</Text>
            {builderConfig.limitations ? (
              <View style={styles.builderLimitationBox}>
                <Feather name="info" size={15} color={colors.gold} />
                <Text style={styles.builderLimitationText}>{builderConfig.limitations}</Text>
              </View>
            ) : null}
            <Text style={styles.builderSummaryTitle}>{t("market_ai.builder_summary")}</Text>
            <Text style={styles.builderSummaryText}>{compileResearchQuestion() || t("market_ai.no_selection")}</Text>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
            {/* Step 0: Categoria */}
            {builderStep === 0 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.stepHint}>Qual categoria você deseja analisar?</Text>
                {builderConfig.categories.map(opt => (
                  <TouchableOpacity
                    key={opt.label}
                    style={[styles.chip, { backgroundColor: builderCategory === opt.label ? `${colors.gold}18` : colors.card, borderColor: builderCategory === opt.label ? colors.gold : colors.border }]}
                    onPress={() => { setBuilderCategory(opt.label); setBuilderStep(1); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: builderCategory === opt.label }}
                  >
                    <View style={styles.builderOptionCopy}>
                      <Text style={[styles.chipText, { color: builderCategory === opt.label ? colors.gold : colors.foreground }]}>{opt.label}</Text>
                      <Text style={styles.builderOptionDescription}>{opt.description}</Text>
                    </View>
                    {builderCategory === opt.label && <Feather name="check" size={14} color={colors.gold} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Step 1: Análise */}
            {builderStep === 1 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.stepHint}>O que você quer analisar?</Text>
                {builderConfig.analyses.map(opt => (
                  <TouchableOpacity
                    key={opt.label}
                    style={[styles.chip, { backgroundColor: builderDim === opt.label ? `${colors.gold}18` : colors.card, borderColor: builderDim === opt.label ? colors.gold : colors.border }]}
                    onPress={() => { setBuilderDim(opt.label); setBuilderStep(2); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: builderDim === opt.label }}
                  >
                    <View style={styles.builderOptionCopy}>
                      <Text style={[styles.chipText, { color: builderDim === opt.label ? colors.gold : colors.foreground }]}>{opt.label}</Text>
                      <Text style={styles.builderOptionDescription}>{opt.description}</Text>
                    </View>
                    {builderDim === opt.label && <Feather name="check" size={14} color={colors.gold} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Step 2: Período */}
            {builderStep === 2 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.stepHint}>Qual período de tempo?</Text>
                {builderConfig.periods.map(opt => (
                  <TouchableOpacity
                    key={opt.label}
                    style={[styles.chip, { backgroundColor: builderPeriod === opt.label ? `${colors.gold}18` : colors.card, borderColor: builderPeriod === opt.label ? colors.gold : colors.border }]}
                    onPress={() => { setBuilderPeriod(opt.label); setBuilderStep(3); }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: builderPeriod === opt.label }}
                  >
                    <View style={styles.builderOptionCopy}>
                      <Text style={[styles.chipText, { color: builderPeriod === opt.label ? colors.gold : colors.foreground }]}>{opt.label}</Text>
                      <Text style={styles.builderOptionDescription}>{opt.description}</Text>
                    </View>
                    {builderPeriod === opt.label && <Feather name="check" size={14} color={colors.gold} />}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Step 3: Métricas */}
            {builderStep === 3 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.stepHint}>Selecione uma ou mais métricas:</Text>
                {builderConfig.metrics.map(opt => {
                  const active = builderMetrics.includes(opt.label);
                  return (
                    <TouchableOpacity
                      key={opt.label}
                      style={[styles.chip, { backgroundColor: active ? `${colors.gold}18` : colors.card, borderColor: active ? colors.gold : colors.border }]}
                      onPress={() => {
                        setBuilderMetrics(prev => active ? prev.filter(m => m !== opt.label) : [...prev, opt.label]);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={styles.builderOptionCopy}>
                        <Text style={[styles.chipText, { color: active ? colors.gold : colors.foreground }]}>{opt.label}</Text>
                        <Text style={styles.builderOptionDescription}>{opt.description}</Text>
                      </View>
                      {active && <Feather name="check" size={14} color={colors.gold} />}
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  style={[styles.builderNextBtn, { opacity: builderMetrics.length > 0 ? 1 : 0.5 }]}
                  disabled={builderMetrics.length === 0}
                  onPress={() => setBuilderStep(4)}
                >
                  <Text style={styles.builderNextBtnText}>Avançar</Text>
                  <Feather name="arrow-right" size={16} color={colors.navy} />
                </TouchableOpacity>
              </View>
            )}

            {/* Step 4: Filtros */}
            {builderStep === 4 && (
              <View style={{ gap: 16 }}>
                <Text style={styles.stepHint}>Quer focar em algum detalhe específico? (Opcional)</Text>
                <TextInput
                  style={[styles.input, { minHeight: 80, maxHeight: 160 }]}
                  value={builderFilters}
                  onChangeText={setBuilderFilters}
                  placeholder={builderConfig.filterPlaceholder}
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                />
                <TouchableOpacity
                  style={styles.builderConfirmBtn}
                  onPress={() => {
                    const q = compileResearchQuestion();
                    closeBuilder();
                    sendMessage(q);
                  }}
                >
                  <Text style={styles.builderConfirmBtnText}>Enviar Pesquisa</Text>
                  <Feather name="send" size={16} color={colors.navy} />
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>

          <View style={[styles.wizardFooter, { paddingBottom: Math.max(botPad, 16), justifyContent: "space-between" }]}>
             <TouchableOpacity style={styles.backStepBtn} onPress={() => {
                if (builderStep > 0) setBuilderStep(builderStep - 1);
                else closeBuilder();
             }}>
               <Feather name={builderStep === 0 ? "x" : "arrow-left"} size={18} color={colors.mutedForeground} />
               <Text style={styles.backStepText}>{builderStep === 0 ? t("common.cancel") : t("common.back")}</Text>
             </TouchableOpacity>
          </View>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior="padding"
          keyboardVerticalOffset={0}
        >
          <FlatList
            ref={flatRef}
            data={messages}
            keyExtractor={m => m.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 16, flexGrow: 1 }}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            ListFooterComponent={sending ? (
              <View style={styles.thinkingRow} accessibilityLiveRegion="polite">
                <View style={styles.aiIcon}>
                  <Feather name="star" size={14} color={GOLD} />
                </View>
                <View style={styles.thinkingBubble}>
                  <ActivityIndicator size="small" color={GOLD} />
                  <Text style={styles.thinkingText}>IA está pensando...</Text>
                </View>
              </View>
            ) : null}
            ListEmptyComponent={() => (
              <View style={styles.emptyChat}>
                <View style={styles.emptyChatIcon}>
                  {introStatus === "loading"
                    ? <ActivityIndicator color={colors.gold} />
                    : <Feather name={introStatus === "error" ? "alert-circle" : "cpu"} size={28} color={colors.gold} />
                  }
                </View>
                <Text style={styles.emptyChatTitle}>
                  {introStatus === "loading"
                    ? t("market_ai.intro_loading")
                    : introStatus === "error" ? t("market_ai.intro_failed") : t("market_ai.ready")}
                </Text>
                <Text style={styles.emptyChatSub}>
                  {introStatus === "loading"
                    ? t("market_ai.intro_loading_sub", { country: filtros.pais })
                    : introStatus === "error"
                      ? t("market_ai.intro_failed_sub")
                      : t("market_ai.intro_ready_sub")}
                </Text>
                {introStatus === "error" && (
                  <TouchableOpacity
                    testID="market-intro-retry"
                    style={styles.filtersRetryButton}
                    onPress={() => void loadBaseIntro(filtros)}
                    accessibilityRole="button"
                  >
                    <Text style={styles.filtersRetryText}>{t("common.retry")}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            renderItem={({ item: msg, index }) => (
              <View>
                <View style={[styles.msgBubble, msg.role === "user" ? styles.msgUser : styles.msgAI]}>
                  {msg.role === "assistant" && msg.id !== "intro" && (
                    <View style={styles.aiIcon}>
                      <Feather name="star" size={14} color={GOLD} />
                    </View>
                  )}
                  {msg.role === "assistant"
                    ? <View style={[styles.assistantBubble, msg.id === "intro" && styles.introMessage]}>
                        {(() => {
                          const cleanedContent = msg.suggestions.length > 0 ? stripSuggestionBlock(msg.content) : msg.content;
                          const { mainText, reading } = splitDataReadingBlock(cleanedContent);
                          return (
                            <>
                              <View style={{ gap: 2 }}>
                                {renderInlineMarkdown(mainText, { intro: msg.id === "intro" })}
                              </View>
                              {reading && (
                                <View style={styles.dataReadingBox}>
                                  <View style={styles.dataReadingHeader}>
                                    <View style={styles.dataReadingIcon}>
                                      <Feather name="arrow-up-right" size={11} color="#8a6a16" />
                                    </View>
                                    <Text style={styles.dataReadingTitle}>{reading.heading.toUpperCase()}</Text>
                                  </View>
                                  <Text style={styles.dataReadingText}>{reading.text}</Text>
                                  <Text style={styles.dataReadingFootnote}>{reading.footnote}</Text>
                                </View>
                              )}
                            </>
                          );
                        })()}
                        {msg.pendingConfirmation && messages[messages.length - 1]?.id === msg.id ? (
                          <View style={styles.confirmationReceipt}>
                            {!msg.retailConfirmation && <>
                              <Text style={styles.confirmationReceiptTitle}>{receiptLabels.receipt}</Text>
                              <Text style={styles.confirmationReceiptNote}>{receiptLabels.note}</Text>
                            </>}
                            <View style={styles.confirmationActions}>
                              <TouchableOpacity
                                accessibilityRole="button"
                                style={[styles.confirmationPrimary, sending && styles.confirmationDisabled]}
                                disabled={sending}
                                onPress={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "confirm", i18n.language), msg.retailConfirmation)}
                              >
                                <Text style={styles.confirmationPrimaryText}>{msg.retailConfirmation ? receiptLabels.confirm.replace(/\s*\(1[^)]*\)/, "") : receiptLabels.confirm}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                accessibilityRole="button"
                                style={[styles.confirmationSecondary, sending && styles.confirmationDisabled]}
                                disabled={sending}
                                onPress={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "change", i18n.language), msg.retailConfirmation)}
                              >
                                <Text style={styles.confirmationSecondaryText}>{receiptLabels.change}</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                accessibilityRole="button"
                                style={[styles.confirmationCancel, sending && styles.confirmationDisabled]}
                                disabled={sending}
                                onPress={() => sendConfirmationAction(confirmationCommand(msg.suggestions, "cancel", i18n.language), msg.retailConfirmation)}
                              >
                                <Text style={styles.confirmationCancelText}>{receiptLabels.cancel}</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        ) : msg.suggestions.length > 0 && (
                          <View style={{ marginTop: 12, gap: 6 }}>
                            {buildMarketAiIntroSuggestionItems(msg.suggestions).map((suggestion, i) => (
                              <TouchableOpacity
                                key={suggestion.key}
                                testID={msg.id === "intro" ? `market-intro-suggestion-${i}` : undefined}
                                style={styles.suggestionChip}
                                onPress={() => sendMessage(suggestion.label)}
                              >
                                <Text style={styles.suggestionText}>{suggestion.label}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        )}
                      </View>
                    : <Text style={styles.userMsgText}>{msg.content}</Text>
                  }
                </View>
                {msg.role === "assistant" && (
                  <View style={{ flexDirection: "row", alignItems: "center", marginLeft: msg.id === "intro" ? 0 : 36, marginTop: 2 }}>
                    {feedbackSent.has(msg.id) ? (
                      <Text style={{ fontSize: 12, color: "#10b981", paddingVertical: 3, paddingHorizontal: 8 }}>✓ obrigado</Text>
                    ) : (
                      <>
                        <TouchableOpacity
                          onPress={() => {
                            if (feedbackSent.has(msg.id)) return;
                            setFeedbackSent(prev => { const s = new Set(prev); s.add(msg.id); return s; });
                            const prevQ = index > 0 ? messages[index - 1]?.content ?? "" : "";
                            guardedFetch(`${API_URL}/market-ai/feedback`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
                              body: JSON.stringify({ session_id: sessionId, question: prevQ, ai_response: msg.content, type: "positive" }),
                            }).catch(() => {});
                          }}
                          style={{ paddingVertical: 3, paddingHorizontal: 8 }}
                        >
                          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>👍</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            if (feedbackSent.has(msg.id)) return;
                            setFeedbackSent(prev => { const s = new Set(prev); s.add(msg.id); return s; });
                            const prevQ = index > 0 ? messages[index - 1]?.content ?? "" : "";
                            guardedFetch(`${API_URL}/market-ai/feedback`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
                              body: JSON.stringify({ session_id: sessionId, question: prevQ, ai_response: msg.content, type: "negative" }),
                            }).catch(() => {});
                          }}
                          style={{ paddingVertical: 3, paddingHorizontal: 8 }}
                        >
                          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>👎</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                )}
              </View>
            )}
          />

          {/* Low credits warning */}
          {lowCredits && credits && credits.remaining <= 0 && (
            <View style={styles.lowCreditsCard}>
              <Feather name="zap-off" size={18} color={colors.gold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.lowCreditsTitle}>Créditos esgotados</Text>
                <Text style={styles.lowCreditsText}>Compre mais créditos para continuar.</Text>
              </View>
              <TouchableOpacity
                style={styles.shopBtn}
                onPress={() => router.push((Platform.OS === "ios" ? "/market-ai-credits" : "/credit-shop") as any)}
              >
                <Text style={styles.shopBtnText}>Comprar</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Builder start button */}
          <View style={{ paddingHorizontal: 16, paddingBottom: 10, alignItems: "flex-start" }}>
            <TouchableOpacity
              style={styles.builderStartBtn}
              onPress={() => {
                const knownCategory = filtros.produtos?.join(", ") ?? "";
                setBuilderStep(knownCategory ? 1 : 0);
                setBuilderCategory(knownCategory);
                setBuilderDim("");
                setBuilderPeriod("");
                setBuilderMetrics([]);
                setBuilderFilters("");
              }}
            >
              <Feather name="layers" size={14} color={colors.gold} />
              <Text style={styles.builderStartBtnText}>Montar pesquisa passo a passo</Text>
            </TouchableOpacity>
          </View>

          {/* Input */}
          <View style={[styles.inputRow, { paddingBottom: Math.max(botPad + 4, 12) }]}>
            <TextInput
              style={styles.input}
              value={question}
              onChangeText={setQuestion}
              placeholder="Pergunte sobre o mercado…"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={500}
              editable={!sending && !isBlocked && !walletLoading && !noCredits}
              onSubmitEditing={() => sendMessage(question)}
            />
            <TouchableOpacity
              style={[styles.sendBtn, { opacity: (!question.trim() || sending || isBlocked || walletLoading || noCredits) ? 0.4 : 1 }]}
              onPress={() => sendMessage(question)}
              disabled={!question.trim() || sending || isBlocked || walletLoading || noCredits}
            >
              {sending
                ? <ActivityIndicator size="small" color={colors.navy} />
                : <Feather name="send" size={18} color={colors.navy} />
              }
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: BACKGROUND },

  // Wizard
  wizardHeader:     { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, backgroundColor: WHITE, borderBottomWidth: 1, borderBottomColor: BORDER },
  wizardTitle:      { fontSize: 17, fontWeight: "800", color: NAVY },
  historyButton:    { minHeight: 34, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  historyButtonText:{ color: NAVY, fontSize: 12, fontWeight: "800", letterSpacing: 0.1 },
  stepRow:          { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 16 },
  stepItem:         { flexDirection: "row", alignItems: "center", flex: 1 },
  stepDot:          { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  stepNum:          { fontSize: 12, fontWeight: "700" },
  stepLine:         { flex: 1, height: 2, marginHorizontal: 4, backgroundColor: BORDER },
  stepLabel:        { fontSize: 18, fontWeight: "800", color: NAVY, paddingHorizontal: 16, marginBottom: 12 },
  stepHint:         { fontSize: 13, color: MUTED, marginBottom: 6 },
  chip:             { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: WHITE, borderWidth: 1.5, borderColor: BORDER, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  chipLarge:        { paddingVertical: 16, gap: 12 },
  chipText:         { fontSize: 14, fontWeight: "600" },
  filtersError:     { alignItems: "center", gap: 10, paddingHorizontal: 20, paddingVertical: 28, backgroundColor: WHITE, borderRadius: 14, borderWidth: 1, borderColor: `${GOLD}66` },
  filtersErrorText: { color: MUTED, fontSize: 13, lineHeight: 19, textAlign: "center" },
  filtersRetryButton: { marginTop: 2, backgroundColor: GOLD, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  filtersRetryText: { color: NAVY, fontSize: 13, fontWeight: "800" },
   marketOption:     { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: WHITE, borderWidth: 1.5, borderColor: BORDER, borderRadius: 14, padding: 14 },
   marketOptionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: SURFACE },
   marketOptionTitle: { fontSize: 15, fontWeight: "800" },
   marketOptionDescription: { color: MUTED, fontSize: 12, lineHeight: 18, marginTop: 4, paddingRight: 4 },
  wizardFooter:     { flexDirection: "row", paddingHorizontal: 16, paddingTop: 12, backgroundColor: BACKGROUND },
  backStepBtn:      { height: 46, paddingHorizontal: 14, borderRadius: 23, backgroundColor: WHITE, borderWidth: 1, borderColor: BORDER, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  backStepText:     { color: MUTED, fontSize: 14, fontWeight: "700" },

  // Chat
  chatHeader:       { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: WHITE, borderBottomWidth: 1, borderBottomColor: BORDER },
  chatHeaderTop:    { flexDirection: "row", alignItems: "center" },
  chatActions:      { flexDirection: "row", alignItems: "flex-start", justifyContent: "flex-end", flexWrap: "wrap", gap: 7, marginTop: 8 },
  chatBackButton:   { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  chatTitle:        { fontSize: 15, fontWeight: "800", color: NAVY },
  chatSubtitle:     { fontSize: 11, color: MUTED, marginTop: 1 },
  creditsBadge:     { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, flexShrink: 0, backgroundColor: SOFT_GOLD, borderWidth: 1, borderColor: `${GOLD}55`, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10 },
  creditsText:      { flexShrink: 0, fontSize: 18, lineHeight: 20, fontWeight: "900", color: GOLD },
  creditsLabel:     { flexShrink: 0, fontSize: 10, fontWeight: "700", color: GOLD },
  buyCreditsButton: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 34, paddingHorizontal: 10, borderRadius: 9, backgroundColor: GOLD },
  buyCreditsButtonText: { color: NAVY, fontSize: 11, fontWeight: "900" },
  emptyChat:        { flex: 1, alignItems: "center", paddingTop: 40, paddingHorizontal: 20, gap: 10 },
  emptyChatIcon:    { width: 64, height: 64, borderRadius: 32, backgroundColor: SOFT_GOLD, alignItems: "center", justifyContent: "center" },
  emptyChatTitle:   { fontSize: 17, fontWeight: "800", color: NAVY },
  emptyChatSub:     { fontSize: 13, color: MUTED, textAlign: "center", lineHeight: 19 },
  suggestionRow:    { flexWrap: "wrap", flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 8 },
  suggestionChip:   { backgroundColor: SOFT_GOLD, borderWidth: 1, borderColor: `${GOLD}40`, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  suggestionText:   { fontSize: 12, color: GOLD, fontWeight: "600" },
  msgBubble:        { flexDirection: "row", gap: 8 },
  msgUser:          { justifyContent: "flex-end" },
  msgAI:            { justifyContent: "flex-start", alignItems: "flex-start" },
  thinkingRow:      { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, marginBottom: 8 },
  thinkingBubble:   { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: WHITE, borderWidth: 1, borderColor: `${GOLD}55`, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10 },
  thinkingText:     { color: NAVY, fontSize: 13, fontWeight: "700" },
  assistantBubble:  { flexShrink: 1, maxWidth: "92%", backgroundColor: WHITE, borderWidth: 1, borderColor: BORDER, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  dataReadingBox:   { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#ded9ca" },
  dataReadingHeader:{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  dataReadingIcon:  { width: 18, height: 18, borderRadius: 5, backgroundColor: `${GOLD}2b`, alignItems: "center", justifyContent: "center" },
  dataReadingTitle: { fontSize: 10, fontWeight: "800", color: "#8a6a16", letterSpacing: 0.5 },
  dataReadingText:  { fontSize: 13.5, lineHeight: 20, color: "#374151" },
  dataReadingFootnote: { marginTop: 6, fontSize: 11, color: MUTED },
  confirmationReceipt: { marginTop: 12, padding: 11, borderRadius: 10, backgroundColor: SOFT_GOLD, borderWidth: 1, borderColor: `${GOLD}55`, gap: 7 },
  confirmationReceiptTitle: { color: NAVY, fontSize: 13, fontWeight: "800" },
  confirmationReceiptNote: { color: MUTED, fontSize: 11, lineHeight: 16 },
  confirmationActions: { gap: 7, marginTop: 3 },
  confirmationPrimary: { minHeight: 42, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  confirmationPrimaryText: { color: NAVY, fontSize: 13, fontWeight: "800", textAlign: "center" },
  confirmationSecondary: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: WHITE, borderWidth: 1, borderColor: BORDER, alignItems: "center", justifyContent: "center" },
  confirmationSecondaryText: { color: NAVY, fontSize: 12, fontWeight: "700", textAlign: "center" },
  confirmationCancel: { minHeight: 36, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  confirmationCancelText: { color: MUTED, fontSize: 12, fontWeight: "700", textAlign: "center" },
  confirmationDisabled: { opacity: 0.55 },
  messageBody:      { color: TEXT, fontSize: 14, lineHeight: 21 },
  introMessage:     { borderColor: `${GOLD}73` },
  introTitle:       { color: NAVY, fontSize: 21, lineHeight: 28, fontWeight: "900", borderBottomWidth: 1, borderBottomColor: `${NAVY}8C`, paddingBottom: 5, marginBottom: 4 },
  introSectionTitle:{ color: NAVY, fontSize: 14, lineHeight: 20, fontWeight: "900", marginTop: 2 },
  introBody:        { color: `${NAVY}D1`, fontSize: 13, lineHeight: 19 },
  introNotice:      { color: INTRO_NOTICE_COLOR, fontWeight: "700", marginTop: 2 },
  introCallout:     { borderWidth: 1, borderColor: `${NAVY}A6`, backgroundColor: SOFT_NAVY, paddingHorizontal: 8, paddingVertical: 6, marginVertical: 2 },
  introCalloutText: { color: `${NAVY}D1`, fontSize: 12, lineHeight: 18 },
  introRule:        { height: 1, backgroundColor: `${NAVY}8C`, marginVertical: 4 },
  aiIcon:           { width: 28, height: 28, borderRadius: 14, backgroundColor: SOFT_GOLD, alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 },
  userMsgText:      { maxWidth: "86%", fontSize: 14, color: NAVY, lineHeight: 20, backgroundColor: GOLD, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, alignSelf: "flex-end" },
  inputRow:         { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 14, paddingTop: 8, backgroundColor: WHITE, borderTopWidth: 1, borderTopColor: BORDER },
  input:            { flex: 1, minHeight: 48, backgroundColor: SURFACE, borderRadius: 24, paddingHorizontal: 16, paddingVertical: 12, color: NAVY, fontSize: 15, lineHeight: 20, maxHeight: 104, borderWidth: 1, borderColor: BORDER },
  sendBtn:          { width: 48, height: 48, borderRadius: 24, backgroundColor: GOLD, alignItems: "center", justifyContent: "center" },
  lowCreditsCard:   { flexDirection: "row", alignItems: "center", gap: 10, margin: 12, padding: 14, backgroundColor: WHITE, borderWidth: 1, borderColor: `${GOLD}40`, borderRadius: 14 },
  lowCreditsTitle:  { fontSize: 13, fontWeight: "700", color: NAVY },
  lowCreditsText:   { fontSize: 12, color: MUTED, marginTop: 2 },
  shopBtn:          { backgroundColor: GOLD, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  shopBtnText:      { fontSize: 13, fontWeight: "700", color: NAVY },
  builderStartBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: SOFT_GOLD, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: `${GOLD}40` },
  builderStartBtnText: { fontSize: 13, fontWeight: "700", color: GOLD },
  builderSummaryBox: { marginHorizontal: 16, marginBottom: 12, padding: 14, backgroundColor: SURFACE, borderRadius: 12, borderWidth: 1, borderColor: BORDER },
  builderBaseTitle: { fontSize: 15, fontWeight: "800", color: NAVY, marginBottom: 3 },
  builderBaseDescription: { fontSize: 12, color: MUTED, lineHeight: 17, marginBottom: 10 },
  builderLimitationBox: { flexDirection: "row", alignItems: "flex-start", gap: 7, backgroundColor: SOFT_GOLD, borderWidth: 1, borderColor: `${GOLD}55`, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 10 },
  builderLimitationText: { flex: 1, fontSize: 11, color: NAVY, lineHeight: 16 },
  builderSummaryTitle: { fontSize: 12, fontWeight: "800", color: NAVY, marginBottom: 4 },
  builderSummaryText: { fontSize: 14, color: TEXT, lineHeight: 20 },
  builderOptionCopy: { flex: 1, paddingRight: 8 },
  builderOptionDescription: { fontSize: 12, color: MUTED, lineHeight: 17, marginTop: 3 },
  builderNextBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GOLD, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  builderNextBtnText: { fontSize: 15, fontWeight: "800", color: NAVY },
  builderConfirmBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: GOLD, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  builderConfirmBtnText: { fontSize: 15, fontWeight: "800", color: NAVY },
});
