import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { supabase, getCachedSession } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDate as _fmtDate, fmtDateTime as _fmtDateTime } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

async function adminFetch(path: string): Promise<Response> {
  const session = await getCachedSession();
  const token = session?.access_token ?? "";
  return fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
}

interface CampaignProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  created_at: string;
  signup_utm_source: string | null;
  signup_utm_medium: string | null;
  signup_utm_campaign: string | null;
  signup_utm_term: string | null;
  signup_utm_content: string | null;
  signup_ref_page: string | null;
  platform: string | null;
}

interface CampaignVisit {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  ref_page: string | null;
  created_at: string;
}

interface GroupedCampaign {
  key: string;
  source: string;
  medium: string;
  campaign: string;
  signups: number;
  visits: number;
  latest: string;
  first_seen: string; // earliest visit (proxy for link creation date)
  ref_page: string | null;  // destination URL from first visit
  profiles: CampaignProfile[];
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return _fmtDate(iso, { day: "2-digit", month: "short", year: "numeric" }, lang);
}

function fmtDatetime(iso: string | null) {
  if (!iso) return "—";
  return _fmtDateTime(iso, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }, lang);
}

function convPct(visits: number, signups: number): string {
  if (!visits) return "—";
  return `${Math.round((signups / visits) * 100)}%`;
}

function groupData(profiles: CampaignProfile[], visits: CampaignVisit[]): GroupedCampaign[] {
  const map = new Map<string, GroupedCampaign>();

  // Count visits, track earliest visit (first_seen) and destination page (ref_page) per campaign key
  const visitCounts  = new Map<string, number>();
  const firstSeenMap = new Map<string, string>();
  const refPageMap   = new Map<string, string>(); // ref_page from the earliest visit
  for (const v of visits) {
    const src = v.utm_source ?? "(direto)";
    const med = v.utm_medium ?? "(sem meio)";
    const cam = v.utm_campaign ?? "(sem campanha)";
    const key = `${src}||${med}||${cam}`;
    visitCounts.set(key, (visitCounts.get(key) ?? 0) + 1);
    const prev = firstSeenMap.get(key);
    // Keep the data from the EARLIEST visit — that's the original link destination
    if (!prev || v.created_at < prev) {
      firstSeenMap.set(key, v.created_at);
      if (v.ref_page) refPageMap.set(key, v.ref_page);
    }
  }

  for (const p of profiles) {
    const source   = p.signup_utm_source   ?? "(direto)";
    const medium   = p.signup_utm_medium   ?? "(sem meio)";
    const campaign = p.signup_utm_campaign ?? "(sem campanha)";
    const key = `${source}||${medium}||${campaign}`;
    if (!map.has(key)) {
      map.set(key, { key, source, medium, campaign, signups: 0, visits: visitCounts.get(key) ?? 0, latest: p.created_at, first_seen: firstSeenMap.get(key) ?? p.created_at, ref_page: refPageMap.get(key) ?? null, profiles: [] });
    }
    const g = map.get(key)!;
    g.signups++;
    g.profiles.push(p);
    if (p.created_at > g.latest) g.latest = p.created_at;
  }

  // Also add campaigns that have visits but no signups yet
  for (const [key, count] of visitCounts.entries()) {
    if (!map.has(key)) {
      const [source, medium, campaign] = key.split("||");
      map.set(key, { key, source, medium, campaign, signups: 0, visits: count, latest: "", first_seen: firstSeenMap.get(key) ?? "", ref_page: refPageMap.get(key) ?? null, profiles: [] });
    }
  }

  // Sort by first_seen descending (most recently created link first)
  return Array.from(map.values()).sort((a, b) => {
    if (!a.first_seen && !b.first_seen) return 0;
    if (!a.first_seen) return 1;
    if (!b.first_seen) return -1;
    return b.first_seen.localeCompare(a.first_seen);
  });
}

