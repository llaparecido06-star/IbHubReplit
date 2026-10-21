import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CorporateApiError, corporateRequestId, fetchCorporateBeneficiaries, manageCorporateInvitationCall,
  removeCorporateBeneficiaryCall, fetchCorporateCreditMovements,
  type BeneficiaryRoster, type CreditMovementList,
} from "@/services/corporateContracts";
import { DEFINITIVE_STATUSES, fmtDateTime } from "./helpers";
import { Banner, Chip, Field, GOLD, MUTED, NAVY, BORDER, btn, card, inputStyle } from "./ui";

type Action = "invite" | "resend" | "cancel" | "replace" | "remove";
interface Attempt {
  action: Action; seat?: number; contractId: string; uid: string; key: string; at: string; ambiguous?: boolean;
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
      && (a.action === "invite" || a.action === "resend" || a.action === "cancel" || a.action === "replace" || a.action === "remove")
      && typeof a.key === "string" && a.key.length >= 8 && a.key.length <= 64 && typeof a.at === "string"
      && isInt(b.expected_version)
      && (a.action === "invite" || a.action === "replace" ? isInt(b.seat_number) && typeof b.email === "string" : a.action === "remove" ? isInt(a.seat) : typeof b.invitation_id === "string");
    if (!ok) { sessionStorage.removeItem(skey(uid, cid)); return null; }
    return a as unknown as Attempt;
  } catch { return null; }
};
const saveAttempt = (uid: string, a: Attempt) => {
  try { sessionStorage.setItem(skey(uid, a.contractId), JSON.stringify(a)); return sessionStorage.getItem(skey(uid, a.contractId)) !== null; } catch { return false; }
};
const dropAttempt = (uid: string, cid: string) => { try { sessionStorage.removeItem(skey(uid, cid)); } catch { /* noop */ } };
const AL: Record<Action, string> = { invite: "Convite por e-mail", resend: "Reenvio de convite", cancel: "Cancelamento de convite", replace: "Substituição de beneficiário", remove: "Remoção de beneficiário" };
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

