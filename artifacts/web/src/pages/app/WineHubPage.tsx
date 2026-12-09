import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { fetchWines, Wine, WineScore, WineFacets } from "@/services/wineHub";
import { AddWineToHubModal } from "@/components/AddWineToHubModal";
import { fmtNumber } from "@/lib/formatLocale";
import { Icon } from "@/components/ui/Icon";

// ── Design tokens ─────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

// ── Helpers ───────────────────────────────────────────────────────────────────
const FLAG_MAP: Record<string, string> = {
  "Brasil": "🇧🇷", "France": "🇫🇷", "França": "🇫🇷",
  "Italy": "🇮🇹", "Itália": "🇮🇹", "Spain": "🇪🇸", "Espanha": "🇪🇸",
  "Portugal": "🇵🇹", "Argentina": "🇦🇷", "Chile": "🇨🇱",
  "USA": "🇺🇸", "EUA": "🇺🇸", "Germany": "🇩🇪", "Alemanha": "🇩🇪",
  "Australia": "🇦🇺", "Austrália": "🇦🇺", "New Zealand": "🇳🇿",
  "Nova Zelândia": "🇳🇿", "South Africa": "🇿🇦", "África do Sul": "🇿🇦",
  "Uruguay": "🇺🇾", "Uruguai": "🇺🇾",
};
function flag(country?: string | null) { return country ? (FLAG_MAP[country] ?? "🌐") : ""; }

// ── ScorePill ─────────────────────────────────────────────────────────────────
function ScorePill({ score }: { score: WineScore }) {
  const { t } = useTranslation();
  const nota = score.is_official ? score.nota : score.avg;
  if (nota == null) return null;
  if (score.is_official) {
    return (
      <span style={{
        display: "inline-flex", alignItems: "center", gap: 4,
        background: GOLD + "18", border: `1px solid ${GOLD}55`,
        borderRadius: 8, padding: "3px 8px", fontSize: 12, fontWeight: 800,
        color: NAVY, whiteSpace: "nowrap",
      }}>
        🏅 <span style={{ color: GOLD }}>{Math.round(nota)}</span>
        <span style={{ fontWeight: 400, color: MUTED, fontSize: 11 }}>/100</span>
        <span style={{ fontWeight: 600, color: MUTED, fontSize: 11 }}>· {score.source}</span>
      </span>
    );
  }
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      background: "#f0f0f0", border: `1px solid ${BORDER}`,
      borderRadius: 8, padding: "3px 8px", fontSize: 12, fontWeight: 700,
      color: MUTED, whiteSpace: "nowrap",
    }}>
      👥 <span>{Math.round(nota)}</span>
      <span style={{ fontWeight: 400, fontSize: 11 }}>· {t("wine_pg_community_label")} ({score.count})</span>
    </span>
  );
}

