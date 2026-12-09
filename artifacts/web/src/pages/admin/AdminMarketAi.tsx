import React, { useState, useEffect, useRef } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import {
  fetchMarketAiKnowledgeDocuments,
  uploadMarketAiKnowledgeDocument,
  reprocessMarketAiKnowledgeDocument,
  deleteMarketAiKnowledgeDocument,
  fetchMarketAiAdminSettings,
  setMarketAiGlobalAccess,
  fetchAdminUsers,
  setMarketAiUserAccess,
  type MarketAiKnowledgeDocument,
  type AdminUser,
  type MarketAiAdminSettings
} from "@/services/adminApi";
import { 
  Search, 
  UploadCloud, 
  FileText, 
  Trash2, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  ShieldCheck, 
  Settings2, 
  Users 
} from "lucide-react";

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function formatDate(iso: string | null) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export default function AdminMarketAi() {
  // Docs State
  const [docs, setDocs] = useState<MarketAiKnowledgeDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Settings State
  const [settings, setSettings] = useState<MarketAiAdminSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [isTogglingGlobal, setIsTogglingGlobal] = useState(false);

  // Users State
  const [usersSearch, setUsersSearch] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  useEffect(() => {
    loadDocs();
    loadSettings();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadUsers(usersSearch);
    }, 400);
    return () => clearTimeout(timer);
  }, [usersSearch]);

  const loadDocs = async () => {
    setDocsLoading(true);
    try {
      const data = await fetchMarketAiKnowledgeDocuments();
      setDocs(data);
      setDocsError(null);
    } catch (err: any) {
      setDocsError(err.message || "Erro ao carregar documentos.");
    } finally {
      setDocsLoading(false);
    }
  };

  const loadSettings = async () => {
    setSettingsLoading(true);
    try {
      const data = await fetchMarketAiAdminSettings();
      setSettings(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setSettingsLoading(false);
    }
  };

  const loadUsers = async (search: string) => {
    setUsersLoading(true);
    try {
      const data = await fetchAdminUsers({ search });
      setUsers(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setUsersLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = ""; // reset input

    // 25 MB Client-Side Guard
    if (file.size > 25 * 1024 * 1024) {
      alert("O arquivo excede o limite de 25 MB.");
      return;
    }

    const validTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    const isExtensionValid = file.name.toLowerCase().endsWith(".pdf") || file.name.toLowerCase().endsWith(".docx");
    
    if (!validTypes.includes(file.type) && !isExtensionValid) {
      alert("Apenas arquivos PDF e DOCX são suportados.");
      return;
    }

    setIsUploading(true);
    try {
      await uploadMarketAiKnowledgeDocument(file);
      await loadDocs();
    } catch (error: any) {
      alert(error.message || "Erro ao fazer upload do documento.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    if (!window.confirm("Tem certeza que deseja remover este documento? O conhecimento dele será apagado da IA permanentemente.")) return;
    try {
      await deleteMarketAiKnowledgeDocument(id);
      await loadDocs();
    } catch (error: any) {
      alert(error.message || "Erro ao excluir documento.");
    }
  };

  const handleReprocessDoc = async (id: string) => {
    try {
      await reprocessMarketAiKnowledgeDocument(id);
      await loadDocs();
    } catch (error: any) {
      alert(error.message || "Erro ao reprocessar documento.");
    }
  };

  const handleToggleGlobal = async () => {
    if (!settings) return;
    const newVal = !settings.global_enabled;
    if (newVal) {
      if (!window.confirm("Atenção: Você está prestes a liberar a IA de Mercado para TODOS os usuários autenticados. Tem certeza?")) return;
    } else {
      if (!window.confirm("Atenção: Você está desativando a IA de Mercado globalmente. O acesso ficará restrito aos usuários com liberação manual. Confirmar?")) return;
    }
    
    setIsTogglingGlobal(true);
    try {
      const updated = await setMarketAiGlobalAccess(newVal);
      setSettings(updated);
    } catch (error: any) {
      alert(error.message || "Erro ao alterar configuração global.");
    } finally {
      setIsTogglingGlobal(false);
    }
  };

  const handleToggleUserAccess = async (user: AdminUser) => {
    setTogglingUserId(user.id);
    try {
      const newState = !user.market_ai_access_granted;
      const result = await setMarketAiUserAccess(user.id, newState);
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, market_ai_access_granted: result.granted } : u));
    } catch (error: any) {
      alert(error.message || "Erro ao alterar acesso do usuário.");
    } finally {
      setTogglingUserId(null);
    }
  };

  function getStatusBadge(doc: MarketAiKnowledgeDocument) {
    switch (doc.status) {
      case "ready":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> Pronto ({doc.chunk_count} blocos)
          </span>
        );
      case "failed":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-red-50 text-red-700 border border-red-200" title={doc.error_message || "Erro desconhecido"}>
            <AlertCircle className="w-3.5 h-3.5" /> Falha
          </span>
        );
      case "processing":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Indexando
          </span>
        );
      case "uploading":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200">
            <UploadCloud className="w-3.5 h-3.5 animate-pulse" /> Enviando
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200">
            {doc.status}
          </span>
        );
    }
  }

  return (
    <AdminShell>
      <div className="max-w-[1040px] mx-auto p-4 md:p-8 space-y-8">
        
        <header>
          <h1 className="text-2xl font-black text-[#0d1b2a] flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-[#c9a84c]" />
            IA de Mercado
          </h1>
          <p className="text-[#8a93a2] mt-2 font-medium">
            Painel de controle central para os documentos e acesso à inteligência Ideal 360°.
          </p>
        </header>

        {/* Global Access Section */}
        <section className="bg-white border border-[#e8eaed] rounded-2xl p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-[#fef9ee] rounded-xl flex items-center justify-center text-[#c9a84c] shrink-0">
                <Settings2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0d1b2a]">Acesso Global</h2>
                <p className="text-sm text-[#8a93a2] mt-1">
                  Libera o módulo da IA de Mercado para todos os usuários autenticados da plataforma.
                  O uso contínuo continuará consumindo os créditos da carteira de cada usuário.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0 ml-16 sm:ml-0">
              {settingsLoading ? (
                <div className="w-11 h-6 bg-gray-100 rounded-full animate-pulse" />
              ) : (
                <>
                  <span className={`text-xs font-bold uppercase tracking-wider ${settings?.global_enabled ? 'text-emerald-600' : 'text-[#8a93a2]'}`}>
                    {settings?.global_enabled ? "Ativado" : "Desativado"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings?.global_enabled}
                    onClick={handleToggleGlobal}
                    disabled={isTogglingGlobal}
                    className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50"
                    style={{ backgroundColor: settings?.global_enabled ? '#16a34a' : '#d1d5db' }}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${settings?.global_enabled ? 'translate-x-5' : 'translate-x-0'}`}
                    />
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Knowledge Documents Section */}
        <section className="bg-white border border-[#e8eaed] rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="p-6 border-b border-[#e8eaed] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#f8f9fa]">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600 shrink-0">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-lg font-bold text-[#0d1b2a]">Documentos Base</h2>
                  <button onClick={loadDocs} disabled={docsLoading} className="text-[#8a93a2] hover:text-[#0d1b2a] transition-colors" title="Atualizar lista">
                    <RefreshCw className={`w-4 h-4 ${docsLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <p className="text-sm text-[#8a93a2] mt-1">
                  PDFs e arquivos DOCX estritamente confidenciais. Eles moldam as respostas e análises da IA.
                </p>
              </div>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden" 
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
            />
            <button 
              onClick={() => fileInputRef.current?.click()} 
              disabled={isUploading} 
              className="flex items-center justify-center w-full sm:w-auto gap-2 px-5 py-2.5 bg-[#0d1b2a] text-white rounded-xl hover:bg-[#1a2e45] disabled:opacity-50 transition-colors font-semibold text-sm shrink-0"
            >
              {isUploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              {isUploading ? "Processando..." : "Adicionar Documento"}
            </button>
          </div>

          {docsError && (
            <div className="p-4 bg-red-50 text-red-700 text-sm border-b border-red-100 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{docsError}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-white border-b border-[#e8eaed] text-xs uppercase tracking-wider text-[#8a93a2]">
                  <th className="px-6 py-4 font-bold">Arquivo</th>
                  <th className="px-6 py-4 font-bold">Tamanho</th>
                  <th className="px-6 py-4 font-bold">Status</th>
                  <th className="px-6 py-4 font-bold">Atualização</th>
                  <th className="px-6 py-4 font-bold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e8eaed]">
                {docsLoading && docs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-[#8a93a2] text-sm">
                      <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-3 text-[#c9a84c]" />
                      Carregando base de conhecimento...
                    </td>
                  </tr>
                ) : docs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-16 text-center">
                      <div className="flex flex-col items-center">
                        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center text-gray-300 mb-4">
                          <FileText className="w-8 h-8" />
                        </div>
                        <h3 className="text-base font-bold text-[#0d1b2a]">Nenhum documento</h3>
                        <p className="text-sm text-[#8a93a2] max-w-sm mt-1">
                          Faça o upload do seu primeiro relatório de mercado (Até 25 MB).
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  docs.map(doc => (
                    <tr key={doc.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded bg-[#f2f3f5] text-[#0d1b2a] flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0d1b2a] truncate max-w-[250px]" title={doc.original_name}>
                              {doc.original_name}
                            </div>
                            <div className="text-xs text-[#8a93a2] mt-0.5">
                              {doc.mime_type.includes("pdf") ? "Documento PDF" : "Documento Word"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-[#8a93a2]">
                        {formatBytes(doc.byte_size)}
                      </td>
                      <td className="px-6 py-4">
                        {getStatusBadge(doc)}
                      </td>
                      <td className="px-6 py-4 text-sm text-[#8a93a2]">
                        {formatDate(doc.processed_at || doc.created_at)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          {(doc.status === "failed" || doc.status === "ready") && (
                            <button 
                              onClick={() => handleReprocessDoc(doc.id)} 
                              className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" 
                              title="Tentar indexar novamente"
                            >
                              <RefreshCw className="w-4 h-4" />
                            </button>
                          )}
                          <button 
                            onClick={() => handleDeleteDoc(doc.id)} 
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" 
                            title="Remover permanentemente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Users Access Section */}
        <section className="bg-white border border-[#e8eaed] rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 border-b border-[#e8eaed]">
            <div className="flex items-start gap-4 mb-6">
              <div className="w-12 h-12 bg-purple-50 rounded-xl flex items-center justify-center text-purple-600 shrink-0">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0d1b2a]">Acesso Antecipado</h2>
                <p className="text-sm text-[#8a93a2] mt-1">
                  Busque usuários pelo nome ou e-mail para conceder acesso manual ao módulo, independente da liberação global.
                </p>
              </div>
            </div>

            <div className="relative">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a93a2]" />
              <input aria-label="Buscar usuários..." 
                type="text"
                placeholder="Buscar usuários..."
                value={usersSearch}
                onChange={(e) => setUsersSearch(e.target.value)}
                className="w-full pl-11 pr-4 py-3 bg-[#f8f9fa] border border-[#e8eaed] rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c] focus:border-transparent transition-all"
              />
            </div>
          </div>

          <div className="p-0">
            {usersLoading ? (
              <div className="p-6 space-y-4">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-12 bg-gray-50 animate-pulse rounded-lg" />
                ))}
              </div>
            ) : users.length === 0 ? (
              <div className="text-center py-10 text-[#8a93a2] text-sm">
                Nenhum usuário encontrado na busca.
              </div>
            ) : (
              <div className="divide-y divide-[#e8eaed] max-h-[500px] overflow-y-auto">
                {users.map(user => (
                  <div key={user.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-6 hover:bg-gray-50/50 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-[#f2f3f5] flex items-center justify-center text-[#8a93a2] font-bold text-sm shrink-0 overflow-hidden border border-[#e8eaed]">
                        {user.avatar_url ? (
                          <img src={user.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          (user.full_name || user.username || "?").charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#0d1b2a]">
                          {user.full_name || user.username || "Usuário sem nome"}
                          {user.is_admin && <span className="ml-2 text-[10px] uppercase tracking-wider bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">Admin</span>}
                        </div>
                        <div className="text-xs text-[#8a93a2]">{user.email}</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 sm:w-auto w-full">
                      {user.market_ai_access_granted ? (
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 border border-emerald-100 px-2.5 py-1 rounded-md">Liberado</span>
                      ) : (
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-500 bg-gray-100 border border-gray-200 px-2.5 py-1 rounded-md">Bloqueado</span>
                      )}
                      
                      <button
                        onClick={() => handleToggleUserAccess(user)}
                        disabled={togglingUserId === user.id}
                        className="text-xs font-bold px-4 py-2 rounded-lg border border-[#e8eaed] hover:bg-gray-100 disabled:opacity-50 transition-colors min-w-[90px] text-center"
                      >
                        {togglingUserId === user.id 
                          ? "..." 
                          : user.market_ai_access_granted 
                            ? "Revogar" 
                            : "Conceder"
                        }
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

      </div>
    </AdminShell>
  );
}
