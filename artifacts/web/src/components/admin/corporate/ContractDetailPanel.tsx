import { useEffect, useRef, useState } from "react";
import type { CorporateDetail } from "@/services/corporateContracts";
import { calcTotals, fmtBps, fmtCents, fmtDateTime, intervalLabel, planLabel } from "./helpers";
import { Chip, GOLD, MUTED, NAVY, BORDER, btn, card } from "./ui";
import { TermsSummary } from "./CorporateContractForm";
import { BeneficiaryPanel } from "./BeneficiaryPanel";
import { CommercialPanel } from "./CommercialPanel";
import { LifecyclePanel } from "./LifecyclePanel";
import type { CorporateCatalog } from "@/services/corporateContracts";

const KIND: Record<string, string> = { ai: "Busca IA", reveal: "Revelações" };
const ACTION: Record<string, string> = {
  create: "Rascunho criado", revise: "Condições revisadas", activate: "Contrato ativado", assign: "Licença reservada", release: "Reserva liberada",
  corporate_invite: "Convite solicitado", corporate_resend: "Reenvio solicitado",
  corporate_cancel: "Convite cancelado", corporate_replace: "Substituição de beneficiário solicitada", corporate_remove_beneficiary: "Beneficiário removido do contrato", corporate_accept: "Beneficiário confirmou a reserva",
  corporate_commercial_schedule: "Alteração comercial agendada", corporate_commercial_apply: "Alteração comercial aplicada", corporate_plan_apply: "Troca de plano aplicada", corporate_commercial_cancel: "Alteração comercial cancelada",
  corporate_suspended: "Contrato suspenso", corporate_resumed: "Contrato retomado", corporate_end_scheduled: "Encerramento agendado", corporate_ended: "Contrato encerrado", corporate_end_cancelled: "Encerramento cancelado",
  resume_cycle: "Novo ciclo na retomada", contract_ended: "Saldos zerados no encerramento",
};
const h3 = { fontSize: 12, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase" as const, color: MUTED, margin: "0 0 8px" };

export function ContractDetailPanel({ detail, canWrite, locked, onRevise, onRefresh, refreshing, saveBlocked, onBeneficiariesChanged, onInviteBusy, onActivate, canActivate, catalog = null }: {
  catalog?: CorporateCatalog | null;
  onActivate: () => void; canActivate: boolean;
  detail: CorporateDetail; canWrite: boolean; locked: boolean; saveBlocked: boolean;
  onBeneficiariesChanged: () => Promise<boolean | void> | boolean | void; onInviteBusy: (b: boolean) => void; onRevise: () => void; onRefresh: () => void; refreshing: boolean;
}) {
  const [review, setReview] = useState(false);
  const [benBusy, setBenBusy] = useState(false);
  const [comBusy, setComBusy] = useState(false);
  const [lcBusy, setLcBusy] = useState(false);
  const busyCb = useRef(onInviteBusy); busyCb.current = onInviteBusy;
  useEffect(() => { busyCb.current(benBusy || comBusy || lcBusy); }, [benBusy, comBusy, lcBusy]);
  const { contract, revision: rev, wallets, history } = detail;
  const active = contract.state !== "draft";
  const live = contract.state === "active";
  const stLabel = contract.state === "suspended" ? "Suspenso" : contract.state === "ended" ? "Encerrado" : "Ativo";
  const t = rev.terms, snap = rev.plan_snapshot;
  const calc = calcTotals(t.seat_count, t.unit_price_cents, t.discount_bps);
  const kinds = (["ai", "reveal"] as const).map(k => {
    const ws = wallets.filter(w => w.credit_kind === k);
    return { k, n: ws.length, quota: ws[0]?.quota ?? 0, remaining: ws.reduce((a, w) => a + w.remaining, 0), cycles: ws.filter(w => w.cycle_start).length };
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <section style={card} aria-label="Resumo do contrato">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: 18, margin: 0, color: NAVY, overflowWrap: "anywhere" }}>{t.company_name}</h2>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              {active ? <Chip color={GOLD}>{stLabel}</Chip> : <><Chip color={GOLD}>Rascunho</Chip><Chip>Sem cobrança</Chip><Chip>Sem liberação</Chip></>}<Chip color={NAVY}>v{contract.current_version}</Chip>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <button type="button" className="cc-btn" style={btn()} onClick={onRefresh} disabled={refreshing}>{refreshing ? "Atualizando..." : "Atualizar"}</button>
            {canWrite && !active && <button type="button" className="cc-btn" style={btn("primary")} onClick={onRevise} disabled={locked} title={locked ? "Há uma solicitação pendente" : undefined}>Revisar condições</button>}
          </div>
        </div>
        {canActivate && !active && (review ? (
          <div role="alertdialog" style={{ margin: "12px 0", padding: 12, border: `1px solid ${GOLD}`, borderRadius: 10 }}>
            <strong>Revisar e confirmar ativação</strong>
            <p style={{ fontSize: 13, margin: "6px 0" }}>{t.company_name} · {planLabel(t.plan_id)} · {t.seat_count} licenças · versão {contract.current_version} · vigência {fmtDateTime(t.starts_at)} a {fmtDateTime(t.ends_at)}. A ativação libera benefícios e carteiras de crédito por licença e não pode ser desfeita aqui.</p>
            <button type="button" className="cc-btn" style={btn("primary")} disabled={locked} onClick={() => { setReview(false); onActivate(); }}>Confirmar ativação</button>
            <button type="button" className="cc-btn" style={{ ...btn(), marginLeft: 8 }} onClick={() => setReview(false)}>Cancelar</button>
          </div>
        ) : <button type="button" className="cc-btn" style={{ ...btn("primary"), margin: "10px 0" }} disabled={locked} onClick={() => setReview(true)}>Ativar contrato</button>)}
        <div style={{ margin: "14px 0", fontSize: 12, color: MUTED }}>
          ID {contract.id} · criado {fmtDateTime(contract.created_at)} por {contract.created_by} · atualizado {fmtDateTime(contract.updated_at)}
        </div>
        <TermsSummary terms={t} />
        <div style={{ marginTop: 10, fontSize: 12, color: MUTED }}>
          Servidor: bruto {fmtCents(rev.gross_cents)} · total {fmtCents(rev.total_cents)} por {intervalLabel(t.billing_interval)}
          {BigInt(rev.total_cents) !== calc.total && <strong style={{ color: "#a82a2a" }}> (divergente do cálculo local {fmtCents(calc.total)})</strong>}
          {" "}· desconto {fmtBps(t.discount_bps)}
        </div>
      </section>

      <section style={card} aria-label="Catálogo e carteiras">
        <h3 style={h3}>Plano do catálogo (snapshot da revisão v{rev.version})</h3>
        <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{snap.name} <span style={{ color: MUTED, fontWeight: 400 }}>({planLabel(snap.id)})</span></div>
        <div style={{ fontSize: 13, margin: "6px 0" }}>Cota de referência por licença: {snap.ai_search_credits} buscas IA · {snap.reveal_credits} revelações · entrega {snap.delivery_strategy}</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {snap.features.length ? snap.features.map(f => <Chip key={f}>{f}</Chip>) : <span style={{ fontSize: 12, color: MUTED }}>Nenhum recurso listado.</span>}
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", color: MUTED, fontSize: 11 }}><th style={{ padding: 6 }}>Carteira</th><th>Carteiras</th><th>Cota ref.</th><th>Saldo total</th><th>Ciclos ativos</th><th>Ciclo até</th></tr></thead>
            <tbody>{kinds.map(x => (
              <tr key={x.k} style={{ borderTop: `1px solid ${BORDER}` }}><td style={{ padding: 6, fontWeight: 700 }}>{KIND[x.k]}</td><td>{x.n}</td><td>{x.quota}</td><td>{x.remaining}</td><td>{x.cycles}</td><td>{fmtDateTime(wallets.filter(w => w.credit_kind === x.k).map(w => w.expires_at).filter(Boolean).sort()[0] ?? null)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p style={{ fontSize: 12, color: MUTED, margin: "10px 0 0" }}>{active ? "Saldos reais restantes por licença; ciclo mensal conforme datas das carteiras." : "Cota não é saldo. Carteiras de rascunho têm saldo zero e não foram ativadas."} O snapshot salvo é a referência oficial.</p>
      </section>

      <BeneficiaryPanel key={contract.id} contractState={contract.state} contractId={contract.id} contractVersion={contract.current_version} canWrite={canWrite}
        blocked={saveBlocked || comBusy || lcBusy} onChanged={onBeneficiariesChanged} onBusy={setBenBusy} />
      {active && <LifecyclePanel key={`lc-${contract.id}`} detail={detail} canWrite={canWrite} locked={saveBlocked || benBusy || comBusy} onChanged={onBeneficiariesChanged} onBusy={setLcBusy} />}
      {live && <CommercialPanel key={contract.id} detail={detail} canWrite={canWrite} locked={saveBlocked || benBusy || lcBusy} catalog={catalog} onChanged={onBeneficiariesChanged} onBusy={setComBusy} />}

      <section style={card} aria-label="Histórico">
        <h3 style={h3}>Auditoria (últimos {detail.history_limit})</h3>
        {history.length === 0 ? <div style={{ fontSize: 13, color: MUTED }}>Nenhum evento registrado.</div> : (
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {history.map(h => (
              <li key={h.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderTop: `1px solid ${BORDER}`, fontSize: 13, flexWrap: "wrap" }}>
                <Chip color={NAVY}>v{h.version}</Chip>
                <span style={{ fontWeight: 700 }}>{ACTION[h.action] ?? h.action}</span>
                <span style={{ color: MUTED }}>{fmtDateTime(h.occurred_at)}</span>
                <span style={{ color: MUTED, overflowWrap: "anywhere" }}>autor {h.actor_id}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
