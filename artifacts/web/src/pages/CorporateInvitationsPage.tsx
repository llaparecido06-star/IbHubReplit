import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { useCorporateAccess } from "@/hooks/useCorporateAccess";
import { useAuth } from "@/context/AuthContext";
import { ci } from "@/lib/corporateInvitationsText";
import {
  CorporateApiError, acceptMyCorporateInvitation, corporateRequestId, fetchMyCorporateInvitations,
  type ReceivedInvitation as BaseInvitation,
} from "@/services/corporateContracts";
import { Banner, Chip, GOLD, MUTED, NAVY, BORDER, btn, card } from "@/components/admin/corporate/ui";

type ReceivedInvitation = BaseInvitation & { contract_state?: "draft" | "active" };
interface Attempt { id: string; version: number; key: string; uid: string }
const skey = (uid: string) => `ibhub.corporate.accept.${uid}`;
const load = (uid: string): Attempt | null => {
  try {
    const r = sessionStorage.getItem(skey(uid));
    if (!r) return null;
    const a = JSON.parse(r) as Record<string, unknown> | null;
    if (a && typeof a === "object" && a.uid === uid && typeof a.id === "string" && a.id.length > 0 && a.id.length <= 64
      && typeof a.version === "number" && Number.isInteger(a.version) && a.version > 0 && typeof a.key === "string" && a.key.length >= 8 && a.key.length <= 64) return a as unknown as Attempt;
    sessionStorage.removeItem(skey(uid)); return null;
  } catch { return null; }
};
const save = (uid: string, a: Attempt) => { try { sessionStorage.setItem(skey(uid), JSON.stringify(a)); return sessionStorage.getItem(skey(uid)) !== null; } catch { return false; } };
const drop = (uid: string) => { try { sessionStorage.removeItem(skey(uid)); } catch { /* noop */ } };
const DEFINITIVE = [400, 401, 403, 404, 409, 413, 422];
const fmt = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); };

export default function CorporateInvitationsPage() {
  const { user } = useAuth();
  // Re-mount per account so no invitation, message or recovery data survives an account switch.
  return <InvitationsInner key={user?.id ?? "anon"} uid={user?.id ?? ""} />;
}

