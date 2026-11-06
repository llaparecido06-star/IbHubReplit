import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getGuestRevealHeader, getGuestRevealHeaderQuiet } from "@/services/individualGuestTypes";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n";
import {
  ActivityIndicator,
  AppState,
  Dimensions,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ViewToken,
  useWindowDimensions,
  DeviceEventEmitter
} from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { FeedVideo } from "@/components/feed/FeedVideo";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AntDesign, Feather, MaterialCommunityIcons } from "@/components/ui/Icon";
import {
  Defs,
  LinearGradient,
  Line,
  Path,
  Rect,
  Stop,
  Svg,
  Text as SvgText,
} from "react-native-svg";
import { useColors } from "@/hooks/useColors";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import ImportTaxCalculator from "@/components/market/ImportTaxCalculator";
import CalculatorAccessPreview from "@/components/market/CalculatorAccessPreview";
import { CALCULATOR_FEATURE } from "@workspace/import-tax";
import { useAuth, supabase } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { PaywallScreen } from "@/components/ui/PaywallScreen";
import { AdaptiveImage, ReactionPicker, REACTIONS, type ReactionType } from "@/components/feed/PostCard";
import { LinkText } from "@/components/LinkText";
import * as API from "@/services/api";
import { API_URL } from "@/services/api";
import { guardedFetch } from "@/services/api/_shared";
import { compressPostImage } from "@/utils/compressImage";
import { usePaginatedQuery } from "@/hooks/usePaginatedQuery";
import { useMarketFeedBadge } from "@/context/MarketFeedBadgeContext";
import { useImageViewer } from "@/components/ui/ImageViewer";
import ImageViewing from "react-native-image-viewing";

// ─── Types ────────────────────────────────────────────────────────────────────

type Period    = "mes" | "trimestre" | "ano";
type MercadoTab = "idealbi" | "visao" | "inteligencia";

// ─── Ideal.BI Search Mock Data ─────────────────────────────────────────────────
interface WineDistribuidor {
  name: string;
  company_page_id: string | null;
}

interface WineRecord {
  id?: number;
  marcaCompleta: string;
  marcaRelatorio?: string;
  paisDeOrigem?: string;
  distribuidor: string;
  distribuidores: WineDistribuidor[];
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  label: string;
  value: string;
}

type BiSearchMode = "exportador" | "marca" | "importadores" | "produtores" | "precos";
interface BiExpItem  { id: string; name: string; origem_exportador?: string | null; }
interface BiImpItem  { id: string; name: string; segmentos?: string | null; exportadores: { exportador: string; pais: string }[]; }
interface BiProdItem { id: string; name: string; name_fantasia?: string | null; regiao?: string | null; estado?: string | null; }

// ─── Fallback data ─────────────────────────────────────────────────────────────

const FALLBACK: Record<Period, API.MarketOverview> = {
  mes: {
    period: "mes",
    kpis: [
      { label: "Exportações BR",       value: "US$ 3.8M",   period: "Mar/2026",  change: 9.2,  icon: "globe",       description: "Total exportado pelo Brasil em vinhos e derivados. Fonte: IBRAVIN / UVIBRA.",   source: "IBRAVIN",   updatedAt: "2026-04-01" },
      { label: "Importações de Vinho", value: "R$ 185M",    period: "Mar/2026",  change: 6.1,  icon: "trending-up", description: "Total importado pelo Brasil em vinhos de mesa e espumantes. Fonte: SECEX/MDIC.", source: "SECEX/MDIC", updatedAt: "2026-04-01" },
      { label: "Produção Nacional",    value: "29M litros", period: "Mar/2026",  change: 3.5,  icon: "bar-chart-2", description: "Volume total de uvas processadas no Brasil para vinhos. Fonte: IBRAVIN.",         source: "IBRAVIN",   updatedAt: "2026-04-01" },
    ],
    chart_area: {
      exports: [28, 30, 34, 38],
      imports: [68, 71, 77, 82],
      labels:  ["Sem 1", "Sem 2", "Sem 3", "Sem 4"],
      yLabels: ["0", "50", "100", "150", "200"],
    },
    chart_bar: { values: [78, 75, 83, 81], labels: ["Sem 1", "Sem 2", "Sem 3", "Sem 4"] },
    tendencias: [
      { title: "Espumantes brasileiros em alta",       desc: "Crescimento de 22% nas vendas de espumantes nacionais no mês de março.",          change: 22,   pos: true  },
      { title: "Vinhos naturais ganham espaço",        desc: "Segmento de vinhos naturais e orgânicos cresce 15% ao mês.",                       change: 15,   pos: true  },
      { title: "Importação de tintos chilenos recua",  desc: "Queda de 3.2% nas importações de tintos do Chile em relação à semana passada.",    change: -3.2, pos: false },
    ],
    regioes: [
      { rank: 1, name: "Serra Gaúcha",          volume: "15M litros", pct: 51 },
      { rank: 2, name: "Campanha Gaúcha",       volume: "4M litros",  pct: 13 },
      { rank: 3, name: "Vale do São Francisco", volume: "3M litros",  pct: 11 },
      { rank: 4, name: "Planalto Catarinense",  volume: "2M litros",  pct: 6  },
    ],
    variedades: [
      { name: "Merlot",             volume: "3.5M litros", change: 5.1 },
      { name: "Cabernet Sauvignon", volume: "3.2M litros", change: 3.8 },
      { name: "Chardonnay",         volume: "2.3M litros", change: 9.2 },
      { name: "Pinot Noir",         volume: "1.5M litros", change: 2.1 },
    ],
    updated_at: "",
  },
  trimestre: {
    period: "trimestre",
    kpis: [
      { label: "Exportações BR",       value: "US$ 11.2M", period: "Q1 2026",  change: 10.8, icon: "globe",       description: "Total exportado pelo Brasil em vinhos e derivados. Fonte: IBRAVIN / UVIBRA.",   source: "IBRAVIN",   updatedAt: "2026-04-01" },
      { label: "Importações de Vinho", value: "R$ 540M",   period: "Q1 2026",  change: 7.4,  icon: "trending-up", description: "Total importado pelo Brasil em vinhos de mesa e espumantes. Fonte: SECEX/MDIC.", source: "SECEX/MDIC", updatedAt: "2026-04-01" },
      { label: "Produção Nacional",    value: "88M litros",period: "Q1 2026",  change: 4.1,  icon: "bar-chart-2", description: "Volume total de uvas processadas no Brasil para vinhos. Fonte: IBRAVIN.",         source: "IBRAVIN",   updatedAt: "2026-04-01" },
    ],
    chart_area: {
      exports: [30, 34, 38],
      imports: [70, 76, 84],
      labels:  ["Jan", "Fev", "Mar"],
      yLabels: ["0", "150", "300", "450", "600"],
    },
    chart_bar: { values: [78, 82, 85], labels: ["Jan", "Fev", "Mar"] },
    tendencias: [
      { title: "Espumantes brasileiros em alta",       desc: "Crescimento de 18% nas vendas de espumantes nacionais no Q1 2026.",                change: 18,   pos: true  },
      { title: "Vinhos naturais ganham espaço",        desc: "Segmento de vinhos naturais e orgânicos cresce 12% no trimestre.",                  change: 12,   pos: true  },
      { title: "Importação de tintos chilenos recua",  desc: "Queda de 4.1% nas importações de tintos do Chile no Q1 em relação a Q1 anterior.", change: -4.1, pos: false },
    ],
    regioes: [
      { rank: 1, name: "Serra Gaúcha",          volume: "45M litros", pct: 51 },
      { rank: 2, name: "Campanha Gaúcha",       volume: "12M litros", pct: 13 },
      { rank: 3, name: "Vale do São Francisco", volume: "10M litros", pct: 11 },
      { rank: 4, name: "Planalto Catarinense",  volume: "5M litros",  pct: 6  },
    ],
    variedades: [
      { name: "Merlot",             volume: "10.5M litros", change: 4.8 },
      { name: "Cabernet Sauvignon", volume: "9.5M litros",  change: 3.5 },
      { name: "Chardonnay",         volume: "7M litros",    change: 8.9 },
      { name: "Pinot Noir",         volume: "4.5M litros",  change: 1.9 },
    ],
    updated_at: "",
  },
  ano: {
    period: "ano",
    kpis: [
      { label: "Exportações BR",       value: "US$ 42M",     period: "2025",  change: 12.5, icon: "globe",       description: "Total exportado pelo Brasil em vinhos e derivados. Fonte: IBRAVIN / UVIBRA.",   source: "IBRAVIN",   updatedAt: "2026-04-01" },
      { label: "Importações de Vinho", value: "R$ 2.1B",     period: "2025",  change: 8.3,  icon: "trending-up", description: "Total importado pelo Brasil em vinhos de mesa e espumantes. Fonte: SECEX/MDIC.", source: "SECEX/MDIC", updatedAt: "2026-04-01" },
      { label: "Produção Nacional",    value: "350M litros", period: "2025",  change: 4.7,  icon: "bar-chart-2", description: "Volume total de uvas processadas no Brasil para vinhos. Fonte: IBRAVIN.",         source: "IBRAVIN",   updatedAt: "2026-04-01" },
    ],
    chart_area: {
      exports: [32, 35, 38, 44],
      imports: [72, 79, 86, 91],
      labels:  ["Q1", "Q2", "Q3", "Q4"],
      yLabels: ["0", "150", "300", "450", "600"],
    },
    chart_bar: { values: [75, 80, 85, 87], labels: ["Q1", "Q2", "Q3", "Q4"] },
    tendencias: [
      { title: "Espumantes brasileiros em alta",       desc: "Crescimento de 22% nas vendas de espumantes nacionais em 2025, com destaque para a Serra Gaúcha.",  change: 22,   pos: true  },
      { title: "Vinhos naturais ganham espaço",        desc: "Segmento de vinhos naturais e orgânicos cresceu 15% ao ano, impulsionado por consumidores jovens.", change: 15,   pos: true  },
      { title: "Importação de tintos chilenos recua",  desc: "Queda de 3.2% nas importações de tintos do Chile em 2025 em relação ao ano anterior.",              change: -3.2, pos: false },
    ],
    regioes: [
      { rank: 1, name: "Serra Gaúcha",          volume: "180M litros", pct: 51 },
      { rank: 2, name: "Campanha Gaúcha",       volume: "45M litros",  pct: 13 },
      { rank: 3, name: "Vale do São Francisco", volume: "38M litros",  pct: 11 },
      { rank: 4, name: "Planalto Catarinense",  volume: "22M litros",  pct: 6  },
    ],
    variedades: [
      { name: "Merlot",             volume: "42M litros", change: 5.1 },
      { name: "Cabernet Sauvignon", volume: "38M litros", change: 3.8 },
      { name: "Chardonnay",         volume: "28M litros", change: 9.2 },
      { name: "Pinot Noir",         volume: "18M litros", change: 2.1 },
    ],
    updated_at: "",
  },
};

function NetworkPostVideo({ uri, isVisible, onUserPlay, onSwipeNext, onSwipeBack, playToken }: {
  uri: string;
  isVisible: boolean;
  onUserPlay: () => void;
  onSwipeNext?: () => void;
  onSwipeBack?: () => void;
  playToken: number;
}) {
  const { width: screenW } = useWindowDimensions();
  return (
    <FeedVideo
      uri={uri}
      width={screenW - 32}
      isVisible={isVisible}
      onUserPlay={onUserPlay}
      onSwipeNext={onSwipeNext}
      onSwipeBack={onSwipeBack}
      playToken={playToken}
    />
  );
}

function NetworkMediaPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="contain"
      style={{ width: "100%", height: 180, borderRadius: 10, backgroundColor: "#000" } as any}
    />
  );
}

// ─── Area Chart with Tooltips ─────────────────────────────────────────────────

// Abbreviates large numbers for axis labels / tooltips
function fmtShort(v: number): string {
  if (!isFinite(v) || isNaN(v)) return "–";
  const abs = Math.abs(v);
  if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000)     return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000)         return `${(v / 1_000).toFixed(0)}K`;
  return v % 1 === 0 ? String(Math.round(v)) : v.toFixed(1);
}

