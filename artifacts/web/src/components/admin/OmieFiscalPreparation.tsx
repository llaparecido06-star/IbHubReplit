import { useCallback, useEffect, useRef, useState } from "react";
import { useAdminAccess } from "@/context/AdminAccessContext";
import { supabase } from "@/lib/supabase";
import { fetchFiscalOrders, recoverFiscalOrder, type FiscalOverview } from "@/services/omieAutomationApi";

const labels = { queued: "Na fila", processing: "Verificando", review: "Revisão necessária", prepared: "OS preparada no Omie" };
export function OmieFiscalPreparation() {
  const { hasPermission } = useAdminAccess();
  const [data,setData] = useState<FiscalOverview | null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [chosen,setChosen] = useState<string | null>(null);
  const [phrase,setPhrase] = useState("");
  const controller = useRef<AbortController | null>(null);
  const requests = useRef(new Map<string,string>());
  const canRead = hasPermission("finance.read"), canManage = canRead && hasPermission("finance.manage");
  const load = useCallback(async (signal?: AbortSignal) => {
    try { const next = await fetchFiscalOrders(signal); if (!signal?.aborted) {setData(next);setError("");} }
    catch { if (!signal?.aborted) setError("Não foi possível consultar a preparação fiscal. Atualize para conferir o estado."); }
  },[]);
  useEffect(() => {
    const c = new AbortController(); controller.current = c;
    if (canRead) void load(c.signal); else setData(null);
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "INITIAL_SESSION" && event !== "TOKEN_REFRESHED") {
        c.abort();setData(null);setChosen(null);setPhrase("");requests.current.clear();
      }
    });
    return () => {c.abort();listener.subscription.unsubscribe();};
  },[canRead,load]);
  useEffect(() => {
    if (!data?.orders.some(o => ["queued","processing"].includes(o.status))) return;
    let attempts = 0;
    const timer = setInterval(() => {
      if (++attempts > 12 || controller.current?.signal.aborted) {clearInterval(timer);return;}
      void load(controller.current?.signal);
    },5000);
    return () => clearInterval(timer);
  },[Boolean(data?.orders.some(o => ["queued","processing"].includes(o.status))),load]);
  async function recover() {
    if (!chosen || phrase !== "RECUPERAR PREPARACAO FISCAL" || !canManage || busy) return;
    const id = chosen;
    const requestId = requests.current.get(id) ?? crypto.randomUUID();requests.current.set(id,requestId);
    setBusy(true);
    try {
      await recoverFiscalOrder(id,requestId,controller.current?.signal);
      if (!controller.current?.signal.aborted) {requests.current.delete(id);setChosen(null);setPhrase("");await load(controller.current?.signal);}
    } catch { if (!controller.current?.signal.aborted) setError("Resultado não confirmado. Atualize antes de repetir; a mesma solicitação será preservada."); }
    finally {setBusy(false);}
  }
  if (!canRead) return null;
  return <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold text-slate-900">Preparação fiscal no Omie</h3>
      <button type="button" className="text-sm underline" onClick={() => void load(controller.current?.signal)}>Atualizar</button>
    </div>
    <p className="text-sm text-slate-600">Uma OS por pagamento de nova venda, após concluir o financeiro. Sem emissão automática, boleto, Pix ou outra conta a receber. A emissão depende da revisão e ação da equipe dentro do Omie.</p>
    <p className="text-xs text-slate-500">Cadastro fiscal aprovado pela contabilidade: IBHUB EXCLUSIVE. Não importa o histórico. Repasse Stripe → banco não está automatizado.</p>
    {data && <p className="text-sm">Automação financeira: <strong>{data.mode === "active" ? "ativa" : data.mode === "paused" ? "pausada" : "desligada"}</strong>. Serviço {data.service.id}; LC 116 {data.service.lc116}; municipal {data.service.municipal}.</p>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {data?.orders.length === 0 && <p className="text-sm text-slate-500">Nenhuma preparação fiscal registrada. Publicar não ativa a automação.</p>}
    {data && data.orders.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th>Pagamento</th><th>Estado</th><th>OS</th><th>Conferência</th></tr></thead>
      <tbody>{data.orders.map(o => <tr key={o.id} className="border-t align-top">
        <td className="py-2">{o.payment_id}</td><td>{labels[o.status]}{o.attempted && o.status !== "prepared" && <p className="text-xs">Gravação tentada; reconciliar antes de repetir.</p>}</td>
        <td>{o.order_id ?? "—"}</td><td><p>{o.code ?? "—"}</p>
          <p className="text-xs">{new Date(o.updated_at).toLocaleString("pt-BR")}</p>
          <details><summary className="cursor-pointer text-xs">Histórico administrativo</summary>{o.history.map((h,i)=><p key={i} className="text-xs">{h.action} · {new Date(h.at).toLocaleString("pt-BR")} · responsável {h.actor ?? "registrado"}</p>)}</details>
          {canManage && data.mode === "active" && o.status !== "prepared" && (!o.lease_until || Date.parse(o.lease_until) <= Date.now()) &&
            <button type="button" className="underline text-xs" disabled={busy} onClick={() => {setChosen(o.id);setPhrase("");}}>Reconciliar e recuperar</button>}
        </td></tr>)}</tbody></table></div>}
    {chosen && canManage && <div className="border rounded p-3 space-y-2">
      <p className="text-sm">A recuperação consulta o Omie antes de qualquer criação. Uma tentativa incerta sem ordem comprovada continuará em revisão. Exige o aprovador original e automação ativa.</p>
      <label className="block text-sm">Digite RECUPERAR PREPARACAO FISCAL
        <input className="block w-full border rounded px-2 py-1" value={phrase} onChange={e=>setPhrase(e.target.value)} disabled={busy}/></label>
      <button type="button" className="border rounded px-3 py-1" disabled={busy || phrase !== "RECUPERAR PREPARACAO FISCAL"} onClick={()=>void recover()}>{busy?"Conferindo…":"Confirmar recuperação"}</button>
      <button type="button" className="ml-3 underline" disabled={busy} onClick={()=>setChosen(null)}>Fechar</button>
    </div>}
  </section>;
}
