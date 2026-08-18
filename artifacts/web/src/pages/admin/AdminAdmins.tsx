import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { getCachedSession } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDate as _fmtDate } from "@/lib/formatLocale";

const lang = i18n.language;

const GOLD = "#c9a84c";
const NAVY = "#0d1b2a";
const BASE_INVITE_URL = "https://www.ibhub.com.br/cadastro?ref=";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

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

  useEffect(() => { void fetchAdmins(); void fetchLinks(); }, [fetchAdmins, fetchLinks]);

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
            onClick={() => { void fetchAdmins(); void fetchLinks(); }}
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
              <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#aaa" }}>🔍</span>
              <input
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={t("adm_search_user_placeholder")}
                style={{ width: "100%", padding: "10px 12px 10px 36px", border: "1px solid #e8eaed", borderRadius: 10, fontSize: 14, outline: "none", boxSizing: "border-box" }}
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
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={t("adm_campaign_name_placeholder")}
                  style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 13, outline: "none", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: "0.5px" }}>{t("adm_custom_code_label")}</label>
                <input
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20))}
                  placeholder={t("adm_custom_code_placeholder")}
                  style={{ display: "block", width: "100%", marginTop: 4, padding: "9px 12px", border: "1px solid #e8eaed", borderRadius: 8, fontSize: 13, outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#8a93a2", textTransform: "uppercase", letterSpacing: "0.5px" }}>{t("adm_description_label")}</label>
              <input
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
                      >{deletingId === link.id ? "..." : "🗑"}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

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
                        ativo:     { bg: "#f0fdf4", text: "#16a34a", label: "Pagante" },
                        trial:     { bg: "#fffbeb", text: "#d97706", label: "Trial" },
                        cancelado: { bg: "#fef2f2", text: "#dc2626", label: "Cancelado" },
                        vencido:   { bg: "#fef2f2", text: "#dc2626", label: "Vencido" },
                        em_atraso: { bg: "#fff7ed", text: "#ea580c", label: "Em atraso" },
                      };
                      const sc = statusColor[u.status] ?? statusColor.gratuito;
                      return (
                        <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", backgroundColor: "#fafbfc", border: "1px solid #e8eaed", borderRadius: 10 }}>
                          <Avatar name={u.full_name} size={36} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {u.full_name ?? u.username ?? "Usuário"}
                            </div>
                            <div style={{ fontSize: 11, color: "#8a93a2", marginTop: 1 }}>{u.plan_name}</div>
                          </div>
                          <span style={{ padding: "3px 9px", backgroundColor: sc.bg, color: sc.text, borderRadius: 20, fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{sc.label}</span>
                          <span style={{ fontSize: 11, color: "#c0c4cd", flexShrink: 0 }}>{fmtDate(u.created_at)}</span>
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
    </AdminShell>
  );
}
