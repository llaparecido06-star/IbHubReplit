import { useTranslation } from "react-i18next";
import React, { useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  fetchCreditDailyStats,
  fetchCreditTopUsers,
  fetchIaCreditUsers,
  fetchIaCreditOverview,
  adjustIaCredits,
  createIaPackage,
  updateIaPackage,
  CreditDailyPoint,
  CreditUserStat,
  IaCreditUser,
  IaCreditPackage,
} from "@/services/adminApi";
import i18n from "@/i18n";
import { fmtDate as fmtDate_, fmtDateTime, fmtNumber, fmtBRL as _fmtBRL } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const WINE = "#722f37";
const PURPLE = "#6366f1";
const PINK = "#d946ef";
const GREEN = "#10b981";
const MUTED = "#9ca3af";
const BORDER = "#e8eaed";

const PLAN_LABELS: Record<string, string> = {
  comunidade_ideal_bi: "Comunidade",
  gratuito: "Gratuito",
  premium: "Premium",
  exclusive: "Exclusive",
  business: "Business",
};

const DAYS_OPTIONS = [
  { label: "7 dias", value: 7 },
  { label: "30 dias", value: 30 },
  { label: "90 dias", value: 90 },
];

type Tab = "usuarios" | "uso" | "pacotes";

function fmt(n: number) { return fmtNumber(n, undefined, lang); }
function fmtBRL(cents: number) { return _fmtBRL(cents, lang); }
function fmtDate(iso: string) {
  return fmtDate_(iso + "T12:00:00", { day: "2-digit", month: "2-digit" }, lang);
}
function fmtDatetime(iso: string) {
  return fmtDateTime(iso, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }, lang);
}

function planLabel(plan: string | null) {
  return PLAN_LABELS[plan ?? ""] ?? (plan ?? "—");
}

// ─── Chart (3 séries: IA Mercado / Busca / Revelação) ────────────────────────

