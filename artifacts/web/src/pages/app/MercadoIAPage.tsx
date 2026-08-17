import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCachedSession } from "@/lib/supabase";
import { CreditShopModal } from "@/components/CreditShopModal";

// ── Constants ──────────────────────────────────────────────────────────────────
const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BG     = "#f5f4f0";
const WHITE  = "#ffffff";
const BORDER = "#e5e2d9";
const MUTED  = "#8a8a7a";
const TEXT   = "#1a1a14";

// ── Static base-de-dados definitions ──────────────────────────────────────────
interface BaseOption {
  key:        string;
  code:       string;
  label:      string;
  description:string;
  isGlobe?:   boolean;
}

const BASES: BaseOption[] = [
  { key: "Brasil",          code: "BR", label: "Brasil",           description: "Informações de importação, exportação, preço retail e mercado brasileiro (Ideal.BI)" },
  { key: "Global",          code: "🌍", label: "Global",            description: "Comércio de vinhos de 62 países (Europa, Américas, Ásia)", isGlobe: true },
  { key: "Argentina",       code: "AR", label: "Argentina",         description: "Exportações argentinas de vinho" },
  { key: "Chile",           code: "CL", label: "Chile",             description: "Exportações chilenas de vinho" },
  { key: "Colômbia",        code: "CO", label: "Colômbia",          description: "Importações de vinho na Colômbia" },
  { key: "Equador",         code: "EC", label: "Equador",           description: "Importações de vinho no Equador" },
  { key: "México",          code: "MX", label: "México",            description: "Importações de vinho no México" },
  { key: "Panamá",          code: "PA", label: "Panamá",            description: "Importações de vinho no Panamá" },
  { key: "Peru",            code: "PE", label: "Peru",              description: "Importações de vinho no Peru" },
  { key: "Rep. Dominicana", code: "DO", label: "Rep. Dominicana",   description: "Importações de vinho na Rep. Dominicana" },
  { key: "Uruguai",         code: "UY", label: "Uruguai",           description: "Exportações uruguaias de vinho" },
];

interface DirOption { key: string; label: string; icon: string; }

function getDirections(base: string, apiDirecoes?: string[]): DirOption[] {
  if (base === "Brasil") {
    return [
      { key: "importacao", label: "Importação",   icon: "↓" },
      { key: "exportacao", label: "Exportação",   icon: "↑" },
      { key: "ideal360",   label: "Ideal 360°",   icon: "🎯" },
      { key: "retail",     label: "Preço Retail", icon: "🏷️" },
    ];
  }
  if (apiDirecoes) {
    return apiDirecoes.map(d =>
      d === "importacao"
        ? { key: "importacao", label: "Importação", icon: "↓" }
        : { key: "exportacao", label: "Exportação", icon: "↑" }
    );
  }
  return [
    { key: "importacao", label: "Importação", icon: "↓" },
    { key: "exportacao", label: "Exportação", icon: "↑" },
  ];
}

// ── Types ──────────────────────────────────────────────────────────────────────
interface Filtros { pais: string; direcao: string; periodo: string; produtos: string[]; }
interface ChatMessage { id: string; role: "user" | "assistant"; content: string; suggestions: string[]; }
interface Session { id: string; title: string; updated_at: string; filtros?: Filtros; }

// ── Helpers ────────────────────────────────────────────────────────────────────
const apiBase = () =>
  (import.meta.env.VITE_API_URL as string | undefined) ?? `${window.location.origin}/api`;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return "Agora";
  if (mins < 60) return `${mins}h`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `${days}d`;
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

