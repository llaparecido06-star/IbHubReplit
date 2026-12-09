import React, { useState, useEffect, useMemo, useCallback } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  Search, ShieldAlert, AlertTriangle, RefreshCw, Clock,
  Receipt, FileText, CheckCircle, Info, ChevronLeft, User as UserIcon, MessageSquare, AlertCircle, Activity, Save
} from "lucide-react";

// The API methods are assumed to be exported by the main agent in this file.
import {
  fetchMarketAiAudit,
  fetchMarketAiAuditSession,
  updateMarketAiAuditFinding,
  type MarketAiAuditCase,
  type MarketAiAdminMessage,
  type MarketAiAuditSessionDetail,
  type MarketAiAuditSnapshot,
} from "@/services/adminApi";

// --- Helpers ---
function formatTime(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { 
    day: '2-digit', month: '2-digit', year: 'numeric', 
    hour: '2-digit', minute: '2-digit' 
  });
}

function findMessages(index: number | undefined, messages: MarketAiAdminMessage[]) {
  if (index === undefined || index < 0 || index >= messages.length) {
    return { question: null, answer: null };
  }
  const target = messages[index];
  let question: MarketAiAdminMessage | null = null;
  let answer: MarketAiAdminMessage | null = null;
  
  if (target.role === 'user') {
    question = target;
    answer = messages[index + 1]?.role === 'assistant' ? messages[index + 1] : null;
  } else if (target.role === 'assistant') {
    answer = target;
    question = messages[index - 1]?.role === 'user' ? messages[index - 1] : null;
  }
  return { question, answer };
}

const AUDIT_LABELS: Record<string, string> = {
  explicit_entity_absent: "Entidade pedida não apareceu na resposta",
  explicit_year_ignored: "Período pedido não foi respeitado",
  specific_query_became_general: "Pergunta específica recebeu resposta genérica",
  error_mixed_with_data: "Resposta misturou erro com dados",
  duplicate_blocks: "Resposta contém blocos repetidos",
  repeated_corrections: "A conversa exigiu correções repetidas",
  charge_without_approved_receipt: "Cobrança sem comprovação vinculada",
};

function auditLabel(code: string) {
  return AUDIT_LABELS[code] ?? code;
}

const REVIEW_LABELS: Record<MarketAiAuditCase["review_status"], string> = {
  pending: "Pendente",
  confirmed: "Falha confirmada",
  false_positive: "Falso positivo",
  corrected: "Correção concluída",
};

