import React, { useState, useEffect, useCallback, useMemo } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EventReferralsTab } from "./EventReferralsTab";
import { eventRegistrationOrigin } from "@/lib/eventRegistrationOrigin";
import {
  Users, CheckCircle2, Clock, Mail, Search, RefreshCw, 
  Download, CloudCog, AlertCircle, Building2, User, FileText, Smartphone
} from "lucide-react";
import {
  fetchEventRegistrations,
  syncEventRegistrationsToBrevo,
  type EventRegistration,
  type EventRegistrationsSummary
} from "@/services/adminApi";

// EVENT CONFIG
const EVENT_SLUG = "ibhub-lancamento-outubro-2026";
const EVENT_DATE_LABEL = "01 Outubro 2026";

function formatDateTime(isoStr: string | null) {
  if (!isoStr) return "-";
  return new Date(isoStr).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function RegistrationOrigin({ registration }: { registration: EventRegistration }) {
  const origin = eventRegistrationOrigin(registration);
  return (
    <div className="text-sm" title={origin.detail}>
      <div className={origin.status === "recorded" ? "font-medium text-[#0d1b2a]" : "text-gray-500"}>
        {origin.label}
      </div>
      {origin.code
        ? <div className="text-xs font-mono text-gray-500 mt-1">Link: {origin.code}</div>
        : <div className="text-xs text-gray-500 mt-1 max-w-[240px]">{origin.detail}</div>}
    </div>
  );
}

function StatCard({ title, value, icon, color = 'navy' }: { title: string, value: number | string, icon: React.ReactNode, color?: 'navy'|'wine'|'gold'|'gray' }) {
  const isDark = color === 'navy' || color === 'wine';
  const colorClasses = {
    navy: "bg-white border-[#e8eaed] text-[#0d1b2a]",
    wine: "bg-[#722f37] border-[#722f37] text-white",
    gold: "bg-[#c9a84c] border-[#c9a84c] text-white",
    gray: "bg-gray-50 border-gray-200 text-gray-700"
  };
  
  return (
    <div className={`p-4 rounded-xl border shadow-sm flex items-center justify-between transition-transform hover:-translate-y-0.5 ${colorClasses[color]}`}>
      <div>
        <div className={`text-xs font-bold uppercase tracking-wider mb-1 ${isDark ? 'text-gray-500' : (color === 'gold' ? 'text-white/90' : 'text-gray-500')}`}>
          {title}
        </div>
        <div className="text-2xl font-black">{value}</div>
      </div>
      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${isDark ? 'bg-gray-100 text-[#0d1b2a]' : 'bg-white/20 text-current'}`}>
        {React.cloneElement(icon as React.ReactElement<{ className?: string }>, { className: "w-5 h-5" })}
      </div>
    </div>
  );
}

export default function AdminEventRegistrations() {
  const [activeTab, setActiveTab] = useState("registrations");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [summary, setSummary] = useState<EventRegistrationsSummary>({ total: 0, brevoSynced: 0, confirmationsSent: 0 });

  // Filters
  const [searchDraft, setSearchDraft] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [syncStatus, setSyncStatus] = useState<"all" | "synced" | "pending">("all");

  const loadData = useCallback(async (isRefresh = false, q = searchQuery, status = syncStatus) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetchEventRegistrations(EVENT_SLUG, q, status);
      setRegistrations(res.registrations);
      setSummary(res.summary);
    } catch (err: any) {
      setError(err.message || "Erro ao carregar inscrições.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQuery, syncStatus]);

  // Debounce search
  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchDraft !== searchQuery) {
        setSearchQuery(searchDraft);
      }
    }, 500);
    return () => clearTimeout(handler);
  }, [searchDraft, searchQuery]);

  // Fetch when filters change
  useEffect(() => {
    loadData(false, searchQuery, syncStatus);
  }, [searchQuery, syncStatus, loadData]);

  const handleSyncBrevo = async () => {
    if (!window.confirm("Deseja sincronizar as inscrições pendentes com o Brevo agora?")) {
      return;
    }
    setSyncing(true);
    try {
      const res = await syncEventRegistrationsToBrevo(EVENT_SLUG);
      if (res.success) {
        alert(`Sincronização concluída!\n\nEnviados com sucesso: ${res.synced}\nFalhas: ${res.failed}`);
      } else {
        alert(`Sincronização parcial.\n\nEnviados: ${res.synced}\nFalhas: ${res.failed}\n${res.error ?? ""}`);
      }
      await loadData(true);
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCSV = () => {
    if (registrations.length === 0) {
      alert("Nenhum dado para exportar.");
      return;
    }

    const headers = ["ID", "Nome", "Email", "WhatsApp", "Empresa", "Data de Inscrição", "Sincronizado Brevo", "Email Confirmação", "Origem / Representante", "Código do link", "Informação da origem"];
    const rows = registrations.map(r => [
      r.id,
      r.name,
      r.email,
      r.whatsapp || "",
      r.company || "",
      r.created_at,
      r.brevo_synced_at || "",
      r.confirmation_email_sent_at || "",
      eventRegistrationOrigin(r).label,
      eventRegistrationOrigin(r).code || "",
      eventRegistrationOrigin(r).detail
    ]);

    const escapeCSV = (str: string) => {
      const value = String(str);
      const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(escapeCSV).join(","))
    ].join("\n");

    const bom = "\uFEFF";
    const blob = new Blob([bom + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inscricoes_${EVENT_SLUG}_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingSync = Math.max(0, summary.total - summary.brevoSynced);

  return (
    <AdminShell>
      <div className="flex flex-col min-h-[calc(100dvh-52px)] lg:min-h-screen bg-[#f2f3f5]">
        
        {/* Header */}
        <header className="px-4 py-6 md:px-8 border-b border-[#e8eaed] bg-white shrink-0 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-[#0d1b2a]">Inscrições do Lançamento</h1>
            <p className="text-sm font-medium text-[#8a93a2] mt-1">{EVENT_DATE_LABEL}</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3">
            {activeTab === 'registrations' && (
              <>
            <button 
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
              data-testid="btn-refresh"
              className="flex items-center justify-center gap-2 p-2.5 md:px-4 md:py-2.5 bg-gray-100 text-gray-700 rounded-lg text-sm font-bold hover:bg-gray-200 transition-colors disabled:opacity-50"
              title="Atualizar dados"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Atualizar</span>
            </button>
            <button 
              onClick={handleExportCSV}
              disabled={loading || registrations.length === 0}
              data-testid="btn-export-csv"
              className="flex items-center justify-center gap-2 p-2.5 md:px-4 md:py-2.5 bg-white border border-gray-200 text-gray-700 rounded-lg text-sm font-bold hover:bg-gray-50 transition-colors disabled:opacity-50"
              title="Exportar CSV"
            >
              <Download className="w-4 h-4" />
              <span className="hidden md:inline">Exportar CSV</span>
            </button>
            <button 
              onClick={handleSyncBrevo}
              disabled={syncing || pendingSync === 0}
              data-testid="btn-sync-brevo"
              className="flex flex-1 md:flex-none items-center justify-center gap-2 px-4 py-2.5 bg-[#0d1b2a] text-white rounded-lg text-sm font-bold hover:bg-[#1a2e45] transition-colors disabled:opacity-70 disabled:cursor-not-allowed"
            >
              <CloudCog className={`w-4 h-4 ${syncing ? 'animate-pulse' : ''}`} />
              {syncing ? "Sincronizando..." : "Sincronizar com Brevo"}
            </button>
            </>
            )}
          </div>
        </header>

        {/* Content */}
        <div className="p-4 md:p-8">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
            <TabsList className="grid w-full grid-cols-2 max-w-[400px] mb-6">
              <TabsTrigger value="registrations">Inscrições</TabsTrigger>
              <TabsTrigger value="referrals">Links de Indicação</TabsTrigger>
            </TabsList>

            <TabsContent value="registrations" className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard 
              title="Total Inscritos" 
              value={summary.total} 
              icon={<Users />} 
              color="navy" 
            />
            <StatCard 
              title="No Brevo" 
              value={summary.brevoSynced} 
              icon={<CheckCircle2 />} 
              color="gray" 
            />
            <StatCard 
              title="Confirmações Env." 
              value={summary.confirmationsSent} 
              icon={<Mail />} 
              color="gray" 
            />
            <StatCard 
              title="Pendentes Sync" 
              value={pendingSync} 
              icon={<Clock />} 
              color={pendingSync > 0 ? "gold" : "gray"} 
            />
          </div>

          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:max-w-md">
              <Search className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input aria-label="Buscar por nome, email, empresa, WhatsApp..."
                type="text"
                placeholder="Buscar por nome, email, empresa, WhatsApp..."
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                data-testid="input-search-registrations"
                className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c] placeholder-gray-400 text-[#0d1b2a]"
              />
            </div>
            
            <div className="w-full md:w-auto">
              <select
                value={syncStatus}
                onChange={(e) => setSyncStatus(e.target.value as any)}
                data-testid="select-sync-status"
                className="w-full md:w-auto text-sm border border-gray-200 rounded-lg px-4 py-2.5 bg-white text-[#0d1b2a] focus:outline-none focus:ring-1 focus:ring-[#c9a84c] font-medium cursor-pointer"
              >
                <option value="all">Status: Todos</option>
                <option value="synced">Status: Sincronizados</option>
                <option value="pending">Status: Pendentes</option>
              </select>
            </div>
          </div>

          {/* Error State */}
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-sm">Falha ao carregar inscrições</h3>
                <p className="text-sm mt-1 text-red-600">{error}</p>
                <button onClick={() => loadData(true)} className="mt-3 text-sm font-bold underline hover:text-red-800">
                  Tentar novamente
                </button>
              </div>
            </div>
          )}

          {/* Loading State */}
          {loading ? (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 flex flex-col items-center justify-center text-gray-400">
              <RefreshCw className="w-8 h-8 animate-spin text-[#c9a84c] mb-4" />
              <p className="font-medium">Carregando inscrições...</p>
            </div>
          ) : !error && (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-500 uppercase tracking-wider">
                      <th className="px-6 py-4">Lead</th>
                      <th className="px-6 py-4">Contato</th>
                      <th className="px-6 py-4">Empresa</th>
                      <th className="px-6 py-4">Origem / Representante</th>
                      <th className="px-6 py-4">Inscrição</th>
                      <th className="px-6 py-4 text-center">Confirmação</th>
                      <th className="px-6 py-4 text-center">Brevo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {registrations.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-12 text-center text-gray-400 font-medium">
                          Nenhuma inscrição encontrada com estes filtros.
                        </td>
                      </tr>
                    ) : (
                      registrations.map(reg => (
                        <tr key={reg.id} data-testid={`registration-row-${reg.id}`} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="font-bold text-[#0d1b2a]">{reg.name}</div>
                            <div className="text-xs text-gray-500 font-mono mt-0.5 flex items-center gap-1.5"><Mail className="w-3 h-3"/> {reg.email}</div>
                          </td>
                          <td className="px-6 py-4">
                            {reg.whatsapp ? (
                              <div className="text-sm text-gray-700 flex items-center gap-1.5 font-mono">
                                <Smartphone className="w-3.5 h-3.5 text-gray-400" />
                                {reg.whatsapp}
                              </div>
                            ) : <span className="text-xs text-gray-400">-</span>}
                          </td>
                          <td className="px-6 py-4">
                            {reg.company ? (
                              <div className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
                                <Building2 className="w-4 h-4 text-gray-400" />
                                {reg.company}
                              </div>
                            ) : <span className="text-xs text-gray-400">-</span>}
                          </td>
                          <td className="px-6 py-4">
                            <RegistrationOrigin registration={reg} />
                          </td>
                          <td className="px-6 py-4">
                            <div className="text-sm text-gray-700">{formatDateTime(reg.created_at)}</div>
                          </td>
                          <td className="px-6 py-4 text-center">
                            {reg.confirmation_email_sent_at ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-bold border border-green-200" title={`Enviado em: ${formatDateTime(reg.confirmation_email_sent_at)}`}>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Enviado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-50 text-gray-500 text-xs font-bold border border-gray-200">
                                Não enviado
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-center">
                            {reg.brevo_synced_at ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-green-50 text-green-700 text-xs font-bold border border-green-200" title={`Sincronizado em: ${formatDateTime(reg.brevo_synced_at)}`}>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Sincronizado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200">
                                <Clock className="w-3.5 h-3.5" /> Pendente
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-gray-100">
                {registrations.length === 0 ? (
                  <div className="px-4 py-12 text-center text-gray-400 font-medium">
                    Nenhuma inscrição encontrada com estes filtros.
                  </div>
                ) : (
                  registrations.map(reg => (
                    <div key={reg.id} data-testid={`registration-card-${reg.id}`} className="p-4 space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="font-bold text-[#0d1b2a] text-lg">{reg.name}</div>
                          <div className="text-sm text-gray-500 font-mono mt-0.5">{reg.email}</div>
                        </div>
                        {reg.brevo_synced_at ? (
                          <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md bg-green-50 text-green-700 text-[10px] font-bold border border-green-200">
                            SYNC OK
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-[10px] font-bold border border-amber-200">
                            PENDENTE
                          </span>
                        )}
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2 text-sm pt-2">
                        <div>
                          <div className="text-xs text-gray-400 font-bold uppercase tracking-wider mb-1">Empresa</div>
                          <div className="text-gray-700 truncate">{reg.company || "-"}</div>
                        </div>
                        <div>
                          <div className="text-xs text-gray-400 font-bold uppercase tracking-wider mb-1">WhatsApp</div>
                          <div className="text-gray-700 font-mono">{reg.whatsapp || "-"}</div>
                        </div>
                      </div>
                      
                      <div className="pt-2 border-t border-gray-100">
                        <div className="text-xs text-gray-400 font-bold uppercase tracking-wider mb-1">Origem / Representante</div>
                        <RegistrationOrigin registration={reg} />
                      </div>
                      <div className="pt-2 flex justify-between items-center text-xs border-t border-gray-100 mt-2">
                        <span className="text-gray-400">Inscrito:</span>
                        <span className="text-gray-600 font-medium">{formatDateTime(reg.created_at)}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs pt-1">
                        <span className="text-gray-400">Confirmação:</span>
                        {reg.confirmation_email_sent_at ? (
                          <span className="text-green-700 font-medium">Enviado</span>
                        ) : (
                          <span className="text-gray-500 font-medium">Não enviado</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
              
              {/* Footer status */}
              {registrations.length > 0 && (
                <div className="bg-gray-50 border-t border-gray-200 px-6 py-3 text-xs text-gray-500 font-medium flex justify-between items-center">
                  <span>Exibindo {registrations.length} registro(s)</span>
                  {syncStatus === 'all' && searchQuery === '' && <span>Total no sistema: {summary.total}</span>}
                </div>
              )}
            </div>
          )}

            </TabsContent>

            <TabsContent value="referrals" className="space-y-6">
              <EventReferralsTab eventSlug={EVENT_SLUG} />
            </TabsContent>
          </Tabs>
</div>
      </div>
    </AdminShell>
  );
}
