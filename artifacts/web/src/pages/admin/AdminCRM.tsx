import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { CrmEmailComposer } from "@/components/admin/CrmEmailComposer";
import { TemporaryPasswordDialog } from "@/components/admin/TemporaryPasswordDialog";
import { RegistrationEmail } from "@/components/admin/RegistrationEmail";
import { useAuth } from "@/context/AuthContext";
import {
  AdminUser,
  AdminUserFilters,
  AdminUsersSummary,
  MarketIaUserCredits,
  UserCredits,
  fetchAdminUsers,
  exportAdminContacts,
  fetchAdminUsersSummary,
  banUser,
  shadowbanUser,
  changeUserPlan,
  resetUserPassword,
  getUserCredits,
  addUserCredits,
  getUserRevealCredits,
  addUserRevealCredits,
  getUserIaCredits,
  adjustIaCredits,
  deleteUser,
  setMarketAiUserAccess,
} from "@/services/adminApi";
import { supabase } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDate } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const AVATAR_COLORS = ["#0d1b2a", "#1e3a5f", "#7c3aed", "#e11d48", "#059669", "#374151"];

interface PlanOption { id: string; name: string; }

function getInitial(name: string | null, email: string | null): string {
  return ((name ?? email ?? "?").charAt(0)).toUpperCase();
}

function formatDate(iso: string): string {
  try { return fmtDate(iso, {}, lang); } catch { return iso; }
}

const PLAN_FALLBACK: Record<string, string> = {
  gratuito: "Gratuito",
  free: "Gratuito",
  basico: "Básico",
  premium: "Premium",
  exclusive: "Exclusivo",
  exclusivo: "Exclusivo",
  business: "Business",
};