function renderMarkdown(text: string): React.ReactNode {
  const lines  = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (!tableRows.length) return;
    nodes.push(
      <div key={`tbl-${nodes.length}`} style={{ overflowX: "auto", margin: "10px 0", borderRadius: 8, border: `1px solid ${BORDER}` }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
          <tbody>
            {tableRows.map((row, ri) => (
              <tr key={ri} style={{ borderBottom: ri < tableRows.length - 1 ? `1px solid ${BORDER}` : "none", backgroundColor: ri % 2 === 0 ? WHITE : "#fafaf7" }}>
                {row.map((cell, ci) => (
                  <td key={ci} style={{ padding: "8px 12px", color: ri === 0 ? NAVY : "#374151", fontWeight: ri === 0 ? 700 : 400 }}>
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
    } else { flushTable(); }

    if (!line.trim()) { nodes.push(<div key={i} style={{ height: 6 }} />); continue; }

    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    const rendered = parts.map((p, j) =>
      p.startsWith("**") && p.endsWith("**")
        ? <strong key={j} style={{ color: NAVY }}>{p.slice(2, -2)}</strong>
        : p
    );
    nodes.push(
      <p key={i} style={{ margin: "2px 0", color: "#374151", fontSize: 14, lineHeight: 1.65 }}>
        {rendered}
      </p>
    );
  }
  flushTable();
  return <div>{nodes}</div>;
}

// ── Step Indicator ─────────────────────────────────────────────────────────────
function StepBar({ step }: { step: number }) {
  const steps = ["País", "Direção", "Produto"];
  return (
    <div style={{ display: "flex", alignItems: "center", marginBottom: 32 }}>
      {steps.map((label, i) => {
        const done    = i < step;
        const active  = i === step;
        const future  = i > step;
        return (
          <React.Fragment key={i}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 18,
                backgroundColor: done ? GOLD : active ? NAVY : "#e5e2d9",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: active ? `0 0 0 3px ${GOLD}40` : "none",
                transition: "all 0.2s",
              }}>
                {done
                  ? <span style={{ fontSize: 16, color: WHITE }}>✓</span>
                  : <span style={{ fontSize: 14, fontWeight: 700, color: future ? MUTED : WHITE }}>{i + 1}</span>
                }
              </div>
              <span style={{ fontSize: 11, fontWeight: active ? 700 : 500, color: active ? NAVY : done ? GOLD : MUTED, whiteSpace: "nowrap" }}>
                {label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div style={{ flex: 1, height: 2, backgroundColor: done ? GOLD : "#e5e2d9", margin: "0 8px", marginBottom: 18, transition: "background 0.3s" }} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Base Card ──────────────────────────────────────────────────────────────────
function BaseCard({ base, selected, onClick }: { base: BaseOption; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex", alignItems: "flex-start", gap: 14,
        padding: "16px 20px", borderRadius: 12, textAlign: "left", cursor: "pointer",
        border: selected ? `2px solid ${GOLD}` : `1.5px solid ${BORDER}`,
        backgroundColor: selected ? `${GOLD}08` : WHITE,
        boxShadow: selected ? `0 2px 12px ${GOLD}20` : "0 1px 3px rgba(0,0,0,0.05)",
        transition: "all 0.15s", width: "100%",
      }}
      onMouseEnter={e => { if (!selected) { e.currentTarget.style.borderColor = `${GOLD}60`; e.currentTarget.style.backgroundColor = `${GOLD}04`; } }}
      onMouseLeave={e => { if (!selected) { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.backgroundColor = WHITE; } }}
    >
      <div style={{
        width: 44, height: 44, borderRadius: 10, flexShrink: 0,
        backgroundColor: selected ? `${GOLD}18` : "#f0ede6",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: base.isGlobe ? 22 : 14,
        fontWeight: 800, color: selected ? GOLD : NAVY,
        letterSpacing: -0.5,
      }}>
        {base.code}
      </div>
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: selected ? NAVY : TEXT, marginBottom: 3 }}>{base.label}</div>
        <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.5 }}>{base.description}</div>
      </div>
    </button>
  );
}

// ── Direction Button ───────────────────────────────────────────────────────────
function DirButton({ dir, selected, onClick }: { dir: DirOption; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "14px 22px", borderRadius: 10, cursor: "pointer",
        border: selected ? `2px solid ${GOLD}` : `1.5px solid ${BORDER}`,
        backgroundColor: selected ? `${GOLD}10` : WHITE,
        fontSize: 14, fontWeight: 600, color: selected ? NAVY : TEXT,
        transition: "all 0.15s",
      }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.borderColor = `${GOLD}60`; }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.borderColor = BORDER; }}
    >
      <span style={{ fontSize: 18 }}>{dir.icon}</span>
      {dir.label}
    </button>
  );
}

// ── Product Chip ───────────────────────────────────────────────────────────────
function ProdChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "10px 18px", borderRadius: 8, cursor: "pointer",
        border: selected ? `2px solid ${GOLD}` : `1.5px solid ${BORDER}`,
        backgroundColor: selected ? GOLD : WHITE,
        fontSize: 13, fontWeight: 700,
        color: selected ? WHITE : TEXT,
        transition: "all 0.15s",
      }}
    >
      {label}
    </button>
  );
}

