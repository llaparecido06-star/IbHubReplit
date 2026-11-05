import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAdminAccess } from "@/context/AdminAccessContext";
import type { OmiePaymentRow } from "@/services/omieApi";
import { OmieHistoricalBatches } from "@/components/admin/OmieHistoricalBatches";
import { OmieAutomationControl } from "@/components/admin/OmieAutomationControl";
import { OmieFiscalPreparation } from "@/components/admin/OmieFiscalPreparation";
import { OmiePayoutReconciliation } from "@/components/admin/OmiePayoutReconciliation";
import {
  fetchOmieOverview, fetchOmiePreview, startOmiePreview,
  OmieApiError, OmieOverview, OmiePreview, OmiePreviewResult,
} from "@/services/omieApi";
import {
  AlertCircle, CheckCircle2, Clock, Database, Eye, Loader2, Lock, RefreshCw, ShieldAlert, XCircle,
} from "lucide-react";

const POLL_MS = 4000;
const PENDING_KEY = "omie_preview_pending_request";

const REASONS: Record<string, string> = {
  // vínculo de cliente / lançamento
  matched: "Correspondência encontrada",
  integration_reference: "Vinculado por código de integração",
  financial_reference_matches: "Lançamento já referenciado no Omie (vínculo comprovado; não comprova baixa nem recebimento bancário)",
  financial_reference_needs_review: "Referência financeira encontrada, mas precisa de revisão",
  multiple_financial_references: "Mais de um lançamento com a mesma referência",
  no_verified_financial_link: "Nenhum lançamento comprovadamente vinculado no Omie",
  possible_manual_entry: "Possível lançamento manual parecido no Omie; revisar",
  other_merchant: "Pagamento de outra conta Stripe; excluído",
  legacy: "Stripe legado (outra empresa); excluído",
  refund_or_dispute: "Reembolso ou contestação; exige revisão",
  customer_mapping_required: "Cliente precisa ser associado manualmente",
  customer_not_linked: "Cliente não vinculado ao Omie",
  customer_identifier_invalid: "Identificador do cadastro no Omie inválido",
  duplicate_customer_identity: "Identidade de cliente duplicada no Omie",
  conflicting_customer_links: "Vínculos de cliente conflitantes",
  conflicting_fiscal_identity: "Dados fiscais conflitantes entre fontes",
  multiple_fiscal_identities: "Mais de um CPF/CNPJ para o mesmo cliente",
  email_only_not_proof: "Coincidência só por e-mail; não basta como prova",
  email_fiscal_conflict: "E-mail fiscal diverge entre fontes",
  // bloqueios
  fiscal_document_missing: "Sem CPF/CNPJ: poderá ser cadastrado pendente de dados fiscais, sem nota",
  pending_fiscal_document: "Pendente de dados fiscais (sem emissão de nota)",
  historical_fiscal_snapshot_missing: "Não há CPF/CNPJ registrado na época do pagamento",
  country_requires_review: "País de cobrança estrangeiro ou desconhecido: revisão manual",
  settlement_currency_differs: "Moeda de liquidação diferente da moeda do pagamento",
  fees_unavailable: "Taxa do Stripe indisponível",
  fees_incomplete: "Taxas do Stripe incompletas",
  fees_category_not_configured: "Categoria de despesa para taxas ainda não definida",
  fees_category_requires_review: "Tarifas Bancárias não encontrada como categoria de despesa ativa; revisar",
  bank_payout_not_verified: "Repasse bancário não verificado",
  profile_link_missing: "Sem perfil ibhub vinculado",
  profile_link_ambiguous: "Mais de um perfil ibhub possível",
  profile_lookup_unavailable: "Consulta de perfis ibhub indisponível",
  payment_name_missing: "Pagamento sem nome do cliente",
  invoice_link_requires_review: "Vínculo com fatura precisa de revisão",
  purchase_kind_requires_review: "Tipo de compra não identificado; revisar",
  catalog_plan_requires_review: "Plano não reconhecido no catálogo; revisar",
  customer_details_unavailable: "Detalhes do cliente indisponíveis no Stripe",
  clearing_account_to_create: "Conta intermediária Stripe ainda precisa ser criada",
  existing_clearing_account_requires_review: "Conta intermediária existente precisa de revisão",
  revenue_category_requires_review: "Categoria de receita precisa de revisão",
  import_not_authorized: "Importação não autorizada: esta é apenas uma prévia",
  review_batch_limit: "Limite de itens por lote de revisão atingido",
  // avisos sobre a empresa/conta
  merchant_company_name_mismatch: "Razão social do Stripe difere da do Omie",
  merchant_identity_mismatch: "Identidade da conta Stripe não confere com o Omie",
  merchant_fiscal_binding_requires_review: "Vínculo fiscal da conta Stripe precisa de revisão",
  duplicate_merchant_configuration: "Configuração de conta Stripe duplicada",
  omie_company_requires_review: "Empresa no Omie precisa de revisão",
  omie_clients_unavailable: "Clientes do Omie indisponíveis",
  omie_receivables_unavailable: "Contas a receber do Omie indisponíveis",
  source_changed_during_read: "Dados mudaram durante a leitura; gere nova prévia",
  // indisponibilidade
  credentials_missing: "Credenciais não configuradas",
  provider_unavailable: "Provedor indisponível",
  provider_http_error: "Provedor respondeu com erro",
  provider_response_invalid: "Resposta do provedor inválida",
  provider_fault: "Falha no provedor",
  transport_unavailable: "Falha de conexão com o provedor",
  read_deadline_exceeded: "Tempo limite de leitura excedido",
  read_method_not_allowed: "Método de leitura não permitido",
  pagination_incomplete: "Leitura paginada incompleta",
  pagination_invalid: "Paginação inválida do provedor",
  pagination_limit: "Limite de páginas atingido",
  access_revoked: "Acesso revogado durante a leitura",
  // falhas da prévia
  preview_failed: "A leitura foi interrompida ou falhou",
  preview_expired: "A prévia expirou",
};
const SOURCE: Record<string, string> = {
  omie_companies: "Empresa no Omie", omie_clients: "Clientes do Omie", omie_receivables: "Contas a receber do Omie",
  omie_categories: "Categorias do Omie", omie_accounts: "Contas correntes do Omie",
  stripe_new: "Stripe ibhub", stripe_legacy: "Stripe legado", stripe_invoices: "Faturas do Stripe",
  stripe_checkout: "Checkouts do Stripe", stripe_customers: "Clientes do Stripe", stripe_details: "Detalhes de pagamento do Stripe",
  ibhub_profiles: "Perfis ibhub",
};
const PURCHASE: Record<OmiePaymentRow["purchaseType"], string> = {
  subscription: "Assinatura recorrente", annual_onetime: "Anual pago à vista", credit_pack: "Pacote de créditos IA", unknown: "Tipo não identificado",
};
const tr = (code: string) => REASONS[code] ?? "Motivo sem descrição; consulte o suporte técnico";