export default function AdminCRM() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [passwordUser, setPasswordUser] = useState<AdminUser | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [summary, setSummary] = useState<AdminUsersSummary | null>(null);
  const [planFilter, setPlanFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [planEdit, setPlanEdit] = useState("");
  const [isCourtesy, setIsCourtesy] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [resetLinkMsg, setResetLinkMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [planOptions, setPlanOptions] = useState<PlanOption[]>([]);
  const [userCredits, setUserCredits] = useState<UserCredits | null>(null);
  const [creditsToAdd, setCreditsToAdd] = useState("");
  const [marketIaCredits, setMarketIaCredits] = useState<MarketIaUserCredits | null>(null);
  const [marketIaCreditsToAdd, setMarketIaCreditsToAdd] = useState("");
  const [userRevealCredits, setUserRevealCredits] = useState<UserCredits | null>(null);
  const [revealCreditsToAdd, setRevealCreditsToAdd] = useState("");
  const [marketAiSavingUserId, setMarketAiSavingUserId] = useState<string | null>(null);
  const usersRequestRef = useRef(0);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailContext, setEmailContext] = useState<{
    recipient: AdminUser | null; filters: AdminUserFilters; filterLabels: string[];
  }>({ recipient: null, filters: {}, filterLabels: [] });

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportMessage(null);
    try {
      const { blob, count } = await exportAdminContacts({
        search: search.trim(), plan: planFilter, account: accountFilter,
        status: statusFilter, period: periodFilter,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `contatos-crm-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportMessage({ error: false, text: `${count} contato(s) exportado(s) com os filtros atuais.` });
    } catch (err) {
      setExportMessage({ error: true, text: err instanceof Error ? err.message : "Erro ao exportar contatos." });
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    supabase.from("plans").select("id, name").eq("is_active", true).order("sort_order", { ascending: true })
      .then(({ data }) => { if (data) setPlanOptions(data as PlanOption[]); });
  }, []);

  const fetchUsers = useCallback(async (searchTerm = "") => {
    const requestId = ++usersRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminUsers({
        search: searchTerm,
        plan: planFilter,
        account: accountFilter,
        status: statusFilter,
        period: periodFilter,
      });
      if (requestId === usersRequestRef.current) setUsers(data);
    } catch (e) {
      if (requestId === usersRequestRef.current) {
        setError(e instanceof Error ? e.message : "Erro ao carregar usuários");
      }
    } finally {
      if (requestId === usersRequestRef.current) setLoading(false);
    }
  }, [planFilter, accountFilter, statusFilter, periodFilter]);

  const fetchSummary = useCallback(async () => {
    try {
      setSummary(await fetchAdminUsersSummary());
    } catch {
      setSummary(null);
    }
  }, []);

  useEffect(() => {
    const delay = search.trim() ? 250 : 0;
    const timer = window.setTimeout(() => void fetchUsers(search.trim()), delay);
    return () => window.clearTimeout(timer);
  }, [fetchUsers, search]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary]);

  const filtered = users.filter((u) => {
    if (search.trim()) {
      const s = search.toLowerCase();
      const matchesSearch = (
        (u.full_name ?? "").toLowerCase().includes(s) ||
        (u.username ?? "").toLowerCase().includes(s) ||
        (u.email ?? "").toLowerCase().includes(s)
      );
      if (!matchesSearch) return false;
    }
    if (planFilter !== "all" && u.plan !== planFilter) return false;
    if (accountFilter === "admin" && !u.is_admin) return false;
    if (accountFilter === "regular" && u.is_admin) return false;
    if (statusFilter === "active" && (u.is_banned || u.is_shadowbanned)) return false;
    if (statusFilter === "banned" && !u.is_banned) return false;
    if (statusFilter === "shadowbanned" && !u.is_shadowbanned) return false;
    if (periodFilter !== "all") {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - Number(periodFilter));
      if (new Date(u.created_at) < cutoff) return false;
    }
    return true;
  });

  const activeFilterCount = [planFilter, accountFilter, statusFilter, periodFilter]
    .filter((value) => value !== "all").length;

  const clearFilters = () => {
    setPlanFilter("all");
    setAccountFilter("all");
    setStatusFilter("all");
    setPeriodFilter("all");
  };

  const planDisplayName = (planId: string): string => {
    const found = planOptions.find((p) => p.id === planId);
    if (found) return found.name;
    return PLAN_FALLBACK[planId] ?? planId;
  };

  const openEmailComposer = (recipient: AdminUser | null = null) => {
    const filterLabels: string[] = [];
    if (search.trim()) filterLabels.push(`Busca: ${search.trim()}`);
    if (planFilter !== "all") filterLabels.push(`Plano: ${planDisplayName(planFilter)}`);
    if (accountFilter !== "all") filterLabels.push(accountFilter === "admin" ? "Administradores" : "Usuários comuns");
    if (statusFilter !== "all") filterLabels.push(
      statusFilter === "active" ? "Ativos" : statusFilter === "banned" ? "Banidos" : "Shadowban",
    );
    if (periodFilter !== "all") filterLabels.push(`Cadastro nos últimos ${periodFilter} dias`);
    setEmailContext({
      recipient,
      filters: { search: search.trim(), plan: planFilter, account: accountFilter, status: statusFilter, period: periodFilter },
      filterLabels,
    });
    setEmailOpen(true);
  };

  const selectUser = (user: AdminUser, isSel: boolean) => {
    if (isSel) {
      setSelectedUser(null);
      setResetLinkMsg(null);
      setUserCredits(null);
      setCreditsToAdd("");
      setMarketIaCredits(null);
      setMarketIaCreditsToAdd("");
      setUserRevealCredits(null);
      setRevealCreditsToAdd("");
    } else {
      setSelectedUser(user);
      setPlanEdit(user.plan ?? planOptions[0]?.id ?? "");
      setIsCourtesy(!!user.courtesy_until && new Date(user.courtesy_until) > new Date());
      setResetLinkMsg(null);
      setUserCredits(null);
      setCreditsToAdd("");
      setMarketIaCredits(null);
      setMarketIaCreditsToAdd("");
      setUserRevealCredits(null);
      setRevealCreditsToAdd("");
      getUserCredits(user.id).then(setUserCredits).catch(() => {});
      getUserRevealCredits(user.id).then(setUserRevealCredits).catch(() => {});
      getUserIaCredits(user.id).then(setMarketIaCredits).catch(() => {});
    }
  };

  const handleBan = async (user: AdminUser) => {
    const isBanned = user.is_banned;
    if (!confirm(`${isBanned ? "Desbanir" : "Banir"} "${user.full_name ?? user.username}"?`)) return;
    setActionLoading(true);
    const ok = await banUser(user.id, !isBanned);
    setActionLoading(false);
    if (ok) {
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, is_banned: !isBanned } : u));
      setSelectedUser((prev) => prev ? { ...prev, is_banned: !isBanned } : prev);
    } else {
      alert("Erro ao executar ação.");
    }
  };

  const handleShadowban = async (user: AdminUser) => {
    const isShadowbanned = user.is_shadowbanned;
    if (!confirm(`${isShadowbanned ? "Remover shadowban de" : "Aplicar shadowban em"} "${user.full_name ?? user.username}"?`)) return;
    setActionLoading(true);
    const ok = await shadowbanUser(user.id, !isShadowbanned);
    setActionLoading(false);
    if (ok) {
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, is_shadowbanned: !isShadowbanned } : u));
      setSelectedUser((prev) => prev ? { ...prev, is_shadowbanned: !isShadowbanned } : prev);
    } else {
      alert("Erro ao executar ação.");
    }
  };

  const handleResetPassword = async (user: AdminUser) => {
    if (!confirm(`Gerar link de reset de senha para "${user.full_name ?? user.email}"?`)) return;
    setActionLoading(true);
    setResetLinkMsg(null);
    const result = await resetUserPassword(user.id);
    setActionLoading(false);
    if (result.success && result.resetLink) {
      setResetLinkMsg({ type: "success", text: result.resetLink });
    } else {
      setResetLinkMsg({ type: "error", text: result.error ?? "Erro ao gerar link." });
    }
  };

  const handleSavePlan = async (user: AdminUser) => {
    setSavingPlan(true);
    const ok = await changeUserPlan(user.id, planEdit, isCourtesy);
    setSavingPlan(false);
    if (ok) {
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, plan: planEdit } : u));
      setSelectedUser((prev) => prev ? { ...prev, plan: planEdit } : prev);
      // Refresh credits as plan change may have adjusted them
      getUserCredits(user.id).then(setUserCredits).catch(() => {});
      getUserIaCredits(user.id).then(setMarketIaCredits).catch(() => {});
      alert(`Plano atualizado para "${planEdit}"${isCourtesy ? " (Cortesia)" : ""}.`);
    } else {
      alert("Erro ao atualizar plano.");
    }
  };

  const handleAddCredits = async (user: AdminUser) => {
    const amount = parseInt(creditsToAdd, 10);
    if (isNaN(amount) || amount === 0) {
      alert("Insira uma quantidade válida (diferente de zero).");
      return;
    }
    try {
      const updated = await addUserCredits(user.id, amount);
      setUserCredits(updated);
      setCreditsToAdd("");
      alert(`${amount > 0 ? `+${amount}` : amount} crédito${Math.abs(amount) === 1 ? "" : "s"} aplicado${Math.abs(amount) === 1 ? "" : "s"}. Agora: ${updated.credits_remaining}/${updated.credits_total}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Erro ao ajustar créditos.");
    }
  };

  const handleAddMarketIaCredits = async (user: AdminUser) => {
    const amount = parseInt(marketIaCreditsToAdd, 10);
    if (isNaN(amount) || amount === 0) {
      alert("Insira uma quantidade válida (diferente de zero).");
      return;
    }
    const result = await adjustIaCredits(user.id, amount);
    if (!result.ok) {
      alert("Erro ao ajustar créditos da IA de Mercado.");
      return;
    }
    setMarketIaCreditsToAdd("");
    getUserIaCredits(user.id).then(setMarketIaCredits).catch(() => {});
  };

  const handleAddRevealCredits = async (user: AdminUser) => {
    const amount = parseInt(revealCreditsToAdd, 10);
    if (isNaN(amount) || amount === 0) {
      alert("Insira uma quantidade válida (diferente de zero).");
      return;
    }
    try {
      const updated = await addUserRevealCredits(user.id, amount);
      setUserRevealCredits(updated);
      setRevealCreditsToAdd("");
      alert(`${amount > 0 ? `+${amount}` : amount} consulta${Math.abs(amount) === 1 ? "" : "s"} especial${Math.abs(amount) === 1 ? "" : "is"} aplicada${Math.abs(amount) === 1 ? "" : "s"}. Agora: ${updated.credits_remaining}/${updated.credits_total}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Erro ao ajustar créditos.");
    }
  };

  const handleDeleteUser = async (user: AdminUser) => {
    const name = user.full_name ?? user.username ?? user.email ?? user.id;
    if (!confirm(`⚠️ ATENÇÃO\n\nVocê está prestes a deletar permanentemente a conta de "${name}".\n\nEsta ação é IRREVERSÍVEL: todos os dados, posts, fotos e histórico serão apagados.\n\nTem certeza?`)) return;
    if (!confirm(`CONFIRMAÇÃO FINAL\n\nDeletar "${name}" para sempre?\n\nClique em OK para confirmar.`)) return;
    setActionLoading(true);
    const result = await deleteUser(user.id);
    setActionLoading(false);
    if (result.success) {
      alert(`A conta de "${name}" foi deletada permanentemente.`);
      setSelectedUser(null);
      void fetchUsers();
    } else {
      alert(`Erro ao deletar usuário: ${result.error ?? "Erro desconhecido"}`);
    }
  };

  const handleMarketAiAccess = async (user: AdminUser) => {
    if (user.is_admin) return;
    const nextValue = !user.market_ai_access_granted;
    setMarketAiSavingUserId(user.id);
    try {
      const result = await setMarketAiUserAccess(user.id, nextValue);
      const patch = {
        market_ai_access_granted: result.granted,
        market_ai_access: result.effective_access,
      };
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, ...patch } : u));
      setSelectedUser((prev) => prev?.id === user.id ? { ...prev, ...patch } : prev);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro ao alterar o acesso à IA de Mercado.");
    } finally {
      setMarketAiSavingUserId(null);
    }
  };

  return (
    <AdminShell>
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "24px 16px 48px" }}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>{t("adm_crm_title")}</h1>
            <p style={{ fontSize: 14, color: "#8a93a2", margin: 0 }}>{t("adm_crm_desc")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openEmailComposer()}
            data-testid="crm-email-filtered"
            title="Preparar e-mail para todos os contatos que correspondem à busca e aos filtros atuais"
            className="rounded-lg border border-[#dfe3e8] bg-white px-4 py-2 text-[13px] font-semibold text-[#0d1b2a] hover:bg-[#f8f9fa]"
          >Enviar e-mail aos filtrados</button>
          <button
            onClick={() => void handleExport()}
            disabled={exporting}
            data-testid="export-crm-contacts"
            title="Exportar todos os contatos que correspondem à busca e aos filtros atuais"
            className="rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-60 disabled:cursor-wait"
            style={{ backgroundColor: GOLD, color: NAVY }}
          >{exporting ? "Exportando…" : "Exportar CSV"}</button>
          <button
            onClick={() => { void fetchUsers(search.trim()); void fetchSummary(); }}
            style={{ padding: "8px 16px", backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY }}
          >↻ {t("adm_refresh")}</button>
          </div>
        </div>
        {exportMessage && (
          <p role={exportMessage.error ? "alert" : "status"} className="mb-4 rounded-lg border px-4 py-3 text-sm"
            style={{ color: exportMessage.error ? "#b91c1c" : "#047857", borderColor: exportMessage.error ? "#fecaca" : "#a7f3d0" }}>
            {exportMessage.text}
          </p>
        )}

        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-6">
          {[
            { label: "Cadastros", value: summary?.totalUsers, tone: NAVY },
            { label: "Planos contratados", value: summary?.contractedPlans, tone: "#047857" },
            { label: "Administradores", value: summary?.admins, tone: "#7c3aed" },
            { label: "Novos em 30 dias", value: summary?.newLast30Days, tone: "#2563eb" },
            { label: "Cortesias ativas", value: summary?.courtesyPlans, tone: "#a16207" },
            { label: "Restrições", value: summary?.banned, tone: "#dc2626" },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-[#e1e5ea] bg-white p-4 shadow-sm">
              <div className="mb-1 flex min-h-8 items-start text-[11px] font-bold uppercase leading-4 tracking-wide text-[#8a93a2]">{item.label}</div>
              <div className="text-2xl font-black" style={{ color: item.tone }}>{item.value ?? "—"}</div>
            </div>
          ))}
        </div>

        {summary && summary.plans.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-[#e1e5ea] bg-white px-4 py-3">
            <span className="mr-1 text-xs font-bold uppercase tracking-wide text-[#8a93a2]">Usuários por plano</span>
            {summary.plans.map(({ plan, count }) => (
              <span key={plan} className="rounded-full border border-[#e1e5ea] bg-[#f8f9fa] px-3 py-1 text-xs font-semibold text-[#445064]">
                {planDisplayName(plan)} <strong className="ml-1 text-[#0d1b2a]">{count}</strong>
              </span>
            ))}
          </div>
        )}

        <div className="mb-5 rounded-xl border border-[#e1e5ea] bg-white p-4 shadow-sm">
          <div className="relative mb-3">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("adm_search_user_placeholder")}
              className="w-full rounded-lg border border-[#dfe3e8] bg-[#fafbfc] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#c9a84c]"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm text-[#445064]">
              <option value="all">Todos os planos</option>
              {(summary?.plans ?? []).map(({ plan }) => <option key={plan} value={plan}>{planDisplayName(plan)}</option>)}
            </select>
            <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm text-[#445064]">
              <option value="all">Todos os tipos de conta</option>
              <option value="admin">Administradores</option>
              <option value="regular">Usuários comuns</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm text-[#445064]">
              <option value="all">Todas as situações</option>
              <option value="active">Ativos</option>
              <option value="banned">Banidos</option>
              <option value="shadowbanned">Shadowban</option>
            </select>
            <select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)} className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm text-[#445064]">
              <option value="all">Qualquer data de cadastro</option>
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
            </select>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-[#8a93a2]">
            <span>{loading ? "Atualizando usuários..." : `${filtered.length} usuário${filtered.length === 1 ? "" : "s"} encontrado${filtered.length === 1 ? "" : "s"}`}</span>
            {activeFilterCount > 0 && (
              <button type="button" onClick={clearFilters} className="font-bold text-[#8a6d20] hover:underline">
                Limpar {activeFilterCount} filtro{activeFilterCount === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 80 }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>⏳</div>
            <p style={{ color: "#aaa" }}>{t("adm_loading_users")}</p>
          </div>
        ) : error ? (
          <div style={{ textAlign: "center", padding: 60, backgroundColor: "#fff", borderRadius: 14, border: "1px solid #e8eaed" }}>
            <p style={{ color: "#dc2626" }}>{error}</p>
            <button onClick={() => fetchUsers()} style={{ marginTop: 12, padding: "8px 24px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}>{t("adm_retry")}</button>
          </div>
        ) : (
          <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, overflow: "hidden" }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 40, textAlign: "center", color: "#aaa" }}>{t("adm_no_users_found")}</div>
            ) : (
              filtered.map((user, idx) => {
                const isSel = selectedUser?.id === user.id;
                const initial = getInitial(user.full_name, user.email);
                return (
                  <div key={user.id}>
                    <div
                      onClick={() => selectUser(user, isSel)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "14px 18px",
                        cursor: "pointer",
                        borderBottom: !isSel && idx < filtered.length - 1 ? "1px solid #e8eaed" : "none",
                        backgroundColor: isSel ? `${GOLD}08` : "transparent",
                        transition: "background 0.15s",
                      }}
                    >
                      <div style={{ width: 38, height: 38, borderRadius: "50%", flexShrink: 0, backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length], display: "flex", alignItems: "center", justifyContent: "center", color: GOLD, fontSize: 14, fontWeight: 800 }}>
                        {initial}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{user.full_name ?? user.username ?? "—"}</span>
                          {user.is_banned && <span style={{ fontSize: 10, fontWeight: 700, backgroundColor: "#fee2e2", color: "#dc2626", padding: "1px 6px", borderRadius: 5 }}>BANIDO</span>}
                          {user.is_shadowbanned && <span style={{ fontSize: 10, fontWeight: 700, backgroundColor: "#f3f4f6", color: "#6b7280", padding: "1px 6px", borderRadius: 5 }}>SHADOW</span>}
                          {user.market_ai_access_granted && !user.is_admin && <span style={{ fontSize: 10, fontWeight: 700, backgroundColor: "#ecfdf5", color: "#047857", padding: "1px 6px", borderRadius: 5 }}>IA LIBERADA</span>}
                        </div>
                        <div style={{ fontSize: 12, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {user.email ?? `@${user.username ?? "—"}`} · {planDisplayName(user.plan)}
                        </div>
                      </div>
                      <span style={{ color: "#aaa", fontSize: 18 }}>{isSel ? "▾" : "›"}</span>
                    </div>

                    {isSel && (
                      <div style={{ backgroundColor: "#fafbfc", borderBottom: idx < filtered.length - 1 ? "1px solid #e8eaed" : "none", padding: "20px 18px", display: "flex", flexDirection: "column", gap: 18 }}>
                        <div className="flex flex-wrap items-center gap-3.5">
                          <div style={{ width: 52, height: 52, borderRadius: "50%", backgroundColor: AVATAR_COLORS[idx % AVATAR_COLORS.length], display: "flex", alignItems: "center", justifyContent: "center", color: GOLD, fontSize: 20, fontWeight: 800, flexShrink: 0 }}>
                            {initial}
                          </div>
                          <div>
                            <div style={{ fontSize: 16, fontWeight: 800, color: NAVY }}>{user.full_name ?? "—"}</div>
                            <div style={{ fontSize: 13, color: "#8a93a2" }}>{user.username ? `@${user.username}` : "—"}</div>
                            <RegistrationEmail key={user.id} userId={user.id} />
                            <div style={{ fontSize: 12, color: "#aaa", marginTop: 2 }}>{t("adm_registered_on")} {formatDate(user.created_at)}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEmailComposer(user)}
                            data-testid={`crm-email-individual-${user.id}`}
                            className="rounded-lg border border-[#dfe3e8] bg-white px-4 py-2 text-[13px] font-semibold text-[#0d1b2a] hover:bg-[#f8f9fa] sm:ml-auto"
                          >Enviar e-mail</button>
                        </div>

                        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 12, padding: 16 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 12 }}>{t("adm_plan_access")}</div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                            <select
                              value={planEdit}
                              onChange={(e) => setPlanEdit(e.target.value)}
                              style={{ flex: 1, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none", cursor: "pointer" }}
                            >
                                {planOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, color: "#555", flexShrink: 0 }}>
                              <input
                                type="checkbox"
                                checked={isCourtesy}
                                onChange={(e) => setIsCourtesy(e.target.checked)}
                                style={{ width: 16, height: 16, cursor: "pointer" }}
                              />
                              {t("adm_courtesy_label")}
                            </label>
                          </div>
                          <button
                            onClick={() => handleSavePlan(user)}
                            disabled={savingPlan}
                            style={{ padding: "8px 20px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: savingPlan ? 0.6 : 1 }}
                          >{savingPlan ? t("adm_saving") : t("adm_save_plan")}</button>
                        </div>

                        <div style={{ backgroundColor: "#fff", border: `1px solid ${user.market_ai_access || user.is_admin ? "#86efac" : "#e8eaed"}`, borderRadius: 12, padding: 16 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 4 }}>🧠 Acesso à IA de Mercado</div>
                              <div style={{ fontSize: 11, color: "#8a93a2", lineHeight: 1.5 }}>
                                {user.is_admin
                                  ? "Administradores têm acesso permanente."
                                  : user.market_ai_access_granted
                                    ? "Acesso individual ativo, mesmo com o lançamento global desligado."
                                    : "Sem acesso individual durante o pré-lançamento."}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleMarketAiAccess(user)}
                              disabled={user.is_admin || marketAiSavingUserId === user.id}
                              style={{
                                padding: "8px 14px",
                                backgroundColor: user.market_ai_access_granted ? "#fef2f2" : "#ecfdf5",
                                color: user.market_ai_access_granted ? "#dc2626" : "#047857",
                                border: `1px solid ${user.market_ai_access_granted ? "#fca5a5" : "#86efac"}`,
                                borderRadius: 8,
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: user.is_admin ? "not-allowed" : "pointer",
                                opacity: user.is_admin || marketAiSavingUserId === user.id ? 0.55 : 1,
                                flexShrink: 0,
                              }}
                            >
                              {marketAiSavingUserId === user.id
                                ? "Salvando..."
                                : user.is_admin
                                  ? "Acesso permanente"
                                  : user.market_ai_access_granted
                                    ? "Revogar acesso"
                                    : "Liberar acesso"}
                            </button>
                          </div>
                        </div>

                        {/* ── Créditos IA de Mercado ── */}
                        <div style={{ backgroundColor: "#fff", border: "1px solid #bfdbfe", borderRadius: 12, padding: 16 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#2563eb", textTransform: "uppercase" as const, letterSpacing: 0.8, marginBottom: 10 }}>IA de Mercado — Créditos mensais</div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>🧠 Pesquisas na IA de Mercado</div>
                              <div style={{ fontSize: 12, color: "#64748b", marginTop: 3 }}>
                                {marketIaCredits
                                  ? `Disponível: ${marketIaCredits.credits_remaining} / ${marketIaCredits.credits_total} neste mês`
                                  : "Carregando saldo mensal..."}
                              </div>
                              {!!marketIaCredits?.one_time_credits && (
                                <div style={{ fontSize: 11, color: "#2563eb", marginTop: 3 }}>
                                  Inclui {marketIaCredits.one_time_credits} crédito{marketIaCredits.one_time_credits === 1 ? "" : "s"} avulso{marketIaCredits.one_time_credits === 1 ? "" : "s"}.
                                </div>
                              )}
                            </div>
                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                              <input
                                type="number"
                                value={marketIaCreditsToAdd}
                                onChange={(e) => setMarketIaCreditsToAdd(e.target.value)}
                                placeholder="Ex: 5 ou -2"
                                style={{ width: 110, padding: "8px 10px", border: "1px solid #bfdbfe", borderRadius: 8, fontSize: 14, outline: "none" }}
                              />
                              <button
                                onClick={() => handleAddMarketIaCredits(user)}
                                disabled={!marketIaCreditsToAdd || marketIaCreditsToAdd === "0"}
                                style={{ padding: "8px 16px", backgroundColor: "#2563eb", color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: !marketIaCreditsToAdd || marketIaCreditsToAdd === "0" ? 0.5 : 1 }}
                              >{t("adm_apply")}</button>
                            </div>
                          </div>
                        </div>

                        {/* ── Créditos Ideal.BI ── */}
                        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 12, padding: 16 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: GOLD, textTransform: "uppercase" as const, letterSpacing: 0.8, marginBottom: 10 }}>Ideal.BI — {t("adm_credits_label")}</div>

                          {/* Consultas de IA */}
                          <div style={{ marginBottom: 14 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>⚡ Buscas na base Ideal.BI</div>
                                <div style={{ fontSize: 11, color: "#8a93a2" }}>
                                  {userCredits
                                    ? `Disponível: ${userCredits.credits_remaining} / ${userCredits.credits_total} este mês`
                                    : "Carregando..."}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                              <input
                                type="number"
                                value={creditsToAdd}
                                onChange={(e) => setCreditsToAdd(e.target.value)}
                                placeholder="Ex: 5 ou -2"
                                style={{ width: 110, padding: "8px 10px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none" }}
                              />
                              <button
                                onClick={() => handleAddCredits(user)}
                                disabled={!creditsToAdd || creditsToAdd === "0"}
                                style={{ padding: "8px 16px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: !creditsToAdd || creditsToAdd === "0" ? 0.5 : 1 }}
                              >{t("adm_apply")}</button>
                            </div>
                          </div>

                          {/* Divider */}
                          <div style={{ borderTop: "1px solid #f0f0ee", marginBottom: 14 }} />

                          {/* Consultas Especiais (Revelar Dados) */}
                          <div>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>🔓 {t("adm_special_queries")}</div>
                                <div style={{ fontSize: 11, color: "#8a93a2" }}>
                                  {userRevealCredits
                                    ? `Disponível: ${userRevealCredits.credits_remaining} / ${userRevealCredits.credits_total} este mês`
                                    : "Carregando..."}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                              <input
                                type="number"
                                value={revealCreditsToAdd}
                                onChange={(e) => setRevealCreditsToAdd(e.target.value)}
                                placeholder="Ex: 3 ou -1"
                                style={{ width: 110, padding: "8px 10px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none" }}
                              />
                              <button
                                onClick={() => handleAddRevealCredits(user)}
                                disabled={!revealCreditsToAdd || revealCreditsToAdd === "0"}
                                style={{ padding: "8px 16px", backgroundColor: NAVY, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", opacity: !revealCreditsToAdd || revealCreditsToAdd === "0" ? 0.5 : 1 }}
                              >{t("adm_apply")}</button>
                            </div>
                          </div>

                          <div style={{ fontSize: 11, color: "#aaa", marginTop: 10 }}>{t("adm_credits_hint")}</div>
                        </div>

                        <div style={{ backgroundColor: "#fff", border: "1px solid #fca5a5", borderRadius: 12, padding: 16 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "#dc2626", marginBottom: 12 }}>⚠ {t("adm_danger_zone")}</div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {profile?.is_admin && (
                              <button type="button" onClick={() => setPasswordUser(user)}
                                disabled={actionLoading}
                                style={{ padding: "8px 16px", backgroundColor: "#f1f5f9", color: NAVY, border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                                {t("adm_temp_title")}
                              </button>
                            )}
                            <button
                              onClick={() => handleBan(user)}
                              disabled={actionLoading}
                              style={{ padding: "8px 16px", backgroundColor: user.is_banned ? "#dcfce7" : "#fef2f2", color: user.is_banned ? "#16a34a" : "#dc2626", border: `1px solid ${user.is_banned ? "#86efac" : "#fca5a5"}`, borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                            >{user.is_banned ? t("adm_unban") : t("adm_ban")}</button>
                            <button
                              onClick={() => handleShadowban(user)}
                              disabled={actionLoading}
                              style={{ padding: "8px 16px", backgroundColor: user.is_shadowbanned ? "#f0fdf4" : "#f9fafb", color: user.is_shadowbanned ? "#16a34a" : "#374151", border: "1px solid #e5e7eb", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                            >{user.is_shadowbanned ? t("adm_remove_shadow") : t("adm_shadowban")}</button>
                            <button
                              onClick={() => handleResetPassword(user)}
                              disabled={actionLoading}
                              style={{ padding: "8px 16px", backgroundColor: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                            >🔗 {t("adm_reset_password")}</button>
                            <button
                              onClick={() => handleDeleteUser(user)}
                              disabled={actionLoading}
                              style={{ padding: "8px 16px", backgroundColor: "#fee2e2", color: "#dc2626", border: "1px solid #fca5a5", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                            >🗑 {t("adm_delete_user")}</button>
                          </div>
                          {resetLinkMsg && (
                            <div style={{ marginTop: 12, padding: "10px 14px", backgroundColor: resetLinkMsg.type === "success" ? "#f0fdf4" : "#fef2f2", border: `1px solid ${resetLinkMsg.type === "success" ? "#86efac" : "#fca5a5"}`, borderRadius: 8 }}>
                              {resetLinkMsg.type === "success" ? (
                                <>
                                  <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 700, marginBottom: 6 }}>{t("adm_reset_link_generated")}</div>
                                  <div style={{ fontSize: 11, color: "#374151", wordBreak: "break-all", fontFamily: "monospace", backgroundColor: "#fff", padding: "6px 8px", borderRadius: 6, border: "1px solid #e8eaed" }}>
                                    {resetLinkMsg.text}
                                  </div>
                                  <button
                                    onClick={() => navigator.clipboard.writeText(resetLinkMsg.text)}
                                    style={{ marginTop: 6, padding: "4px 10px", fontSize: 11, backgroundColor: "#16a34a", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer", fontWeight: 600 }}
                                  >{t("adm_copy")}</button>
                                </>
                              ) : (
                                <div style={{ fontSize: 12, color: "#dc2626" }}>{resetLinkMsg.text}</div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
      {passwordUser && <TemporaryPasswordDialog key={passwordUser.id} user={passwordUser} onClose={() => setPasswordUser(null)} />}
      <CrmEmailComposer
        open={emailOpen}
        onOpenChange={setEmailOpen}
        recipient={emailContext.recipient}
        filters={emailContext.filters}
        filterLabels={emailContext.filterLabels}
      />
    </AdminShell>
  );
}
