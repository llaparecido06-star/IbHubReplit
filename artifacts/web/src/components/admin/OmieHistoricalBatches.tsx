import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { useAuth } from "@/context/AuthContext";
import type { OmiePreview } from "@/services/omieApi";
import {
  approveOmieBatch, createOmieBatch, listOmieBatches, recoverOmieBatch,
  OmieBatchError, type BatchItemInput, type BatchStatus, type OmieBatch,
} from "@/services/omieBatchApi";
import {
  MAX_ITEMS, MIN_NOTE, allowedLinkIds, candidates, draftErrors, emptyDraft, needsCountryAck, needsFiscalAck,
  previewProblems, rowLocks, toInput, totals, type BatchRow, type Draft,
} from "@/lib/omieBatchSelection";
import {
  AlertCircle, ChevronDown, ChevronRight, ClipboardCheck, FileStack, History, Loader2, Lock, RefreshCw, RotateCcw, ShieldAlert, Stamp,
} from "lucide-react";

const POLL_MS = 5000;
const MAX_POLLS = 120; // ~10 min, then manual refresh
const CREATE_KEY = "omie_batch_pending_create";
const RECOVER_KEY = "omie_batch_pending_recover";

const T: Record<string, string> = {
  batch_busy: "O lote ainda está em execução. Aguarde antes de solicitar recuperação.",
  fresh_preview_required: "Gere uma prévia completa com menos de 30 minutos antes de criar o lote.",
  preview_not_ready: "Gere uma prévia e aguarde a leitura concluir.",
  preview_incomplete: "A prévia é parcial; lotes exigem leitura completa.",
  preview_too_old: "A prévia tem mais de 30 minutos. Gere uma nova leitura.",
  fiscal_binding_unverified: "Vínculo fiscal da conta Stripe ibhub não confirmado.",
  clearing_unverified: "Conta intermediária Stripe não verificada no Omie.",
  fee_category_unverified: "Categoria de taxas não verificada.",
  revenue_category_unverified: "Categoria de receita não verificada.",
  preview_legacy_format: "Prévia em formato antigo, sem candidatos de lançamento. Gere uma nova prévia.",
  excluded: "Pagamento excluído",
  candidates_unknown: "Prévia sem lista de lançamentos parecidos; gere nova prévia",
  client_not_linked: "Cliente Omie sem vínculo confirmado",
  existing_without_title: "Lançamento existente sem título identificado",
  action_required: "Escolha criar ou vincular",
  existing_must_link: "Já existe lançamento: apenas vincular",
  link_title_invalid: "Escolha um título entre os candidatos",
  note_required_candidates: `Há lançamentos parecidos: justifique a criação (mín. ${MIN_NOTE} caracteres)`,
  country_ack_required: "Confirme a revisão do país",
  note_required_country: `País não BR: registre a revisão na nota (mín. ${MIN_NOTE} caracteres)`,
  fiscal_ack_required: "Aceite a pendência fiscal (sem nota)",
  no_verified_financial_link: "Sem lançamento vinculado no Omie",
  possible_manual_entry: "Possível lançamento manual",
  pending_fiscal_document: "Pendente de dados fiscais",
  historical_fiscal_snapshot_missing: "Sem CPF/CNPJ da época",
  country_requires_review: "País em revisão",
};
const tr = (c: string) => T[c] ?? c.replace(/_/g, " ");
const ERR: Record<string, string> = {
  original_approver_required: "Somente quem aprovou o lote pode recuperá-lo",
  payment_already_reserved: "Pagamento já está em outro lote",
  incompatible_financial_reference: "Título do Omie tem referência de outro pagamento",
  manual_entries_changed: "Lançamentos manuais no Omie mudaram desde a prévia; gere nova prévia",
  manual_fee_entry_requires_review: "Há lançamento manual de taxa no Omie; revisar",
  provider_result_not_confirmed: "O Omie não confirmou o resultado; conferir antes de recuperar",
  title_outcome_unknown: "Não se sabe se o título foi criado no Omie; conferir antes de recuperar",
  receipt_outcome_unknown: "Não se sabe se o recebimento foi baixado no Omie; conferir antes de recuperar",
  fee_outcome_unknown: "Não se sabe se a taxa foi lançada no Omie; conferir antes de recuperar",
  title_reconciliation_conflict: "Título no Omie diverge do esperado",
  receipt_reconciliation_conflict: "Recebimento no Omie diverge do esperado",
  fee_reconciliation_conflict: "Lançamento de taxa no Omie diverge do esperado",
  financial_configuration_requires_review: "Configuração financeira do Omie precisa de revisão",
  payment_changed: "Pagamento mudou no Stripe desde a prévia",
  configuration_changed: "Configuração mudou desde a criação do lote",
  live_lease: "Importação ainda em execução; aguarde antes de recuperar",
  provider_unavailable: "Omie indisponível", provider_http_error: "Omie respondeu com erro", transport_unavailable: "Falha de conexão",
  read_deadline_exceeded: "Tempo limite excedido", duplicate_detected: "Possível duplicidade detectada", outcome_unknown: "Resultado incerto no provedor",
};
const sanitize = (c?: string | null) => (c ? ERR[c] ?? (/_outcome_unknown$/.test(c) ? "Resultado incerto no Omie; conferir antes de recuperar" : `Código ${c.replace(/[^a-z0-9_]/gi, "").slice(0, 40)}`) : "");