// ── WineCard ──────────────────────────────────────────────────────────────────
function WineCard({ wine, onClick }: { wine: Wine; onClick: () => void }) {
  const { t, i18n } = useTranslation();
  const officialScores = wine.scores.filter((s) => s.is_official);
  const communityScore = wine.scores.find((s) => !s.is_official);
  const topOfficial    = officialScores[0];
  const badgeScore     = topOfficial?.nota ?? communityScore?.avg;
  const badgeIsOfficial = topOfficial != null;
  const badgeSource    = badgeIsOfficial ? topOfficial.source : (communityScore ? t("wine_pg_community_label") : null);

  return (
    <div
      onClick={onClick}
      style={{
        background: WHITE,
        border: `1px solid ${BORDER}`,
        borderRadius: 14,
        padding: "14px 16px",
        cursor: "pointer",
        transition: "box-shadow 0.15s",
        display: "flex",
        flexDirection: "row",
        gap: 0,
      }}
      onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.boxShadow = "0 4px 16px rgba(0,0,0,0.1)"; }}
      onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.boxShadow = "none"; }}
    >
      {/* Left score block */}
      <div style={{
        width: 62,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        borderRight: `1px solid ${BORDER}`,
        marginRight: 14,
        paddingRight: 14,
        gap: 3,
      }}>
        <div style={{
          fontSize: 22,
          fontWeight: 900,
          lineHeight: 1,
          color: badgeIsOfficial ? GOLD : (badgeScore != null ? MUTED : BORDER),
        }}>
          {badgeScore != null ? Math.round(badgeScore) : "–"}
        </div>
        {badgeSource && (
          <div style={{
            fontSize: 9,
            color: MUTED,
            textAlign: "center",
            lineHeight: 1.3,
            maxWidth: 58,
            wordBreak: "break-word",
          }}>
            {badgeSource}
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {/* Name + producer */}
        <div>
          <div style={{ fontWeight: 800, fontSize: 15, color: NAVY, marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {wine.nome}
          </div>
          <div style={{ fontSize: 12, color: MUTED }}>
            {wine.produtor}{wine.safra ? ` · ${wine.safra}` : ""}
          </div>
        </div>

        {/* Meta */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {wine.pais && (
            <span style={{ fontSize: 13 }}>
              {flag(wine.pais)} <span style={{ fontSize: 11, color: MUTED }}>{wine.pais}{wine.regiao ? ` · ${wine.regiao}` : ""}</span>
            </span>
          )}
          {wine.tipo && (
            <span style={{
              fontSize: 11, fontWeight: 700, color: GOLD,
              background: GOLD + "18", borderRadius: 6, padding: "2px 7px",
            }}>{wine.tipo}{wine.cor ? ` · ${wine.cor}` : ""}</span>
          )}
          {wine.uva && (
            <span style={{ fontSize: 11, color: MUTED }}><Icon name="grape" size={16} style={{ marginRight: 6 }} />{wine.uva}</span>
          )}
          {wine.preco_real != null && (
            <span style={{ fontSize: 11, color: MUTED }}>
              R$ {fmtNumber(wine.preco_real, { minimumFractionDigits: 0 }, i18n.language)}
            </span>
          )}
        </div>

        {/* Importer */}
        {wine.importador && (
          <div style={{ fontSize: 11, color: MUTED }}>
            <Icon name="building" size={16} style={{ marginRight: 6 }} />{wine.importador}
          </div>
        )}
      </div>
    </div>
  );
}

// ── FilterChip ────────────────────────────────────────────────────────────────
function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "7px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600,
        cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
        background: active ? NAVY : WHITE, color: active ? WHITE : MUTED,
        border: `1px solid ${active ? NAVY : BORDER}`, transition: "all 0.15s",
      }}
    >
      {label}
    </button>
  );
}