function AreaChart({ data }: { data: API.MarketChartArea }) {
  const W = 310, H = 140;
  const padL = 44, padR = 12, padT = 12, padB = 24;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const n = data.labels.length;
  const [tooltip, setTooltip] = useState<TooltipState>({ visible: false, x: 0, y: 0, label: "", value: "" });

  // Compute scale dynamically from actual data values
  const allVals = [...data.exports, ...data.imports].filter(v => isFinite(v) && !isNaN(v));
  const rawMax  = allVals.length > 0 ? Math.max(...allVals) : 100;
  const rawMin  = allVals.length > 0 ? Math.min(...allVals) : 0;
  const vPad    = (rawMax - rawMin) * 0.12 || rawMax * 0.12 || 10;
  const minV    = Math.max(0, rawMin - vPad);
  const maxV    = rawMax + vPad;
  const range   = maxV - minV || 1;

  const toX = (i: number) => padL + (n <= 1 ? chartW / 2 : (i / (n - 1)) * chartW);
  const toY = (v: number) => padT + (1 - (v - minV) / range) * chartH;

  // 5 evenly-spaced Y ticks from minV to maxV
  const NUM_Y = 5;
  const yTicks = Array.from({ length: NUM_Y }, (_, i) => minV + (i / (NUM_Y - 1)) * (maxV - minV));

  const exportsPath = data.exports.map((v, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const importsPath = data.imports.map((v, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const importsArea = `${importsPath} L${toX(n - 1).toFixed(1)},${(padT + chartH).toFixed(1)} L${padL},${(padT + chartH).toFixed(1)} Z`;

  const handlePointPress = (series: "exports" | "imports", index: number) => {
    const val = series === "exports" ? data.exports[index] : data.imports[index];
    const seriesLabel = series === "exports" ? "Export." : "Import.";
    const px = toX(index);
    const py = toY(val);
    setTooltip({ visible: true, x: px, y: py, label: `${seriesLabel} · ${data.labels[index]}`, value: fmtShort(val) });
    setTimeout(() => setTooltip(t => ({ ...t, visible: false })), 2500);
  };

  return (
    <Svg width={W} height={H} style={{ overflow: "visible" }}>
      <Defs>
        <LinearGradient id="importGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#ef4444" stopOpacity="0.3" />
          <Stop offset="1" stopColor="#ef4444" stopOpacity="0.03" />
        </LinearGradient>
      </Defs>
      {yTicks.map((tick, i) => {
        const y = toY(tick);
        return (
          <React.Fragment key={i}>
            <Line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e5e7eb" strokeWidth={1} />
            <SvgText x={padL - 4} y={y + 4} fontSize={9} fill="#9ca3af" textAnchor="end">{fmtShort(tick)}</SvgText>
          </React.Fragment>
        );
      })}
      <Path d={importsArea} fill="url(#importGrad)" />
      <Path d={importsPath} fill="none" stroke="#ef4444" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={exportsPath} fill="none" stroke="#c9a84c" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {data.labels.map((lbl, i) => (
        <SvgText key={`xl-${i}`} x={toX(i)} y={H - 4} fontSize={10} fill="#9ca3af" textAnchor="middle">{lbl}</SvgText>
      ))}
      {data.exports.map((_, i) => (
        <Rect key={`exp-hit-${i}`} x={toX(i) - 10} y={toY(data.exports[i]) - 10} width={20} height={20} fill="transparent" onPress={() => handlePointPress("exports", i)} />
      ))}
      {data.imports.map((_, i) => (
        <Rect key={`imp-hit-${i}`} x={toX(i) - 10} y={toY(data.imports[i]) - 10} width={20} height={20} fill="transparent" onPress={() => handlePointPress("imports", i)} />
      ))}
      {data.exports.map((v, i) => (
        <Rect key={`dot-exp-${i}`} x={toX(i) - 5} y={toY(v) - 5} width={10} height={10} rx={5} fill="#c9a84c" />
      ))}
      {data.imports.map((v, i) => (
        <Rect key={`dot-imp-${i}`} x={toX(i) - 5} y={toY(v) - 5} width={10} height={10} rx={5} fill="#ef4444" />
      ))}
      {tooltip.visible && (
        <React.Fragment>
          <Rect x={Math.min(tooltip.x - 40, W - 92)} y={tooltip.y - 38} width={88} height={32} rx={6} fill="#1f2937" opacity={0.92} />
          <SvgText x={Math.min(tooltip.x - 40, W - 92) + 44} y={tooltip.y - 22} fontSize={10} fill="#fff" textAnchor="middle" fontWeight="600">{tooltip.label}</SvgText>
          <SvgText x={Math.min(tooltip.x - 40, W - 92) + 44} y={tooltip.y - 10} fontSize={11} fill="#f9fafb" textAnchor="middle" fontWeight="700">{tooltip.value}</SvgText>
        </React.Fragment>
      )}
    </Svg>
  );
}

// ─── Bar Chart with Tooltips ──────────────────────────────────────────────────

function BarChart({ data }: { data: API.MarketChartBar }) {
  const W = 310, H = 110;
  const padL = 44, padR = 12, padT = 8, padB = 24;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const n = data.values.length;
  const barW = (chartW / Math.max(n, 1)) * 0.55;
  const gap  = chartW / Math.max(n, 1);
  const [tooltip, setTooltip] = useState<TooltipState>({ visible: false, x: 0, y: 0, label: "", value: "" });

  // Compute scale dynamically from actual data values
  const safeVals = data.values.filter(v => isFinite(v) && !isNaN(v));
  const maxV     = safeVals.length > 0 ? Math.max(...safeVals) * 1.1 : 100;

  const toY = (v: number) => padT + (1 - v / maxV) * chartH;

  // 5 evenly-spaced Y ticks from 0 to maxV
  const NUM_Y = 5;
  const yTicks = Array.from({ length: NUM_Y }, (_, i) => (i / (NUM_Y - 1)) * maxV);

  const handleBarPress = (index: number) => {
    const v = data.values[index];
    const x = padL + index * gap + (gap - barW) / 2 + barW / 2;
    const y = toY(v);
    setTooltip({ visible: true, x, y, label: data.labels[index], value: fmtShort(v) });
    setTimeout(() => setTooltip(t => ({ ...t, visible: false })), 2500);
  };

  return (
    <Svg width={W} height={H} style={{ overflow: "visible" }}>
      {yTicks.map((tick, i) => {
        const y = toY(tick);
        return (
          <React.Fragment key={i}>
            <Line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e5e7eb" strokeWidth={1} />
            <SvgText x={padL - 4} y={y + 4} fontSize={9} fill="#9ca3af" textAnchor="end">{fmtShort(tick)}</SvgText>
          </React.Fragment>
        );
      })}
      {data.values.map((v, i) => {
        const barH = Math.max((v / maxV) * chartH, 0);
        const x    = padL + i * gap + (gap - barW) / 2;
        const y    = padT + chartH - barH;
        return (
          <React.Fragment key={i}>
            <Rect x={x} y={y} width={barW} height={barH} rx={4} fill="#c9a84c" onPress={() => handleBarPress(i)} />
            <SvgText x={x + barW / 2} y={H - 6} fontSize={10} fill="#9ca3af" textAnchor="middle">{data.labels[i]}</SvgText>
          </React.Fragment>
        );
      })}
      {tooltip.visible && (() => {
        const tx = Math.min(Math.max(tooltip.x - 30, 0), W - 72);
        const ty = Math.max(tooltip.y - 36, 4);
        return (
          <React.Fragment>
            <Rect x={tx} y={ty} width={64} height={30} rx={6} fill="#1f2937" opacity={0.92} />
            <SvgText x={tx + 32} y={ty + 13} fontSize={10} fill="#fff" textAnchor="middle" fontWeight="600">{tooltip.label}</SvgText>
            <SvgText x={tx + 32} y={ty + 25} fontSize={11} fill="#f9fafb" textAnchor="middle" fontWeight="700">{tooltip.value}</SvgText>
          </React.Fragment>
        );
      })()}
    </Svg>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

interface KPIInfoModal {
  visible: boolean;
  kpi: API.MarketKPI | null;
}

function KPICard({ kpi, colors }: { kpi: API.MarketKPI; colors: any }) {
  const { t } = useTranslation();
  const isPos = kpi.change >= 0;
  const [modal, setModal] = useState<KPIInfoModal>({ visible: false, kpi: null });

  return (
    <>
      <View style={[styles.kpiCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
        <View style={styles.kpiLeft}>
          <View style={[styles.kpiIconBox, { backgroundColor: colors.gold + "18" }]}>
            <Feather name={kpi.icon as any} size={20} color={colors.gold} />
          </View>
          <View>
            <Text style={[styles.kpiLabel,  { color: colors.mutedForeground }]}>{kpi.label}</Text>
            <Text style={[styles.kpiPeriod, { color: colors.mutedForeground }]}>{kpi.period}</Text>
            <Text style={[styles.kpiValue,  { color: colors.navy }]}>{kpi.value}</Text>
          </View>
        </View>
        <View style={styles.kpiRight}>
          <Text style={[styles.kpiChange, { color: isPos ? "#16a34a" : "#dc2626" }]}>
            {isPos ? "↑" : "↓"} {isPos ? "+" : ""}{kpi.change}%
          </Text>
          <TouchableOpacity onPress={() => setModal({ visible: true, kpi })} accessibilityRole="button" accessibilityLabel={t("mercado_screen.kpi_info_label")}>
            <Feather name="info" size={13} color={colors.gold} />
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={modal.visible} transparent animationType="fade">
        <TouchableOpacity
          style={styles.kpiModalOverlay}
          activeOpacity={1}
          onPress={() => setModal({ visible: false, kpi: null })}
        >
          <View style={[styles.kpiModal, { backgroundColor: "#fff" }]}>
            <View style={[styles.kpiModalIconBox, { backgroundColor: colors.gold + "15" }]}>
              <Feather name={(modal.kpi?.icon ?? "info") as any} size={24} color={colors.gold} />
            </View>
            <Text style={[styles.kpiModalTitle, { color: colors.navy }]}>{modal.kpi?.label}</Text>
            <Text style={[styles.kpiModalDesc, { color: colors.mutedForeground }]}>
              {modal.kpi?.description ?? "Indicador de mercado do setor vitivinícola."}
            </Text>
            <View style={[styles.kpiModalDivider, { backgroundColor: colors.border }]} />
            <View style={styles.kpiModalMeta}>
              <Feather name="database" size={12} color={colors.mutedForeground} />
              <Text style={[styles.kpiModalMetaText, { color: colors.mutedForeground }]}>
                {t("mercado_screen.kpi_fonte", { source: modal.kpi?.source ?? "IBRAVIN" })}
              </Text>
            </View>
            {modal.kpi?.updatedAt ? (
              <View style={styles.kpiModalMeta}>
                <Feather name="clock" size={12} color={colors.mutedForeground} />
                <Text style={[styles.kpiModalMetaText, { color: colors.mutedForeground }]}>
                  {t("mercado_screen.kpi_updated", { date: new Date(modal.kpi.updatedAt).toLocaleDateString(i18n.resolvedLanguage ?? i18n.language, { day: "2-digit", month: "short", year: "numeric" }) })}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={[styles.kpiModalCloseBtn, { backgroundColor: colors.navy }]}
              onPress={() => setModal({ visible: false, kpi: null })}
            >
              <Text style={styles.kpiModalCloseBtnText}>{t("mercado_screen.kpi_close")}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

// ─── Slide Viewer Modal ────────────────────────────────────────────────────────

function SlideViewerModal({
  visible,
  presentation,
  onClose,
  colors,
  session,
}: {
  visible: boolean;
  presentation: API.MarketPresentation | null;
  onClose: () => void;
  colors: any;
  session: any;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const [slides, setSlides]   = useState<API.PresentationSlide[]>([]);
  const [total, setTotal]     = useState(0);
  const [unlocked, setUnlocked] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !presentation || !session?.access_token) return;
    setLoading(true);
    setLoadError(null);
    setCurrentIdx(0);
    const token = session.access_token;
    API.triggerPresentationAccess(presentation.id, token).then(() =>
      API.fetchPresentationSlides(presentation.id, token)
    ).then(result => {
      setSlides(result.slides);
      setTotal(result.total);
      setUnlocked(result.unlocked);
      setLoading(false);
    }).catch((error: unknown) => {
      setLoading(false);
      setLoadError(error instanceof API.PresentationApiError ? error.message : "Não foi possível carregar os slides.");
    });
  }, [visible, presentation, session]);

  const retry = () => {
    if (!presentation || !session?.access_token) return;
    setLoading(true);
    setLoadError(null);
    API.fetchPresentationSlides(presentation.id, session.access_token).then(result => {
      setSlides(result.slides);
      setTotal(result.total);
      setUnlocked(result.unlocked);
      setLoading(false);
    }).catch((error: unknown) => {
      setLoading(false);
      setLoadError(error instanceof API.PresentationApiError ? error.message : "Não foi possível carregar os slides.");
    });
  };

  const renderSlide = ({ item, index }: { item: API.PresentationSlide; index: number }) => {
    if (item.locked || !item.url) {
      return (
        <View style={[sliderStyles.slide, { width: screenW }]}>
          <View style={[sliderStyles.lockedSlide, { backgroundColor: colors.background, width: screenW }]}>
            <View style={[sliderStyles.lockIconBox, { backgroundColor: colors.gold + "15" }]}>
              <Feather name="lock" size={36} color={colors.gold} />
            </View>
            <Text style={[sliderStyles.lockedTitle, { color: colors.navy }]}>{t("mercado_screen.slide_locked_title")}</Text>
            <Text style={[sliderStyles.lockedSub, { color: colors.mutedForeground }]}>
              {t("mercado_screen.slide_locked_sub")}
            </Text>
            <View style={[sliderStyles.lockedBadge, { backgroundColor: colors.gold + "15" }]}>
              <Feather name="clock" size={13} color={colors.gold} />
              <Text style={[sliderStyles.lockedBadgeText, { color: colors.gold }]}>{t("mercado_screen.slide_locked_badge")}</Text>
            </View>
          </View>
        </View>
      );
    }

    return (
      <View style={[sliderStyles.slide, { width: screenW }]}>
        <Image
          source={{ uri: item.url }}
          style={[sliderStyles.slideImage, { width: screenW }]}
          resizeMode="contain"
          onError={() => setLoadError("Não foi possível carregar este slide.")}
        />
        <TouchableOpacity
          style={sliderStyles.slideOverlay}
          activeOpacity={1}
          onPress={() => setZoomUrl(item.url)}
          onLongPress={() => {}}
          delayLongPress={50}
        />
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[sliderStyles.container, { backgroundColor: "#000" }]}>
        {/* Header — paddingTop uses real safe area so X is always tappable on iPhone */}
        <View style={[sliderStyles.modalHeader, { backgroundColor: "rgba(0,0,0,0.7)", paddingTop: (insets.top || (Platform.OS === "ios" ? 52 : 20)) + 10 }]}>
          <TouchableOpacity onPress={onClose} style={sliderStyles.closeBtn} hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
            accessibilityRole="button"
            accessibilityLabel={t("mercado_screen.kpi_close")}
          >
            <Feather name="x" size={22} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={sliderStyles.modalTitle} numberOfLines={1}>{presentation?.title}</Text>
            {total > 0 && (
              <Text style={sliderStyles.slideCounter}>
                {t("mercado_screen.slides_available", { unlocked, total })}
              </Text>
            )}
          </View>
          <Text style={sliderStyles.pageIndicator}>
            {slides.length > 0 ? `${currentIdx + 1}/${slides.length}` : ""}
          </Text>
        </View>

        {loading ? (
          <View style={sliderStyles.loadingBox}>
            <ActivityIndicator size="large" color="#c9a84c" />
            <Text style={{ color: "#fff", marginTop: 12, fontSize: 13 }}>{t("mercado_screen.slides_loading")}</Text>
          </View>
        ) : loadError ? (
          <View style={sliderStyles.loadingBox}>
            <Feather name="alert-circle" size={42} color="#f87171" />
            <Text style={{ color: "#fff", marginTop: 12, fontSize: 14, textAlign: "center" }}>{loadError}</Text>
            <TouchableOpacity style={sliderStyles.retryButton} onPress={retry}>
              <Feather name="refresh-cw" size={15} color="#111827" />
              <Text style={sliderStyles.retryText}>Tentar novamente</Text>
            </TouchableOpacity>
          </View>
        ) : slides.length === 0 ? (
          <View style={sliderStyles.loadingBox}>
            <Feather name="image" size={48} color="#4b5563" />
            <Text style={{ color: "#9ca3af", marginTop: 12, fontSize: 14, textAlign: "center" }}>
              {t("mercado_screen.slides_empty")}
            </Text>
          </View>
        ) : (
          <FlatList
            data={slides}
            keyExtractor={(item) => item.slide_id}
            renderItem={renderSlide}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / screenW);
              setCurrentIdx(idx);
            }}
            getItemLayout={(_, index) => ({ length: screenW, offset: screenW * index, index })}
            bounces={false}
          />
        )}
      </View>
      <ImageViewing
        images={zoomUrl ? [{ uri: zoomUrl }] : []}
        imageIndex={0}
        visible={!!zoomUrl}
        onRequestClose={() => setZoomUrl(null)}
        doubleTapToZoomEnabled
        swipeToCloseEnabled
      />
    </Modal>
  );
}

const sliderStyles = StyleSheet.create({
  container:       { flex: 1, backgroundColor: "#000" },
  modalHeader:     { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 14 },
  closeBtn:        { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  modalTitle:      { fontSize: 15, fontWeight: "700", color: "#fff" },
  slideCounter:    { fontSize: 11, color: "#9ca3af", marginTop: 2 },
  pageIndicator:   { fontSize: 13, color: "#9ca3af", fontWeight: "600" },
  loadingBox:      { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  retryButton:     { marginTop: 18, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#c9a84c", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 9 },
  retryText:       { color: "#111827", fontSize: 13, fontWeight: "700" },
  slide:           { flex: 1, alignItems: "center", justifyContent: "center", position: "relative" },
  slideImage:      { flex: 1 },
  slideOverlay:    { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "transparent" },
  lockedSlide:     { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 32 },
  lockIconBox:     { width: 80, height: 80, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  lockedTitle:     { fontSize: 20, fontWeight: "800" },
  lockedSub:       { fontSize: 14, textAlign: "center", lineHeight: 20 },
  lockedBadge:     { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20 },
  lockedBadgeText: { fontSize: 13, fontWeight: "600" },
});

// ─── Apresentações Tab ────────────────────────────────────────────────────────

function ApresentacoesView({ colors, bottomPad, session, isAdmin }: { colors: any; bottomPad: number; session: any; isAdmin?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { hasFeature, isLoading: permLoading } = usePermissions();
  const hasAccess = hasFeature("mercado:apresentacoes") || !!isAdmin;

  const [items, setItems]                   = useState<API.MarketPresentation[]>([]);
  const [loading, setLoading]               = useState(true);
  const [slideCounts, setSlideCounts]       = useState<Record<string, { total: number; unlocked: number }>>({});
  const [viewerPresentation, setViewerPresentation] = useState<API.MarketPresentation | null>(null);
  const [viewerVisible, setViewerVisible]   = useState(false);
  const [brokenCovers, setBrokenCovers] = useState<Set<string>>(new Set());
  const [loadedCovers, setLoadedCovers] = useState<Set<string>>(new Set());

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const token = session?.access_token;

      if (!hasAccess) {
        setLoading(false);
        return () => { active = false; };
      }

      setLoading(true);
      void API.fetchMarketPresentations()
        .then(async data => {
          if (!active) return;
          setItems(data);
          // Cover URLs are short-lived signed URLs. Clear prior failures after
          // every focused refresh so a newly signed URL can render.
          setBrokenCovers(new Set());
          setLoadedCovers(new Set());

          const counts: Record<string, { total: number; unlocked: number }> = {};
          if (token && data.length > 0) {
            await Promise.all(
              data.map(async p => {
                try {
                  const result = await API.fetchPresentationSlides(p.id, token);
                  counts[p.id] = { total: result.total, unlocked: result.unlocked };
                } catch {
                  counts[p.id] = { total: 0, unlocked: 0 };
                }
              }),
            );
          }
          if (active) setSlideCounts(counts);
        })
        .catch(() => {
          if (active) {
            setItems([]);
            setSlideCounts({});
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });

      return () => { active = false; };
    }, [hasAccess, session?.access_token]),
  );

  const openPresentation = (p: API.MarketPresentation) => {
    setViewerPresentation(p);
    setViewerVisible(true);
  };

  if (permLoading) {
    return (
      <View style={styles.apresentacoesEmpty}>
        <ActivityIndicator size="large" color={colors.gold} />
      </View>
    );
  }

  if (!hasAccess) {
    return (
      <PaywallScreen
        featureName={t("mercado_screen.tab_apresentacoes")}
        description={t("mercado_screen.apresentacoes_paywall_desc")}
        requiredPlan="Profissional"
      />
    );
  }

  if (loading) {
    return (
      <View style={styles.apresentacoesEmpty}>
        <ActivityIndicator size="large" color={colors.gold} />
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View style={styles.apresentacoesEmpty}>
        <View style={[styles.apresentacoesIcon, { backgroundColor: colors.background }]}>
          <Feather name="monitor" size={36} color={colors.mutedForeground} />
        </View>
        <Text style={[styles.apresentacoesTitle, { color: colors.navy }]}>
          {t("mercado_screen.apresentacoes_empty_title")}
        </Text>
        <Text style={[styles.apresentacoesSub, { color: colors.mutedForeground }]}>
          {t("mercado_screen.apresentacoes_empty_sub")}
        </Text>
      </View>
    );
  }

  return (
    <>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: bottomPad, rowGap: 14 }} showsVerticalScrollIndicator={false}>
        {/* Admin shortcut */}
        {isAdmin && (
          <TouchableOpacity
            onPress={() => router.push("/admin/slides-mercado" as any)}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.gold + "14", borderWidth: 1, borderColor: colors.gold + "40", borderRadius: 12, padding: 14, marginBottom: 4 }}
            activeOpacity={0.8}
          >
            <Feather name="settings" size={18} color={colors.gold} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.manage_apresentacoes")}</Text>
              <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 2 }}>{t("mercado_screen.manage_apresentacoes_sub")}</Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        {items.map(p => {
          const counts = slideCounts[p.id];
          return (
            <TouchableOpacity
              key={p.id}
              style={[styles.presentCard, { backgroundColor: "#fff", borderColor: colors.border }]}
              onPress={() => {
                const count = slideCounts[p.id];
                if (count && count.total === 0 && p.content_url) {
                  WebBrowser.openBrowserAsync(p.content_url);
                } else {
                  openPresentation(p);
                }
              }}
              onLongPress={() => {}}
              activeOpacity={0.82}
            >
              {p.cover_url && !brokenCovers.has(p.id) ? (
                <View style={styles.presentCoverFrame}>
                  {!loadedCovers.has(p.id) && (
                    <View style={[styles.presentCoverPlaceholder, StyleSheet.absoluteFill, { backgroundColor: colors.gold + "12" }]}>
                      <ActivityIndicator size="small" color={colors.gold} />
                    </View>
                  )}
                  <Image
                    key={p.cover_url}
                    source={{ uri: p.cover_url }}
                    style={[styles.presentCover, { opacity: loadedCovers.has(p.id) ? 1 : 0 }]}
                    contentFit="cover"
                    cachePolicy="none"
                    recyclingKey={p.cover_url}
                    onLoad={() => setLoadedCovers((old) => new Set(old).add(p.id))}
                    onError={() => setBrokenCovers((old) => new Set(old).add(p.id))}
                  />
                </View>
              ) : (
                <View style={[styles.presentCoverPlaceholder, { backgroundColor: colors.gold + "12" }]}>
                  <Feather name="monitor" size={32} color={colors.gold} />
                </View>
              )}
              <View style={styles.presentBody}>
                <Text style={[styles.presentTitle, { color: colors.navy }]}>{p.title}</Text>
                {p.description ? (
                  <Text style={[styles.presentDesc, { color: colors.mutedForeground }]} numberOfLines={3}>{p.description}</Text>
                ) : null}
                <View style={styles.presentFooter}>
                  {counts && counts.total > 0 ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <Feather name="layers" size={13} color={colors.gold} />
                      <Text style={[styles.presentLink, { color: colors.gold }]}>
                        {t("mercado_screen.slides_available", { unlocked: counts.unlocked, total: counts.total })}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                      <Feather name="monitor" size={13} color={colors.gold} />
                      <Text style={[styles.presentLink, { color: colors.gold }]}>{t("mercado_screen.ver_apresentacao")}</Text>
                    </View>
                  )}
                  <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <SlideViewerModal
        visible={viewerVisible}
        presentation={viewerPresentation}
        onClose={() => setViewerVisible(false)}
        colors={colors}
        session={session}
      />
    </>
  );
}

// ─── Ideal.BI Busca com IA ────────────────────────────────────────────────────

// ── BiMobileExportadorSearch ───────────────────────────────────────────────────
function BiMobileExportadorSearch({ colors, onCreditsUpdate, onSpecialCreditsUpdate, specialCredits, isBlocked }: { colors: ReturnType<typeof useColors>; onCreditsUpdate?: (remaining: number) => void; onSpecialCreditsUpdate?: (remaining: number) => void; specialCredits?: number | null; isBlocked?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const authH = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (session?.access_token) h.Authorization = `Bearer ${session.access_token}`;
    return h;
  };

  const [q, setQ]                   = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searching, setSearching]   = useState(false);
  const [items, setItems]           = useState<BiExpItem[]>([]);
  const [total, setTotal]           = useState(0);
  const [searched, setSearched]     = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [importadoresMap, setImportadoresMap] = useState<Record<string, { name: string; company_page_id: string | null }[]>>({});
  const [impLoadingSet, setImpLoadingSet]     = useState<Set<string>>(new Set());
  const [impNoCreditsSet, setImpNoCreditsSet] = useState<Set<string>>(new Set());
  type RevealedKpisExp = { fob_usd: string | null; cx9l: string | null; usd_por_cx9l: string | null; periodo: string | null };
  const [revealedMap, setRevealedMap]         = useState<Record<string, RevealedKpisExp>>({});
  const [revealingId, setRevealingId]         = useState<string | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const specialExhausted = specialCredits != null && specialCredits <= 0;


  useEffect(() => {
    const val = q.trim();
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (val.length < 2) { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(async () => {
      try {
        const res = await guardedFetch(`${API_URL}/wine-imports/bi-suggestions/exportadores?q=${encodeURIComponent(val)}`, { headers: authH() });
        if (!res.ok) return;
        const json = await res.json() as { suggestions: string[] };
        setSuggestions(json.suggestions ?? []);
      } catch {}
    }, 300);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [q]);

  const spellCheck = async (sq: string) => {
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/spell-correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ query: sq, context: "exportador" }),
      });
      if (!res.ok) return;
      const data = await res.json() as { corrected: string | null };
      if (data.corrected && data.corrected.toLowerCase() !== sq.toLowerCase()) setSuggestion(data.corrected);
    } catch {}
  };

  const doSearch = async (sq: string) => {
    if (isBlocked) return;
    if (!sq.trim() || searchingRef.current) return;
    searchingRef.current = true;
    setSuggestion(null);
    setSuggestions([]); setSearching(true); setItems([]); setSearched(false); setError(null);
    void spellCheck(sq);
    try {
      const params = new URLSearchParams({ q: sq, limit: "20", offset: "0" });
      const res = await guardedFetch(`${API_URL}/wine-imports/bi-search/exportadores?${params}`, { headers: authH() });
      if (!res.ok) { setError(t("mercado_screen.bi_error_search")); }
      else {
        const data = await res.json() as { items: BiExpItem[]; total: number; credits_remaining: number; credits_total: number };
        setItems(data.items); setTotal(data.total); setSearched(true);
        if (data.credits_remaining !== undefined) onCreditsUpdate?.(data.credits_remaining);
      }
    } catch { setError(t("mercado_screen.bi_error_connection")); }
    finally { setSearching(false); searchingRef.current = false; }
  };

  const loadImps = async (name: string, id: string) => {
    if (importadoresMap[id]) return;
    setImpLoadingSet(prev => new Set(prev).add(id));
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/exportador-importadores?nome=${encodeURIComponent(name)}`, { headers: authH() });
      if (res.status === 402) {
        onCreditsUpdate?.(0);
        setImpNoCreditsSet(prev => new Set(prev).add(id));
      } else if (res.ok) {
        const data = await res.json() as { importadores: { name: string; company_page_id: string | null }[]; credits_remaining: number | null };
        setImportadoresMap(prev => ({ ...prev, [id]: data.importadores }));
        setImpNoCreditsSet(prev => { const s = new Set(prev); s.delete(id); return s; });
        if (data.credits_remaining !== null && data.credits_remaining !== undefined) onCreditsUpdate?.(data.credits_remaining);
      }
    } catch {}
    setImpLoadingSet(prev => { const s = new Set(prev); s.delete(id); return s; });
  };

  const revealData = async (name: string) => {
    setRevealingId(name);
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/bi/exportadores/reveal`, {
        method: "POST",
        headers: { ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}), "Content-Type": "application/json", ...getGuestRevealHeader() },
        body: JSON.stringify({ name }),
      });
      if (res.status === 402) { onSpecialCreditsUpdate?.(0); }
      else if (res.ok) {
        const data = await res.json() as { kpis: RevealedKpisExp; credits_remaining: number | null; credits_total: number };
        setRevealedMap(prev => ({ ...prev, [name]: data.kpis }));
        if (data.credits_remaining !== null) { onSpecialCreditsUpdate?.(data.credits_remaining); }
      }
    } catch {}
    setRevealingId(null);
  };

  return (
    <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, paddingVertical: 4 }}>
          <Text style={{ fontSize: 16, marginRight: 6 }}>🌐</Text>
          <TextInput value={q} onChangeText={setQ}
            placeholder={t("mercado_screen.bi_exp_placeholder")}
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 12 }}
            editable={!searching && !isBlocked}
            onSubmitEditing={() => doSearch(q)} returnKeyType="search" />
          {!!q && <TouchableOpacity onPress={() => { setQ(""); setItems([]); setSearched(false); setSuggestions([]); setSuggestion(null); }} style={{ padding: 8 }}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>}
        </View>
        <TouchableOpacity onPress={() => doSearch(q)} disabled={!q.trim() || searching || isBlocked}
          style={{ paddingHorizontal: 16, borderRadius: 14, justifyContent: "center", backgroundColor: !q.trim() || searching || isBlocked ? colors.border : colors.navy }}>
          {searching ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{t("mercado_screen.bi_search_btn")}</Text>}
        </TouchableOpacity>
      </View>

      {suggestions.length > 0 && !searching && (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          {suggestions.map((s, i) => (
            <TouchableOpacity key={s} onPress={() => { setQ(s); setSuggestions([]); void doSearch(s); }} activeOpacity={0.7}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
              <Text style={{ fontSize: 15 }}>🌐</Text>
              <Text style={{ flex: 1, fontSize: 14, color: colors.navy, fontWeight: "500" }} numberOfLines={1}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!!suggestion && (
        <TouchableOpacity
          onPress={() => { setQ(suggestion); setSuggestion(null); void doSearch(suggestion); }}
          activeOpacity={0.8}
          style={{ backgroundColor: "#f0f4ff", borderWidth: 1, borderColor: colors.navy + "30", borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Feather name="edit-2" size={14} color={colors.navy} />
          <Text style={{ flex: 1, fontSize: 13, color: colors.navy }}>
            {t("mercado_screen.bi_did_you_mean", { suggestion })}
          </Text>
          <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
        </TouchableOpacity>
      )}
      {!!error && (
        <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fca5a5", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Feather name="alert-circle" size={16} color="#dc2626" />
          <Text style={{ flex: 1, fontSize: 13, color: "#dc2626" }}>{error}</Text>
        </View>
      )}
      {!searched && !searching && suggestions.length === 0 && !error && (
        <View style={{ backgroundColor: colors.gold + "10", borderWidth: 1, borderColor: colors.gold + "30", borderRadius: 12, padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.bi_exp_how_title")}</Text>
          <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19 }}>
            {t("mercado_screen.bi_exp_how_text")}
          </Text>
        </View>
      )}

      {searching && (
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={{ color: colors.mutedForeground, marginTop: 8, fontSize: 13 }}>{t("mercado_screen.bi_exp_searching")}</Text>
        </View>
      )}

      {searched && !searching && (<>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.bi_exp_count", { count: total })}</Text>
        </View>

        {items.length === 0 && (
          <View style={{ backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 24, alignItems: "center" }}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>🌐</Text>
            <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 4 }}>{t("mercado_screen.bi_no_results_title")}</Text>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center" }}>{t("mercado_screen.bi_exp_no_result_sub")}</Text>
          </View>
        )}

        {items.map(m => {
          const isOpen    = expandedId === m.id;
          const imps      = importadoresMap[m.id];
          const impLoading = impLoadingSet.has(m.id);
          const impNoCredits = impNoCreditsSet.has(m.id);
          const revealed  = revealedMap[m.name];
          return (
            <View key={m.id} style={{ backgroundColor: "#fff", borderWidth: 1.5, borderColor: isOpen ? colors.gold : colors.border, borderRadius: 16, overflow: "hidden" }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 16 }}>
                <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.gold + "14", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 22 }}>🌐</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy }}>{m.name}</Text>
                    <View style={{ backgroundColor: colors.gold + "15", borderWidth: 1, borderColor: colors.gold + "35", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 }}>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: colors.gold }}>EXPORTADOR</Text>
                    </View>
                  </View>
                  {!!m.origem_exportador && <Text style={{ fontSize: 12, color: colors.mutedForeground }}>🌍 {m.origem_exportador}</Text>}
                </View>
                <TouchableOpacity
                  onPress={() => { const next = isOpen ? null : m.id; setExpandedId(next); if (next) void loadImps(m.name, m.id); }}
                  style={{ borderWidth: 1.5, borderColor: isOpen ? colors.gold : colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: isOpen ? colors.gold + "15" : "transparent" }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: isOpen ? colors.gold : colors.mutedForeground }}>{isOpen ? t("mercado_screen.bi_exp_close") : t("mercado_screen.bi_exp_see")}</Text>
                </TouchableOpacity>
              </View>

              {isOpen && (
                <View style={{ borderTopWidth: 1, borderTopColor: colors.gold + "40", padding: 14, backgroundColor: colors.gold + "06" }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.gold, letterSpacing: 0.7, marginBottom: 8 }}>{t("mercado_screen.bi_exp_who_imports")}</Text>
                  {impLoading
                    ? <ActivityIndicator size="small" color={colors.gold} />
                    : impNoCredits
                    ? <Text style={{ fontSize: 12, fontWeight: "700", color: colors.wine }}>{t("mercado_screen.bi_exp_no_credits")}</Text>
                    : !imps || imps.length === 0
                      ? <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.bi_exp_no_importers")}</Text>
                      : <View style={{ gap: 6 }}>
                          {imps.map((d, i) => (
                            <TouchableOpacity key={i} disabled={!d.company_page_id}
                              onPress={() => d.company_page_id && router.push(`/empresa/${d.company_page_id}` as any)}
                              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={{ fontSize: 16 }}>📦</Text>
                              <Text style={{ fontSize: 14, fontWeight: "700", color: d.company_page_id ? colors.gold : colors.navy, textDecorationLine: d.company_page_id ? "underline" : "none" }}>{d.name}</Text>
                              {!!d.company_page_id && <Feather name="external-link" size={12} color={colors.gold} />}
                            </TouchableOpacity>
                          ))}
                        </View>
                  }
                  <View style={{ borderTopWidth: 1, borderTopColor: colors.border, marginTop: 14, paddingTop: 14 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.gold, letterSpacing: 0.7, marginBottom: 10 }}>{t("mercado_screen.bi_exp_financial")}</Text>

                    <View style={{ flexDirection: "row", gap: 8, marginBottom: revealed ? 0 : 12 }}>
                      {([
                        { label: "FOB US$",   value: revealed?.fob_usd,      icon: "💵" },
                        { label: "Vol. CX9L", value: revealed?.cx9l,         icon: "📦" },
                        { label: "US$/CX9L",  value: revealed?.usd_por_cx9l, icon: "📈" },
                      ]).map(kpi => (
                        <View key={kpi.label} style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, alignItems: "center" }}>
                          <Text style={{ fontSize: 16, marginBottom: 2 }}>{kpi.icon}</Text>
                          {kpi.value != null
                            ? <Text style={{ fontSize: 12, fontWeight: "900", color: colors.navy }}>{kpi.value}</Text>
                            : <Text style={{ fontSize: 16, fontWeight: "900", color: colors.mutedForeground, letterSpacing: 2 }}>••••</Text>}
                          <Text style={{ fontSize: 9, color: colors.mutedForeground, marginTop: 2, textAlign: "center" }}>{kpi.label}</Text>
                        </View>
                      ))}
                    </View>

                    {revealed?.periodo && (
                      <Text style={{ fontSize: 9, color: colors.mutedForeground, marginTop: 6 }}>Período: {revealed.periodo}</Text>
                    )}

                    {!revealed && (
                      <TouchableOpacity
                        onPress={() => void revealData(m.name)}
                        disabled={revealingId === m.name || specialExhausted}
                        style={{ paddingVertical: 10, paddingHorizontal: 20, borderRadius: 10, alignItems: "center", backgroundColor: specialExhausted ? "#e5e7eb" : colors.navy, opacity: revealingId === m.name ? 0.7 : 1 }}>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: specialExhausted ? colors.mutedForeground : "#fff" }}>
                          {revealingId === m.name ? t("mercado_screen.bi_exp_revealing") : specialExhausted ? t("mercado_screen.bi_exp_no_credits") : t("mercado_screen.bi_exp_reveal_btn")}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </>)}
    </View>
  );
}

