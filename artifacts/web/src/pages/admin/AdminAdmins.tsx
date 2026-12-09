import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { getCachedSession } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDate as _fmtDate } from "@/lib/formatLocale";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { useAuth } from "@/context/AuthContext";
import { useLocation } from "wouter";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BASE_INVITE_URL = "https://www.ibhub.com.br/cadastro?ref=";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

const AVAILABLE_PERMISSIONS = [
  { id: "admin.dashboard", label: "Dashboard", desc: "Acessar o dashboard administrativo" },
  { id: "admin.logs", label: "Logs", desc: "Acessar os logs de atividade" },
  { id: "admin.momentos", label: "Momentos", desc: "Gerenciar momentos" },
  { id: "admin.eventos", label: "Eventos", desc: "Gerenciar eventos" },
  { id: "admin.marketplace", label: "Marketplace", desc: "Gerenciar marketplace" },
  { id: "admin.wine_import", label: "Importação de vinhos", desc: "Gerenciar importação de vinhos" },
  { id: "admin.market", label: "Mercado", desc: "Gerenciar mercado" },
  { id: "admin.market_ai_credits", label: "Créditos IA", desc: "Gerenciar créditos da IA de mercado" },
  { id: "admin.market_ai", label: "IA de Mercado", desc: "Acessar a IA de mercado" },
  { id: "admin.market_ai_audit", label: "Auditoria da IA", desc: "Auditar a IA de mercado" },
  { id: "admin.market_ai_feedback", label: "Feedback da IA", desc: "Gerenciar feedback da IA" },
  { id: "admin.companies_feed", label: "Feed de empresas", desc: "Gerenciar feed de empresas" },
  { id: "admin.articles", label: "Artigos", desc: "Gerenciar artigos" },
  { id: "admin.presentation_slides", label: "Slides", desc: "Gerenciar slides" },
  { id: "admin.publications", label: "Publicações", desc: "Gerenciar publicações" },
  { id: "admin.moderation", label: "Moderação", desc: "Gerenciar moderação" },
  { id: "admin.campaigns", label: "Campanhas", desc: "Gerenciar campanhas" },
  { id: "admin.crm_users", label: "CRM usuários", desc: "Gerenciar usuários do CRM" },
  { id: "admin.event_registrations", label: "Inscrições", desc: "Gerenciar inscrições" },
  { id: "admin.crm_companies", label: "CRM empresas", desc: "Gerenciar empresas do CRM" },
  { id: "admin.badges", label: "Badges", desc: "Gerenciar badges" },
  { id: "admin.referrals", label: "Indicações", desc: "Gerenciar indicações" },
  { id: "finance.read", label: "Acessar Financeiro", desc: "Visualizar finanças e pagamentos" },
  { id: "finance.manage", label: "Gerenciar assinaturas", desc: "Gerenciar planos e faturamento" },
  { id: "admin.plan_builder", label: "Construtor de planos", desc: "Gerenciar planos" },
  { id: "admin.enterprise_leads", label: "Leads empresarial", desc: "Gerenciar leads empresarial" },
  { id: "admin.communication", label: "Comunicação", desc: "Gerenciar comunicação" },
  { id: "admin.settings", label: "Configurações", desc: "Gerenciar configurações" }
];

interface RoleUser {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url?: string | null;
  username?: string | null;
}

interface AdminRole {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  users: RoleUser[];
}

interface AdminProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  email: string | null;
  is_admin?: boolean;
}

interface InviteLink {
  id: string;
  code: string;
  label: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  signups: number;
}

type StatusLabel = "gratuito" | "ativo" | "trial" | "cancelado" | "vencido" | "em_atraso";

interface LinkUser {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  username: string | null;
  plan_name: string;
  status: StatusLabel;
  created_at: string;
}

interface LinkStats {
  link: InviteLink;
  total: number;
  free: number;
  active: number;
  trial: number;
  churn: number;
  users: LinkUser[];
}

