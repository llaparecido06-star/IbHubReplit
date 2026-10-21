import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CorporateApiError, corporateRequestId, fetchCorporateLifecycle, previewCorporateLifecycle, confirmCorporateLifecycle, cancelCorporateLifecycle,
  type CorporateDetail, type LifecyclePreview, type LifecycleState,
} from "@/services/corporateContracts";
import { fmtDateTime } from "./helpers";
import { Banner, BORDER, Chip, GOLD, MUTED, NAVY, btn, card } from "./ui";

type Frozen = { kind: "confirm" | "cancel"; contractId: string; uid: string; key: string; at: string; body: Record<string, unknown> };
const skey = (u: string, c: string) => `ibhub.corporate.lifecycle.${u}.${c}`;
const HASH = /^[a-f0-9]{64}$/;
function load(uid: string, cid: string): Frozen | null {
  try {
    const r = sessionStorage.getItem(skey(uid, cid)); if (!r) return null;
    const a = JSON.parse(r) as Record<string, unknown>; const b = a?.body as Record<string, unknown> | undefined;
    const ok = !!a && !!b && typeof b === "object" && a.contractId === cid && a.uid === uid && typeof a.key === "string" && a.key.length >= 8 && a.key.length <= 64 && typeof a.at === "string"
      && (a.kind === "confirm" ? typeof b.preview_hash === "string" && HASH.test(b.preview_hash) && !!b.input && typeof b.input === "object"
        : a.kind === "cancel" ? Number.isInteger(b.expected_version) && typeof b.change_id === "string" && b.change_id.length <= 64 : false);
    if (!ok) { sessionStorage.removeItem(skey(uid, cid)); return null; }
    return a as unknown as Frozen;
  } catch { return null; }
}
const save = (f: Frozen) => { try { sessionStorage.setItem(skey(f.uid, f.contractId), JSON.stringify(f)); return sessionStorage.getItem(skey(f.uid, f.contractId)) !== null; } catch { return false; } };
const drop = (u: string, c: string) => { try { sessionStorage.removeItem(skey(u, c)); } catch { /* noop */ } };
const known = (s: number) => s >= 400 && s < 500 && s !== 408;
const h3 = { fontSize: 12, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase" as const, color: MUTED, margin: "0 0 8px" };
const LABEL = { suspend: "Suspender", resume: "Retomar", end: "Encerrar" } as const;
type Act = keyof typeof LABEL;

export function LifecyclePanel({ detail, canWrite, locked, onChanged, onBusy }: {
  detail: CorporateDetail; canWrite: boolean; locked: boolean;
  onChanged: () => Promise<boolean | void> | boolean | void; onBusy: (b: boolean) => void;
}) {
  const { user } = useAuth(); const uid = user?.id ?? "";
  const cid = detail.contract.id, ver = detail.contract.current_version;
  const endsAt = detail.revision.terms.ends_at;
  const [state, setState] = useState<LifecycleState | null>(null);
  const cstate = state && state.current_version >= ver ? state.state : detail.contract.state;
  const [stErr, setStErr] = useState(false);
  const [act, setAct] = useState<Act | null>(null);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [whenAt, setWhenAt] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [prev, setPrev] = useState<LifecyclePreview | null>(null);
  const [ack, setAck] = useState(false);
  const [zeroAck, setZeroAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frozen, setFrozen] = useState<Frozen | null>(() => load(uid, cid));
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const busyRef = useRef(false); const onBusyRef = useRef(onBusy); onBusyRef.current = onBusy;
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  const frozenRef = useRef(frozen); frozenRef.current = frozen;
  const seq = useRef(0); const last = useRef(Date.now());
  const base = useRef(ver);

  useEffect(() => { onBusyRef.current(busy || !!frozen || !!prev || !!act); }, [busy, frozen, prev, act]);
  useEffect(() => () => onBusyRef.current(false), []);
  useEffect(() => { setPrev(null); setAck(false); setZeroAck(false); }, [act, when, whenAt]);
  // A due termination can be applied by the worker or this panel's state read.
  // Refresh sibling roster, list and revision too, without rebasing an open form.
  useEffect(() => {
    if (state && state.current_version > ver && !busy && !frozen && !act) {
      void Promise.resolve(onChangedRef.current()).catch(() => {});
    }
  }, [state?.current_version, ver, busy, frozen, act]);

  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try { const s = await fetchCorporateLifecycle(cid); if (n !== seq.current) return; setState(s); setStErr(false); last.current = Date.now(); }
    catch { if (n === seq.current) setStErr(true); }
  }, [cid]);
  useEffect(() => { void refresh(); return () => { seq.current++; }; }, [refresh, ver]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !busyRef.current && !frozenRef.current && Date.now() - last.current > 30_000) void refresh(); }, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const pending = state?.pending ?? null;
  const due = pending ? new Date(pending.effective_at).getTime() <= Date.now() : false;
  const dis = !canWrite || locked || busy || !!frozen;

  const pick = (a: Act) => { base.current = ver; setAct(a); setWhen("now"); setWhenAt(""); setErr(null); setMsg(null); setPrev(null); };
  const doPreview = async () => {
    if (!act) return;
    if (base.current !== ver) { setMsg({ tone: "error", text: "O contrato mudou durante a operação. Feche e reabra para revisar o estado atual." }); return; }
    let eff: string | null = null;
    if (act === "end" && when === "later") {
      const d = new Date(whenAt);
      if (!whenAt || Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) { setErr("Escolha um momento futuro."); return; }
      if (d.getTime() > new Date(endsAt).getTime()) { setErr("Deve ser igual ou anterior ao fim do contrato."); return; }
      eff = d.toISOString();
    }
    setErr(null); busyRef.current = true; setBusy(true); setMsg(null);
    try { setPrev(await previewCorporateLifecycle(cid, { expected_version: base.current, action: act, effective_at: eff })); setAck(false); setZeroAck(false); }
    catch (x) {
      const s = x instanceof CorporateApiError ? x.status : 0;
      setMsg({ tone: "error", text: s === 409 && act === "suspend"
        ? "Não é possível suspender: há uma proposta comercial pendente (409). Resolva ou cancele a alteração comercial pendente primeiro e gere a prévia novamente."
        : s === 409 ? "O contrato mudou ou há uma operação pendente que bloqueia esta ação (409). Atualize e refaça a prévia."
        : s === 403 ? "Sem permissão." : s === 422 || s === 400 ? "O servidor recusou os dados. Revise a data." : "Não foi possível gerar a prévia. Nada foi alterado." });
      if (s === 409) { void refresh(); void Promise.resolve(onChangedRef.current()).catch(() => {}); }
    } finally { busyRef.current = false; setBusy(false); }
  };

  const run = async (fz: Frozen, retry: boolean) => {
    if (busyRef.current) return; busyRef.current = true; setBusy(true); setMsg(null);
    let res;
    try { res = fz.kind === "confirm" ? await confirmCorporateLifecycle(cid, fz.body, fz.key) : await cancelCorporateLifecycle(cid, fz.body, fz.key); }
    catch (x) {
      const s = x instanceof CorporateApiError ? x.status : 0;
      if (retry && (s === 401 || s === 403)) {
        setMsg({ tone: "warn", text: "Não foi possível verificar a solicitação anterior por falta de sessão ou permissão. O resultado continua incerto: recupere o acesso e reenvie a mesma solicitação, sem criar outra operação." });
        busyRef.current = false; setBusy(false); return;
      }
      if (known(s)) {
        drop(uid, cid); setFrozen(null); setPrev(null);
        setMsg({ tone: "error", text: s === 409 ? "Operação desatualizada ou bloqueada (409). Nada foi aplicado; atualize e revise. Se for suspensão, resolva a alteração comercial pendente antes." : s === 403 ? "Sem permissão (403). Nada foi aplicado." : s === 401 ? "Sessão indisponível (401). Entre novamente; nada foi aplicado." : `Solicitação recusada (${s}). Nada foi aplicado.${retry ? " A recuperação foi encerrada." : ""}` });
        void refresh(); void Promise.resolve(onChangedRef.current()).catch(() => {});
      } else {
        save(fz); setFrozen(fz);
        setMsg({ tone: "warn", text: s === 503 ? "Serviço indisponível (503). A solicitação continua congelada; reenvie a mesma solicitação mais tarde." : "Resultado incerto: pode ter sido gravado. Reenvie exatamente a mesma solicitação (mesmo conteúdo e chave)." });
      }
      busyRef.current = false; setBusy(false); return;
    }
    drop(uid, cid); setFrozen(null); setPrev(null); setAct(null); setCancelAsk(false);
    let ok = false;
    try { const [, b] = await Promise.all([refresh(), Promise.resolve(onChangedRef.current())]); ok = b !== false; } catch { ok = false; }
    const t = res.status === "pending" ? "agendado" : res.status === "applied" ? "aplicado" : "cancelado";
    setMsg({ tone: ok ? "ok" : "warn", text: `Ciclo de vida ${t} (versão ${res.version})${res.replayed ? ", resultado anterior recuperado" : ""}.${ok ? "" : " A atualização da tela falhou; use Atualizar. A operação já foi gravada."}` });
    busyRef.current = false; setBusy(false);
  };
  const freeze = (kind: "confirm" | "cancel", body: Record<string, unknown>) => {
    const fz: Frozen = { kind, contractId: cid, uid, key: corporateRequestId(), at: new Date().toISOString(), body };
    if (!save(fz)) { setMsg({ tone: "error", text: "Não foi possível guardar a solicitação neste navegador. Nada foi enviado." }); return; }
    setFrozen(fz); void run(fz, false);
  };
  const discard = () => { if (!window.confirm("Descartar a solicitação congelada? Faça isso somente após verificar no servidor que ela não foi gravada.")) return; drop(uid, cid); setFrozen(null); setMsg(null); void refresh(); };

  const zero = prev?.credit_effect === "zero";
  const effectText = (p: LifecyclePreview) => p.credit_effect === "zero"
    ? "Os saldos de crédito CORPORATIVOS das licenças serão zerados."
    : p.credit_effect === "current_cycle"
      ? `Retomada em novo ciclo${p.cycle_start ? ` (início ${fmtDateTime(p.cycle_start)})` : ""}: as carteiras recebem a cota INTEGRAL atual do plano, sem acúmulo do período suspenso.`
      : p.input.action === "suspend" ? "Os saldos corporativos ficam preservados e não acumulam durante a suspensão." : "Retomada no mesmo ciclo: o saldo restante é preservado.";
  const actions: Act[] = cstate === "active" ? ["suspend", "end"] : cstate === "suspended" ? ["resume", "end"] : [];
  const chip = cstate === "active" ? "Ativo" : cstate === "suspended" ? "Suspenso" : "Encerrado";

  return (
    <section style={{ ...card, borderLeft: `4px solid ${GOLD}` }} aria-label="Ciclo de vida do contrato" data-testid="panel-lifecycle">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <h3 style={h3}>Ciclo de vida do contrato corporativo</h3>
        <div style={{ display: "flex", gap: 6 }}><Chip color={GOLD}>{chip}</Chip><Chip color={NAVY}>Licença negociada</Chip></div>
      </div>
      <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>Atua somente sobre o contrato corporativo e seus saldos corporativos. Não há cobrança nem cancelamento no provedor de pagamento, e assinaturas e saldos pessoais não são afetados.</p>
      {msg && <div style={{ marginBottom: 10 }}><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      {stErr && <div style={{ marginBottom: 10 }}><Banner tone="error">Não foi possível carregar o estado do ciclo de vida. <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void refresh()}>Tentar novamente</button></Banner></div>}
      {!state && !stErr && <div className="cc-skel" style={{ height: 50 }} aria-busy />}
      {!canWrite && <p style={{ fontSize: 12, color: MUTED }}>Somente leitura.</p>}
      {state?.suspended_at && cstate === "suspended" && <div style={{ fontSize: 13, marginBottom: 8 }}>Suspenso desde {fmtDateTime(state.suspended_at)}. Saldos preservados, sem acúmulo.</div>}
      {cstate === "ended" && <div style={{ fontSize: 13, color: MUTED }}>Contrato encerrado. Um encerramento executado não pode ser desfeito.</div>}

      {frozen && (
        <div style={{ ...card, borderColor: "#e8d08a", background: "#fffdf5", marginBottom: 10 }}>
          <strong style={{ fontSize: 13, color: "#7a5b0b" }}>{busy ? "Enviando..." : "Solicitação congelada, resultado incerto"}</strong>
          <div style={{ fontSize: 13, margin: "4px 0 8px" }}>{frozen.kind === "confirm" ? "Confirmação de ciclo de vida" : "Cancelamento de encerramento agendado"} · {fmtDateTime(frozen.at)}. Conteúdo e chave estão congelados; nenhuma nova ação pode ser criada.</div>
          {canWrite && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={busy} onClick={() => void run(frozen, true)}>{busy ? "Reenviando..." : "Reenviar a mesma solicitação"}</button>
            <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={discard}>Descartar solicitação</button>
          </div>}
        </div>
      )}

      {pending && (
        <div style={{ ...card, background: "#faf8f1", marginBottom: 10 }}>
          <div style={{ marginBottom: 6 }}><Chip color={GOLD}>Encerramento agendado</Chip></div>
          <div style={{ fontSize: 13 }}>Encerramento em {fmtDateTime(pending.effective_at)}, solicitado por {pending.requested_by}. Enquanto estiver pendente, novas prévias comerciais são bloqueadas pelo servidor.</div>
          {due ? <div style={{ fontSize: 12, color: MUTED, marginTop: 6 }}>O horário já chegou: o cancelamento não é mais possível.</div>
            : canWrite && (cancelAsk ? (
              <div role="alertdialog" style={{ padding: 10, border: `1px solid ${GOLD}`, borderRadius: 10, marginTop: 8 }}>
                <p style={{ fontSize: 13, margin: "0 0 8px" }}>O contrato continua como está e o bloqueio comercial é removido. Só é possível antes do horário agendado.</p>
                <button type="button" className="cc-btn" style={btn("danger")} disabled={dis} onClick={() => freeze("cancel", { expected_version: ver, change_id: pending.id })}>{busy ? "Enviando..." : "Confirmar cancelamento do encerramento"}</button>
                <button type="button" className="cc-btn" style={{ ...btn(), marginLeft: 8 }} disabled={busy} onClick={() => setCancelAsk(false)}>Voltar</button>
              </div>
            ) : <button type="button" className="cc-btn" style={{ ...btn("danger"), marginTop: 8 }} disabled={dis} onClick={() => setCancelAsk(true)}>Cancelar encerramento agendado</button>)}
        </div>
      )}

      {canWrite && state && !pending && !frozen && !act && actions.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {actions.map(a => <button key={a} type="button" className="cc-btn" style={btn(a === "end" ? "danger" : "primary")} disabled={dis} onClick={() => pick(a)} data-testid={`button-lifecycle-${a}`}>{LABEL[a]} contrato</button>)}
        </div>
      )}

      {act && canWrite && !pending && !frozen && (
        <div style={{ marginTop: 10 }}>
          <strong style={{ color: NAVY }}>{LABEL[act]} contrato</strong>
          {act === "end" ? (
            <fieldset style={{ margin: "10px 0", border: `1px solid ${BORDER}`, borderRadius: 8, padding: 10 }}>
              <legend style={{ fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase" }}>Execução</legend>
              <label style={{ fontSize: 13, display: "block" }}><input type="radio" checked={when === "now"} disabled={busy} onChange={() => setWhen("now")} /> Encerrar agora</label>
              <label style={{ fontSize: 13, display: "block", marginTop: 4 }}><input type="radio" checked={when === "later"} disabled={busy} onChange={() => setWhen("later")} /> Em data futura, até o fim do contrato ({fmtDateTime(endsAt)})</label>
              {when === "later" && <input className="cc-in" style={{ marginTop: 6, maxWidth: 260, padding: 8, border: `1px solid ${err ? "#c0392b" : BORDER}`, borderRadius: 8 }} type="datetime-local" value={whenAt} disabled={busy} onChange={e => setWhenAt(e.target.value)} aria-label="Data de encerramento" />}
              {err && <div role="alert" style={{ fontSize: 12, color: "#c0392b", marginTop: 4 }}>{err}</div>}
            </fieldset>
          ) : <p style={{ fontSize: 13, margin: "8px 0" }}>{act === "suspend" ? "A suspensão é imediata. Exige que não haja proposta comercial pendente." : "A retomada é imediata."}</p>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={() => { setAct(null); setPrev(null); }}>Fechar</button>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={dis} onClick={() => void doPreview()}>{busy && !prev ? "Gerando prévia..." : "Gerar prévia no servidor"}</button>
          </div>
          {prev && (
            <div style={{ ...card, marginTop: 14, background: "#faf8f1" }} aria-label="Prévia do servidor">
              <strong style={{ color: NAVY }}>Revisão da prévia</strong>
              <div style={{ fontSize: 13, margin: "8px 0" }}>Estado: {prev.from_state} para {prev.to_state} · execução {prev.input.effective_at ? fmtDateTime(prev.effective_at) : "imediata"} · {prev.beneficiaries} beneficiário(s)</div>
              <div style={{ fontSize: 13 }}>{effectText(prev)}</div>
              <div style={{ fontSize: 13, margin: "6px 0" }}>{zero
                ? `Na execução: ${prev.pending_invitations} convite(s) pendente(s) e ${prev.commercial_cancellations} etapa(s) comercial(is) serão cancelados.`
                : "Convites não são cancelados por esta operação; continuam sujeitos aos prazos originais."}</div>
              {zero && <div style={{ marginTop: 8 }}><Banner tone="error">Destrutivo: saldos corporativos estimados a zerar: {prev.estimated_ai} busca IA e {prev.estimated_reveal} revelações (estimativa, pode mudar até a execução). Saldos pessoais não mudam e não há ação no provedor de pagamento.</Banner></div>}
              <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "12px 0 6px", alignItems: "flex-start" }}>
                <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} disabled={busy} />
                <span>Entendo e confirmo esta operação conforme a prévia do servidor.</span>
              </label>
              {zero && <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "0 0 12px", alignItems: "flex-start" }}>
                <input type="checkbox" checked={zeroAck} onChange={e => setZeroAck(e.target.checked)} disabled={busy} />
                <span>Confirmo que os saldos corporativos serão zerados e que isso não pode ser desfeito.</span>
              </label>}
              <button type="button" className="cc-btn" style={btn(zero || prev.to_state === "ended" ? "danger" : "primary")} disabled={dis || !ack || (zero && !zeroAck)} onClick={() => freeze("confirm", { input: prev.input, preview_hash: prev.preview_hash })}>{busy ? "Enviando..." : `Confirmar: ${LABEL[prev.input.action].toLowerCase()}`}</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
