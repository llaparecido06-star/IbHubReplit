import React, { useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { supabase } from "@/lib/supabase";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";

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

interface GroupedCampaign {
  key: string;
  source: string;
  medium: string;
  campaign: string;
  count: number;
  latest: string;
  profiles: CampaignProfile[];
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

function groupProfiles(profiles: CampaignProfile[]): GroupedCampaign[] {
  const map = new Map<string, GroupedCampaign>();
  for (const p of profiles) {
    const source   = p.signup_utm_source   ?? "(direto)";
    const medium   = p.signup_utm_medium   ?? "(sem meio)";
    const campaign = p.signup_utm_campaign ?? "(sem campanha)";
    const key = `${source}||${medium}||${campaign}`;
    if (!map.has(key)) {
      map.set(key, { key, source, medium, campaign, count: 0, latest: p.created_at, profiles: [] });
    }
    const g = map.get(key)!;
    g.count++;
    g.profiles.push(p);
    if (p.created_at > g.latest) g.latest = p.created_at;
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export default function AdminCampanhas() {
  const [profiles, setProfiles] = useState<CampaignProfile[]>([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo]     = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      let q = supabase
        .from("profiles")
        .select("id, full_name, username, created_at, signup_utm_source, signup_utm_medium, signup_utm_campaign, signup_utm_term, signup_utm_content, signup_ref_page, platform")
        .not("signup_utm_source", "is", null)
        .order("created_at", { ascending: false })
        .limit(2000);
      if (dateFrom) q = q.gte("created_at", dateFrom);
      if (dateTo)   q = q.lte("created_at", dateTo + "T23:59:59");
      const { data } = await q;
      setProfiles((data ?? []) as CampaignProfile[]);
      setLoading(false);
    })();
  }, [dateFrom, dateTo]);

  const filtered = profiles.filter((p) => {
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

  const groups = groupProfiles(filtered);
  const totalSignups = filtered.length;

  const sourceBreakdown = filtered.reduce<Record<string, number>>((acc, p) => {
    const src = p.signup_utm_source ?? "(direto)";
    acc[src] = (acc[src] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <AdminShell title="Campanhas UTM">
      <div style={{ padding: "24px 0", maxWidth: 1100 }}>

        {/* KPI row */}
        <div style={{ display: "flex", gap: 16, marginBottom: 28, flexWrap: "wrap" }}>
          <KpiCard label="Total de cadastros rastreados" value={totalSignups} color={GOLD} />
          {Object.entries(sourceBreakdown)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([src, n]) => (
              <KpiCard key={src} label={src} value={n} color="#4b6584" />
            ))}
        </div>

        {/* Filters */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Buscar por fonte, campanha ou usuário..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: "1 1 260px", padding: "9px 14px", borderRadius: 8, border: "1px solid #e8eaed", fontSize: 14, outline: "none", fontFamily: "inherit" }}
          />
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>De</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #e8eaed", fontSize: 13 }} />
            <label style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>Até</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #e8eaed", fontSize: 13 }} />
            {(dateFrom || dateTo) && (
              <button onClick={() => { setDateFrom(""); setDateTo(""); }}
                style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #e8eaed", background: "#f9fafb", fontSize: 12, cursor: "pointer", color: "#6b7280" }}>
                Limpar
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#9ca3af" }}>Carregando...</div>
        ) : groups.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "#9ca3af" }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>📊</div>
            <div style={{ fontWeight: 700 }}>Nenhum cadastro rastreado ainda</div>
            <div style={{ fontSize: 13, marginTop: 6 }}>Adicione parâmetros UTM nos links das suas campanhas para começar a rastrear.</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {groups.map((g) => (
              <div key={g.key} style={{ background: "#fff", border: "1px solid #e8eaed", borderRadius: 12, overflow: "hidden" }}>
                {/* Campaign header row */}
                <div
                  onClick={() => setExpanded(expanded === g.key ? null : g.key)}
                  style={{ display: "flex", alignItems: "center", gap: 16, padding: "14px 20px", cursor: "pointer", userSelect: "none" }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <SourceBadge source={g.source} />
                      {g.medium !== "(sem meio)" && (
                        <span style={{ fontSize: 12, color: "#6b7280", background: "#f3f4f6", padding: "2px 8px", borderRadius: 4 }}>{g.medium}</span>
                      )}
                      <span style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{g.campaign}</span>
                    </div>
                    <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>Último cadastro: {fmtDate(g.latest)}</div>
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: GOLD, minWidth: 52, textAlign: "right" }}>{g.count}</div>
                  <div style={{ color: "#9ca3af", fontSize: 16 }}>{expanded === g.key ? "▲" : "▼"}</div>
                </div>

                {/* Expanded user list */}
                {expanded === g.key && (
                  <div style={{ borderTop: "1px solid #f3f4f6" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                      <thead>
                        <tr style={{ background: "#f9fafb" }}>
                          <th style={th}>Usuário</th>
                          <th style={th}>Plataforma</th>
                          <th style={th}>Página de entrada</th>
                          <th style={th}>Data de cadastro</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.profiles.map((p, i) => (
                          <tr key={p.id} style={{ background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
                            <td style={td}>
                              <div style={{ fontWeight: 700, color: NAVY }}>{p.full_name ?? "—"}</div>
                              <div style={{ color: "#9ca3af" }}>@{p.username ?? "?"}</div>
                            </td>
                            <td style={td}>
                              <PlatformBadge platform={p.platform} />
                            </td>
                            <td style={{ ...td, maxWidth: 260 }}>
                              {p.signup_ref_page ? (
                                <span title={p.signup_ref_page} style={{ color: "#4b6584", fontSize: 12, wordBreak: "break-all" }}>
                                  {p.signup_ref_page.length > 60 ? p.signup_ref_page.slice(0, 60) + "…" : p.signup_ref_page}
                                </span>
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

        {/* UTM link builder hint */}
        <div style={{ marginTop: 32, padding: "20px 24px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: "#92400e", marginBottom: 8 }}>💡 Como criar links rastreados</div>
          <div style={{ fontSize: 13, color: "#78350f", lineHeight: 1.7 }}>
            Adicione parâmetros UTM nos links que você compartilha:
            <code style={{ display: "block", marginTop: 8, padding: "8px 12px", background: "rgba(0,0,0,0.05)", borderRadius: 6, fontSize: 12, wordBreak: "break-all" }}>
              https://www.ibhub.com.br/app/artigos/SLUG<wbr />?utm_source=instagram<wbr />&amp;utm_medium=stories<wbr />&amp;utm_campaign=nome-da-campanha
            </code>
            <span style={{ display: "block", marginTop: 6, fontSize: 12, color: "#92400e" }}>
              Parâmetros suportados: <strong>utm_source</strong> (onde), <strong>utm_medium</strong> (canal), <strong>utm_campaign</strong> (campanha), <strong>utm_content</strong>, <strong>utm_term</strong>
            </span>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}

function KpiCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e8eaed", borderRadius: 10, padding: "16px 20px", minWidth: 120 }}>
      <div style={{ fontSize: 28, fontWeight: 900, color }}>{value}</div>
      <div style={{ fontSize: 12, color: "#6b7280", marginTop: 4, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

const SOURCE_COLORS: Record<string, { bg: string; color: string }> = {
  instagram:  { bg: "#fce7f3", color: "#9d174d" },
  facebook:   { bg: "#dbeafe", color: "#1e40af" },
  whatsapp:   { bg: "#dcfce7", color: "#166534" },
  linkedin:   { bg: "#dbeafe", color: "#1d4ed8" },
  email:      { bg: "#ede9fe", color: "#6d28d9" },
  twitter:    { bg: "#e0f2fe", color: "#0369a1" },
  google:     { bg: "#fef3c7", color: "#92400e" },
  youtube:    { bg: "#fee2e2", color: "#991b1b" },
};

function SourceBadge({ source }: { source: string }) {
  const style = SOURCE_COLORS[source.toLowerCase()] ?? { bg: "#f3f4f6", color: "#374151" };
  return (
    <span style={{ fontSize: 12, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: style.bg, color: style.color }}>
      {source}
    </span>
  );
}

function PlatformBadge({ platform }: { platform: string | null }) {
  if (!platform) return <span style={{ color: "#9ca3af" }}>web</span>;
  const isIos = platform.toLowerCase().includes("ios");
  const isAndroid = platform.toLowerCase().includes("android");
  return (
    <span style={{ fontSize: 12, fontWeight: 600, color: isIos ? "#0369a1" : isAndroid ? "#166534" : "#6b7280" }}>
      {isIos ? "📱 iOS" : isAndroid ? "🤖 Android" : platform}
    </span>
  );
}

const th: React.CSSProperties = { padding: "10px 16px", textAlign: "left", fontWeight: 700, color: "#6b7280", fontSize: 12, borderBottom: "1px solid #f3f4f6" };
const td: React.CSSProperties = { padding: "10px 16px", verticalAlign: "top", borderBottom: "1px solid #f9fafb" };
