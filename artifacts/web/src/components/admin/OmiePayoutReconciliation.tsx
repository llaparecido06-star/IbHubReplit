import { useCallback, useEffect, useRef, useState } from "react";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { useAuth } from "@/context/AuthContext";
import { listPayouts, previewPayout, reconcilePayout, type OmiePayoutCase } from "@/services/omiePayoutApi";
import { OmiePayoutDiscovery } from "./OmiePayoutDiscovery";

const labels: Record<string,string> = {
  bank_transfer_not_proven: "Não há transferência identificada pelo repasse com os dois lados comprovados.",
  bank_credit_not_proven: "Crédito efetivo no banco não comprovado.",
  partial_or_duplicate_transfer: "Transferência parcial ou com lançamentos duplicados.",
  ambiguous_transfer: "Mais de uma transferência candidata.",
  bank_evidence_conflict: "Conta, valor ou conciliação do extrato bancário divergem.",
  payout_not_paid: "Repasse ainda não pago, cancelado ou devolvido.",
  payout_returned: "Repasse devolvido pelo banco.",
  financial_link_not_proven: "Venda, baixa ou taxa sem vínculo financeiro confirmado.",
  payout_composition_mismatch: "Composição do Stripe difere do valor do repasse.",
  adjustment_requires_review: "Há estorno, reserva ou ajuste que exige revisão contábil.",
  payout_composition_not_final: "Composição não finalizada ou repasse não automático.",
  stripe_debit_not_proven: "Saída da carteira Stripe não comprovada.",
  destination_not_proven: "Destino bancário do Stripe não confirmado.",
};
const money = (v: number | null, currency: string) => v === null ? "Não comprovado"
  : new Intl.NumberFormat("pt-BR",{style:"currency",currency}).format(v/100);
