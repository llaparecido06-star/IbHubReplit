import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CorporateApiError, corporateRequestId, fetchCorporateBeneficiaries, fetchCorporateCommercial, previewCorporateCommercial,
  confirmCorporateCommercial, cancelCorporateCommercial,
  type BeneficiaryRoster, type CommercialPreview, type CommercialState, type CorporateCatalog, type CorporateDetail,
} from "@/services/corporateContracts";
import { fmtCents, fmtDateTime, formFromTerms, intervalLabel, planLabel, validateForm, calcTotals, type FormState } from "./helpers";
import { Banner, BORDER, Chip, Field, GOLD, MUTED, NAVY, btn, card, inputStyle } from "./ui";

type Frozen = { kind: "confirm" | "cancel"; contractId: string; uid: string; key: string; at: string; body: Record<string, unknown> };
const skey = (u: string, c: string) => `ibhub.corporate.commercial.${u}.${c}`;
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
const h3 = { fontSize: 12, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase" as const, color: MUTED, margin: "0 0 8px" };
const known = (s: number) => s >= 400 && s < 500 && s !== 408;

export function CommercialPanel({ detail, canWrite, locked, catalog, onChanged, onBusy }: {
  detail: CorporateDetail; canWrite: boolean; locked: boolean; catalog: CorporateCatalog | null;
  onChanged: () => Promise<boolean | void> | boolean | void; onBusy: (b: boolean) => void;
}) {
  const { user } = useAuth(); const uid = user?.id ?? "";
  const cid = detail.contract.id, ver = detail.contract.current_version;
  const terms = detail.revision.terms;
  const [state, setState] = useState<CommercialState | null>(null);
  const [stErr, setStErr] = useState(false);
  const [roster, setRoster] = useState<BeneficiaryRoster | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<FormState>(() => formFromTerms(terms));
  const [when, setWhen] = useState<"now" | "later">("now");
  const [whenAt, setWhenAt] = useState("");
  const [sel, setSel] = useState<number[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [prev, setPrev] = useState<CommercialPreview | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frozen, setFrozen] = useState<Frozen | null>(() => load(uid, cid));
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "warn"; text: string } | null>(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const busyRef = useRef(false); const onBusyRef = useRef(onBusy); onBusyRef.current = onBusy;
  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  const frozenRef = useRef(frozen); frozenRef.current = frozen;
  const seq = useRef(0); const last = useRef(Date.now());
  const editBaseVersion = useRef(ver);

  useEffect(() => { onBusyRef.current(busy || !!frozen || !!prev || open); }, [busy, frozen, prev, open]);
  useEffect(() => () => onBusyRef.current(false), []);
  useEffect(() => { setPrev(null); setAck(false); }, [f, when, whenAt, sel]);

  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const [s, r] = await Promise.all([fetchCorporateCommercial(cid), fetchCorporateBeneficiaries(cid)]);
      if (n !== seq.current) return; setState(s); setRoster(r); setStErr(false); last.current = Date.now();
    } catch { if (n === seq.current) setStErr(true); }
  }, [cid]);
  useEffect(() => { void refresh(); return () => { seq.current++; }; }, [refresh, ver]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !busyRef.current && !frozenRef.current && Date.now() - last.current > 45_000) void refresh(); }, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const pending = state?.pending && state.pending.status === "pending" ? state.pending : null;
  const oldCount = terms.seat_count;
  const live = useMemo(() => validateForm(f), [f]);
  const newCount = live.terms?.seat_count ?? NaN;
  const need = Number.isFinite(newCount) && newCount < oldCount ? oldCount - newCount : 0;
  const selOk = sel.length === need;
  const options = useMemo(() => { const l = [...(catalog ?? [])]; if (!l.some(p => p.id === terms.plan_id)) l.push({ id: terms.plan_id, name: detail.revision.plan_snapshot.name, features: [], ai_search_credits: 0, reveal_credits: 0, delivery_strategy: "" }); return l; }, [catalog, terms.plan_id, detail]);
  const quotaPlan = catalog?.find(p => p.id === f.plan_id);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF(p => ({ ...p, [k]: v }));
  const inp = (id: keyof FormState) => ({ id: `cm-${id}`, className: "cc-in", value: f[id] as string, style: inputStyle(!!errs[id]), disabled: busy, onChange: (e: { target: { value: string } }) => set(id, e.target.value as never) });

  const openForm = () => { editBaseVersion.current = ver; setF(formFromTerms(terms)); setWhen("now"); setWhenAt(""); setSel([]); setErrs({}); setPrev(null); setMsg(null); setOpen(true); };

  const doPreview = async () => {
    if (editBaseVersion.current !== ver) {
      setMsg({ tone: "error", text: "O contrato mudou durante a edição. Feche o formulário e reabra a proposta para revisar as condições atuais." });
      return;
    }
    const r = validateForm({ ...f, starts_at: formFromTerms(terms).starts_at });
    const e: Record<string, string> = { ...r.errors };
    delete e.starts_at;
    let eff: string | null = null;
    if (when === "later") {
      const d = new Date(whenAt);
      if (!whenAt || Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) e.when = "Escolha um momento futuro.";
      else if (d.getTime() >= new Date(terms.ends_at).getTime()) e.when = "Deve ser anterior ao fim atual do contrato.";
      else eff = d.toISOString();
    }
    if (r.terms && r.terms.ends_at && new Date(r.terms.ends_at) <= new Date(terms.starts_at)) e.ends_at = "O fim deve ser posterior ao início.";
    if (!selOk) e.sel = `Selecione exatamente ${need} licença(s) para retirar.`;
    setErrs(e);
    if (Object.keys(e).length || !r.terms) return;
    busyRef.current = true; setBusy(true); setMsg(null);
    try {
      const body = { expected_version: editBaseVersion.current, terms: { ...r.terms, starts_at: terms.starts_at }, effective_at: eff, remove_seats: [...sel].sort((a, b) => a - b) };
      setPrev(await previewCorporateCommercial(cid, body)); setAck(false);
    } catch (x) {
      const s = x instanceof CorporateApiError ? x.status : 0;
      setMsg({ tone: "error", text: s === 409 ? "O contrato mudou. Atualize e refaça a prévia." : s === 403 ? "Sem permissão." : s === 422 || s === 400 ? "O servidor recusou os dados. Revise os campos." : "Não foi possível gerar a prévia. Nada foi alterado." });
      if (s === 409) { void refresh(); void onChangedRef.current(); }
    } finally { busyRef.current = false; setBusy(false); }
  };

  const run = async (fz: Frozen, retry: boolean) => {
    if (busyRef.current) return; busyRef.current = true; setBusy(true); setMsg(null);
    let res;
    try {
      res = fz.kind === "confirm" ? await confirmCorporateCommercial(cid, fz.body, fz.key) : await cancelCorporateCommercial(cid, fz.body, fz.key);
    } catch (x) {
      const s = x instanceof CorporateApiError ? x.status : 0;
      if (known(s)) {
        drop(uid, cid); setFrozen(null); setPrev(null);
        setMsg({ tone: "error", text: s === 409 ? "Proposta desatualizada (409): o contrato mudou. Nada foi aplicado; atualize e revise antes de propor de novo." : s === 403 ? "Sem permissão (403). Nada foi aplicado." : s === 401 ? "Sessão indisponível (401). Entre novamente; nada foi aplicado." : `Solicitação recusada (${s}). Nada foi aplicado.${retry ? " A recuperação foi encerrada." : ""}` });
        void refresh(); void Promise.resolve(onChangedRef.current()).catch(() => {});
      } else {
        const fr = fz; if (!save(fr)) { /* already stored on first attempt */ } setFrozen(fr);
        setMsg({ tone: "warn", text: s === 503 ? "Serviço indisponível (503). A solicitação continua congelada; tente reenviar a mesma solicitação mais tarde." : "Resultado incerto: pode ter sido gravado. Reenvie exatamente a mesma solicitação (mesmo conteúdo e chave) para recuperar." });
      }
      busyRef.current = false; setBusy(false); return;
    }
    drop(uid, cid); setFrozen(null); setPrev(null); setOpen(false); setCancelAsk(false);
    let ok = false;
    try { const [, b] = await Promise.all([refresh(), Promise.resolve(onChangedRef.current())]); ok = b !== false; } catch { ok = false; }
    const t = res.status === "pending" ? "agendada (pendente)" : res.status === "applied" ? "aplicada" : "cancelada";
    setMsg({ tone: ok ? "ok" : "warn", text: `Alteração comercial ${t} (versão ${res.version})${res.replayed ? ", resultado anterior recuperado" : ""}.${ok ? "" : " A atualização da tela falhou; use Atualizar. A operação já foi gravada."}` });
    busyRef.current = false; setBusy(false);
  };

  const freeze = (kind: "confirm" | "cancel", body: Record<string, unknown>) => {
    const fz: Frozen = { kind, contractId: cid, uid, key: corporateRequestId(), at: new Date().toISOString(), body };
    if (!save(fz)) { setMsg({ tone: "error", text: "Não foi possível guardar a solicitação neste navegador. Nada foi enviado." }); return; }
    setFrozen(fz); void run(fz, false);
  };
  const discard = () => { if (!window.confirm("Descartar a solicitação congelada? Faça isso somente após verificar no servidor que ela não foi gravada.")) return; drop(uid, cid); setFrozen(null); setMsg(null); void refresh(); };

  const dis = !canWrite || locked || busy || !!frozen;
  const toggle = (n: number) => setSel(s => s.includes(n) ? s.filter(x => x !== n) : [...s, n]);
  const seatInfo = (n: number) => { const s = roster?.seats.find(x => x.seat_number === n); return s ? (s.assigned_user_id ? `ocupada (${s.assigned_email ?? "usuário vinculado"})` : s.invitation ? `convite pendente (${s.invitation.email})` : "vaga") : "—"; };
  const calc = live.terms ? calcTotals(live.terms.seat_count, live.terms.unit_price_cents, live.terms.discount_bps) : null;
  const row = (k: string, a: string, b: string) => <tr style={{ borderTop: `1px solid ${BORDER}` }}><td style={{ padding: 6, fontWeight: 700 }}>{k}</td><td>{a}</td><td style={{ fontWeight: 700, color: NAVY }}>{b}</td></tr>;

  return (
    <section style={card} aria-label="Alterações comerciais">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <h3 style={h3}>Alterações comerciais (contrato ativo)</h3>
        {canWrite && !open && !pending && <button type="button" className="cc-btn" style={btn("primary")} disabled={dis || !roster || !state} onClick={openForm}>Propor alteração comercial</button>}
      </div>
      <p style={{ fontSize: 12, color: MUTED, margin: "0 0 10px" }}>Edição de contrato ativo: não é rascunho. Mudanças de plano valem sempre a partir do próximo ciclo mensal; as demais, na data de execução escolhida. Empresas legadas não são afetadas.</p>
      {msg && <div style={{ marginBottom: 10 }}><Banner tone={msg.tone}>{msg.text}</Banner></div>}
      {stErr && <div style={{ marginBottom: 10 }}><Banner tone="error">Não foi possível carregar o estado comercial. <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void refresh()}>Tentar novamente</button></Banner></div>}
      {!state && !stErr && <div className="cc-skel" style={{ height: 50 }} aria-busy />}
      {!canWrite && <p style={{ fontSize: 12, color: MUTED }}>Somente leitura.</p>}

      {frozen && (
        <div style={{ ...card, borderColor: "#e8d08a", background: "#fffdf5", marginBottom: 10 }}>
          <strong style={{ fontSize: 13, color: "#7a5b0b" }}>{busy ? "Enviando..." : "Solicitação congelada, resultado incerto"}</strong>
          <div style={{ fontSize: 13, margin: "4px 0 8px" }}>{frozen.kind === "confirm" ? "Confirmação de alteração comercial" : "Cancelamento de alteração pendente"} · {fmtDateTime(frozen.at)}. Conteúdo e chave de idempotência estão congelados; nenhuma nova proposta pode ser criada.</div>
          {canWrite && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={busy} onClick={() => void run(frozen, true)}>{busy ? "Reenviando..." : "Reenviar a mesma solicitação"}</button>
            <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={discard}>Descartar solicitação</button>
          </div>}
        </div>
      )}

      {pending && (
        <div style={{ ...card, background: "#faf8f1", marginBottom: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}><Chip color={GOLD}>Pendente</Chip><Chip color={pending.commercial_done ? "#1f7a4d" : MUTED}>Comercial {pending.commercial_done ? "aplicado" : "a aplicar"}</Chip><Chip color={pending.plan_done ? "#1f7a4d" : MUTED}>Plano {pending.plan_done ? "aplicado" : pending.plan_effective_at ? "a aplicar" : "sem troca"}</Chip></div>
          <div style={{ fontSize: 13 }}>Comercial: {fmtDateTime(pending.effective_at)} · Plano: {pending.plan_effective_at ? fmtDateTime(pending.plan_effective_at) : "sem troca de plano"} · {planLabel(pending.input.terms.plan_id)} · {pending.input.terms.seat_count} licenças · {fmtCents(calcTotals(pending.input.terms.seat_count, pending.input.terms.unit_price_cents, pending.input.terms.discount_bps).total)}/{intervalLabel(pending.input.terms.billing_interval)}{pending.input.remove_seats.length > 0 && ` · retirar licenças ${pending.input.remove_seats.join(", ")}`}</div>
          <div style={{ fontSize: 12, color: MUTED, margin: "6px 0" }}>Proposta criada em {fmtDateTime(pending.created_at)}. Outra proposta só pode ser feita após concluir ou cancelar esta.</div>
          {canWrite && (cancelAsk ? (
            <div role="alertdialog" style={{ padding: 10, border: `1px solid ${GOLD}`, borderRadius: 10 }}>
              <p style={{ fontSize: 13, margin: "0 0 8px" }}>Cancela somente as fases ainda não aplicadas. {pending.commercial_done ? "A fase comercial já aplicada NÃO será revertida." : ""} {pending.plan_done ? "A troca de plano já aplicada NÃO será revertida." : ""}</p>
              <button type="button" className="cc-btn" style={btn("danger")} disabled={dis} onClick={() => freeze("cancel", { expected_version: ver, change_id: pending.id })}>{busy ? "Enviando..." : "Confirmar cancelamento das fases pendentes"}</button>
              <button type="button" className="cc-btn" style={{ ...btn(), marginLeft: 8 }} disabled={busy} onClick={() => setCancelAsk(false)}>Voltar</button>
            </div>
          ) : <button type="button" className="cc-btn" style={btn("danger")} disabled={dis} onClick={() => setCancelAsk(true)}>Cancelar fases pendentes</button>)}
        </div>
      )}
      {state && !pending && !open && !frozen && <div style={{ fontSize: 13, color: MUTED }}>Nenhuma alteração pendente. Próximo ciclo mensal: {fmtDateTime(state.next_cycle_at)}.</div>}

      {open && canWrite && !pending && !frozen && (
        <div style={{ marginTop: 10 }}>
          <div className="cc-form-grid">
            <Field id="cm-company_name" label="Empresa" error={errs.company_name}><input {...inp("company_name")} maxLength={200} /></Field>
            <Field id="cm-plan_id" label="Plano" error={errs.plan_id} hint={`Troca de plano vale a partir de ${fmtDateTime(state?.next_cycle_at ?? null)} (próximo ciclo).`}>
              <select {...inp("plan_id")}>{options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </Field>
            <Field id="cm-financial_contact_name" label="Contato financeiro" error={errs.financial_contact_name}><input {...inp("financial_contact_name")} /></Field>
            <Field id="cm-financial_contact_email" label="E-mail financeiro" error={errs.financial_contact_email}><input {...inp("financial_contact_email")} type="email" /></Field>
            <Field id="cm-seat_count" label={`Licenças (atual ${oldCount})`} error={errs.seat_count}><input {...inp("seat_count")} inputMode="numeric" /></Field>
            <Field id="cm-billing_interval" label="Periodicidade"><select {...inp("billing_interval")}><option value="month">Mensal</option><option value="year">Anual</option></select></Field>
            <Field id="cm-unit_price" label={`Preço por licença / ${intervalLabel(f.billing_interval)} (R$)`} error={errs.unit_price}><input {...inp("unit_price")} inputMode="decimal" /></Field>
            <Field id="cm-discount" label="Desconto (%)" error={errs.discount}><input {...inp("discount")} inputMode="decimal" /></Field>
            <Field id="cm-starts_at" label="Início original (somente leitura, âncora do ciclo)"><input id="cm-starts_at" className="cc-in" style={inputStyle()} value={fmtDateTime(terms.starts_at)} readOnly disabled /></Field>
            <Field id="cm-ends_at" label="Fim" error={errs.ends_at}><input {...inp("ends_at")} type="datetime-local" /></Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Field id="cm-commercial_terms" label={`Condições adicionais (${f.commercial_terms.length}/2000)`} error={errs.commercial_terms}><textarea {...inp("commercial_terms")} rows={3} maxLength={2000} style={{ ...inputStyle(!!errs.commercial_terms), resize: "vertical" }} /></Field>
          </div>
          <fieldset style={{ margin: "12px 0", border: `1px solid ${BORDER}`, borderRadius: 8, padding: 10 }}>
            <legend style={{ fontSize: 11, fontWeight: 800, color: MUTED, textTransform: "uppercase" }}>Execução comercial</legend>
            <label style={{ fontSize: 13, display: "block" }}><input type="radio" checked={when === "now"} disabled={busy} onChange={() => setWhen("now")} /> Agora</label>
            <label style={{ fontSize: 13, display: "block", marginTop: 4 }}><input type="radio" checked={when === "later"} disabled={busy} onChange={() => setWhen("later")} /> Em data futura, antes do fim atual ({fmtDateTime(terms.ends_at)})</label>
            {when === "later" && <input className="cc-in" style={{ ...inputStyle(!!errs.when), marginTop: 6, maxWidth: 260 }} type="datetime-local" value={whenAt} disabled={busy} onChange={e => setWhenAt(e.target.value)} aria-label="Data de execução" />}
            {errs.when && <div role="alert" style={{ fontSize: 12, color: "#c0392b", marginTop: 4 }}>{errs.when}</div>}
            <p style={{ fontSize: 12, color: MUTED, margin: "8px 0 0" }}>A data vale para preço, licenças e demais condições. O plano muda sempre no próximo ciclo mensal, independentemente desta data.</p>
          </fieldset>
          {Number.isFinite(newCount) && newCount > oldCount && (
            <div style={{ marginBottom: 12 }}><Banner tone="info">+{newCount - oldCount} licença(s) nova(s) recebem a cota INTEGRAL do plano ATIVO na data de execução{quotaPlan && f.plan_id !== terms.plan_id ? " (o plano atual, não o novo plano, até o próximo ciclo)" : ""}, sem proporcionalidade.</Banner></div>
          )}
          {need > 0 && (
            <div style={{ marginBottom: 12 }} role="group" aria-label="Licenças a retirar">
              <Banner tone="warn">Escolha EXATAMENTE {need} licença(s) para retirar (selecionadas {sel.length}). Nada é escolhido automaticamente; ocupadas e vagas podem ser retiradas.</Banner>
              <div style={{ maxHeight: 220, overflow: "auto", border: `1px solid ${BORDER}`, borderRadius: 8, marginTop: 6 }}>
                {(roster?.seats ?? []).map(s => (
                  <label key={s.seat_number} style={{ display: "flex", gap: 8, padding: "6px 10px", fontSize: 13, borderTop: `1px solid ${BORDER}`, alignItems: "center" }}>
                    <input type="checkbox" checked={sel.includes(s.seat_number)} disabled={busy || (!sel.includes(s.seat_number) && sel.length >= need)} onChange={() => toggle(s.seat_number)} />
                    <strong>#{s.seat_number}</strong><span style={{ color: MUTED }}>{seatInfo(s.seat_number)}</span>
                  </label>
                ))}
              </div>
              {errs.sel && <div role="alert" style={{ fontSize: 12, color: "#c0392b", marginTop: 4 }}>{errs.sel}</div>}
            </div>
          )}
          {calc && <div style={{ padding: "10px 12px", background: "#f7f5ee", border: `1px solid ${BORDER}`, borderRadius: 8, fontSize: 13, marginBottom: 12 }}>Total estimado localmente: <strong>{fmtCents(calc.total)}</strong>/{intervalLabel(f.billing_interval)}. O valor oficial vem da prévia do servidor.</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="cc-btn" style={btn()} disabled={busy} onClick={() => setOpen(false)}>Fechar</button>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={dis || stErr || (need > 0 && !selOk)} onClick={() => void doPreview()}>{busy && !prev ? "Gerando prévia..." : "Gerar prévia no servidor"}</button>
          </div>

          {prev && (
            <div style={{ ...card, marginTop: 14, background: "#faf8f1" }} aria-label="Prévia do servidor">
              <strong style={{ color: NAVY }}>Revisão da prévia</strong>
              <div style={{ overflowX: "auto", marginTop: 8 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead><tr style={{ textAlign: "left", color: MUTED, fontSize: 11 }}><th style={{ padding: 6 }}>Item</th><th>Antes</th><th>Depois</th></tr></thead>
                <tbody>
                  {row(`Total / ${intervalLabel(prev.input.terms.billing_interval)}`, fmtCents(prev.current_total_cents), fmtCents(prev.new_total_cents))}
                  {row("Licenças", String(oldCount), String(prev.input.terms.seat_count))}
                  {row("Execução comercial", "—", prev.input.effective_at ? fmtDateTime(prev.input.effective_at) : "Agora")}
                  {row("Plano", detail.revision.plan_snapshot.name, prev.plan_effective_at ? `${prev.new_plan_snapshot.name} em ${fmtDateTime(prev.plan_effective_at)}` : "Sem troca")}
                </tbody>
              </table></div>
              {prev.added_seats > 0 && <p style={{ fontSize: 13, margin: "8px 0 0" }}>+{prev.added_seats} licença(s) nova(s) com a cota integral do plano ativo na execução.</p>}
              {prev.removed_seats.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <Banner tone="error">Destrutivo: as licenças retiradas têm busca IA E revelações zeradas, quem as ocupa na data de execução perde o acesso, e convites são cancelados. Não há redistribuição; saldos pessoais não mudam. Os saldos abaixo são estimativas e podem mudar até a execução.</Banner>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 6 }}>
                    <thead><tr style={{ textAlign: "left", color: MUTED, fontSize: 11 }}><th style={{ padding: 6 }}>Licença</th><th>Ocupante</th><th>IA (est.)</th><th>Revelações (est.)</th></tr></thead>
                    <tbody>{prev.removed_seats.map(r => <tr key={r.seat_number} style={{ borderTop: `1px solid ${BORDER}` }}><td style={{ padding: 6, fontWeight: 700 }}>#{r.seat_number}</td><td>{r.assigned_user_id ? "Ocupada" : "Vaga"}</td><td>{r.ai_remaining}</td><td>{r.reveal_remaining}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <label style={{ display: "flex", gap: 8, fontSize: 13, margin: "12px 0", alignItems: "flex-start" }}>
                <input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} disabled={busy} />
                <span>Entendo e confirmo esta alteração{prev.removed_seats.length > 0 ? ", incluindo zerar saldos e revogar o acesso das licenças retiradas" : ""}.</span>
              </label>
              <button type="button" className="cc-btn" style={btn(prev.removed_seats.length ? "danger" : "primary")} disabled={dis || !ack} onClick={() => freeze("confirm", { input: prev.input, preview_hash: prev.preview_hash })}>{busy ? "Enviando..." : "Confirmar alteração comercial"}</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