export function BeneficiaryPanel({ contractState = "draft", contractId, contractVersion, canWrite: canWriteProp, blocked, onChanged, onBusy }: {
  contractState?: "draft" | "active" | "suspended" | "ended"; contractId: string; contractVersion: number; canWrite: boolean; blocked: boolean;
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
  const [movRefresh, setMovRefresh] = useState(0);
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
  const attemptRef = useRef(attempt); attemptRef.current = attempt;
  const canWrite = canWriteProp && (contractState === "draft" || contractState === "active");
  const activeRef = useRef(contractState === "active"); activeRef.current = contractState === "active";
  const softRefresh = useCallback(() => {
    // Read-only refresh: never touches the open draft or the frozen attempt.
    void load();
    if (activeRef.current) {
      setMovRefresh(n => n + 1);
      if (!attemptRef.current) void Promise.resolve(onChangedRef.current()).catch(() => {});
    }
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => { /* finite stale refresh: only while visible and idle */
      if (document.visibilityState === "visible" && !sendingRef.current && Date.now() - lastLoad.current > 60_000) softRefresh();
    }, 30_000);
    const onFocus = () => { if (document.visibilityState === "visible" && !sendingRef.current && Date.now() - lastLoad.current > 15_000) softRefresh(); };
    document.addEventListener("visibilitychange", onFocus); window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onFocus); window.removeEventListener("focus", onFocus); };
  }, [softRefresh]);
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
      res = att.action === "remove"
        ? await removeCorporateBeneficiaryCall(att.contractId, att.seat as number, att.body.expected_version, att.key)
        : await manageCorporateInvitationCall(att.contractId, att.action as "invite" | "resend" | "cancel" | "replace", att.body, att.key);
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
    const note = att.action === "remove"
      ? "Acesso corporativo revogado; saldos corporativos redistribuídos ou reservados na licença vaga. Planos e créditos pessoais não foram alterados."
      : att.action === "replace"
      ? "A substituição está pendente: o beneficiário atual mantém acesso e saldos até o novo destinatário aceitar."
      : att.action === "cancel"
      ? "Cancelamento registrado; o convite deixou de valer. Beneficiários já vinculados à licença foram mantidos. Nenhum e-mail ou notificação é enviado no cancelamento."
      : `E-mail e notificação (para usuários cadastrados) ficam na fila de envio; a entrega não é garantida. ${contractState === "active" ? "Os benefícios ficam disponíveis após o aceite, enquanto o contrato estiver ativo e válido." : "Nenhum plano, crédito ou benefício foi ativado."}`;
    let refreshed = false;
    try {
      const [a, b] = await Promise.all([load(), Promise.resolve(onChangedRef.current())]);
      setMovRefresh(n => n + 1);
      refreshed = a && b !== false;
    } catch { refreshed = false; }
    setMsg({ tone: refreshed ? "ok" : "warn", text: `${AL[att.action]} confirmado (versão ${res.version})${res.replayed ? ", resultado da solicitação anterior recuperado" : ""}. ${note}${refreshed ? "" : " A atualização da tela falhou; use Atualizar para recarregar. A alteração já foi salva."}` });
    sendingRef.current = false; setSending(false);
  };

  const confirmDraft = () => {
    if (!draft || !roster || disabled) return;
    const body = draft.action === "invite" || draft.action === "replace"
      ? { expected_version: roster.contract_version, seat_number: draft.seat, email: draft.email.trim() }
      : draft.action === "remove" ? { expected_version: roster.contract_version }
      : { expected_version: roster.contract_version, invitation_id: draft.invitationId };
    const att: Attempt = { action: draft.action, seat: draft.seat, contractId, uid, key: corporateRequestId(), at: new Date().toISOString(), body };
    if (!saveAttempt(uid, att)) { setMsg({ tone: "error", text: "Não foi possível guardar a solicitação neste navegador. Nada foi enviado." }); return; }
    setAttempt(att);
    void run(att, false);
  };
  const discard = () => {
    if (!window.confirm("Descartar a solicitação congelada? Faça isso somente após verificar que ela não foi gravada.")) return;
    dropAttempt(uid, contractId); setAttempt(null); setMsg(null);
  };

  const needsEmail = draft?.action === "invite" || draft?.action === "replace";
  const emailOk = !draft || !needsEmail || EMAIL_RE.test(draft.email.trim()) && draft.email.trim().length <= 320;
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
                {draft.action === "invite" ? `Convidar para a licença ${draft.seat}` : draft.action === "replace" ? `Substituir beneficiário da licença ${draft.seat}` : draft.action === "remove" ? `Remover beneficiário da licença ${draft.seat}` : draft.action === "resend" ? `Reenviar convite da licença ${draft.seat}` : `Cancelar convite da licença ${draft.seat}`}
              </div>
              {needsEmail ? (
                <>
                {draft.action === "replace" && <p style={{ fontSize: 13, margin: "0 0 8px" }}>Será enviado um convite pendente ao novo destinatário. O beneficiário atual mantém o acesso e os saldos restantes até o novo destinatário aceitar. Reenviar ou cancelar a substituição não altera o beneficiário atual.</p>}
                <Field id="inv-email" label="E-mail do convidado" error={draft.email && !emailOk ? "Informe um e-mail válido." : undefined}>
                  <input id="inv-email" className="cc-in" style={inputStyle(!!draft.email && !emailOk)} type="email" maxLength={320} autoComplete="off"
                    value={draft.email} onChange={e => setDraft({ ...draft, email: e.target.value })} />
                </Field>
                </>
              ) : draft.action === "remove" ? (
                <div style={{ fontSize: 13, margin: "0 0 8px" }}>
                  <p style={{ margin: "0 0 6px" }}>Confirme os efeitos desta remoção:</p>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    <li>Revoga imediatamente somente o acesso corporativo desta licença.</li>
                    <li>Cancela qualquer substituição pendente da licença.</li>
                    <li>Os saldos restantes de busca IA e revelações são divididos igualmente, de forma aditiva, entre os demais beneficiários ativos.</li>
                    <li>Se não houver outro beneficiário ativo, os saldos ficam reservados na licença vaga.</li>
                    <li>Se uma licença redistribuída for aceita de novo no mesmo ciclo, os saldos corporativos disponíveis são redivididos incluindo o novo beneficiário.</li>
                    <li>A cota mensal de licença vaga fica reservada, sem reinício tardio.</li>
                    <li>Planos e créditos pessoais nunca são alterados.</li>
                  </ul>
                </div>
              ) : (
                <p style={{ fontSize: 13, margin: "0 0 8px" }}>
                  {draft.action === "resend" ? "Um novo e-mail e uma notificação serão enfileirados para o mesmo endereço (o e-mail não muda; para trocar, cancele e convide de novo). O servidor exige 60 segundos desde o último envio." : "O convite deixa de valer. Beneficiários já vinculados mantêm seu vínculo e saldo; uma licença sem beneficiário fica disponível para novo convite. O cancelamento não envia e-mail nem notificação."}
                </p>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button type="button" className="cc-btn" style={btn(draft.action === "cancel" || draft.action === "remove" ? "danger" : "primary")} disabled={disabled || (needsEmail && (!draft.email.trim() || !emailOk))} onClick={confirmDraft}>
                  {sending ? "Enviando..." : draft.action === "invite" ? "Confirmar convite" : draft.action === "replace" ? "Confirmar substituição" : draft.action === "remove" ? "Confirmar remoção e revogar acesso" : draft.action === "resend" ? "Confirmar reenvio" : "Confirmar cancelamento"}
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
                      <td style={{ minWidth: 190, whiteSpace: "nowrap", padding: "6px 10px" }}>{s.assigned_user_id ? (s.assigned_email ?? "Usuário vinculado") : (inv?.email ?? "—")}
                        {s.assigned_user_id && inv?.state === "pending" && <div style={{ fontSize: 11, color: GOLD, whiteSpace: "normal" }}>Substituição pendente para {inv.email}; atual mantém acesso</div>}</td>
                      <td>{inv && (k !== "confirmed" || (s.assigned_user_id && inv.state === "pending")) ? fmtDateTime(inv.expires_at) : "—"}</td>
                      {canWrite && <td style={{ whiteSpace: "nowrap", padding: "4px 0" }}>
                        {k === "vacant" && <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={disabled} onClick={() => setDraft({ action: "invite", seat: s.seat_number, email: "" })}>Convidar</button>}
                        {contractState === "active" && s.assigned_user_id && !inv && <>
                          <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginRight: 6 }} disabled={disabled} onClick={() => setDraft({ action: "replace", seat: s.seat_number, email: "" })}>Substituir</button>
                          <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={disabled} onClick={() => setDraft({ action: "remove", seat: s.seat_number, email: "" })}>Remover</button>
                        </>}
                        {contractState === "active" && s.assigned_user_id && inv?.state === "pending" && <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginRight: 6 }} disabled={disabled} onClick={() => setDraft({ action: "remove", seat: s.seat_number, email: "" })}>Remover</button>}
                        {(k === "pending" || k === "expired" || (s.assigned_user_id && inv?.state === "pending")) && inv && <>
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
      {!canWrite && <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0" }}>{contractState === "suspended" || contractState === "ended" ? "Contrato suspenso ou encerrado: roster somente leitura, sem convites, cancelamentos ou remoções. Nenhuma cota está ativa." : "Somente leitura: sem controles de convite."}</p>}
      <MovementHistory contractId={contractId} refreshKey={movRefresh + contractVersion} />
    </section>
  );
}