function InvitationsInner({ uid }: { uid: string }) {
  const [, setLocation] = useLocation();
  const corp = useCorporateAccess();
  const corpRefreshRef = useRef(corp.refresh);
  corpRefreshRef.current = corp.refresh;
  const [items, setItems] = useState<ReceivedInvitation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(() => load(uid));
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const sendingRef = useRef(false);
  const ctl = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const lastLoad = useRef(Date.now());
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refresh = useCallback(async () => {
    ctl.current?.abort();
    const c = new AbortController(); ctl.current = c;
    setLoading(true); setError(false);
    try { const r = await fetchMyCorporateInvitations(c.signal); if (!c.signal.aborted && mounted.current) { setItems(Array.isArray(r) ? r : []); lastLoad.current = Date.now(); } }
    catch { if (!c.signal.aborted) setError(true); }
    finally { if (!c.signal.aborted) setLoading(false); }
  }, []);
  useEffect(() => { if (uid) void refresh(); return () => ctl.current?.abort(); }, [refresh, uid]);
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible" && uid && !sendingRef.current && Date.now() - lastLoad.current > 15_000) void refresh(); };
    const t = setInterval(on, 30_000);
    document.addEventListener("visibilitychange", on); window.addEventListener("focus", on);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", on); window.removeEventListener("focus", on); };
  }, [refresh, uid]);

  const run = async (att: Attempt, retry: boolean) => {
    if (sendingRef.current) return;
    sendingRef.current = true; setSending(true); setMsg(null);
    try {
      const res = await acceptMyCorporateInvitation(att.id, att.version, att.key);
      drop(uid);
      if (!mounted.current) return;
      setAttempt(null); setConfirmId(null);
      if (res.state === "active") void corpRefreshRef.current();
      setMsg({ tone: "ok", text: ci(res.state === "active" ? "okActive" : "ok", { v: res.version }) + (res.replayed ? ` ${ci("replayed")}` : "") });
      await refresh();
    } catch (e) {
      const status = e instanceof CorporateApiError ? e.status : 0;
      if (!retry && DEFINITIVE.includes(status)) {
        drop(uid); setAttempt(null); setConfirmId(null);
        setMsg({ tone: "error", text: status === 409 ? ci("conflict") : status === 403 ? ci("denied") : status === 401 ? ci("session") : ci("conflict") });
        void refresh();
      } else {
        if (!mounted.current) return;
        const frozen = att; save(uid, frozen); setAttempt(frozen); setConfirmId(null);
        if (retry) void refresh();
        setMsg({ tone: "warn", text: ci("uncertain") });
      }
    } finally { sendingRef.current = false; if (mounted.current) setSending(false); }
  };

  const confirm = (inv: ReceivedInvitation) => {
    if (sendingRef.current || attempt) return;
    const att: Attempt = { id: inv.id, version: inv.version, key: corporateRequestId(), uid };
    if (!save(uid, att)) { setMsg({ tone: "error", text: ci("errLoad") }); return; }
    setAttempt(att); void run(att, false);
  };

  return (
    <AppShell>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px 80px" }} data-testid="page-corporate-invitations">
        <button type="button" onClick={() => setLocation("/minha-conta")} style={{ ...btn(), marginBottom: 14 }} data-testid="button-back">{ci("back")}</button>
        <header style={{ borderLeft: `4px solid ${GOLD}`, paddingLeft: 14, marginBottom: 16 }}>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: NAVY, margin: "0 0 6px" }}>{ci("title")}</h1>
          <p style={{ fontSize: 14, color: MUTED, margin: 0 }}>{ci("intro")}</p>
        </header>
        <section style={{ ...card, background: "#faf8f1", marginBottom: 16 }}>
          <div style={{ fontWeight: 800, color: NAVY, marginBottom: 4 }}>{ci("howTitle")}</div>
          <p style={{ fontSize: 13, color: MUTED, margin: 0 }}>{ci("how")}</p>
        </section>

        {msg && <div style={{ marginBottom: 12 }}><Banner tone={msg.tone}>{msg.text}</Banner></div>}
        {attempt && !sending && (
          <div style={{ marginBottom: 12 }}>
            <button type="button" style={btn("primary")} onClick={() => void run(attempt, true)} data-testid="button-resend-accept">{ci("resend")}</button>
            <button type="button" style={{ ...btn(), marginLeft: 8 }} onClick={() => { if (window.confirm(ci("discardConfirm"))) { drop(uid); setAttempt(null); setMsg(null); } }} data-testid="button-discard-accept">{ci("discard")}</button>
          </div>
        )}

        {loading && !items ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }} role="status" aria-label={ci("loading")}>
            {[0, 1].map(i => <div key={i} style={{ height: 110, borderRadius: 12, background: "#e9ebef" }} />)}
          </div>
        ) : error ? (
          <Banner tone="error">{ci("errLoad")} <button type="button" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void refresh()}>{ci("retry")}</button></Banner>
        ) : items && items.length === 0 ? (
          <div style={{ ...card, textAlign: "center", padding: 36 }} data-testid="empty-invitations">
            <div style={{ fontWeight: 800, color: NAVY, marginBottom: 4 }}>{ci("emptyTitle")}</div>
            <div style={{ fontSize: 13, color: MUTED }}>{ci("emptyBody")}</div>
          </div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
            {(items ?? []).map(inv => {
              const expired = new Date(inv.expires_at).getTime() <= Date.now();
              const open = confirmId === inv.id;
              return (
                <li key={inv.id} style={card} data-testid={`card-invitation-${inv.id}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <h2 style={{ fontSize: 17, margin: 0, color: NAVY, overflowWrap: "anywhere" }}>{inv.company_name}</h2>
                    <Chip color={GOLD}>{ci("seat")} {inv.seat_number}</Chip>
                  </div>
                  <div style={{ fontSize: 13, color: MUTED, margin: "6px 0 10px" }}>
                    {ci("plan")}: {inv.plan_name} · {expired ? ci("expired") : `${ci("expires")} ${fmt(inv.expires_at)}`}
                  </div>
                  {open ? (
                    <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 10 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: NAVY }}>{ci("confirmTitle")}</div>
                      <p style={{ fontSize: 13, margin: "4px 0 10px" }}>{ci(inv.contract_state === "active" ? "confirmBodyActive" : "confirmBody", { seat: inv.seat_number, company: inv.company_name })}</p>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button type="button" style={{ ...btn("primary"), opacity: sending ? 0.6 : 1 }} disabled={sending || !!attempt} onClick={() => confirm(inv)} data-testid={`button-confirm-${inv.id}`}>{sending ? ci("accepting") : ci("confirm")}</button>
                        <button type="button" style={btn()} disabled={sending} onClick={() => setConfirmId(null)}>{ci("cancel")}</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" style={{ ...btn("primary"), opacity: expired || attempt ? 0.5 : 1 }} disabled={expired || !!attempt || sending} onClick={() => setConfirmId(inv.id)} data-testid={`button-accept-${inv.id}`}>{ci("accept")}</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!loading && !error && <button type="button" style={{ ...btn(), marginTop: 14 }} onClick={() => void refresh()} data-testid="button-refresh">{ci("refresh")}</button>}
      </div>
    </AppShell>
  );
}
