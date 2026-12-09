import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { AppShell } from "@/components/layout/AppShell";
import {
  fetchConnectionsList,
  fetchFollowersList,
  fetchFollowingList,
  fetchPendingConnectionsReceived,
  fetchPendingConnectionsSent,
  fetchConnectedUsersWeb,
  respondToConnectionWeb,
  ConnectionProfile,
  ProfilePerson,
} from "@/services/api";
import { Icon } from "@/components/ui/Icon";
import { LoadMore, usePaged } from "@/components/ui/LoadMore";

const GOLD   = "#c9a84c";
const NAVY   = "#0d1b2a";
const BORDER = "#e8e8e3";
const MUTED  = "#7a8494";

type Tab = "pendentes" | "conexoes" | "seguidores" | "seguindo";

function PersonCard({ person, onClick, actions }: { person: ProfilePerson | ConnectionProfile; onClick?: () => void; actions?: React.ReactNode }) {
  const { t } = useTranslation();
  const p = person as any;
  const name = p.full_name ?? p.username ?? t("conn_user_fallback");
  const sub = (p.headline ?? [p.position, p.company].filter(Boolean).join(" · ")) || null;
  return (
    <div
      style={{
        display: "flex", alignItems: "center", gap: 14, padding: 16,
        backgroundColor: "#fff", borderRadius: 12, border: `1px solid ${BORDER}`,
        cursor: onClick ? "pointer" : "default",
      }}
      onClick={onClick}
      onMouseEnter={e => onClick && (e.currentTarget.style.boxShadow = "0 2px 12px rgba(0,0,0,0.08)")}
      onMouseLeave={e => (e.currentTarget.style.boxShadow = "none")}
    >
      <div style={{ width: 52, height: 52, borderRadius: "50%", overflow: "hidden", backgroundColor: BORDER, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {p.avatar_url
          ? <img src={p.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <span style={{ fontSize: 22 }}>🍷</span>
        }
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: NAVY, fontSize: 15 }}>{name}</div>
        {p.username && <div style={{ color: MUTED, fontSize: 12 }}>@{p.username}</div>}
        {sub && <div style={{ color: MUTED, fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</div>}
      </div>
      {actions}
    </div>
  );
}

export default function ConexoesPage() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<Tab>("pendentes");

  const [received, setReceived] = useState<ConnectionProfile[]>([]);
  const [sent, setSent]         = useState<ConnectionProfile[]>([]);
  const [connected, setConnected] = useState<ConnectionProfile[]>([]);
  const [followers, setFollowers] = useState<ProfilePerson[]>([]);
  const [following, setFollowing] = useState<ProfilePerson[]>([]);
  const [loading, setLoading]   = useState(false);
  const pRecv = usePaged(received);
  const pSent = usePaged(sent);
  const pConn = usePaged(connected);
  const pFoll = usePaged(followers);
  const pFing = usePaged(following);

  const load = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);
    const [rec, snt, conn] = await Promise.all([
      fetchPendingConnectionsReceived(profile.id),
      fetchPendingConnectionsSent(profile.id),
      fetchConnectedUsersWeb(profile.id),
    ]);
    setReceived(rec);
    setSent(snt);
    setConnected(conn);
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!profile?.id || tab === "pendentes" || tab === "conexoes") return;
    setLoading(true);
    if (tab === "seguidores") {
      fetchFollowersList(profile.id).then(setFollowers).finally(() => setLoading(false));
    } else {
      fetchFollowingList(profile.id).then(setFollowing).finally(() => setLoading(false));
    }
  }, [profile?.id, tab]);

  useEffect(() => {
    if (!profile?.id) return;
    const uid = Math.random().toString(36).slice(2, 8);
    const channel = supabase
      .channel(`web-conns-${profile.id}_${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "connections", filter: `requester_id=eq.${profile.id}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "connections", filter: `receiver_id=eq.${profile.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id, load]);

  const handleAccept = async (connectionId: string, personId: string) => {
    const ok = await respondToConnectionWeb(connectionId, "accepted");
    if (ok) {
      const accepted = received.find(r => r.connectionId === connectionId);
      setReceived(prev => prev.filter(r => r.connectionId !== connectionId));
      if (accepted) setConnected(prev => [accepted, ...prev]);
    }
  };

  const handleReject = async (connectionId: string) => {
    const ok = await respondToConnectionWeb(connectionId, "rejected");
    if (ok) setReceived(prev => prev.filter(r => r.connectionId !== connectionId));
  };

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "pendentes",  label: t("conn_tab_pending"),   count: received.length },
    { key: "conexoes",   label: t("conn_tab_connected"), count: connected.length },
    { key: "seguidores", label: t("conn_tab_followers") },
    { key: "seguindo",   label: t("conn_tab_following") },
  ];

  const emptyMsg: Record<Tab, string> = {
    pendentes:  t("conn_empty_pending"),
    conexoes:   t("conn_empty_connected"),
    seguidores: t("conn_empty_followers"),
    seguindo:   t("conn_empty_following"),
  };

  return (
    <AppShell>
      <div style={{ maxWidth: 680, margin: "0 auto", padding: "24px 16px" }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: NAVY, marginBottom: 20 }}>{t("conn_heading")}</h1>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
          {tabs.map(tb => (
            <button
              key={tb.key}
              onClick={() => setTab(tb.key)}
              style={{
                padding: "8px 18px", borderRadius: 20, border: `1.5px solid ${tab === tb.key ? GOLD : BORDER}`,
                backgroundColor: tab === tb.key ? GOLD : "#fff", color: tab === tb.key ? "#fff" : NAVY,
                fontWeight: 700, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
              }}
            >
              {tb.label}
              {tb.count !== undefined && tb.count > 0 && (
                <span style={{ backgroundColor: tab === tb.key ? "rgba(255,255,255,0.3)" : GOLD, color: "#fff", borderRadius: 10, padding: "1px 7px", fontSize: 11, fontWeight: 800 }}>
                  {tb.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 48, color: MUTED }}>{t("conn_loading")}</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>

            {/* ── Pendentes ── */}
            {tab === "pendentes" && (
              <>
                {received.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 800, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase", marginTop: 4 }}>{t("conn_received_label")}</div>
                    {pRecv.visible.map(person => (
                      <PersonCard
                        key={person.connectionId}
                        person={person}
                        onClick={() => setLocation(`/app/usuario/${person.id}`)}
                        actions={
                          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleAccept(person.connectionId, person.id); }}
                              style={{ padding: "7px 16px", backgroundColor: GOLD, color: "#fff", border: "none", borderRadius: 20, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                            >
                              {t("conn_accept_btn")}
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleReject(person.connectionId); }}
                              style={{ padding: "7px 16px", backgroundColor: "#fff", color: MUTED, border: `1.5px solid ${BORDER}`, borderRadius: 20, fontWeight: 700, fontSize: 13, cursor: "pointer" }}
                            >
                              {t("conn_decline_btn")}
                            </button>
                          </div>
                        }
                      />
                    ))}
                    <LoadMore p={pRecv} />
                  </>
                )}
                {sent.length > 0 && (
                  <>
                    <div style={{ fontSize: 11, fontWeight: 800, color: MUTED, letterSpacing: 0.8, textTransform: "uppercase", marginTop: received.length > 0 ? 12 : 4 }}>{t("conn_sent_label")}</div>
                    {pSent.visible.map(person => (
                      <PersonCard
                        key={person.connectionId}
                        person={person}
                        onClick={() => setLocation(`/app/usuario/${person.id}`)}
                        actions={
                          <span style={{ fontSize: 12, color: MUTED, fontWeight: 600, whiteSpace: "nowrap" }}>{t("conn_pending_wait")}</span>
                        }
                      />
                    ))}
                    <LoadMore p={pSent} />
                  </>
                )}
                {received.length === 0 && sent.length === 0 && (
                  <div style={{ textAlign: "center", padding: 48, backgroundColor: "#fff", borderRadius: 12, border: `1px solid ${BORDER}` }}>
                    <div style={{ fontSize: 40, marginBottom: 12 }}>🤝</div>
                    <p style={{ color: MUTED, fontWeight: 600 }}>{emptyMsg.pendentes}</p>
                  </div>
                )}
              </>
            )}

            {/* ── Conectados ── */}
            {tab === "conexoes" && (
              connected.length === 0 ? (
                <div style={{ textAlign: "center", padding: 48, backgroundColor: "#fff", borderRadius: 12, border: `1px solid ${BORDER}` }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="users" size={40} /></div>
                  <p style={{ color: MUTED, fontWeight: 600 }}>{emptyMsg.conexoes}</p>
                </div>
              ) : (
                <>{pConn.visible.map(person => (
                  <PersonCard key={person.connectionId} person={person} onClick={() => setLocation(`/app/usuario/${person.id}`)}
                    actions={<div style={{ color: GOLD, fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>{t("conn_view_profile")}</div>}
                  />
                ))}<LoadMore p={pConn} /></>
              )
            )}

            {/* ── Seguidores ── */}
            {tab === "seguidores" && (
              followers.length === 0 ? (
                <div style={{ textAlign: "center", padding: 48, backgroundColor: "#fff", borderRadius: 12, border: `1px solid ${BORDER}` }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="users" size={40} /></div>
                  <p style={{ color: MUTED, fontWeight: 600 }}>{emptyMsg.seguidores}</p>
                </div>
              ) : (
                <>{pFoll.visible.map(person => (
                  <PersonCard key={person.id} person={person} onClick={() => setLocation(`/app/usuario/${person.id}`)}
                    actions={<div style={{ color: GOLD, fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>{t("conn_view_profile")}</div>}
                  />
                ))}<LoadMore p={pFoll} /></>
              )
            )}

            {/* ── Seguindo ── */}
            {tab === "seguindo" && (
              following.length === 0 ? (
                <div style={{ textAlign: "center", padding: 48, backgroundColor: "#fff", borderRadius: 12, border: `1px solid ${BORDER}` }}>
                  <div style={{ fontSize: 40, marginBottom: 12 }}><Icon name="users" size={40} /></div>
                  <p style={{ color: MUTED, fontWeight: 600 }}>{emptyMsg.seguindo}</p>
                </div>
              ) : (
                <>{pFing.visible.map(person => (
                  <PersonCard key={person.id} person={person} onClick={() => setLocation(`/app/usuario/${person.id}`)}
                    actions={<div style={{ color: GOLD, fontWeight: 700, fontSize: 13, whiteSpace: "nowrap" }}>{t("conn_view_profile")}</div>}
                  />
                ))}<LoadMore p={pFing} /></>
              )
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