// ── BiMobileImportadoresSearch ─────────────────────────────────────────────────
function BiMobileImportadoresSearch({ colors, onCreditsUpdate, isBlocked }: { colors: ReturnType<typeof useColors>; onCreditsUpdate?: (remaining: number) => void; isBlocked?: boolean }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const authH = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (session?.access_token) h.Authorization = `Bearer ${session.access_token}`;
    return h;
  };

  const [q, setQ]                   = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searching, setSearching]   = useState(false);
  const [items, setItems]           = useState<BiImpItem[]>([]);
  const [total, setTotal]           = useState(0);
  const [searched, setSearched]     = useState(false);
  const [credits, setCredits]       = useState<number | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [revealedMap, setRevealedMap] = useState<Record<string, { exportador: string; pais: string }[]>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const exhausted = credits !== null && credits <= 0;

  useEffect(() => {
    const val = q.trim();
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (val.length < 2) { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(async () => {
      try {
        const res = await guardedFetch(`${API_URL}/wine-imports/bi-suggestions/importadores?q=${encodeURIComponent(val)}`, { headers: authH() });
        if (!res.ok) return;
        const json = await res.json() as { suggestions: string[] };
        setSuggestions(json.suggestions ?? []);
      } catch {}
    }, 300);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [q]);

  const spellCheck = async (sq: string) => {
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/spell-correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ query: sq, context: "importador" }),
      });
      if (!res.ok) return;
      const data = await res.json() as { corrected: string | null };
      if (data.corrected && data.corrected.toLowerCase() !== sq.toLowerCase()) setSuggestion(data.corrected);
    } catch {}
  };

  const doSearch = async (sq: string) => {
    if (isBlocked) return;
    if (!sq.trim() || searchingRef.current) return;
    searchingRef.current = true;
    setSuggestion(null);
    setSuggestions([]); setSearching(true); setItems([]); setSearched(false); setError(null);
    void spellCheck(sq);
    try {
      const params = new URLSearchParams({ q: sq, limit: "20", offset: "0" });
      const res = await guardedFetch(`${API_URL}/wine-imports/bi-search/importadores?${params}`, { headers: authH() });
      if (!res.ok) { setError(t("mercado_screen.bi_error_search")); }
      else {
        const data = await res.json() as { items: BiImpItem[]; total: number; credits_remaining: number; credits_total: number };
        setItems(data.items); setTotal(data.total); setSearched(true);
        if (data.credits_remaining !== undefined) { setCredits(data.credits_remaining); onCreditsUpdate?.(data.credits_remaining); }
      }
    } catch { setError(t("mercado_screen.bi_error_connection")); }
    finally { setSearching(false); searchingRef.current = false; }
  };

  const revealImp = async (importadorId: string, importadorName: string) => {
    if (revealedMap[importadorId] || revealingId === importadorId) return;
    setRevealingId(importadorId);
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/bi/importadores/reveal`, {
        method: "POST",
        headers: { ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}), "Content-Type": "application/json", ...getGuestRevealHeader() },
        body: JSON.stringify({ importador_name: importadorName }),
      });
      if (res.status === 402) { setCredits(0); }
      else if (res.ok) {
        const data = await res.json() as { exportadores: { exportador: string; pais: string }[]; credits_remaining: number };
        setRevealedMap(prev => ({ ...prev, [importadorId]: data.exportadores }));
        if (data.credits_remaining !== undefined) { setCredits(data.credits_remaining); onCreditsUpdate?.(data.credits_remaining); }
      }
    } catch {}
    setRevealingId(null);
  };

  return (
    <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1.5, borderColor: exhausted ? "#fca5a5" : colors.border, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, paddingVertical: 4 }}>
          <Text style={{ fontSize: 16, marginRight: 6 }}>📦</Text>
          <TextInput value={q} onChangeText={setQ}
            placeholder={exhausted ? t("mercado_screen.bi_credits_exhausted") : t("mercado_screen.bi_imp_placeholder")}
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 12 }}
            editable={!exhausted && !searching && !isBlocked} onSubmitEditing={() => doSearch(q)} returnKeyType="search" />
          {!!q && <TouchableOpacity onPress={() => { setQ(""); setItems([]); setSearched(false); setSuggestions([]); setSuggestion(null); }} style={{ padding: 8 }}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>}
        </View>
        <TouchableOpacity onPress={() => doSearch(q)} disabled={!q.trim() || searching || exhausted || isBlocked}
          style={{ paddingHorizontal: 16, borderRadius: 14, justifyContent: "center", backgroundColor: !q.trim() || searching || exhausted || isBlocked ? colors.border : colors.navy }}>
          {searching ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{t("mercado_screen.bi_search_btn")}</Text>}
        </TouchableOpacity>
      </View>

      {suggestions.length > 0 && !searching && (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          {suggestions.map((s, i) => (
            <TouchableOpacity key={s} onPress={() => { setQ(s); setSuggestions([]); void doSearch(s); }} activeOpacity={0.7}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
              <Text style={{ fontSize: 15 }}>📦</Text>
              <Text style={{ flex: 1, fontSize: 14, color: colors.navy, fontWeight: "500" }} numberOfLines={1}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!!suggestion && (
        <TouchableOpacity
          onPress={() => { setQ(suggestion); setSuggestion(null); void doSearch(suggestion); }}
          activeOpacity={0.8}
          style={{ backgroundColor: "#f0f4ff", borderWidth: 1, borderColor: colors.navy + "30", borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Feather name="edit-2" size={14} color={colors.navy} />
          <Text style={{ flex: 1, fontSize: 13, color: colors.navy }}>
            {t("mercado_screen.bi_did_you_mean", { suggestion })}
          </Text>
          <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
        </TouchableOpacity>
      )}
      {!!error && (
        <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fca5a5", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Feather name="alert-circle" size={16} color="#dc2626" />
          <Text style={{ flex: 1, fontSize: 13, color: "#dc2626" }}>{error}</Text>
        </View>
      )}
      {!searched && !searching && suggestions.length === 0 && !error && (
        <View style={{ backgroundColor: colors.gold + "10", borderWidth: 1, borderColor: colors.gold + "30", borderRadius: 12, padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.bi_imp_how_title")}</Text>
          <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19 }}>
            {t("mercado_screen.bi_imp_how_text")}
          </Text>
        </View>
      )}

      {searching && (
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={{ color: colors.mutedForeground, marginTop: 8, fontSize: 13 }}>{t("mercado_screen.bi_imp_searching")}</Text>
        </View>
      )}

      {searched && !searching && (<>
        <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.bi_imp_count", { count: total })}</Text>
        {items.length === 0 && (
          <View style={{ backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 24, alignItems: "center" }}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>📦</Text>
            <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 4 }}>{t("mercado_screen.bi_no_results_title")}</Text>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center" }}>{t("mercado_screen.bi_imp_no_result_sub")}</Text>
          </View>
        )}
        {items.map(m => {
          const revealed = revealedMap[m.id];
          const isRevealing = revealingId === m.id;
          return (
            <View key={m.id} style={{ backgroundColor: "#fff", borderWidth: 1.5, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
                <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.gold + "14", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 22 }}>📦</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 6 }}>{m.name}</Text>
                  {!!m.segmentos && (
                    <View style={{ backgroundColor: colors.gold + "12", borderWidth: 1, borderColor: colors.gold + "35", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 3, alignSelf: "flex-start" }}>
                      <Text style={{ fontSize: 11, fontWeight: "600", color: colors.navy }}>{m.segmentos}</Text>
                    </View>
                  )}
                </View>
                <View style={{ backgroundColor: colors.gold + "15", borderWidth: 1, borderColor: colors.gold + "35", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: colors.gold }}>IMPORTADOR</Text>
                </View>
              </View>
              {/* Importa de — revealed on click */}
              <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                {revealed ? (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.mutedForeground, letterSpacing: 0.6 }}>{t("mercado_screen.bi_imp_imports_from")}</Text>
                    {revealed.length === 0 ? (
                      <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Sem dados disponíveis.</Text>
                    ) : revealed.map((e, i) => (
                      <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={{ fontSize: 14 }}>🌍</Text>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{e.exportador}</Text>
                        <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{e.pais}</Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => void revealImp(m.id, m.name)}
                    disabled={isRevealing || exhausted}
                    activeOpacity={0.75}
                    style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1.5, borderColor: exhausted ? "#fca5a5" : colors.gold, backgroundColor: "transparent" }}
                  >
                    {isRevealing
                      ? <ActivityIndicator size="small" color={colors.gold} />
                      : <><Text style={{ fontSize: 13 }}>🔑</Text><Text style={{ fontSize: 12, fontWeight: "700", color: exhausted ? "#dc2626" : colors.gold }}>{exhausted ? t("mercado_screen.bi_error_exhausted") : t("mercado_screen.bi_ver_dados")}</Text></>
                    }
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
      </>)}
    </View>
  );
}

// ── BiMobileProdutoresSearch ───────────────────────────────────────────────────
function BiMobileProdutoresSearch({ colors, onCreditsUpdate, isBlocked }: { colors: ReturnType<typeof useColors>; onCreditsUpdate?: (remaining: number) => void; isBlocked?: boolean }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const authH = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (session?.access_token) h.Authorization = `Bearer ${session.access_token}`;
    return h;
  };

  const [q, setQ]                   = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searching, setSearching]   = useState(false);
  const [items, setItems]           = useState<BiProdItem[]>([]);
  const [total, setTotal]           = useState(0);
  const [searched, setSearched]     = useState(false);
  const [credits, setCredits]       = useState<number | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const exhausted = credits !== null && credits <= 0;

  useEffect(() => {
    const val = q.trim();
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (val.length < 2) { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(async () => {
      try {
        const res = await guardedFetch(`${API_URL}/wine-imports/bi-suggestions/produtores?q=${encodeURIComponent(val)}`, { headers: authH() });
        if (!res.ok) return;
        const json = await res.json() as { suggestions: string[] };
        setSuggestions(json.suggestions ?? []);
      } catch {}
    }, 300);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [q]);

  const spellCheck = async (sq: string) => {
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/spell-correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authH() },
        body: JSON.stringify({ query: sq, context: "produtor" }),
      });
      if (!res.ok) return;
      const data = await res.json() as { corrected: string | null };
      if (data.corrected && data.corrected.toLowerCase() !== sq.toLowerCase()) setSuggestion(data.corrected);
    } catch {}
  };

  const doSearch = async (sq: string) => {
    if (isBlocked) return;
    if (!sq.trim() || searchingRef.current) return;
    searchingRef.current = true;
    setSuggestion(null);
    setSuggestions([]); setSearching(true); setItems([]); setSearched(false); setError(null);
    void spellCheck(sq);
    try {
      const params = new URLSearchParams({ q: sq, limit: "20", offset: "0" });
      const res = await guardedFetch(`${API_URL}/wine-imports/bi-search/produtores?${params}`, { headers: authH() });
      if (res.status === 402) { setCredits(0); setError(t("mercado_screen.bi_error_exhausted")); }
      else if (!res.ok) { setError(t("mercado_screen.bi_error_search")); }
      else {
        const data = await res.json() as { items: BiProdItem[]; total: number; credits_remaining: number; credits_total: number };
        setItems(data.items); setTotal(data.total); setSearched(true);
        if (data.credits_remaining !== undefined) { setCredits(data.credits_remaining); onCreditsUpdate?.(data.credits_remaining); }
      }
    } catch { setError(t("mercado_screen.bi_error_connection")); }
    finally { setSearching(false); searchingRef.current = false; }
  };

  return (
    <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1.5, borderColor: exhausted ? "#fca5a5" : colors.border, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, paddingVertical: 4 }}>
          <Text style={{ fontSize: 16, marginRight: 6 }}>🍇</Text>
          <TextInput value={q} onChangeText={setQ}
            placeholder={exhausted ? t("mercado_screen.bi_credits_exhausted") : t("mercado_screen.bi_prod_placeholder")}
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 12 }}
            editable={!exhausted && !searching && !isBlocked} onSubmitEditing={() => doSearch(q)} returnKeyType="search" />
          {!!q && <TouchableOpacity onPress={() => { setQ(""); setItems([]); setSearched(false); setSuggestions([]); setSuggestion(null); }} style={{ padding: 8 }}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>}
        </View>
        <TouchableOpacity onPress={() => doSearch(q)} disabled={!q.trim() || searching || exhausted || isBlocked}
          style={{ paddingHorizontal: 16, borderRadius: 14, justifyContent: "center", backgroundColor: !q.trim() || searching || exhausted || isBlocked ? colors.border : colors.navy }}>
          {searching ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{t("mercado_screen.bi_search_btn")}</Text>}
        </TouchableOpacity>
      </View>

      {suggestions.length > 0 && !searching && (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          {suggestions.map((s, i) => (
            <TouchableOpacity key={s} onPress={() => { setQ(s); setSuggestions([]); void doSearch(s); }} activeOpacity={0.7}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
              <Text style={{ fontSize: 15 }}>🍇</Text>
              <Text style={{ flex: 1, fontSize: 14, color: colors.navy, fontWeight: "500" }} numberOfLines={1}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {!!suggestion && (
        <TouchableOpacity
          onPress={() => { setQ(suggestion); setSuggestion(null); void doSearch(suggestion); }}
          activeOpacity={0.8}
          style={{ backgroundColor: "#f0f4ff", borderWidth: 1, borderColor: colors.navy + "30", borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Feather name="edit-2" size={14} color={colors.navy} />
          <Text style={{ flex: 1, fontSize: 13, color: colors.navy }}>
            {t("mercado_screen.bi_did_you_mean", { suggestion })}
          </Text>
          <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
        </TouchableOpacity>
      )}
      {!!error && (
        <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fca5a5", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Feather name="alert-circle" size={16} color="#dc2626" />
          <Text style={{ flex: 1, fontSize: 13, color: "#dc2626" }}>{error}</Text>
        </View>
      )}
      {!searched && !searching && suggestions.length === 0 && !error && (
        <View style={{ backgroundColor: colors.gold + "10", borderWidth: 1, borderColor: colors.gold + "30", borderRadius: 12, padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.bi_prod_how_title")}</Text>
          <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19 }}>
            {t("mercado_screen.bi_prod_how_text")}
          </Text>
        </View>
      )}

      {searching && (
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={{ color: colors.mutedForeground, marginTop: 8, fontSize: 13 }}>{t("mercado_screen.bi_prod_searching")}</Text>
        </View>
      )}

      {searched && !searching && (<>
        <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.bi_prod_count", { count: total })}</Text>
        {items.length === 0 && (
          <View style={{ backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 24, alignItems: "center" }}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>🍇</Text>
            <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 4 }}>{t("mercado_screen.bi_no_results_title")}</Text>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center" }}>{t("mercado_screen.bi_prod_no_result_sub")}</Text>
          </View>
        )}
        {items.map(m => (
          <View key={m.id} style={{ backgroundColor: "#fff", borderWidth: 1.5, borderColor: colors.border, borderRadius: 16, padding: 16, flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: "#72203712", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 22 }}>🍇</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 2 }}>{m.name}</Text>
              {!!m.name_fantasia && <Text style={{ fontSize: 12, color: colors.mutedForeground, marginBottom: 8 }}>{m.name_fantasia}</Text>}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {!!m.regiao && (
                  <View style={{ backgroundColor: colors.gold + "12", borderWidth: 1, borderColor: colors.gold + "35", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 11, fontWeight: "600", color: colors.navy }}>📍 {m.regiao}</Text>
                  </View>
                )}
                {!!m.estado && (
                  <View style={{ backgroundColor: "#f5f4ef", borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 3 }}>
                    <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{m.estado}</Text>
                  </View>
                )}
              </View>
            </View>
            <View style={{ backgroundColor: "#72203712", borderWidth: 1, borderColor: "#72203735", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: "#722f37" }}>PRODUTOR</Text>
            </View>
          </View>
        ))}
      </>)}
    </View>
  );
}

// ── IdealBISearchView (main) ───────────────────────────────────────────────────
function IdealBISearchView({ colors, bottomPad, credits, creditsTotal, creditsLoading, setCredits, setCreditsTotal, specialCredits, setSpecialCredits, isBlocked }: {
  isBlocked?: boolean;
  colors: ReturnType<typeof useColors>; bottomPad: number;
  credits: number | null; creditsTotal: number; creditsLoading: boolean;
  setCredits: (n: number) => void; setCreditsTotal: (n: number) => void;
  specialCredits: number | null; setSpecialCredits: (n: number) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { session } = useAuth();
  const [searchMode, setSearchMode]     = useState<BiSearchMode>("exportador");

  const [query, setQuery]               = useState("");
  const [searching, setSearching]       = useState(false);
  const [result, setResult]             = useState<WineRecord | null | "not_found" | "out_of_scope">(null);
  const [brandExtracted, setBrandExtracted] = useState<string | null>(null);
  const [suggestions, setSuggestions]   = useState<string[]>([]);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const { width: _netW } = useWindowDimensions();
  const _numCols = _netW >= 768 ? 3 : 2;
  const chipW = (_netW - 40) / _numCols;

  const exhausted = credits === 0;

  const authHeader = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (session?.access_token) h.Authorization = `Bearer ${session.access_token}`;
    return h;
  };

  /* Fetch label autocomplete suggestions from DB as user types */
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); return; }
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    suggestTimer.current = setTimeout(async () => {
      try {
        const res = await guardedFetch(
          `${API_URL}/wine-imports/suggestions?q=${encodeURIComponent(q)}`,
          { headers: authHeader() },
        );
        if (!res.ok) return;
        const json = await res.json() as { suggestions: string[] };
        setSuggestions(json.suggestions ?? []);
      } catch {}
    }, 300);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [query]);

  const spellCheck = async (sq: string) => {
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/spell-correct`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ query: sq, context: "marca" }),
      });
      if (!res.ok) return;
      const data = await res.json() as { corrected: string | null };
      if (data.corrected && data.corrected.toLowerCase() !== sq.toLowerCase()) setSuggestion(data.corrected);
    } catch {}
  };

  const handleSearch = async (overrideQ?: string, opts?: { direct?: boolean }) => {
    if (isBlocked) return;
    const q = (overrideQ ?? query).trim();
    if (!q || searching || exhausted) return;
    setSuggestion(null);
    setSuggestions([]);
    setSearching(true);
    setResult(null);
    setBrandExtracted(null);
    void spellCheck(q);
    try {
      const directParam = opts?.direct ? "&direct=true" : "";
      const res = await guardedFetch(
        `${API_URL}/wine-imports/search?q=${encodeURIComponent(q)}${directParam}`,
        { headers: authHeader() }
      );
      if (res.status === 402) {
        setCredits(0);
        setResult("not_found");
        setSearching(false);
        return;
      }
      if (res.status === 422) {
        setResult("out_of_scope");
        setSearching(false);
        return;
      }
      if (!res.ok) throw new Error("server error");
      const json = await res.json() as {
        data: { id: number; marca_completa: string; marca_relatorio: string | null; pais_de_origem: string | null; distribuidor: string | null }[];
        distribuidores?: { name: string; company_page_id: string | null }[];
        brand_extracted: string | null;
        credits_remaining: number;
        credits_total: number;
      };
      setCredits(json.credits_remaining);
      setCreditsTotal(json.credits_total);
      if (json.brand_extracted) setBrandExtracted(json.brand_extracted);
      const rows = json.data ?? [];
      if (rows.length > 0) {
        const first = rows[0];
        // Prefer server-deduped distribuidores; fall back to deriving from rows.
        let distribuidores: WineDistribuidor[] = (json.distribuidores ?? []).map((d) => ({
          name: d.name,
          company_page_id: d.company_page_id ?? null,
        }));
        if (distribuidores.length === 0) {
          const seen = new Set<string>();
          for (const r of rows) {
            const n = (r.distribuidor ?? "").trim();
            if (!n) continue;
            const k = n.toLowerCase();
            if (!seen.has(k)) { seen.add(k); distribuidores.push({ name: n, company_page_id: null }); }
          }
        }
        setResult({
          id: first.id,
          marcaCompleta: first.marca_completa,
          marcaRelatorio: first.marca_relatorio ?? undefined,
          paisDeOrigem: first.pais_de_origem ?? undefined,
          distribuidor: distribuidores[0]?.name ?? (first.distribuidor ?? "—"),
          distribuidores,
        });
      } else {
        setResult("not_found");
      }
    } catch {
      setResult("not_found");
    }
    setSearching(false);
  };

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* ── Search Mode Selector — 2-column grid ── */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
        {([
          { key: "exportador",   icon: "🌐", label: t("mercado_screen.bi_search_exportadores") },
          { key: "marca",        icon: "🔍", label: t("mercado_screen.bi_search_rotulo") },
          { key: "importadores", icon: "📦", label: t("mercado_screen.bi_search_importadores") },
          { key: "produtores",   icon: "🍇", label: t("mercado_screen.bi_search_produtores") },
          { key: "precos",       icon: "🏷️", label: t("mercado_screen.bi_search_precos") },
        ] as { key: BiSearchMode; icon: string; label: string }[]).map(m => {
          const active = searchMode === m.key;
          return (
            <TouchableOpacity key={m.key} onPress={() => setSearchMode(m.key)}
              style={{ width: chipW, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: active ? colors.navy : colors.border, backgroundColor: active ? colors.navy : "#fff" }}>
              <Text style={{ fontSize: 14 }}>{m.icon}</Text>
              <Text style={{ fontSize: 13, fontWeight: active ? "700" : "500", color: active ? "#fff" : colors.mutedForeground }}>{m.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {searchMode === "exportador"   && <BiMobileExportadorSearch   colors={colors} onCreditsUpdate={setCredits} onSpecialCreditsUpdate={setSpecialCredits} specialCredits={specialCredits} isBlocked={isBlocked} />}
      {searchMode === "importadores" && <BiMobileImportadoresSearch colors={colors} onCreditsUpdate={setCredits} isBlocked={isBlocked} />}
      {searchMode === "produtores"   && <BiMobileProdutoresSearch   colors={colors} onCreditsUpdate={setCredits} isBlocked={isBlocked} />}
      {searchMode === "precos"       && <BiMobilePrecosRotuloSearch colors={colors} onSpecialCreditsUpdate={setSpecialCredits} specialCredits={specialCredits} isBlocked={isBlocked} />}

      {searchMode === "marca" && (<>

      {/* ── Paywall (only visible when exhausted) ── */}
      {exhausted && (
        <View style={[styles.lockedCard, { backgroundColor: "#fff", borderColor: "#fca5a5" }]}>
          <View style={[styles.lockedIconBox, { backgroundColor: "#fef2f2" }]}>
            <Feather name="lock" size={22} color="#dc2626" />
          </View>
          <Text style={[styles.lockedTitle, { color: colors.navy }]}>{t("mercado_screen.bi_marca_limit_title")}</Text>
          <Text style={[styles.lockedSub, { color: colors.mutedForeground }]}>
            {Platform.OS === "ios" ? t("mercado_screen.bi_marca_limit_sub_ios") : t("mercado_screen.bi_marca_limit_sub")}
          </Text>
          <TouchableOpacity
              style={{ marginTop: 4, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.gold, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 }}
              onPress={() => router.push("/subscription")}
              activeOpacity={0.8}
            >
              <Feather name="zap" size={14} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>{t("mercado_screen.bi_marca_upgrade_btn")}</Text>
            </TouchableOpacity>
        </View>
      )}

      {/* ── Search section ── */}
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
        {/* Section label */}
        <Text style={{ fontSize: 11, fontWeight: "700", color: colors.mutedForeground, textTransform: "uppercase", letterSpacing: 0.8 }}>
          {t("mercado_screen.bi_marca_search_label")}
        </Text>

        {/* Search input — ChatGPT style */}
        <View style={{
          flexDirection: "row", alignItems: "center", gap: 10,
          backgroundColor: "#fff", borderWidth: 1.5,
          borderColor: exhausted ? "#fca5a5" : searching ? colors.gold : colors.border,
          borderRadius: 14, paddingLeft: 14, paddingRight: 8, paddingVertical: 4,
        }}>
          <Feather name="search" size={16} color={colors.mutedForeground} style={{ marginRight: 2 }} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={exhausted ? t("mercado_screen.bi_marca_placeholder_exhausted") : t("mercado_screen.bi_marca_placeholder_active")}
            placeholderTextColor={colors.mutedForeground}
            style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 13 }}
            editable={!exhausted && !searching && !isBlocked}
            onSubmitEditing={() => handleSearch()}
            returnKeyType="search"
          />
          <TouchableOpacity
            onPress={() => handleSearch()}
            disabled={!query.trim() || searching || isBlocked || exhausted}
            style={{
              flexDirection: "row", alignItems: "center", gap: 5,
              paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10,
              backgroundColor: (!query.trim() || searching || exhausted) ? colors.border : colors.gold,
            }}
          >
            {searching ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Feather name="search" size={13} color="#fff" />
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#fff", letterSpacing: 0.5 }}>IA</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Autocomplete suggestions from DB */}
        {suggestions.length > 0 && !exhausted && !searching && (
          <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden", marginTop: 2 }}>
            {suggestions.map((s, i) => (
              <TouchableOpacity
                key={s}
                onPress={() => { setQuery(s); handleSearch(s, { direct: true }); }}
                activeOpacity={0.7}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: colors.border }}
              >
                <Text style={{ fontSize: 16 }}>🍷</Text>
                <Text style={{ flex: 1, fontSize: 14, color: colors.navy, fontWeight: "500" }} numberOfLines={1}>{s}</Text>
                <View style={{ backgroundColor: colors.gold + "22", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.gold }}>{t("mercado_screen.bi_marca_credit_chip")}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Você quis dizer? */}
        {!!suggestion && (
          <TouchableOpacity
            onPress={() => { setQuery(suggestion); setSuggestion(null); handleSearch(suggestion); }}
            activeOpacity={0.8}
            style={{ backgroundColor: "#f0f4ff", borderWidth: 1, borderColor: colors.navy + "30", borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <Feather name="edit-2" size={14} color={colors.navy} />
            <Text style={{ flex: 1, fontSize: 13, color: colors.navy }}>
              {t("mercado_screen.bi_did_you_mean", { suggestion })}
            </Text>
            <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
        {/* Info hint when idle */}
        {!result && !searching && suggestions.length === 0 && (
          <View style={{ backgroundColor: colors.gold + "10", borderWidth: 1, borderColor: colors.gold + "30", borderRadius: 12, padding: 14, gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.bi_marca_how_title")}</Text>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19 }}>
              {t("mercado_screen.bi_marca_how_text")}
            </Text>
          </View>
        )}
      </View>

      {/* ── Loading state ── */}
      {searching && (
        <View style={[styles.kpiList, { paddingTop: 12 }]}>
          <View style={[styles.kpiCard, { backgroundColor: "#fff", borderColor: colors.gold + "40" }]}>
            <View style={styles.kpiLeft}>
              <View style={[styles.kpiIconBox, { backgroundColor: colors.gold + "18" }]}>
                <ActivityIndicator size="small" color={colors.gold} />
              </View>
              <View>
                <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]}>{t("mercado_screen.bi_marca_ai_label")}</Text>
                <Text style={[styles.kpiValue, { fontSize: 16, color: colors.navy }]}>{t("mercado_screen.bi_marca_ai_searching")}</Text>
                <Text style={[styles.kpiPeriod, { color: colors.mutedForeground }]}>
                  {t("mercado_screen.bi_marca_ai_subtitle")}
                </Text>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* ── Out of scope ── */}
      {!searching && result === "out_of_scope" && (
        <View style={[styles.lockedCard, { backgroundColor: "#fff", borderColor: "#fbbf24" }]}>
          <View style={[styles.lockedIconBox, { backgroundColor: colors.gold + "15" }]}>
            <Feather name="alert-circle" size={22} color={colors.gold} />
          </View>
          <Text style={[styles.lockedTitle, { color: colors.navy }]}>{t("mercado_screen.bi_marca_scope_title")}</Text>
          <Text style={[styles.lockedSub, { color: colors.mutedForeground }]}>
            {t("mercado_screen.bi_marca_scope_sub")}
          </Text>
        </View>
      )}

      {/* ── Not found ── */}
      {!searching && result === "not_found" && (
        <View style={[styles.lockedCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
          <View style={[styles.lockedIconBox, { backgroundColor: colors.gold + "15" }]}>
            <Feather name="search" size={22} color={colors.gold} />
          </View>
          <Text style={[styles.lockedTitle, { color: colors.navy }]}>
            {brandExtracted ? t("mercado_screen.bi_marca_not_found_brand", { brand: brandExtracted }) : t("mercado_screen.bi_marca_not_found_generic")}
          </Text>
          <Text style={[styles.lockedSub, { color: colors.mutedForeground }]}>
            {brandExtracted
              ? t("mercado_screen.bi_marca_not_found_sub_brand", { brand: brandExtracted })
              : t("mercado_screen.bi_marca_not_found_sub_generic")}
          </Text>
        </View>
      )}

      {/* ── Result — KPI cards matching Visão Geral ── */}
      {!searching && result && result !== "not_found" && result !== "out_of_scope" && (
        <View style={[styles.kpiList, { paddingTop: 12 }]}>

          {/* Brand header card */}
          <View style={[styles.kpiCard, { backgroundColor: colors.gold, borderColor: colors.gold, flexDirection: "column", alignItems: "flex-start", gap: 2 }]}>
            <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(255,255,255,0.75)", letterSpacing: 0.8, textTransform: "uppercase" }}>
              {brandExtracted && !result.marcaCompleta.toLowerCase().includes(brandExtracted.toLowerCase())
                ? t("mercado_screen.bi_marca_ai_identified", { brand: brandExtracted })
                : t("mercado_screen.bi_marca_result_found")}
            </Text>
            <Text style={{ fontSize: 18, fontWeight: "900", color: "#fff", lineHeight: 24 }}>
              {result.marcaCompleta}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
              <Feather name="check-circle" size={12} color="rgba(255,255,255,0.8)" />
              <Text style={{ fontSize: 11, color: "rgba(255,255,255,0.8)" }}>
                {t("mercado_screen.bi_marca_credits_used", { count: credits ?? 0, remaining: credits ?? 0 })}
              </Text>
            </View>
          </View>

          {/* Data KPI cards */}
          {([
            ...(result.marcaRelatorio && result.marcaRelatorio !== result.marcaCompleta
              ? [{ icon: "tag",     label: t("mercado_screen.bi_marca_report_label"), value: result.marcaRelatorio }]
              : []),
            ...(result.paisDeOrigem
              ? [{ icon: "globe",   label: t("mercado_screen.bi_marca_origin_label"), value: result.paisDeOrigem  }]
              : []),
          ] as { icon: any; label: string; value: string }[]).map(row => (
            <View key={row.label} style={[styles.kpiCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
              <View style={styles.kpiLeft}>
                <View style={[styles.kpiIconBox, { backgroundColor: colors.gold + "18" }]}>
                  <Feather name={row.icon} size={20} color={colors.gold} />
                </View>
                <View>
                  <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]}>{row.label}</Text>
                  <Text style={[styles.kpiValue, { fontSize: 16, color: colors.navy }]}>{row.value}</Text>
                </View>
              </View>
            </View>
          ))}

          {/* Distribuidores BR — pode ter 2+ */}
          {result.distribuidores.length > 0 && (
            <View style={[styles.kpiCard, { backgroundColor: "#fff", borderColor: colors.border, alignItems: "flex-start" }]}>
              <View style={[styles.kpiLeft, { alignItems: "flex-start" }]}>
                <View style={[styles.kpiIconBox, { backgroundColor: colors.gold + "18" }]}>
                  <Feather name="package" size={20} color={colors.gold} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]}>
                    {result.distribuidores.length > 1
                      ? t("mercado_screen.bi_marca_distributor_multi", { count: result.distribuidores.length })
                      : t("mercado_screen.bi_marca_distributor_single")}
                  </Text>
                  <View style={{ marginTop: 4, gap: 4 }}>
                    {result.distribuidores.map((d, idx) => (
                      <TouchableOpacity
                        key={`${d.name}-${idx}`}
                        disabled={!d.company_page_id}
                        onPress={() => d.company_page_id && router.push(`/empresa/${d.company_page_id}` as any)}
                        activeOpacity={d.company_page_id ? 0.6 : 1}
                        style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                      >
                        <Text style={{ fontSize: 15, fontWeight: "700", color: d.company_page_id ? colors.gold : colors.navy, textDecorationLine: d.company_page_id ? "underline" : "none" }}>
                          {d.name}
                        </Text>
                        {d.company_page_id ? (
                          <Feather name="external-link" size={12} color={colors.gold} />
                        ) : null}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>
            </View>
          )}
        </View>
      )}

      {/* ── Empty state hint (no search yet) ── */}
      {!searching && result === null && !exhausted && (
        <View style={[styles.kpiList, { paddingTop: 12 }]}>
          <View style={[styles.kpiCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
            <View style={styles.kpiLeft}>
              <View style={[styles.kpiIconBox, { backgroundColor: colors.gold + "18" }]}>
                <Feather name="info" size={20} color={colors.gold} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]}>{t("mercado_screen.bi_marca_how_empty")}</Text>
                <Text style={{ fontSize: 13, fontWeight: "600", color: colors.navy, marginTop: 2, lineHeight: 18 }}>
                  {t("mercado_screen.bi_marca_how_empty_text")}
                </Text>
              </View>
            </View>
          </View>
        </View>
      )}
      </>)}
    </ScrollView>
  );
}

// ─── BiMobilePrecosRotuloSearch ───────────────────────────────────────────────
interface WinePriceListItem {
  id: string;
  marca_completa: string | null;
  descricao_detalhada: string | null;
}

interface WinePriceRevealedData {
  preco_medio: string | null;
  pais_de_origem: string | null;
  distribuidor: string | null;
  codigo_barras: string | null;
  fonte: string | null;
}

function BiMobilePrecosRotuloSearch({ colors, onSpecialCreditsUpdate, specialCredits, isBlocked }: { colors: ReturnType<typeof useColors>; onSpecialCreditsUpdate?: (remaining: number) => void; specialCredits?: number | null; isBlocked?: boolean }) {
  const { session } = useAuth();
  const authH = (): HeadersInit => {
    const h: Record<string, string> = {};
    if (session?.access_token) h.Authorization = `Bearer ${session.access_token}`;
    return h;
  };

  const [query, setQuery]                           = React.useState("");
  const [searching, setSearching]                   = React.useState(false);
  const [items, setItems]                           = React.useState<WinePriceListItem[]>([]);
  const [searched, setSearched]                     = React.useState(false);
  const [err, setErr]                               = React.useState(false);
  const [expandedId, setExpandedId]                 = React.useState<string | null>(null);
  const [revealedMap, setRevealedMap]               = React.useState<Record<string, WinePriceRevealedData>>({});
  const [revealingId, setRevealingId]               = React.useState<string | null>(null);
  const [revealCreditsExhausted, setRevealCreditsExhausted] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<string[]>([]);
  const suggestTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestReqRef = React.useRef(0);
  const lastSubmittedRef = React.useRef<string>("");

  React.useEffect(() => {
    const val = query.trim();
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    // Don't re-open suggestions for a term we just searched/selected.
    if (val.length < 2 || val === lastSubmittedRef.current) { setSuggestions([]); return; }
    const reqId = ++suggestReqRef.current;
    suggestTimer.current = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from("wine_price_list")
          .select("marca_completa")
          .ilike("marca_completa", `%${val}%`)
          .limit(20);
        if (reqId !== suggestReqRef.current) return; // ignore stale response
        const uniq = Array.from(new Set(((data ?? []) as { marca_completa: string | null }[])
          .map(r => r.marca_completa)
          .filter((n): n is string => !!n)))
          .slice(0, 8);
        setSuggestions(uniq);
      } catch {}
    }, 300);
    return () => { if (suggestTimer.current) clearTimeout(suggestTimer.current); };
  }, [query]);

  const handleSearch = async (overrideQ?: string) => {
    if (isBlocked) return;
    const q = (overrideQ ?? query).trim();
    if (!q || searching) return;
    lastSubmittedRef.current = q;
    suggestReqRef.current++;
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    setSuggestions([]);
    setSearching(true);
    setErr(false);
    setSearched(false);
    setExpandedId(null);
    setRevealedMap({});
    try {
      const { data, error: sbError } = await supabase
        .from("wine_price_list")
        .select("id, marca_completa, descricao_detalhada")
        .or(`descricao_detalhada.ilike.%${q}%,codigo_barras.ilike.%${q}%,marca_completa.ilike.%${q}%`)
        .limit(30);
      if (sbError) throw sbError;
      setItems(data ?? []);
      setSearched(true);
    } catch {
      setErr(true);
    } finally {
      setSearching(false);
    }
  };

  const handleReveal = async (id: string) => {
    if (revealingId || revealCreditsExhausted) return;
    setRevealingId(id);
    try {
      const res = await guardedFetch(`${API_URL}/wine-imports/bi/retail-prices/reveal`, {
        method: "POST",
        headers: { ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}), "Content-Type": "application/json", ...getGuestRevealHeader() },
        body: JSON.stringify({ id }),
      });
      if (res.status === 402) {
        setRevealCreditsExhausted(true);
        onSpecialCreditsUpdate?.(0);
      } else if (res.ok) {
        const data = await res.json() as { data: WinePriceRevealedData; credits_remaining: number | null; credits_total: number };
        setRevealedMap(prev => ({ ...prev, [id]: data.data }));
        if (data.credits_remaining !== null) { onSpecialCreditsUpdate?.(data.credits_remaining); }
      }
    } catch {}
    setRevealingId(null);
  };

  return (
    <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
      {/* Search bar */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, paddingVertical: 4 }}>
          <Text style={{ fontSize: 16, marginRight: 6 }}>🏷️</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Ex: Concha y Toro, 7806500012345…"
            placeholderTextColor={colors.mutedForeground}
            returnKeyType="search"
            onSubmitEditing={() => void handleSearch()}
            style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 12 }}
          />
          {!!query && (
            <TouchableOpacity onPress={() => { setQuery(""); setItems([]); setSearched(false); setExpandedId(null); setSuggestions([]); }} style={{ padding: 8 }}>
              <Feather name="x" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          onPress={() => void handleSearch()}
          disabled={searching || isBlocked || !query.trim()}
          style={{ paddingHorizontal: 16, borderRadius: 14, justifyContent: "center", backgroundColor: !query.trim() || searching || isBlocked ? colors.border : colors.navy }}
        >
          {searching
            ? <ActivityIndicator size="small" color="#fff" />
            : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>Buscar</Text>
          }
        </TouchableOpacity>
      </View>

      {/* Autocomplete suggestions by wine name */}
      {suggestions.length > 0 && !searching && (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
          {suggestions.map((s, i) => (
            <TouchableOpacity key={s} onPress={() => { setQuery(s); setSuggestions([]); void handleSearch(s); }} activeOpacity={0.7}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
              <Text style={{ fontSize: 15 }}>🏷️</Text>
              <Text style={{ flex: 1, fontSize: 14, color: colors.navy, fontWeight: "500" }} numberOfLines={1}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Error */}
      {err && (
        <View style={{ backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fca5a5", borderRadius: 12, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Feather name="alert-circle" size={16} color="#dc2626" />
          <Text style={{ flex: 1, fontSize: 13, color: "#dc2626" }}>Não foi possível carregar os dados. Tente novamente.</Text>
        </View>
      )}

      {/* How-to banner (only before first search) */}
      {!searched && !searching && !err && (
        <View style={{ backgroundColor: colors.gold + "10", borderWidth: 1, borderColor: colors.gold + "30", borderRadius: 12, padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.navy }}>Como usar</Text>
          <Text style={{ fontSize: 13, color: colors.mutedForeground, lineHeight: 19 }}>
            Busque por nome, marca ou código de barras. Toque em <Text style={{ fontWeight: "700" }}>Ver dados</Text> para revelar o preço médio (1 crédito de revelação).
          </Text>
        </View>
      )}

      {/* Searching state */}
      {searching && (
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ActivityIndicator size="large" color={colors.gold} />
          <Text style={{ color: colors.mutedForeground, marginTop: 8, fontSize: 13 }}>Buscando vinhos…</Text>
        </View>
      )}

      {/* Results */}
      {searched && !searching && (<>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
            {items.length} resultado{items.length !== 1 ? "s" : ""}
            {items.length > 0 ? " — toque em Ver dados para revelar (1 crédito)" : ""}
          </Text>
        </View>

        {items.length === 0 && (
          <View style={{ backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 24, alignItems: "center" }}>
            <Text style={{ fontSize: 32, marginBottom: 8 }}>🔍</Text>
            <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy, marginBottom: 4 }}>Nenhum resultado</Text>
            <Text style={{ fontSize: 13, color: colors.mutedForeground, textAlign: "center" }}>
              Nenhum vinho encontrado para "{query}". Tente outro nome, marca ou EAN.
            </Text>
          </View>
        )}

        {items.map(item => {
          const isOpen     = expandedId === item.id;
          const revealed   = revealedMap[item.id];
          const isRevealing = revealingId === item.id;
          const exhausted  = revealCreditsExhausted || (specialCredits != null && specialCredits <= 0);
          return (
            <View key={item.id} style={{ backgroundColor: "#fff", borderWidth: 1.5, borderColor: isOpen ? colors.gold : colors.border, borderRadius: 16, overflow: "hidden" }}>
              {/* Card header */}
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 16 }}>
                <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: colors.gold + "14", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 22 }}>🏷️</Text>
                </View>
                <View style={{ flex: 1 }}>
                  {item.marca_completa && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                      <Text style={{ fontSize: 15, fontWeight: "800", color: colors.navy }}>{item.marca_completa}</Text>
                      <View style={{ backgroundColor: colors.gold + "15", borderWidth: 1, borderColor: colors.gold + "35", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: colors.gold }}>RETAIL</Text>
                      </View>
                    </View>
                  )}
                  {item.descricao_detalhada && (
                    <Text style={{ fontSize: 12, color: colors.mutedForeground }} numberOfLines={isOpen ? undefined : 2}>{item.descricao_detalhada}</Text>
                  )}
                </View>
                <TouchableOpacity
                  onPress={() => setExpandedId(isOpen ? null : item.id)}
                  style={{ borderWidth: 1.5, borderColor: isOpen ? colors.gold : colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: isOpen ? colors.gold + "15" : "transparent" }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: isOpen ? colors.gold : colors.mutedForeground }}>
                    {isOpen ? "Fechar" : "Ver mais"}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Expanded section */}
              {isOpen && (
                <View style={{ borderTopWidth: 1, borderTopColor: colors.gold + "40", padding: 14, backgroundColor: colors.gold + "06" }}>
                  {/* KPI boxes */}
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.gold, letterSpacing: 0.7, marginBottom: 10 }}>DADOS DE PREÇO</Text>

                  {revealed ? (
                    <View style={{ gap: 12 }}>
                      {/* Price highlight */}
                      {revealed.preco_medio && (
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <View style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.gold + "50", borderRadius: 10, padding: 12, alignItems: "center" }}>
                            <Text style={{ fontSize: 9, color: colors.mutedForeground, marginBottom: 4, letterSpacing: 0.5, textTransform: "uppercase" }}>Preço Médio</Text>
                            <Text style={{ fontSize: 20, fontWeight: "900", color: colors.gold }}>R$ {revealed.preco_medio}</Text>
                          </View>
                        </View>
                      )}
                      {/* Other KPIs */}
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {([
                          { label: "País",        value: revealed.pais_de_origem, icon: "🌍" },
                          { label: "Distribuidor", value: revealed.distribuidor,  icon: "📦" },
                        ]).map(kpi => (
                          <View key={kpi.label} style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, alignItems: "center" }}>
                            <Text style={{ fontSize: 16, marginBottom: 2 }}>{kpi.icon}</Text>
                            {kpi.value != null
                              ? <Text style={{ fontSize: 11, fontWeight: "800", color: colors.navy, textAlign: "center" }} numberOfLines={2}>{kpi.value}</Text>
                              : <Text style={{ fontSize: 16, fontWeight: "900", color: colors.mutedForeground, letterSpacing: 2 }}>••••</Text>}
                            <Text style={{ fontSize: 9, color: colors.mutedForeground, marginTop: 2 }}>{kpi.label}</Text>
                          </View>
                        ))}
                      </View>
                      {/* EAN */}
                      {revealed.codigo_barras && (
                        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>EAN: {revealed.codigo_barras}</Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {/* Blurred KPI placeholders */}
                      <View style={{ flexDirection: "row", gap: 8, marginBottom: 4 }}>
                        {(["Preço Médio", "País", "Distribuidor"]).map(lbl => (
                          <View key={lbl} style={{ flex: 1, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, alignItems: "center" }}>
                            <Text style={{ fontSize: 16, fontWeight: "900", color: colors.mutedForeground + "80", letterSpacing: 2 }}>••••</Text>
                            <Text style={{ fontSize: 9, color: colors.mutedForeground, marginTop: 2 }}>{lbl}</Text>
                          </View>
                        ))}
                      </View>
                      <TouchableOpacity
                        onPress={() => void handleReveal(item.id)}
                        disabled={isRevealing || exhausted}
                        style={{ paddingVertical: 10, paddingHorizontal: 20, borderRadius: 10, alignItems: "center", backgroundColor: exhausted ? "#e5e7eb" : colors.navy, opacity: isRevealing ? 0.7 : 1 }}
                      >
                        {isRevealing
                          ? <ActivityIndicator size="small" color="#fff" />
                          : <Text style={{ fontSize: 13, fontWeight: "700", color: exhausted ? colors.mutedForeground : "#fff" }}>
                              {exhausted ? "🔒 Créditos esgotados" : "🔓 Ver dados (1 crédito)"}
                            </Text>
                        }
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </View>
          );
        })}
      </>)}
    </View>
  );
}

// ─── Ideal.BI Feed (Mobile) ───────────────────────────────────────────────────

function IdealBIAvatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const colors = useColors();
  if (src) return <Image source={{ uri: src }} style={{ width: size, height: size, borderRadius: size / 2 } as any} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.navyLight, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.4 }}>{(name ?? "?").charAt(0).toUpperCase()}</Text>
    </View>
  );
}