async function authFetch(path: string, options: RequestInit = {}) {
  const session = await getCachedSession();
  return fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}`, ...(options.headers ?? {}) },
  });
}

function Avatar({ name, size = 40 }: { name: string | null; size?: number }) {
  const initial = (name ?? "?").split(" ").map((w) => w[0] ?? "").slice(0, 2).join("").toUpperCase();
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", backgroundColor: `${GOLD}22`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <span style={{ color: GOLD, fontSize: size * 0.35, fontWeight: 700 }}>{initial}</span>
    </div>
  );
}

function fmtDate(iso: string) {
  return _fmtDate(iso, { day: "2-digit", month: "short", year: "numeric" }, lang);
}

export default function AdminAdmins() {
  const { t } = useTranslation();
  const { is_super_admin, isLoading: accessLoading } = useAdminAccess();
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!accessLoading && !is_super_admin) {
      setLocation("/admin");
    }
  }, [accessLoading, is_super_admin, setLocation]);

  // ── Admins state ──────────────────────────────────────────────────────────
  const [admins, setAdmins] = useState<AdminProfile[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<AdminProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [granting, setGranting] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Invite links state ────────────────────────────────────────────────────
  const [links, setLinks] = useState<InviteLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [statsLink, setStatsLink] = useState<InviteLink | null>(null);
  const [stats, setStats] = useState<LinkStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // ── Roles state ───────────────────────────────────────────────────────────
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [editingRole, setEditingRole] = useState<AdminRole | null>(null);
  const [roleFormName, setRoleFormName] = useState("");
  const [roleFormDesc, setRoleFormDesc] = useState("");
  const [roleFormPerms, setRoleFormPerms] = useState<string[]>([]);
  const [savingRole, setSavingRole] = useState(false);
  const [roleSearchQueries, setRoleSearchQueries] = useState<Record<string, string>>({});
  const [roleSearchResults, setRoleSearchResults] = useState<Record<string, AdminProfile[]>>({});
  const [roleSearching, setRoleSearching] = useState<Record<string, boolean>>({});
  const [assigningRole, setAssigningRole] = useState<{roleId: string, userId: string} | null>(null);
  const [removingRole, setRemovingRole] = useState<{roleId: string, userId: string} | null>(null);
  const roleSearchTimer = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // ── Admin fetch ───────────────────────────────────────────────────────────
  const fetchAdmins = useCallback(async () => {
    setLoadingAdmins(true);
    setFetchError(null);
    try {
      const res = await authFetch("/admin/admin-list");
      if (res.ok) {
        const json = await res.json() as { admins?: AdminProfile[] };
        setAdmins(json.admins ?? []);
      } else {
        const json = await res.json().catch(() => ({})) as { error?: string };
        setFetchError(json.error ?? "Erro ao carregar admins.");
      }
    } catch {
      setFetchError(t("adm_connection_error"));
    }
    setLoadingAdmins(false);
  }, [t]);

  // ── Invite links fetch ────────────────────────────────────────────────────
  const fetchLinks = useCallback(async () => {
    setLoadingLinks(true);
    setLinkError(null);
    try {
      const res = await authFetch("/admin/invite-links");
      if (res.ok) {
        const json = await res.json() as { links?: InviteLink[] };
        setLinks(json.links ?? []);
      } else {
        const json = await res.json().catch(() => ({})) as { error?: string };
        setLinkError(json.error ?? "Erro ao carregar links.");
      }
    } catch {
      setLinkError(t("adm_connection_error"));
    }
    setLoadingLinks(false);
  }, [t]);

  // ── Roles fetch ───────────────────────────────────────────────────────────
  const fetchRoles = useCallback(async () => {
    setLoadingRoles(true);
    try {
      const res = await authFetch("/admin/access/roles");
      if (res.ok) {
        const json = await res.json() as { roles?: AdminRole[] };
        setRoles(json.roles ?? []);
      } else {
        setRoleError("Erro ao carregar funções.");
      }
    } catch {
      setRoleError("Erro de conexão.");
    }
    setLoadingRoles(false);
  }, []);

  useEffect(() => {
    if (is_super_admin) {
      void fetchAdmins();
      void fetchLinks();
      void fetchRoles();
    }
  }, [fetchAdmins, fetchLinks, fetchRoles, is_super_admin]);

  // ── Admin search ──────────────────────────────────────────────────────────
  const runSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const res = await authFetch(`/admin/search-users?q=${encodeURIComponent(q.trim())}`);
      if (res.ok) {
        const json = await res.json() as { users?: AdminProfile[] };
        setSearchResults(json.users ?? []);
      }
    } catch {}
    setSearching(false);
  }, []);

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => runSearch(text), 400);
  };

  const handleGrant = async (user: AdminProfile) => {
    if (!confirm(`${t("adm_grant_admin_confirm")} "${user.full_name ?? user.email}"?`)) return;
    setGranting(user.id);
    try {
      const res = await authFetch("/admin/grant-admin", { method: "POST", body: JSON.stringify({ userId: user.id }) });
      const json = await res.json() as { error?: string };
      if (res.ok) {
        alert(`${user.full_name ?? t("adm_user")} ${t("adm_admin_granted")}`);
        setSearchQuery("");
        setSearchResults([]);
        void fetchAdmins();
      } else {
        alert(json.error ?? t("adm_grant_access_error"));
      }
    } catch {
      alert(t("adm_connection_error"));
    }
    setGranting(null);
  };

  const handleRevoke = async (user: AdminProfile) => {
    if (!confirm(`${t("adm_revoke_admin_confirm")} "${user.full_name ?? user.email}"?`)) return;
    setRevoking(user.id);
    try {
      const res = await authFetch("/admin/revoke-admin", { method: "POST", body: JSON.stringify({ userId: user.id }) });
      const json = await res.json() as { error?: string };
      if (res.ok) {
        alert(`${t("adm_access_removed")} ${user.full_name ?? t("adm_user")}.`);
        void fetchAdmins();
      } else {
        alert(json.error ?? t("adm_revoke_access_error"));
      }
    } catch {
      alert(t("adm_connection_error"));
    }
    setRevoking(null);
  };

  // ── Roles CRUD ────────────────────────────────────────────────────────────
  const handleOpenCreateRole = () => {
    setRoleFormName("");
    setRoleFormDesc("");
    setRoleFormPerms([]);
    setEditingRole(null);
    setIsCreatingRole(true);
  };

  const handleOpenEditRole = (role: AdminRole) => {
    setRoleFormName(role.name);
    setRoleFormDesc(role.description || "");
    setRoleFormPerms(role.permissions);
    setEditingRole(role);
    setIsCreatingRole(true);
  };

  const handleSaveRole = async () => {
    if (!roleFormName.trim()) return;
    setSavingRole(true);
    try {
      const isEdit = !!editingRole;
      const url = isEdit ? `/admin/access/roles/${editingRole.id}` : "/admin/access/roles";
      const method = isEdit ? "PATCH" : "POST";
      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          name: roleFormName.trim(),
          description: roleFormDesc.trim() || undefined,
          permissions: roleFormPerms
        })
      });
      if (res.ok) {
        await fetchRoles();
        setIsCreatingRole(false);
      } else {
        alert("Erro ao salvar função.");
      }
    } catch {
      alert("Falha de conexão.");
    }
    setSavingRole(false);
  };

  const handleDeleteRole = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir esta função? Todos os usuários perderão este acesso.")) return;
    try {
      const res = await authFetch(`/admin/access/roles/${id}`, { method: "DELETE" });
      if (res.ok) {
        await fetchRoles();
      } else {
        alert("Erro ao excluir função.");
      }
    } catch {
      alert("Falha de conexão.");
    }
  };

  const handleRoleSearchChange = (roleId: string, text: string) => {
    setRoleSearchQueries(prev => ({ ...prev, [roleId]: text }));
    if (roleSearchTimer.current[roleId]) clearTimeout(roleSearchTimer.current[roleId]);

    roleSearchTimer.current[roleId] = setTimeout(async () => {
      if (text.trim().length < 2) {
        setRoleSearchResults(prev => ({ ...prev, [roleId]: [] }));
        return;
      }
      setRoleSearching(prev => ({ ...prev, [roleId]: true }));
      try {
        const res = await authFetch(`/admin/search-users?q=${encodeURIComponent(text.trim())}`);
        if (res.ok) {
          const json = await res.json() as { users?: AdminProfile[] };
          setRoleSearchResults(prev => ({ ...prev, [roleId]: json.users ?? [] }));
        }
      } catch {}
      setRoleSearching(prev => ({ ...prev, [roleId]: false }));
    }, 400);
  };

  const handleAssignRole = async (roleId: string, user: AdminProfile) => {
    setAssigningRole({ roleId, userId: user.id });
    try {
      const res = await authFetch(`/admin/access/roles/${roleId}/users`, {
        method: "POST",
        body: JSON.stringify({ user_id: user.id })
      });
      if (res.ok) {
        setRoleSearchQueries(prev => ({ ...prev, [roleId]: "" }));
        setRoleSearchResults(prev => ({ ...prev, [roleId]: [] }));
        await fetchRoles();
      } else {
        const json = await res.json().catch(() => ({}));
        alert((json as any).error || "Erro ao atribuir usuário.");
      }
    } catch {
      alert("Erro de conexão.");
    }
    setAssigningRole(null);
  };

  const handleRemoveRole = async (roleId: string, userId: string) => {
    if (!confirm("Remover usuário desta função?")) return;
    setRemovingRole({ roleId, userId });
    try {
      const res = await authFetch(`/admin/access/roles/${roleId}/users/${userId}`, { method: "DELETE" });
      if (res.ok) {
        await fetchRoles();
      } else {
        alert("Erro ao remover usuário.");
      }
    } catch {
      alert("Falha de conexão.");
    }
    setRemovingRole(null);
  };

  // ── Invite link CRUD ──────────────────────────────────────────────────────
  const handleCreateLink = async () => {
    if (!newLabel.trim()) { setCreateError(t("adm_campaign_name_required")); return; }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await authFetch("/admin/invite-links", {
        method: "POST",
        body: JSON.stringify({ label: newLabel.trim(), code: newCode.trim() || undefined, description: newDesc.trim() || undefined }),
      });
      const json = await res.json() as { link?: InviteLink; error?: string };
      if (res.ok) {
        setNewLabel(""); setNewCode(""); setNewDesc("");
        void fetchLinks();
      } else {
        setCreateError(json.error ?? "Erro ao criar link.");
      }
    } catch {
      setCreateError("Falha de conexão.");
    }
    setCreating(false);
  };

  const handleDeleteLink = async (link: InviteLink) => {
    if (!confirm(`${t("adm_delete_link_confirm")} "${link.label}" (${link.code})?\n\n${link.signups} ${t("adm_delete_link_history")}`)) return;
    setDeletingId(link.id);
    try {
      const res = await authFetch(`/admin/invite-links/${link.id}`, { method: "DELETE" });
      if (res.ok) void fetchLinks();
      else alert((await res.json().catch(() => ({} as { error?: string }))).error ?? "Erro ao excluir.");
    } catch {
      alert("Falha de conexão.");
    }
    setDeletingId(null);
  };

  const copyLink = (code: string) => {
    const url = `${BASE_INVITE_URL}${code}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    });
  };

  const openStats = async (link: InviteLink) => {
    setStatsLink(link);
    setStats(null);
    setLoadingStats(true);
    try {
      const res = await authFetch(`/admin/invite-links/${link.code}/stats`);
      if (res.ok) setStats(await res.json() as LinkStats);
    } catch {}
    setLoadingStats(false);
  };

  const totalSignups = links.reduce((s, l) => s + l.signups, 0);

  if (!is_super_admin) return null;

  return (
    <AdminShell>
      <div style={{ maxWidth: 1060, margin: "0 auto", padding: "24px 16px" }}>

        {/* Page header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 28 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>{t("adm_admins_title")}</h1>
            <p style={{ fontSize: 14, color: "#8a93a2", margin: 0 }}>{t("adm_admins_subtitle")}</p>
          </div>
          <button
            onClick={() => { void fetchAdmins(); void fetchLinks(); void fetchRoles(); }}
            style={{ padding: "8px 16px", backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: NAVY }}
          >↻</button>
        </div>

        {/* ── Admin management grid ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, marginBottom: 28 }}>
          <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 22 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 16 }}>{t("adm_current_admins")}</div>
            {loadingAdmins ? (
              <div style={{ textAlign: "center", padding: 40, color: "#aaa" }}>{t("adm_loading")}</div>
            ) : fetchError ? (
              <div style={{ padding: 16, backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 10, color: "#dc2626", fontSize: 13 }}>{fetchError}</div>
            ) : admins.length === 0 ? (
              <div style={{ textAlign: "center", padding: 40, color: "#aaa" }}>{t("adm_no_admins")}</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {admins.map((admin) => (
                  <div key={admin.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", backgroundColor: "#fafbfc", border: "1px solid #e8eaed", borderRadius: 12 }}>
                    <Avatar name={admin.full_name} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{admin.full_name ?? "—"}</div>
                      <div style={{ fontSize: 12, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{admin.email ?? `@${admin.username ?? "—"}`}</div>
                    </div>
                    <button
                      onClick={() => handleRevoke(admin)}
                      disabled={revoking === admin.id}
                      style={{ padding: "6px 12px", backgroundColor: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5", borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
                    >{revoking === admin.id ? "..." : t("adm_revoke_access")}</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 22 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, marginBottom: 16 }}>{t("adm_add_admin")}</div>
            <div style={{ position: "relative", marginBottom: 16 }}>
              <input aria-label={t("adm_search_user_placeholder")}
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={t("adm_search_user_placeholder")}
                style={{ width: "100%", padding: "10px 12px", border: "1px solid #e8eaed", borderRadius: 10, fontSize: 14, outline: "none", boxSizing: "border-box" }}
              />
            </div>
            {searching && <div style={{ textAlign: "center", padding: 20, color: "#aaa", fontSize: 13 }}>{t("adm_searching")}</div>}
            {searchResults.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {searchResults.map((u) => (
                  <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", backgroundColor: "#fafbfc", border: "1px solid #e8eaed", borderRadius: 10 }}>
                    <Avatar name={u.full_name} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.full_name ?? "—"}</div>
                      <div style={{ fontSize: 12, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.email ?? `@${u.username ?? "—"}`}</div>
                    </div>
                    <button
                      onClick={() => handleGrant(u)}
                      disabled={granting === u.id}
                      style={{ padding: "6px 12px", backgroundColor: `${GOLD}18`, color: GOLD, border: `1px solid ${GOLD}44`, borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
                    >{granting === u.id ? "..." : t("adm_grant_access")}</button>
                  </div>
                ))}
              </div>
            )}
            {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
              <div style={{ textAlign: "center", padding: 20, color: "#aaa", fontSize: 13 }}>{t("adm_no_user_found")}</div>
            )}
          </div>
        </div>

        {/* ── Roles management section ── */}
        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 24, marginBottom: 28 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: NAVY }}>Funções de Acesso (Roles)</div>
              <div style={{ fontSize: 13, color: "#8a93a2", marginTop: 2 }}>
                Crie funções customizadas para conceder acesso restrito a áreas específicas do painel.
              </div>
            </div>
            <button
              onClick={handleOpenCreateRole}
              style={{ padding: "8px 16px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >+ Nova Função</button>
          </div>

          {loadingRoles ? (
            <div style={{ textAlign: "center", padding: 32, color: "#aaa" }}>Carregando funções...</div>
          ) : roleError ? (
            <div style={{ padding: 16, backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 10, color: "#dc2626", fontSize: 13 }}>{roleError}</div>
          ) : roles.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, color: "#aaa", fontSize: 14 }}>Nenhuma função criada.</div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 16 }}>
              {roles.map(role => (
                <div key={role.id} style={{ border: "1px solid #e8eaed", borderRadius: 12, padding: 18, display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>{role.name}</div>
                      {role.description && <div style={{ fontSize: 13, color: "#8a93a2", marginTop: 4 }}>{role.description}</div>}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => handleOpenEditRole(role)} style={{ padding: 6, background: "none", border: "none", color: "#8a93a2", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Editar</button>
                      <button onClick={() => handleDeleteRole(role.id)} style={{ padding: 6, background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Excluir</button>
                    </div>
                  </div>

                  <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Permissões</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {role.permissions.map(perm => {
                        const info = AVAILABLE_PERMISSIONS.find(p => p.id === perm);
                        return (
                          <span key={perm} style={{ fontSize: 11, fontWeight: 600, backgroundColor: `${GOLD}15`, color: GOLD, padding: "4px 8px", borderRadius: 6 }}>
                            {info?.label || perm}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ borderTop: "1px solid #e8eaed", paddingTop: 16, marginTop: "auto" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 }}>Membros ({role.users?.length || 0})</div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                      {(role.users || []).map(u => (
                        <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 8, backgroundColor: "#fafbfc", padding: "6px 8px", borderRadius: 8 }}>
                          <Avatar name={u.full_name} size={24} />
                          <div style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {u.full_name || u.email}
                          </div>
                          <button
                            onClick={() => handleRemoveRole(role.id, u.id)}
                            disabled={removingRole?.roleId === role.id && removingRole?.userId === u.id}
                            style={{ background: "none", border: "none", color: "#dc2626", cursor: "pointer", fontSize: 16, padding: 4 }}
                          >×</button>
                        </div>
                      ))}
                    </div>

                    <div style={{ position: "relative" }}>
                      <input aria-label="Buscar e adicionar usuário..."
                        value={roleSearchQueries[role.id] || ""}
                        onChange={(e) => handleRoleSearchChange(role.id, e.target.value)}
                        placeholder="Buscar e adicionar usuário..."
                        style={{ width: "100%", padding: "8px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 12, outline: "none", boxSizing: "border-box" }}
                      />
                    </div>

                    {roleSearching[role.id] && <div style={{ fontSize: 11, color: "#aaa", textAlign: "center", padding: 8 }}>Buscando...</div>}

                    {(roleSearchResults[role.id] || []).length > 0 && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6, maxHeight: 180, overflowY: "auto", backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 8, padding: 6, position: "absolute", zIndex: 10, width: "calc(100% - 38px)", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
                        {(roleSearchResults[role.id] || []).map(u => (
                          <div key={u.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 8px", backgroundColor: "#fafbfc", borderRadius: 6 }}>
                            <div style={{ minWidth: 0, flex: 1, paddingRight: 8 }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.full_name || "—"}</div>
                              <div style={{ fontSize: 10, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.email}</div>
                            </div>
                            <button
                              onClick={() => handleAssignRole(role.id, u)}
                              disabled={assigningRole?.roleId === role.id && assigningRole?.userId === u.id}
                              style={{ padding: "4px 8px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 4, fontSize: 10, fontWeight: 700, cursor: "pointer", flexShrink: 0 }}
                            >Adicionar</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Invite Links section ── */}
        <div style={{ backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 14, padding: 24 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: NAVY }}>{t("adm_invite_links_title")}</div>
              <div style={{ fontSize: 13, color: "#8a93a2", marginTop: 2 }}>
                {t("adm_invite_links_desc")}
              </div>
            </div>
            {links.length > 0 && (
              <div style={{ display: "flex", gap: 12, flexShrink: 0, marginLeft: 16 }}>
                <div style={{ textAlign: "center", padding: "8px 16px", backgroundColor: `${GOLD}11`, borderRadius: 10, border: `1px solid ${GOLD}33` }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: GOLD }}>{links.length}</div>
                  <div style={{ fontSize: 11, color: "#8a93a2", fontWeight: 600 }}>{t("adm_links")}</div>
                </div>
                <div style={{ textAlign: "center", padding: "8px 16px", backgroundColor: "#f0fdf4", borderRadius: 10, border: "1px solid #bbf7d0" }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: "#16a34a" }}>{totalSignups}</div>
                  <div style={{ fontSize: 11, color: "#8a93a2", fontWeight: 600 }}>{t("adm_signups")}</div>
                </div>
              </div>
            )}
          </div>

          <div style={{ borderTop: "1px solid #f1f3f5", margin: "16px 0" }} />

          {/* Create form */}
          <div style={{ backgroundColor: "#fafbfc", border: "1px solid #e8eaed", borderRadius: 12, padding: 18, marginBottom: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 12 }}>{t("adm_new_link")}</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: "0.5px" }}>{t("adm_campaign_name_label")}</label>
                <input aria-label={t("adm_campaign_name_placeholder")}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={t("adm_campaign_name_placeholder")}
                  style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: "0.5px" }}>{t("adm_custom_code_label")}</label>
                <input aria-label={t("adm_custom_code_placeholder")}
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20))}
                  placeholder={t("adm_custom_code_placeholder")}
                  style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 13, outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: "0.5px" }}>{t("adm_description_label")}</label>
              <input aria-label={t("adm_description_placeholder")}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={t("adm_description_placeholder")}
                style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 13, outline: "none", boxSizing: "border-box" }}
              />
            </div>
            {createError && (
              <div style={{ padding: "8px 12px", backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 8, color: "#dc2626", fontSize: 12, marginBottom: 10 }}>{createError}</div>
            )}
            <button
              onClick={handleCreateLink}
              disabled={creating || !newLabel.trim()}
              style={{ padding: "10px 22px", backgroundColor: creating || !newLabel.trim() ? "#e8eaed" : GOLD, color: creating || !newLabel.trim() ? "#aaa" : "#fff", border: "none", borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: creating || !newLabel.trim() ? "not-allowed" : "pointer" }}
            >{creating ? t("adm_creating_link") : t("adm_create_link")}</button>
          </div>

          {/* Links list */}
          {loadingLinks ? (
            <div style={{ textAlign: "center", padding: 32, color: "#aaa" }}>{t("adm_loading_links")}</div>
          ) : linkError ? (
            <div style={{ padding: 16, backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 10, color: "#dc2626", fontSize: 13 }}>{linkError}</div>
          ) : links.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, color: "#aaa", fontSize: 14 }}>
              {t("adm_no_links")}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {links.map((link) => {
                const url = `${BASE_INVITE_URL}${link.code}`;
                const copied = copiedCode === link.code;
                const isSelected = statsLink?.id === link.id;
                return (
                  <div
                    key={link.id}
                    onClick={() => openStats(link)}
                    style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", backgroundColor: isSelected ? `${GOLD}08` : "#fafbfc", border: `1px solid ${isSelected ? GOLD : "#e8eaed"}`, borderRadius: 12, cursor: "pointer", transition: "border-color .15s" }}
                  >
                    {/* Signups badge */}
                    <div style={{ minWidth: 54, textAlign: "center", padding: "6px 0", backgroundColor: link.signups > 0 ? "#f0fdf4" : "#f8f9fa", borderRadius: 8, border: `1px solid ${link.signups > 0 ? "#bbf7d0" : "#e8eaed"}`, flexShrink: 0 }}>
                      <div style={{ fontSize: 18, fontWeight: 900, color: link.signups > 0 ? "#16a34a" : "#aaa" }}>{link.signups}</div>
                      <div style={{ fontSize: 10, color: "#8a93a2", fontWeight: 600 }}>{t("adm_signups")}</div>
                    </div>

                    {/* Label + code + URL */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{link.label}</div>
                      {link.description && <div style={{ fontSize: 12, color: "#8a93a2", marginTop: 1 }}>{link.description}</div>}
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                        <span style={{ fontFamily: "monospace", fontSize: 12, padding: "2px 8px", backgroundColor: `${GOLD}15`, color: GOLD, borderRadius: 5, fontWeight: 700 }}>{link.code}</span>
                        <span style={{ fontSize: 12, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{url}</span>
                      </div>
                    </div>

                    <div style={{ fontSize: 11, color: "#c0c4cd", flexShrink: 0 }}>{fmtDate(link.created_at)}</div>

                    {/* Actions */}
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => copyLink(link.code)}
                        title="Copiar link"
                        style={{ padding: "7px 12px", backgroundColor: copied ? "#f0fdf4" : "#fff", color: copied ? "#16a34a" : NAVY, border: `1px solid ${copied ? "#bbf7d0" : "#e8eaed"}`, borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
                      >{copied ? t("adm_copied") : t("adm_copy")}</button>
                      <button
                        onClick={() => handleDeleteLink(link)}
                        disabled={deletingId === link.id}
                        title="Excluir link"
                        style={{ padding: "7px 10px", backgroundColor: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: deletingId === link.id ? "not-allowed" : "pointer" }}
                      >{deletingId === link.id ? "..." : "Excluir"}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Role Creation/Edit Modal */}
      {isCreatingRole && (
        <div style={{ position: "fixed", inset: 0, zIndex: 300, backgroundColor: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ backgroundColor: "#fff", borderRadius: 16, width: "100%", maxWidth: 500, padding: 24, boxShadow: "0 12px 32px rgba(0,0,0,0.15)" }}>
            <div style={{ fontSize: 18, fontWeight: 900, color: NAVY, marginBottom: 16 }}>{editingRole ? "Editar Função" : "Nova Função de Acesso"}</div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#8a93a2", marginBottom: 6 }}>NOME DA FUNÇÃO</label>
              <input aria-label="Ex: Equipe Financeira"
                value={roleFormName}
                onChange={e => setRoleFormName(e.target.value)}
                placeholder="Ex: Equipe Financeira"
                style={{ width: "100%", padding: "10px 14px", border: "1px solid #e8eaed", borderRadius: 8, outline: "none", fontSize: 14 }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#8a93a2", marginBottom: 6 }}>DESCRIÇÃO (OPCIONAL)</label>
              <input aria-label="Ex: Acesso apenas às ferramentas de receita"
                value={roleFormDesc}
                onChange={e => setRoleFormDesc(e.target.value)}
                placeholder="Ex: Acesso apenas às ferramentas de receita"
                style={{ width: "100%", padding: "10px 14px", border: "1px solid #e8eaed", borderRadius: 8, outline: "none", fontSize: 14 }}
              />
            </div>

            <div style={{ marginBottom: 24 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#8a93a2", marginBottom: 8 }}>PERMISSÕES ATRIBUÍDAS</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {AVAILABLE_PERMISSIONS.map(p => {
                  const isSelected = roleFormPerms.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setRoleFormPerms(prev =>
                          isSelected ? prev.filter(x => x !== p.id) : [...prev, p.id]
                        )
                      }}
                      style={{
                        padding: "10px 14px",
                        border: `1px solid ${isSelected ? GOLD : "#e8eaed"}`,
                        borderRadius: 8,
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        cursor: "pointer",
                        backgroundColor: isSelected ? `${GOLD}11` : "#fff"
                      }}
                    >
                      <div style={{ width: 18, height: 18, borderRadius: 4, border: `2px solid ${isSelected ? GOLD : "#cbd5e1"}`, display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: isSelected ? GOLD : "transparent" }}>
                        {isSelected && <span style={{ color: "#fff", fontSize: 12, fontWeight: 900 }}>✓</span>}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: NAVY }}>{p.label}</div>
                        <div style={{ fontSize: 11, color: "#8a93a2" }}>{p.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
              <button
                onClick={() => setIsCreatingRole(false)}
                style={{ padding: "10px 16px", backgroundColor: "#f1f3f5", color: NAVY, border: "none", borderRadius: 8, fontWeight: 600, cursor: "pointer" }}
              >Cancelar</button>
              <button
                onClick={handleSaveRole}
                disabled={savingRole || !roleFormName.trim()}
                style={{ padding: "10px 20px", backgroundColor: (!roleFormName.trim() || savingRole) ? "#e8eaed" : GOLD, color: (!roleFormName.trim() || savingRole) ? "#aaa" : "#fff", border: "none", borderRadius: 8, fontWeight: 700, cursor: (!roleFormName.trim() || savingRole) ? "not-allowed" : "pointer" }}
              >{savingRole ? "Salvando..." : "Salvar Função"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Stats slide-in panel ── */}
      {statsLink && (
        <>
          {/* Backdrop */}
          <div
            onClick={() => { setStatsLink(null); setStats(null); }}
            style={{ position: "fixed", inset: 0, backgroundColor: "rgba(13,27,42,0.35)", zIndex: 100, backdropFilter: "blur(2px)" }}
          />
          {/* Panel */}
          <div style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 480, maxWidth: "95vw", backgroundColor: "#fff", zIndex: 101, boxShadow: "-4px 0 32px rgba(0,0,0,0.15)", display: "flex", flexDirection: "column", overflowY: "auto" }}>
            {/* Panel header */}
            <div style={{ padding: "20px 24px 16px", borderBottom: "1px solid #e8eaed", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 900, color: NAVY }}>{statsLink.label}</div>
                  {statsLink.description && <div style={{ fontSize: 13, color: "#8a93a2", marginTop: 2 }}>{statsLink.description}</div>}
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                    <span style={{ fontFamily: "monospace", fontSize: 12, padding: "3px 10px", backgroundColor: `${GOLD}15`, color: GOLD, borderRadius: 6, fontWeight: 700 }}>{statsLink.code}</span>
                    <button
                      onClick={() => copyLink(statsLink.code)}
                      style={{ padding: "3px 10px", backgroundColor: copiedCode === statsLink.code ? "#f0fdf4" : "#f8f9fa", color: copiedCode === statsLink.code ? "#16a34a" : "#8a93a2", border: "1px solid #e8eaed", borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                    >{copiedCode === statsLink.code ? t("adm_copied") : t("adm_copy_link")}</button>
                  </div>
                </div>
                <button
                  onClick={() => { setStatsLink(null); setStats(null); }}
                  style={{ padding: "6px 10px", backgroundColor: "#f8f9fa", border: "1px solid #e8eaed", borderRadius: 8, cursor: "pointer", fontSize: 16, color: "#8a93a2", flexShrink: 0 }}
                >✕</button>
              </div>
            </div>

            {/* Stats body */}
            <div style={{ padding: "20px 24px", flex: 1 }}>
              {loadingStats ? (
                <div style={{ textAlign: "center", padding: 48, color: "#aaa" }}>{t("adm_stats_loading")}</div>
              ) : !stats ? (
                <div style={{ textAlign: "center", padding: 48, color: "#dc2626" }}>{t("adm_stats_error")}</div>
              ) : (
                <>
                  {/* KPI grid */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 24 }}>
                    {[
                      { label: t("adm_total"), value: stats.total, bg: "#f8f9fa", border: "#e8eaed", color: NAVY },
                      { label: t("adm_free"), value: stats.free, bg: "#f8f9fa", border: "#e8eaed", color: "#8a93a2" },
                      { label: t("adm_paid"), value: stats.active + stats.trial, bg: "#f0fdf4", border: "#bbf7d0", color: "#16a34a" },
                      { label: t("adm_canceled"), value: stats.churn, bg: "#fef2f2", border: "#fca5a5", color: "#dc2626" },
                    ].map((kpi) => (
                      <div key={kpi.label} style={{ textAlign: "center", padding: "14px 8px", backgroundColor: kpi.bg, border: `1px solid ${kpi.border}`, borderRadius: 12 }}>
                        <div style={{ fontSize: 28, fontWeight: 900, color: kpi.color }}>{kpi.value}</div>
                        <div style={{ fontSize: 11, color: "#8a93a2", fontWeight: 600, marginTop: 2 }}>{kpi.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Conversion bar */}
                  {stats.total > 0 && (
                    <div style={{ marginBottom: 24 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#8a93a2", marginBottom: 6 }}>
                        <span>{t("adm_conversion")}</span>
                        <span style={{ fontWeight: 700, color: NAVY }}>{Math.round(((stats.active + stats.trial) / stats.total) * 100)}%</span>
                      </div>
                      <div style={{ height: 8, backgroundColor: "#f1f3f5", borderRadius: 99, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.round(((stats.active + stats.trial) / stats.total) * 100)}%`, backgroundColor: "#16a34a", borderRadius: 99, transition: "width .5s" }} />
                      </div>
                    </div>
                  )}

                  {/* User list */}
                  <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, marginBottom: 12 }}>
                    {stats.users.length > 0 ? `${stats.users.length} ${t("adm_signups")}` : t("adm_no_signups_yet")}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {stats.users.map((u) => {
                      const statusColor: Record<string, { bg: string; text: string; label: string }> = {
                        gratuito:  { bg: "#f1f3f5", text: "#8a93a2", label: "Gratuito" },
                        ativo:     { bg: "#f0fdf4", text: "#16a34a", label: "Ativo" },
                        trial:     { bg: "#e0f2fe", text: "#0284c7", label: "Trial" },
                        cancelado: { bg: "#fef2f2", text: "#dc2626", label: "Cancelado" },
                        vencido:   { bg: "#fef2f2", text: "#dc2626", label: "Vencido" },
                        em_atraso: { bg: "#fffbeb", text: "#d97706", label: "Atrasado" },
                      };
                      const st = statusColor[u.status] ?? statusColor.gratuito;
                      return (
                        <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", backgroundColor: "#fafbfc", border: "1px solid #e8eaed", borderRadius: 10 }}>
                          <Avatar name={u.full_name} size={32} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.full_name ?? "—"}</div>
                            <div style={{ fontSize: 11, color: "#8a93a2", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.plan_name}</div>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4, flexShrink: 0 }}>
                            <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 6px", backgroundColor: st.bg, color: st.text, borderRadius: 4, textTransform: "uppercase", letterSpacing: 0.5 }}>{st.label}</span>
                            <span style={{ fontSize: 10, color: "#c0c4cd" }}>{fmtDate(u.created_at)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Role Creation/Editing Modal Overlay */}
      {isCreatingRole && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(13,27,42,0.5)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(2px)" }}>
          <div style={{ backgroundColor: "#fff", borderRadius: 16, width: "100%", maxWidth: 520, boxShadow: "0 8px 32px rgba(0,0,0,0.15)", overflow: "hidden", display: "flex", flexDirection: "column", maxHeight: "90vh" }}>
            <div style={{ padding: "20px 24px", borderBottom: "1px solid #e8eaed", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: NAVY }}>{editingRole ? "Editar Função" : "Nova Função"}</div>
              <button onClick={() => setIsCreatingRole(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#8a93a2" }}>✕</button>
            </div>

            <div style={{ padding: "24px", overflowY: "auto" }}>
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: NAVY, marginBottom: 6 }}>Nome da Função</label>
                <input aria-label="Ex: Equipe Financeira"
                  value={roleFormName}
                  onChange={e => setRoleFormName(e.target.value)}
                  placeholder="Ex: Equipe Financeira"
                  style={{ width: "100%", padding: "10px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ marginBottom: 24 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: NAVY, marginBottom: 6 }}>Descrição (Opcional)</label>
                <input aria-label="Ex: Acesso restrito a relatórios e painel financeiro"
                  value={roleFormDesc}
                  onChange={e => setRoleFormDesc(e.target.value)}
                  placeholder="Ex: Acesso restrito a relatórios e painel financeiro"
                  style={{ width: "100%", padding: "10px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, outline: "none", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 12 }}>Permissões</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {AVAILABLE_PERMISSIONS.map(perm => {
                  const isChecked = roleFormPerms.includes(perm.id);
                  return (
                    <label key={perm.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 14px", border: `1px solid ${isChecked ? GOLD : "#e8eaed"}`, borderRadius: 10, backgroundColor: isChecked ? `${GOLD}0A` : "#fff", cursor: "pointer", transition: "all 0.15s" }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setRoleFormPerms(prev => {
                              const next = new Set([...prev, perm.id]);
                              if (perm.id === "finance.manage") next.add("finance.read");
                              return Array.from(next);
                            });
                          } else {
                            setRoleFormPerms(prev => {
                              const next = new Set(prev);
                              next.delete(perm.id);
                              if (perm.id === "finance.read") next.delete("finance.manage");
                              return Array.from(next);
                            });
                          }
                        }}
                        style={{ marginTop: 2, accentColor: GOLD, width: 16, height: 16, cursor: "pointer" }}
                      />
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{perm.label}</div>
                        <div style={{ fontSize: 12, color: "#8a93a2", marginTop: 2 }}>{perm.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ padding: "16px 24px", borderTop: "1px solid #e8eaed", backgroundColor: "#fafbfc", display: "flex", justifyContent: "flex-end", gap: 12 }}>
              <button
                onClick={() => setIsCreatingRole(false)}
                style={{ padding: "10px 16px", backgroundColor: "#fff", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 14, fontWeight: 600, color: NAVY, cursor: "pointer" }}
              >Cancelar</button>
              <button
                onClick={handleSaveRole}
                disabled={savingRole || !roleFormName.trim()}
                style={{ padding: "10px 20px", backgroundColor: savingRole || !roleFormName.trim() ? "#e8eaed" : GOLD, border: "none", borderRadius: 8, fontSize: 14, fontWeight: 700, color: savingRole || !roleFormName.trim() ? "#aaa" : "#fff", cursor: savingRole || !roleFormName.trim() ? "not-allowed" : "pointer" }}
              >{savingRole ? "Salvando..." : "Salvar Função"}</button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}