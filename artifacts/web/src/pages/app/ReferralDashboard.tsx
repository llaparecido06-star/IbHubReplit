import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { AppShell } from "@/components/layout/AppShell";
import { supabase, getCachedSession } from "@/lib/supabase";
import { Icon } from "@/components/ui/Icon";

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BORDER = "#e8e8e3";
const MUTED = "#7a8494";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

type StatusLabel = "gratuito" | "ativo" | "trial" | "cancelado" | "vencido" | "em_atraso";

interface Referral {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
  plan_id: string;
  plan_name: string;
  price_cents: number;
  status: StatusLabel;
}

interface Dashboard {
  representative_id: string;
  referral_code: string | null;
  full_name: string | null;
  avatar_url: string | null;
  username: string | null;
  rank_position: number | null;
  total_signups: number;
  total_active: number;
  total_paid: number;
  referrals: Referral[];
}

const STATUS_CONFIG: Record<StatusLabel, { labelKey: string; bg: string; color: string; border: string }> = {
  ativo:     { labelKey: "ref_dash_status_active",    bg: "#dcfce7", color: "#16a34a", border: "#86efac" },
  trial:     { labelKey: "ref_dash_status_trial",     bg: "#dbeafe", color: "#1d4ed8", border: "#93c5fd" },
  em_atraso: { labelKey: "ref_dash_status_overdue",   bg: "#fef9c3", color: "#92400e", border: "#fde68a" },
  cancelado: { labelKey: "ref_dash_status_canceled",  bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" },
  vencido:   { labelKey: "ref_dash_status_expired",   bg: "#fef9c3", color: "#92400e", border: "#fde68a" },
  gratuito:  { labelKey: "ref_dash_status_free",      bg: "#f3f4f6", color: "#6b7280", border: "#e5e7eb" },
};

function fmt(iso: string) {
  try { return new Date(iso).toLocaleDateString("pt-BR"); } catch { return iso; }
}
function fmtBRL(cents: number) {
  return `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
}
function ordinal(n: number): string {
  return `${n}º`;
}

async function apiFetch(path: string): Promise<Response> {
  const session = await getCachedSession();
  const token = session?.access_token ?? "";
  return fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function checkRepresentativeRole(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from("user_badges")
    .select("id")
    .eq("user_id", userId)
    .in("badge_key", ["representante", "embaixador"])
    .limit(1)
    .maybeSingle();
  return !!data;
}

async function checkIsAdmin(userId: string): Promise<boolean> {
  const { data } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  return !!(data as { is_admin?: boolean } | null)?.is_admin;
}

function StatusBadge({ status }: { status: StatusLabel }) {
  const { t } = useTranslation();
  const cfg = STATUS_CONFIG[status];
  return (
    <span style={{
      fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 20,
      backgroundColor: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}`,
      whiteSpace: "nowrap",
    }}>
      {t(cfg.labelKey)}
    </span>
  );
}

function SummaryCard({ value, label, color = NAVY }: { value: React.ReactNode; label: string; color?: string }) {
  return (
    <div style={{ flex: 1, minWidth: 120, backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, padding: "20px 24px", textAlign: "center" }}>
      <div style={{ fontSize: 34, fontWeight: 800, color }}>{value}</div>
      <div style={{ fontSize: 12, color: MUTED, marginTop: 4 }}>{label}</div>
    </div>
  );
}