// ── Nav Buttons (Back / Next) ──────────────────────────────────────────────────
function NavButtons({
  onBack, onNext, nextLabel = "Próximo →", disabled = false,
}: { onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean }) {
  return (
    <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
      {onBack && (
        <button
          onClick={onBack}
          style={{ padding: "12px 24px", borderRadius: 10, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, fontSize: 14, fontWeight: 600, color: TEXT, cursor: "pointer" }}
        >
          ← Voltar
        </button>
      )}
      <button
        onClick={onNext}
        disabled={disabled}
        style={{
          padding: "12px 28px", borderRadius: 10, border: "none",
          backgroundColor: disabled ? "#d4ccb5" : GOLD,
          color: disabled ? "#a09880" : WHITE,
          fontSize: 14, fontWeight: 700, cursor: disabled ? "not-allowed" : "pointer",
          transition: "opacity 0.15s",
        }}
      >
        {nextLabel}
      </button>
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export function MercadoIAPage() {
  const api = apiBase();

  // Wizard
  const [step, setStep]             = useState<number>(0); // 0=País 1=Direção 2=Produto -1=Chat
  const [selectedBase, setSelectedBase] = useState<BaseOption | null>(null);
  const [selectedDir, setSelectedDir]   = useState<string>("");
  const [selectedProds, setSelectedProds] = useState<string[]>(["Todos"]);
  const [allProdutos, setAllProdutos]   = useState<string[]>([]);
  const [apiDirecoes, setApiDirecoes]   = useState<Record<string, string[]>>({});

  // Chat
  const [filtros, setFiltros]         = useState<Filtros | null>(null);
  const [messages, setMessages]       = useState<ChatMessage[]>([]);
  const [question, setQuestion]       = useState("");
  const [sending, setSending]         = useState(false);
  const [sessionId, setSessionId]     = useState<string | null>(null);
  const [sessions, setSessions]       = useState<Session[]>([]);
  const [credits, setCredits]         = useState<{ remaining: number; total: number } | null>(null);
  const [showShop, setShowShop]       = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const authedFetch = useCallback(async (url: string, opts?: RequestInit) => {
    const sess = await getCachedSession();
    return fetch(url, { ...opts, headers: { ...opts?.headers, Authorization: `Bearer ${sess?.access_token ?? ""}` } });
  }, []);

  // Load filters from API
  useEffect(() => {
    authedFetch(`${api}/market-ai/filters`)
      .then(r => r.json())
      .then((d: any) => {
        setAllProdutos(d.produtos ?? []);
        setApiDirecoes(d.paises ?? {});
      })
      .catch(() => {});
  }, [api, authedFetch]);

  // Load credits
  useEffect(() => {
    authedFetch(`${api}/market-ai/credits`)
      .then(r => r.json())
      .then((d: any) => setCredits({ remaining: d.credits_remaining, total: d.credits_total }))
      .catch(() => {});
  }, [api, authedFetch]);

  // Load sessions
  const loadSessions = useCallback(() => {
    authedFetch(`${api}/market-ai/sessions`)
      .then(r => r.json())
      .then((d: any) => setSessions(d.sessions ?? []))
      .catch(() => {});
  }, [api, authedFetch]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Send message
  const sendMessage = useCallback(async (q: string) => {
    if (!q.trim() || sending || !filtros) return;
    setSending(true);
    const userMsg: ChatMessage = { id: Date.now().toString(), role: "user", content: q, suggestions: [] };
    setMessages(prev => [...prev, userMsg]);
    setQuestion("");

    try {
      const sess = await getCachedSession();
      const res  = await fetch(`${api}/market-ai/chat`, {
        method:  "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sess?.access_token}` },
        body:    JSON.stringify({ session_id: sessionId, question: q, filtros }),
      });
      const data = await res.json() as any;

      if (res.status === 402) { setShowShop(true); setMessages(p => p.filter(m => m.id !== userMsg.id)); return; }
      if (data.error) {
        setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: `⚠️ ${data.error}`, suggestions: [] }]);
        return;
      }
      setSessionId(data.session_id);
      setCredits({ remaining: data.credits_remaining, total: data.credits_total });
      setMessages(p => [...p, { id: Date.now().toString() + "_ai", role: "assistant", content: data.answer, suggestions: data.suggestions ?? parseSuggestions(data.answer) }]);
      loadSessions();
    } catch {
      setMessages(p => [...p, { id: Date.now().toString(), role: "assistant", content: "⚠️ Erro de conexão. Tente novamente.", suggestions: [] }]);
    } finally { setSending(false); }
  }, [sending, filtros, sessionId, api, loadSessions]);

  // Load a past session
  const loadSession = useCallback(async (s: Session) => {
    try {
      const res  = await authedFetch(`${api}/market-ai/sessions/${s.id}`);
      const data = await res.json() as any;
      const f    = data.session?.filtros as Filtros;
      setFiltros(f);
      setSessionId(s.id);
      setMessages((data.messages ?? []).map((m: any) => ({
        id:          m.id,
        role:        m.role,
        content:     m.content,
        suggestions: m.role === "assistant" ? parseSuggestions(m.content) : [],
      })));
      setStep(-1);
    } catch { /* ignore */ }
  }, [api, authedFetch]);

  // Reset to new query
  const resetWizard = () => {
    setStep(0);
    setSelectedBase(null);
    setSelectedDir("");
    setSelectedProds(["Todos"]);
    setFiltros(null);
    setMessages([]);
    setSessionId(null);
  };

  // Start chat after wizard
  const startChat = () => {
    if (!selectedBase) return;
    const prods = selectedProds.includes("Todos") ? [] : selectedProds;
    setFiltros({ pais: selectedBase.key, direcao: selectedDir, periodo: "3", produtos: prods });
    setStep(-1);
  };

  const dirs = selectedBase ? getDirections(selectedBase.key, apiDirecoes[selectedBase.key]) : [];
  const displayProds = ["Todos", ...allProdutos];

  // ── Left panel (session list) ─────────────────────────────────────────────
  const leftPanel = (
    <div style={{ width: 220, flexShrink: 0, borderRight: `1px solid ${BORDER}`, backgroundColor: WHITE, display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Header */}
      <div style={{ padding: "20px 16px 14px", borderBottom: `1px solid ${BORDER}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 20 }}>🧠</span>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>IA de Mercado</div>
            <div style={{ fontSize: 11, color: MUTED }}>Análise vinícola especializada</div>
          </div>
        </div>

        {/* Credits */}
        {credits && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 10px", backgroundColor: `${GOLD}10`, borderRadius: 8, border: `1px solid ${GOLD}30`, marginBottom: 12 }}>
            <span style={{ fontSize: 14 }}>⚡</span>
            <span style={{ fontSize: 13, fontWeight: 700, color: GOLD }}>{credits.remaining} / {credits.total} créditos IA</span>
            <button onClick={() => setShowShop(true)} style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, color: GOLD, background: "none", border: "none", cursor: "pointer" }}>
              Comprar
            </button>
          </div>
        )}

        {/* Nova consulta */}
        <button
          onClick={resetWizard}
          style={{ width: "100%", padding: "10px 0", backgroundColor: NAVY, color: WHITE, fontWeight: 700, fontSize: 13, border: "none", borderRadius: 8, cursor: "pointer" }}
        >
          + Nova consulta
        </button>
      </div>

      {/* Session history */}
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 10px" }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 1, padding: "0 6px 8px" }}>Histórico</div>
        {sessions.length === 0
          ? <div style={{ fontSize: 12, color: MUTED, padding: "6px" }}>Nenhuma sessão ainda</div>
          : sessions.map(s => (
            <button
              key={s.id}
              onClick={() => loadSession(s)}
              style={{
                display: "block", width: "100%", textAlign: "left",
                padding: "8px 8px", marginBottom: 2,
                background: sessionId === s.id ? `${GOLD}10` : "transparent",
                border: "none", borderRadius: 8, cursor: "pointer",
              }}
              onMouseEnter={e => { if (sessionId !== s.id) e.currentTarget.style.backgroundColor = BG; }}
              onMouseLeave={e => { if (sessionId !== s.id) e.currentTarget.style.backgroundColor = "transparent"; }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: sessionId === s.id ? GOLD : TEXT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 2 }}>
                {s.title}
              </div>
              <div style={{ fontSize: 11, color: MUTED }}>{timeAgo(s.updated_at)}</div>
            </button>
          ))
        }
      </div>
    </div>
  );

  // ── STEP 0 — País / Base de dados ─────────────────────────────────────────
  if (step === 0) {
    return (
      <div style={{ display: "flex", height: "100vh", backgroundColor: BG, overflow: "hidden" }}>
        {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}
        {leftPanel}
        <div style={{ flex: 1, overflowY: "auto", padding: "40px 48px" }}>
          <StepBar step={0} />
          <h2 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: "0 0 6px" }}>Escolha a base de dados</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: "0 0 28px" }}>Selecione a fonte de dados que você quer analisar</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 640 }}>
            {BASES.map(base => (
              <BaseCard
                key={base.key}
                base={base}
                selected={selectedBase?.key === base.key}
                onClick={() => setSelectedBase(base)}
              />
            ))}
          </div>
          <div style={{ marginTop: 32 }}>
            <button
              onClick={() => setStep(1)}
              disabled={!selectedBase}
              style={{
                padding: "12px 32px", borderRadius: 10, border: "none",
                backgroundColor: selectedBase ? GOLD : "#d4ccb5",
                color: selectedBase ? WHITE : "#a09880",
                fontSize: 14, fontWeight: 700, cursor: selectedBase ? "pointer" : "not-allowed",
              }}
            >
              Próximo →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── STEP 1 — Direção ──────────────────────────────────────────────────────
  if (step === 1) {
    return (
      <div style={{ display: "flex", height: "100vh", backgroundColor: BG, overflow: "hidden" }}>
        {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}
        {leftPanel}
        <div style={{ flex: 1, overflowY: "auto", padding: "40px 48px" }}>
          <StepBar step={1} />
          <h2 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: "0 0 6px" }}>Selecione a direção</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: "0 0 28px" }}>Fluxo comercial para {selectedBase?.label}</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {dirs.map(dir => (
              <DirButton key={dir.key} dir={dir} selected={selectedDir === dir.key} onClick={() => setSelectedDir(dir.key)} />
            ))}
          </div>
          <NavButtons
            onBack={() => setStep(0)}
            onNext={() => setStep(2)}
            disabled={!selectedDir}
          />
        </div>
      </div>
    );
  }

  // ── STEP 2 — Produto ──────────────────────────────────────────────────────
  if (step === 2) {
    const toggleProd = (p: string) => {
      if (p === "Todos") { setSelectedProds(["Todos"]); return; }
      setSelectedProds(prev => {
        const without = prev.filter(x => x !== "Todos" && x !== p);
        if (prev.includes(p)) return without.length ? without : ["Todos"];
        return [...without, p];
      });
    };

    return (
      <div style={{ display: "flex", height: "100vh", backgroundColor: BG, overflow: "hidden" }}>
        {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}
        {leftPanel}
        <div style={{ flex: 1, overflowY: "auto", padding: "40px 48px" }}>
          <StepBar step={2} />
          <h2 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: "0 0 6px" }}>Selecione o(s) produto(s)</h2>
          <p style={{ fontSize: 14, color: MUTED, margin: "0 0 28px" }}>Combine múltiplos tipos ou selecione "Todos" para não filtrar</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {displayProds.map(p => (
              <ProdChip key={p} label={p} selected={selectedProds.includes(p)} onClick={() => toggleProd(p)} />
            ))}
          </div>
          <NavButtons
            onBack={() => setStep(1)}
            onNext={startChat}
            nextLabel="Iniciar chat →"
          />
        </div>
      </div>
    );
  }

  // ── CHAT ──────────────────────────────────────────────────────────────────
  const direcaoLabel: Record<string, string> = {
    importacao: "Importação", exportacao: "Exportação",
    ideal360: "Ideal 360°", retail: "Preço Retail",
  };

  return (
    <div style={{ display: "flex", height: "100vh", backgroundColor: BG, overflow: "hidden" }}>
      {showShop && <CreditShopModal onClose={() => setShowShop(false)} />}
      {leftPanel}

      {/* Chat area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Chat header */}
        <div style={{ padding: "14px 28px", borderBottom: `1px solid ${BORDER}`, backgroundColor: WHITE, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>
              {filtros?.pais} · {direcaoLabel[filtros?.direcao ?? ""] ?? filtros?.direcao}
            </div>
            {filtros && filtros.produtos.length > 0 && (
              <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{filtros.produtos.join(", ")}</div>
            )}
          </div>
          {credits && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}28`, borderRadius: 20 }}>
              <span>⚡</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: GOLD }}>{credits.remaining} créditos</span>
            </div>
          )}
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: "auto", padding: "28px 32px" }}>
          {messages.length === 0 && (
            <div style={{ textAlign: "center", paddingTop: 60 }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>🧠</div>
              <p style={{ color: MUTED, fontSize: 14 }}>
                Pronto para analisar <strong>{filtros?.pais}</strong> · {direcaoLabel[filtros?.direcao ?? ""] ?? filtros?.direcao}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 16 }}>
                {["Top marcas 2024", "Market share por país de origem", "Comparar 2023 vs 2024"].map(s => (
                  <button key={s} onClick={() => sendMessage(s)} style={{ padding: "8px 16px", backgroundColor: `${GOLD}12`, border: `1px solid ${GOLD}30`, borderRadius: 20, fontSize: 13, color: GOLD, fontWeight: 600, cursor: "pointer" }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map(msg => (
            <div key={msg.id} style={{ display: "flex", gap: 12, marginBottom: 20, justifyContent: msg.role === "user" ? "flex-end" : "flex-start" }}>
              {msg.role === "assistant" && (
                <div style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0, marginTop: 2 }}>
                  🧠
                </div>
              )}
              <div style={{ maxWidth: "78%" }}>
                {msg.role === "user"
                  ? <div style={{ backgroundColor: NAVY, color: WHITE, padding: "12px 18px", borderRadius: "18px 18px 4px 18px", fontSize: 14, lineHeight: 1.5 }}>{msg.content}</div>
                  : <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, padding: "16px 20px", borderRadius: "4px 18px 18px 18px", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
                      {renderMarkdown(msg.content)}
                      {msg.suggestions.length > 0 && (
                        <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {msg.suggestions.map((s, i) => (
                            <button key={i} onClick={() => sendMessage(s)} style={{ padding: "6px 12px", backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}30`, borderRadius: 20, fontSize: 12, color: GOLD, fontWeight: 600, cursor: "pointer" }}>
                              {s}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                }
              </div>
            </div>
          ))}

          {sending && (
            <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
              <div style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: `${GOLD}15`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🧠</div>
              <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, padding: "14px 18px", borderRadius: "4px 18px 18px 18px" }}>
                <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: GOLD, opacity: 0.4 + i * 0.25 }} />
                  ))}
                </div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div style={{ padding: "14px 28px", borderTop: `1px solid ${BORDER}`, backgroundColor: WHITE, flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <textarea
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="Pergunte sobre market share, preços médios, rankings…"
              rows={2}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(question); } }}
              style={{ flex: 1, resize: "none", border: `1.5px solid ${BORDER}`, borderRadius: 10, padding: "11px 14px", fontSize: 14, fontFamily: "inherit", lineHeight: 1.5, outline: "none", backgroundColor: BG, transition: "border-color 0.15s" }}
              onFocus={e => { e.currentTarget.style.borderColor = GOLD; }}
              onBlur={e => { e.currentTarget.style.borderColor = BORDER; }}
            />
            <button
              onClick={() => sendMessage(question)}
              disabled={!question.trim() || sending}
              style={{ padding: "11px 22px", backgroundColor: (!question.trim() || sending) ? "#d4ccb5" : GOLD, color: (!question.trim() || sending) ? "#a09880" : WHITE, fontWeight: 700, fontSize: 14, border: "none", borderRadius: 10, cursor: (!question.trim() || sending) ? "not-allowed" : "pointer", height: 50, flexShrink: 0 }}
            >
              {sending ? "…" : "Enviar"}
            </button>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 11, color: MUTED }}>
            A IA responde com market share (%), rankings e preços médios — nunca volumes absolutos.
          </p>
        </div>
      </div>
    </div>
  );
}