function TripleLineChart({ data, width = 560 }: { data: CreditDailyPoint[]; width?: number }) {
  const PL = 44, PR = 12, PT = 14, PB = 44;
  const CW = width - PL - PR;
  const CH = 130;
  const H = CH + PT + PB;
  const today = new Date().toISOString().slice(0, 10);

  if (data.length === 0 || data.every((d) => d.total === 0)) {
    return (
      <div style={{ height: H, display: "flex", alignItems: "center", justifyContent: "center", color: MUTED, fontSize: 13 }}>
        Sem uso de créditos no período
      </div>
    );
  }

  const iaVals = data.map((d) => d.market_ia ?? 0);
  const buVals = data.map((d) => d.ai_search);
  const rvVals = data.map((d) => d.bi_reveal);
  const yMax = Math.max(...iaVals, ...buVals, ...rvVals, 1);
  const step = yMax <= 4 ? 1 : yMax <= 10 ? 2 : Math.ceil(yMax / 5);
  const yGrid = Array.from({ length: Math.floor(yMax / step) + 1 }, (_, i) => i * step);

  const xAt = (i: number) => data.length === 1 ? PL + CW / 2 : PL + (i / (data.length - 1)) * CW;
  const yAt = (v: number) => PT + (1 - v / yMax) * CH;

  const toPts = (vals: number[]) => vals.map((v, i) => `${xAt(i)},${yAt(v)}`).join(" ");
  const labelStep = Math.max(1, Math.ceil(data.length / Math.floor(CW / 44)));

  const series = [
    { vals: iaVals, color: PINK,   name: "IA Mercado" },
    { vals: buVals, color: GOLD,   name: "Busca" },
    { vals: rvVals, color: GREEN,  name: "Revelação" },
  ];

  return (
    <div style={{ overflowX: "auto" }}>
      <svg width={width} height={H} style={{ display: "block" }}>
        {yGrid.map((v) => (
          <g key={v}>
            <line x1={PL} y1={yAt(v)} x2={width - PR} y2={yAt(v)} stroke={BORDER} strokeWidth={1} strokeDasharray="3,3" />
            <text x={PL - 5} y={yAt(v) + 4} textAnchor="end" fontSize={9} fill={MUTED}>{v}</text>
          </g>
        ))}
        {series.map((s) => (
          <polyline key={s.name} points={toPts(s.vals)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {data.map((d, i) => {
          const isToday = d.date === today;
          return (
            <g key={d.date}>
              {series.map((s) => (
                <circle key={s.name} cx={xAt(i)} cy={yAt(s.vals[i])} r={isToday ? 4 : 2.5} fill={s.color} stroke="#fff" strokeWidth={1}>
                  <title>{`${d.date} — ${s.name}: ${s.vals[i]}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {data.map((d, i) =>
          i % labelStep === 0 ? (
            <text key={d.date + "_l"} x={xAt(i)} y={H - 4} textAnchor="middle" fontSize={8} fill={MUTED}>
              {fmtDate(d.date)}
            </text>
          ) : null
        )}
        <text x={xAt(data.length - 1)} y={H - 4} textAnchor="middle" fontSize={8} fill={WINE} fontWeight="700">hoje</text>
      </svg>
      <div style={{ display: "flex", gap: 16, marginTop: 8, justifyContent: "center" }}>
        {series.map((s) => (
          <div key={s.name} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#555" }}>
            <div style={{ width: 14, height: 3, backgroundColor: s.color, borderRadius: 2 }} />
            {s.name}
          </div>
        ))}
      </div>
    </div>
  );
}

function Last7Table({ data }: { data: CreditDailyPoint[] }) {
  const last7 = data.slice(-7).reverse();
  const today = new Date().toISOString().slice(0, 10);
  const maxTotal = Math.max(...last7.map((d) => d.total), 1);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 56px 44px 56px 44px 70px", gap: "0 6px", marginBottom: 6 }}>
        {["Dia", "Mercado", "Busca", "Revelação", "Total", ""].map((h) => (
          <div key={h} style={{ fontSize: 9, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em", textAlign: h === "" || h === "Dia" ? "left" : "right" }}>{h}</div>
        ))}
      </div>
      {last7.map((d) => {
        const isToday = d.date === today;
        const pct = (d.total / maxTotal) * 100;
        return (
          <div
            key={d.date}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 56px 44px 56px 44px 70px",
              gap: "0 6px",
              alignItems: "center",
              padding: "6px 0",
              borderTop: `1px solid ${BORDER}`,
              backgroundColor: isToday ? "#fffbeb" : "transparent",
            }}
          >
            <div style={{ fontSize: 12, color: NAVY, fontWeight: isToday ? 700 : 500, display: "flex", gap: 6, alignItems: "center" }}>
              {isToday && <span style={{ fontSize: 9, backgroundColor: GOLD, color: "#fff", borderRadius: 4, padding: "1px 5px", fontWeight: 700 }}>hoje</span>}
              {fmtDate_(d.date + "T12:00:00", { weekday: "short", day: "2-digit", month: "2-digit" }, lang)}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: PINK, textAlign: "right" }}>{d.market_ia ?? 0}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: GOLD, textAlign: "right" }}>{d.ai_search}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: GREEN, textAlign: "right" }}>{d.bi_reveal}</div>
            <div style={{ fontSize: 14, fontWeight: 900, color: NAVY, textAlign: "right" }}>{d.total}</div>
            <div style={{ height: 10, backgroundColor: "#f2f3f5", borderRadius: 5, overflow: "hidden" }}>
              <div style={{ width: `${pct}%`, height: "100%", backgroundColor: isToday ? WINE : GOLD, borderRadius: 5, minWidth: d.total > 0 ? 4 : 0 }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TopUsersTable({ users }: { users: CreditUserStat[] }) {
  if (users.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "40px 0", color: MUTED, fontSize: 13 }}>
        Nenhum uso de créditos no período
      </div>
    );
  }

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
            {["#", "Usuário", "Plano", "IA Mercado", "Busca", "Revelação", "Total", "Último uso"].map((h) => (
              <th key={h} style={{ padding: "8px 10px", textAlign: ["#", "IA Mercado", "Busca", "Revelação", "Total"].includes(h) ? "center" : "left", fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((u, i) => (
            <tr key={u.user_id} style={{ borderBottom: `1px solid ${BORDER}` }}>
              <td style={{ padding: "10px", textAlign: "center", fontSize: 12, color: MUTED, fontWeight: 700 }}>{i + 1}</td>
              <td style={{ padding: "10px" }}>
                <UserCell full_name={u.full_name} username={u.username} avatar_url={u.avatar_url} />
              </td>
              <td style={{ padding: "10px" }}>
                <span style={{ fontSize: 11, fontWeight: 700, backgroundColor: "#f2f3f5", color: "#555", padding: "2px 8px", borderRadius: 5 }}>
                  {planLabel(u.plan)}
                </span>
              </td>
              <td style={{ padding: "10px", textAlign: "center", fontWeight: 700, color: PINK, fontSize: 14 }}>{fmt(u.market_ia ?? 0)}</td>
              <td style={{ padding: "10px", textAlign: "center", fontWeight: 700, color: GOLD, fontSize: 14 }}>{fmt(u.ai_search)}</td>
              <td style={{ padding: "10px", textAlign: "center", fontWeight: 700, color: GREEN, fontSize: 14 }}>{fmt(u.bi_reveal)}</td>
              <td style={{ padding: "10px", textAlign: "center" }}>
                <span style={{ fontWeight: 900, color: NAVY, fontSize: 16 }}>{fmt(u.total)}</span>
              </td>
              <td style={{ padding: "10px", fontSize: 11, color: MUTED, whiteSpace: "nowrap" }}>{fmtDatetime(u.last_used)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UserCell({ full_name, username, avatar_url }: { full_name: string | null; username: string | null; avatar_url: string | null }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {avatar_url ? (
        <img src={avatar_url} style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} alt="" />
      ) : (
        <div style={{ width: 30, height: 30, borderRadius: "50%", backgroundColor: NAVY, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, color: "#fff", flexShrink: 0 }}>
          {(full_name ?? username ?? "?")[0]?.toUpperCase()}
        </div>
      )}
      <div>
        <div style={{ fontWeight: 700, color: NAVY, fontSize: 13 }}>{full_name ?? username ?? "—"}</div>
        {username && <div style={{ fontSize: 11, color: MUTED }}>@{username}</div>}
      </div>
    </div>
  );
}

function KpiCard({ icon, bg, value, label, sub, highlight }: { icon: string; bg: string; value: string | number; label: string; sub: string; highlight?: boolean }) {
  return (
    <div style={{ backgroundColor: highlight ? NAVY : "#fff", border: `1px solid ${highlight ? NAVY : BORDER}`, borderRadius: 14, padding: 18 }}>
      <div style={{ width: 38, height: 38, backgroundColor: bg, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17, marginBottom: 10 }}>{icon}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: highlight ? GOLD : NAVY, lineHeight: 1 }}>{typeof value === "number" ? fmt(value) : value}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: highlight ? "#fff" : "#555", marginTop: 4 }}>{label}</div>
      <div style={{ fontSize: 11, color: highlight ? "rgba(255,255,255,0.5)" : MUTED, marginTop: 2 }}>{sub}</div>
    </div>
  );
}

// ─── Tab 1: IA de Mercado (créditos por usuário) ─────────────────────────────

function NumberRangeFilter({
  label,
  min,
  max,
  onMinChange,
  onMaxChange,
}: {
  label: string;
  min: string;
  max: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
}) {
  const inputStyle: React.CSSProperties = {
    width: 70,
    minWidth: 0,
    padding: "7px 8px",
    border: `1px solid ${BORDER}`,
    borderRadius: 7,
    fontSize: 12,
    boxSizing: "border-box",
  };

  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>{label}</div>
      <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
        <input type="number" min="0" value={min} onChange={(e) => onMinChange(e.target.value)} placeholder="Mín." aria-label={`${label} mínimo`} style={inputStyle} />
        <span style={{ color: MUTED, fontSize: 11 }}>até</span>
        <input type="number" min="0" value={max} onChange={(e) => onMaxChange(e.target.value)} placeholder="Máx." aria-label={`${label} máximo`} style={inputStyle} />
      </div>
    </div>
  );
}

function AdjustModal({ user, onClose, onSaved }: { user: IaCreditUser; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    const n = parseInt(amount, 10);
    if (!n || isNaN(n)) { setErr("Informe um número (positivo para adicionar, negativo para remover)."); return; }
    setSaving(true);
    const r = await adjustIaCredits(user.user_id, n);
    setSaving(false);
    if (!r.ok) { setErr("Falha ao ajustar créditos."); return; }
    onSaved();
    onClose();
  };

  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(13,27,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }} onClick={onClose}>
      <div style={{ backgroundColor: "#fff", borderRadius: 16, padding: 24, width: 380, maxWidth: "90vw" }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 4px", fontSize: 17, fontWeight: 800, color: NAVY }}>Ajustar créditos IA</h3>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: MUTED }}>
          {user.full_name ?? user.username ?? user.user_id} — saldo atual: <b style={{ color: NAVY }}>{user.credits_remaining}</b>
        </p>
        <input aria-label="Ex: 10 ou -5"
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Ex: 10 ou -5"
          autoFocus
          style={{ width: "100%", padding: "10px 12px", border: `1px solid ${BORDER}`, borderRadius: 10, fontSize: 15, boxSizing: "border-box" }}
        />
        <p style={{ fontSize: 11, color: MUTED, margin: "8px 0 0" }}>Positivo adiciona, negativo remove. O usuário recebe uma notificação quando créditos são adicionados.</p>
        {err && <p style={{ fontSize: 12, color: "#dc2626", margin: "8px 0 0" }}>{err}</p>}
        <div style={{ display: "flex", gap: 10, marginTop: 18, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "9px 16px", border: `1px solid ${BORDER}`, borderRadius: 9, backgroundColor: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{ padding: "9px 16px", border: "none", borderRadius: 9, backgroundColor: NAVY, color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 700, opacity: saving ? 0.6 : 1 }}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function UsersTab() {
  const [users, setUsers] = useState<IaCreditUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("");
  const [remainingMin, setRemainingMin] = useState("");
  const [remainingMax, setRemainingMax] = useState("");
  const [totalMin, setTotalMin] = useState("");
  const [totalMax, setTotalMax] = useState("");
  const [consumedMin, setConsumedMin] = useState("");
  const [consumedMax, setConsumedMax] = useState("");
  const [adjusting, setAdjusting] = useState<IaCreditUser | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = async () => {
    setLoading(true);
    const r = await fetchIaCreditUsers();
    setUsers(r.users);
    setSchemaMissing(r.schemaMissing);
    setLoadError(r.error);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const planOptions = useMemo(
    () => Array.from(new Set(users.map((u) => u.plan).filter((plan): plan is string => Boolean(plan))))
      .sort((a, b) => planLabel(a).localeCompare(planLabel(b), "pt-BR")),
    [users],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minRemaining = remainingMin === "" ? null : Number(remainingMin);
    const maxRemaining = remainingMax === "" ? null : Number(remainingMax);
    const minTotal = totalMin === "" ? null : Number(totalMin);
    const maxTotal = totalMax === "" ? null : Number(totalMax);
    const minConsumed = consumedMin === "" ? null : Number(consumedMin);
    const maxConsumed = consumedMax === "" ? null : Number(consumedMax);

    return users.filter((u) => {
      const consumed = Math.max(0, u.credits_total - u.credits_remaining);
      if (q && !(u.full_name ?? "").toLowerCase().includes(q) && !(u.username ?? "").toLowerCase().includes(q)) return false;
      if (planFilter && u.plan !== planFilter) return false;
      if (balanceFilter === "available" && u.credits_remaining <= 0) return false;
      if (balanceFilter === "depleted" && u.credits_remaining !== 0) return false;
      if (balanceFilter === "low" && (u.credits_remaining <= 0 || u.credits_remaining >= 10)) return false;
      if (minRemaining !== null && u.credits_remaining < minRemaining) return false;
      if (maxRemaining !== null && u.credits_remaining > maxRemaining) return false;
      if (minTotal !== null && u.credits_total < minTotal) return false;
      if (maxTotal !== null && u.credits_total > maxTotal) return false;
      if (minConsumed !== null && consumed < minConsumed) return false;
      if (maxConsumed !== null && consumed > maxConsumed) return false;
      return true;
    });
  }, [users, search, planFilter, balanceFilter, remainingMin, remainingMax, totalMin, totalMax, consumedMin, consumedMax]);

  const hasFilters = Boolean(
    search || planFilter || balanceFilter || remainingMin || remainingMax ||
    totalMin || totalMax || consumedMin || consumedMax,
  );

  const clearFilters = () => {
    setSearch("");
    setPlanFilter("");
    setBalanceFilter("");
    setRemainingMin("");
    setRemainingMax("");
    setTotalMin("");
    setTotalMax("");
    setConsumedMin("");
    setConsumedMax("");
  };

  const totalUsers   = users.length;
  const withBalance  = users.filter((u) => u.credits_remaining > 0).length;
  const depleted     = users.filter((u) => u.credits_remaining === 0).length;
  const totalConsumed = users.reduce((s, u) => s + Math.max(0, u.credits_total - u.credits_remaining), 0);
  const avgRemaining = totalUsers > 0 ? users.reduce((s, u) => s + u.credits_remaining, 0) / totalUsers : 0;

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div><p style={{ color: MUTED }}>Carregando dados...</p></div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {schemaMissing && (
        <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", fontSize: 13, color: "#991b1b" }}>
          ⚠️ A tabela <code>ai_ia_credits</code> ainda não existe neste banco — aplique as migrações do IA de Mercado no Supabase.
        </div>
      )}
      {loadError && (
        <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", fontSize: 13, color: "#991b1b" }}>
          ⚠️ Erro ao carregar os saldos de créditos. Tente atualizar.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: 14 }}>
        <KpiCard icon="🧠" bg="#fce7f3" value={totalUsers} label="Total usuários" sub="com registro de créditos" highlight />
        <KpiCard icon="✅" bg="#d1fae5" value={withBalance} label="Com saldo" sub="créditos > 0" />
        <KpiCard icon="🔴" bg="#fee2e2" value={depleted} label="Esgotados" sub="sem créditos restantes" />
        <KpiCard icon="📊" bg="#ede9fe" value={totalConsumed} label="Total consumido" sub="consultas realizadas" />
        <KpiCard icon="⚖️" bg="#dbeafe" value={fmtNumber(avgRemaining, { maximumFractionDigits: 1 }, lang)} label="Média restante" sub="créditos por usuário" />
      </div>

      <div style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>👤</span>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: NAVY, margin: 0 }}>Créditos por usuário</h3>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <input aria-label="Buscar usuário..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar usuário..."
              style={{ padding: "8px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13, width: 200 }}
            />
            <button onClick={() => load()} style={{ padding: "8px 12px", backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY }}>↻</button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", padding: 12, marginBottom: 12, backgroundColor: "#f8fafc", border: `1px solid ${BORDER}`, borderRadius: 10 }}>
          <label>
            <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>Plano</div>
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} style={{ padding: "7px 28px 7px 9px", border: `1px solid ${BORDER}`, borderRadius: 7, backgroundColor: "#fff", fontSize: 12 }}>
              <option value="">Todos os planos</option>
              {planOptions.map((plan) => <option key={plan} value={plan}>{planLabel(plan)}</option>)}
            </select>
          </label>
          <label>
            <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>Situação</div>
            <select value={balanceFilter} onChange={(e) => setBalanceFilter(e.target.value)} style={{ padding: "7px 28px 7px 9px", border: `1px solid ${BORDER}`, borderRadius: 7, backgroundColor: "#fff", fontSize: 12 }}>
              <option value="">Todos os saldos</option>
              <option value="available">Com saldo</option>
              <option value="low">Saldo baixo</option>
              <option value="depleted">Esgotados</option>
            </select>
          </label>
          <NumberRangeFilter label="Restante" min={remainingMin} max={remainingMax} onMinChange={setRemainingMin} onMaxChange={setRemainingMax} />
          <NumberRangeFilter label="Total" min={totalMin} max={totalMax} onMinChange={setTotalMin} onMaxChange={setTotalMax} />
          <NumberRangeFilter label="Consumido" min={consumedMin} max={consumedMax} onMinChange={setConsumedMin} onMaxChange={setConsumedMax} />
          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasFilters}
            style={{ padding: "8px 12px", border: `1px solid ${BORDER}`, borderRadius: 8, backgroundColor: "#fff", color: hasFilters ? NAVY : MUTED, cursor: hasFilters ? "pointer" : "default", fontSize: 12, fontWeight: 700 }}
          >
            Limpar filtros
          </button>
          <div style={{ marginLeft: "auto", paddingBottom: 7, color: MUTED, fontSize: 12, whiteSpace: "nowrap" }}>
            <b style={{ color: NAVY }}>{filtered.length}</b> de {users.length} usuários
          </div>
        </div>

        {filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 0", color: MUTED, fontSize: 13 }}>Nenhum usuário encontrado</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${BORDER}` }}>
                  {["Usuário", "Plano", "Restante", "Total", "Consumido", "Atualizado", "Ação"].map((h) => (
                    <th key={h} style={{ padding: "8px 10px", textAlign: "left", fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const consumed = Math.max(0, u.credits_total - u.credits_remaining);
                  const pct = u.credits_total > 0 ? Math.min(100, (u.credits_remaining / u.credits_total) * 100) : 0;
                  const color = u.credits_remaining === 0 ? "#dc2626" : pct < 25 ? GOLD : GREEN;
                  const isLow = u.credits_remaining > 0 && u.credits_remaining < 10;
                  return (
                    <tr key={u.user_id} style={{ borderBottom: `1px solid ${BORDER}`, backgroundColor: isLow ? "#fffbeb" : "transparent" }}>
                      <td style={{ padding: "10px" }}>
                        <UserCell full_name={u.full_name} username={u.username} avatar_url={u.avatar_url} />
                      </td>
                      <td style={{ padding: "10px" }}>
                        <span style={{ fontSize: 11, fontWeight: 700, backgroundColor: "#f2f3f5", color: "#555", padding: "2px 8px", borderRadius: 5 }}>{planLabel(u.plan)}</span>
                      </td>
                      <td style={{ padding: "10px", minWidth: 90 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <div style={{ fontSize: 16, fontWeight: 900, color }}>{fmt(u.credits_remaining)}</div>
                          {isLow && <span title="Menos de 10 créditos restantes" style={{ fontSize: 11, backgroundColor: "#fef3c7", color: "#92400e", border: "1px solid #fde68a", borderRadius: 4, padding: "1px 5px", fontWeight: 700 }}>⚠️ Baixo</span>}
                        </div>
                        <div style={{ height: 4, width: 70, backgroundColor: "#f2f3f5", borderRadius: 3, marginTop: 3, overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", backgroundColor: color, borderRadius: 3 }} />
                        </div>
                      </td>
                      <td style={{ padding: "10px", fontWeight: 700, color: NAVY, fontSize: 14 }}>{fmt(u.credits_total)}</td>
                      <td style={{ padding: "10px", fontWeight: 700, color: PURPLE, fontSize: 14 }}>{fmt(consumed)}</td>
                      <td style={{ padding: "10px", fontSize: 11, color: MUTED, whiteSpace: "nowrap" }}>{u.updated_at ? fmtDatetime(u.updated_at) : "—"}</td>
                      <td style={{ padding: "10px" }}>
                        <button onClick={() => setAdjusting(u)} style={{ padding: "6px 14px", border: `1px solid ${BORDER}`, borderRadius: 8, backgroundColor: "#f8f9fa", cursor: "pointer", fontSize: 12, fontWeight: 700, color: NAVY }}>
                          Ajustar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adjusting && <AdjustModal user={adjusting} onClose={() => setAdjusting(null)} onSaved={() => void load()} />}
    </div>
  );
}

// ─── Tab 2: Uso de Créditos ──────────────────────────────────────────────────

function UsageTab() {
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [daily, setDaily] = useState<CreditDailyPoint[]>([]);
  const [users, setUsers] = useState<CreditUserStat[]>([]);

  const load = async (d: number) => {
    setLoading(true);
    const [dl, us] = await Promise.all([fetchCreditDailyStats(d), fetchCreditTopUsers(d, 25)]);
    setDaily(dl);
    setUsers(us);
    setLoading(false);
  };
  useEffect(() => { void load(days); }, [days]);

  const today = new Date().toISOString().slice(0, 10);
  const todayData = daily.find((d) => d.date === today);
  const totalToday = todayData?.total ?? 0;

  const totalPeriod   = daily.reduce((s, d) => s + d.total, 0);
  const totalIa       = daily.reduce((s, d) => s + (d.market_ia ?? 0), 0);
  const totalBusca    = daily.reduce((s, d) => s + d.ai_search, 0);
  const totalReveal   = daily.reduce((s, d) => s + d.bi_reveal, 0);
  const avgPerDay     = daily.length > 0 ? totalPeriod / daily.length : 0;

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div><p style={{ color: MUTED }}>Carregando dados...</p></div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <div style={{ display: "flex", backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 8, overflow: "hidden" }}>
          {DAYS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setDays(opt.value)}
              style={{ padding: "7px 14px", border: "none", cursor: "pointer", fontSize: 12, fontWeight: days === opt.value ? 700 : 400, backgroundColor: days === opt.value ? NAVY : "transparent", color: days === opt.value ? "#fff" : "#555" }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button onClick={() => load(days)} style={{ padding: "8px 14px", backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY }}>↻</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(175px, 1fr))", gap: 14 }}>
        <KpiCard icon="⚡" bg="#fef3c7" value={totalToday} label="Total hoje" sub="pool unificado" highlight />
        <KpiCard icon="📊" bg="#ede9fe" value={totalPeriod} label={`Total (${days}d)`} sub={`Média: ${avgPerDay.toFixed(1)}/dia`} />
        <KpiCard icon="🧠" bg="#fce7f3" value={totalIa} label="IA Mercado" sub={`${days} dias`} />
        <KpiCard icon="🔍" bg="#fef3c7" value={totalBusca} label="Busca" sub={`${days} dias`} />
        <KpiCard icon="🔓" bg="#d1fae5" value={totalReveal} label="Revelação" sub={`${days} dias`} />
        <KpiCard icon="👤" bg="#ede9fe" value={users.length} label="Usuários ativos" sub={`usaram créditos (${days}d)`} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 20 }}>
        <div style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span style={{ color: GOLD }}>📈</span>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: NAVY, margin: 0 }}>Consumo diário ({days}d)</h3>
          </div>
          <p style={{ fontSize: 12, color: MUTED, margin: "0 0 14px" }}>Pool unificado — hover nos pontos para ver detalhes</p>
          <TripleLineChart data={daily} />
        </div>

        <div style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <span style={{ color: GOLD }}>🗓️</span>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: NAVY, margin: 0 }}>Últimos 7 dias</h3>
          </div>
          <Last7Table data={daily} />
        </div>
      </div>

      <div style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ color: GOLD }}>🏆</span>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: NAVY, margin: 0 }}>Top usuários ({days}d)</h3>
          </div>
          {users.length > 0 && <span style={{ fontSize: 12, color: MUTED }}>{users.length} usuário{users.length !== 1 ? "s" : ""}</span>}
        </div>
        <TopUsersTable users={users} />
      </div>
    </div>
  );
}

// ─── Tab 3: Pacotes Avulsos ──────────────────────────────────────────────────

function PackageModal({ pkg, onClose, onSaved }: { pkg: IaCreditPackage | null; onClose: () => void; onSaved: () => void }) {
  const isNew = !pkg;
  const [code, setCode]       = useState(pkg?.code ?? "");
  const [label, setLabel]     = useState(pkg?.label ?? "");
  const [credits, setCredits] = useState(String(pkg?.credits ?? ""));
  const [price, setPrice]     = useState(pkg ? (pkg.price_brl / 100).toFixed(2) : "");
  const [stripeId, setStripeId] = useState(pkg?.stripe_price_id ?? "");
  const [active, setActive]   = useState(pkg?.active ?? true);
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState<string | null>(null);

  const save = async () => {
    const cr = parseInt(credits, 10);
    const pr = Math.round(parseFloat(price.replace(",", ".")) * 100);
    if (!label || !cr || isNaN(pr) || (isNew && !code)) { setErr("Preencha código, nome, créditos e preço."); return; }
    setSaving(true);
    const ok = isNew
      ? await createIaPackage({ code, label, credits: cr, price_brl: pr, stripe_price_id: stripeId || null })
      : await updateIaPackage(pkg!.id, { label, credits: cr, price_brl: pr, stripe_price_id: stripeId || null, active });
    setSaving(false);
    if (!ok) { setErr("Falha ao salvar. Verifique se as migrações v142/v143 foram aplicadas no Supabase."); return; }
    onSaved();
    onClose();
  };

  const field = (labelTxt: string, node: React.ReactNode) => (
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>{labelTxt}</label>
      {node}
    </div>
  );
  const inputStyle: React.CSSProperties = { width: "100%", padding: "9px 12px", border: `1px solid ${BORDER}`, borderRadius: 9, fontSize: 14, boxSizing: "border-box" };

  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(13,27,42,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }} onClick={onClose}>
      <div style={{ backgroundColor: "#fff", borderRadius: 16, padding: 24, width: 420, maxWidth: "92vw", maxHeight: "88vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 16px", fontSize: 17, fontWeight: 800, color: NAVY }}>{isNew ? "Novo pacote" : `Editar — ${pkg!.label}`}</h3>
        {isNew && field("Código (ID)", <input aria-label="ex: ia_500" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ex: ia_500" style={inputStyle} />)}
        {field("Nome", <input aria-label="ex: 500 Créditos IA" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="ex: 500 Créditos IA" style={inputStyle} />)}
        {field("Créditos IA", <input type="number" value={credits} onChange={(e) => setCredits(e.target.value)} style={inputStyle} />)}
        {field("Preço (R$)", <input aria-label="ex: 100,00" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="ex: 100,00" style={inputStyle} />)}
        {field("Stripe Price ID", <input aria-label="price_..." value={stripeId} onChange={(e) => setStripeId(e.target.value)} placeholder="price_..." style={{ ...inputStyle, fontFamily: "monospace", fontSize: 12 }} />)}
        {!isNew && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: NAVY, cursor: "pointer", marginBottom: 4 }}>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Pacote ativo (visível no app)
          </label>
        )}
        {err && <p style={{ fontSize: 12, color: "#dc2626", margin: "8px 0 0" }}>{err}</p>}
        <div style={{ display: "flex", gap: 10, marginTop: 18, justifyContent: "flex-end" }}>
          <button onClick={onClose} style={{ padding: "9px 16px", border: `1px solid ${BORDER}`, borderRadius: 9, backgroundColor: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Cancelar</button>
          <button onClick={save} disabled={saving} style={{ padding: "9px 16px", border: "none", borderRadius: 9, backgroundColor: NAVY, color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 700, opacity: saving ? 0.6 : 1 }}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PackagesTab() {
  const [packages, setPackages] = useState<IaCreditPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<IaCreditPackage | null>(null);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    const ov = await fetchIaCreditOverview();
    setPackages(ov?.packages ?? []);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  if (loading) {
    return <div style={{ textAlign: "center", padding: 80 }}><div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div><p style={{ color: MUTED }}>Carregando dados...</p></div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 280, backgroundColor: "#fefce8", border: "1px solid #fde68a", borderRadius: 10, padding: "12px 16px", fontSize: 13, color: "#713f12" }}>
          💡 <b>Estratégia de venda:</b> Configure o <i>Stripe Price ID</i> de cada pacote para habilitar o checkout no app.
        </div>
        <button
          onClick={() => setCreating(true)}
          style={{ padding: "11px 18px", backgroundColor: NAVY, color: "#fff", border: "none", borderRadius: 10, cursor: "pointer", fontSize: 13, fontWeight: 800, whiteSpace: "nowrap" }}
        >
          + Novo Pacote
        </button>
      </div>

      {packages.length === 0 ? (
        <div style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 40, textAlign: "center", color: MUTED, fontSize: 13 }}>
          Nenhum pacote cadastrado ainda. Os pacotes IA vivem na tabela <code>credit_packages</code> — aplique as migrações v142/v143 no Supabase.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 16 }}>
          {packages.map((p) => (
            <div key={p.id} style={{ backgroundColor: "#fff", border: `1px solid ${BORDER}`, borderRadius: 14, padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 2 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: NAVY }}>{p.label}</h3>
                <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 6, backgroundColor: p.active ? "#d1fae5" : "#fee2e2", color: p.active ? "#065f46" : "#991b1b" }}>
                  {p.active ? "Ativo" : "Inativo"}
                </span>
              </div>
              <div style={{ fontSize: 11, color: MUTED, marginBottom: 14 }}>ID: {p.code}</div>
              <div style={{ display: "flex", justifyContent: "space-around", marginBottom: 14 }}>
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 24, fontWeight: 900, color: GOLD }}>{fmt(p.credits)}</div>
                  <div style={{ fontSize: 11, color: MUTED }}>Créditos IA</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 24, fontWeight: 900, color: GREEN }}>{fmtBRL(p.price_brl)}</div>
                  <div style={{ fontSize: 11, color: MUTED }}>Preço</div>
                </div>
              </div>
              {p.stripe_price_id ? (
                <div style={{ backgroundColor: "#f8f9fa", border: `1px solid ${BORDER}`, borderRadius: 8, padding: "7px 10px", fontSize: 11, fontFamily: "monospace", color: "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: 12 }}>
                  {p.stripe_price_id}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 12 }}>⚠️ Sem Stripe Price ID — checkout desabilitado</div>
              )}
              <button
                onClick={() => setEditing(p)}
                style={{ width: "100%", padding: "10px 0", border: `1px solid ${BORDER}`, borderRadius: 9, backgroundColor: "#f8f9fa", cursor: "pointer", fontSize: 13, fontWeight: 700, color: NAVY }}
              >
                Editar
              </button>
            </div>
          ))}
        </div>
      )}

      {(editing || creating) && (
        <PackageModal pkg={editing} onClose={() => { setEditing(null); setCreating(false); }} onSaved={() => void load()} />
      )}
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: "usuarios", icon: "🧠", label: "IA de Mercado" },
  { id: "uso",      icon: "📊", label: "Uso de Créditos" },
  { id: "pacotes",  icon: "📦", label: "Pacotes Avulsos" },
];

export default function AdminCreditsMercado() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("usuarios");

  return (
    <AdminShell>
      <div style={{ maxWidth: 1060, margin: "0 auto", padding: "24px 16px" }}>
        <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>{t("adm_ai_credits_title")}</h1>
        <p style={{ fontSize: 14, color: "#8a93a2", margin: "0 0 20px" }}>
          {t("adm_ai_credits_desc")}
        </p>

        <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${BORDER}`, marginBottom: 24 }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: "10px 18px",
                border: "none",
                borderBottom: tab === t.id ? `2px solid ${GOLD}` : "2px solid transparent",
                backgroundColor: "transparent",
                cursor: "pointer",
                fontSize: 14,
                fontWeight: tab === t.id ? 700 : 500,
                color: tab === t.id ? NAVY : MUTED,
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {tab === "usuarios" && <UsersTab />}
        {tab === "uso" && <UsageTab />}
        {tab === "pacotes" && <PackagesTab />}
      </div>
    </AdminShell>
  );
}