const ACTIONS: Record<string, string> = {
  draft_created: "Rascunho criado", batch_approved: "Lote aprovado", checkpoint: "Etapa registrada", access_revoked: "Permissão revogada",
  created: "Rascunho criado", approved: "Lote aprovado", processing_started: "Importação iniciada", started: "Importação iniciada",
  item_completed: "Item concluído", item_failed: "Item com falha", completed: "Importação concluída", review_required: "Enviado para revisão",
  review: "Enviado para revisão", recovery_requested: "Recuperação solicitada", recovered: "Recuperação solicitada", expired: "Rascunho expirado",
};
const act = (a: string) => ACTIONS[a] ?? a.replace(/[^a-z0-9_]/gi, "").replace(/_/g, " ");
const STALE_MS = 15 * 60 * 1000;

const STATUS: Record<BatchStatus, { label: string; cls: string }> = {
  draft: { label: "Rascunho", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  approved: { label: "Aprovado", cls: "bg-blue-50 text-blue-700 border-blue-100" },
  processing: { label: "Importando", cls: "bg-amber-50 text-amber-800 border-amber-100" },
  review: { label: "Exige revisão", cls: "bg-rose-50 text-rose-700 border-rose-100" },
  completed: { label: "Concluído", cls: "bg-emerald-50 text-emerald-700 border-emerald-100" },
};
const PURCHASE: Record<string, string> = { subscription: "Assinatura", annual_onetime: "Anual à vista", credit_pack: "Créditos IA", unknown: "Tipo não identificado" };
const DOC: Record<string, string> = { historical: "Documento histórico", current_only: "Somente documento atual", missing: "Sem documento" };

function money(c: number | null | undefined, cur: string | null | undefined) {
  if (c == null || !cur) return "Indisponível";
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur.toUpperCase() }).format(c / 100); }
  catch { return `${(c / 100).toFixed(2)} ${cur.toUpperCase()}`; }
}
const dt = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16));
}
function readJson<T>(k: string): T | null { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) as T : null; } catch { return null; } }
const asErr = (e: unknown) => (e instanceof OmieBatchError ? e : new OmieBatchError("Erro inesperado.", 0));

interface PendingCreate { requestId: string; previewId: string; items: BatchItemInput[] }
interface PendingRecover { batchId: string; requestId: string }