const MR = { removal: "Remoção do beneficiário", redistribution: "Redistribuição entre beneficiários", replacement: "Substituição de beneficiário", license_added: "Licença adicionada (cota integral)", license_removed: "Licença retirada (saldo zerado)", resume_cycle: "Novo ciclo na retomada", contract_ended: "Saldos zerados no encerramento",
 plan_cycle: "Ciclo de plano" } as const;
const MK = { ai: "Busca IA", reveal: "Revelações" } as const;

function MovementHistory({ contractId, refreshKey }: { contractId: string; refreshKey: number }) {
  const [data, setData] = useState<CreditMovementList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seqRef = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const n = ++seqRef.current; setLoading(true); setError(null);
    try { const r = await fetchCorporateCreditMovements(contractId, signal); if (n === seqRef.current) setData(r); }
    catch (e) {
      if (n !== seqRef.current || signal?.aborted) return;
      setError(e instanceof CorporateApiError && e.status === 403 ? "Sem permissão (finance.read) para ler a movimentação de créditos." : "Não foi possível carregar a movimentação de créditos.");
    } finally { if (n === seqRef.current) setLoading(false); }
  }, [contractId]);
  useEffect(() => { const c = new AbortController(); void load(c.signal); return () => c.abort(); }, [load, refreshKey]);
  const list = data?.movements.slice(0, 200) ?? [];
  return (
    <section style={{ ...card, marginTop: 14 }} aria-label="Movimentação de créditos">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h3 style={h3}>Movimentação de créditos (mais recentes, até 200)</h3>
        <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px" }} disabled={loading} onClick={() => void load()}>{loading ? "Atualizando..." : "Atualizar"}</button>
      </div>
      {error && <Banner tone="error">{error} <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void load()}>Tentar novamente</button></Banner>}
      {data?.has_more && <div style={{ marginBottom: 8 }}><Banner tone="warn">Lista parcial: há movimentações mais antigas que não são exibidas.</Banner></div>}
      {loading && !data && !error && <div className="cc-skel" style={{ height: 60 }} aria-busy />}
      {data && !error && (list.length === 0 ? <div style={{ fontSize: 13, color: MUTED }}>Nenhuma movimentação de créditos registrada.</div> : (
        <div style={{ maxHeight: 360, overflow: "auto", border: `1px solid ${BORDER}`, borderRadius: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", color: MUTED, fontSize: 11, position: "sticky", top: 0, background: "#fff" }}>
              <th style={{ padding: 6 }}>Data</th><th>Licença</th><th>Carteira</th><th>Motivo</th><th>Variação</th><th>Saldo</th><th>Autor</th>
            </tr></thead>
            <tbody>{list.map(m => (
              <tr key={m.id} style={{ borderTop: `1px solid ${BORDER}` }}>
                <td style={{ padding: 6, whiteSpace: "nowrap" }}>{fmtDateTime(m.created_at)}</td>
                <td>#{m.seat_number}</td><td>{MK[m.credit_kind]}</td><td>{MR[m.reason]}</td>
                <td style={{ fontWeight: 700, color: m.delta < 0 ? "#a82a2a" : "#1f7a4d" }}>{m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                <td style={{ whiteSpace: "nowrap" }}>{m.balance_before} → {m.balance_after}</td>
                <td style={{ color: MUTED, overflowWrap: "anywhere", fontSize: 11 }}>{m.actor_id}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
