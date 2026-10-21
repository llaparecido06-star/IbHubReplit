import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CorporateApiError, corporateRequestId, fetchCorporateBeneficiaries, manageCorporateInvitationCall,
  type BeneficiaryRoster,
} from "@/services/corporateContracts";
import { DEFINITIVE_STATUSES, fmtDateTime } from "./helpers";
import { Banner, Chip, Field, GOLD, MUTED, NAVY, BORDER, btn, card, inputStyle } from "./ui";

type Action = "invite" | "resend" | "cancel";
interface Attempt {
  action: Action; contractId: string; uid: string; key: string; at: string; ambiguous?: boolean;
  body: { expected_version: number; seat_number?: number; email?: string; invitation_id?: string };
}
const skey = (uid: string, cid: string) => `ibhub.corporate.invite.${uid}.${cid}`;
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
const loadAttempt = (uid: string, cid: string): Attempt | null => {
  try {
    const r = sessionStorage.getItem(skey(uid, cid));
    if (!r) return null;
    const a = JSON.parse(r) as Record<string, unknown> | null;
    const b = a && typeof a === "object" ? a.body as Record<string, unknown> | undefined : undefined;
    const ok = !!a && !!b && typeof b === "object" && a.contractId === cid && a.uid === uid
      && (a.action === "invite" || a.action === "resend" || a.action === "cancel")
      && typeof a.key === "string" && a.key.length >= 8 && a.key.length <= 64 && typeof a.at === "string"
      && isInt(b.expected_version)
      && (a.action === "invite" ? isInt(b.seat_number) && typeof b.email === "string" : typeof b.invitation_id === "string");
    if (!ok) { sessionStorage.removeItem(skey(uid, cid)); return null; }
    return a as unknown as Attempt;
  } catch { return null; }
};
const saveAttempt = (uid: string, a: Attempt) => {
  try { sessionStorage.setItem(skey(uid, a.contractId), JSON.stringify(a)); return sessionStorage.getItem(skey(uid, a.contractId)) !== null; } catch { return false; }
};
const dropAttempt = (uid: string, cid: string) => { try { sessionStorage.removeItem(skey(uid, cid)); } catch { /* noop */ } };
const AL: Record<Action, string> = { invite: "Convite por e-mail", resend: "Reenvio de convite", cancel: "Cancelamento de convite" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const h3 = { fontSize: 12, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase" as const, color: MUTED, margin: "0 0 8px" };

type Kind = "vacant" | "pending" | "expired" | "confirmed";
function seatKind(s: BeneficiaryRoster["seats"][number], now: number): Kind {
  if (s.assigned_user_id || s.invitation?.state === "accepted") return "confirmed";
  if (s.invitation) return new Date(s.invitation.expires_at).getTime() <= now ? "expired" : "pending";
  return "vacant";
}
const KL_ACTIVE = "Confirmado, benefícios disponíveis";
const KL: Record<Kind, string> = { vacant: "Vaga", pending: "Convite pendente", expired: "Pendente expirado (reserva mantida)", confirmed: "Reserva confirmada, aguardando ativação" };
const KC: Record<Kind, string> = { vacant: MUTED, pending: GOLD, expired: "#a82a2a", confirmed: "#1f7a4d" };

export function BeneficiaryPanel({ contractState = "draft", contractId, contractVersion, canWrite, blocked, onChanged, onBusy }: {
  contractState?: "draft" | "active"; contractId: string; contractVersion: number; canWrite: boolean; blocked: boolean;
  onChanged: () => Promise<boolean | void> | boolean | void; onBusy: (busy: boolean) => void;
}) {
  const { user } = useAuth();
  const uid = user?.id ?? "";
  const [roster, setRoster] = useState<BeneficiaryRoster | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [attempt, setAttempt] = useState<Attempt | null>(() => loadAttempt(uid, contractId));
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const [draft, setDraft] = useState<{ action: Action; seat: number; invitationId?: string; email: string } | null>(null);
  const sendingRef = useRef(false);
  const ctl = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  const onBusyRef = useRef(onBusy); onBusyRef.current = onBusy;

  useEffect(() => { onBusyRef.current(sending || !!attempt); }, [sending, attempt]);
  useEffect(() => () => onBusyRef.current(false), []);

  const load = useCallback(async () => {
    ctl.current?.abort();
    const c = new AbortController(); ctl.current = c;
    const n = ++seq.current;
    setLoading(true); setError(null);
    try {
      const r = await fetchCorporateBeneficiaries(contractId, c.signal);
      if (n !== seq.current) return false;
      setRoster(r); lastLoad.current = Date.now(); return true;
    } catch (e) {
      if (n !== seq.current || c.signal.aborted) return false;
      setError(e instanceof CorporateApiError && e.status === 403 ? "Sem permissão para ler beneficiários deste contrato." : "Não foi possível carregar os beneficiários.");
      return false;
    } finally { if (n === seq.current) setLoading(false); }
  }, [contractId]);
  useEffect(() => { void load(); return () => ctl.current?.abort(); }, [load, contractVersion]);

  const lastLoad = useRef(Date.now());
  useEffect(() => {
    const t = setInterval(() => { /* finite stale refresh: only while visible and idle */
      if (document.visibilityState === "visible" && !sendingRef.current && Date.now() - lastLoad.current > 60_000) void load();
    }, 30_000);
    const onFocus = () => { if (document.visibilityState === "visible" && !sendingRef.current && Date.now() - lastLoad.current > 15_000) void load(); };
    document.addEventListener("visibilitychange", onFocus); window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onFocus); window.removeEventListener("focus", onFocus); };
  }, [load]);
  const now = Date.now();
  const kinds = useMemo(() => (roster?.seats ?? []).map(s => seatKind(s, now)), [roster, now]);
  const counts = useMemo(() => {
    const c: Record<Kind, number> = { vacant: 0, pending: 0, expired: 0, confirmed: 0 };
    kinds.forEach(k => { c[k] += 1; }); return c;
  }, [kinds]);
  const stale = !!roster && roster.contract_version !== contractVersion;
  const disabled = !canWrite || blocked || sending || !!attempt || stale || !roster;

  const run = async (att: Attempt, retry: boolean) => {
    if (sendingRef.current) return;
    sendingRef.current = true; setSending(true); setMsg(null);
    let res;
    try {
      res = await manageCorporateInvitationCall(att.contractId, att.action, att.body, att.key);
    } catch (e) {
      const status = e instanceof CorporateApiError ? e.status : 0;
      const definitive = DEFINITIVE_STATUSES.includes(status) || status === 429;
      if (!retry && definitive) {
        dropAttempt(uid, att.contractId); setAttempt(null);
        setMsg({ tone: "error", text: status === 409 ? "Conflito de versão: o contrato ou o convite mudou. A lista foi recarregada; revise e repita a ação." : status === 429 ? "Reenvio permitido somente após o intervalo mínimo de 60 segundos desde o último envio." : status === 403 ? "Sem permissão para gerenciar convites." : status === 401 ? "Sessão indisponível. Entre novamente; nada foi enviado." : `Solicitação recusada (${status}). Revise os dados.` });
        void load(); void Promise.resolve(onChangedRef.current()).catch(() => {});
      } else {
        const frozen = { ...att, ambiguous: true };
        saveAttempt(uid, frozen); setAttempt(frozen); setDraft(null);
        if (retry && definitive) void load();
        setMsg({ tone: "warn", text: retry && definitive ? `O servidor respondeu ${status} ao reenvio. A lista foi atualizada; se o convite já mudou, descarte a solicitação congelada após conferir.` : "Resultado incerto: a solicitação pode ter sido gravada. Reenvie exatamente a mesma solicitação para recuperar o resultado." });
      }
      sendingRef.current = false; setSending(false);
      return;
    }
    // The write is confirmed from here on: nothing below may turn it into an "uncertain" attempt.
    dropAttempt(uid, att.contractId); setAttempt(null); setDraft(null);
    const note = att.action === "cancel"
      ? "Cancelamento registrado; a licença foi liberada. Nenhum e-mail ou notificação é enviado no cancelamento."
      : `E-mail e notificação (para usuários cadastrados) ficam na fila de envio; a entrega não é garantida. ${contractState === "active" ? "Os benefícios ficam disponíveis após o aceite, enquanto o contrato estiver ativo e válido." : "Nenhum plano, crédito ou benefício foi ativado."}`;
    let refreshed = false;
    try {
      const [a, b] = await Promise.all([load(), Promise.resolve(onChangedRef.current())]);
      refreshed = a && b !== false;
    } catch { refreshed = false; }
    setMsg({ tone: refreshed ? "ok" : "warn", text: `${AL[att.action]} confirmado (versão ${res.version})${res.replayed ? ", resultado da solicitação anterior recuperado" : ""}. ${note}${refreshed ? "" : " A atualização da tela falhou; use Atualizar para recarregar. A alteração já foi salva."}` });
    sendingRef.current = false; setSending(false);
  };

  const confirmDraft = () => {
    if (!draft || !roster || disabled) return;
    const body = draft.action === "invite"
      ? { expected_version: roster.contract_version, seat_number: draft.seat, email: draft.email.trim() }
      : { expected_version: roster.contract_version, invitation_id: draft.invitationId };
    const att: Attempt = { action: draft.action, contractId, uid, key: corporateRequestId(), at: new Date().toISOString(), body };
    if (!saveAttempt(uid, att)) { setMsg({ tone: "error", text: "Não foi possível guardar a solicitação neste navegador. Nada foi enviado." }); return; }
    setAttempt(att);
    void run(att, false);
  };
  const discard = () => {
    if (!window.confirm("Descartar a solicitação congelada? Faça isso somente após verificar que ela não foi gravada.")) return;
    dropAttempt(uid, contractId); setAttempt(null); setMsg(null);
  };

  const emailOk = !draft || draft.action !== "invite" || EMAIL_RE.test(draft.email.trim()) && draft.email.trim().length <= 320;
  const shown = (roster?.seats ?? []).filter((_, i) => filter === "all" || kinds[i] === filter);
  const total = roster?.seats.length ?? 0;

  return (
    <section style={card} aria-label="Beneficiários e convites">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h3 style={h3}>Beneficiários e convites</h3>
        <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={loading || sending} onClick={() => void load()}>{loading ? "Atualizando..." : "Atualizar"}</button>
      </div>
      <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>
        Um convite pendente já reserva a licença, inclusive quando expirado, até ser cancelado ou reenviado. E-mail e push (para usuários cadastrados) ficam na fila; a entrega não é garantida. {contractState === "active" ? "Aceite confirma a licença e libera os benefícios enquanto o contrato estiver ativo e válido." : "Aceite confirma a reserva, sem ativar plano, crédito ou benefício."}
      </p>
      {msg && <div style={{ marginBottom: 10 }}><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      {error && <Banner tone="error">{error} <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void load()}>Tentar novamente</button></Banner>}
      {stale && <div style={{ marginBottom: 10 }}><Banner tone="warn">A lista de beneficiários está em outra versão do contrato (v{roster?.contract_version} contra v{contractVersion}). Ações ficam bloqueadas até atualizar.</Banner></div>}
      {blocked && canWrite && <div style={{ marginBottom: 10 }}><Banner tone="warn">Há uma solicitação de contrato pendente. Convites ficam bloqueados até concluir.</Banner></div>}

      {attempt && (
        <div style={{ ...card, borderColor: "#e8d08a", background: "#fffdf5", marginBottom: 10 }}>
          <strong style={{ fontSize: 13, color: "#7a5b0b" }}>{sending ? "Enviando solicitação..." : "Solicitação com resultado incerto"}</strong>
          <div style={{ fontSize: 13, margin: "4px 0 8px" }}>
            {AL[attempt.action]}{attempt.body.seat_number ? ` · licença ${attempt.body.seat_number}` : ""}{attempt.body.email ? ` · ${attempt.body.email}` : ""} · base v{attempt.body.expected_version} · {fmtDateTime(attempt.at)}.
            Conteúdo e chave de idempotência estão congelados.
          </div>
          {canWrite && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={sending} onClick={() => void run(attempt, true)}>{sending ? "Reenviando..." : "Reenviar a mesma solicitação"}</button>
            <button type="button" className="cc-btn" style={btn()} disabled={sending} onClick={discard}>Descartar solicitação</button>
          </div>}
        </div>
      )}

      {loading && !roster ? <div className="cc-skel" style={{ height: 90 }} aria-busy /> : roster && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 8, marginBottom: 12 }}>
            {(["vacant", "pending", "expired", "confirmed"] as Kind[]).map(k => (
              <button key={k} type="button" className="cc-row" onClick={() => setFilter(f => f === k ? "all" : k)} aria-pressed={filter === k}
                style={{ textAlign: "left", cursor: "pointer", fontFamily: "inherit", background: filter === k ? "#faf6e8" : "#fff", border: `1px solid ${filter === k ? GOLD : BORDER}`, borderRadius: 10, padding: "8px 10px" }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: KC[k] }}>{counts[k]}</div>
                <div style={{ fontSize: 11, color: MUTED }}>{(k === "confirmed" && contractState === "active" ? KL_ACTIVE : KL[k])}</div>
              </button>
            ))}
          </div>

          {draft && canWrite && (
            <div style={{ ...card, background: "#faf8f1", marginBottom: 12 }} role="group" aria-label="Confirmar ação">
              <div style={{ fontWeight: 800, color: NAVY, fontSize: 14, marginBottom: 8 }}>
                {draft.action === "invite" ? `Convidar para a licença ${draft.seat}` : draft.action === "resend" ? `Reenviar convite da licença ${draft.seat}` : `Cancelar convite da licença ${draft.seat}`}
              </div>
              {draft.action === "invite" ? (
                <Field id="inv-email" label="E-mail do convidado" error={draft.email && !emailOk ? "Informe um e-mail válido." : undefined}>
                  <input id="inv-email" className="cc-in" style={inputStyle(!!draft.email && !emailOk)} type="email" maxLength={320} autoComplete="off"
                    value={draft.email} onChange={e => setDraft({ ...draft, email: e.target.value })} />
                </Field>
              ) : (
                <p style={{ fontSize: 13, margin: "0 0 8px" }}>
                  {draft.action === "resend" ? "Um novo e-mail e uma notificação serão enfileirados para o mesmo endereço (o e-mail não muda; para trocar, cancele e convide de novo). O servidor exige 60 segundos desde o último envio." : "O convite deixa de valer e a licença volta a ficar vaga. O cancelamento não envia e-mail nem notificação."}
                </p>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button type="button" className="cc-btn" style={btn(draft.action === "cancel" ? "danger" : "primary")} disabled={disabled || (draft.action === "invite" && (!draft.email.trim() || !emailOk))} onClick={confirmDraft}>
                  {sending ? "Enviando..." : draft.action === "invite" ? "Confirmar convite" : draft.action === "resend" ? "Confirmar reenvio" : "Confirmar cancelamento"}
                </button>
                <button type="button" className="cc-btn" style={btn()} disabled={sending} onClick={() => setDraft(null)}>Voltar</button>
              </div>
            </div>
          )}

          <div style={{ fontSize: 12, color: MUTED, marginBottom: 6 }}>Mostrando {shown.length} de {total} licenças{filter !== "all" ? ` (${KL[filter]})` : ""}.</div>
          <div style={{ maxHeight: 420, overflow: "auto", border: `1px solid ${BORDER}`, borderRadius: 8 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: MUTED, fontSize: 11, position: "sticky", top: 0, background: "#fff" }}>
                <th style={{ padding: 6 }}>Licença</th><th>Situação</th><th>E-mail</th><th>Expira</th>{canWrite && <th>Ações</th>}
              </tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={5} style={{ padding: 16, textAlign: "center", color: MUTED }}>Nenhuma licença neste filtro.</td></tr>}
                {shown.map(s => {
                  const k = seatKind(s, now); const inv = s.invitation;
                  return (
                    <tr key={s.seat_number} style={{ borderTop: `1px solid ${BORDER}` }}>
                      <td style={{ padding: 6, fontWeight: 700 }}>#{s.seat_number}</td>
                      <td><Chip color={KC[k]}>{(k === "confirmed" && contractState === "active" ? KL_ACTIVE : KL[k])}</Chip></td>
                      <td style={{ minWidth: 190, whiteSpace: "nowrap", padding: "6px 10px" }}>{inv?.email ?? (s.assigned_user_id ? "Usuário vinculado" : "—")}</td>
                      <td>{inv && k !== "confirmed" ? fmtDateTime(inv.expires_at) : "—"}</td>
                      {canWrite && <td style={{ whiteSpace: "nowrap", padding: "4px 0" }}>
                        {k === "vacant" && <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={disabled} onClick={() => setDraft({ action: "invite", seat: s.seat_number, email: "" })}>Convidar</button>}
                        {(k === "pending" || k === "expired") && inv && <>
                          <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginRight: 6 }} disabled={disabled} onClick={() => setDraft({ action: "resend", seat: s.seat_number, invitationId: inv.id, email: inv.email })}>Reenviar</button>
                          <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={disabled} onClick={() => setDraft({ action: "cancel", seat: s.seat_number, invitationId: inv.id, email: inv.email })}>Cancelar</button>
                        </>}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!canWrite && <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0" }}>Somente leitura: sem controles de convite.</p>}
    </section>
  );
}
