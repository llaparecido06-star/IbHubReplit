import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { PaywallPage } from "@/components/PaywallPage";
import { AppShell } from "@/components/layout/AppShell";
import { fetchUserAnalytics, UserAnalytics, DailyEngagement } from "@/services/api";
import { fmtNumber } from "@/lib/formatLocale";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BG     = "#f5f5f0";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

function StatCard({ label, value, icon, color, lang }: { label: string; value: number; icon: string; color?: string; lang: string }) {
  return (
    <div style={{
      backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`,
      padding: "20px 24px", display: "flex", alignItems: "center", gap: 16, flex: 1, minWidth: 140,
    }}>
      <div style={{ fontSize: 32 }}><EmojiIcon emoji={icon} size={32} /></div>
      <div>
        <div style={{ fontSize: 28, fontWeight: 800, color: color ?? NAVY }}>{fmtNumber(value, {}, lang)}</div>
        <div style={{ fontSize: 13, color: MUTED, fontWeight: 500 }}>{label}</div>
      </div>
    </div>
  );
}

function EngagementChart({ data }: { data: DailyEngagement[] }) {
  if (!data.length) return null;
  const W = 560, H = 130, PAD = { top: 10, right: 10, bottom: 28, left: 32 };
  const chartW = W - PAD.left - PAD.right;
  const chartH = H - PAD.top - PAD.bottom;
  const maxVal = Math.max(...data.map(d => d.likes + d.comments), 1);
  const step = chartW / (data.length - 1 || 1);

  const toY = (v: number) => PAD.top + chartH - (v / maxVal) * chartH;
  const toX = (i: number) => PAD.left + i * step;

  const likesPts = data.map((d, i) => `${toX(i)},${toY(d.likes)}`).join(" ");
  const commentsPts = data.map((d, i) => `${toX(i)},${toY(d.comments)}`).join(" ");

  const labels = data
    .map((d, i) => ({ i, label: d.date.slice(5) }))
    .filter((_, i) => i === 0 || i === Math.floor(data.length / 2) || i === data.length - 1);

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: "visible" }}>
      {/* Grid lines */}
      {[0, 0.5, 1].map(f => {
        const y = PAD.top + chartH - f * chartH;
        return (
          <g key={f}>
            <line x1={PAD.left} y1={y} x2={W - PAD.right} y2={y} stroke={BORDER} strokeWidth={1} />
            <text x={PAD.left - 4} y={y + 4} fontSize={9} fill={MUTED} textAnchor="end">
              {Math.round(f * maxVal)}
            </text>
          </g>
        );
      })}
      {/* Likes line */}
      <polyline points={likesPts} fill="none" stroke="#e74c3c" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {/* Comments line */}
      <polyline points={commentsPts} fill="none" stroke="#3498db" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      {/* Dots */}
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={toX(i)} cy={toY(d.likes)} r={3} fill="#e74c3c" />
          <circle cx={toX(i)} cy={toY(d.comments)} r={3} fill="#3498db" />
        </g>
      ))}
      {/* X labels */}
      {labels.map(({ i, label }) => (
        <text key={i} x={toX(i)} y={H - 4} fontSize={9} fill={MUTED} textAnchor="middle">{label}</text>
      ))}
    </svg>
  );
}

export default function AnalyticsPage() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const [, setLocation] = useLocation();
  const [analytics, setAnalytics] = useState<UserAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile?.id) return;
    fetchUserAnalytics(profile.id).then(setAnalytics).finally(() => setLoading(false));
  }, [profile?.id]);

  const { hasFeature, isLoading: permLoading } = usePermissions();

  if (permLoading) {
    return (
      <AppShell>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 }}>
          <div style={{ width: 32, height: 32, borderRadius: "50%", border: "3px solid #c9a84c", borderTopColor: "transparent", animation: "spin 0.8s linear infinite" }} />
        </div>
      </AppShell>
    );
  }

  if (!hasFeature(t("analytics_feature_name"))) {
    return (
      <AppShell>
        <PaywallPage
          featureName={t("analytics_feature_name")}
          description={t("analytics_feature_desc")}
          requiredPlan="Profissional"
        />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "24px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: NAVY, marginBottom: 4 }}>{t("analytics_title")}</h1>
            <p style={{ color: MUTED, fontSize: 14 }}>{t("analytics_sub")}</p>
          </div>
          <button onClick={() => setLocation("/app/perfil")} style={{ fontSize: 13, color: GOLD, fontWeight: 700, background: "none", border: "none", cursor: "pointer" }}>
            {t("analytics_view_profile")}
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 48, color: MUTED }}>{t("analytics_loading")}</div>
        ) : !analytics ? (
          <div style={{ textAlign: "center", padding: 48 }}>
            <p style={{ color: MUTED }}>{t("analytics_error")}</p>
          </div>
        ) : (
          <>
            {/* Stat cards */}
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 24 }}>
              <StatCard label={t("analytics_posts")} value={analytics.totalPosts} icon="📝" color={NAVY} lang={i18n.language} />
              <StatCard label={t("analytics_followers")} value={analytics.followersCount} icon="👥" color={NAVY} lang={i18n.language} />
              <StatCard label={t("analytics_likes")} value={analytics.totalLikes} icon="❤️" color="#e74c3c" lang={i18n.language} />
              <StatCard label={t("analytics_comments")} value={analytics.totalComments} icon="💬" color="#3498db" lang={i18n.language} />
            </div>

            {/* Summary row */}
            <div style={{ display: "flex", gap: 14, marginBottom: 24, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 160, backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, padding: 20 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, marginBottom: 8 }}>{t("analytics_engagement_rate")}</h3>
                <div style={{ fontSize: 36, fontWeight: 800, color: GOLD, marginBottom: 4 }}>
                  {analytics.totalPosts > 0
                    ? ((analytics.totalLikes + analytics.totalComments) / analytics.totalPosts).toFixed(1)
                    : "0.0"}
                </div>
                <div style={{ fontSize: 13, color: MUTED }}>{t("analytics_avg_interactions")}</div>
              </div>
              <div style={{ flex: 1, minWidth: 160, backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, padding: 20 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, marginBottom: 8 }}>{t("analytics_shares")}</h3>
                <div style={{ fontSize: 36, fontWeight: 800, color: NAVY, marginBottom: 4 }}>{analytics.totalShares}</div>
                <div style={{ fontSize: 13, color: MUTED }}>{t("analytics_total_shares")}</div>
              </div>
            </div>

            {/* Engagement chart */}
            {analytics.dailyEngagement.length > 0 && (
              <div style={{ backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, padding: 20, marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>{t("analytics_chart_title")}</h3>
                  <div style={{ display: "flex", gap: 16, fontSize: 12, color: MUTED }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <span style={{ width: 12, height: 3, backgroundColor: "#e74c3c", display: "inline-block", borderRadius: 2 }} />
                      {t("analytics_likes_legend")}
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <span style={{ width: 12, height: 3, backgroundColor: "#3498db", display: "inline-block", borderRadius: 2 }} />
                      {t("analytics_comments_legend")}
                    </span>
                  </div>
                </div>
                <EngagementChart data={analytics.dailyEngagement} />
              </div>
            )}

            {/* Top posts */}
            <div style={{ backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, padding: 20, marginBottom: 24 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: NAVY, marginBottom: 16 }}>{t("analytics_top_posts")}</h3>
              {analytics.topPosts.length === 0 ? (
                <p style={{ color: MUTED, textAlign: "center", padding: "16px 0" }}>{t("analytics_no_posts")}</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {analytics.topPosts.map((post, idx) => (
                    <div
                      key={post.id}
                      onClick={() => setLocation(`/app/posts/${post.id}`)}
                      style={{
                        display: "flex", alignItems: "center", gap: 14, padding: 14,
                        backgroundColor: BG, borderRadius: 10, cursor: "pointer",
                        border: `1px solid ${BORDER}`,
                      }}
                    >
                      <div style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: idx === 0 ? GOLD : BORDER, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 13, color: idx === 0 ? "#fff" : MUTED, flexShrink: 0 }}>
                        {idx + 1}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {post.content.slice(0, 80)}{post.content.length > 80 ? "…" : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 14, alignItems: "center", flexShrink: 0 }}>
                        <span style={{ fontSize: 12, color: "#e74c3c", fontWeight: 700 }}><Icon name="heart" size={16} style={{ marginRight: 6 }} />{post.likes_count}</span>
                        <span style={{ fontSize: 12, color: "#3498db", fontWeight: 700 }}><Icon name="message" size={16} style={{ marginRight: 6 }} />{post.comments_count}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ padding: 16, backgroundColor: "#fff8e7", borderRadius: 12, border: "1px solid #f0d080" }}>
              <p style={{ fontSize: 13, color: "#7a5c00", margin: 0 }}>
                <strong><Icon name="bulb" size={16} style={{ marginRight: 6 }} />Dica:</strong> Publique conteúdo sobre vinhos, eventos e novidades do mercado para aumentar seu engajamento. Utilize hashtags relevantes e marque pessoas para expandir seu alcance.
              </p>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