const errorText = (e: unknown) => e instanceof Error ? e.message : "Operação não confirmada.";
export function OmiePayoutReconciliation() {
  const { hasPermission } = useAdminAccess(), { user } = useAuth();
  const canRead = hasPermission("finance.read"), canManage = canRead && hasPermission("finance.manage");
  const [cases,setCases] = useState<OmiePayoutCase[]>([]);
  const [error,setError] = useState(""), [busy,setBusy] = useState(false);
  const [payout,setPayout] = useState(""), [bank,setBank] = useState("");
  const [selected,setSelected] = useState<string|null>(null);
  const [note,setNote] = useState(""), [ack,setAck] = useState(false), [phrase,setPhrase] = useState("");
  const pending = useRef<{key: string; id: string}|null>(null);
  const loadSequence = useRef(0);
  const controller = useRef(new AbortController());
  const load = useCallback(async (signal: AbortSignal) => {
    const sequence = ++loadSequence.current;
    try { const result = await listPayouts(signal); if (!signal.aborted && sequence === loadSequence.current) setCases(result.cases); }
    catch(e) { if (!signal.aborted && sequence === loadSequence.current) setError(errorText(e)); }
  },[]);
  useEffect(() => {
    const c = new AbortController(); controller.current = c;
    setCases([]); setSelected(null); setError(""); setNote(""); setPhrase(""); setAck(false);
    pending.current = null; setBusy(false); setPayout(""); setBank("");
    if (canRead && user?.id) void load(c.signal);
    const timer = setInterval(() => { if (canRead && user?.id) void load(c.signal); },60_000);
    return () => { c.abort(); clearInterval(timer); };
  },[canRead,user?.id,load]);
  const chosen = cases.find(c => c.id === selected);
  useEffect(() => {setAck(false);setPhrase("");setNote("");},[chosen?.fingerprint]);
  if (!canRead) return null;
  async function run(action: () => ReturnType<typeof previewPayout>) {
    const signal = controller.current.signal;
    ++loadSequence.current;
    setBusy(true); setError("");
    try {
      const result = await action();
      if (signal.aborted) return;
      setCases(previous => [result.case,...previous.filter(c => c.id !== result.case.id)]);
      setSelected(result.case.id); setAck(false); setPhrase("");
    } catch(e) { if (!signal.aborted) setError(errorText(e)); }
    finally { if (!signal.aborted) { setBusy(false); void load(signal); } }
  }
  const refresh = (id: string, account: number) => {
    const key = `${id}:${account}`;
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const request = pending.current;
    void run(async () => {
      const result = await previewPayout({ payout_id:id, bank_account_id:account, request_id:request.id },controller.current.signal);
      if (pending.current === request) pending.current = null;
      return result;
    });
  };
  return <section className="rounded-xl border border-slate-200 p-4 space-y-3" data-testid="omie-payouts">
    <h3 className="font-bold text-[#0d1b2a]">Repasses Stripe → banco no Omie</h3>
    <p className="text-xs text-slate-600">Somente conta Stripe nova. Líquido de venda é saldo virtual, não depósito.
      Esta tela vincula a transferência já registrada e conciliada com o extrato no Omie; não cria receitas, taxas ou outro crédito bancário.
      Localize o repasse abaixo ou informe seu ID e o código da conta bancária Omie.
      A transferência deve identificar o repasse na observação.</p>
    <OmiePayoutDiscovery key={user?.id} canManage={canManage} disabled={busy} onSelect={id => {
      setPayout(id); pending.current = null; setSelected(null); setAck(false); setPhrase(""); setNote("");
    }} />
    <button className="text-xs underline" disabled={busy} onClick={() => {setError("");void load(controller.current.signal);}}>Atualizar estado</button>
    {canManage && <form className="flex flex-wrap gap-2" onSubmit={e => {e.preventDefault();refresh(payout.trim(),Number(bank));}}>
      <label className="text-xs">Repasse Stripe<input aria-label="Repasse Stripe" value={payout} onChange={e => {setPayout(e.target.value);pending.current=null;}} pattern="po_[a-zA-Z0-9]+" required className="block rounded border p-2" placeholder="po_..." /></label>
      <label className="text-xs">Código da conta bancária Omie<input aria-label="Conta bancária Omie" value={bank} onChange={e => {setBank(e.target.value);pending.current=null;}} type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required className="block rounded border p-2" /></label>
      <button disabled={busy} className="rounded bg-[#0d1b2a] text-white px-3 py-2 text-xs disabled:opacity-40">{busy ? "Conferindo…" : "Conferir repasse"}</button>
    </form>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
    {!cases.length && <p className="text-xs text-slate-500">Nenhum repasse revisado. Não há importação automática de histórico.</p>}
    <div className="space-y-2">{cases.map(c => <button key={c.id} onClick={() => {setSelected(c.id);setAck(false);setPhrase("");setNote("");}}
      className={`block w-full text-left text-xs border rounded p-3 ${selected === c.id ? "border-slate-800" : ""}`}>
      <b>{c.snapshot.payoutId}</b> · {money(c.snapshot.amountCents,c.snapshot.currency)} · {c.snapshot.bankLabel} ·
      {c.status === "reconciled" ? " Conciliado" : c.status === "draft" ? " Aguardando revisão nominal" : " Em revisão"}
    </button>)}</div>
    {chosen && <div className="border-t pt-3 space-y-3 text-xs">
      <p>Stripe: <b>{chosen.snapshot.payoutStatus}</b> · chegada prevista: {chosen.snapshot.arrivalDate}.
        Conta virtual #{chosen.snapshot.clearingAccountId} → banco #{chosen.snapshot.bankAccountId} ({chosen.snapshot.bankLabel}).
        Destino Stripe: <span className="font-mono">{chosen.snapshot.destinationId ?? "não comprovado"}</span>.</p>
      <dl className="grid grid-cols-2 md:grid-cols-3 gap-2">
        {([["Vendas brutas",chosen.snapshot.grossCents],["Taxas Stripe",chosen.snapshot.feeCents],
          ["Ajustes (bruto)",chosen.snapshot.adjustmentCents],["Líquido virtual deste repasse",chosen.snapshot.virtualNetCents],
          ["Repasse Stripe",chosen.snapshot.amountCents],["Crédito bancário comprovado",chosen.snapshot.bankCreditCents]] as const)
          .map(([label,value]) => <div key={label} className="bg-slate-50 p-2"><dt>{label}</dt><dd className="font-bold">{money(value,chosen.snapshot.currency)}</dd></div>)}
      </dl>
      <p>Valores referentes a este repasse, não ao saldo total das contas.</p>
      {chosen.snapshot.transfer && <p>Grupo Omie #{chosen.snapshot.transfer.groupId}: débito #{chosen.snapshot.transfer.debitId},
        crédito #{chosen.snapshot.transfer.creditId}, extrato {chosen.snapshot.transfer.statementId}, em {chosen.snapshot.transfer.date}.</p>}
      {chosen.snapshot.reasons.length > 0 && <ul className="text-rose-700 list-disc ml-4">{chosen.snapshot.reasons.map(reason => <li key={reason}>{labels[reason] ?? `Revisão obrigatória: ${reason}`}</li>)}</ul>}
      <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Transação / venda</th><th>Tipo</th><th>Bruto</th><th>Taxas</th><th>Líquido virtual</th><th>Vínculo</th></tr></thead>
        <tbody>{chosen.snapshot.components.map((t,index) => <tr key={`${t.id}:${index}`}><td>{t.id}<br/>{t.sourceId}</td><td>{t.type}</td>
          <td>{money(t.grossCents,t.currency)}</td><td>{money(t.feeCents,t.currency)}</td><td>{money(t.netCents,t.currency)}</td><td>{t.linked ? "Confirmado" : "Revisar"}</td></tr>)}</tbody>
      </table></div>
      <p>Responsável: {chosen.requested_by}. Aprovação: {chosen.approved_by ?? "pendente"} {chosen.approved_at ? new Date(chosen.approved_at).toLocaleString("pt-BR") : ""}.</p>
      {canManage && chosen.requested_by === user?.id && <>
        <button disabled={busy} className="underline" onClick={() => refresh(chosen.snapshot.payoutId,chosen.snapshot.bankAccountId)}>Reler evidências / recuperar revisão</button>
        {chosen.status !== "reconciled" && !chosen.snapshot.reasons.length && <>
          <p>Confira a correspondência do destino Stripe com a conta bancária e o extrato. Evidências expiram em 10 minutos e serão reconferidas antes da aprovação
            (leituras Omie podem ser reutilizadas por até 65 segundos para respeitar o limite do provedor).
            Créditos isolados, estornos e ajustes devem ser resolvidos no Omie, sem duplicar lançamentos.</p>
          <label className="block"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)}/> Conferi titularidade, destino e as duas pontas da transferência.</label>
          <textarea aria-label="Justificativa da conciliação" value={note} onChange={e => setNote(e.target.value)} minLength={20} maxLength={1000} placeholder="Justificativa da revisão (mínimo 20 caracteres)" className="border rounded p-2 w-full"/>
          <input aria-label="Confirmação do repasse" value={phrase} onChange={e => setPhrase(e.target.value)} placeholder="CONCILIAR REPASSE" className="border rounded p-2"/>
          <button disabled={busy || !ack || phrase !== "CONCILIAR REPASSE" || note.trim().length < 20 || Date.parse(chosen.expires_at) < Date.now()}
            onClick={() => void run(() => reconcilePayout(chosen.id,{fingerprint:chosen.fingerprint,confirm:"CONCILIAR REPASSE",bank_destination_reviewed:true,note:note.trim()},controller.current.signal))}
            className="ml-2 rounded bg-[#0d1b2a] text-white px-3 py-2 disabled:opacity-40">Confirmar conciliação</button>
        </>}
      </>}
      <details><summary>Histórico de revisão</summary>{chosen.history.map((h,i) => <p key={i}>{new Date(h.at).toLocaleString("pt-BR")} · {h.actor} · {h.action} {h.code} {h.note}</p>)}</details>
    </div>}
  </section>;
}
