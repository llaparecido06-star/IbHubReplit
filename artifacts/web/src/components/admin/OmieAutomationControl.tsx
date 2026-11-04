import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAdminAccess } from "@/context/AdminAccessContext";
import type { OmiePreview } from "@/services/omieApi";
import {
  fetchAutomation, configureAutomation, recoverAutomationCase, OmieAutomationError,
  type AutomationCase, type AutomationControl,
} from "@/services/omieAutomationApi";
import {
  PHRASES, RECOVER_PHRASE, GATE_TEXT, MODE_LABEL, CASE_LABEL, MAX_POLLS, allowedActions, gateProblems,
  canManageAutomation, canReadAutomation, pinnedContext, ATTENTION, codeText, cutoffMessage, recoverEligible, shouldPoll, previewFreshness, sanitizeCode,
  type AutomationAction,
} from "@/lib/omieAutomationGate";
import { AlertCircle, Loader2, Pause, Play, Power, RefreshCw, RotateCcw, ShieldCheck, Zap } from "lucide-react";

const POLL_MS = 5000;
const dt = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};
function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16));
}
const safe = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 120) : null);
const toErr = (e: unknown) => (e instanceof OmieAutomationError ? e : new OmieAutomationError("Não foi possível confirmar o resultado.", 0));

const MODE_TONE = { off: "bg-slate-100 text-slate-700 border-slate-200", active: "bg-emerald-50 text-emerald-800 border-emerald-200", paused: "bg-amber-50 text-amber-800 border-amber-200" };
const CASE_TONE: Record<AutomationCase["status"], string> = {
  queued: "bg-slate-100 text-slate-700", held: "bg-amber-50 text-amber-800", processing: "bg-blue-50 text-blue-700", retry: "bg-blue-50 text-blue-700",
  review: "bg-amber-50 text-amber-800", completed: "bg-emerald-50 text-emerald-700", dead: "bg-rose-50 text-rose-700", historical: "bg-slate-100 text-slate-500",
};

export function OmieAutomationControl({ preview }: { preview: OmiePreview | null }) {
  const access = useAdminAccess();
  if (access.isLoading || !canReadAutomation(access)) return null;
  return <Inner preview={preview} canManage={canManageAutomation(access)} access={access} />;
}