export default function ReferralDashboard() {
  const { t } = useTranslation();
  const { profile, user } = useAuth();
  const [hasRole, setHasRole] = useState<boolean | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!user?.id) return;
    async function init() {
      try {
        const [admin, rep] = await Promise.all([
          checkIsAdmin(user!.id),
          checkRepresentativeRole(user!.id),
        ]);
        const allowed = admin || rep;
        setHasRole(allowed);
        if (!allowed) { setLoading(false); return; }

        const res = await apiFetch("/referrals/dashboard");
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          setError((j as { error?: string }).error ?? t("ref_dash_load_error"));
          return;
        }
        const data = await res.json();
        setDashboard(data as Dashboard);
      } catch (e) {
        setError(t("ref_dash_conn_error"));
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [user?.id]);

  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const inviteLink = dashboard?.referral_code
    ? `https://www.ibhub.com.br/cadastro?ref=${dashboard.referral_code}`
    : "";

  const filtered = (dashboard?.referrals ?? []).filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (r.full_name ?? "").toLowerCase().includes(q) || r.status.includes(q) || r.plan_name.toLowerCase().includes(q);
  });

  if (loading) {
    return (
      <AppShell>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 320, color: MUTED }}>
          {t("ref_dash_loading")}
        </div>
      </AppShell>
    );
  }

  if (hasRole === false) {
    return (
      <AppShell>
        <div style={{ maxWidth: 520, margin: "80px auto", padding: "0 16px", textAlign: "center" }}>
          <div style={{ fontSize: 64, marginBottom: 20 }}><Icon name="lock" size={48} /></div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: NAVY, marginBottom: 12 }}>{t("ref_dash_restricted_title")}</h1>
          <p style={{ color: MUTED, fontSize: 15, lineHeight: 1.6 }}>
            {t("ref_dash_restricted_desc")}
          </p>
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <div style={{ maxWidth: 520, margin: "80px auto", textAlign: "center", padding: "0 16px" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}><Icon name="radio" size={48} /></div>
          <p style={{ color: "#dc2626", fontWeight: 600, marginBottom: 20 }}>{error}</p>
          <button
            onClick={() => { setError(null); setLoading(true); void (async () => { try { const res = await apiFetch("/referrals/dashboard"); if (!res.ok) { const j = await res.json().catch(() => ({})); setError((j as { error?: string }).error ?? t("ref_dash_load_error")); } else { setDashboard(await res.json() as Dashboard); } } catch { setError(t("ref_dash_conn_error")); } finally { setLoading(false); } })(); }}
            style={{ padding: "12px 28px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer", fontSize: 14 }}
          >
            {t("ref_dash_retry")}
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div style={{ maxWidth: 860, margin: "0 auto", padding: "24px 16px" }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: NAVY, marginBottom: 4 }}><Icon name="award" size={16} style={{ marginRight: 6 }} />{t("ref_dash_title")}</h1>
          <p style={{ color: MUTED, fontSize: 14 }}>{t("ref_dash_subtitle")}</p>
        </div>

        {/* Referral code card */}
        {dashboard?.referral_code && (
          <div style={{ backgroundColor: NAVY, borderRadius: 16, padding: 28, marginBottom: 24, color: "#fff" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: `${GOLD}cc`, marginBottom: 10, letterSpacing: 1, textTransform: "uppercase" }}>
              {t("ref_dash_code_label")}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ fontFamily: "monospace", fontSize: 30, fontWeight: 800, letterSpacing: 4, color: GOLD, backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 10, padding: "10px 22px", flex: 1, textAlign: "center", minWidth: 120 }}>
                {dashboard.referral_code}
              </div>
              <button onClick={() => copy(dashboard.referral_code!)}
                style={{ padding: "12px 22px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, cursor: "pointer", fontSize: 14, whiteSpace: "nowrap" }}>
                {copied ? `✓ ${t("ref_dash_copied")}` : t("ref_dash_copy_code")}
              </button>
            </div>
            {inviteLink && (
              <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ flex: 1, fontSize: 12, color: "rgba(255,255,255,0.55)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                  {inviteLink}
                </div>
                <button onClick={() => copy(inviteLink)}
                  style={{ padding: "7px 14px", backgroundColor: "rgba(255,255,255,0.12)", color: "#fff", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 8, fontWeight: 600, cursor: "pointer", fontSize: 12, whiteSpace: "nowrap" }}>
                  {t("ref_dash_copy_link")}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Summary cards */}
        <div style={{ display: "flex", gap: 14, marginBottom: 24, flexWrap: "wrap" }}>
          <SummaryCard value={dashboard?.total_signups ?? 0} label={t("ref_dash_card_signups")} color={NAVY} />
          <SummaryCard value={dashboard?.total_paid ?? 0} label={t("ref_dash_card_paid")} color="#16a34a" />
          <SummaryCard value={dashboard?.total_active ?? 0} label={t("ref_dash_card_active")} color="#1d4ed8" />
          <SummaryCard
            value={dashboard?.rank_position ? ordinal(dashboard.rank_position) : "—"}
            label={t("ref_dash_card_rank")}
            color={GOLD}
          />
        </div>

        {/* Rank callout */}
        {dashboard?.rank_position && (
          <div style={{ backgroundColor: `${GOLD}14`, border: `1px solid ${GOLD}50`, borderRadius: 12, padding: "14px 20px", marginBottom: 24, display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 28 }}><Icon name="trophy" size={28} /></span>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: NAVY }}>
                {t("ref_dash_rank_text", { position: ordinal(dashboard.rank_position) })}
              </div>
              <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>
                {t("ref_dash_rank_cta")}
              </div>
            </div>
          </div>
        )}

        {/* Referrals list */}
        <div style={{ backgroundColor: "#fff", borderRadius: 14, border: `1px solid ${BORDER}`, overflow: "hidden" }}>
          <div style={{ padding: "14px 20px", borderBottom: `1px solid ${BORDER}`, backgroundColor: "#fafaf8", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: NAVY, flex: 1 }}>{t("ref_dash_referrals_title")}</span>
            <input aria-label={t("ref_dash_search_placeholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("ref_dash_search_placeholder")}
              style={{ padding: "7px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13, outline: "none", minWidth: 200 }}
            />
          </div>

          {filtered.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48 }}>
              <div style={{ fontSize: 40, marginBottom: 10 }}><Icon name="gift" size={40} /></div>
              <p style={{ color: MUTED, fontWeight: 600 }}>
                {search ? t("ref_dash_no_results") : t("ref_dash_no_referrals")}
              </p>
              <p style={{ color: MUTED, fontSize: 13 }}>{t("ref_dash_share_cta")}</p>
            </div>
          ) : (
            <>
              {/* Table header */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 140px 90px 90px", gap: 8, padding: "10px 20px", backgroundColor: "#f9fafb", borderBottom: `1px solid ${BORDER}`, fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6 }}>
                <span>{t("ref_dash_col_name")}</span>
                <span>{t("ref_dash_col_date")}</span>
                <span>{t("ref_dash_col_plan")}</span>
                <span>{t("ref_dash_col_value")}</span>
                <span>{t("ref_dash_col_status")}</span>
              </div>
              {filtered.map((r, idx) => (
                <div key={r.id} style={{ display: "grid", gridTemplateColumns: "1fr 120px 140px 90px 90px", gap: 8, padding: "12px 20px", alignItems: "center", borderBottom: idx < filtered.length - 1 ? `1px solid ${BORDER}` : "none" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <div style={{ width: 34, height: 34, borderRadius: "50%", overflow: "hidden", backgroundColor: BORDER, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {r.avatar_url
                        ? <img src={r.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        : <span style={{ fontSize: 16 }}>🍷</span>}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.full_name ?? t("ref_dash_user_fallback")}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: MUTED }}>{fmt(r.created_at)}</div>
                  <div style={{ fontSize: 12, color: NAVY, fontWeight: 600 }}>{r.plan_name}</div>
                  <div style={{ fontSize: 12, color: r.price_cents > 0 ? "#16a34a" : MUTED, fontWeight: r.price_cents > 0 ? 700 : 400 }}>
                    {r.price_cents > 0 ? fmtBRL(r.price_cents) : "—"}
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