// ── FilterSelect ──────────────────────────────────────────────────────────────
function FilterSelect({
  label, value, options, onChange,
}: { label: string; value: string; options?: string[]; onChange: (v: string) => void }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{
        padding: "7px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600,
        border: `1px solid ${value ? GOLD : BORDER}`, cursor: "pointer",
        fontFamily: "inherit", background: value ? GOLD + "12" : WHITE,
        color: value ? NAVY : MUTED, outline: "none",
      }}
    >
      <option value="">{label}</option>
      {(options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
const PAGE_SIZE = 24;

export default function WineHubPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const [showAddModal, setShowAddModal] = useState(false);
  const [wines, setWines]       = useState<Wine[]>([]);
  const [total, setTotal]       = useState(0);
  const [page, setPage]         = useState(1);
  const [loading, setLoading]   = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [facets, setFacets]     = useState<WineFacets>({ paises: [], tipos: [], cores: [], importadores: [], sources: [] });

  // Filters
  const [search, setSearch]     = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [tipo, setTipo]         = useState("");
  const [cor, setCor]           = useState("");
  const [pais, setPais]         = useState("");
  const [importador, setImportador] = useState("");
  const [source, setSource]     = useState("");
  const [precoMin, setPrecoMin] = useState("");
  const [precoMax, setPrecoMax] = useState("");
  const [sort, setSort]         = useState("score");

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebouncedQ(search), 400);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  // Initial load + filter change
  const loadWines = useCallback(async (reset = true) => {
    const nextPage = reset ? 1 : page + 1;
    if (reset) setLoading(true); else setLoadingMore(true);
    const result = await fetchWines({
      q: debouncedQ || undefined,
      tipo: tipo || undefined,
      cor: cor || undefined,
      pais: pais || undefined,
      importador: importador || undefined,
      source: source || undefined,
      preco_min: precoMin ? parseFloat(precoMin) : undefined,
      preco_max: precoMax ? parseFloat(precoMax) : undefined,
      page: nextPage,
      page_size: PAGE_SIZE,
      sort,
    });
    if (reset) {
      setWines(result.wines);
      setPage(1);
    } else {
      setWines((prev) => [...prev, ...result.wines]);
      setPage(nextPage);
    }
    setTotal(result.total);
    if (result.facets.paises.length || reset) setFacets(result.facets);
    setLoading(false);
    setLoadingMore(false);
  }, [debouncedQ, tipo, pais, importador, source, precoMin, precoMax, sort, page]);

  useEffect(() => {
    loadWines(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQ, tipo, cor, pais, importador, source, precoMin, precoMax, sort]);

  const hasMore = wines.length < total;

  const SORT_OPTIONS: [string, string][] = [
    ["score",      `🏅 ${t("wine_hub_sort_score")}`],
    ["reviews",    `📊 ${t("wine_hub_sort_reviews")}`],
    ["price_asc",  `💰 ${t("wine_hub_sort_price_asc")}`],
    ["price_desc", `💎 ${t("wine_hub_sort_price_desc")}`],
    ["recent",     `🕐 ${t("wine_hub_sort_recent")}`],
  ];

  return (
    <AppShell>
      <div style={{ maxWidth: 860, margin: "0 auto", padding: "0 0 80px" }}>

        {/* ── Sticky Header ── */}
        <div style={{
          padding: "24px 24px 16px", background: WHITE,
          borderBottom: `1px solid ${BORDER}`,
          position: "sticky", top: 0, zIndex: 20,
        }}>
          <div style={{ marginBottom: 14, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: NAVY }}>
                🍷 {t("wine_hub_title")}
              </h1>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED }}>
                {t("wine_hub_sub")}
              </p>
            </div>
            <button
              onClick={() => setShowAddModal(true)}
              style={{
                display: "flex", alignItems: "center", gap: 6, flexShrink: 0,
                padding: "9px 16px", borderRadius: 10, fontSize: 13, fontWeight: 700,
                background: NAVY, color: WHITE, border: "none", cursor: "pointer",
                fontFamily: "inherit", whiteSpace: "nowrap",
              }}
            >
              <span style={{ fontSize: 16, lineHeight: 1 }}>+</span>
              {t("wine_hub_add_btn")}
            </button>
          </div>

          {/* Search */}
          <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
            <input aria-label={t("wine_pg_hub_search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("wine_pg_hub_search")}
              style={{
                flex: 1, border: `1px solid ${BORDER}`, borderRadius: 10,
                padding: "10px 14px", fontSize: 14, fontFamily: "inherit",
                outline: "none", background: BG, color: NAVY,
              }}
            />
          </div>

          {/* Filter chips + selects */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <FilterSelect label={t("wine_pg_filter_type")} value={tipo} options={facets.tipos} onChange={setTipo} />
            <FilterSelect label={t("wine_pg_filter_color")} value={cor} options={facets.cores} onChange={setCor} />
            <FilterSelect label={t("wine_pg_filter_country")} value={pais} options={facets.paises} onChange={setPais} />
            <FilterSelect label={t("wine_pg_filter_importer")} value={importador} options={facets.importadores} onChange={setImportador} />
            <FilterSelect label={t("wine_pg_filter_source")} value={source} options={facets.sources} onChange={setSource} />
            {/* Price range */}
            <input aria-label={t("wine_pg_price_min")}
              value={precoMin}
              onChange={(e) => setPrecoMin(e.target.value)}
              placeholder={t("wine_pg_price_min")}
              inputMode="decimal"
              style={{
                border: `1px solid ${BORDER}`, borderRadius: 20, padding: "7px 12px",
                fontSize: 12, fontFamily: "inherit", background: precoMin ? NAVY : WHITE,
                color: precoMin ? WHITE : NAVY, outline: "none", width: 72,
              }}
            />
            <input aria-label={t("wine_pg_price_max")}
              value={precoMax}
              onChange={(e) => setPrecoMax(e.target.value)}
              placeholder={t("wine_pg_price_max")}
              inputMode="decimal"
              style={{
                border: `1px solid ${BORDER}`, borderRadius: 20, padding: "7px 12px",
                fontSize: 12, fontFamily: "inherit", background: precoMax ? NAVY : WHITE,
                color: precoMax ? WHITE : NAVY, outline: "none", width: 72,
              }}
            />
            {(tipo || cor || pais || importador || source || precoMin || precoMax) && (
              <button
                onClick={() => { setTipo(""); setCor(""); setPais(""); setImportador(""); setSource(""); setPrecoMin(""); setPrecoMax(""); }}
                style={{
                  padding: "7px 12px", borderRadius: 20, fontSize: 12, fontWeight: 600,
                  border: `1px solid ${BORDER}`, cursor: "pointer", background: WHITE, color: MUTED,
                  fontFamily: "inherit",
                }}
              >
                ✕ {t("wine_hub_clear_btn")}
              </button>
            )}
          </div>

          {/* Sort */}
          <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
            {SORT_OPTIONS.map(([key, label]) => (
              <FilterChip key={key} label={label} active={sort === key} onClick={() => setSort(key)} />
            ))}
          </div>
        </div>

        {/* ── Content ── */}
        {loading ? (
          <div style={{ textAlign: "center", padding: 80, color: MUTED }}><Icon name="hourglass" size={16} style={{ marginRight: 6 }} />{t("wine_hub_loading")}</div>
        ) : wines.length === 0 ? (
          <div style={{ textAlign: "center", padding: 80 }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🍷</div>
            <p style={{ fontSize: 15, fontWeight: 700, color: NAVY, margin: 0 }}>
              {t("wine_pg_empty")}
            </p>
            <p style={{ fontSize: 13, color: MUTED, marginTop: 6 }}>
              {t("wine_hub_empty_sub")}
            </p>
          </div>
        ) : (
          <div style={{ padding: "20px 24px" }}>
            {/* Stats bar */}
            <div style={{ display: "flex", gap: 20, marginBottom: 18 }}>
              <span>
                <strong style={{ color: NAVY }}>{total}</strong>
                <span style={{ fontSize: 13, color: MUTED, marginLeft: 4 }}>{t("wine_hub_wines_count")}</span>
              </span>
              <span>
                <strong style={{ color: NAVY }}>{wines.filter((w) => w.is_admin_upload).length}</strong>
                <span style={{ fontSize: 13, color: MUTED, marginLeft: 4 }}>{t("wine_hub_official_count")}</span>
              </span>
            </div>

            {/* Grid */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
              gap: 14,
            }}>
              {wines.map((wine) => (
                <WineCard
                  key={wine.id}
                  wine={wine}
                  onClick={() => setLocation(`/app/vinhos/${wine.id}`)}
                />
              ))}
            </div>

            {/* Load more */}
            {hasMore && (
              <div style={{ textAlign: "center", marginTop: 28 }}>
                <button
                  onClick={() => loadWines(false)}
                  disabled={loadingMore}
                  style={{
                    padding: "12px 32px", borderRadius: 10, fontSize: 14, fontWeight: 700,
                    border: `1px solid ${GOLD}`, cursor: "pointer", fontFamily: "inherit",
                    background: WHITE, color: NAVY,
                    opacity: loadingMore ? 0.6 : 1,
                  }}
                >
                  {loadingMore ? t("wine_pg_loading_more") : t("wine_pg_load_more", { n: total - wines.length })}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showAddModal && (
        <AddWineToHubModal
          onClose={() => setShowAddModal(false)}
          onSaved={() => setShowAddModal(false)}
        />
      )}
    </AppShell>
  );
}
