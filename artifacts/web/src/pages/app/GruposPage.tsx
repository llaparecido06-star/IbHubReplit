import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { usePermissions } from "@/context/PermissionsContext";
import { AppShell } from "@/components/layout/AppShell";
import {
  Group,
  fetchGroups,
  createGroup,
  joinGroup,
  leaveGroup,
  requestGroupJoinWeb,
} from "@/services/api";
import { fmtNumber } from "@/lib/formatLocale";
import { Icon } from "@/components/ui/Icon";
import { EmojiIcon } from "@/components/ui/Icon";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const WHITE  = "#ffffff";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

const CATEGORIES = ["Todos", "Exportação", "Sommelier", "Produção", "Importação", "Enoturismo", "Marketing", "Outros"];
const ACCESS_ICON: Record<string, string> = { aberto: "🌐", fechado: "🔒", restrito: "🛡️" };

const CATEGORY_COLORS: Record<string, string> = {
  Exportação: "#1d4ed8", Sommelier: "#722f37", Produção: "#15803d",
  Importação: "#7c3aed", Enoturismo: "#0e7490", Marketing: "#b45309", Outros: "#6b7280",
};

function getCategoryColor(cat: string) {
  return CATEGORY_COLORS[cat] ?? "#6b7280";
}

function GroupAvatar({ group }: { group: Group }) {
  if (group.avatar_url) {
    return <img src={group.avatar_url} alt={group.name} style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} />;
  }
  const color = getCategoryColor(group.category);
  const initials = group.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: color + "20", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 800, color }}>
      {initials || "G"}
    </div>
  );
}