// ─── Forum Comment Item ───────────────────────────────────────────────────────

function MarketCommentItem({
  comment,
  postId,
  userId,
  colors,
  depth = 0,
  onReply,
}: {
  comment: API.MarketComment;
  postId: string;
  userId: string;
  colors: ReturnType<typeof useColors>;
  depth?: number;
  onReply: (comment: API.MarketComment) => void;
}) {
  const { t } = useTranslation();
  const isReply = depth > 0;
  const authorName  = comment.author?.full_name ?? "Usuário";
  const authorPos   = comment.author?.position;
  const authorComp  = comment.author?.company;
  const subtitle    = [authorPos, authorComp].filter(Boolean).join(" · ");
  const timeStr     = new Date(comment.created_at).toLocaleDateString(i18n.resolvedLanguage ?? i18n.language, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const [liked,      setLiked]      = useState(comment.is_liked ?? false);
  const [likeCount,  setLikeCount]  = useState(comment.likes_count ?? 0);
  const [liking,     setLiking]     = useState(false);

  const handleLikeComment = async () => {
    if (liking) return;
    setLiking(true);
    const prev = liked;
    setLiked(!prev);
    setLikeCount(c => prev ? Math.max(0, c - 1) : c + 1);
    const result = await API.toggleMarketCommentLike(comment.id, userId, prev);
    if (result) {
      setLiked(result.is_liked);
      setLikeCount(result.likes_count);
    }
    setLiking(false);
  };

  return (
    <View style={{ marginLeft: isReply ? 36 : 0, marginBottom: 10 }}>
      {/* Reply thread line */}
      {isReply && (
        <View style={{ position: "absolute", left: -20, top: 0, bottom: 0, width: 2, backgroundColor: colors.border }} />
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <IdealBIAvatar src={comment.author?.avatar_url} name={authorName} size={isReply ? 26 : 32} />
        <View style={{ flex: 1 }}>
          <View style={{
            backgroundColor: isReply ? "#f8f6f2" : colors.secondary,
            borderRadius: 12,
            borderTopLeftRadius: 4,
            padding: 10,
            borderWidth: isReply ? 1 : 0,
            borderColor: colors.border,
          }}>
            {/* Author info */}
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              <Text style={{ fontWeight: "700", fontSize: 13, color: colors.navy }}>{authorName}</Text>
              {subtitle ? (
                <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{subtitle}</Text>
              ) : null}
            </View>
            <LinkText style={{ fontSize: 13, lineHeight: 19, color: colors.foreground }}>{comment.content}</LinkText>
          </View>

          {/* Actions row */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 5, marginLeft: 4 }}>
            <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{timeStr}</Text>
            <TouchableOpacity onPress={() => onReply(comment)}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.gold }}>{t("mercado_screen.comment_reply_btn")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleLikeComment}
              disabled={liking}
              style={{ flexDirection: "row", alignItems: "center", gap: 3 }}
            >
              <Feather name="heart" size={12} color={liked ? "#dc2626" : colors.mutedForeground} />
              {likeCount > 0 && (
                <Text style={{ fontSize: 11, color: liked ? "#dc2626" : colors.mutedForeground }}>{likeCount}</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Nested replies */}
          {(comment.replies ?? []).length > 0 && (
            <View style={{ marginTop: 8 }}>
              {(comment.replies ?? []).map(reply => (
                <MarketCommentItem
                  key={reply.id}
                  comment={reply}
                  postId={postId}
                  userId={userId}
                  colors={colors}
                  depth={depth + 1}
                  onReply={onReply}
                />
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

// ─── Forum Comments List ──────────────────────────────────────────────────────

function MarketCommentsList({ postId, userId, colors, onCommentsCountChange }: {
  postId: string;
  userId: string;
  colors: ReturnType<typeof useColors>;
  onCommentsCountChange?: (delta: number) => void;
}) {
  const { t } = useTranslation();
  const [comments,    setComments]    = useState<API.MarketComment[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [text,        setText]        = useState("");
  const [sending,     setSending]     = useState(false);
  const [replyTo,     setReplyTo]     = useState<API.MarketComment | null>(null);
  const inputRef = useRef<any>(null);

  useEffect(() => {
    API.fetchMarketComments(postId, userId).then(c => { setComments(c); setLoading(false); });
  }, [postId]);

  const handleReply = (comment: API.MarketComment) => {
    setReplyTo(comment);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const cancelReply = () => { setReplyTo(null); };

  const send = async () => {
    const txt = text.trim();
    if (!txt || !userId) return;
    setSending(true);
    const c = await API.addMarketComment(postId, userId, txt, replyTo?.id ?? null);
    if (c) {
      if (replyTo) {
        // Append the reply to the correct parent
        setComments(prev => prev.map(parent =>
          parent.id === replyTo.id
            ? { ...parent, replies: [...(parent.replies ?? []), c] }
            : parent
        ));
      } else {
        setComments(prev => [...prev, c]);
        onCommentsCountChange?.(1);
      }
      setText("");
      setReplyTo(null);
    }
    setSending(false);
  };

  return (
    <View style={{ marginTop: 8 }}>
      {/* Thread divider */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text style={{ fontSize: 11, color: colors.mutedForeground, fontWeight: "600" }}>
          {loading ? t("mercado_screen.comments_loading") : t("mercado_screen.comments_count", { count: comments.reduce((a, c) => a + 1 + (c.replies?.length ?? 0), 0) })}
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={colors.gold} style={{ marginVertical: 16 }} />
      ) : (
        comments.map(comment => (
          <MarketCommentItem
            key={comment.id}
            comment={comment}
            postId={postId}
            userId={userId}
            colors={colors}
            depth={0}
            onReply={handleReply}
          />
        ))
      )}

      {/* Reply to context pill */}
      {replyTo && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.gold + "18", borderRadius: 10, padding: 8, marginBottom: 6 }}>
          <Feather name="corner-down-right" size={14} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, color: colors.gold, fontWeight: "700" }}>
              {t("mercado_screen.comment_reply_to", { name: replyTo.author?.full_name ?? "Usuário" })}
            </Text>
            <Text style={{ fontSize: 11, color: colors.mutedForeground }} numberOfLines={1}>{replyTo.content}</Text>
          </View>
          <TouchableOpacity onPress={cancelReply}
            accessibilityRole="button"
            accessibilityLabel="Fechar"
          >
            <Feather name="x" size={14} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input */}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 4, alignItems: "flex-end" }}>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          placeholder={replyTo ? t("mercado_screen.comments_reply_placeholder", { name: replyTo.author?.full_name ?? "Usuário" }) : t("mercado_screen.comments_forum_placeholder")}
          placeholderTextColor={colors.mutedForeground}
          multiline
          style={{
            flex: 1,
            borderWidth: 1.5,
            borderColor: replyTo ? colors.gold : colors.border,
            borderRadius: 16,
            paddingHorizontal: 12,
            paddingVertical: 8,
            fontSize: 13,
            color: colors.foreground,
            maxHeight: 80,
          }}
          returnKeyType="default"
          editable={!sending}
        />
        <TouchableOpacity
          onPress={send}
          disabled={sending || !text.trim()}
          accessibilityRole="button"
          accessibilityLabel="Enviar mensagem"
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: text.trim() ? colors.gold : colors.border,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {sending
            ? <ActivityIndicator size="small" color="#fff" />
            : <Feather name="send" size={15} color="#fff" />}
        </TouchableOpacity>

      </View>
    </View>
  );
}

// ─── Who Liked Modal ──────────────────────────────────────────────────────────

function LikersModal({
  postId,
  visible,
  onClose,
  colors,
}: {
  postId: string;
  visible: boolean;
  onClose: () => void;
  colors: ReturnType<typeof useColors>;
}) {
  const { t } = useTranslation();
  const [likers,   setLikers]   = useState<API.MarketPostLiker[]>([]);
  const [loading,  setLoading]  = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    API.fetchMarketPostLikers(postId).then(l => { setLikers(l); setLoading(false); });
  }, [visible, postId]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: "60%" }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <Text style={{ fontWeight: "700", fontSize: 16, color: colors.navy }}>
              {t("mercado_screen.likers_title")} {likers.length > 0 ? `(${likers.length})` : ""}
            </Text>
            <TouchableOpacity onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("mercado_screen.kpi_close")}
          >
              <Feather name="x" size={20} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>
          {loading ? (
            <ActivityIndicator color={colors.gold} style={{ marginVertical: 24 }} />
          ) : likers.length === 0 ? (
            <Text style={{ color: colors.mutedForeground, textAlign: "center", marginVertical: 24 }}>
              {t("mercado_screen.likers_empty")}
            </Text>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              {likers.map(l => {
                const subtitle = [l.position, l.company].filter(Boolean).join(" · ");
                return (
                  <View key={l.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 }}>
                    <IdealBIAvatar src={l.avatar_url} name={l.full_name ?? "U"} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: "700", fontSize: 14, color: colors.navy }}>{l.full_name ?? "Usuário"}</Text>
                      {subtitle ? <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{subtitle}</Text> : null}
                    </View>
                    <Text style={{ fontSize: 18 }}>
                      {REACTIONS.find(r => r.type === l.reaction_type)?.emoji ?? "🍷"}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function MarketPollMobile({ post: initialPost, userId, colors, onPollVote }: {
  post: API.MarketPost; userId: string; colors: any;
  onPollVote: (opts: API.MarketPollOption[], votes: string[]) => void;
}) {
  const { t } = useTranslation();
  const [post, setPost]             = useState(initialPost);
  const [voting, setVoting]         = useState(false);
  const [showVoters, setShowVoters] = useState(false);
  const [voters, setVoters]         = useState<{ id: string; full_name: string | null; avatar_url: string | null; username: string | null; optionId: string }[]>([]);
  const [loadingVoters, setLoadingVoters] = useState(false);
  const opts         = post.poll_options ?? [];
  const total        = opts.reduce((s, o) => s + o.votes_count, 0);
  const allowMultiple = post.poll_allow_multiple ?? false;
  const currentVotes  = post.user_poll_votes ?? [];
  const hasVoted      = currentVotes.length > 0;

  useEffect(() => { setPost(initialPost); }, [initialPost]);

  const handleVote = async (optId: string) => {
    if (voting) return;
    setVoting(true);
    const result = await API.voteOnMarketPoll(post.id, userId, optId);
    if (result) {
      const { poll_options: updatedOpts, user_poll_votes: updatedVotes } = result;
      onPollVote(updatedOpts, updatedVotes);
      setPost(p => ({ ...p, poll_options: updatedOpts, user_poll_votes: updatedVotes.length ? updatedVotes : null }));
    }
    setVoting(false);
  };

  const handleShowVoters = async () => {
    setShowVoters(true);
    if (voters.length === 0 && !loadingVoters) {
      setLoadingVoters(true);
      const v = await API.fetchMarketPollVoters(post.id);
      setVoters(v);
      setLoadingVoters(false);
    }
  };

  return (
    <>
      <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 8 }}>
        {allowMultiple ? (
          <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 2 }}>{t("mercado_screen.poll_multiple_hint")}</Text>
        ) : null}
        {opts.map(opt => {
          const pct   = total > 0 ? Math.round((opt.votes_count / total) * 100) : 0;
          const voted = currentVotes.includes(opt.id);
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => handleVote(opt.id)}
              disabled={voting}
              style={{ borderRadius: 10, borderWidth: 1.5, borderColor: voted ? colors.gold : colors.border, overflow: "hidden" }}
            >
              <View style={{ position: "absolute", top: 0, left: 0, height: "100%", width: `${pct}%`, backgroundColor: voted ? colors.gold + "28" : "#f0f0ec" }} />
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                  {allowMultiple ? (
                    voted
                      ? <AntDesign name={"checksquare" as any} size={18} color={colors.gold} />
                      : <AntDesign name={"checksquareo" as any} size={18} color={colors.mutedForeground} />
                  ) : (
                    voted
                      ? <AntDesign name={"checkcircle" as any} size={18} color={colors.gold} />
                      : <AntDesign name={"circleo" as any} size={18} color={colors.mutedForeground} />
                  )}
                  <Text style={{ fontSize: 13, fontWeight: voted ? "700" : "400", color: voted ? colors.navy : colors.foreground, flex: 1 }}>
                    {opt.text}
                  </Text>
                </View>
                {hasVoted ? (
                  <Text style={{ fontSize: 12, fontWeight: "700", color: voted ? colors.gold : colors.mutedForeground }}>{pct}%</Text>
                ) : null}
              </View>
            </TouchableOpacity>
          );
        })}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 11, color: colors.mutedForeground }}>{t("mercado_screen.poll_votes", { count: total })}</Text>
          {total > 0 && hasVoted && (
            <TouchableOpacity onPress={handleShowVoters}>
              <Text style={{ fontSize: 11, color: colors.navy, fontWeight: "600" }}>{t("mercado_screen.poll_see_votes")}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ── Voter list modal ── */}
      <Modal visible={showVoters} transparent animationType="fade" onRequestClose={() => setShowVoters(false)}>
        <TouchableOpacity
          activeOpacity={1}
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" }}
          onPress={() => setShowVoters(false)}
        >
          <TouchableOpacity activeOpacity={1} style={{ backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "70%", paddingBottom: 24 }}>
            <View style={{ alignItems: "center", paddingVertical: 12 }}>
              <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
            </View>
            <Text style={{ fontSize: 16, fontWeight: "700", color: colors.navy, paddingHorizontal: 20, marginBottom: 4 }}>
              {t("mercado_screen.poll_votes_modal_title", { count: total, total })}
            </Text>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8 }}>
              {loadingVoters ? (
                <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{t("mercado_screen.poll_votes_loading")}</Text>
              ) : voters.length === 0 ? (
                <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{t("mercado_screen.poll_votes_empty")}</Text>
              ) : (
                opts.map(opt => {
                  const optVoters = voters.filter(v => v.optionId === opt.id);
                  if (optVoters.length === 0) return null;
                  return (
                    <View key={opt.id} style={{ marginBottom: 16 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: colors.mutedForeground, marginBottom: 8 }}>
                        {opt.text} · {optVoters.length}
                      </Text>
                      {optVoters.map((v, vi) => (
                        <View key={`${v.id}-${vi}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
                          <IdealBIAvatar src={v.avatar_url} name={v.full_name ?? v.username ?? "?"} size={34} />
                          <Text style={{ fontSize: 14, color: colors.navy, fontWeight: "500" }}>
                            {v.full_name ?? v.username ?? "Usuário"}
                          </Text>
                        </View>
                      ))}
                    </View>
                  );
                })
              )}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

function MarketPostCardMobile({ post: initialPost, userId, onLikeToggle, colors, isVisible, onUserPlayVideo, onSwipeNextVideo, onSwipeBackVideo, canSwipeNextVideo, canSwipeBackVideo, playToken, onImagePress }: {
  post: API.MarketPost; userId: string;
  onLikeToggle: (id: string, liked: boolean, reactionType: string | null, count: number) => void;
  colors: ReturnType<typeof useColors>;
  isVisible: boolean;
  onUserPlayVideo: (postId: string) => void;
  onSwipeNextVideo: (postId: string) => void;
  onSwipeBackVideo: (postId: string) => void;
  canSwipeNextVideo: boolean;
  canSwipeBackVideo: boolean;
  playToken: number;
  onImagePress: (urls: string[], index: number) => void;
}) {
  const { t } = useTranslation();
  const { width: screenW } = useWindowDimensions();
  const [post,           setPost]           = useState<API.MarketPost>(initialPost);
  const [showComments,   setShowComments]   = useState(false);
  const [showLikers,     setShowLikers]     = useState(false);
  const [liking,         setLiking]         = useState(false);
  const [showReactions,  setShowReactions]  = useState(false);
  const dateStr = new Date(post.created_at).toLocaleDateString(i18n.resolvedLanguage ?? i18n.language, { day: "2-digit", month: "short", year: "numeric" });

  useEffect(() => { setPost(initialPost); }, [initialPost]);

  const handleReact = async (reactionType: ReactionType) => {
    if (liking) return;
    setLiking(true);
    const currentReaction = post.reaction_type ?? null;
    if (currentReaction === reactionType) {
      setPost(p => ({ ...p, user_liked: false, reaction_type: null, likes_count: Math.max(0, p.likes_count - 1) }));
    } else {
      setPost(p => ({ ...p, user_liked: true, reaction_type: reactionType, likes_count: currentReaction ? p.likes_count : p.likes_count + 1 }));
    }
    const result = await API.toggleMarketPostReaction(post.id, userId, reactionType, currentReaction, post.likes_count);
    setPost(p => ({ ...p, user_liked: result.user_liked, reaction_type: result.reaction_type, likes_count: result.likes_count }));
    onLikeToggle(post.id, result.user_liked, result.reaction_type, result.likes_count);
    setLiking(false);
  };

  const handleLikeTap = () => {
    const defaultReaction: ReactionType = (post.reaction_type as ReactionType) ?? "saude";
    handleReact(defaultReaction);
  };

  const handlePollVote = (opts: API.MarketPollOption[], votes: string[]) => {
    setPost(p => ({ ...p, poll_options: opts, user_poll_votes: votes.length ? votes : null }));
  };

  const hasMedia = !!(post.image_url || post.video_url);
  const hasPoll  = !!(post.poll_options && post.poll_options.length > 0);
  const totalComments = post.comments_count;

  return (
    <>
    <View style={{ marginHorizontal: 16, marginBottom: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: "#fff", overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}>
      {/* Header */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, paddingBottom: 10 }}>
        <IdealBIAvatar src={post.author?.avatar_url} name="Ideal.BI" size={42} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text style={{ fontWeight: "800", fontSize: 15, color: colors.navy }}>Ideal.BI</Text>
            <View style={{ backgroundColor: colors.gold + "20", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Feather name="radio" size={9} color={colors.gold} />
              <Text style={{ fontSize: 10, fontWeight: "700", color: colors.gold }}>{t("mercado_screen.idealbi_post_badge")}</Text>
            </View>
          </View>
          <Text style={{ fontSize: 12, color: colors.mutedForeground, marginTop: 1 }}>{t("mercado_screen.idealbi_post_subtitle")}</Text>
          <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 1 }}>{dateStr}</Text>
        </View>
      </View>

      {/* Content */}
      <LinkText style={{ fontSize: 14, lineHeight: 22, color: colors.foreground, paddingHorizontal: 14, paddingBottom: hasMedia || hasPoll ? 10 : 14 }}>
        {post.content}
      </LinkText>

      {post.image_url ? (
        <TouchableOpacity activeOpacity={0.95} onPress={() => onImagePress([post.image_url!], 0)}>
          <AdaptiveImage uri={post.image_url} width={screenW - 32} style={{ borderRadius: 0 }} />
        </TouchableOpacity>
      ) : null}
      {post.video_url ? (
        <NetworkPostVideo
          uri={post.video_url}
          isVisible={isVisible}
          onUserPlay={() => onUserPlayVideo(post.id)}
          onSwipeNext={canSwipeNextVideo ? () => onSwipeNextVideo(post.id) : undefined}
          onSwipeBack={canSwipeBackVideo ? () => onSwipeBackVideo(post.id) : undefined}
          playToken={playToken}
        />
      ) : null}
      {hasPoll ? (
        <MarketPollMobile post={post} userId={userId} colors={colors} onPollVote={handlePollVote} />
      ) : null}

      {/* Stats bar (reaction emoji summary) */}
      {post.likes_count > 0 && (
        <TouchableOpacity
          onPress={() => setShowLikers(true)}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingTop: 8 }}
        >
          <View style={{ flexDirection: "row", gap: -4 }}>
            {(post.top_reaction_types?.length
              ? post.top_reaction_types.slice(0, 3)
              : REACTIONS.slice(0, 3).map(r => r.type)
            ).map(type => {
              const r = REACTIONS.find(x => x.type === type);
              return r ? (
                <View key={type} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 9 }}>{r.emoji}</Text>
                </View>
              ) : null;
            })}
          </View>
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>
            {t("mercado_screen.post_react", { count: post.likes_count })} · {t("mercado_screen.post_see_reactions")}
          </Text>
        </TouchableOpacity>
      )}

      {/* Reaction picker modal */}
      <ReactionPicker
        visible={showReactions}
        onSelect={r => { setShowReactions(false); handleReact(r); }}
        onClose={() => setShowReactions(false)}
      />

      {/* Action bar */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: 8 }}>
        <TouchableOpacity
          style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8 }}
          onPress={handleLikeTap}
          onLongPress={() => setShowReactions(true)}
          delayLongPress={400}
          disabled={liking}
          activeOpacity={0.7}
        >
          {post.user_liked && post.reaction_type
            ? (() => {
                const r = REACTIONS.find(x => x.type === post.reaction_type);
                return r ? (
                  <>
                    <Text style={{ fontSize: 20 }}>{r.emoji}</Text>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: "#dc2626" }}>{r.label}</Text>
                  </>
                ) : <AntDesign name="heart" size={22} color="#dc2626" />;
              })()
            : (
              <>
                <AntDesign name="heart" size={22} color={post.user_liked ? "#dc2626" : colors.mutedForeground} />
                <Text style={{ fontSize: 13, fontWeight: "500", color: colors.mutedForeground }}>{t("mercado_screen.post_react_btn")}</Text>
              </>
            )
          }
        </TouchableOpacity>

        <TouchableOpacity
          style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8 }}
          onPress={() => setShowComments(v => !v)}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons name="comment-outline" size={22} color={showComments ? colors.navy : colors.mutedForeground} />
          <Text style={{ fontSize: 13, fontWeight: "500", color: showComments ? colors.navy : colors.mutedForeground }}>
            {totalComments > 0 ? t("mercado_screen.post_comment", { count: totalComments }) : t("mercado_screen.post_comment_btn")}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Forum comment thread */}
      {showComments && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 16, backgroundColor: "#fafaf8", borderTopWidth: 1, borderTopColor: colors.border }}>
          <MarketCommentsList
            postId={post.id}
            userId={userId}
            colors={colors}
            onCommentsCountChange={(delta) => setPost(p => ({ ...p, comments_count: p.comments_count + delta }))}
          />
        </View>
      )}

      {/* Likers modal */}
      <LikersModal
        postId={post.id}
        visible={showLikers}
        onClose={() => setShowLikers(false)}
        colors={colors}
      />

    </View>
    </>
  );
}

function IdealBIFeedMobile({ userId, isAdmin, colors, bottomPad }: {
  userId: string; isAdmin: boolean;
  colors: ReturnType<typeof useColors>; bottomPad: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { open: openImageViewer, viewer: imageViewerEl } = useImageViewer();
  const { hasFeature: permHasFeature, isLoading: permLoading } = usePermissions();
  const { checkForNewPosts, markFeedSeen } = useMarketFeedBadge();

  const [newContent, setNewContent] = useState("");
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | null>(null);
  const [pollMode, setPollMode] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [posting, setPosting] = useState(false);

  // Keyboard-aware composer: track the focused input and the FlatList's scroll
  // offset so we can scroll the focused input above the keyboard line.
  // KeyboardAvoidingView shrinks the viewport but does not auto-scroll
  // FlatList contents on focus changes.
  const flatListRef = useRef<FlatList<API.MarketPost> | null>(null);
  const scrollOffset = useRef(0);
  const focusedInputRef = useRef<TextInput | null>(null);
  const keyboardHeight = useRef(0);
  const ensureFocusedInputVisible = useCallback(() => {
    if (Platform.OS === "web") return;
    const input = focusedInputRef.current;
    if (!input || keyboardHeight.current <= 0) return;
    const screenH = Dimensions.get("window").height;
    const visibleBottom = screenH - keyboardHeight.current;
    input.measureInWindow((_x, y, _w, h) => {
      const inputBottom = y + h;
      const overlap = inputBottom - (visibleBottom - 16);
      if (overlap > 0) {
        flatListRef.current?.scrollToOffset({
          offset: scrollOffset.current + overlap,
          animated: true,
        });
      }
    });
  }, []);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const showSub = Keyboard.addListener("keyboardDidShow", e => {
      keyboardHeight.current = e.endCoordinates.height;
      ensureFocusedInputVisible();
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      keyboardHeight.current = 0;
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, [ensureFocusedInputVisible]);
  const handleInputFocus = useCallback((ref: React.RefObject<TextInput | null>) => () => {
    focusedInputRef.current = ref.current;
    // Re-run scroll-into-view in case the keyboard is already open and focus
    // moved from one input to another (no new keyboardDidShow fires then).
    setTimeout(ensureFocusedInputVisible, 50);
  }, [ensureFocusedInputVisible]);
  const postInputRef = useRef<TextInput>(null);
  const pollOptionRefs = useRef<(TextInput | null)[]>([]);

  // Single-active video: only the most-centered visible video post plays.
  const [activeVideoPostId, setActiveVideoPostId] = useState<string | null>(null);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const videoItems = viewableItems.filter(v => {
      if (!v.isViewable || !v.item) return false;
      return !!(v.item as API.MarketPost).video_url;
    });
    if (videoItems.length === 0) {
      setActiveVideoPostId(null);
      return;
    }
    const mid = videoItems[Math.floor(videoItems.length / 2)];
    setActiveVideoPostId((mid.item as API.MarketPost).id);
  }, []);
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 60 }).current;

  const hasAccess = permHasFeature("mercado:feed") || permHasFeature("mercado:idealbi") || isAdmin;

  const [fetchError, setFetchError] = useState(false);

  const fetcher = useCallback(
    async (offset: number, limit: number) => {
      if (!hasAccess) return [];
      setFetchError(false);
      try {
        return await API.fetchMarketPosts(userId, offset, limit);
      } catch (e) {
        setFetchError(true);
        throw e;
      }
    },
    [hasAccess, userId],
  );

  const { items: posts, loading, loadingMore, loadMore, refresh, setItems: setPosts } =
    usePaginatedQuery<API.MarketPost>(fetcher);

  useEffect(() => { refresh(); }, [hasAccess]);

  // Recarrega o feed quando o usuário navega de volta para a aba Mercado
  // (sem isso, ao voltar de outra aba, o feed pode estar desatualizado ou vazio).
  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  // Recarrega quando o app volta do background com a aba Mercado já ativa
  // (o useFocusEffect não dispara nesse caso — só o AppState cobre).
  // O delay de 1500ms dá tempo ao AuthContext de terminar o refreshSession()
  // proativo e chamar setCachedSession() antes de lermos o token aqui.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        t = setTimeout(() => { void refresh(); }, 1500);
      }
    });
    return () => { sub.remove(); if (t) clearTimeout(t); };
  }, [refresh]);

  // When new posts load, notify the badge context
  useEffect(() => {
    if (posts.length > 0) {
      void checkForNewPosts(posts[0].created_at);
    }
  }, [posts, checkForNewPosts]);

  // When the user switches to Feed, mark as seen
  useEffect(() => {
    void markFeedSeen();
  }, [markFeedSeen]);

  const handleLikeToggle = (id: string, liked: boolean, reactionType: string | null, count: number) => {
    setPosts(prev => prev.map(p => p.id === id ? { ...p, user_liked: liked, reaction_type: reactionType, likes_count: count } : p));
  };

  // Reels-style swipe navigation between video posts. Skips non-video posts;
  // the viewability callback above promotes the new active video on landing.
  // We remember the swipe target with a bumping nonce so the FeedVideo for
  // *that specific post* can force play even if it was previously user-paused
  // — ordinary scrolling never bumps the nonce so paused videos stay paused.
  const [swipeTarget, setSwipeTarget] = useState<{ id: string; nonce: number } | null>(null);
  const jumpToVideo = useCallback((currentId: string, direction: 1 | -1) => {
    const videoIdxList: number[] = [];
    posts.forEach((p, i) => { if (p.video_url) videoIdxList.push(i); });
    const here = videoIdxList.findIndex(i => posts[i].id === currentId);
    if (here < 0) return;
    const targetIdxInAll = videoIdxList[here + direction];
    if (targetIdxInAll == null) return;
    const targetId = posts[targetIdxInAll].id;
    setActiveVideoPostId(targetId);
    setSwipeTarget(prev => ({ id: targetId, nonce: (prev?.nonce ?? 0) + 1 }));
    flatListRef.current?.scrollToIndex({ index: targetIdxInAll, animated: true, viewPosition: 0 });
  }, [posts]);

  // Boundary guards used to disable the swipe gesture on the first/last
  // video so the FlatList can keep ownership of the fling.
  const videoPostIds = useMemo(() => posts.filter(p => p.video_url).map(p => p.id), [posts]);
  const canSwipeNext = useCallback((id: string) => {
    const i = videoPostIds.indexOf(id);
    return i >= 0 && i < videoPostIds.length - 1;
  }, [videoPostIds]);
  const canSwipeBack = useCallback((id: string) => {
    const i = videoPostIds.indexOf(id);
    return i > 0;
  }, [videoPostIds]);

  const pickMedia = async (type: "image" | "video") => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: type === "image" ? ImagePicker.MediaTypeOptions.Images : ImagePicker.MediaTypeOptions.Videos,
      quality: 0.8,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return;
    setMediaUri(result.assets[0].uri);
    setMediaType(type);
  };

  const resetForm = () => {
    setNewContent(""); setMediaUri(null); setMediaType(null);
    setPollMode(false); setPollOptions(["", ""]); setPollAllowMultiple(false);
  };

  const handlePost = async () => {
    const txt = newContent.trim();
    if (!txt || !isAdmin || posting) return;
    setPosting(true);

    let imageUrl: string | null = null;
    let videoUrl: string | null = null;
    let finalPollOptions: API.MarketPollOption[] | null = null;

    if (mediaUri && mediaType) {
      try {
        const isImg = mediaType === "image";
        const processedUri = isImg ? await compressPostImage(mediaUri) : mediaUri;
        const ext = isImg ? "jpg" : (mediaUri.split(".").pop()?.split("?")[0] ?? "mp4");
        const mimeType = isImg ? "image/jpeg" : `video/${ext}`;
        const fileName = `idealbi_${Date.now()}.${ext}`;
        const blob = await (await fetch(processedUri)).blob();
        const b64: string = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve((fr.result as string).split(",")[1]);
          fr.onerror = reject;
          fr.readAsDataURL(blob);
        });
        const uploadUrl = await API.uploadMarketPostMediaBase64(b64, fileName, mimeType, userId);
        if (uploadUrl) {
          if (isImg) imageUrl = uploadUrl;
          else videoUrl = uploadUrl;
        }
      } catch (_) {}
    }

    if (pollMode) {
      const valid = pollOptions.filter(o => o.trim());
      if (valid.length >= 2) {
        finalPollOptions = valid.map((text, i) => ({ id: `opt_${i}`, text, votes_count: 0 }));
      }
    }

    const post = await API.createMarketPost(userId, txt, imageUrl, videoUrl, finalPollOptions, pollAllowMultiple);
    if (post) { setPosts(prev => [post, ...prev]); resetForm(); }
    setPosting(false);
  };

  // Permissões ainda carregando — sem esse guard, hasAccess = false e o paywall
  // aparece brevemente (ou permanentemente se o plano demorar a carregar).
  if (permLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (!hasAccess) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 16 }}>
        <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: "#c9a84c18", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 36 }}>📡</Text>
        </View>
        <Text style={{ fontSize: 20, fontWeight: "800", color: colors.navy, textAlign: "center" }}>{t("mercado_screen.idealbi_paywall_title")}</Text>
        <Text style={{ fontSize: 14, color: colors.mutedForeground, textAlign: "center", lineHeight: 21 }}>
          {Platform.OS === "ios" ? t("mercado_screen.idealbi_paywall_desc_ios") : t("mercado_screen.idealbi_paywall_desc")}
        </Text>
        <TouchableOpacity
            style={{ backgroundColor: colors.gold, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 8 }}
            onPress={() => router.push("/subscription")}
          >
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>{t("mercado_screen.locked_see_plans")}</Text>
          </TouchableOpacity>
      </View>
    );
  }

  const AdminHeader = isAdmin ? (
    <View style={{ marginHorizontal: 16, marginBottom: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: "#fff", padding: 14, gap: 10 }}>
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.navy }}>{t("mercado_screen.admin_post_title")}</Text>
      <TextInput
        ref={postInputRef}
        value={newContent}
        onChangeText={setNewContent}
        onFocus={handleInputFocus(postInputRef)}
        placeholder={t("mercado_screen.admin_post_placeholder")}
        placeholderTextColor={colors.mutedForeground}
        multiline
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, fontSize: 14, color: colors.foreground, minHeight: 80, textAlignVertical: "top" }}
      />

      {/* Media preview */}
      {mediaUri && mediaType === "image" ? (
        <View style={{ position: "relative" }}>
          <Image source={{ uri: mediaUri }} style={{ width: "100%", height: 180, borderRadius: 10 } as any} contentFit="cover" />
          <TouchableOpacity onPress={() => { setMediaUri(null); setMediaType(null); }} style={{ position: "absolute", top: 6, right: 6, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 12, padding: 4 }} accessibilityRole="button" accessibilityLabel="Fechar">
            <Feather name="x" size={14} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : null}
      {mediaUri && mediaType === "video" ? (
        <View style={{ position: "relative" }}>
          <NetworkMediaPreview uri={mediaUri} />
          <TouchableOpacity onPress={() => { setMediaUri(null); setMediaType(null); }} style={{ position: "absolute", top: 6, right: 6, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 12, padding: 4 }} accessibilityRole="button" accessibilityLabel="Fechar">
            <Feather name="x" size={14} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Poll builder */}
      {pollMode ? (
        <View style={{ borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 12, backgroundColor: "#fafaf8", gap: 8 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.gold }}>{t("mercado_screen.admin_poll_options_title")}</Text>
          {pollOptions.map((opt, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <TextInput
                ref={el => { pollOptionRefs.current[i] = el; }}
                value={opt}
                onChangeText={v => setPollOptions(prev => prev.map((o, j) => j === i ? v : o))}
                onFocus={() => {
                  focusedInputRef.current = pollOptionRefs.current[i];
                  setTimeout(ensureFocusedInputVisible, 50);
                }}
                placeholder={t("mercado_screen.admin_poll_option_placeholder", { n: i + 1 })}
                placeholderTextColor={colors.mutedForeground}
                style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, fontSize: 13, color: colors.foreground }}
              />
              {pollOptions.length > 2 ? (
                <TouchableOpacity onPress={() => setPollOptions(prev => prev.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel="Fechar">
                  <Feather name="x" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
          {pollOptions.length < 5 ? (
            <TouchableOpacity onPress={() => setPollOptions(prev => [...prev, ""])}>
              <Text style={{ fontSize: 12, color: colors.gold, fontWeight: "600" }}>{t("mercado_screen.admin_poll_add_option")}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => setPollAllowMultiple(v => !v)}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}
          >
            <AntDesign name={pollAllowMultiple ? ("checksquare" as any) : ("checksquareo" as any)} size={18} color={pollAllowMultiple ? colors.gold : colors.mutedForeground} />
            <Text style={{ fontSize: 12, color: pollAllowMultiple ? colors.gold : colors.mutedForeground, fontWeight: pollAllowMultiple ? "700" : "400" }}>
              {t("mercado_screen.admin_poll_allow_multiple")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Toolbar */}
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <TouchableOpacity onPress={() => pickMedia("image")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.border }}>
          <Feather name="image" size={14} color={colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.admin_media_image")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => pickMedia("video")} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.border }}>
          <Feather name="video" size={14} color={colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: colors.mutedForeground }}>{t("mercado_screen.admin_media_video")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setPollMode(v => !v)}
          style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: pollMode ? colors.gold : colors.border, backgroundColor: pollMode ? colors.gold + "15" : "transparent" }}
        >
          <Feather name="bar-chart-2" size={14} color={pollMode ? colors.gold : colors.mutedForeground} />
          <Text style={{ fontSize: 12, color: pollMode ? colors.gold : colors.mutedForeground, fontWeight: pollMode ? "700" : "400" }}>{t("mercado_screen.admin_media_poll")}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={{ backgroundColor: newContent.trim() ? colors.gold : colors.gold + "55", borderRadius: 10, paddingVertical: 12, alignItems: "center" }}
        onPress={handlePost}
        disabled={posting || !newContent.trim()}
      >
        <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{posting ? t("mercado_screen.admin_posting") : t("mercado_screen.admin_publish_btn")}</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <View style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : Platform.OS === "android" ? "height" : undefined}
          keyboardVerticalOffset={0}
        >
        <FlatList
          ref={flatListRef}
          data={posts}
          keyExtractor={p => p.id}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: bottomPad, flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={e => { scrollOffset.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={32}
          // Feed cards are heavy (media/video/gestures). Render fewer up front and
          // keep a smaller virtualization window so the first paint is fast on
          // Android instead of mounting the RN defaults (10 rows / windowSize 21).
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={7}
          ListHeaderComponent={AdminHeader}
          ListEmptyComponent={loading ? (
            <ActivityIndicator size="large" color={colors.gold} style={{ marginTop: 60 }} />
          ) : fetchError ? (
            <View style={{ alignItems: "center", paddingTop: 60, gap: 12, paddingHorizontal: 32 }}>
              <Text style={{ fontSize: 36 }}>📡</Text>
              <Text style={{ fontSize: 15, color: colors.mutedForeground, textAlign: "center" }}>
                {t("mercado_screen.error_load")}
              </Text>
              <TouchableOpacity
                onPress={() => refresh()}
                style={{ backgroundColor: colors.gold, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, marginTop: 4 }}
              >
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>{t("mercado_screen.retry")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ alignItems: "center", paddingTop: 60, gap: 12 }}>
              <Text style={{ fontSize: 36 }}>📡</Text>
              <Text style={{ fontSize: 15, color: colors.mutedForeground, textAlign: "center" }}>
                {t("mercado_screen.idealbi_empty")}
              </Text>
            </View>
          )}
          renderItem={({ item }) => (
            <MarketPostCardMobile
              post={item}
              userId={userId}
              onLikeToggle={handleLikeToggle}
              colors={colors}
              isVisible={item.id === activeVideoPostId}
              onUserPlayVideo={setActiveVideoPostId}
              onSwipeNextVideo={(id) => jumpToVideo(id, 1)}
              onSwipeBackVideo={(id) => jumpToVideo(id, -1)}
              canSwipeNextVideo={canSwipeNext(item.id)}
              canSwipeBackVideo={canSwipeBack(item.id)}
              playToken={swipeTarget && swipeTarget.id === item.id ? swipeTarget.nonce : 0}
              onImagePress={openImageViewer}
            />
          )}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
          // Item heights are dynamic, so a swipe-driven `scrollToIndex` to an
          // unmeasured row can fail. Fall back to an offset estimate and retry.
          onScrollToIndexFailed={(info) => {
            const offset = info.averageItemLength * info.index;
            flatListRef.current?.scrollToOffset({ offset, animated: true });
            setTimeout(() => {
              flatListRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0 });
            }, 200);
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16, alignItems: "center" }}>
                <ActivityIndicator color={colors.gold} size="small" />
              </View>
            ) : null
          }
        />
        </KeyboardAvoidingView>
      {/* Viewer compartilhado no nível da tela — fora do FlatList para o Modal funcionar */}
      {imageViewerEl}
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

function LockedSection({ title, icon, colors }: { title: string; icon: string; colors: any }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <View style={[styles.lockedCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
      <View style={[styles.lockedIconBox, { backgroundColor: colors.gold + "15" }]}>
        <Feather name={icon as any} size={22} color={colors.gold} />
      </View>
      <Text style={[styles.lockedTitle, { color: colors.navy }]}>{title}</Text>
      <Text style={[styles.lockedSub, { color: colors.mutedForeground }]}>
        {Platform.OS === "ios" ? t("mercado_screen.locked_not_in_plan_ios") : t("mercado_screen.locked_not_in_plan")}
      </Text>
      <View style={[styles.lockedBadge, { backgroundColor: colors.gold + "18" }]}>
        <Feather name="lock" size={12} color={colors.gold} />
        <Text style={[styles.lockedBadgeText, { color: colors.gold }]}>{t("mercado_screen.locked_paid_feature")}</Text>
      </View>
      <TouchableOpacity
        style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.gold, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 }}
        onPress={() => router.push("/subscription")}
        activeOpacity={0.8}
      >
        <Feather name="zap" size={14} color="#fff" />
        <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>{t("mercado_screen.locked_see_plans")}</Text>
      </TouchableOpacity>
    </View>
  );
}

function InteligenciaView({ colors, bottomPad, session, isAdmin }: {
  colors: ReturnType<typeof useColors>; bottomPad: number; session: any; isAdmin: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { hasFeature: permHasFeature } = usePermissions();
  const [subTab, setSubTab] = useState<"busca" | "apresentacoes">("busca");

  /* ── Personal BI credits: company sharing is only for IA de Mercado ── */
  const [credits, setCredits] = useState<number | null>(null);
  const [creditsTotal, setCreditsTotal] = useState(0);
  const [specialCredits, setSpecialCredits]           = useState<number | null>(null);
  const [specialCreditsTotal, setSpecialCreditsTotal] = useState(0);
  const [creditsLoading, setCreditsLoading] = useState(true);
  const [creditsError, setCreditsError] = useState<string | null>(null);
  const [isSearchingGlobal, setIsSearchingGlobal] = useState(false);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('bi_search_status', (status: boolean) => setIsSearchingGlobal(status));
    return () => sub.remove();
  }, []);

  const fetchBiCredits = useCallback(async () => {
    if (!session?.access_token) {
      setCreditsLoading(false);
      setCreditsError("Faça login para carregar seus créditos do Ideal.BI.");
      return;
    }
    const headers = { Authorization: `Bearer ${session.access_token}` };
    const walletHeader = getGuestRevealHeaderQuiet(); // null = blocked saved shared wallet, no personal fallback
    setCreditsLoading(true);
    setCreditsError(null);
    try {
      const [commonRes, specialRes] = await Promise.all([
        guardedFetch(`${API_URL}/wine-imports/credits`, { headers }),
        walletHeader
          ? guardedFetch(`${API_URL}/wine-imports/bi/reveal-credits`, { headers: { ...headers, ...walletHeader } })
          : Promise.resolve(null),
      ]);
      const errors: string[] = [];
      if (commonRes.ok) {
        const common = await commonRes.json() as { credits_remaining: number; credits_total: number };
        setCredits(common.credits_remaining);
        setCreditsTotal(common.credits_total);
      } else {
        errors.push("Não foi possível carregar seus créditos de busca.");
      }
      if (!specialRes) {
        setSpecialCredits(null);
      } else if (specialRes.ok) {
        const special = await specialRes.json() as { credits_remaining: number; credits_total: number };
        setSpecialCredits(special.credits_remaining);
        setSpecialCreditsTotal(special.credits_total);
      } else {
        errors.push("Não foi possível carregar seus créditos de revelação.");
      }
      setCreditsError(errors.length > 0 ? errors.join(" ") : null);
    } catch {
      setCreditsError("Não foi possível atualizar os créditos do Ideal.BI.");
    } finally {
      setCreditsLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => { void fetchBiCredits(); }, [fetchBiCredits]);
  useEffect(() => {
    const a = DeviceEventEmitter.addListener('ibhub:reveal-wallet-changed', () => { void fetchBiCredits(); });
    const b = DeviceEventEmitter.addListener('ibhub:guest-changed', () => { void fetchBiCredits(); });
    return () => { a.remove(); b.remove(); };
  }, [fetchBiCredits]);

  const hasPersonalAccess = permHasFeature("mercado:busca") || permHasFeature("mercado:idealbi") || isAdmin;
  const hasSearchAccess = hasPersonalAccess;

  return (
    <View style={{ flex: 1 }}>
      {/* Sub-tab bar: Busca | Apresentações */}
      <View style={[styles.periodRow, { backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: colors.border }]}>
        {([
          { key: "busca",         label: t("mercado_screen.tab_busca")         },
          { key: "apresentacoes", label: t("mercado_screen.tab_apresentacoes") },
        ] as { key: "busca" | "apresentacoes"; label: string }[]).map(tab => {
          const active = subTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.periodBtn, active && [styles.periodBtnActive, { backgroundColor: colors.gold }]]}
              onPress={() => setSubTab(tab.key)}
            >
              <Text style={[styles.periodBtnText, { color: active ? "#fff" : colors.mutedForeground }]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {subTab === "busca" ? (
        !hasSearchAccess ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 16 }}>
            <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: "#c9a84c18", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 36 }}>🔒</Text>
            </View>
            <Text style={{ fontSize: 20, fontWeight: "800", color: colors.navy, textAlign: "center" }}>{t("mercado_screen.idealbi_paywall_title")}</Text>
            <Text style={{ fontSize: 14, color: colors.mutedForeground, textAlign: "center", lineHeight: 21 }}>
              {Platform.OS === "ios" ? t("mercado_screen.idealbi_paywall_desc_ios") : t("mercado_screen.idealbi_paywall_desc")}
            </Text>
            <TouchableOpacity
                style={{ backgroundColor: colors.gold, paddingHorizontal: 28, paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 8 }}
                onPress={() => router.push("/subscription")}
              >
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>{t("mercado_screen.locked_see_plans")}</Text>
              </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Credits: two separate boxes — monthly (resets) vs special/avulso (counter) */}
            {(() => {
              const c = credits;
              const total = creditsTotal;
              const extra = specialCredits ?? 0;
              const monthly = c;
              const monColor  = monthly === null || monthly >= 2 ? "#16a34a" : monthly === 1 ? "#d97706" : "#dc2626";
              const monBg     = monthly === null || monthly >= 2 ? "#dcfce7" : monthly === 1 ? "#fef3c7" : "#fef2f2";
              const monBorder = monthly === null || monthly >= 2 ? "#bbf7d0" : monthly === 1 ? "#fde68a" : "#fecaca";
              const hasExtra  = extra > 0;
              return (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 2, gap: 8 }}>
                  {creditsLoading ? (
                    <ActivityIndicator size="small" color={colors.gold} />
                  ) : (
                    <>
                      {/* Monthly credits (reset every billing cycle) */}
                      <View style={{ minWidth: 92, backgroundColor: monBg, borderWidth: 1, borderColor: monBorder, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                          <Feather name="zap" size={13} color={monColor} />
                          <Text style={{ fontSize: 14, fontWeight: "800", color: monColor }}>{monthly ?? "—"}/{total}</Text>
                        </View>
                        <Text style={{ fontSize: 10, fontWeight: "600", color: monColor, opacity: 0.85, marginTop: 1 }}>{t("mercado_screen.bi_credits_monthly_label")}</Text>
                      </View>
                      {/* Special (avulso) credits — counter, no monthly quota */}
                      <View style={{ minWidth: 92, backgroundColor: hasExtra ? "#fffbeb" : "#f3f4f6", borderWidth: 1, borderColor: hasExtra ? "#fcd34d" : "#e5e7eb", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                          <Text style={{ fontSize: 13 }}>⭐</Text>
                          <Text style={{ fontSize: 14, fontWeight: "800", color: hasExtra ? "#d97706" : "#9ca3af" }}>{extra}{specialCreditsTotal > 0 ? `/${specialCreditsTotal}` : ""}</Text>
                        </View>
                        <Text style={{ fontSize: 10, fontWeight: "600", color: hasExtra ? "#d97706" : "#9ca3af", opacity: 0.9, marginTop: 1 }}>{t("mercado_screen.bi_credits_special_label")}</Text>
                      </View>
                    </>
                  )}
                </View>
              );
            })()}
            {creditsError && (
              <Text style={{ paddingHorizontal: 16, paddingTop: 6, fontSize: 12, color: colors.destructive }}>
                {creditsError}
              </Text>
            )}
            <IdealBISearchView
              colors={colors}
              bottomPad={bottomPad}
              credits={credits}
              creditsTotal={creditsTotal}
              creditsLoading={creditsLoading}
              setCredits={setCredits}
              setCreditsTotal={setCreditsTotal}
              specialCredits={specialCredits}
              setSpecialCredits={setSpecialCredits}
            />
          </>
        )
      ) : (
        <ApresentacoesView colors={colors} bottomPad={bottomPad} session={session} isAdmin={isAdmin} />
      )}
    </View>
  );
}

export default function MercadoScreen() {
  const calculatorParams = useLocalSearchParams<{ ferramenta?: string; periodo?: string; abrir?: string }>();
  const calculatorRequest = calculatorParams.ferramenta === "import-calculator" ? (calculatorParams.abrir || "direct") : undefined;
  const { t } = useTranslation();
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { user, profile, session } = useAuth();
  const { hasNewPost } = useMarketFeedBadge();

  const [period,       setPeriod]       = useState<Period>("ano");
  const [mainTab,      setMainTab]      = useState<MercadoTab>("idealbi");
  useEffect(() => {
    if (!calculatorRequest) return;
    setMainTab("visao");
    const period = calculatorParams.periodo;
    if (period === "mes" || period === "trimestre" || period === "ano") setPeriod(period);
  }, [calculatorRequest, calculatorParams.periodo]);
  const [data,         setData]         = useState<API.MarketOverview>(FALLBACK.ano);
  const [loading,      setLoading]      = useState(false);
  const { hasFeature, isLoading: calculatorPermissionsLoading } = usePermissions();

  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 84 : 84 + insets.bottom;

  const cache = useRef<Partial<Record<Period, API.MarketOverview>>>({});
  const overviewScrollRef = useRef<ScrollView>(null);
  const calculatorTop = useRef(0);
  const navigateCalculator = useCallback((_section: "results" | "details", offset: number) => {
    // Root's 12px top margin doubles as breathing room above the requested anchor.
    overviewScrollRef.current?.scrollTo({ y: Math.max(0, calculatorTop.current + offset), animated: true });
  }, []);

  const loadPeriod = useCallback(async (p: Period) => {
    if (cache.current[p]) { setData(cache.current[p]!); return; }
    setLoading(true);
    try {
      const result = await API.fetchMarketOverview(p);
      const resolved = result ?? FALLBACK[p];
      cache.current[p] = resolved;
      setData(resolved);
    } catch {
      // Network/API error: keep showing FALLBACK data already in state
    } finally {
      setLoading(false);
    }
  }, []);

  // Lazy-load the "Visão" market overview: only fetch when that tab is actually
  // viewed. The screen opens on the "idealbi" feed tab by default, so fetching
  // the overview on mount was a redundant network round-trip competing with the
  // feed load (noticeably slow on Android). Results stay cached per period.
  useEffect(() => {
    if (mainTab === "visao") loadPeriod(period);
  }, [mainTab, period, loadPeriod]);

  const can = useCallback((_key: string): boolean => {
    return hasFeature("mercado:idealbi") || hasFeature(`mercado:${period}`);
  }, [hasFeature, period]);

  const periods: { key: Period; label: string }[] = [
    { key: "mes",       label: t("mercado_screen.period_mes")       },
    { key: "trimestre", label: t("mercado_screen.period_trimestre") },
    { key: "ano",       label: t("mercado_screen.period_ano")       },
  ];

  const handleShare = async (tend: API.MarketTendencia) => {
    try {
      await Share.share({
        title: tend.title,
        message: `${tend.title}\n\n${tend.pos ? "+" : ""}${tend.change}% — ${tend.desc}`,
      });
    } catch (_) {}
  };

  // Max pct for relative progress bars in regioes
  const maxPct = data.regioes.length > 0 ? Math.max(...data.regioes.map(r => r.pct)) : 1;
  // Max volume value (parse numeric part) for variedades
  const parseVol = (v: string) => parseFloat(v.replace(/[^\d.]/g, "")) || 0;
  const maxVol   = data.variedades.length > 0 ? Math.max(...data.variedades.map(v => parseVol(v.volume))) : 1;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 14, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.headerTitle,    { color: colors.navy }]}>{t("mercado_screen.header_title")}</Text>
          <Text style={[styles.headerSubtitle, { color: colors.mutedForeground }]}>{t("mercado_screen.header_subtitle")}</Text>
        </View>
      </View>

      {/* Main Tabs */}
      <View style={[styles.mainTabRow, { backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        {([
          { key: "idealbi",      label: t("mercado_screen.tab_idealbi"),      icon: "radio"       },
          { key: "visao",        label: t("mercado_screen.tab_visao"),        icon: "bar-chart-2" },
          { key: "inteligencia", label: t("mercado_screen.tab_inteligencia"), icon: "search"      },
        ] as { key: MercadoTab; label: string; icon: any }[]).map(tab => {
          const isActive = mainTab === tab.key;
          const showDot  = tab.key === "idealbi" && hasNewPost && !isActive;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.mainTabBtn, isActive && [styles.mainTabBtnActive, { backgroundColor: "#fff", borderColor: colors.border }]]}
              onPress={() => setMainTab(tab.key)}
            >
              <View style={{ position: "relative" }}>
                <Feather name={tab.icon} size={14} color={isActive ? colors.navy : colors.mutedForeground} />
                {showDot && (
                  <View style={{ position: "absolute", top: -3, right: -4, width: 7, height: 7, borderRadius: 4, backgroundColor: "#dc2626" }} />
                )}
              </View>
              <Text style={[styles.mainTabText, { color: isActive ? colors.navy : colors.mutedForeground, fontWeight: isActive ? "700" : "500" }]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {mainTab === "idealbi" ? (
        <IdealBIFeedMobile
          userId={user?.id ?? ""}
          isAdmin={profile?.is_admin ?? false}
          colors={colors}
          bottomPad={bottomPad}
        />
      ) : mainTab === "inteligencia" ? (
        <InteligenciaView colors={colors} bottomPad={bottomPad} session={session} isAdmin={profile?.is_admin ?? false} />
      ) : (
        <KeyboardAwareScrollViewCompat scrollRef={overviewScrollRef} contentContainerStyle={{ paddingBottom: bottomPad }} showsVerticalScrollIndicator={false} bottomOffset={24} keyboardShouldPersistTaps="handled">

          {/* Period filter */}
          <View style={[styles.periodRow, { backgroundColor: "#fff" }]}>
            {periods.map(p => (
              <TouchableOpacity
                key={p.key}
                style={[styles.periodBtn, period === p.key && [styles.periodBtnActive, { backgroundColor: colors.gold }]]}
                onPress={() => setPeriod(p.key)}
              >
                <Text style={[styles.periodBtnText, { color: period === p.key ? "#fff" : colors.mutedForeground }]}>
                  {p.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Calculadora tributária — independente do carregamento dos indicadores */}
          {!calculatorPermissionsLoading && (
            <View onLayout={event => { calculatorTop.current = event.nativeEvent.layout.y; }}>
              {profile?.is_admin || hasFeature(CALCULATOR_FEATURE)
                ? <ImportTaxCalculator onNavigate={navigateCalculator} openRequest={calculatorRequest} />
                : <CalculatorAccessPreview />}
            </View>
          )}

          {loading ? (
            <ActivityIndicator color={colors.gold} style={{ marginTop: 40 }} size="large" />
          ) : (
            <>
              {/* KPIs */}
              {can("kpis") ? (
                <View style={styles.kpiList}>
                  {data.kpis.map(kpi => (
                    <KPICard key={kpi.label} kpi={kpi} colors={colors} />
                  ))}
                </View>
              ) : (
                <LockedSection title={t("mercado_screen.section_kpis")} icon="activity" colors={colors} />
              )}

              {/* Área: Exportações vs Importações */}
              {can("graficos") ? (
                <>
                  <View style={[styles.chartCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                    <View style={styles.chartHeader}>
                      <Text style={[styles.chartTitle, { color: colors.navy }]}>{data.chart_area?.title || t("mercado_screen.chart_area_title")}</Text>
                    </View>
                    <AreaChart data={data.chart_area} />
                    <View style={styles.legend}>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: colors.gold }]} />
                        <Text style={[styles.legendText, { color: colors.mutedForeground }]}>{t("mercado_screen.legend_exportacoes")}</Text>
                      </View>
                      <View style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: "#ef4444" }]} />
                        <Text style={[styles.legendText, { color: colors.mutedForeground }]}>{t("mercado_screen.legend_importacoes")}</Text>
                      </View>
                      <TouchableOpacity style={styles.fonteBtn}>
                        <Feather name="info" size={11} color={colors.mutedForeground} />
                        <Text style={[styles.fonteText, { color: colors.mutedForeground }]}>{t("mercado_screen.fonte_label")}</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={[styles.chartHint, { color: colors.mutedForeground }]}>
                      {t("mercado_screen.chart_area_hint")}
                    </Text>
                  </View>

                  {/* Barras: Produção Nacional */}
                  <View style={[styles.chartCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                    <View style={styles.chartHeader}>
                      <Text style={[styles.chartTitle, { color: colors.navy }]}>{data.chart_bar?.title || t("mercado_screen.chart_bar_title")}</Text>
                    </View>
                    <BarChart data={data.chart_bar} />
                    <TouchableOpacity style={[styles.fonteBtn, { alignSelf: "flex-end" }]}>
                      <Feather name="info" size={11} color={colors.mutedForeground} />
                      <Text style={[styles.fonteText, { color: colors.mutedForeground }]}>{t("mercado_screen.fonte_label")}</Text>
                    </TouchableOpacity>
                    <Text style={[styles.chartHint, { color: colors.mutedForeground }]}>
                      {t("mercado_screen.chart_bar_hint")}
                    </Text>
                  </View>
                </>
              ) : (
                <LockedSection title={t("mercado_screen.section_graficos")} icon="bar-chart-2" colors={colors} />
              )}

              {/* Tendências */}
              {can("tendencias") ? (
                <View style={styles.section}>
                  <Text style={[styles.sectionTitle, { color: colors.navy }]}>{t("mercado_screen.section_tendencias")}</Text>
                  {data.tendencias.map(tend => (
                    <View key={tend.title} style={[styles.tendCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                      <View style={styles.tendHeader}>
                        <Text style={[styles.tendTitle, { color: colors.navy }]}>{tend.title}</Text>
                        <Text style={[styles.tendChange, { color: tend.pos ? "#16a34a" : "#dc2626" }]}>
                          {tend.pos ? "+" : ""}{tend.change}%
                        </Text>
                      </View>
                      <Text style={[styles.tendDesc, { color: colors.mutedForeground }]}>{tend.desc}</Text>
                      <View style={styles.tendFooter}>
                        <TouchableOpacity style={styles.fonteBtn}>
                          <Feather name="info" size={11} color={colors.mutedForeground} />
                          <Text style={[styles.fonteText, { color: colors.mutedForeground }]}>{t("mercado_screen.fonte_label")}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.shareBtn, { backgroundColor: colors.gold + "15" }]}
                          onPress={() => handleShare(tend)}
                        >
                          <Feather name="share-2" size={13} color={colors.gold} />
                          <Text style={[styles.shareText, { color: colors.gold }]}>{t("mercado_screen.share_btn")}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <LockedSection title={t("mercado_screen.section_tendencias")} icon="trending-up" colors={colors} />
              )}

              {/* Regiões Produtoras */}
              {can("regioes") ? (
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Text style={{ fontSize: 18, marginRight: 6 }}>🍇</Text>
                  <Text style={[styles.sectionTitle, { color: colors.navy }]}>{t("mercado_screen.section_regioes")}</Text>
                </View>
                <View style={[styles.tableCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                  {data.regioes.map((r, idx) => (
                    <View
                      key={r.name}
                      style={[styles.tableRow, { borderBottomColor: colors.border }, idx === data.regioes.length - 1 && { borderBottomWidth: 0 }]}
                    >
                      <Text style={[styles.tableRank, { color: colors.mutedForeground }]}>{r.rank}</Text>
                      <View style={styles.tableMain}>
                        <View style={styles.tableNameRow}>
                          <Text style={[styles.tableName, { color: colors.navy }]}>{r.name}</Text>
                          <Text style={[styles.tablePct, { color: colors.navy }]}>{r.pct}%</Text>
                        </View>
                        <Text style={[styles.tableVolume, { color: colors.mutedForeground }]}>{r.volume}</Text>
                        <View style={[styles.progressBg, { backgroundColor: colors.border }]}>
                          <View
                            style={[
                              styles.progressFill,
                              { backgroundColor: colors.gold, width: `${(r.pct / maxPct) * 100}%` },
                            ]}
                          />
                        </View>
                      </View>
                    </View>
                  ))}
                  <TouchableOpacity style={[styles.fonteBtn, { alignSelf: "flex-end", padding: 10 }]}>
                    <Feather name="info" size={11} color={colors.mutedForeground} />
                    <Text style={[styles.fonteText, { color: colors.mutedForeground }]}>{t("mercado_screen.fonte_label")}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              ) : (
                <LockedSection title={t("mercado_screen.section_regioes")} icon="map-pin" colors={colors} />
              )}

              {/* Variedades em Destaque */}
              {can("variedades") ? (
                <View style={styles.section}>
                  <View style={styles.sectionTitleRow}>
                    <MaterialCommunityIcons name="glass-wine" size={18} color={colors.navy} style={{ marginRight: 6 }} />
                    <Text style={[styles.sectionTitle, { color: colors.navy }]}>{t("mercado_screen.section_variedades")}</Text>
                  </View>
                  <View style={[styles.tableCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                    {data.variedades.map((v, idx) => {
                      const vol = parseVol(v.volume);
                      const barPct = maxVol > 0 ? (vol / maxVol) * 100 : 0;
                      return (
                        <View
                          key={v.name}
                          style={[styles.tableRow, { borderBottomColor: colors.border }, idx === data.variedades.length - 1 && { borderBottomWidth: 0 }]}
                        >
                          <View style={styles.tableMain}>
                            <View style={styles.tableNameRow}>
                              <Text style={[styles.tableName, { color: colors.navy }]}>{v.name}</Text>
                              <Text style={[styles.tablePct, { color: v.change >= 0 ? "#16a34a" : "#dc2626" }]}>
                                {v.change >= 0 ? "+" : ""}{v.change}%
                              </Text>
                            </View>
                            <Text style={[styles.tableVolume, { color: colors.mutedForeground }]}>{v.volume}</Text>
                            <View style={[styles.progressBg, { backgroundColor: colors.border }]}>
                              <View
                                style={[
                                  styles.progressFill,
                                  { backgroundColor: v.change >= 0 ? "#16a34a" : "#dc2626", width: `${barPct}%` },
                                ]}
                              />
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <LockedSection title={t("mercado_screen.section_variedades")} icon="git-merge" colors={colors} />
              )}

              {/* Última atualização */}
              {data.updated_at ? (
                <Text style={[styles.updatedAt, { color: colors.mutedForeground }]}>
                  {t("mercado_screen.updated_at", { date: new Date(data.updated_at).toLocaleDateString(i18n.resolvedLanguage ?? i18n.language, { day: "2-digit", month: "short", year: "numeric" }) })}
                </Text>
              ) : null}
            </>
          )}
        </KeyboardAwareScrollViewCompat>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container:      { flex: 1 },
  header:         { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  headerTitle:    { fontSize: 26, fontWeight: "800" },
  headerSubtitle: { fontSize: 13, marginTop: 2 },

  lockedCard:       { marginHorizontal: 16, marginTop: 4, marginBottom: 4, borderRadius: 12, borderWidth: 1, padding: 20, alignItems: "center", gap: 8 },
  lockedIconBox:    { width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  lockedTitle:      { fontSize: 16, fontWeight: "700" },
  lockedSub:        { fontSize: 13, textAlign: "center", lineHeight: 18 },
  lockedBadge:      { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, marginTop: 4 },
  lockedBadgeText:  { fontSize: 12, fontWeight: "600" },

  mainTabRow:      { flexDirection: "row", padding: 8, gap: 6, borderBottomWidth: 1 },
  mainTabBtn:      { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: "transparent" },
  mainTabBtnActive:{},
  mainTabText:     { fontSize: 12 },
  // Leaderboard
  topTitle:         { fontSize: 20, fontWeight: "800", paddingHorizontal: 16, paddingTop: 12 },
  topSub:           { fontSize: 13, paddingHorizontal: 16, paddingBottom: 12 },
  topEmpty:         { alignItems: "center", gap: 10, paddingTop: 60 },
  topEmptyText:     { fontSize: 14 },
  leaderRow:        { flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 16, marginBottom: 10, borderRadius: 12, borderWidth: 1, padding: 14 },
  leaderRank:       { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  leaderRankText:   { fontSize: 14, fontWeight: "800" },
  leaderAvatar:     {},
  leaderAvatarCircle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  leaderName:       { fontSize: 14, fontWeight: "700" },
  leaderHeadline:   { fontSize: 12, marginTop: 1 },
  leaderLocRow:     { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 },
  leaderLoc:        { fontSize: 11 },
  leaderStats:      { alignItems: "flex-end" },
  leaderFollowers:  { fontSize: 18, fontWeight: "800" },
  leaderFollowersLabel: { fontSize: 10 },

  periodRow:       { flexDirection: "row", paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  periodBtn:       { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 20 },
  periodBtnActive: {},
  periodBtnText:   { fontSize: 12, fontWeight: "600" },

  kpiList:    { gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  kpiCard:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderRadius: 12, borderWidth: 1 },
  kpiLeft:    { flexDirection: "row", alignItems: "center", gap: 14, flex: 1 },
  kpiIconBox: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  kpiLabel:   { fontSize: 12 },
  kpiPeriod:  { fontSize: 11 },
  kpiValue:   { fontSize: 22, fontWeight: "800", marginTop: 2 },
  kpiRight:   { alignItems: "flex-end", gap: 6 },
  kpiChange:  { fontSize: 14, fontWeight: "700" },

  kpiModalOverlay:    { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 28 },
  kpiModal:           { width: "100%", maxWidth: 340, borderRadius: 18, padding: 22, alignItems: "center", gap: 10, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 18, elevation: 8 },
  kpiModalIconBox:    { width: 54, height: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  kpiModalTitle:      { fontSize: 18, fontWeight: "800", textAlign: "center" },
  kpiModalDesc:       { fontSize: 13, lineHeight: 19, textAlign: "center" },
  kpiModalDivider:    { height: 1, width: "100%", marginVertical: 4 },
  kpiModalMeta:       { flexDirection: "row", alignItems: "center", gap: 6 },
  kpiModalMetaText:   { fontSize: 12 },
  kpiModalCloseBtn:   { marginTop: 8, paddingHorizontal: 36, paddingVertical: 12, borderRadius: 10 },
  kpiModalCloseBtnText:{ color: "#fff", fontSize: 14, fontWeight: "700" },

  chartCard:   { margin: 16, marginTop: 10, padding: 16, borderRadius: 14, borderWidth: 1, gap: 12 },
  chartHeader: {},
  chartTitle:  { fontSize: 15, fontWeight: "700", lineHeight: 20 },
  chartHint:   { fontSize: 11, textAlign: "center", marginTop: -4 },
  legend:      { flexDirection: "row", alignItems: "center", gap: 14 },
  legendItem:  { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot:   { width: 10, height: 10, borderRadius: 5 },
  legendText:  { fontSize: 12 },
  fonteBtn:    { flexDirection: "row", alignItems: "center", gap: 3, marginLeft: "auto" },
  fonteText:   { fontSize: 11 },

  section:         { paddingHorizontal: 16, paddingBottom: 8, gap: 10 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center" },
  sectionTitle:    { fontSize: 18, fontWeight: "800" },

  tendCard:    { borderRadius: 12, borderWidth: 1, padding: 14, gap: 6 },
  tendHeader:  { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  tendTitle:   { fontSize: 15, fontWeight: "700", flex: 1, marginRight: 8, lineHeight: 20 },
  tendChange:  { fontSize: 14, fontWeight: "800" },
  tendDesc:    { fontSize: 13, lineHeight: 19 },
  tendFooter:  { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  shareBtn:    { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  shareText:   { fontSize: 12, fontWeight: "600" },

  tableCard:     { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  tableRow:      { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 14, borderBottomWidth: 1 },
  tableRank:     { width: 22, fontSize: 14, fontWeight: "600" },
  tableMain:     { flex: 1, gap: 4 },
  tableNameRow:  { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tableName:     { fontSize: 15, fontWeight: "600" },
  tableVolume:   { fontSize: 12 },
  tablePct:      { fontSize: 15, fontWeight: "700" },
  progressBg:    { height: 5, borderRadius: 3, overflow: "hidden", marginTop: 2 },
  progressFill:  { height: 5, borderRadius: 3 },

  updatedAt: { fontSize: 11, textAlign: "center", paddingVertical: 12 },

  apresentacoesEmpty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40, gap: 14 },
  apresentacoesIcon:  { width: 80, height: 80, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  apresentacoesTitle: { fontSize: 18, fontWeight: "700", textAlign: "center" },
  apresentacoesSub:   { fontSize: 14, textAlign: "center", lineHeight: 20 },

  presentCard:           { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  presentCoverFrame:     { width: "100%", height: 160, position: "relative", overflow: "hidden" },
  presentCover:          { width: "100%", height: 160 },
  presentCoverPlaceholder:{ width: "100%", height: 160, alignItems: "center", justifyContent: "center" },
  presentBody:           { padding: 14, rowGap: 6 },
  presentTitle:          { fontSize: 16, fontWeight: "700" },
  presentDesc:           { fontSize: 13, lineHeight: 19 },
  presentFooter:         { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  presentLink:           { fontSize: 13, fontWeight: "600" },
});

export { TabErrorBoundary as ErrorBoundary } from "@/components/TabErrorBoundary";