function Inner({ preview, canManage, access }: { preview: OmiePreview | null; canManage: boolean; access: { is_super_admin: boolean; permissions: string[] } }) {
  const [control, setControl] = useState<AutomationControl | null>(null);
  const [cases, setCases] = useState<AutomationCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<OmieAutomationError | null>(null);
  const [action, setAction] = useState<AutomationAction | null>(null);
  const [phrase, setPhrase] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mutErr, setMutErr] = useState<OmieAutomationError | null>(null);
  const [pending, setPending] = useState<{ key: string; id: string } | null>(null);
  const [recoverFor, setRecoverFor] = useState<string | null>(null);
  const [recoverPhrase, setRecoverPhrase] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<number | null>(null);
  const polls = useRef(0);

  const stopAll = () => {
    ctrl.current?.abort(); ctrl.current = new AbortController();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null; gen.current += 1;
    return { g: gen.current, signal: ctrl.current.signal };
  };

  const load = useCallback(async (fromPoll = false) => {
    const { g, signal } = stopAll();
    if (!fromPoll) { polls.current = 0; setLoading(true); }
    try {
      const r = await fetchAutomation(signal);
      if (g !== gen.current) return;
      setControl(r.control); setCases(r.cases); setLoadErr(null);
      if (shouldPoll(r.cases) && polls.current < MAX_POLLS) {
        polls.current += 1;
        timer.current = window.setTimeout(() => void load(true), POLL_MS);
      }
    } catch (e) {
      if (g !== gen.current || signal.aborted) return;
      setLoadErr(toErr(e));
    } finally {
      if (g === gen.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    let uid: string | null | undefined;
    void supabase.auth.getSession().then(({ data }) => { if (uid === undefined) uid = data.session?.user.id ?? null; });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      const next = session?.user.id ?? null;
      if (uid === undefined) { uid = next; return; }
      if (next !== uid) {
        uid = next; stopAll();
        setControl(null); setCases([]); setLoadErr(null); setMutErr(null); setPending(null);
        setAction(null); setPhrase(""); setReviewed(false); setConfirming(false); setRecoverFor(null); setRecoverPhrase(""); setBusy(false);
        if (next) void load();
      }
    });
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { data.subscription.unsubscribe(); ctrl.current?.abort(); if (timer.current) window.clearTimeout(timer.current); window.clearInterval(tick); gen.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (a: AutomationAction | null) => { setAction(a); setPhrase(""); setReviewed(false); setConfirming(false); setMutErr(null); };

  const problems = action && control ? gateProblems({ action, mode: control.mode, access, preview, flowReviewed: reviewed, phrase, now }) : [];
  const freshness = previewFreshness(preview, now);

  const submit = async (retry: boolean) => {
    if (!action || !control) return;
    const key = `configure:${action}`;
    const reqId = retry && pending?.key === key ? pending.id : newId();
    setPending({ key, id: reqId });
    const { g, signal } = stopAll();
    setBusy(true); setMutErr(null);
    try {
      await configureAutomation(reqId, action, action === "pause" ? null : preview?.id ?? null, signal);
      if (g !== gen.current) return;
      setPending(null); pick(null);
    } catch (e) {
      if (g !== gen.current || signal.aborted) return;
      const err = toErr(e);
      if (!err.outcomeUnknown) setPending(null);
      setMutErr(err);
    } finally {
      if (g === gen.current) { setBusy(false); void load(); }
    }
  };

  const recover = async (id: string, retry: boolean) => {
    const key = `recover:${id}`;
    const reqId = retry && pending?.key === key ? pending.id : newId();
    setPending({ key, id: reqId });
    const { g, signal } = stopAll();
    setBusy(true); setMutErr(null);
    try {
      await recoverAutomationCase(id, reqId, signal);
      if (g !== gen.current) return;
      setPending(null); setRecoverFor(null); setRecoverPhrase("");
    } catch (e) {
      if (g !== gen.current || signal.aborted) return;
      const err = toErr(e);
      if (!err.outcomeUnknown) setPending(null);
      setMutErr(err);
    } finally {
      if (g === gen.current) { setBusy(false); void load(); }
    }
  };

  const ctx = pinnedContext(control?.context ?? null);
  const flagged = cases.filter((c) => ATTENTION.includes(c.status) || (c.status === "retry" && control?.mode !== "active"));
  const others = cases.filter((c) => !flagged.includes(c)).slice(0, 25);
  const ACTION_UI: Record<AutomationAction, { label: string; icon: typeof Play }> = {
    activate: { label: "Ativar novas vendas", icon: Power }, pause: { label: "Pausar automação", icon: Pause }, resume: { label: "Retomar automação", icon: Play },
  };

  return (
    <section className="mb-6 rounded-xl border border-[#0d1b2a]/15 overflow-hidden" data-testid="section-omie-automation">
      <div className="px-4 py-3 bg-[#0d1b2a]/[0.04] border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#9a7a2c]"><Zap className="w-3.5 h-3.5" /> Controle em tempo real</div>
          <h3 className="text-base font-black text-[#0d1b2a] mt-0.5">Automação de novas vendas</h3>
        </div>
        <div className="flex items-center gap-2">
          {control && <span className={`px-2.5 py-1 rounded-md border text-xs font-bold ${MODE_TONE[control.mode]}`} data-testid="status-automation-mode">{MODE_LABEL[control.mode]}</span>}
          <button onClick={() => void load()} disabled={loading || busy} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-50" data-testid="button-automation-refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 text-xs text-slate-700">
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1 leading-relaxed" data-testid="text-automation-policy">
          <div>A política "automática após validação" descreve a regra, não é o interruptor. O estado real é o indicado acima e começa desligado.</div>
          <div>Ao ativar, apenas vendas novas capturadas no Stripe ibhub após o corte entram. Pagamentos antigos, reenviados ou históricos ficam excluídos e seguem pelos lotes aprovados manualmente.</div>
          <div>A automação não emite notas fiscais, não gera cobranças e não registra depósitos bancários.</div>
          <div>Pausar bloqueia novas etapas; uma chamada externa já autorizada e em andamento pode terminar.</div>
        </div>

        {loading && !control ? (
          <div className="space-y-2 animate-pulse"><div className="h-14 bg-slate-100 rounded-lg" /><div className="h-20 bg-slate-100 rounded-lg" /></div>
        ) : loadErr && !control ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 flex items-start gap-2" data-testid="status-automation-error">
            <AlertCircle className="w-4 h-4 shrink-0" /><div className="flex-1">{loadErr.message}</div>
            {!loadErr.denied && <button onClick={() => void load()} className="font-bold underline" data-testid="button-automation-retry-load">Tentar novamente</button>}
          </div>
        ) : control && (
          <>
            {loadErr && <div className="text-amber-800" data-testid="status-automation-stale">Falha ao atualizar; exibindo o último estado conhecido. {loadErr.message}</div>}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Corte</div>
                <div data-testid="text-automation-cutoff">{cutoffMessage(control.mode, control.cutoff)}</div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Responsável original</div>
                <div className="font-mono break-all" data-testid="text-automation-actor">{control.activated_by ?? "Ainda não ativada"}</div>
                {control.epoch && <div className="text-slate-500 mt-1">Época: <span className="font-mono">{safe(control.epoch)}</span></div>}
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Contexto fixado</div>
                {ctx ? <>
                  <div className="break-all" data-testid="text-automation-merchant">Conta Stripe: <span className="font-mono">{ctx.merchantId ?? "—"}</span></div>
                  <div className="break-all" data-testid="text-automation-fingerprint">Empresa (impressão): <span className="font-mono">{ctx.companyFingerprint ?? "—"}</span></div>
                  <div className="break-all" data-testid="text-automation-clearing">Conta intermediária: <span className="font-mono">{ctx.clearingAccountId ?? "—"}</span></div>
                </> : <div className="text-slate-500">Nenhum contexto fixado.</div>}
              </div>
            </div>

            {canManage ? (
              <div className="rounded-lg border border-slate-200 p-3 space-y-3" data-testid="panel-automation-actions">
                <div className="flex flex-wrap gap-2">
                  {allowedActions(control.mode).map((a) => {
                    const I = ACTION_UI[a].icon;
                    return <button key={a} onClick={() => pick(action === a ? null : a)} disabled={busy}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border disabled:opacity-50 ${action === a ? "bg-[#0d1b2a] text-white border-[#0d1b2a]" : "bg-white border-slate-300 hover:bg-slate-50"}`} data-testid={`button-automation-${a}`}>
                      <I className="w-3.5 h-3.5" /> {ACTION_UI[a].label}
                    </button>;
                  })}
                  {action !== "pause" && control.mode !== "active" && (
                    <span className={`self-center ${freshness ? "text-amber-800" : "text-emerald-700"}`} data-testid="status-automation-preview">
                      {freshness ? GATE_TEXT[freshness] : "Prévia completa e recente disponível."}
                    </span>
                  )}
                </div>
                {action && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    {action !== "pause" && (
                      <label className="flex items-start gap-2">
                        <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="mt-0.5" data-testid="checkbox-automation-reviewed" />
                        <span>Revisei o fluxo final: somente vendas novas capturadas após o corte, sem notas, cobranças ou depósitos bancários{action === "resume" ? ", mantendo o corte e sem reprocessar casos retidos, interrompidos ou históricos" : ""}.</span>
                      </label>
                    )}
                    <div>Digite <b className="font-mono">{PHRASES[action]}</b> para confirmar.</div>
                    <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className="w-full md:w-80 border border-slate-300 rounded-lg px-2 py-1.5 font-mono" data-testid="input-automation-phrase" />
                    {problems.length > 0 && <ul className="text-amber-800 space-y-0.5">{problems.map((p) => <li key={p}>{GATE_TEXT[p]}</li>)}</ul>}
                    {!confirming ? (
                      <button onClick={() => setConfirming(true)} disabled={problems.length > 0 || busy} className="bg-[#c9a84c] hover:bg-[#b89a45] text-white px-3 py-1.5 rounded-lg font-bold disabled:opacity-50" data-testid="button-automation-continue">Continuar</button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2">
                        <span className="font-semibold">Confirmar “{ACTION_UI[action].label}”? Esta ação altera o comportamento real da integração.</span>
                        <button onClick={() => void submit(false)} disabled={problems.length > 0 || busy} className="bg-[#0d1b2a] text-white px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50" data-testid="button-automation-confirm">
                          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Confirmar
                        </button>
                        <button onClick={() => setConfirming(false)} disabled={busy} className="underline" data-testid="button-automation-cancel">Cancelar</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-slate-500" data-testid="text-automation-readonly"><ShieldCheck className="w-4 h-4" /> Somente leitura: alterar a automação exige finance.read e finance.manage.</div>
            )}

            {mutErr && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 flex items-start gap-2" data-testid="status-automation-mutation-error">
                <AlertCircle className="w-4 h-4 shrink-0" /><div className="flex-1">{mutErr.message}{sanitizeCode(mutErr.code) && !mutErr.outcomeUnknown ? ` (${sanitizeCode(mutErr.code)})` : ""}</div>
                {mutErr.outcomeUnknown && pending && (
                  <button disabled={busy} onClick={() => pending.key.startsWith("recover:") ? void recover(pending.key.slice(8), true) : void submit(true)} className="font-bold underline" data-testid="button-automation-retry-same">Tentar novamente (mesma solicitação)</button>
                )}
              </div>
            )}

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Casos retidos, em revisão ou interrompidos ({flagged.length})</div>
              {control.mode !== "active" && flagged.length > 0 && <div className="text-slate-500 mb-1.5">Recuperação só fica disponível com a automação ativa. Retomar não reprocessa estes casos automaticamente.</div>}
              {flagged.length === 0 ? <div className="text-slate-500 rounded-lg border border-dashed border-slate-200 p-3" data-testid="status-automation-no-flagged">Nenhum caso exige atenção.</div> : (
                <ul className="space-y-2">{flagged.map((c) => (
                  <li key={c.id} className="rounded-lg border border-slate-200 p-3" data-testid={`row-automation-case-${c.id}`}>
                    <CaseLine c={c} />
                    {canManage && recoverEligible(control.mode, c.status, c.code) && (recoverFor === c.id ? (
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span>Digite <b className="font-mono">{RECOVER_PHRASE}</b>:</span>
                        <input value={recoverPhrase} onChange={(e) => setRecoverPhrase(e.target.value)} className="border border-slate-300 rounded px-2 py-1 font-mono" data-testid={`input-automation-recover-${c.id}`} />
                        <button onClick={() => void recover(c.id, false)} disabled={busy || recoverPhrase !== RECOVER_PHRASE} className="bg-[#0d1b2a] text-white px-2.5 py-1 rounded font-bold disabled:opacity-50" data-testid={`button-automation-recover-confirm-${c.id}`}>Recuperar</button>
                        <button onClick={() => { setRecoverFor(null); setRecoverPhrase(""); }} className="underline" data-testid={`button-automation-recover-cancel-${c.id}`}>Cancelar</button>
                      </div>
                    ) : (
                      <button onClick={() => { setRecoverFor(c.id); setRecoverPhrase(""); }} disabled={busy} className="mt-2 flex items-center gap-1 font-bold underline disabled:opacity-50" data-testid={`button-automation-recover-${c.id}`}><RotateCcw className="w-3 h-3" /> Recuperar caso</button>
                    ))}
                  </li>
                ))}</ul>
              )}
            </div>

            {others.length > 0 && (
              <details>
                <summary className="cursor-pointer font-semibold text-slate-600" data-testid="toggle-automation-cases">Outros casos ({others.length}){shouldPoll(cases) ? " · acompanhando" : ""}</summary>
                <ul className="mt-2 space-y-1.5">{others.map((c) => <li key={c.id} className="rounded border border-slate-100 p-2"><CaseLine c={c} /></li>)}</ul>
              </details>
            )}

            <details>
              <summary className="cursor-pointer font-semibold text-slate-600" data-testid="toggle-automation-audit">Auditoria ({control.history.length})</summary>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-slate-600">
                {control.history.length === 0 ? <li>Sem registros.</li> : control.history.slice().reverse().map((h, i) => (
                  <li key={i}>{dt(h.at)} · {safe(h.action)} · {safe(h.actor)}</li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </section>
  );
}

function CaseLine({ c }: { c: AutomationCase }) {
  const last = c.history[c.history.length - 1];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`px-2 py-0.5 rounded font-bold ${CASE_TONE[c.status]}`}>{CASE_LABEL[c.status]}</span>
      <span className="font-mono">{c.payment_id ?? safe(c.event_type)}</span>
      <span className="text-slate-500">{dt(c.event_created)}</span>
      {sanitizeCode(c.code) && <span className="text-slate-500">{codeText(c.code) ?? "Código"} ({sanitizeCode(c.code)})</span>}
      {last && <span className="text-slate-400">Último: {safe(last.action)} em {dt(last.at)}</span>}
    </div>
  );
}
