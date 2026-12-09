import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminShell } from "@/components/layout/AdminShell";
import { supabase } from "@/lib/supabase";
import i18n from "@/i18n";
import { fmtDate } from "@/lib/formatLocale";
import {
  fetchFinanceOverview,
  fetchFinanceSubscriber,
  mutateFinanceSubscription,
  FinanceOverview,
  FinanceSubscriber,
  FinanceDetail
} from "@/services/adminApi";
import { OmieFinancePreview } from "@/components/admin/OmieFinancePreview";
import { useAdminAccess } from "@/context/AdminAccessContext";
import {
  Sheet,
  SheetContent
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import {
  Search,
  Filter,
  RefreshCw,
  Gift,
  AlertCircle,
  CreditCard,
  DollarSign,
  Users,
  UserX,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  ArrowRightCircle,
  ExternalLink,
  ShieldAlert,
  Loader2,
  X,
  Layers,
  Settings,
  Landmark
} from "lucide-react";

const lang = i18n.language;

const DURATIONS = ["12 meses", "6 meses", "3 meses", "1 mês"];
const DURATION_MONTHS: Record<string, number> = { "12 meses": 12, "6 meses": 6, "3 meses": 3, "1 mês": 1 };

interface PlanRecord { id: string; name: string; price_cents: number; }

function fmtMoney(cents: number, currency: string = "BRL") {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function StatusBadge({ status, isCourtesy }: { status: string | null, isCourtesy: boolean }) {
  if (isCourtesy) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-100" data-testid="status-courtesy">
        <Gift className="w-3 h-3" /> Cortesia
      </span>
    );
  }
  if (!status) return <span className="text-slate-400">—</span>;

  const map: Record<string, { bg: string, text: string, icon: React.ReactNode, label: string }> = {
    active: { bg: "bg-emerald-50", text: "text-emerald-700", label: "Ativo", icon: <CheckCircle2 className="w-3 h-3" /> },
    trialing: { bg: "bg-blue-50", text: "text-blue-700", label: "Trial", icon: <Clock className="w-3 h-3" /> },
    past_due: { bg: "bg-amber-50", text: "text-amber-700", label: "Atrasado", icon: <AlertCircle className="w-3 h-3" /> },
    canceled: { bg: "bg-slate-100", text: "text-slate-600", label: "Cancelado", icon: <XCircle className="w-3 h-3" /> },
    unpaid: { bg: "bg-rose-50", text: "text-rose-700", label: "Inadimplente", icon: <ShieldAlert className="w-3 h-3" /> }
  };

  const config = map[status] || { bg: "bg-slate-100", text: "text-slate-700", label: status, icon: null };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-bold border border-transparent ${config.bg} ${config.text}`} data-testid={`status-${status}`}>
      {config.icon}
      <span className="capitalize">{config.label}</span>
    </span>
  );
}

export default function AdminFinanceiro() {
  const { t } = useTranslation();
  const { is_super_admin, hasPermission, permissions } = useAdminAccess();
  // Raw check: finance.manage must never imply finance.read here.
  const canReadFinance = is_super_admin || permissions.includes("finance.read");
  const canManageSubscriptions = hasPermission("finance.manage");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [subscribers, setSubscribers] = useState<FinanceSubscriber[]>([]);
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("Todos");

  // Courtesy modal
  const [showModal, setShowModal] = useState(false);
  const [cortesiaEmail, setCortesiaEmail] = useState("");
  const [cortesiaPlano, setCortesiaPlano] = useState("");
  const [cortesiaValidade, setCortesiaValidade] = useState(DURATIONS[0]);
  const [cortesiaMotivo, setCortesiaMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Detail Sheet
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detail, setDetail] = useState<FinanceDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmImmediateCancel, setConfirmImmediateCancel] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const plansPromise = supabase.from("plans").select("id, name, price_cents").eq("is_active", true);
      const financePromise = fetchFinanceOverview();

      const [plansRes, financeRes] = await Promise.all([plansPromise, financePromise]);
      setPlans(plansRes.data ?? []);
      setOverview(financeRes.overview);
      setSubscribers(financeRes.subscribers);
    } catch (err) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : "Não foi possível carregar os dados financeiros.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const filtered = subscribers.filter((s) => {
    const matchSearch = (s.full_name ?? "").toLowerCase().includes(search.toLowerCase()) || (s.username ?? "").toLowerCase().includes(search.toLowerCase()) || (s.email_masked ?? "").toLowerCase().includes(search.toLowerCase());
    const matchPlan = planFilter === "Todos" || s.plan === planFilter;
    return matchSearch && matchPlan;
  });

  const handleCortesia = async () => {
    if (!cortesiaEmail.trim()) { setSaveMsg({ type: "error", text: t("adm_courtesy_email_required") }); return; }
    if (!cortesiaPlano) { setSaveMsg({ type: "error", text: t("adm_courtesy_plan_required") }); return; }
    setSaving(true);
    setSaveMsg(null);
    try {
      const planId = cortesiaPlano;
      const months = DURATION_MONTHS[cortesiaValidade] ?? 1;
      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + months);

      const { data: found, error: findErr } = await supabase.from("profiles").select("id, full_name").ilike("email", cortesiaEmail.trim()).maybeSingle();
      if (findErr || !found) {
        setSaveMsg({ type: "error", text: t("adm_user_not_found") });
        return;
      }
      const { error: updateErr } = await supabase.from("profiles").update({ plan: planId, courtesy_until: expiresAt.toISOString() }).eq("id", found.id);
      if (updateErr) {
        setSaveMsg({ type: "error", text: t("adm_courtesy_grant_error") + " " + updateErr.message });
        return;
      }
      setSaveMsg({ type: "success", text: t("adm_courtesy_granted_ok") });
      setCortesiaEmail(""); setCortesiaPlano(""); setCortesiaValidade(DURATIONS[0]); setCortesiaMotivo("");
      void loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleSubscriberClick = useCallback(async (userId: string) => {
    setSelectedUserId(userId);
    setDetailLoading(true);
    setDetail(null);
    try {
      const data = await fetchFinanceSubscriber(userId);
      setDetail(data);
    } catch (err) {
      console.error(err);
      setSelectedUserId(null);
      alert("Erro ao carregar detalhes: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleAction = async (action: "cancel_at_period_end" | "cancel_immediately" | "reactivate" | "resync") => {
    if (!selectedUserId) return;
    setActionLoading(true);
    try {
      await mutateFinanceSubscription(selectedUserId, action);

      const newDetail = await fetchFinanceSubscriber(selectedUserId);
      setDetail(newDetail);

      const newOverview = await fetchFinanceOverview();
      setOverview(newOverview.overview);
      setSubscribers(newOverview.subscribers);

      if (action === "cancel_immediately") setConfirmImmediateCancel(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erro na operação");
    } finally {
      setActionLoading(false);
    }
  };

  const KpiCard = ({ icon, bg, label, value }: { icon: React.ReactNode, bg: string, label: string, value: string }) => (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between shadow-sm">
      <div className={`w-10 h-10 ${bg} rounded-lg flex items-center justify-center mb-3`}>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-black text-[#0d1b2a]">{value}</div>
        <div className="text-xs text-slate-500 font-medium uppercase tracking-wider mt-1">{label}</div>
      </div>
    </div>
  );

  return (
    <AdminShell>
      <div className="max-w-6xl mx-auto p-4 md:p-6 lg:p-8">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#0d1b2a] m-0">{t("adm_financial_title")}</h1>
            <p className="text-sm text-slate-500 mt-1">{t("adm_financial_desc")}</p>
          </div>
          <div className="flex gap-3 w-full md:w-auto">
            {is_super_admin && (
              <button onClick={() => { setShowModal(true); setSaveMsg(null); }} className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-[#c9a84c] text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-[#b89a45] transition-colors" data-testid="button-grant-courtesy">
                <Gift className="w-4 h-4" />
                {t("adm_grant_courtesy")}
              </button>
            )}
            {canReadFinance && (
              <button onClick={() => document.getElementById("omie-preview")?.scrollIntoView({ behavior: "smooth" })} className="flex items-center justify-center gap-2 bg-[#0d1b2a] text-white px-4 py-2 rounded-lg font-bold text-sm hover:bg-[#1b2d42] transition-colors" data-testid="button-goto-omie">
                <Landmark className="w-4 h-4" /> Prévia Omie
              </button>
            )}
            <button onClick={loadData} disabled={loading} className="flex items-center justify-center bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg font-semibold text-sm hover:bg-slate-50 transition-colors" data-testid="button-refresh-finance">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {overview && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            <KpiCard icon={<DollarSign className="w-5 h-5 text-emerald-600" />} bg="bg-emerald-100" label="MRR" value={fmtMoney(overview.mrr_cents, overview.currency)} />
            <KpiCard icon={<CreditCard className="w-5 h-5 text-blue-600" />} bg="bg-blue-100" label="Vendas Stripe no mês" value={fmtMoney(overview.received_month_cents, overview.currency)} />
            <KpiCard icon={<Clock className="w-5 h-5 text-amber-600" />} bg="bg-amber-100" label="Valores pendentes" value={fmtMoney(overview.pending_cents, overview.currency)} />
            <KpiCard icon={<CreditCard className="w-5 h-5 text-indigo-600" />} bg="bg-indigo-100" label={t("adm_active_subscribers")} value={String(overview.active_subscribers)} />
            <KpiCard icon={<Gift className="w-5 h-5 text-amber-600" />} bg="bg-amber-100" label={t("adm_active_courtesies")} value={String(overview.active_courtesies)} />
            <KpiCard icon={<UserX className="w-5 h-5 text-rose-600" />} bg="bg-rose-100" label="Cancelamentos agendados" value={String(overview.canceling_subscribers)} />
            <KpiCard icon={<AlertCircle className="w-5 h-5 text-rose-600" />} bg="bg-rose-100" label="Falhas no mês" value={String(overview.failed_payments_month)} />
            <div className="sm:col-span-2 xl:col-span-4 text-xs text-slate-500">
              MRR inclui as assinaturas Stripe e Apple verificadas. Parcela Apple: {fmtMoney(overview.apple_mrr_cents ?? 0, overview.currency)}.
              {" "}Valores Apple são informados pela loja, não comprovam repasse bancário. Consulte a última cobrança na listagem e nos detalhes.
              {!!overview.apple_unverified && (
                <p role="alert" className="mt-1 text-amber-700">
                  {overview.apple_unverified} assinatura(s) Apple com valores a conferir, fora dos totais verificados. Isso não altera os benefícios.
                </p>
              )}
            </div>
          </div>
        )}

        {loadError && (
          <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700" data-testid="status-finance-error">
            {loadError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input aria-label={t("adm_search_subscriber_placeholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("adm_search_subscriber_placeholder")}
              className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c] focus:border-transparent transition-shadow"
              data-testid="input-search-subscriber"
            />
          </div>
          <div className="relative">
            <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="w-full sm:w-48 pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-[#c9a84c] focus:border-transparent transition-shadow cursor-pointer"
              data-testid="select-filter-plan"
            >
              <option value="Todos">{t("adm_all")}</option>
              {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
            </select>
          </div>
        </div>

        {loading && !overview ? (
          <div className="text-center py-16 text-slate-400 flex flex-col items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin mb-4 text-slate-300" />
            <span>{t("adm_loading")}</span>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-slate-400">{t("adm_no_subscribers_found")}</div>
            ) : (
              <table className="w-full text-left border-collapse text-sm min-w-[700px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-xs uppercase tracking-wider">
                    <th className="py-3 px-4">{t("adm_name")}</th>
                    <th className="py-3 px-4">{t("adm_plan")}</th>
                    <th className="py-3 px-4">Origem</th>
                    <th className="py-3 px-4">Valor</th>
                    <th className="py-3 px-4">{t("adm_stripe_status_col")}</th>
                    <th className="py-3 px-4 text-right">Próxima Fatura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((s) => (
                    <tr key={s.user_id} onClick={() => handleSubscriberClick(s.user_id)} className="hover:bg-slate-50 cursor-pointer transition-colors group" data-testid={`row-subscriber-${s.user_id}`}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0d1b2a]">{s.full_name || "—"}</div>
                        <div className="text-slate-500 text-xs">@{s.username || "—"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-[#c9a84c]/10 text-[#c9a84c]">
                          {s.plan}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 capitalize text-xs font-medium">
                        {s.source || "—"}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-700">
                        {s.source === "apple" && !s.financial_verified ? "A conferir" : s.amount_cents > 0 ? fmtMoney(s.amount_cents, overview?.currency || "BRL") : "—"}
                        {s.interval ? <span className="text-slate-400 font-normal text-xs block">/{s.interval}</span> : null}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={s.subscription_status} isCourtesy={s.source === "courtesy"} />
                      </td>
                      <td className="py-3 px-4 text-right text-slate-600 text-xs font-medium">
                        {s.next_invoice_at ? fmtDate(s.next_invoice_at, {}, lang) : (s.courtesy_until ? fmtDate(s.courtesy_until, {}, lang) : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {canReadFinance && <OmieFinancePreview />}
      </div>

      {showModal && is_super_admin && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-7 max-w-[440px] w-full shadow-2xl">
            <h2 className="text-xl font-black text-[#0d1b2a] mb-5 flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#c9a84c]" /> {t("adm_grant_courtesy")}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1 uppercase tracking-wider">{t("adm_courtesy_email_label")}</label>
                <input aria-label="usuario@email.com" value={cortesiaEmail} onChange={(e) => setCortesiaEmail(e.target.value)} placeholder="usuario@email.com" className="w-full p-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c]" data-testid="input-courtesy-email" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1 uppercase tracking-wider">{t("adm_courtesy_reason_label")}</label>
                <input aria-label={t("adm_courtesy_reason_placeholder")} value={cortesiaMotivo} onChange={(e) => setCortesiaMotivo(e.target.value)} placeholder={t("adm_courtesy_reason_placeholder")} className="w-full p-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c]" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1 uppercase tracking-wider">{t("adm_plan")}</label>
                <select value={cortesiaPlano} onChange={(e) => setCortesiaPlano(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c] bg-white cursor-pointer" data-testid="select-courtesy-plan">
                  <option value="">{t("adm_select_plan")}</option>
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1 uppercase tracking-wider">{t("adm_validity_label")}</label>
                <select value={cortesiaValidade} onChange={(e) => setCortesiaValidade(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#c9a84c] bg-white cursor-pointer" data-testid="select-courtesy-validity">
                  {DURATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>

              {saveMsg && (
                <div className={`p-3 rounded-lg text-sm font-medium border ${saveMsg.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-rose-50 border-rose-200 text-rose-700"}`}>
                  {saveMsg.text}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowModal(false)} className="flex-1 p-2.5 bg-slate-100 text-slate-700 border-none rounded-lg font-bold text-sm hover:bg-slate-200 transition-colors">
                  {t("adm_cancel")}
                </button>
                <button onClick={handleCortesia} disabled={saving} className="flex-1 p-2.5 bg-[#c9a84c] text-white border-none rounded-lg font-bold text-sm hover:bg-[#b89a45] transition-colors disabled:opacity-60" data-testid="button-confirm-courtesy">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : t("adm_grant")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Sheet open={!!selectedUserId} onOpenChange={(open) => !open && setSelectedUserId(null)}>
        <SheetContent className="w-[400px] sm:w-[500px] bg-slate-50 border-l border-slate-200 p-0 flex flex-col" data-testid="sheet-subscriber-detail">
          <div className="px-6 py-4 bg-white border-b border-slate-200 flex justify-between items-center sticky top-0 z-10 shadow-sm">
            <h2 className="text-lg font-black text-[#0d1b2a]">Detalhes do Assinante</h2>

          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {detailLoading ? (
              <div className="flex flex-col items-center justify-center h-40 text-slate-400">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-slate-300" />
                <span className="text-sm font-medium">Carregando detalhes...</span>
              </div>
            ) : detail ? (
              <>
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-1">
                  <div className="text-xl font-bold text-[#0d1b2a]">{detail.subscriber.full_name}</div>
                  <div className="text-sm text-slate-500 flex justify-between">
                    <span>@{detail.subscriber.username}</span>
                    <span>{detail.subscriber.email_masked}</span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 font-bold text-slate-700 text-sm flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-slate-400" />
                    Assinatura
                  </div>
                  <div className="p-4 flex flex-col gap-4 text-sm">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">Status</div>
                        <StatusBadge status={detail.subscriber.subscription_status} isCourtesy={detail.subscriber.source === "courtesy"} />
                        {detail.subscriber.cancel_at_period_end && (
                          <div className="text-xs text-rose-600 mt-2 font-medium flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" /> Cancela no fim do ciclo
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">Plano</div>
                        <div className="font-bold text-slate-900">{detail.subscriber.plan}</div>
                        <div className="text-slate-500 text-xs mt-1 capitalize">{detail.subscriber.source || "Direto"}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">Próxima Fatura</div>
                        <div className="font-medium text-slate-900">
                          {detail.subscriber.next_invoice_at ? fmtDate(detail.subscriber.next_invoice_at, {}, lang) : (detail.subscriber.courtesy_until ? fmtDate(detail.subscriber.courtesy_until, {}, lang) : "—")}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">Valor</div>
                        <div className="font-medium text-slate-900">
                          {detail.subscriber.source === "apple" && !detail.subscriber.financial_verified ? "A conferir" : detail.subscriber.amount_cents > 0 ? fmtMoney(detail.subscriber.amount_cents, overview?.currency) : "Grátis"}
                          {detail.subscriber.interval && <span className="text-slate-500 font-normal"> / {detail.subscriber.interval}</span>}
                        </div>
                      </div>
                    </div>

                    {detail.subscription?.id_masked && (
                      <div className="border-t border-slate-100 pt-3 text-xs text-slate-400 flex justify-between">
                        <span>ID: {detail.subscription.id_masked}</span>
                        <span>{fmtDate(detail.subscription.created_at, {}, lang)}</span>
                      </div>
                    )}
                  </div>
                </div>

                {detail.balances && (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 font-bold text-slate-700 text-sm flex items-center gap-2">
                      <Layers className="w-4 h-4 text-slate-400" />
                      Saldos de Créditos
                    </div>
                    <div className="p-4 grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">Buscas</div>
                        <div className="font-medium text-slate-900">
                          {detail.balances.search_remaining} <span className="text-slate-400 font-normal">/ {detail.balances.search_total}</span>
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1.5 text-[10px] font-bold uppercase tracking-wider">IA de Mercado</div>
                        <div className="font-medium text-slate-900">
                          {detail.balances.ia_remaining} <span className="text-slate-400 font-normal">/ {detail.balances.ia_total}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden" data-testid="card-fiscal-data">
                  <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 font-bold text-slate-700 text-sm flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-slate-400" />
                    Dados fiscais
                  </div>
                  {detail.fiscal_data ? (
                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div>
                        <div className="text-slate-500 mb-1 text-[10px] font-bold uppercase tracking-wider">Nome / Razão social</div>
                        <div className="font-medium text-slate-900 break-words">{detail.fiscal_data.name || "Não informado"}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1 text-[10px] font-bold uppercase tracking-wider">CPF / CNPJ</div>
                        <div className="font-medium text-slate-900">
                          {detail.fiscal_data.tax_ids.length > 0
                            ? detail.fiscal_data.tax_ids.map((taxId) => taxId.value).join(", ")
                            : "Não informado"}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1 text-[10px] font-bold uppercase tracking-wider">E-mail fiscal</div>
                        <div className="font-medium text-slate-900 break-all">{detail.fiscal_data.email || "Não informado"}</div>
                      </div>
                      <div>
                        <div className="text-slate-500 mb-1 text-[10px] font-bold uppercase tracking-wider">Telefone</div>
                        <div className="font-medium text-slate-900">{detail.fiscal_data.phone || "Não informado"}</div>
                      </div>
                      <div className="sm:col-span-2 border-t border-slate-100 pt-4">
                        <div className="text-slate-500 mb-1 text-[10px] font-bold uppercase tracking-wider">Endereço de cobrança</div>
                        <div className="font-medium text-slate-900 leading-relaxed">
                          {detail.fiscal_data.address ? (
                            <>
                              {[detail.fiscal_data.address.line1, detail.fiscal_data.address.line2].filter(Boolean).join(", ") || "Logradouro não informado"}
                              <br />
                              {[detail.fiscal_data.address.city, detail.fiscal_data.address.state].filter(Boolean).join(" - ")}
                              {detail.fiscal_data.address.postal_code ? ` · CEP ${detail.fiscal_data.address.postal_code}` : ""}
                              {detail.fiscal_data.address.country ? ` · ${detail.fiscal_data.address.country}` : ""}
                            </>
                          ) : "Não informado"}
                        </div>
                      </div>
                      <div className="sm:col-span-2 text-xs text-slate-500 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                        Dados carregados do Stripe para lançamento manual no Omie.
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 text-sm text-slate-500">
                      Nenhum cadastro fiscal disponível no Stripe.
                    </div>
                  )}
                </div>

                {canManageSubscriptions && (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 font-bold text-slate-700 text-sm flex items-center gap-2">
                      <Settings className="w-4 h-4 text-slate-400" />
                      Ações
                    </div>
                    <div className="p-4 flex flex-col gap-2.5">
                    {!detail.subscriber.cancel_at_period_end && detail.subscriber.subscription_status === 'active' && detail.subscription && (
                      <button
                        onClick={() => handleAction("cancel_at_period_end")}
                        disabled={actionLoading}
                        className="w-full flex items-center justify-between px-4 py-2.5 border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors font-medium text-sm disabled:opacity-50"
                        data-testid="button-cancel-period-end"
                      >
                        <span>Cancelar no fim do ciclo</span>
                        {actionLoading ? <Loader2 className="w-4 h-4 animate-spin text-slate-400" /> : <ArrowRightCircle className="w-4 h-4 text-slate-400" />}
                      </button>
                    )}

                    {detail.subscriber.cancel_at_period_end && detail.subscriber.subscription_status === 'active' && detail.subscription && (
                      <button
                        onClick={() => handleAction("reactivate")}
                        disabled={actionLoading}
                        className="w-full flex items-center justify-between px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors font-medium text-sm disabled:opacity-50"
                        data-testid="button-reactivate"
                      >
                        <span>Reativar assinatura</span>
                        {actionLoading ? <Loader2 className="w-4 h-4 animate-spin text-emerald-500" /> : <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                      </button>
                    )}

                    {detail.subscription && ["active", "trialing", "past_due"].includes(detail.subscriber.subscription_status ?? "") && (
                      <button
                        onClick={() => setConfirmImmediateCancel(true)}
                        disabled={actionLoading}
                        className="w-full flex items-center justify-between px-4 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 hover:bg-rose-100 transition-colors font-medium text-sm disabled:opacity-50"
                        data-testid="button-cancel-immediate"
                      >
                        <span>Cancelamento Imediato</span>
                        <XCircle className="w-4 h-4 text-rose-500" />
                      </button>
                    )}

                    {detail.subscriber.source === "stripe" && <button
                      onClick={() => handleAction("resync")}
                      disabled={actionLoading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3 mt-1 text-slate-500 hover:text-slate-700 transition-colors font-bold text-xs uppercase tracking-wider disabled:opacity-50"
                      data-testid="button-resync"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${actionLoading ? 'animate-spin' : ''}`} /> Sincronizar com Stripe
                    </button>}
                    </div>
                  </div>
                )}

                {detail.invoices.length > 0 && (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mb-6">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 font-bold text-slate-700 text-sm flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-400" />
                      Faturas
                    </div>
                    <div className="divide-y divide-slate-100">
                      {detail.invoices.map(inv => (
                        <div key={inv.id} className="p-4 flex items-center justify-between text-sm hover:bg-slate-50 transition-colors">
                          <div>
                            <div className="font-bold text-[#0d1b2a]">{fmtMoney(inv.amount_paid_cents || inv.amount_due_cents, inv.currency)}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{fmtDate(inv.created_at, {}, lang)}</div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border ${inv.status === 'paid' ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                              {inv.status}
                            </span>
                            {inv.hosted_invoice_url && (
                              <a href={inv.hosted_invoice_url} target="_blank" rel="noreferrer" className="text-[#c9a84c] hover:text-[#b89a45] transition-colors p-1 bg-[#c9a84c]/10 rounded" title="Visualizar Fatura" data-testid={`link-invoice-${inv.id}`}>
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={canManageSubscriptions && confirmImmediateCancel} onOpenChange={setConfirmImmediateCancel}>
        <DialogContent className="max-w-md bg-white rounded-2xl p-6 shadow-2xl border-none">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-[#0d1b2a] flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-500" />
              Cancelamento Imediato
            </DialogTitle>
            <DialogDescription className="text-slate-600 pt-3">
              Isso encerra o acesso do usuário no momento exato da ação. Nenhum reembolso é feito automaticamente.
              <br /><br />
              <strong className="text-slate-900">Atenção:</strong> Se for necessário reembolsar algum valor, isso deve ser feito manualmente no painel da Stripe.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-6 flex gap-3 sm:gap-3">
            <button
              className="flex-1 px-4 py-2.5 bg-slate-100 text-slate-700 rounded-lg font-bold text-sm hover:bg-slate-200 transition-colors"
              onClick={() => setConfirmImmediateCancel(false)}
            >
              Voltar
            </button>
            <button
              className="flex-1 px-4 py-2.5 bg-rose-600 text-white rounded-lg font-bold text-sm hover:bg-rose-700 transition-colors flex items-center justify-center gap-2"
              onClick={() => handleAction("cancel_immediately")}
              disabled={actionLoading}
              data-testid="button-confirm-cancel-immediate"
            >
              {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
              Cancelar Imediatamente
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminShell>
  );
}
