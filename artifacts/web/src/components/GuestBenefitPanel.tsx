import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useIndividualGuest } from "@/hooks/useIndividualGuest";
import { guestText, guestDate } from "@/i18n/guestText";
import { sharedVersion, type GuestAction } from "@/services/individualGuestTypes";

const NAVY = "#0d1b2a", GOLD = "#c9a84c", BORDER = "#e8e8e3", MUTED = "#7a8494";
const btn = (primary: boolean, disabled?: boolean) => ({
  border: primary ? "none" : `1px solid ${BORDER}`, borderRadius: 10, padding: "9px 16px", fontSize: 13, fontWeight: 700,
  background: primary ? GOLD : "#fff", color: NAVY, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.6 : 1, fontFamily: "inherit",
} as const);

export function GuestBenefitPanel() {
  const { i18n } = useTranslation();
  const L = i18n.language;
  const tx = (k: string, v?: Record<string, string | number>) => guestText(L, k, v);
  const { status, loading, unavailable, busy, message, refresh, run, hasPending } = useIndividualGuest();
  const [username, setUsername] = useState("");
  const [confirm, setConfirm] = useState<{ action: GuestAction; id: string; version: number; kind: "revoke" | "leave" } | null>(null);
  const [lastOp, setLastOp] = useState<{ action: GuestAction; id: string; version: number; username?: string } | null>(null);

  const go = (action: GuestAction, id: string, version: number, u?: string) => { setLastOp({ action, id, version, username: u }); void run(action, id, version, u); };

  if (loading) return <div aria-busy="true" style={{ height: 72, borderRadius: 14, background: "#f1efe9", marginBottom: 16 }} />;
  if (!status) {
    if (!unavailable) return null;
    return (
      <div role="alert" style={{ padding: 14, borderRadius: 14, border: `1px solid ${BORDER}`, marginBottom: 16, fontSize: 13, color: NAVY }}>
        {tx("unavailable")}{" "}
        <button type="button" onClick={() => void refresh()} style={btn(false)}>{tx("retry")}</button>
      </div>
    );
  }
  const { owned, incoming, shared } = status;
  if (!owned && incoming.length === 0 && !shared) return null;

  const card = { background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 16, padding: 20, marginBottom: 16 } as const;
  const h = { fontSize: 16, fontWeight: 800, color: NAVY, margin: "0 0 6px" } as const;
  const p = { fontSize: 13, color: MUTED, lineHeight: 1.55, margin: "0 0 12px" } as const;

  return (
    <div style={{ marginBottom: 16 }} data-testid="guest-benefit-panel">
      {unavailable && (
        <div role="status" style={{ ...p, padding: "8px 12px", borderRadius: 10, background: "#fef9ee" }}>
          {tx("unavailable")} <button type="button" onClick={() => void refresh()} style={{ ...btn(false), padding: "4px 10px" }}>{tx("retry")}</button>
        </div>
      )}
      {message && (
        <div role={message.error ? "alert" : "status"} style={{ ...p, padding: "8px 12px", borderRadius: 10, background: message.error ? "#fee2e2" : "#ecfdf5", color: message.error ? "#b91c1c" : "#047857" }}>
          {tx(message.key)}{" "}
          {message.key === "conflict" && <button type="button" onClick={() => void refresh()} style={{ ...btn(false), padding: "4px 10px" }}>{tx("reload")}</button>}
          {message.retry && lastOp && hasPending && (
            <button type="button" disabled={busy} onClick={() => go(lastOp.action, lastOp.id, lastOp.version, lastOp.username)} style={{ ...btn(false, busy), padding: "4px 10px" }}>{tx("retry_op")}</button>
          )}
        </div>
      )}

      {incoming.map(inv => (
        <div key={inv.id} style={{ ...card, borderColor: GOLD }}>
          <h3 style={h}>{tx("incoming_title")}</h3>
          <p style={p}>{tx("incoming_body", { user: inv.owner_username })} {tx("expires", { date: guestDate(L, inv.invitation_expires_at) })}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" data-testid="guest-accept" disabled={busy} onClick={() => go("accept", inv.id, inv.version)} style={btn(true, busy)}>{tx("accept")}</button>
            <button type="button" data-testid="guest-decline" disabled={busy} onClick={() => go("decline", inv.id, inv.version)} style={btn(false, busy)}>{tx("decline")}</button>
          </div>
        </div>
      ))}

      {shared && (
        <div style={card}>
          <h3 style={h}>{tx("shared_title", { user: shared.owner_username })}</h3>
          <p style={p}>{tx("shared_body", { user: shared.owner_username })}</p>
          {sharedVersion(shared) === null
            ? <p role="status" style={p} data-testid="guest-leave-unavailable">{tx("unavailable")}</p>
            : <button type="button" data-testid="guest-leave" disabled={busy} onClick={() => setConfirm({ action: "leave", id: shared.id, version: sharedVersion(shared) as number, kind: "leave" })} style={btn(false, busy)}>{tx("leave")}</button>}
        </div>
      )}

      {owned && (
        <div style={card}>
          <h3 style={h}>{tx("title")}</h3>
          <p style={p}>{tx("intro")}</p>
          <div style={{ fontSize: 12, fontWeight: 800, color: NAVY, marginBottom: 10 }}>{tx(`state_${owned.state}`)}
            {owned.guest_username && <span style={{ fontWeight: 600, color: MUTED }}> · {tx("guest")}: @{owned.guest_username}</span>}
          </div>
          {owned.state === "pending" && owned.invitation_expires_at && <p style={p}>{tx("expires", { date: guestDate(L, owned.invitation_expires_at) })}</p>}
          {owned.state === "active" && owned.access_until && <p style={p}>{tx("until", { date: guestDate(L, owned.access_until) })}</p>}
          {owned.state === "ready" && (
            <form onSubmit={e => { e.preventDefault(); const u = username.trim().replace(/^@/, ""); if (u) go("invite", owned.id, owned.version, u); }}>
              <p style={p}>{tx("how")}</p>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: NAVY, marginBottom: 6 }}>{tx("username")}</label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <input data-testid="guest-username-input" value={username} onChange={e => setUsername(e.target.value)} maxLength={64} autoCapitalize="none" autoComplete="off"
                  style={{ flex: 1, minWidth: 180, border: `1px solid ${BORDER}`, borderRadius: 10, padding: "9px 12px", fontSize: 14, fontFamily: "inherit" }} />
                <button type="submit" data-testid="guest-invite" disabled={busy || !username.trim()} style={btn(true, busy || !username.trim())}>{busy ? tx("inviting") : tx("invite")}</button>
              </div>
            </form>
          )}
          {(owned.state === "pending" || owned.state === "active") && (
            <button type="button" data-testid="guest-revoke" disabled={busy} onClick={() => setConfirm({ action: "revoke", id: owned.id, version: owned.version, kind: "revoke" })} style={btn(false, busy)}>
              {owned.state === "pending" ? tx("cancel_invite") : tx("revoke")}
            </button>
          )}
        </div>
      )}

      {confirm && (
        <div role="dialog" aria-modal="true" data-testid="guest-confirm-dialog" onMouseDown={e => { if (e.target === e.currentTarget) setConfirm(null); }}
          style={{ position: "fixed", inset: 0, zIndex: 500, background: "rgba(3,10,19,0.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#fff", borderRadius: 18, padding: 24, maxWidth: 440, width: "100%" }}>
            <h3 style={h}>{tx(confirm.kind === "leave" ? "leave_title" : "revoke_title")}</h3>
            <p style={p}>{tx(confirm.kind === "leave" ? "leave_body" : "revoke_body")}</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" data-testid="guest-confirm-cancel" onClick={() => setConfirm(null)} style={btn(false)}>{tx("cancel")}</button>
              <button type="button" data-testid="guest-confirm-accept" onClick={() => {
                const c = confirm; setConfirm(null);
                go(c.action, c.id, c.version);
              }} style={btn(true)}>{tx("confirm")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