function money(cents: number | null | undefined, cur: string | null | undefined) {
  if (cents == null || !cur) return "Indisponível";
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur.toUpperCase() }).format(cents / 100); }
  catch { return `${(cents / 100).toFixed(2)} ${cur.toUpperCase()}`; }
}
const dt = (s: string) => new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function PerCurrency({ m }: { m: Record<string, number> | undefined }) {
  if (!m) return <span className="text-slate-400">Indisponível</span>;
  const entries = Object.entries(m);
  if (!entries.length) return <span className="text-slate-500">Nenhum valor</span>;
  return <span className="flex flex-col">{entries.map(([c, v]) => <span key={c}>{money(v, c)}</span>)}</span>;
}

const STATUS: Record<OmiePreview["status"], { label: string; cls: string }> = {
  queued: { label: "Na fila", cls: "bg-slate-100 text-slate-700" },
  running: { label: "Lendo provedores", cls: "bg-blue-50 text-blue-700" },
  ready: { label: "Leitura concluída", cls: "bg-emerald-50 text-emerald-700" },
  failed: { label: "Falhou", cls: "bg-rose-50 text-rose-700" },
  expired: { label: "Expirada", cls: "bg-slate-100 text-slate-500" },
};

function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "mute"; children: React.ReactNode }) {
  const c = { ok: "bg-emerald-50 text-emerald-700 border-emerald-100", warn: "bg-amber-50 text-amber-800 border-amber-100", bad: "bg-rose-50 text-rose-700 border-rose-100", mute: "bg-slate-100 text-slate-600 border-slate-200" }[tone];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${c}`}>{children}</span>;
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16));
}

export function OmieFinancePreview() {
  const access = useAdminAccess();
  if (access.isLoading || !(access.is_super_admin || access.permissions.includes("finance.read"))) return null;
  return <OmieFinancePreviewInner />;
}

function OmieFinancePreviewInner() {
  const [overview, setOverview] = useState<OmieOverview | null>(null);
  const [preview, setPreview] = useState<OmiePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<OmieApiError | null>(null);
  const [startError, setStartError] = useState<OmieApiError | null>(null);
  const [pendingReq, setPendingReq] = useState<string | null>(() => sessionStorage.getItem(PENDING_KEY));
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const timer = useRef<number | null>(null);

  const stopAll = () => {
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    gen.current += 1;
    return { g: gen.current, signal: ctrl.current.signal };
  };

  const poll = useCallback((id: string, g: number, signal: AbortSignal) => {
    timer.current = window.setTimeout(async () => {
      try {
        const { preview: p } = await fetchOmiePreview(id, signal);
        if (g !== gen.current) return;
        setPreview(p);
        if (p.status === "queued" || p.status === "running") poll(id, g, signal);
      } catch (e) {
        if (g !== gen.current || signal.aborted) return;
        const err = e as OmieApiError;
        if (err.expired) setPreview((prev) => prev && prev.id === id ? { ...prev, status: "expired", result: null } : prev);
        else if (err.denied) setError(err);
        else poll(id, g, signal); // transient: keep polling
      }
    }, POLL_MS);
  }, []);

  const load = useCallback(async () => {
    const { g, signal } = stopAll();
    setLoading(true); setError(null); setStartError(null);
    try {
      const ov = await fetchOmieOverview(signal);
      if (g !== gen.current) return;
      setOverview(ov);
      const latest = ov.previews[0] ?? null; // server returns at most the current actor's latest
      setPreview(latest);
      if (latest && (latest.status === "queued" || latest.status === "running")) poll(latest.id, g, signal);
    } catch (e) {
      if (g !== gen.current || signal.aborted) return;
      setOverview(null); setPreview(null);
      setError(e instanceof OmieApiError ? e : new OmieApiError("Erro inesperado.", 0));
    } finally {
      if (g === gen.current) setLoading(false);
    }
  }, [poll]);

  useEffect(() => {
    void load();
    let uid: string | null | undefined;
    void supabase.auth.getSession().then(({ data }) => { if (uid === undefined) uid = data.session?.user.id ?? null; });
    const { data } = supabase.auth.onAuthStateChange((_evt, session) => {
      const next = session?.user.id ?? null;
      if (uid === undefined) { uid = next; return; }
      if (next !== uid) {
        const evt = next ? "SIGNED_IN" : "SIGNED_OUT";
        uid = next;
        stopAll();
        sessionStorage.removeItem(PENDING_KEY);
        setPendingReq(null); setOverview(null); setPreview(null); setError(null); setStartError(null);
        if (evt !== "SIGNED_OUT") void load();
      }
    });
    return () => { data.subscription.unsubscribe(); ctrl.current?.abort(); if (timer.current) window.clearTimeout(timer.current); gen.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async (retry: boolean) => {
    const reqId = retry && pendingReq ? pendingReq : newId();
    sessionStorage.setItem(PENDING_KEY, reqId);
    setPendingReq(reqId);
    const { g, signal } = stopAll();
    setStarting(true); setStartError(null);
    try {
      const { preview: p } = await startOmiePreview(reqId, signal);
      if (g !== gen.current) return;
      sessionStorage.removeItem(PENDING_KEY); setPendingReq(null);
      setPreview(p);
      if (p.status === "queued" || p.status === "running") poll(p.id, g, signal);
    } catch (e) {
      if (g !== gen.current || signal.aborted) return;
      const err = e instanceof OmieApiError ? e : new OmieApiError("Erro inesperado.", 0);
      if (!err.outcomeUnknown) { sessionStorage.removeItem(PENDING_KEY); setPendingReq(null); }
      setStartError(err);
    } finally {
      if (g === gen.current) setStarting(false);
    }
  };

  const busy = preview && (preview.status === "queued" || preview.status === "running");
  const r = preview?.status === "ready" ? preview.result : null;

  return (
    <section id="omie-preview" className="mt-10 scroll-mt-6 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden" data-testid="section-omie-preview">
      <div className="px-5 py-4 border-b border-slate-200 bg-[#0d1b2a] text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#c9a84c]"><Lock className="w-3.5 h-3.5" /> Somente leitura</div>
          <h2 className="text-lg font-black mt-1">Prévia de conciliação Omie</h2>
          <p className="text-xs text-slate-300 mt-0.5 max-w-xl">Auditoria que consulta Stripe e Omie sem alterar os provedores. Esta integração ainda não criou contas, clientes, lançamentos ou notas fiscais no Omie. O estado real da automação de novas vendas está no controle abaixo.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void load()} disabled={loading} className="bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 disabled:opacity-50" data-testid="button-omie-reload">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button onClick={() => void start(false)} disabled={starting || !!busy || loading || !overview} className="bg-[#c9a84c] hover:bg-[#b89a45] text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 disabled:opacity-50" data-testid="button-omie-generate">
            {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
            {preview ? "Gerar nova prévia" : "Gerar prévia"}
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {loading && !overview ? (
          <div className="space-y-3 animate-pulse"><div className="h-16 bg-slate-100 rounded-lg" /><div className="h-32 bg-slate-100 rounded-lg" /></div>
        ) : error ? (
          <div className={`rounded-lg border px-4 py-3 text-sm flex items-start gap-3 ${error.denied ? "bg-slate-50 border-slate-200 text-slate-700" : "bg-rose-50 border-rose-200 text-rose-700"}`} data-testid="status-omie-error">
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="flex-1">{error.denied ? "Acesso negado. Sua sessão ou permissão não permite ver a prévia Omie." : error.message}</div>
            {!error.denied && <button onClick={() => void load()} className="text-xs font-bold underline" data-testid="button-omie-retry-load">Tentar novamente</button>}
          </div>
        ) : overview && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg border border-slate-200 p-4">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Fontes configuradas</div>
                <div className="flex gap-2 flex-wrap">
                  <Pill tone={overview.available.omie ? "ok" : "bad"}>Omie {overview.available.omie ? "configurado" : "indisponível"}</Pill>
                  <Pill tone={overview.available.stripe ? "ok" : "bad"}>Stripe {overview.available.stripe ? "configurado" : "indisponível"}</Pill>
                  <Pill tone="mute">Política padrão: automática após validação (estado real no controle abaixo)</Pill>
                </div>
              </div>
              <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-4 text-xs text-slate-700 space-y-1" data-testid="card-omie-proposal">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 mb-1">Regras definidas · ativação controlada abaixo</div>
                <div>Conta intermediária exclusiva: <b>{overview.configuration.clearingAccount.name}</b>. A prévia verifica seu cadastro no Omie.</div>
                <div>Usar a categoria existente <b>{overview.configuration.revenueCategory.code} {overview.configuration.revenueCategory.name}</b>.</div>
                {overview.configuration.feeCategory && <div>Taxas: <b>{overview.configuration.feeCategory.code} {overview.configuration.feeCategory.name}</b>.</div>}
                <div>Histórico: aprovação explícita por lote. Novas vendas: automação somente após validação e ativação.</div>
                <div>Clientes verificados sem CPF/CNPJ poderão ser cadastrados depois, pendentes de dados fiscais, sem nota.</div>
                <div>País de cobrança estrangeiro ou desconhecido exige revisão manual.</div>
                <div>Stripe legado pertence a outra empresa e fica excluído.</div>
              </div>
            </div>

            {startError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-start gap-3" data-testid="status-omie-start-error">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="flex-1">{startError.denied ? "Acesso negado para gerar a prévia." : startError.message}</div>
                {startError.outcomeUnknown && pendingReq && (
                  <button onClick={() => void start(true)} disabled={starting} className="text-xs font-bold underline" data-testid="button-omie-retry-start">Tentar novamente (mesma solicitação)</button>
                )}
              </div>
            )}

            {!preview ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500" data-testid="status-omie-empty">
                <Database className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                Nenhuma prévia gerada ainda. Gere uma leitura para comparar pagamentos Stripe com o Omie.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className={`px-2 py-1 rounded-md font-bold ${STATUS[preview.status].cls}`} data-testid="status-omie-preview">
                    {busy && <Loader2 className="w-3 h-3 animate-spin inline mr-1" />}{STATUS[preview.status].label}
                  </span>
                  <span>Criada {dt(preview.created_at)}</span>
                  <span>Expira {dt(preview.expires_at)}</span>
                </div>
                {busy && <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />}
                {preview.status === "failed" && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 flex items-center justify-between gap-3">
                    <span><XCircle className="w-4 h-4 inline mr-1" />Leitura falhou: {tr(preview.error_code ?? "preview_failed")}</span>
                    <button onClick={() => void start(false)} disabled={starting} className="text-xs font-bold underline" data-testid="button-omie-retry-failed">Tentar novamente</button>
                  </div>
                )}
                {preview.status === "expired" && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 flex items-center justify-between gap-3">
                    <span><Clock className="w-4 h-4 inline mr-1" />Esta prévia expirou e seus dados não estão mais disponíveis.</span>
                    <button onClick={() => void start(false)} disabled={starting} className="text-xs font-bold underline" data-testid="button-omie-refresh-expired">Gerar nova prévia</button>
                  </div>
                )}
                {preview.status === "ready" && !r && <div className="text-sm text-slate-500">Leitura concluída sem resultado retornado.</div>}
                {r && <ResultView r={r} />}
              </div>
            )}
          </>
        )}
      </div>
      <div className="px-5 pb-5 space-y-4"><OmieAutomationControl preview={preview} /><OmieFiscalPreparation /><OmieHistoricalBatches preview={preview?.status === "ready" ? preview : null} /><OmiePayoutReconciliation /></div>
    </section>
  );
}

function ResultView({ r }: { r: OmiePreviewResult }) {
  const { omie, stripeNew, stripeLegacy } = r.sources;
  const s = r.summary;
  return (
    <div className="space-y-4" data-testid="omie-result">
      <div className={`rounded-lg border px-4 py-3 text-sm ${r.complete ? "border-emerald-100 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
        {r.complete
          ? <><CheckCircle2 className="w-4 h-4 inline mr-1" />Leitura completa em {dt(r.asOf)}. Isso não significa pronta para importar: revise os bloqueios abaixo.</>
          : <><AlertCircle className="w-4 h-4 inline mr-1" />Leitura parcial em {dt(r.asOf)}. Fontes indisponíveis não foram contadas como zero.</>}
      </div>

      {(r.unavailable.length > 0 || r.warnings.length > 0) && (
        <ul className="text-xs space-y-1" data-testid="list-omie-warnings">
          {r.unavailable.map((u, i) => <li key={`u${i}`} className="text-rose-700">Indisponível: {SOURCE[u.source] ?? u.source} — {tr(u.code)}</li>)}
          {r.warnings.map((w, i) => <li key={`w${i}`} className="text-amber-800">Aviso: {tr(w)}</li>)}
        </ul>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
        <div className="rounded-lg border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-slate-700 text-sm mb-1">Omie</div>
          {!omie || !omie.available ? <div className="text-rose-700">Fonte indisponível</div> : <>
            <div>Empresa: <b>{omie.companyName}</b></div>
            <div>Clientes: {omie.clientCount} · A receber: {omie.receivableCount}</div>
            <div>Com referência de integração: {omie.receivablesWithIntegrationReference}</div>
            <div>Status: {Object.entries(omie.receivableStatuses).map(([k, v]) => `${k} ${v}`).join(", ") || "nenhum"}</div>
            <div>Categoria de receita: {omie.revenueCategoryVerified ? "verificada" : "não encontrada"}</div>
            <div>Categoria de taxas: {omie.feeCategoryVerified === undefined ? "gere uma nova prévia para verificar" : omie.feeCategoryVerified ? "Tarifas Bancárias verificada" : "revisão necessária"}</div>
            <div>Conta intermediária: {omie.clearingAccountVerified === undefined ? "gere uma nova prévia para verificar" : omie.clearingAccountVerified ? "verificada" : "revisão necessária"}</div>
            <div>Contas candidatas: {omie.clearingAccountCandidates.length === 0 ? "nenhuma (conta proposta ainda não existe)" :
              omie.clearingAccountCandidates.map((c) => `${c.description}${c.active ? "" : " (inativa)"}${c.integrationMatch ? " (código confere)" : ""}`).join("; ")}</div>
          </>}
        </div>
        <div className="rounded-lg border border-slate-200 p-4 space-y-1">
          <div className="font-bold text-slate-700 text-sm mb-1">Stripe ibhub</div>
          {!stripeNew || !stripeNew.available ? <div className="text-rose-700">Fonte indisponível</div> : <>
            <div className="flex gap-1 flex-wrap mb-1">
              <Pill tone={stripeNew.identityVerified ? "ok" : "warn"}>Identidade {stripeNew.identityVerified ? "verificada" : "não verificada"}</Pill>
              <Pill tone={stripeNew.companyNameMatchesOmie === null ? "mute" : stripeNew.companyNameMatchesOmie ? "ok" : "warn"}>Razão social {stripeNew.companyNameMatchesOmie === null ? "sem comparação" : stripeNew.companyNameMatchesOmie ? "confere" : "diverge"}</Pill>
              <Pill tone={stripeNew.taxIdComparison === "matched" ? "ok" : stripeNew.taxIdComparison === "mismatch" ? "bad" : "mute"}>CNPJ {{ matched: "confere", mismatch: "diverge", not_available: "sem comparação" }[stripeNew.taxIdComparison]}</Pill>
              {stripeNew.fiscalBinding === "operator_confirmed" && <Pill tone="ok">Mesmo CNPJ: confirmado pelo responsável, não pela API</Pill>}
            </div>
            <div>Pagamentos capturados: {stripeNew.capturedPayments}</div>
            <div className="flex gap-1">Bruto: <PerCurrency m={stripeNew.grossByCurrency} /></div>
            <div className="flex gap-1">Taxas: <PerCurrency m={stripeNew.feesByCurrency} /></div>
            <div className="flex gap-1">Líquido do provedor: <PerCurrency m={stripeNew.netByCurrency} /></div>
            <div className="text-slate-500">Líquido do provedor não é depósito bancário; repasses não verificados. Referência financeira comprova vínculo, não baixa.</div>
          </>}
        </div>
        <div className="rounded-lg border border-slate-200 p-4 space-y-1 bg-slate-50">
          <div className="font-bold text-slate-500 text-sm mb-1">Stripe legado (excluído)</div>
          {!stripeLegacy || !stripeLegacy.available ? <div className="text-slate-500">Fonte indisponível</div> : <>
            <div>Outra empresa. Não entra no Omie.</div>
            <div>Pagamentos: {stripeLegacy.capturedPayments}</div>
            <div className="flex gap-1">Bruto: <PerCurrency m={stripeLegacy.grossByCurrency} /></div>
          </>}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2" data-testid="omie-summary">
        {([["Pagamentos", s.payments], ["Clientes", s.customers], ["Já no Omie", s.existingFinancialLinks], ["Em revisão", s.reviewPayments], ["Sem CPF/CNPJ", s.missingDocuments], ["País em revisão", s.manualCountryReview], ["Perfis vinculados", s.uniqueProfileLinks]] as const).map(([l, v]) => (
          <div key={l} className="rounded-lg border border-slate-200 p-3"><div className="text-xl font-black text-[#0d1b2a]">{v}</div><div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">{l}</div></div>
        ))}
      </div>

      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        {r.rows.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">Nenhum pagamento encontrado nas fontes disponíveis. Isso não confirma ausência de pagamentos em fontes indisponíveis.</div> : (
          <table className="w-full text-xs min-w-[900px]">
            <thead><tr className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] text-left">
              <th className="p-3">Pagamento</th><th className="p-3">Cliente</th><th className="p-3">Valores</th><th className="p-3">Documento / País</th><th className="p-3">Cliente Omie</th><th className="p-3">Lançamento Omie</th><th className="p-3">Bloqueios</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{r.rows.map((row) => <Row key={row.paymentId} row={row} />)}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function Row({ row }: { row: OmiePaymentRow }) {
  const cm = { matched: "ok", review: "warn", unmatched: "bad" } as const;
  const fm = { existing: "ok", review: "warn", excluded: "mute" } as const;
  const docLabel = { historical: "Histórico", current_only: "Somente atual", missing: "Ausente" }[row.document.status];
  const sameCur = row.settlementCurrency && row.settlementCurrency.toLowerCase() === row.currency.toLowerCase();
  return (
    <tr className="align-top" data-testid={`row-omie-${row.paymentId}`}>
      <td className="p-3"><div className="font-mono text-slate-600">{row.paymentId}</div><div className="text-slate-400">{dt(row.paidAt)}</div><div className="mt-1"><Pill tone={row.purchaseType === "unknown" ? "warn" : "mute"}>{PURCHASE[row.purchaseType]}</Pill></div>{(row.planCode || row.billingInterval) && <div className="text-slate-500">{row.planCode ?? "Plano não informado"}{row.billingInterval ? ` · ${row.billingInterval === "year" ? "anual" : "mensal"}` : ""}</div>}{row.invoiceIds.length > 0 && <div className="text-slate-400">{row.invoiceIds.length} fatura(s)</div>}</td>
      <td className="p-3"><div className="font-bold text-[#0d1b2a]">{row.customerName ?? "Sem nome"}</div>{row.profileName && <div className="text-slate-500">Perfil: {row.profileName}</div>}<div className="text-slate-400">{row.emailMasked ?? "E-mail indisponível"}</div></td>
      <td className="p-3 whitespace-nowrap">
        <div className="font-bold">{money(row.amountCents, row.currency)}</div>
        <div className="text-slate-500">Taxa: {money(row.feeCents, row.settlementCurrency)}</div>
        <div className="text-slate-500">Líquido provedor: {money(row.netCents, row.settlementCurrency)}{row.netCents != null && !sameCur ? " (moeda de liquidação)" : ""}</div>
      </td>
      <td className="p-3"><div>{docLabel}{row.document.maskedValue ? `: ${row.document.maskedValue}` : ""}</div><div className="text-slate-500">País: {row.country ?? "desconhecido"}</div></td>
      <td className="p-3"><Pill tone={cm[row.clientMatch.status]}>{{ matched: "Encontrado", review: "Revisar", unmatched: "Não encontrado" }[row.clientMatch.status]}</Pill><div className="text-slate-500 mt-1">{tr(row.clientMatch.reason)}</div>{row.clientMatch.candidateCount > 1 && <div className="text-slate-400">{row.clientMatch.candidateCount} candidatos</div>}</td>
      <td className="p-3"><Pill tone={fm[row.financialMatch.status]}>{{ existing: "Existente", review: "Revisar", excluded: "Excluído" }[row.financialMatch.status]}</Pill><div className="text-slate-500 mt-1">{tr(row.financialMatch.reason)}</div>{row.financialMatch.candidateCount > 1 && <div className="text-slate-400">{row.financialMatch.candidateCount} candidatos</div>}</td>
      <td className="p-3">{row.blockers.length === 0 ? <span className="text-slate-400">Nenhum</span> : <ul className="space-y-1">{row.blockers.map((b) => <li key={b} className="text-rose-700">{tr(b)}</li>)}</ul>}</td>
    </tr>
  );
}