function GroupCard({ group, userId, onJoin, onRequest, onLeave }: {
  group: Group;
  userId: string;
  onJoin: (id: string) => void;
  onRequest: (id: string) => void;
  onLeave: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy]     = useState(false);
  const [, setLocation]     = useLocation();
  const color = getCategoryColor(group.category);

  const handleJoin = async () => {
    if (busy) return;
    setBusy(true);
    if (group.access === "fechado") {
      await onRequest(group.id);
    } else {
      await onJoin(group.id);
    }
    setBusy(false);
  };

  const handleLeave = async () => {
    if (busy) return;
    if (!window.confirm(t("group_leave_card_confirm", { name: group.name }))) return;
    setBusy(true);
    await onLeave(group.id);
    setBusy(false);
  };

  return (
    <div style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 14, overflow: "hidden" }}>
      <div style={{ height: 6, backgroundColor: color }} />
      <div style={{ padding: "14px 16px 16px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 10 }}>
          <GroupAvatar group={group} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 6, flexWrap: "wrap" }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, color: NAVY, margin: 0, flex: 1 }}>{group.name}</h3>
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, backgroundColor: color + "18", color, fontWeight: 700, padding: "2px 8px", borderRadius: 100 }}>{group.category}</span>
              <span style={{ fontSize: 11, backgroundColor: "#f3f4f6", color: MUTED, fontWeight: 600, padding: "2px 8px", borderRadius: 100 }}>
                {ACCESS_ICON[group.access]} {t(`group_access_${group.access}`)}
              </span>
            </div>
          </div>
        </div>

        {group.description && (
          <p style={{ fontSize: 13, color: MUTED, margin: "0 0 10px", lineHeight: 1.5 }}>
            {group.description.length > 100 ? group.description.slice(0, 100) + "…" : group.description}
          </p>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 12, color: MUTED }}><Icon name="users" size={16} style={{ marginRight: 6 }} />{t(group.member_count === 1 ? "group_member_count_one" : "group_member_count_other", { count: fmtNumber(group.member_count ?? 0, {}, i18n.language) })}</span>

          {group.is_member ? (
            <div style={{ display: "flex", gap: 6 }}>
              {group.is_owner && (
                <span style={{ fontSize: 11, backgroundColor: `${GOLD}20`, color: GOLD, fontWeight: 700, padding: "5px 10px", borderRadius: 8 }}>
                  {t("group_owner_label")}
                </span>
              )}
              <button
                onClick={() => setLocation(`/app/mensagens?conv=${group.id}`)}
                style={{ fontSize: 12, fontWeight: 700, padding: "5px 12px", borderRadius: 8, border: "none", backgroundColor: NAVY, color: "#fff", cursor: "pointer" }}
              >
                <Icon name="message" size={16} style={{ marginRight: 6 }} />Chat
              </button>
              <button onClick={handleLeave} disabled={busy} style={{
                fontSize: 11, fontWeight: 700, padding: "5px 12px", borderRadius: 8,
                border: `1px solid ${BORDER}`, backgroundColor: "#f5f5f0", color: MUTED, cursor: "pointer",
              }}>
                {t("group_leave_btn")}
              </button>
            </div>
          ) : group.is_pending ? (
            <span style={{ fontSize: 11, color: MUTED, display: "flex", alignItems: "center", gap: 4 }}>
              {t("group_pending_approval")}
            </span>
          ) : group.access === "restrito" ? (
            <span style={{ fontSize: 11, color: MUTED, display: "flex", alignItems: "center", gap: 4 }}>
              {t("group_invite_only")}
            </span>
          ) : (
            <button onClick={handleJoin} disabled={busy} style={{
              fontSize: 12, fontWeight: 700, padding: "6px 14px", borderRadius: 8,
              border: `1px solid ${GOLD}`,
              backgroundColor: group.access === "fechado" ? "transparent" : `${GOLD}15`,
              color: GOLD, cursor: "pointer",
            }}>
              {busy ? "…" : group.access === "fechado" ? t("group_join_closed") : t("group_join_open")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CreateGroupModalProps {
  userId: string;
  onClose: () => void;
  onCreated: (g: Group) => void;
}

function CreateGroupModal({ userId, onClose, onCreated }: CreateGroupModalProps) {
  const { t } = useTranslation();
  const [name, setName]         = useState("");
  const [description, setDesc]  = useState("");
  const [category, setCategory] = useState(CATEGORIES[1]);
  const [access, setAccess]     = useState<"aberto" | "fechado" | "restrito">("aberto");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);

  const handleCreate = async () => {
    if (!name.trim()) { setError(t("group_name_required")); return; }
    setLoading(true);
    const g = await createGroup({ owner_id: userId, name: name.trim(), description: description.trim() || undefined, category, access });
    setLoading(false);
    if (!g) { setError(t("group_create_error")); return; }
    onCreated(g);
  };

  const accessOptions: { value: "aberto" | "fechado" | "restrito"; label: string; desc: string; icon: string }[] = [
    { value: "aberto",   label: t("group_access_open"),       desc: t("group_open_desc"),       icon: "🌐" },
    { value: "fechado",  label: t("group_access_closed"),     desc: t("group_closed_desc"),     icon: "🔒" },
    { value: "restrito", label: t("group_access_restricted"), desc: t("group_restricted_desc"), icon: "🛡️" },
  ];

  return (
    <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", zIndex: 600, display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={onClose}>
      <div style={{ backgroundColor: WHITE, borderRadius: 16, padding: 28, width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.25)" }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 900, color: NAVY, margin: 0 }}>{t("group_modal_title")}</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 22, color: MUTED }}>×</button>
        </div>

        {error && (
          <div style={{ backgroundColor: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 8, padding: "10px 14px", marginBottom: 16, fontSize: 13, color: "#b91c1c" }}>
            {error}
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 6 }}>{t("group_name_label")}</label>
          <input aria-label={t("group_name_placeholder")} value={name} onChange={e => setName(e.target.value)} maxLength={60}
            placeholder={t("group_name_placeholder")} style={{ width: "100%", border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: 14, fontFamily: "inherit", outline: "none", boxSizing: "border-box" }} />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 6 }}>{t("group_desc_label")}</label>
          <textarea aria-label={t("group_desc_placeholder")} value={description} onChange={e => setDesc(e.target.value)} maxLength={300} rows={3}
            placeholder={t("group_desc_placeholder")} style={{ width: "100%", border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", fontSize: 14, fontFamily: "inherit", outline: "none", resize: "none", boxSizing: "border-box" }} />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 8 }}>{t("group_category_label")}</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {CATEGORIES.slice(1).map(cat => (
              <button key={cat} onClick={() => setCategory(cat)} style={{
                padding: "6px 14px", borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: "pointer",
                border: `1px solid ${category === cat ? NAVY : BORDER}`,
                backgroundColor: category === cat ? NAVY : WHITE,
                color: category === cat ? WHITE : MUTED,
                fontFamily: "inherit",
              }}>
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: NAVY, display: "block", marginBottom: 8 }}>{t("group_access_label")}</label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {accessOptions.map(opt => (
              <button key={opt.value} onClick={() => setAccess(opt.value)} style={{
                display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 10, cursor: "pointer",
                border: `${access === opt.value ? 2 : 1}px solid ${access === opt.value ? GOLD : BORDER}`,
                backgroundColor: WHITE, fontFamily: "inherit", textAlign: "left",
              }}>
                <div style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: access === opt.value ? `${GOLD}20` : "#f5f5f0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>
                  <EmojiIcon emoji={opt.icon} size={16} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{opt.label}</div>
                  <div style={{ fontSize: 12, color: MUTED }}>{opt.desc}</div>
                </div>
                {access === opt.value && <span style={{ color: GOLD, fontSize: 18 }}>✓</span>}
              </button>
            ))}
          </div>
        </div>

        <button onClick={handleCreate} disabled={loading || !name.trim()} style={{
          width: "100%", padding: "13px", backgroundColor: name.trim() ? GOLD : "#e5e7eb",
          color: name.trim() ? WHITE : MUTED, border: "none", borderRadius: 12,
          fontSize: 15, fontWeight: 800, cursor: name.trim() ? "pointer" : "default", fontFamily: "inherit",
        }}>
          {loading ? t("group_creating") : t("group_create_btn")}
        </button>
      </div>
    </div>
  );
}

export function GruposContent() {
  const { t } = useTranslation();
  const { profile, user, activeCompany } = useAuth();
  const { hasFeature } = usePermissions();
  const userId = profile?.id ?? user?.id ?? "";
  const canCreateGroups = (profile?.is_admin ?? false) || hasFeature("Criar Grupos");
  const [lockedCreate, setLockedCreate] = useState(false);

  const [mine, setMine]       = useState<Group[]>([]);
  const [explore, setExplore] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [activeCategory, setActiveCategory] = useState("Todos");
  const [search, setSearch]   = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      // Scope to current identity (personal vs. company) so groups joined as
      // company X only show when acting as that company.
      const { mine: m, explore: e } = await fetchGroups(userId, activeCompany?.id ?? null);
      setMine(m);
      setExplore(e);
      setDbError(false);
    } catch {
      setDbError(true);
    }
    setLoading(false);
  }, [userId, activeCompany?.id]);

  useEffect(() => { load(); }, [load]);

  const handleJoin = async (groupId: string) => {
    await joinGroup(groupId, userId, activeCompany?.id ?? null);
    await load();
  };

  const handleRequest = async (groupId: string) => {
    const result = await requestGroupJoinWeb(groupId, userId, activeCompany?.id ?? null);
    if (result === "ok") {
      window.alert(t("group_request_sent"));
    } else if (result === "already_pending") {
      window.alert(t("group_request_pending"));
    } else if (result !== "already_member") {
      window.alert(t("group_request_error"));
    }
    await load();
  };

  const handleLeave = async (groupId: string) => {
    await leaveGroup(groupId, userId, activeCompany?.id ?? null);
    await load();
  };

  const handleCreated = async (_g: Group) => {
    setShowCreate(false);
    await load();
  };

  const filter = (g: Group) => {
    if (activeCategory !== "Todos" && g.category !== activeCategory) return false;
    if (search && !g.name.toLowerCase().includes(search.toLowerCase()) &&
        !(g.description ?? "").toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  };

  const filteredMine    = mine.filter(filter);
  const filteredExplore = explore.filter(filter);

  return (
    <div style={{ maxWidth: 860, margin: "0 auto" }}>
      {/* Company mode banner */}
      {activeCompany && (
        <div style={{ marginBottom: 16, backgroundColor: `${GOLD}10`, border: `1px solid ${GOLD}30`, borderRadius: 12, padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 }}>
          {activeCompany.avatar_url
            ? <img src={activeCompany.avatar_url} alt={activeCompany.name} style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
            : <div style={{ width: 36, height: 36, borderRadius: "50%", backgroundColor: GOLD, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, color: WHITE }}>{activeCompany.name[0]}</div>
          }
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: GOLD, letterSpacing: 0.5, textTransform: "uppercase" }}>{t("group_company_mode_label")}</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{t("group_company_groups_title", { name: activeCompany.name })}</div>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>{t("group_title")}</h1>
          <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>
            {activeCompany ? t("group_company_sub", { name: activeCompany.name }) : t("group_communities_sub")}
          </p>
        </div>
        <button onClick={() => { if (!canCreateGroups) { setLockedCreate(true); return; } setShowCreate(true); }} style={{
          backgroundColor: GOLD, color: WHITE, fontWeight: 800, fontSize: 13,
          border: "none", borderRadius: 10, padding: "10px 18px", cursor: "pointer",
        }}>
          {t("group_btn_create")}
        </button>
      </div>

      {/* DB error notice */}
      {dbError && (
        <div style={{ marginBottom: 16, backgroundColor: "#fff7ed", border: "1px solid #fdba74", borderRadius: 12, padding: "14px 18px", fontSize: 13, color: "#9a3412" }}>
          <strong>{t("group_db_error")}</strong>
        </div>
      )}

      {/* Search */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14 }}>
        <svg width="16" height="16" fill="none" stroke={MUTED} strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input aria-label={t("group_search_placeholder")} value={search} onChange={e => setSearch(e.target.value)} placeholder={t("group_search_placeholder")}
          style={{ border: "none", outline: "none", fontSize: 14, flex: 1, fontFamily: "inherit" }} />
      </div>

      {/* Category tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, overflowX: "auto", paddingBottom: 4 }}>
        {CATEGORIES.map(cat => (
          <button key={cat} onClick={() => setActiveCategory(cat)} style={{
            padding: "6px 16px", borderRadius: 20, fontSize: 13, fontWeight: activeCategory === cat ? 700 : 500,
            border: `1px solid ${activeCategory === cat ? NAVY : BORDER}`,
            backgroundColor: activeCategory === cat ? NAVY : WHITE,
            color: activeCategory === cat ? WHITE : MUTED,
            cursor: "pointer", whiteSpace: "nowrap", fontFamily: "inherit",
          }}>
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 80, color: MUTED }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🍷</div>
          {t("group_loading")}
        </div>
      ) : (
        <>
          {/* Meus grupos */}
          {filteredMine.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <h2 style={{ fontSize: 12, fontWeight: 800, color: MUTED, letterSpacing: 1, textTransform: "uppercase", margin: "0 0 12px" }}>
                {t("group_my_groups_header", { n: filteredMine.length })}
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
                {filteredMine.map(g => (
                  <GroupCard key={g.id} group={g} userId={userId} onJoin={handleJoin} onRequest={handleRequest} onLeave={handleLeave} />
                ))}
              </div>
            </div>
          )}

          {/* Explorar */}
          {filteredExplore.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <h2 style={{ fontSize: 12, fontWeight: 800, color: MUTED, letterSpacing: 1, textTransform: "uppercase", margin: "0 0 12px" }}>
                {t("group_explore_header", { n: filteredExplore.length })}
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
                {filteredExplore.map(g => (
                  <GroupCard key={g.id} group={g} userId={userId} onJoin={handleJoin} onRequest={handleRequest} onLeave={handleLeave} />
                ))}
              </div>
            </div>
          )}

          {filteredMine.length === 0 && filteredExplore.length === 0 && !dbError && (
            <div style={{ textAlign: "center", padding: "60px 0", color: MUTED }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="search" size={40} /></div>
              <p style={{ fontSize: 15, fontWeight: 700, color: NAVY }}>
                {search || activeCategory !== "Todos" ? t("group_empty") : t("group_no_groups_yet")}
              </p>
              <p style={{ fontSize: 13 }}>
                {search || activeCategory !== "Todos" ? t("group_try_other") : t("group_be_first")}
              </p>
              {!search && activeCategory === "Todos" && (
                <button onClick={() => { if (!canCreateGroups) { setLockedCreate(true); return; } setShowCreate(true); }} style={{
                  marginTop: 16, padding: "10px 24px", backgroundColor: GOLD, color: WHITE,
                  border: "none", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer",
                }}>
                  {t("group_btn_create")}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {showCreate && (
        <CreateGroupModal
          userId={userId}
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
      {lockedCreate && (
        <div style={{ position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={() => setLockedCreate(false)}>
          <div style={{ backgroundColor: "#fff", borderRadius: 18, padding: 40, maxWidth: 380, width: "90%", textAlign: "center" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 44, marginBottom: 16 }}><Icon name="lock" size={44} /></div>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: "#0d1b2a", marginBottom: 8 }}>{t("group_locked_title")}</h3>
            <p style={{ fontSize: 14, color: "#7a8494", marginBottom: 24, lineHeight: 1.6 }}>
              {t("group_locked_desc")}
            </p>
            <a href="/assinar" style={{ display: "inline-block", padding: "11px 28px", backgroundColor: "#c9a84c", color: "#0d1b2a", borderRadius: 10, fontWeight: 800, fontSize: 14, textDecoration: "none" }}>
              {t("group_locked_plans_btn")}
            </a>
            <button onClick={() => setLockedCreate(false)} style={{ display: "block", margin: "12px auto 0", background: "none", border: "none", fontSize: 13, color: "#7a8494", cursor: "pointer" }}>{t("group_locked_close_btn")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GruposPage() {
  const { t } = useTranslation();
  return (
    <AppShell>
      <GruposContent />
    </AppShell>
  );
}