function ErrorNote({ err, onRetry, retryLabel }: { err: OmieBatchError; onRetry?: () => void; retryLabel?: string }) {
  const neutral = err.unavailable || err.denied;
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm flex items-start gap-3 ${neutral ? "bg-slate-50 border-slate-200 text-slate-700" : "bg-rose-50 border-rose-200 text-rose-700"}`} data-testid="status-batch-error">
      <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="flex-1">{err.message}{err.code && !neutral ? <span className="block text-[11px] opacity-70 mt-0.5">{sanitize(err.code)}</span> : null}</div>
      {onRetry && <button onClick={onRetry} className="text-xs font-bold underline whitespace-nowrap">{retryLabel ?? "Tentar novamente"}</button>}
    </div>
  );
}

export function OmieHistoricalBatches({ preview }: { preview: OmiePreview | null }) {
  const access = useAdminAccess();
  const userId = useAuth().user?.id ?? null;
  // Explicit: manage never implies read here.
  const canRead = access.is_super_admin || access.permissions.includes("finance.read");
  const canManage = canRead && (access.is_super_admin || access.permissions.includes("finance.manage"));

  const [batches, setBatches] = useState<OmieBatch[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState<OmieBatchError | null>(null);
  const [pollsLeft, setPollsLeft] = useState(MAX_POLLS);
  const [openId, setOpenId] = useState<string | null>(null);
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);

  const fresh = () => { ctrl.current?.abort(); ctrl.current = new AbortController(); gen.current += 1; return { g: gen.current, signal: ctrl.current.signal }; };

  const load = useCallback(async (quiet = false) => {
    const g = gen.current; const signal = ctrl.current?.signal;
    if (!quiet) setLoading(true);
    try {
      const { batches: b } = await listOmieBatches(signal);
      if (g !== gen.current) return;
      setBatches(b); setLoadErr(null);
    } catch (e) {
      if (g !== gen.current || signal?.aborted) return;
      setLoadErr(asErr(e));
    } finally { if (g === gen.current) setLoading(false); }
  }, []);

  useEffect(() => {
    if (!canRead) return;
    fresh(); void load();
    let uid: string | null | undefined;
    void supabase.auth.getSession().then(({ data }) => { if (uid === undefined) uid = data.session?.user.id ?? null; });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      const next = session?.user.id ?? null;
      if (uid === undefined) { uid = next; return; }
      if (next !== uid) {
        uid = next; fresh();
        sessionStorage.removeItem(CREATE_KEY); sessionStorage.removeItem(RECOVER_KEY);
        setBatches(null); setLoadErr(null); setOpenId(null);
        if (next) void load();
      }
    });
    return () => { data.subscription.unsubscribe(); ctrl.current?.abort(); gen.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead]);

  const active = !!batches?.some((b) => b.status === "processing" || b.status === "approved");
  useEffect(() => {
    if (!active || pollsLeft <= 0) return;
    const t = window.setTimeout(() => { setPollsLeft((n) => n - 1); void load(true); }, POLL_MS);
    return () => window.clearTimeout(t);
  }, [active, pollsLeft, batches, load]);

  const refresh = () => { setPollsLeft(MAX_POLLS); void load(); };

  if (access.isLoading) return null;
  if (!canRead) return null;

  return (
    <section className="mt-6 bg-[#fbf9f4] border border-[#e6dfcc] rounded-xl shadow-sm overflow-hidden" data-testid="section-omie-batches">
      <div className="px-5 py-4 border-b border-[#e6dfcc] flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#9a7d2e]"><FileStack className="w-3.5 h-3.5" /> Histórico Stripe ibhub para Omie</div>
          <h2 className="text-lg font-black text-[#0d1b2a] mt-1">Lotes de importação com aprovação</h2>
          <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">Cada lote é montado a partir de uma prévia recente, congelado para conferência e só é enviado ao Omie após confirmação explícita. Até {MAX_ITEMS} pagamentos por lote.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {!canManage && <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 text-slate-600 font-bold"><Lock className="w-3 h-3" />Somente consulta</span>}
          {active && pollsLeft > 0 && <span className="text-amber-800 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />Acompanhando importação</span>}
          {active && pollsLeft <= 0 && <span className="text-slate-500">Atualização automática pausada</span>}
          <button onClick={refresh} disabled={loading} className="border border-[#d9cfb3] bg-white hover:bg-[#f3eedf] px-3 py-2 rounded-lg font-semibold flex items-center gap-2 disabled:opacity-50" data-testid="button-batches-reload">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Atualizar lotes
          </button>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {loadErr && <ErrorNote err={loadErr} onRetry={loadErr.denied ? undefined : refresh} />}
        {canManage && !loadErr?.unavailable && <Composer preview={preview} onCreated={(b) => { setOpenId(b.id); refresh(); }} />}

        <div>
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2"><History className="w-3.5 h-3.5" /> Lotes</div>
          {batches === null && loading ? (
            <div className="space-y-2 animate-pulse"><div className="h-14 bg-[#efe9d9] rounded-lg" /><div className="h-14 bg-[#efe9d9] rounded-lg" /></div>
          ) : batches === null ? null : batches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d9cfb3] p-6 text-center text-sm text-slate-500" data-testid="status-batches-empty">Nenhum lote criado. Nada foi enviado ao Omie por esta ferramenta.</div>
          ) : (
            <div className="space-y-2">
              {batches.map((b) => (
                <BatchCard key={b.id} batch={b} open={openId === b.id} onToggle={() => setOpenId(openId === b.id ? null : b.id)} canManage={canManage} userId={userId} onChanged={refresh} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Composer ---------------- */

function Composer({ preview, onCreated }: { preview: OmiePreview | null; onCreated: (b: OmieBatch) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const problems = useMemo(() => previewProblems(preview, now), [preview, now]);
  const rows = useMemo(() => (preview?.result?.rows ?? []) as BatchRow[], [preview]);
  const [sel, setSel] = useState<Record<string, Draft>>({});
  const [stage, setStage] = useState<"edit" | "review">("edit");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<OmieBatchError | null>(null);
  const [pending, setPending] = useState<PendingCreate | null>(() => readJson<PendingCreate>(CREATE_KEY));
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  // Selection belongs to one preview; reset when it changes.
  const pid = preview?.id ?? null;
  useEffect(() => { setSel({}); setStage("edit"); }, [pid]);

  const chosen = rows.filter((r) => sel[r.paymentId]);
  const errors = chosen.flatMap((r) => draftErrors(r, sel[r.paymentId]));
  const tot = totals(chosen);

  const toggle = (r: BatchRow) => setSel((s) => {
    const n = { ...s };
    if (n[r.paymentId]) delete n[r.paymentId];
    else if (Object.keys(n).length < MAX_ITEMS) n[r.paymentId] = emptyDraft();
    return n;
  });
  const patch = (id: string, p: Partial<Draft>) => setSel((s) => ({ ...s, [id]: { ...s[id], ...p } }));

  const submit = async (retry: PendingCreate | null) => {
    if (!retry && (!preview || problems.length || errors.length || !chosen.length)) return;
    const body: PendingCreate = retry ?? { requestId: newId(), previewId: preview!.id, items: chosen.map((r) => toInput(r, sel[r.paymentId])) };
    sessionStorage.setItem(CREATE_KEY, JSON.stringify(body)); setPending(body);
    setBusy(true); setErr(null);
    try {
      const { batch } = await createOmieBatch({ request_id: body.requestId, preview_id: body.previewId, items: body.items });
      if (!alive.current || readJson<PendingCreate>(CREATE_KEY)?.requestId !== body.requestId) return;
      sessionStorage.removeItem(CREATE_KEY); setPending(null); setSel({}); setStage("edit");
      onCreated(batch);
    } catch (e) {
      if (!alive.current) return;
      const x = asErr(e);
      if (!x.outcomeUnknown) { sessionStorage.removeItem(CREATE_KEY); setPending(null); }
      setErr(x);
    } finally { if (alive.current) setBusy(false); }
  };

  return (
    <div className="rounded-xl border border-[#e6dfcc] bg-white" data-testid="panel-batch-composer">
      <div className="px-4 py-3 border-b border-[#efe9d9] flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-black text-[#0d1b2a]">Montar novo lote {stage === "review" && <span className="ml-2 text-[11px] font-bold text-[#9a7d2e] uppercase tracking-wider">Conferência final</span>}</div>
        <div className="text-xs text-slate-500">{chosen.length}/{MAX_ITEMS} selecionados</div>
      </div>

      {pending && (
        <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 flex flex-wrap items-center gap-3" data-testid="status-pending-create">
          <AlertCircle className="w-4 h-4" />
          <span className="flex-1">Uma criação de lote com {pending.items.length} item(ns) ficou sem confirmação. Reenvie a mesma solicitação para evitar duplicidade.</span>
          <button disabled={busy} onClick={() => void submit(pending)} className="text-xs font-bold underline">Reenviar mesma solicitação</button>
          <button disabled={busy} onClick={() => { sessionStorage.removeItem(CREATE_KEY); setPending(null); setErr(null); }} className="text-xs underline text-slate-600">Descartar (confira a lista antes)</button>
        </div>
      )}
      {err && <div className="m-4"><ErrorNote err={err} /></div>}

      {problems.length > 0 ? (
        <div className="p-4 text-sm text-slate-600" data-testid="status-composer-blocked">
          <div className="font-semibold text-slate-700 mb-1">Esta prévia não pode originar um lote:</div>
          <ul className="list-disc ml-5 space-y-0.5 text-xs">{problems.map((p) => <li key={p}>{tr(p)}</li>)}</ul>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 text-sm text-slate-500">A prévia não tem pagamentos.</div>
      ) : stage === "edit" ? (
        <>
          <div className="divide-y divide-[#f1ecdf] max-h-[560px] overflow-y-auto">
            {rows.map((r) => <ComposerRow key={r.paymentId} row={r} draft={sel[r.paymentId]} full={chosen.length >= MAX_ITEMS} onToggle={() => toggle(r)} onPatch={(p) => patch(r.paymentId, p)} />)}
          </div>
          <Footer tot={tot} count={chosen.length}>
            <button disabled={!chosen.length || errors.length > 0} onClick={() => setStage("review")} className="bg-[#0d1b2a] text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 disabled:opacity-40" data-testid="button-batch-review">
              <ClipboardCheck className="w-4 h-4" /> Conferir seleção
            </button>
            {errors.length > 0 && <span className="text-xs text-rose-700">{errors.length} pendência(s) nos itens</span>}
          </Footer>
        </>
      ) : (
        <>
          <div className="p-4 space-y-2">
            <p className="text-xs text-slate-600">Seleção congelada. Criar o rascunho não envia nada ao Omie; a importação só ocorre após a aprovação com a frase de confirmação.</p>
            <ItemsTable items={chosen.map((r) => ({ row: r, d: sel[r.paymentId] }))} />
          </div>
          <Footer tot={tot} count={chosen.length}>
            <button disabled={busy} onClick={() => setStage("edit")} className="border border-slate-300 px-3 py-2 rounded-lg text-sm font-semibold">Voltar e editar</button>
            <button disabled={busy || !!pending} onClick={() => void submit(null)} className="bg-[#c9a84c] hover:bg-[#b89a45] text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 disabled:opacity-50" data-testid="button-batch-create">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileStack className="w-4 h-4" />} Criar rascunho do lote
            </button>
          </Footer>
        </>
      )}
    </div>
  );
}

function Footer({ tot, count, children }: { tot: ReturnType<typeof totals>; count: number; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3 border-t border-[#efe9d9] bg-[#fbf9f4] flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="flex flex-wrap gap-4 text-xs" data-testid="text-batch-totals">
        {count === 0 ? <span className="text-slate-500">Nenhum pagamento selecionado</span> : Object.entries(tot).map(([c, v]) => (
          <span key={c} className="font-mono">
            <b className="text-[#0d1b2a]">{money(v.gross, c)}</b> bruto · {v.feeKnown ? `${money(v.fee, c)} taxa · ${money(v.net, c)} líquido` : "taxas incompletas"}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  );
}

function PaymentFacts({ row }: { row: BatchRow }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1 text-xs">
      <div><div className="font-bold text-[#0d1b2a]">{row.customerName ?? "Sem nome"}</div><div className="font-mono text-slate-400 text-[11px]">{row.paymentId}</div></div>
      <div><div>Stripe novo · {PURCHASE[row.purchaseType]}</div><div className="text-slate-500">{dt(row.paidAt)}</div></div>
      <div className="font-mono"><div>{money(row.amountCents, row.currency)} bruto</div><div className="text-slate-500">{money(row.feeCents, row.settlementCurrency)} taxa · {money(row.netCents, row.settlementCurrency)} líq.</div></div>
      <div>
        <div>{DOC[row.document.status]}{row.document.maskedValue ? `: ${row.document.maskedValue}` : ""}</div>
        <div className="text-slate-500">Cliente Omie: {row.omieClientId ? `#${row.omieClientId}` : "não vinculado"} · País: {row.country ?? "desconhecido"}</div>
      </div>
    </div>
  );
}

