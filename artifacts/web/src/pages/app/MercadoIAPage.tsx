import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getCachedSession } from "@/lib/supabase";
import { CreditShopModal } from "@/components/CreditShopModal";

const GOLD  = "#c9a84c";
const NAVY  = "#0d1b2a";
const MUTED = "#8a93a2";
const BG    = "#f9f8f6";
const CARD  = "#ffffff";
const BORDER= "#e8e8e3";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Filtros {
  produtos: string[];
  pais:     string;
  direcao:  string;
  periodo:  string;
  source?:  "brasil" | "global";
}

interface ChatMessage {
  id:          string;
  role:        "user" | "assistant";
  content:     string;
  suggestions: string[];
}

interface Session {
  id:         string;
  title:      string;
  updated_at: string;
}

interface PeriodOption { value: string; label: string; }

// ── Helpers ───────────────────────────────────────────────────────────────────

const apiBase = () =>
  (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return "Agora";
  if (mins < 60) return `${mins}min atrás`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h atrás`;
  const days = Math.floor(hrs / 24);
  if (days < 7)  return `${days}d atrás`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

function buildPeriodoOptions(): PeriodOption[] {
  return [
    { value: "1",  label: "Último ano" },
    { value: "3",  label: "Últimos 3 anos" },
    { value: "5",  label: "Últimos 5 anos" },
    { value: "10", label: "Últimos 10 anos" },
  ];
}

function parseSuggestions(text: string): string[] {
  const lines = text.split("\n");
  const sug: string[] = [];
  let inBlock = false;
  for (const line of lines) {
    if (/💡\s*explore\s+também/i.test(line)) { inBlock = true; continue; }
    if (inBlock) {
      const m = line.match(/^[\s•\-\*\d.]+(.+)/);
      if (m) sug.push(m[1].trim());
      else if (!line.trim()) inBlock = false;
    }
  }
  return sug.slice(0, 4);
}

// ── Markdown renderer (web) ───────────────────────────────────────────────────
function renderMarkdown(text: string): React.ReactNode {
  const lines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (!tableRows.length) return;
    nodes.push(
      <div key={`tbl-${nodes.length}`} style={{ overflowX: "auto", margin: "8px 0" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
          <tbody>
            {tableRows.map((row, ri) => (
              <tr key={ri} style={{ borderBottom: `1px solid ${BORDER}` }}>
                {row.map((cell, ci) => (
                  <td key={ci} style={{ padding: "6px 10px", color: ri === 0 ? NAVY : "#374151", fontWeight: ri === 0 ? 700 : 400 }}>
                    {cell}
                  </td>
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
    } else {
      flushTable();
    }

    if (!line.trim()) { nodes.push(<br key={i} />); continue; }

    // Bold
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    const rendered = parts.map((p, j) =>
      p.startsWith("**") && p.endsWith("**")
        ? <strong key={j}>{p.slice(2, -2)}</strong>
        : p
    );

    nodes.push(
      <p key={i} style={{ margin: "2px 0", color: "#374151", fontSize: 14, lineHeight: 1.6 }}>
        {rendered}
      </p>
    );
  }
  flushTable();
  return <div>{nodes}</div>;
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export function MercadoIAPage() {
  const { profile } = useAuth();

  // Wizard
  const [step, setStep]               = useState<number>(-2); // -2 = loading, -1 = chat, 0-3 = wizard
  const [allProdutos, setAllProdutos] = useState<string[]>([]);
  const [paises, setPaises]           = useState<Record<string, string[]>>({});
  const [filtros, setFiltros]         = useState<Filtros>({ produtos: [], pais: "", direcao: "", periodo: "3" });
  const [filtersLoading, setFiltersLoading] = useState(true);

  // Chat
  const [messages, setMessages]     = useState<ChatMessage[]>([]);
  const [question, setQuestion]     = useState("");
  const [sending, setSending]       = useState(false);
  const [sessionId, setSessionId]   = useState<string | null>(null);
  const [sessions, setSessions]     = useState<Session[]>([]);
  const [credits, setCredits]       = useState<{ remaining: number; total: number } | null>(null);
  const [showShop, setShowShop]     = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const api = apiBase();

  const authedFetch = useCallback(async (url: string, opts?: RequestInit) => {
    const sess = await getCachedSession();
    return fetch(url, {
      ...opts,
      headers: { ...opts?.headers, Authorization: `Bearer ${sess?.access_token ?? ""}` },
    });
  }, []);

  // Load filters
  useEffect(() => {
    fetch(`${api}/market-ai/filters`)
      .then(r => r.json())
      .then((d: any) => {
        setAllProdutos(d.produtos ?? []);
        setPaises(d.paises ?? {});
      })
      .catch(() => {})
      .finally(() => { setFiltersLoading(false); setStep(0); });
  }, [api]);

  // Load credits
  useEffect(() => {
    authedFetch(`${api}/market-ai/credits`)
      .then(r => r.json())
      .then((d: any) => setCredits({ remaining: d.credits_remaining, total: d.credits_total }))
      .catch(() => {});
  }, [api, authedFetch]);

  // Load session list
  const loadSessions = useCallback(() => {
    authedFetch(`${api}/market-ai/sessions`)
      .then(r => r.json())
      .then((d: any) => setSessions(d.sessions ?? []))
      .catch(() => {});
  }, [api, authedFetch]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  // Scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Send message
  const sendMessage = useCallback(async (q: string) => {
    if (!q.trim() || sending) return;
    setSending(true);
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: q, suggestions: [] };
    setMessages(prev => [...prev, userMsg]);
    setQuestion("");

    try {
      const sess = await getCachedSession();
      const res  = await fetch(`${api}/market-ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sess?.access_token}` },
        body:    JSON.stringify({ session_id: sessionId, question: q, filtros }),
      });
      const data = await res.json() as {
        answer:            string;
        suggestions:       string[];
        session_id:        string;
        credits_remaining: number;
        credits_total:     number;
        error?:            string;
      };

      if (res.status === 402) { setShowShop(true); setMessages(p => p.filter(m => m.id !== userMsg.id)); return; }
      if (data.error) {
        setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: `⚠️ ${data.error}`, suggestions: [] }]);
        return;
      }

      setSessionId(data.session_id);
      setCredits({ remaining: data.credits_remaining, total: data.credits_total });
      if (data.credits_remaining <= 0) setShowShop(true);

      setMessages(p => [...p, {
        id:          Date.now().toString() + "_ai",
        role:        "assistant",
        content:     data.answer,
        suggestions: data.suggestions ?? parseSuggestions(data.answer),
      }]);
      loadSessions();
    } catch {
      setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: "⚠️ Erro ao conectar. Tente novamente.", suggestions: [] }]);
    } finally {
      setSending(false);
    }
  }, [sending, sessionId, filtros, api, loadSessions]);

  const loadSession = useCallback(async (id: string) => {
    try {
      const res  = await authedFetch(`${api}/market-ai/sessions/${id}`);
      const data = await res.json() as {
        session:  { filtros: Filtros };
        messages: Array<{ id: string; role: string; content: string; suggestions: string[] }>;
      };
      setFiltros(data.session.filtros);
      setMessages(data.messages.map((m: any) => ({
        id:          m.id,
        role:        m.role,
        content:     m.content,
        suggestions: m.role === "assistant" ? parseSuggestions(m.content) : [],
      })));
      setSessionId(id);
      setStep(-1);
    } catch { /* ignore */ }
  }, [api, authedFetch]);

  const resetWizard = () => {
    setStep(0);
    setFiltros({ produtos: [], pais: "", direcao: "", periodo: "3" });
    setMessages([]);
    setSessionId(null);
  };

  const startChat = () => setStep(-1);

  const canAdvance = () => {
    if (step === 0) return true;
    if (step === 1) return !!filtros.pais;
    if (step === 2) return !!filtros.direcao;
    if (step === 3) return !!filtros.periodo;
    return false;
  };

  const selectedPaisDirecoes = paises[filtros.pais] ?? ["importacao", "exportacao"];

  // ── Layout ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", height: "100vh", backgroundColor: BG, fontFamily: "inherit" }}>
      {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}

      {/* Left sidebar */}
      <div style={{ width: 300, flexShrink: 0, backgroundColor: NAVY, display: "flex", flexDirection: "column", borderRight: `1px solid rgba(255,255,255,0.07)` }}>
        {/* Logo */}
        <div style={{ padding: "20px 20px 14px", borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${GOLD}20`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 18 }}>🤖</span>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>IA de Mercado</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>Inteligência vinícola</div>
            </div>
          </div>
          {credits && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, padding: "8px 12px", backgroundColor: `${GOLD}12`, borderRadius: 10, border: `1px solid ${GOLD}25` }}>
              <span style={{ fontSize: 14 }}>⚡</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: GOLD }}>{credits.remaining}</span>
              <span style={{ fontSize: 12, color: "rgba(255,255,255,0.4)" }}>/ {credits.total} créditos IA</span>
              <button onClick={() => setShowShop(true)} style={{ marginLeft: "auto", fontSize: 11, color: GOLD, fontWeight: 700, background: "none", border: "none", cursor: "pointer", padding: 0 }}>
                + Comprar
              </button>
            </div>
          )}
        </div>

        {/* Wizard config */}
        <div style={{ padding: 16, borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 }}>
            Configuração
          </div>

          {/* País */}
          <div style={{ marginBottom: 10 }}>
            <label style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>País</label>
            <select
              value={filtros.pais}
              onChange={e => setFiltros(f => ({ ...f, pais: e.target.value, direcao: "" }))}
              style={{ width: "100%", backgroundColor: "rgba(255,255,255,0.06)", color: filtros.pais ? "#fff" : "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "8px 10px", fontSize: 13 }}
            >
              <option value="">Selecione o país</option>
              {Object.keys(paises).map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* Direção */}
          <div style={{ marginBottom: 10 }}>
            <label style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Direção</label>
            <select
              value={filtros.direcao}
              onChange={e => setFiltros(f => ({ ...f, direcao: e.target.value }))}
              style={{ width: "100%", backgroundColor: "rgba(255,255,255,0.06)", color: filtros.direcao ? "#fff" : "rgba(255,255,255,0.4)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "8px 10px", fontSize: 13 }}
            >
              <option value="">Selecione</option>
              {selectedPaisDirecoes.map(d => (
                <option key={d} value={d}>{d === "importacao" ? "Importação" : "Exportação"}</option>
              ))}
            </select>
          </div>

          {/* Período */}
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", display: "block", marginBottom: 4 }}>Período</label>
            <select
              value={filtros.periodo}
              onChange={e => setFiltros(f => ({ ...f, periodo: e.target.value }))}
              style={{ width: "100%", backgroundColor: "rgba(255,255,255,0.06)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "8px 10px", fontSize: 13 }}
            >
              {buildPeriodoOptions().map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          <button
            onClick={startChat}
            disabled={!filtros.pais || !filtros.direcao}
            style={{ width: "100%", padding: "10px 0", backgroundColor: (!filtros.pais || !filtros.direcao) ? `${GOLD}50` : GOLD, color: NAVY, fontWeight: 800, fontSize: 14, border: "none", borderRadius: 10, cursor: (!filtros.pais || !filtros.direcao) ? "not-allowed" : "pointer" }}
          >
            ⚡ Iniciar Análise
          </button>
          {step === -1 && (
            <button
              onClick={resetWizard}
              style={{ width: "100%", padding: "8px 0", marginTop: 8, backgroundColor: "transparent", color: "rgba(255,255,255,0.4)", fontWeight: 600, fontSize: 12, border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, cursor: "pointer" }}
            >
              Nova sessão
            </button>
          )}
        </div>

        {/* Session history */}
        <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,0.35)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10, padding: "0 4px" }}>
            Histórico
          </div>
          {sessions.length === 0
            ? <div style={{ fontSize: 12, color: "rgba(255,255,255,0.25)", padding: "12px 4px" }}>Nenhuma sessão ainda</div>
            : sessions.map(s => (
              <button
                key={s.id}
                onClick={() => loadSession(s.id)}
                style={{
                  display: "block", width: "100%", textAlign: "left",
                  padding: "10px 12px", marginBottom: 4, background: sessionId === s.id ? `${GOLD}12` : "transparent",
                  border: sessionId === s.id ? `1px solid ${GOLD}30` : "1px solid transparent",
                  borderRadius: 10, cursor: "pointer",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600, color: sessionId === s.id ? GOLD : "#fff", marginBottom: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {s.title}
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)" }}>{timeAgo(s.updated_at)}</div>
              </button>
            ))
          }
        </div>
      </div>

      {/* Main chat area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Chat header */}
        {step === -1 && (
          <div style={{ padding: "14px 24px", borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", justifyContent: "space-between", backgroundColor: CARD, flexShrink: 0 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>
                {filtros.pais} · {filtros.direcao === "importacao" ? "Importação" : "Exportação"}
              </div>
              {filtros.produtos.length > 0 && (
                <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{filtros.produtos.join(", ")}</div>
              )}
            </div>
            {credits && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}25`, borderRadius: 20 }}>
                <span style={{ fontSize: 14 }}>⚡</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: GOLD }}>{credits.remaining} créditos</span>
              </div>
            )}
          </div>
        )}

        {/* Messages */}
        <div style={{ flex: 1, overflowY: "auto", padding: step === -1 ? "24px" : "48px 24px", maxWidth: 820, width: "100%", margin: "0 auto", boxSizing: "border-box" }}>
          {step !== -1 && (
            <div style={{ textAlign: "center", paddingBottom: 32 }}>
              <div style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: `${GOLD}15`, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 32, marginBottom: 16 }}>
                🤖
              </div>
              <h2 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 900, color: NAVY }}>IA de Mercado</h2>
              <p style={{ margin: 0, color: MUTED, fontSize: 14 }}>Configure o painel ao lado e clique em "Iniciar Análise"</p>
            </div>
          )}

          {messages.length === 0 && step === -1 && (
            <div style={{ textAlign: "center", paddingBottom: 32 }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>💬</div>
              <p style={{ color: MUTED, fontSize: 14 }}>
                Pronto para analisar o mercado de vinhos de <strong>{filtros.pais}</strong>.
                <br />Digite sua pergunta abaixo.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 16 }}>
                {["Top marcas 2024", "Market share por país de origem", "Comparar 2023 vs 2024"].map(s => (
                  <button
                    key={s}
                    onClick={() => sendMessage(s)}
                    style={{ padding: "8px 16px", backgroundColor: `${GOLD}12`, border: `1px solid ${GOLD}30`, borderRadius: 20, fontSize: 13, color: GOLD, fontWeight: 600, cursor: "pointer" }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map(msg => (
            <div
              key={msg.id}
              style={{ display: "flex", gap: 12, marginBottom: 20, justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}
            >
              {msg.role === "assistant" && (
                <div style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0, marginTop: 2 }}>
                  🤖
                </div>
              )}
              <div style={{ maxWidth: "80%" }}>
                {msg.role === "user" ? (
                  <div style={{ backgroundColor: NAVY, color: "#fff", padding: "12px 16px", borderRadius: 16, fontSize: 14, lineHeight: 1.5 }}>
                    {msg.content}
                  </div>
                ) : (
                  <div style={{ backgroundColor: CARD, border: `1px solid ${BORDER}`, padding: "14px 18px", borderRadius: 16, boxShadow: "0 1px 4px rgba(0,0,0,0.05)" }}>
                    {renderMarkdown(msg.content)}
                    {msg.suggestions.length > 0 && (
                      <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {msg.suggestions.map((s, i) => (
                          <button
                            key={i}
                            onClick={() => sendMessage(s)}
                            style={{ padding: "6px 12px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}25`, borderRadius: 20, fontSize: 12, color: GOLD, fontWeight: 600, cursor: "pointer" }}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
              <div style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>🤖</div>
              <div style={{ backgroundColor: CARD, border: `1px solid ${BORDER}`, padding: "14px 18px", borderRadius: 16 }}>
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: GOLD, opacity: 0.4 + i * 0.2, animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                  ))}
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        {step === -1 && (
          <div style={{ padding: "14px 24px", borderTop: `1px solid ${BORDER}`, backgroundColor: CARD, flexShrink: 0 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-end", maxWidth: 820, margin: "0 auto" }}>
              <textarea
                value={question}
                onChange={e => setQuestion(e.target.value)}
                placeholder="Pergunte sobre market share, preços médios, rankings…"
                rows={2}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(question); } }}
                style={{
                  flex: 1, resize: "none", border: `1px solid ${BORDER}`, borderRadius: 12,
                  padding: "12px 14px", fontSize: 14, fontFamily: "inherit", lineHeight: 1.5,
                  outline: "none", backgroundColor: "#fafaf9",
                }}
              />
              <button
                onClick={() => sendMessage(question)}
                disabled={!question.trim() || sending}
                style={{
                  padding: "12px 20px", backgroundColor: (!question.trim() || sending) ? `${GOLD}60` : GOLD,
                  color: NAVY, fontWeight: 800, fontSize: 14, border: "none", borderRadius: 12,
                  cursor: (!question.trim() || sending) ? "not-allowed" : "pointer", flexShrink: 0,
                  height: 48,
                }}
              >
                {sending ? "…" : "Enviar"}
              </button>
            </div>
            <p style={{ margin: "6px 0 0", fontSize: 11, color: MUTED, maxWidth: 820, marginLeft: "auto", marginRight: "auto" }}>
              A IA responde com market share (%), rankings e preços médios — nunca volumes absolutos.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