function ReviewControls({ auditCase, onSaved }: {
  auditCase: MarketAiAuditCase;
  onSaved: () => Promise<void>;
}) {
  const [status, setStatus] = useState(auditCase.review_status);
  const [note, setNote] = useState(auditCase.review_note ?? "");
  const [creditAdjustment, setCreditAdjustment] = useState(
    auditCase.manual_credit_adjustment == null ? "" : String(auditCase.manual_credit_adjustment)
  );
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await updateMarketAiAuditFinding(auditCase.finding_id, {
        status,
        review_note: note.trim() || null,
        manual_credit_adjustment: creditAdjustment === "" ? null : Number(creditAdjustment),
      });
      await onSaved();
      setFeedback("Revisão salva.");
    } catch (error: any) {
      setFeedback(error.message || "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-5 rounded-xl border border-gray-200 bg-gray-50 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-gray-600">Decisão administrativa</p>
          {auditCase.reviewed_at && (
            <p className="mt-1 text-[10px] text-gray-400">Última revisão: {formatDate(auditCase.reviewed_at)}</p>
          )}
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
          status === "confirmed" ? "bg-red-100 text-red-700"
            : status === "false_positive" ? "bg-gray-200 text-gray-700"
              : status === "corrected" ? "bg-green-100 text-green-700"
                : "bg-amber-100 text-amber-700"
        }`}>
          {REVIEW_LABELS[status]}
        </span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[220px_1fr_180px]">
        <label className="text-xs font-bold text-gray-600">
          Status
          <select
            value={status}
            onChange={event => setStatus(event.target.value as MarketAiAuditCase["review_status"])}
            className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium"
          >
            {Object.entries(REVIEW_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-bold text-gray-600">
          Observação
          <textarea
            value={note}
            onChange={event => setNote(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Explique o que foi verificado e a decisão tomada."
            className="mt-1.5 w-full resize-y rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-bold text-gray-600">
          Créditos ajustados
          <input
            type="number"
            min={0}
            step={1}
            value={creditAdjustment}
            onChange={event => setCreditAdjustment(event.target.value)}
            placeholder="Somente registro"
            className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-normal"
          />
          <span className="mt-1 block text-[9px] font-normal leading-tight text-gray-400">Não altera o saldo.</span>
        </label>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className={`text-xs ${feedback?.includes("salva") ? "text-green-700" : "text-red-600"}`}>{feedback}</p>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-[#0d1b2a] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Salvando..." : "Salvar revisão"}
        </button>
      </div>
    </div>
  );
}

function StatCard({ title, value, icon, color = 'navy' }: { title: string, value: number, icon: React.ReactNode, color?: 'navy'|'wine'|'gold' }) {
  const isDark = color !== 'navy';
  const colorClasses = {
    navy: "bg-white border-[#e8eaed]",
    wine: "bg-[#722f37] border-[#722f37]",
    gold: "bg-[#c9a84c] border-[#c9a84c]"
  };
  
  return (
    <div className={`p-4 rounded-xl border shadow-sm flex items-center justify-between transition-transform hover:-translate-y-0.5 ${colorClasses[color]}`}>
      <div>
        <div className={`text-xs font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-white/80' : 'text-[#8a93a2]'}`}>{title}</div>
        <div className={`text-2xl font-black ${isDark ? 'text-white' : 'text-[#0d1b2a]'}`}>{value}</div>
      </div>
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isDark ? 'bg-white/20 text-white' : 'bg-gray-50 text-[#8a93a2]'}`}>
        {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "w-5 h-5" })}
      </div>
    </div>
  );
}

// --- Main Page Component ---
export default function AdminMarketAiAudit() {
  const [hours, setHours] = useState(12);
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<MarketAiAuditSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<MarketAiAuditSessionDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [codeFilter, setCodeFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");

  const loadData = useCallback(async (refresh = false, requestedHours = hours) => {
    if (refresh) setIsRefreshing(true);
    else setLoading(true);
    setError(null);
    
    try {
      const res = await fetchMarketAiAudit({ hours: requestedHours, refresh });
      setSnapshot(res);
    } catch (err: any) {
      setError(err.message || "Erro ao carregar auditoria.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [hours]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleSelectSession = useCallback(async (id: string) => {
    setSelectedSessionId(id);
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    
    try {
      const res = await fetchMarketAiAuditSession(id);
      setDetail(res);
    } catch (err: any) {
      setDetailError(err.message || "Erro ao carregar detalhes da sessão.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const filteredSessions = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.sessions.filter(s => {
      if (search) {
        const q = search.toLowerCase();
        const matchTitle = s.title?.toLowerCase().includes(q);
        const matchId = s.session_id.toLowerCase().includes(q);
        const matchUser = s.user_id.toLowerCase().includes(q) || s.user_name?.toLowerCase().includes(q);
        if (!matchTitle && !matchId && !matchUser) return false;
      }
      
      if (severityFilter !== "all") {
        if (!s.cases.some(c => c.severity === severityFilter)) return false;
      }
      
      if (codeFilter !== "all") {
        if (!s.cases.some(c => c.code === codeFilter)) return false;
      }

      if (reviewFilter !== "all") {
        if (!s.cases.some(c => c.review_status === reviewFilter)) return false;
      }
      
      return true;
    });
  }, [snapshot, search, severityFilter, codeFilter, reviewFilter]);

  return (
    <AdminShell>
      <div className="flex min-h-[calc(100dvh-52px)] flex-col bg-[#f2f3f5] lg:min-h-screen">
        
        {/* Top Header */}
        <header className="px-4 py-4 md:px-6 md:py-5 border-b border-[#e8eaed] bg-white shrink-0 shadow-sm z-10 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl md:text-2xl font-black text-[#0d1b2a] flex items-center gap-2">
                <ShieldAlert className="w-6 h-6 text-[#722f37]" />
                Auditoria IA de Mercado
              </h1>
              <p className="text-sm text-[#8a93a2] mt-1">
                Inspeção de segurança, precisão e cobranças das conversas.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <select 
                value={hours}
                 onChange={(e) => {
                   const nextHours = Number(e.target.value);
                   setHours(nextHours);
                   void loadData(true, nextHours);
                 }}
                data-testid="select-hours"
                className="text-sm border border-[#e8eaed] rounded-lg px-3 py-2 bg-gray-50 text-[#0d1b2a] focus:ring-2 focus:ring-[#c9a84c] focus:outline-none font-medium cursor-pointer"
              >
                <option value={6}>Últimas 6h</option>
                <option value={12}>Últimas 12h</option>
                <option value={24}>Últimas 24h</option>
                <option value={72}>Últimos 3 dias</option>
              </select>
              <button 
                onClick={() => loadData(true)}
                disabled={isRefreshing || loading}
                data-testid="btn-refresh"
                className="flex items-center gap-2 px-4 py-2 bg-[#0d1b2a] text-white rounded-lg text-sm font-bold hover:bg-[#1a2e45] transition-colors disabled:opacity-70"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="hidden md:inline">Atualizar</span>
              </button>
            </div>
          </div>
          
          {snapshot && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
                <StatCard title="Sessões Analisadas" value={snapshot.sessions_scanned} icon={<Activity />} color="navy" />
                <StatCard title="Sessões Sinalizadas" value={snapshot.sessions_flagged} icon={<Search />} color="navy" />
                <StatCard title="Casos Críticos" value={snapshot.critical_cases} icon={<ShieldAlert />} color="wine" />
                <StatCard title="Avisos" value={snapshot.warning_cases} icon={<AlertTriangle />} color="gold" />
              </div>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-amber-700">Pendentes</p>
                  <p className="text-xl font-black text-amber-900">{snapshot.review_counts?.pending ?? 0}</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-red-700">Confirmadas</p>
                  <p className="text-xl font-black text-red-900">{snapshot.review_counts?.confirmed ?? 0}</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-gray-600">Falsos positivos</p>
                  <p className="text-xl font-black text-gray-800">{snapshot.review_counts?.false_positive ?? 0}</p>
                </div>
                <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-green-700">Corrigidas</p>
                  <p className="text-xl font-black text-green-900">{snapshot.review_counts?.corrected ?? 0}</p>
                </div>
              </div>
            </div>
          )}
          <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-blue-950">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
            <div>
              <p className="text-sm font-bold">A detecção é automática; a decisão é manual.</p>
              <p className="mt-0.5 text-xs leading-relaxed text-blue-800">
                A API revisa as conversas a cada hora. Esta tela sinaliza suspeitas, mas não confirma erro, não estorna créditos e não altera respostas automaticamente.
              </p>
            </div>
          </div>
        </header>

        {error ? (
           <div className="m-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-3">
             <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
             <div>
               <h3 className="font-bold text-sm">Falha ao carregar auditoria</h3>
               <p className="text-xs mt-1 text-red-600">{error}</p>
               <button onClick={() => loadData(false)} className="mt-3 text-xs font-bold underline">Tentar novamente</button>
             </div>
           </div>
        ) : loading && !snapshot ? (
           <div className="flex-1 flex items-center justify-center">
             <RefreshCw className="w-8 h-8 animate-spin text-[#c9a84c]" />
           </div>
        ) : (
            <div className="relative flex h-[720px] min-h-[620px] flex-none md:h-[calc(100dvh-280px)] md:min-h-[620px] xl:min-h-[680px]">
             
             {/* Left Panel - Session List */}
              <div className={`absolute inset-0 z-10 flex w-full flex-col border-r border-[#e8eaed] bg-white transition-transform duration-300 md:static md:w-[360px] lg:w-[400px] xl:w-[420px] ${selectedSessionId ? '-translate-x-full md:translate-x-0' : 'translate-x-0'}`}>
               
               {/* Filters */}
               <div className="p-4 border-b border-[#e8eaed] bg-gray-50 space-y-3 shrink-0">
                 <div className="relative">
                   <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                   <input aria-label="Buscar por nome, ID ou pergunta..." 
                     type="text"
                      placeholder="Buscar por nome, ID ou pergunta..."
                     value={search}
                     onChange={(e) => setSearch(e.target.value)}
                     data-testid="input-search"
                     className="w-full pl-9 pr-3 py-2 text-sm border border-[#e8eaed] rounded-lg focus:outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c]"
                   />
                 </div>
                  <div className="flex flex-wrap gap-2">
                   <select 
                     value={severityFilter} 
                     onChange={(e) => setSeverityFilter(e.target.value)}
                     data-testid="select-severity"
                     className="flex-1 text-xs border border-[#e8eaed] rounded-lg px-2 py-2 bg-white text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#c9a84c] font-medium"
                   >
                     <option value="all">Todas Gravidades</option>
                     <option value="critical">Críticos</option>
                     <option value="warning">Avisos</option>
                     <option value="info">Info</option>
                   </select>
                   <select 
                     value={codeFilter} 
                     onChange={(e) => setCodeFilter(e.target.value)}
                     data-testid="select-code"
                     className="flex-1 text-xs border border-[#e8eaed] rounded-lg px-2 py-2 bg-white text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#c9a84c] font-medium truncate"
                   >
                     <option value="all">Todos Códigos</option>
                     {snapshot && Object.entries(snapshot.by_code).map(([code, count]) => (
                       <option key={code} value={code}>{code} ({count ?? 0})</option>
                     ))}
                   </select>
                    <select
                      value={reviewFilter}
                      onChange={(e) => setReviewFilter(e.target.value)}
                      className="min-w-[140px] flex-1 rounded-lg border border-[#e8eaed] bg-white px-2 py-2 text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#c9a84c]"
                    >
                      <option value="all">Todas revisões</option>
                      <option value="pending">Pendentes</option>
                      <option value="confirmed">Confirmadas</option>
                      <option value="false_positive">Falsos positivos</option>
                      <option value="corrected">Corrigidas</option>
                    </select>
                 </div>
               </div>

               {/* List */}
                <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 pb-8">
                 {filteredSessions.length === 0 ? (
                   <div className="p-8 text-center text-gray-400 text-sm">
                     Nenhuma sessão encontrada com os filtros atuais.
                   </div>
                 ) : (
                   filteredSessions.map(session => (
                     <button
                       key={session.session_id}
                       onClick={() => handleSelectSession(session.session_id)}
                       data-testid={`list-item-session-${session.session_id}`}
                       className={`w-full text-left p-3.5 rounded-xl border transition-all ${selectedSessionId === session.session_id ? 'bg-[#c9a84c]/10 border-[#c9a84c]/30 shadow-sm' : 'bg-white border-gray-100 hover:border-gray-300 hover:bg-gray-50'}`}
                     >
                       <div className="flex justify-between items-start mb-1.5 gap-2">
                         <h4 className="font-bold text-[#0d1b2a] text-sm truncate flex-1 leading-tight">{session.title || "Sessão sem título"}</h4>
                         <span className="text-[10px] text-gray-400 whitespace-nowrap pt-0.5">{formatTime(session.updated_at)}</span>
                       </div>
                        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-gray-600" title={session.user_id}>
                          <UserIcon className="h-3.5 w-3.5 text-gray-400" />
                          <span className="truncate">{session.user_name || "Usuário sem nome"}</span>
                        </div>
                       <div className="flex flex-wrap gap-1.5">
                         {session.cases.slice(0, 3).map((c, i) => (
                           <span key={i} className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md flex items-center gap-1 ${c.severity === 'critical' ? 'bg-[#722f37]/10 text-[#722f37]' : c.severity === 'warning' ? 'bg-[#c9a84c]/15 text-[#a68630]' : 'bg-gray-100 text-gray-600'}`}>
                             {c.severity === 'critical' && <ShieldAlert className="w-3 h-3" />}
                             {c.severity === 'warning' && <AlertTriangle className="w-3 h-3" />}
                              {auditLabel(c.code)}
                           </span>
                         ))}
                         {session.cases.length > 3 && (
                           <span className="text-[10px] font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded-md">+{session.cases.length - 3}</span>
                         )}
                       </div>
                     </button>
                   ))
                 )}
               </div>
             </div>

             {/* Right Panel - Session Detail */}
              <div className={`absolute inset-0 z-20 flex min-w-0 flex-1 flex-col bg-[#f8f9fa] transition-transform duration-300 md:static ${!selectedSessionId ? 'translate-x-full md:flex md:translate-x-0' : 'translate-x-0'}`} data-testid="detail-pane">
                {!selectedSessionId ? (
                  <div className="hidden md:flex flex-1 items-center justify-center text-gray-400 flex-col">
                    <FileText className="w-12 h-12 mb-4 text-gray-300" />
                    <p className="text-sm font-medium">Selecione uma sessão ao lado para inspecionar</p>
                  </div>
                ) : detailLoading ? (
                  <div className="flex-1 flex items-center justify-center">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#c9a84c]" />
                  </div>
                ) : detailError ? (
                  <div className="p-6">
                    <div className="p-5 bg-red-50 text-red-700 border border-red-200 rounded-xl shadow-sm">
                      <h3 className="font-bold text-sm mb-1">Erro ao carregar detalhes</h3>
                      <p className="text-xs text-red-600">{detailError}</p>
                      <div className="mt-4 flex gap-4">
                        <button onClick={() => handleSelectSession(selectedSessionId)} className="text-xs font-bold underline hover:text-red-900">Tentar novamente</button>
                        <button onClick={() => setSelectedSessionId(null)} className="text-xs font-bold underline md:hidden">Voltar para lista</button>
                      </div>
                    </div>
                  </div>
                ) : detail ? (
                   <div className="flex h-full min-h-0 flex-col">
                    
                    {/* Detail Header */}
                     <div className="z-10 flex shrink-0 items-center gap-3 border-b border-[#e8eaed] bg-white p-4 shadow-sm lg:px-6 lg:py-5">
                      <button 
                        onClick={() => setSelectedSessionId(null)}
                        data-testid="btn-back"
                        className="md:hidden p-2 -ml-2 text-gray-500 hover:text-[#0d1b2a] rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        <ChevronLeft className="w-6 h-6" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <h2 className="text-lg lg:text-xl font-black text-[#0d1b2a] truncate">{detail.session.title || "Sessão sem título"}</h2>
                         <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                           <span className="flex items-center gap-1 font-bold text-gray-700">
                             <UserIcon className="h-3.5 w-3.5" />
                             {detail.session.user_name}
                           </span>
                           {detail.session.user_email && <span>{detail.session.user_email}</span>}
                          <span className="hidden sm:inline">•</span>
                          <span className="hidden sm:inline">Atualizado: {formatDate(detail.session.updated_at)}</span>
                        </div>
                      </div>
                    </div>
                    
                    {/* Detail Content */}
                     <div className="flex-1 space-y-8 overflow-y-auto overscroll-contain p-4 pb-12 lg:p-6 lg:pb-16">
                      
                       {/* Full conversation */}
                       <section>
                         <h3 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-400">
                           <MessageSquare className="h-4 w-4" />
                           Histórico completo ({detail.messages.filter(message => message.role !== "system").length} mensagens)
                         </h3>
                          <div className="space-y-4 rounded-2xl border border-[#e1e5ea] bg-white p-4 shadow-sm lg:p-6">
                           {detail.messages.filter(message => message.role !== "system").length === 0 ? (
                             <p className="py-4 text-center text-sm text-gray-500">Nenhuma mensagem registrada nesta conversa.</p>
                           ) : detail.messages.filter(message => message.role !== "system").map((message) => (
                              <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                                <div className={`max-w-[96%] rounded-2xl border px-4 py-3.5 shadow-sm sm:max-w-[88%] lg:px-5 lg:py-4 ${
                                 message.role === "user"
                                    ? "border-[#d8bc6b] bg-[#fff9e9]"
                                    : "border-[#cbdcf0] bg-[#f3f8ff]"
                               }`}>
                                  <div className="mb-2 flex items-center justify-between gap-4 text-[10px] font-bold uppercase tracking-wide">
                                    <span className={`rounded-full px-2 py-1 ${message.role === "user" ? "bg-[#c9a84c]/15 text-[#72591c]" : "bg-blue-100 text-blue-800"}`}>
                                     {message.role === "user" ? detail.session.user_name : "IA de Mercado"}
                                   </span>
                                   <span className="font-normal normal-case text-gray-400">{formatDate(message.created_at)}</span>
                                 </div>
                                  <p className="whitespace-pre-wrap break-words text-[15px] leading-7 text-[#233142]">{message.content}</p>
                               </div>
                             </div>
                           ))}
                         </div>
                       </section>

                       <hr className="border-[#e8eaed]" />

                       {/* Flagged Cases */}
                      <section>
                        <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4" />
                           Casos Sinalizados ({detail.audit?.cases.length ?? 0})
                        </h3>
                        <div className="space-y-4">
                           {!detail.audit || detail.audit.cases.length === 0 ? (
                            <div className="p-6 bg-white border border-gray-200 rounded-xl text-sm text-gray-500 text-center shadow-sm">
                              Nenhum caso sinalizado nesta sessão.
                            </div>
                           ) : detail.audit.cases.map((c, i) => {
                             const { question, answer } = findMessages(c.message_index, detail.messages);
                             return (
                               <div key={i} data-testid={`case-item-${i}`} className={`border rounded-xl overflow-hidden bg-white shadow-sm ${c.severity === 'critical' ? 'border-[#722f37]/30' : c.severity === 'warning' ? 'border-[#c9a84c]/40' : 'border-gray-200'}`}>
                                 <div className={`px-4 py-3 border-b flex justify-between items-center ${c.severity === 'critical' ? 'bg-[#722f37]/5 border-[#722f37]/20' : c.severity === 'warning' ? 'bg-[#c9a84c]/5 border-[#c9a84c]/20' : 'bg-gray-50 border-gray-200'}`}>
                                   <div className="flex items-center gap-2">
                                     {c.severity === 'critical' ? <ShieldAlert className="w-4 h-4 text-[#722f37]" /> : <AlertTriangle className="w-4 h-4 text-[#c9a84c]" />}
                                      <div>
                                        <span className={`block font-black text-sm ${c.severity === 'critical' ? 'text-[#722f37]' : c.severity === 'warning' ? 'text-[#a68630]' : 'text-gray-700'}`}>{auditLabel(c.code)}</span>
                                        <span className="mt-0.5 block font-mono text-[9px] uppercase text-gray-400">{c.code}</span>
                                      </div>
                                   </div>
                                   <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${c.severity === 'critical' ? 'bg-[#722f37] text-white' : c.severity === 'warning' ? 'bg-[#c9a84c] text-white' : 'bg-gray-200 text-gray-600'}`}>
                                     {c.severity}
                                   </span>
                                 </div>
                                 <div className="p-4 lg:p-5">
                                   <p className="text-sm font-medium text-gray-800 mb-5 leading-relaxed">{c.detail}</p>
                                   
                                   {(question || answer) && (
                                     <div className="bg-[#f8f9fa] rounded-xl p-4 border border-[#e8eaed] space-y-4">
                                       {question && (
                                         <div>
                                           <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wide mb-1.5 ml-1 flex items-center gap-1.5">
                                             <UserIcon className="w-3 h-3"/> Pergunta do Usuário
                                           </div>
                                            <div className="whitespace-pre-wrap break-words rounded-xl border border-amber-200 bg-white p-4 text-sm leading-7 text-gray-900 shadow-sm">
                                             {question.content}
                                           </div>
                                         </div>
                                       )}
                                       {answer && (
                                         <div>
                                           <div className="text-[10px] font-bold text-blue-600 uppercase tracking-wide mb-1.5 ml-1 flex items-center gap-1.5">
                                             <MessageSquare className="w-3 h-3"/> Resposta da IA
                                           </div>
                                            <div className="whitespace-pre-wrap break-words rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm leading-7 text-gray-900 shadow-sm">
                                             {answer.content}
                                           </div>
                                         </div>
                                       )}
                                    {c.finding_id ? (
                                      <ReviewControls
                                        auditCase={c}
                                        onSaved={async () => {
                                          await loadData(true);
                                          await handleSelectSession(detail.session.id);
                                        }}
                                      />
                                    ) : (
                                      <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
                                        O registro persistente desta ocorrência será habilitado após a migração da auditoria.
                                      </div>
                                    )}
                                     </div>
                                   )}
                                 </div>
                               </div>
                             );
                          })}
                        </div>
                      </section>
                      
                      <hr className="border-[#e8eaed]" />
                      
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                        {/* Receipts */}
                        <section>
                          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                            <Receipt className="w-4 h-4" />
                            Recibos & Cobranças ({detail.receipts.length})
                          </h3>
                          <div className="bg-white border border-[#e8eaed] rounded-xl overflow-hidden shadow-sm">
                            {detail.receipts.length === 0 ? (
                              <div className="p-6 text-center text-sm text-gray-500">Sem recibos processados.</div>
                            ) : (
                              <div className="divide-y divide-[#e8eaed]">
                                 {detail.receipts.map((r, index) => (
                                   <div key={`${r.created_at ?? "sem-data"}-${index}`} data-testid={`receipt-item-${index}`} className="p-4 lg:p-5 hover:bg-gray-50/50 transition-colors">
                                    <div className="flex justify-between items-start mb-2 gap-4">
                                       <div className="font-bold text-[#0d1b2a] text-sm leading-tight">{r.question || "Pergunta não registrada"}</div>
                                       <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${r.charged ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-gray-100 text-gray-600 border border-gray-200'}`}>
                                         {r.charged ? "Cobrado" : "Não cobrado"}
                                      </span>
                                    </div>
                                     <div className="flex flex-wrap gap-2 mb-3">
                                       <span className={`text-[10px] font-bold px-2 py-1 rounded-md ${r.pre_ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                                         Pré-consulta: {r.pre_ok ? "aprovada" : "reprovada"}
                                       </span>
                                       <span className={`text-[10px] font-bold px-2 py-1 rounded-md ${r.post_ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
                                         Pós-consulta: {r.post_ok ? "aprovada" : "reprovada"}
                                       </span>
                                     </div>
                                     {r.reasons.length > 0 && (
                                       <ul className="text-xs text-gray-600 mb-3 leading-relaxed list-disc pl-4">
                                         {r.reasons.map((reason, reasonIndex) => (
                                           <li key={reasonIndex}>{reason}</li>
                                         ))}
                                       </ul>
                                     )}
                                    <div className="text-[10px] text-gray-400 text-right font-mono">
                                       {r.created_at ? formatDate(r.created_at) : "Data não registrada"}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </section>
                        
                        {/* Correction */}
                        <section>
                          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-4 flex items-center gap-2">
                            <CheckCircle className="w-4 h-4" />
                             Revisão e correção
                          </h3>
                          {detail.correction ? (
                            <div className="bg-white border border-[#e8eaed] rounded-xl overflow-hidden shadow-sm p-5">
                              {detail.correction.status === 'not_available' ? (
                                <div className="flex items-start gap-3 text-gray-700 bg-gray-50 p-4 rounded-lg border border-gray-200">
                                  <Info className="w-5 h-5 text-gray-400 shrink-0 mt-0.5" />
                                  <div>
                                     <div className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">Aguardando análise manual</div>
                                     <p className="text-sm leading-relaxed">
                                       O sistema encontrou uma suspeita, mas não tomou nenhuma ação. Revise o histórico e os recibos antes de confirmar uma falha ou ajustar créditos.
                                     </p>
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-green-700 mb-2 flex items-center gap-1.5">
                                    <CheckCircle className="w-3.5 h-3.5"/> Resposta Corrigida Autorizada
                                  </div>
                                  <div className="text-sm text-gray-900 whitespace-pre-wrap bg-green-50/50 p-4 rounded-lg border border-green-100 leading-relaxed shadow-sm">
                                    {detail.correction.answer}
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="bg-white border border-[#e8eaed] rounded-xl p-6 text-center text-sm text-gray-500 shadow-sm">
                              Nenhuma correção processada pelo servidor.
                            </div>
                          )}
                        </section>
                      </div>
                      
                    </div>
                  </div>
                ) : null}
             </div>
           </div>
        )}
      </div>
    </AdminShell>
  );
}
