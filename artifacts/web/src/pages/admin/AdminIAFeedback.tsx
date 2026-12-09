import React, { useCallback, useEffect, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { fetchIaFeedback, IaFeedbackItem, IaFeedbackTotals } from "@/services/adminApi";
import { fmtDateTime } from "@/lib/formatLocale";
import i18n from "@/i18n";

const lang = i18n.language;
const GOLD  = "#c9a84c";
const NAVY  = "#0d1b2a";
const GREEN = "#10b981";
const RED   = "#ef4444";
const MUTED = "#9ca3af";
const BORDER = "#e8eaed";
const BG    = "#f9fafb";

type FilterType = "all" | "positive" | "negative";

function truncate(s: string, n: number) {
  if (!s) return "—";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function kpiCardStyle(color: string) {
  return {
    flex: 1,
    background: "#fff",
    border: `1px solid ${BORDER}`,
    borderRadius: 10,
    padding: "14px 18px",
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
    borderTop: `3px solid ${color}`,
  };
}

export default function AdminIAFeedback() {
  const [loading, setLoading] = useState(true);
  const [items, setItems]     = useState<IaFeedbackItem[]>([]);
  const [totals, setTotals]   = useState<IaFeedbackTotals | null>(null);
  const [filter, setFilter]   = useState<FilterType>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [search, setSearch]   = useState("");
  const [error, setError]     = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchIaFeedback();
      setItems(data.items);
      setTotals(data.totals);
    } catch (e: any) {
      setError(e?.message ?? "Erro ao carregar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = items.filter(item => {
    if (filter === "positive" && item.type !== "positive") return false;
    if (filter === "negative" && item.type !== "negative") return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!item.question.toLowerCase().includes(q) && !item.user_name.toLowerCase().includes(q) && !item.ai_response.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const pctPos = totals && totals.total > 0 ? Math.round((totals.positives / totals.total) * 100) : 0;
  const pctNeg = totals && totals.total > 0 ? Math.round((totals.negatives / totals.total) * 100) : 0;

  return (
    <AdminShell>
      <div style={{ padding: "28px 24px", maxWidth: 1100 }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: NAVY }}>💬 Feedback IA de Mercado</h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED }}>Avaliações dos usuários sobre as respostas da IA</p>
          </div>
          <button
            onClick={load}
            style={{ padding: "8px 16px", background: NAVY, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, cursor: "pointer", fontWeight: 600 }}
          >↻ Atualizar</button>
        </div>

        {/* KPI cards */}
        <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
          <div style={kpiCardStyle(GOLD)}>
            <span style={{ fontSize: 12, color: MUTED, fontWeight: 600, textTransform: "uppercase" }}>Total</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: NAVY }}>{totals?.total ?? "—"}</span>
            <span style={{ fontSize: 12, color: MUTED }}>avaliações</span>
          </div>
          <div style={kpiCardStyle(GREEN)}>
            <span style={{ fontSize: 12, color: GREEN, fontWeight: 600, textTransform: "uppercase" }}>👍 Positivos</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: NAVY }}>{totals?.positives ?? "—"}</span>
            <span style={{ fontSize: 12, color: MUTED }}>{pctPos}% do total</span>
          </div>
          <div style={kpiCardStyle(RED)}>
            <span style={{ fontSize: 12, color: RED, fontWeight: 600, textTransform: "uppercase" }}>👎 Negativos</span>
            <span style={{ fontSize: 26, fontWeight: 800, color: NAVY }}>{totals?.negatives ?? "—"}</span>
            <span style={{ fontSize: 12, color: MUTED }}>{pctNeg}% do total</span>
          </div>
        </div>

        {/* Filters + Search */}
        <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap", alignItems: "center" }}>
          {(["all", "positive", "negative"] as FilterType[]).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              style={{
                padding: "6px 16px", borderRadius: 20, border: `1px solid ${filter === f ? GOLD : BORDER}`,
                background: filter === f ? `${GOLD}15` : "#fff", color: filter === f ? GOLD : MUTED,
                fontWeight: filter === f ? 700 : 400, fontSize: 13, cursor: "pointer",
              }}
            >
              {f === "all" ? "Todos" : f === "positive" ? "👍 Positivos" : "👎 Negativos"}
            </button>
          ))}
          <input aria-label="Buscar por usuário, pergunta ou resposta…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por usuário, pergunta ou resposta…"
            style={{ flex: 1, minWidth: 220, padding: "7px 12px", borderRadius: 8, border: `1px solid ${BORDER}`, fontSize: 13, outline: "none" }}
          />
        </div>

        {/* Content */}
        {loading ? (
          <div style={{ textAlign: "center", padding: 48, color: MUTED }}>Carregando…</div>
        ) : error ? (
          <div style={{ textAlign: "center", padding: 48, color: RED }}>{error}</div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: 48, color: MUTED }}>Nenhum feedback encontrado.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 1, background: BORDER, borderRadius: 10, overflow: "hidden", border: `1px solid ${BORDER}` }}>
            {/* Header row */}
            <div style={{ display: "grid", gridTemplateColumns: "52px 110px 160px 1fr 1fr", background: BG, padding: "10px 14px", gap: 10, fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              <span>Rating</span>
              <span>Data</span>
              <span>Usuário</span>
              <span>Pergunta</span>
              <span>Resposta</span>
            </div>

            {filtered.map(item => {
              const isExp = expanded === item.id;
              return (
                <React.Fragment key={item.id}>
                  <div
                    onClick={() => setExpanded(isExp ? null : item.id)}
                    style={{
                      display: "grid", gridTemplateColumns: "52px 110px 160px 1fr 1fr",
                      padding: "10px 14px", gap: 10, fontSize: 13, background: "#fff",
                      cursor: "pointer", alignItems: "center",
                      borderLeft: `3px solid ${item.type === "positive" ? GREEN : RED}`,
                      transition: "background 0.12s",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = BG)}
                    onMouseLeave={e => (e.currentTarget.style.background = "#fff")}
                  >
                    <span style={{ fontSize: 18, textAlign: "center" }}>{item.type === "positive" ? "👍" : "👎"}</span>
                    <span style={{ color: MUTED, fontSize: 12 }}>
                      {fmtDateTime(item.created_at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }, lang)}
                    </span>
                    <span style={{ fontWeight: 600, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.user_name}</span>
                    <span style={{ color: "#374151", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{truncate(item.question, 90)}</span>
                    <span style={{ color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{truncate(item.ai_response, 90)}</span>
                  </div>

                  {isExp && (
                    <div style={{ background: `${BG}`, padding: "14px 18px 18px", borderLeft: `3px solid ${item.type === "positive" ? GREEN : RED}`, display: "flex", flexDirection: "column", gap: 12 }}>
                      <div>
                        <span style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em" }}>Pergunta do usuário</span>
                        <p style={{ margin: "6px 0 0", fontSize: 14, color: NAVY, lineHeight: 1.55, background: "#fff", padding: "10px 14px", borderRadius: 8, border: `1px solid ${BORDER}` }}>{item.question || "—"}</p>
                      </div>
                      <div>
                        <span style={{ fontSize: 11, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: "0.04em" }}>Resposta da IA</span>
                        <p style={{ margin: "6px 0 0", fontSize: 13, color: "#374151", lineHeight: 1.6, background: "#fff", padding: "10px 14px", borderRadius: 8, border: `1px solid ${BORDER}`, whiteSpace: "pre-wrap" }}>{item.ai_response || "—"}</p>
                      </div>
                      {item.session_id && (
                        <span style={{ fontSize: 11, color: MUTED }}>Session: {item.session_id}</span>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        <p style={{ marginTop: 12, fontSize: 12, color: MUTED, textAlign: "right" }}>
          Mostrando {filtered.length} de {items.length} avaliações
        </p>
      </div>
    </AdminShell>
  );
}