function ComposerRow({ row, draft, full, onToggle, onPatch }: { row: BatchRow; draft?: Draft; full: boolean; onToggle: () => void; onPatch: (p: Partial<Draft>) => void }) {
  const locks = rowLocks(row);
  const locked = locks.length > 0;
  const linkIds = allowedLinkIds(row);
  const errs = draft ? draftErrors(row, draft) : [];
  const existing = row.financialMatch.status === "existing";
  return (
    <div className={`p-4 ${locked ? "opacity-60" : ""} ${draft ? "bg-[#fdfaf1]" : ""}`} data-testid={`row-batch-${row.paymentId}`}>
      <div className="flex gap-3">
        <input type="checkbox" className="mt-1 accent-[#0d1b2a]" checked={!!draft} disabled={locked || (!draft && full)} onChange={onToggle} aria-label={`Selecionar ${row.paymentId}`} />
        <div className="flex-1 space-y-2">
          <PaymentFacts row={row} />
          <div className="flex flex-wrap gap-1">
            {locks.map((l) => <span key={l} className="text-[11px] px-2 py-0.5 rounded border bg-rose-50 border-rose-100 text-rose-700">{tr(l)}</span>)}
            {!locked && row.blockers.map((b) => <span key={b} className="text-[11px] px-2 py-0.5 rounded border bg-amber-50 border-amber-100 text-amber-800">{tr(b)}</span>)}
          </div>
          {candidates(row).length > 0 && (
            <div className="text-[11px] text-slate-600">Lançamentos parecidos no Omie: {candidates(row).map((c) => `#${c.id} ${money(c.amountCents, row.currency)} ${c.status}${c.date ? ` ${new Date(c.date).toLocaleDateString("pt-BR")}` : ""}${c.reference ? ` ref ${c.reference}` : ""}`).join("; ")}</div>
          )}
          {draft && (
            <div className="rounded-lg border border-[#e6dfcc] bg-white p-3 space-y-2 text-xs">
              <div className="flex flex-wrap gap-4">
                <label className={`flex items-center gap-1.5 ${existing ? "opacity-40" : ""}`}><input type="radio" disabled={existing} checked={draft.action === "create"} onChange={() => onPatch({ action: "create", omieTitleId: null })} /> Criar título no Omie</label>
                <label className={`flex items-center gap-1.5 ${linkIds.length ? "" : "opacity-40"}`}><input type="radio" disabled={!linkIds.length} checked={draft.action === "link"} onChange={() => onPatch({ action: "link" })} /> Vincular a título existente</label>
                {draft.action === "link" && (
                  <select value={draft.omieTitleId ?? ""} onChange={(e) => onPatch({ omieTitleId: e.target.value ? Number(e.target.value) : null })} className="border border-slate-300 rounded px-2 py-1">
                    <option value="">Escolha o título</option>
                    {linkIds.map((id) => <option key={id} value={id}>#{id}{id === row.existingOmieTitleId ? " (já vinculado)" : ""}</option>)}
                  </select>
                )}
              </div>
              <textarea aria-label="Nota de revisão (o que foi conferido e por quê)" value={draft.note} onChange={(e) => onPatch({ note: e.target.value })} rows={2} placeholder="Nota de revisão (o que foi conferido e por quê)" className="w-full border border-slate-300 rounded px-2 py-1" />
              <div className="flex flex-wrap gap-4">
                {needsCountryAck(row) && <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.countryReviewed} onChange={(e) => onPatch({ countryReviewed: e.target.checked })} /> País {row.country ?? "desconhecido"} revisado</label>}
                {needsFiscalAck(row) && <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.fiscalPendingAccepted} onChange={(e) => onPatch({ fiscalPendingAccepted: e.target.checked })} /> Aceito registrar pendente de dados fiscais, sem nota</label>}
              </div>
              {errs.length > 0 && <ul className="text-rose-700 space-y-0.5">{errs.map((e) => <li key={e}>{tr(e)}</li>)}</ul>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ItemsTable({ items }: { items: { row: BatchRow; d: Pick<Draft, "action" | "omieTitleId" | "note" | "countryReviewed" | "fiscalPendingAccepted">; cp?: OmieBatch["items"][number]["checkpoint"] }[] }) {
  return (
    <div className="space-y-2">
      {items.map(({ row, d, cp }) => (
        <div key={row.paymentId} className="rounded-lg border border-[#efe9d9] p-3 space-y-1.5">
          <PaymentFacts row={row} />
          <div className="text-xs flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
            <b>{d.action === "link" ? `Vincular ao título #${d.omieTitleId}` : "Criar título"}</b>
            {d.countryReviewed && <span>País revisado</span>}
            {d.fiscalPendingAccepted && <span>Pendência fiscal aceita</span>}
            {d.note && <span className="italic text-slate-600">"{d.note}"</span>}
          </div>
          {cp && (
            <div className="text-[11px] flex flex-wrap gap-2 font-mono">
              <span>Título: {cp.titleId ? `#${cp.titleId}` : cp.titleAttempted ? "tentado" : "pendente"}</span>
              <span>Recebimento: {cp.receiptId ? `#${cp.receiptId}` : cp.receiptAttempted ? "tentado" : "pendente"}</span>
              <span>Taxa: {cp.feeId ? `#${cp.feeId}` : cp.feeAttempted ? "tentada" : "pendente"}</span>
              {cp.done && <span className="text-emerald-700 font-bold">concluído</span>}
              {cp.errorCode && <span className="text-rose-700">{sanitize(cp.errorCode)}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Batch card ---------------- */

function BatchCard({ batch: b, open, onToggle, canManage, userId, onChanged }: { batch: OmieBatch; open: boolean; onToggle: () => void; canManage: boolean; userId: string | null; onChanged: () => void }) {
  const tot = totals(b.items.map((i) => i.payment as BatchRow));
  const [ack, setAck] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<OmieBatchError | null>(null);
  const [rec, setRec] = useState<PendingRecover | null>(() => { const p = readJson<PendingRecover>(RECOVER_KEY); return p?.batchId === b.id ? p : null; });
  const [recPhrase, setRecPhrase] = useState("");
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const expired = new Date(b.expiresAt).getTime() < Date.now();
  const lastAt = Math.max(new Date(b.approvedAt ?? b.createdAt).getTime(), ...b.events.map((e) => new Date(e.at).getTime()));
  const stale = (b.status === "processing" || b.status === "approved") && Date.now() - lastAt > STALE_MS;
  const isApprover = !!userId && b.approvedBy === userId;
  const needsRecovery = b.status === "review" || stale;

  const approve = async () => {
    setBusy(true); setErr(null);
    try { await approveOmieBatch(b.id, b.fingerprint); if (alive.current) { setAck(false); setPhrase(""); } }
    catch (e) { if (alive.current) setErr(asErr(e)); }
    finally { if (alive.current) { setBusy(false); onChanged(); } }
  };
  const recover = async () => {
    const p = rec ?? { batchId: b.id, requestId: newId() };
    sessionStorage.setItem(RECOVER_KEY, JSON.stringify(p)); setRec(p);
    setBusy(true); setErr(null);
    try {
      await recoverOmieBatch(b.id, p.requestId);
      if (!alive.current) return;
      sessionStorage.removeItem(RECOVER_KEY); setRec(null); setRecPhrase("");
    } catch (e) {
      if (!alive.current) return;
      const x = asErr(e);
      if (!x.outcomeUnknown) { sessionStorage.removeItem(RECOVER_KEY); setRec(null); }
      setErr(x);
    } finally { if (alive.current) { setBusy(false); onChanged(); } }
  };

  return (
    <div className="rounded-lg border border-[#e6dfcc] bg-white" data-testid={`card-batch-${b.id}`}>
      <button onClick={onToggle} className="w-full px-4 py-3 flex flex-wrap items-center gap-3 text-left text-xs">
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <span className={`px-2 py-0.5 rounded-md border font-bold ${STATUS[b.status].cls}`}>{b.status === "processing" && <Loader2 className="w-3 h-3 animate-spin inline mr-1" />}{STATUS[b.status].label}</span>
        <span className="font-mono text-slate-500">{b.id.slice(0, 8)}</span>
        <span>{b.items.length} item(ns)</span>
        <span className="font-mono">{Object.entries(tot).map(([c, v]) => money(v.gross, c)).join(" + ")}</span>
        {stale && <span className="text-rose-700 font-bold">Sem progresso há mais de 15 min</span>}
        <span className="text-slate-500 ml-auto">Criado {dt(b.createdAt)} · ID <span className="font-mono">{b.createdBy}</span></span>
      </button>
      {open && (
        <div className="border-t border-[#efe9d9] p-4 space-y-4">
          <div className="text-xs text-slate-600 flex flex-wrap gap-x-4">
            <span>Expira {dt(b.expiresAt)}{expired ? " (expirado)" : ""}</span>
            <span>Aprovado: {b.approvedBy ? <>ID <span className="font-mono">{b.approvedBy}</span> em {dt(b.approvedAt)}</> : "não"}</span>
            <span className="font-mono">Impressão {b.fingerprint.slice(0, 16)}</span>
          </div>
          <ItemsTable items={b.items.map((i) => ({ row: i.payment as BatchRow, d: { action: i.action, omieTitleId: i.omieTitleId, note: i.reviewNote, countryReviewed: i.countryReviewed, fiscalPendingAccepted: i.fiscalPendingAccepted }, cp: i.checkpoint }))} />
          {err && <ErrorNote err={err} />}

          {b.status === "draft" && canManage && !expired && (
            <div className="rounded-lg border-2 border-[#0d1b2a] p-4 space-y-3 text-xs" data-testid="panel-batch-approve">
              <div className="flex items-center gap-2 text-sm font-black text-[#0d1b2a]"><Stamp className="w-4 h-4" /> Aprovar e importar no Omie</div>
              <ul className="list-disc ml-5 space-y-0.5 text-slate-700">
                <li>Para cada item: título a receber (ou vínculo ao título escolhido) e baixa do recebimento na conta intermediária virtual Stripe.</li>
                <li>A taxa do Stripe é lançada como despesa em Tarifas Bancárias.</li>
                <li>Não gera boletos, cobranças, notas fiscais, repasses bancários nem altera planos ou benefícios de clientes.</li>
              </ul>
              <label className="flex items-start gap-2"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" /> Conferi os {b.items.length} itens, valores e notas acima.</label>
              <div className="flex flex-wrap items-center gap-2">
                <input aria-label="Digite IMPORTAR LOTE" value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Digite IMPORTAR LOTE" className="border border-slate-300 rounded px-2 py-1.5 font-mono" data-testid="input-batch-confirm" />
                <button disabled={busy || !ack || phrase !== "IMPORTAR LOTE"} onClick={() => void approve()} className="bg-[#0d1b2a] text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2 disabled:opacity-40" data-testid="button-batch-approve">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />} Aprovar importação
                </button>
              </div>
            </div>
          )}

          {needsRecovery && canManage && !isApprover && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">Recuperação disponível somente para quem aprovou este lote (ID <span className="font-mono">{b.approvedBy ?? "desconhecido"}</span>).</div>
          )}
          {needsRecovery && canManage && isApprover && (
            <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-4 space-y-2 text-xs" data-testid="panel-batch-recover">
              <div className="font-bold text-rose-800">{stale ? "Importação parada há mais de 15 minutos (possível falha do processo)." : "Importação interrompida."} Confira os pontos de controle no Omie antes de retomar.</div>
              <p className="text-slate-700">Itens com resultado incerto não são repetidos às cegas: o servidor confere o Omie primeiro e devolve o lote para revisão se não puder confirmar. Se a importação ainda estiver em execução, o servidor recusa a recuperação.</p>
              <p className="text-slate-700">A recuperação continua a partir dos pontos registrados, sem repetir etapas concluídas. Nunca é feita automaticamente.</p>
              {rec && <p className="text-amber-800">Há uma recuperação sem confirmação; o reenvio usa a mesma solicitação.</p>}
              <div className="flex flex-wrap items-center gap-2">
                <input aria-label="Digite RECUPERAR LOTE" value={recPhrase} onChange={(e) => setRecPhrase(e.target.value)} placeholder="Digite RECUPERAR LOTE" className="border border-slate-300 rounded px-2 py-1.5 font-mono" />
                <button disabled={busy || recPhrase !== "RECUPERAR LOTE"} onClick={() => void recover()} className="bg-rose-700 text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2 disabled:opacity-40" data-testid="button-batch-recover">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />} {rec ? "Reenviar recuperação" : "Recuperar lote"}
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Histórico</div>
            {b.events.length === 0 ? <div className="text-xs text-slate-400">Sem eventos.</div> : (
              <ol className="border-l-2 border-[#e6dfcc] ml-1 space-y-1">
                {b.events.map((e, i) => (
                  <li key={i} className="pl-3 text-xs"><span className="font-mono text-slate-500">{dt(e.at)}</span> · <b>{act(e.action)}</b> · ID <span className="font-mono">{e.actor}</span>{e.code && <span className="text-rose-700"> · {sanitize(e.code)}</span>}</li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