/* ── UTM Link Builder ──────────────────────────────────────────────────────── */
function UtmBuilder({ onClose }: { onClose: () => void }) {
  const [baseUrl, setBaseUrl] = useState("https://www.ibhub.com.br/app/artigos/");
  const [source, setSource] = useState("instagram");
  const [medium, setMedium] = useState("stories");
  const [campaign, setCampaign] = useState("");
  const [term, setTerm] = useState("");
  const [content, setContent] = useState("");
  const [copied, setCopied] = useState(false);

  const build = () => {
    const ps: string[] = [];
    if (source.trim())   ps.push(`utm_source=${encodeURIComponent(source.trim())}`);
    if (medium.trim())   ps.push(`utm_medium=${encodeURIComponent(medium.trim())}`);
    if (campaign.trim()) ps.push(`utm_campaign=${encodeURIComponent(campaign.trim())}`);
    if (content.trim())  ps.push(`utm_content=${encodeURIComponent(content.trim())}`);
    if (term.trim())     ps.push(`utm_term=${encodeURIComponent(term.trim())}`);
    const base = baseUrl.trim().replace(/\?.*$/, "");
    return ps.length ? `${base}?${ps.join("&")}` : base;
  };

  const finalUrl = build();
  const isReady = source.trim() && campaign.trim();

  const copy = () => {
    navigator.clipboard.writeText(finalUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 620, padding: 32, boxShadow: "0 20px 60px rgba(0,0,0,0.18)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: NAVY }}>🔗 Gerador de Link UTM</div>
            <div style={{ fontSize: 13, color: "#6b7280", marginTop: 2 }}>Crie links rastreados para suas campanhas</div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 20, color: "#9ca3af" }}>✕</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={labelStyle}>URL base *</label>
            <input aria-label="https://www.ibhub.com.br/app/artigos/meu-artigo" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://www.ibhub.com.br/app/artigos/meu-artigo" style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }} />
          </div>
          <div>
            <label style={labelStyle}>Fonte (utm_source) *</label>
            <select value={source} onChange={(e) => setSource(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
              {["instagram", "facebook", "whatsapp", "linkedin", "email", "twitter", "google", "youtube", "outro"].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Canal (utm_medium) *</label>
            <select value={medium} onChange={(e) => setMedium(e.target.value)} style={{ ...inputStyle, width: "100%" }}>
              {["stories", "feed", "post", "bio", "email", "newsletter", "dm", "grupo", "cpc", "organic", "outro"].map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={labelStyle}>Nome da campanha (utm_campaign) *</label>
            <input aria-label="ex: lancamento-artigo-julho" value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="ex: lancamento-artigo-julho" style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }} />
          </div>
          <div>
            <label style={labelStyle}>Conteúdo (utm_content) <span style={{ color: "#9ca3af" }}>opcional</span></label>
            <input aria-label="ex: banner-topo" value={content} onChange={(e) => setContent(e.target.value)} placeholder="ex: banner-topo" style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }} />
          </div>
          <div>
            <label style={labelStyle}>Palavra-chave (utm_term) <span style={{ color: "#9ca3af" }}>opcional</span></label>
            <input aria-label="ex: vinho exportacao" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="ex: vinho exportacao" style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }} />
          </div>
        </div>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px", marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#9ca3af", marginBottom: 6, textTransform: "uppercase", letterSpacing: ".5px" }}>Link gerado</div>
          <div style={{ fontSize: 12, color: isReady ? NAVY : "#9ca3af", wordBreak: "break-all", lineHeight: 1.6 }}>
            {isReady ? finalUrl : "Preencha Fonte e Nome da campanha para gerar o link"}
          </div>
        </div>
        <button disabled={!isReady} onClick={copy} style={{ width: "100%", padding: "12px 0", borderRadius: 10, border: "none", cursor: isReady ? "pointer" : "not-allowed", background: isReady ? (copied ? "#166534" : GOLD) : "#f3f4f6", color: isReady ? (copied ? "#fff" : NAVY) : "#9ca3af", fontWeight: 800, fontSize: 15, transition: "all .2s" }}>
          {copied ? "✓ Link copiado!" : "Copiar link"}
        </button>
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 700, color: "#374151", marginBottom: 5 };
const inputStyle: React.CSSProperties = { padding: "9px 12px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13, outline: "none", fontFamily: "inherit", background: "#fff" };

const CUSTOM_LINKS_KEY = "ibhub_campaign_custom_links";

function loadCustomLinks(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(CUSTOM_LINKS_KEY) ?? "{}"); } catch { return {}; }
}
function saveCustomLink(campaignKey: string, baseUrl: string) {
  try {
    const map = loadCustomLinks();
    map[campaignKey] = baseUrl;
    localStorage.setItem(CUSTOM_LINKS_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

/** Reconstruct a representative UTM link for a grouped campaign.
 *  @param customBasePath  admin-provided override (path or full URL), wins over ref_page. */
function buildGroupLink(g: GroupedCampaign, customBasePath?: string): string {
  let basePath = "/";
  const raw = customBasePath ?? g.ref_page;
  if (raw) {
    try {
      const u = raw.startsWith("http")
        ? new URL(raw)
        : new URL("https://www.ibhub.com.br" + raw);
      basePath = u.pathname;
    } catch { /* ignore */ }
  }
  const ps: string[] = [];
  if (g.source   !== "(direto)"       ) ps.push(`utm_source=${encodeURIComponent(g.source)}`);
  if (g.medium   !== "(sem meio)"     ) ps.push(`utm_medium=${encodeURIComponent(g.medium)}`);
  if (g.campaign !== "(sem campanha)" ) ps.push(`utm_campaign=${encodeURIComponent(g.campaign)}`);
  return `https://www.ibhub.com.br${basePath}${ps.length ? "?" + ps.join("&") : ""}`;
}

/* ── Main Page ─────────────────────────────────────────────────────────────── */
export default function AdminCampanhas() {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<CampaignProfile[]>([]);
  const [visits, setVisits]     = useState<CampaignVisit[]>([]);
  const [loading, setLoading]   = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch]     = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo]     = useState("");
  const [showBuilder, setShowBuilder] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [customLinks, setCustomLinks] = useState<Record<string, string>>(() => loadCustomLinks());
  const [editingLinkKey, setEditingLinkKey] = useState<string | null>(null);
  const [editingLinkValue, setEditingLinkValue] = useState("");

  const loadData = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    const [profilesRes, visitsRes] = await Promise.all([
      (async () => {
        let q = supabase
          .from("profiles")
          .select("id, full_name, username, created_at, signup_utm_source, signup_utm_medium, signup_utm_campaign, signup_utm_term, signup_utm_content, signup_ref_page, platform")
          .not("signup_utm_source", "is", null)
          .order("created_at", { ascending: false })
          .limit(2000);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo)   q = q.lte("created_at", dateTo + "T23:59:59");
        const { data } = await q;
        return (data ?? []) as CampaignProfile[];
      })(),
      (async () => {
        try {
          const r = await adminFetch("/analytics/campaign-visits");
          if (!r.ok) return [] as CampaignVisit[];
          return (await r.json()) as CampaignVisit[];
        } catch { return [] as CampaignVisit[]; }
      })(),
    ]);
    setProfiles(profilesRes);
    setVisits(visitsRes);
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => { loadData(); }, [dateFrom, dateTo]);

  const filteredProfiles = profiles.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (p.signup_utm_source   ?? "").toLowerCase().includes(q) ||
      (p.signup_utm_medium   ?? "").toLowerCase().includes(q) ||
      (p.signup_utm_campaign ?? "").toLowerCase().includes(q) ||
      (p.full_name           ?? "").toLowerCase().includes(q) ||
      (p.username            ?? "").toLowerCase().includes(q)
    );
  });

  const filteredVisits = visits.filter((v) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (v.utm_source   ?? "").toLowerCase().includes(q) ||
      (v.utm_campaign ?? "").toLowerCase().includes(q)
    );
  });

  const groups       = groupData(filteredProfiles, filteredVisits);
  const totalSignups = filteredProfiles.length;
  const totalVisits  = filteredVisits.length;

  const sourceSignups = filteredProfiles.reduce<Record<string, number>>((acc, p) => {
    const src = p.signup_utm_source ?? "(direto)";
    acc[src] = (acc[src] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <AdminShell>
      {showBuilder && <UtmBuilder onClose={() => setShowBuilder(false)} />}

      <div style={{ padding: "24px 24px", maxWidth: 1100 }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: NAVY, margin: 0 }}>{t("adm_campaigns_title")}</h2>
            <p style={{ fontSize: 13, color: "#6b7280", margin: "4px 0 0" }}>
              {t("adm_campaigns_desc")}
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              onClick={() => loadData(true)}
              disabled={refreshing}
              title="Atualizar dados"
              style={{ display: "flex", alignItems: "center", gap: 7, padding: "10px 18px", borderRadius: 10, border: "1px solid #e2e8f0", cursor: refreshing ? "not-allowed" : "pointer", background: "#fff", color: "#374151", fontWeight: 700, fontSize: 14, opacity: refreshing ? 0.6 : 1 }}
            >
              <span style={{ display: "inline-block", animation: refreshing ? "spin 0.8s linear infinite" : "none" }}>↻</span>
              {refreshing ? t("adm_refreshing") : t("adm_refresh")}
            </button>
            <button onClick={() => setShowBuilder(true)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 20px", borderRadius: 10, border: "none", cursor: "pointer", background: GOLD, color: NAVY, fontWeight: 800, fontSize: 14, boxShadow: "0 2px 8px rgba(201,168,76,0.3)" }}>
              🔗 {t("adm_create_tracked_link")}
            </button>
          </div>
        </div>

        {/* KPI row — visits + signups + conversion */}
        <div style={{ display: "flex", gap: 16, marginBottom: 28, flexWrap: "wrap" }}>
          <KpiCard icon="👁️" label={t("adm_tracked_visits")} value={totalVisits} color="#4b6584" />
          <KpiCard icon="✅" label={t("adm_tracked_signups")} value={totalSignups} color={GOLD} />
          <KpiCard
            icon="📈"
            label={t("adm_conversion_rate")}
            value={null}
            strValue={convPct(totalVisits, totalSignups)}
            color="#166534"
          />
          {Object.entries(sourceSignups).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([src, n]) => (
            <KpiCard key={src} icon={SOURCE_ICONS[src.toLowerCase()] ?? "📌"} label={src} value={n} color={SOURCE_COLORS[src.toLowerCase()]?.color ?? "#4b6584"} />
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
          <input aria-label={t("adm_search_campaign_placeholder")} type="text" placeholder={t("adm_search_campaign_placeholder")} value={search} onChange={(e) => setSearch(e.target.value)}
            style={{ flex: "1 1 260px", padding: "10px 14px", borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 14, outline: "none", fontFamily: "inherit" }} />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>{t("adm_date_from")}</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ padding: "9px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13 }} />
            <label style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>{t("adm_date_to")}</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ padding: "9px 10px", borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13 }} />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(""); setDateTo(""); }} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#f9fafb", fontSize: 12, cursor: "pointer", color: "#6b7280" }}>
                {t("adm_clear")}
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#9ca3af" }}>
            <div style={{ fontSize: 24, marginBottom: 12 }}>⏳</div>Carregando...
          </div>
        ) : groups.length === 0 ? (
          <EmptyState onCreateLink={() => setShowBuilder(true)} />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {/* Column headers */}
            <div style={{ display: "flex", alignItems: "center", padding: "0 20px", fontSize: 11, fontWeight: 700, color: "#9ca3af", textTransform: "uppercase", letterSpacing: ".5px", gap: 16 }}>
              <div style={{ flex: 1 }}>{t("adm_campaign_col")}</div>
              <div style={{ width: 80, textAlign: "right" }}>{t("adm_visits_col")}</div>
              <div style={{ width: 90, textAlign: "right" }}>{t("adm_signups_col")}</div>
              <div style={{ width: 80, textAlign: "right" }}>{t("adm_conversion_col")}</div>
              <div style={{ width: 28 }} />
            </div>

            {groups.map((g) => (
              <div key={g.key} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
                <div
                  onClick={() => g.profiles.length > 0 && setExpanded(expanded === g.key ? null : g.key)}
                  style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 20px", cursor: g.profiles.length > 0 ? "pointer" : "default", userSelect: "none", background: expanded === g.key ? "#fafafa" : "#fff" }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <SourceBadge source={g.source} />
                      {g.medium !== "(sem meio)" && (
                        <span style={{ fontSize: 12, color: "#6b7280", background: "#f3f4f6", padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>{g.medium}</span>
                      )}
                      <span style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{g.campaign}</span>
                    </div>
                    {/* UTM link — always visible */}
                    {editingLinkKey === g.key ? (
                      <div style={{ marginTop: 6 }} onClick={e => e.stopPropagation()}>
                        <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 4 }}>
                          Cole a URL de destino (sem parâmetros UTM):
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <input aria-label="https://www.ibhub.com.br/app/artigos/..."
                            autoFocus
                            value={editingLinkValue}
                            onChange={e => setEditingLinkValue(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === "Enter") {
                                saveCustomLink(g.key, editingLinkValue);
                                setCustomLinks(loadCustomLinks());
                                setEditingLinkKey(null);
                              } else if (e.key === "Escape") {
                                setEditingLinkKey(null);
                              }
                            }}
                            placeholder="https://www.ibhub.com.br/app/artigos/..."
                            style={{ flex: 1, minWidth: 200, fontSize: 11, fontFamily: "monospace", border: "1px solid #6366f1", borderRadius: 6, padding: "4px 8px", outline: "none" }}
                          />
                          <button
                            onClick={() => {
                              saveCustomLink(g.key, editingLinkValue);
                              setCustomLinks(loadCustomLinks());
                              setEditingLinkKey(null);
                            }}
                            style={{ padding: "3px 10px", borderRadius: 6, border: "none", background: "#6366f1", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                          >Salvar</button>
                          <button
                            onClick={() => setEditingLinkKey(null)}
                            style={{ padding: "3px 10px", borderRadius: 6, border: "1px solid #e2e8f0", background: "#f9fafb", color: "#6b7280", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                          >Cancelar</button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                        <span style={{ fontSize: 11, color: "#9ca3af", fontFamily: "monospace", wordBreak: "break-all", flex: 1 }}>
                          {buildGroupLink(g, customLinks[g.key])}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const link = buildGroupLink(g, customLinks[g.key]);
                            navigator.clipboard.writeText(link).then(() => {
                              setCopiedKey(g.key);
                              setTimeout(() => setCopiedKey(k => k === g.key ? null : k), 2000);
                            });
                          }}
                          style={{ flexShrink: 0, padding: "3px 10px", borderRadius: 6, border: "1px solid #e2e8f0", background: copiedKey === g.key ? "#dcfce7" : "#f9fafb", color: copiedKey === g.key ? "#166534" : "#6b7280", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                        >
                          {copiedKey === g.key ? "✓ Copiado" : "Copiar"}
                        </button>
                        <button
                          title="Editar URL de destino"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingLinkValue(customLinks[g.key] ?? buildGroupLink(g, customLinks[g.key]));
                            setEditingLinkKey(g.key);
                          }}
                          style={{ flexShrink: 0, padding: "3px 7px", borderRadius: 6, border: "1px solid #e2e8f0", background: "#f9fafb", color: "#6b7280", fontSize: 11, cursor: "pointer" }}
                        >✏️</button>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 16, marginTop: 4, flexWrap: "wrap" }}>
                      {g.first_seen && (
                        <div style={{ fontSize: 12, color: "#9ca3af" }}>
                          🕐 Criado em: <strong style={{ color: "#6b7280" }}>{fmtDatetime(g.first_seen)}</strong>
                        </div>
                      )}
                      {g.latest && (
                        <div style={{ fontSize: 12, color: "#9ca3af" }}>
                          Último cadastro: {fmtDate(g.latest)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Visits */}
                  <div style={{ width: 80, textAlign: "right" }}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "#4b6584", lineHeight: 1 }}>{g.visits}</div>
                    <div style={{ fontSize: 11, color: "#9ca3af", fontWeight: 600 }}>visitas</div>
                  </div>

                  {/* Signups */}
                  <div style={{ width: 90, textAlign: "right" }}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: GOLD, lineHeight: 1 }}>{g.signups}</div>
                    <div style={{ fontSize: 11, color: "#9ca3af", fontWeight: 600 }}>cadastros</div>
                  </div>

                  {/* Conversion rate */}
                  <div style={{ width: 80, textAlign: "right" }}>
                    <div style={{ fontSize: 18, fontWeight: 800, color: "#166534", lineHeight: 1 }}>{convPct(g.visits, g.signups)}</div>
                    <div style={{ fontSize: 11, color: "#9ca3af", fontWeight: 600 }}>conversão</div>
                  </div>

                  {g.profiles.length > 0 && (
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: "#f3f4f6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#6b7280", transition: "transform .2s", transform: expanded === g.key ? "rotate(180deg)" : "rotate(0deg)" }}>▼</div>
                  )}
                </div>

                {/* Expanded user list */}
                {expanded === g.key && g.profiles.length > 0 && (
                  <div style={{ borderTop: "1px solid #f3f4f6" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                      <thead>
                        <tr style={{ background: "#f8fafc" }}>
                          <th style={th}>{t("adm_user")}</th>
                          <th style={th}>{t("adm_platform_col")}</th>
                          <th style={th}>{t("adm_landing_page_col")}</th>
                          <th style={th}>{t("adm_signup_date_col")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.profiles.map((p, i) => (
                          <tr key={p.id} style={{ background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
                            <td style={td}>
                              <div style={{ fontWeight: 700, color: NAVY }}>{p.full_name ?? "—"}</div>
                              <div style={{ color: "#9ca3af", fontSize: 12 }}>@{p.username ?? "?"}</div>
                            </td>
                            <td style={td}><PlatformBadge platform={p.platform} /></td>
                            <td style={{ ...td, maxWidth: 260 }}>
                              {p.signup_ref_page ? (
                                <a href={p.signup_ref_page} target="_blank" rel="noopener noreferrer" title={p.signup_ref_page} style={{ color: "#4b6584", fontSize: 12, wordBreak: "break-all", textDecoration: "none" }}>
                                  {p.signup_ref_page.length > 60 ? p.signup_ref_page.slice(0, 60) + "…" : p.signup_ref_page}
                                </a>
                              ) : "—"}
                            </td>
                            <td style={td}>{fmtDate(p.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Info note */}
        <div style={{ marginTop: 32, padding: "20px 24px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: "#166534", marginBottom: 8 }}>✅ Como funciona o rastreamento</div>
          <div style={{ fontSize: 13, color: "#15803d", lineHeight: 1.8 }}>
            <strong>Visitas</strong>: registradas quando alguém abre um link com parâmetros UTM (uma vez por sessão de navegador).<br />
            <strong>Cadastros</strong>: registrados quando quem visitou completa o cadastro no mesmo dispositivo/navegador.<br />
            <strong>Conversão</strong>: porcentagem de visitantes que se tornaram membros.
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

/* ── Sub-components ───────────────────────────────────────────────────────── */

function EmptyState({ onCreateLink }: { onCreateLink: () => void }) {
  return (
    <div style={{ padding: "48px 24px", textAlign: "center", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14 }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>📣</div>
      <div style={{ fontSize: 17, fontWeight: 800, color: NAVY, marginBottom: 8 }}>Nenhuma campanha rastreada ainda</div>
      <div style={{ fontSize: 14, color: "#6b7280", marginBottom: 24, lineHeight: 1.6, maxWidth: 400, margin: "0 auto 24px" }}>
        Crie links com parâmetros UTM e compartilhe nas suas campanhas. Cada visita e cadastro vindo desses links aparecem aqui com a taxa de conversão.
      </div>
      <button onClick={onCreateLink} style={{ padding: "12px 28px", borderRadius: 10, border: "none", cursor: "pointer", background: GOLD, color: NAVY, fontWeight: 800, fontSize: 15, boxShadow: "0 4px 12px rgba(201,168,76,0.35)" }}>
        🔗 Criar meu primeiro link rastreado
      </button>
    </div>
  );
}

function KpiCard({ label, value, strValue, color, icon }: { label: string; value: number | null; strValue?: string; color: string; icon: string }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "18px 22px", minWidth: 130, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
      <div style={{ fontSize: 20, marginBottom: 6 }}>{icon}</div>
      <div style={{ fontSize: 28, fontWeight: 900, color, lineHeight: 1 }}>{strValue ?? value}</div>
      <div style={{ fontSize: 12, color: "#6b7280", marginTop: 5, fontWeight: 600, textTransform: "capitalize" }}>{label}</div>
    </div>
  );
}

const SOURCE_COLORS: Record<string, { bg: string; color: string }> = {
  instagram: { bg: "#fce7f3", color: "#9d174d" },
  facebook:  { bg: "#dbeafe", color: "#1e40af" },
  whatsapp:  { bg: "#dcfce7", color: "#166534" },
  linkedin:  { bg: "#dbeafe", color: "#1d4ed8" },
  email:     { bg: "#ede9fe", color: "#6d28d9" },
  twitter:   { bg: "#e0f2fe", color: "#0369a1" },
  google:    { bg: "#fef3c7", color: "#92400e" },
  youtube:   { bg: "#fee2e2", color: "#991b1b" },
};

const SOURCE_ICONS: Record<string, string> = {
  instagram: "📸", facebook: "👥", whatsapp: "💬",
  linkedin: "💼", email: "📧", twitter: "🐦",
  google: "🔍", youtube: "▶️",
};

function SourceBadge({ source }: { source: string }) {
  const style = SOURCE_COLORS[source.toLowerCase()] ?? { bg: "#f3f4f6", color: "#374151" };
  return (
    <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: style.bg, color: style.color }}>
      {SOURCE_ICONS[source.toLowerCase()] ?? "📌"} {source}
    </span>
  );
}

function PlatformBadge({ platform }: { platform: string | null }) {
  if (!platform) return <span style={{ color: "#9ca3af", fontSize: 12 }}>—</span>;
  const isIos     = platform.toLowerCase().includes("ios");
  const isAndroid = platform.toLowerCase().includes("android");
  return (
    <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: isIos ? "#dbeafe" : isAndroid ? "#dcfce7" : "#f3f4f6", color: isIos ? "#1e40af" : isAndroid ? "#166534" : "#374151" }}>
      {isIos ? "📱 iOS" : isAndroid ? "🤖 Android" : "🌐 Web"}
    </span>
  );
}

const th: React.CSSProperties = { padding: "10px 16px", textAlign: "left", fontWeight: 700, color: "#6b7280", fontSize: 12, borderBottom: "1px solid #e2e8f0" };
const td: React.CSSProperties = { padding: "12px 16px", verticalAlign: "top", borderBottom: "1px solid #f3f4f6" };
