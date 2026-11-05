import { useEffect, useRef, useState } from "react";
import { discoverPayouts, type OmiePayoutDiscovery as DiscoveryPage } from "@/services/omiePayoutApi";

const statusLabels: Record<string, string> = {
  paid: "Pago no Stripe", pending: "Pendente", in_transit: "Em trânsito",
  canceled: "Cancelado", failed: "Falhou",
};
const utcDate = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

export function OmiePayoutDiscovery({ canManage, disabled, onSelect }: {
  canManage: boolean; disabled: boolean; onSelect: (id: string) => void;
}) {
  const [start, setStart] = useState(() => utcDate(-29));
  const [end, setEnd] = useState(() => utcDate());
  const [page, setPage] = useState<DiscoveryPage | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const invalidate = () => {
    active.current?.abort(); active.current = null;
    setPage(null); setError(""); setLoading(false);
  };
  async function search(cursor?: string) {
    active.current?.abort();
    const c = new AbortController(); active.current = c;
    setLoading(true); setError(""); setPage(null);
    try {
      const result = await discoverPayouts({ start_date: start, end_date: end, limit: 25,
        ...(cursor ? { starting_after: cursor } : {}) }, c.signal);
      if (!c.signal.aborted) setPage(result);
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Busca indisponível.");
    } finally { if (!c.signal.aborted) setLoading(false); }
  }
  return <div className="rounded border border-slate-200 p-3 space-y-3 text-xs" data-testid="payout-discovery">
    <h4 className="font-semibold">Localizar repasse na conta Stripe nova</h4>
    <p>Período de criação no Stripe (UTC), até 92 dias. A chegada é prevista.
      “Pago no Stripe” não comprova crédito bancário. Buscar ou selecionar não importa nem concilia repasses.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void search(); }}>
      <label>Criação de<input aria-label="Criação de" type="date" required value={start} max={end}
        onChange={e => { invalidate(); setStart(e.target.value); }} className="block border rounded p-2" /></label>
      <label>Criação até<input aria-label="Criação até" type="date" required value={end} min={start}
        onChange={e => { invalidate(); setEnd(e.target.value); }} className="block border rounded p-2" /></label>
      <button disabled={loading || disabled} className="rounded border px-3 py-2 disabled:opacity-40">
        {loading ? "Buscando…" : "Buscar repasses"}
      </button>
    </form>
    {error && <p role="alert" className="text-rose-700">{error}</p>}
    {page && <>
      {!page.payouts.length && <p>Nenhum repasse encontrado neste período.</p>}
      {!!page.payouts.length && <div className="overflow-x-auto"><table className="w-full text-left">
        <thead><tr><th>Repasse</th><th>Criação (UTC)</th><th>Chegada prevista</th><th>Valor</th><th>Estado Stripe</th>{canManage && <th>Ação</th>}</tr></thead>
        <tbody>{page.payouts.map(p => <tr key={p.id}>
          <td className="font-mono">{p.id}</td><td>{p.createdDate}</td><td>{p.arrivalDate}</td>
          <td>{new Intl.NumberFormat("pt-BR", { style: "currency", currency: p.currency }).format(p.amountCents / 100)}</td>
          <td>{statusLabels[p.status] ?? p.status}</td>
          {canManage && <td><button type="button" disabled={disabled} className="underline disabled:opacity-40"
            aria-label={`Selecionar ${p.id}`} onClick={() => onSelect(p.id)}>Usar no formulário</button></td>}
        </tr>)}</tbody>
      </table></div>}
      {page.hasMore && page.nextCursor && <button type="button" disabled={loading || disabled}
        className="underline disabled:opacity-40" onClick={() => void search(page.nextCursor!)}>Próxima página</button>}
      <p>Até 25 repasses por página. Use Buscar repasses para voltar à primeira página.</p>
    </>}
  </div>;
}
