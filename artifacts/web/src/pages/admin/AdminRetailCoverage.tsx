import { useMemo, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { useAuth } from "@/context/AuthContext";
import {
  useGetRetailCoverage,
  type GetRetailCoverageParams,
  type RetailCoverageComparison,
  type RetailCoverageSnapshot,
} from "@workspace/api-client-react";
import { AlertCircle, Info, RefreshCw } from "lucide-react";

type Dataset = "all" | "consolidated" | "monthly";

const COUNT_LABELS: [string, string][] = [
  ["rows", "Linhas"],
  ["distinctCodes", "Códigos distintos"],
  ["unvalidatedCodeRows", "Linhas com código não validado"],
  ["invalidCodeRows", "Linhas com código inválido"],
  ["gtin14Rows", "Linhas GTIN-14"],
  ["gtin14Groups", "Grupos GTIN-14 investigados (consolidado)"],
  ["gtin14CaseCandidates", "GTIN-14 com indicação de caixa"],
  ["gtin14BottleCandidates", "GTIN-14 com indicação de garrafa"],
  ["gtin14Ambiguous", "GTIN-14 com embalagem indefinida"],
  ["gtin14ChecksumInvalidGroups", "GTIN-14 com dígito verificador inválido"],
  ["gtin14IdentityUnconfirmedGroups", "GTIN-14 sem identidade confirmada"],
  ["gtin14UnitUnconfirmedGroups", "GTIN-14 sem unidade comprovada"],
  ["gtin14ProposedGroups", "GTIN-14 propostos para inclusão"],
  ["packagingSampleGroups", "Códigos com detalhamento exibido"],
  ["identityConflictGroups", "Grupos com conflito de identidade"],
  ["ambiguousDescriptionGroups", "Grupos com descrição ambígua"],
  ["missingDescriptionGroups", "Grupos sem descrição"],
  ["missingDescriptionRows", "Linhas sem descrição"],
  ["eligibleProductRows", "Linhas de produto elegíveis"],
  ["eligibleProductGroups", "Grupos de produto elegíveis"],
  ["excludedRows", "Linhas excluídas"],
  ["coveragePct", "Cobertura (%)"],
  ["monthlyDuplicateGroups", "Grupos mensais duplicados"],
];

const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const fmt = (n: number | undefined) => (n === undefined ? "indisponível" : nf.format(n));

function metricLabel(m: string) {
  return COUNT_LABELS.find(([k]) => k === m)?.[1] ?? m;
}

function Delta({ metric, v }: { metric: string; v: number }) {
  const unit = metric === "coveragePct" ? " p.p." : "";
  return <span>{(v > 0 ? "+" : "") + nf.format(v) + unit}</span>;
}

function Comparison({ c }: { c?: RetailCoverageComparison }) {
  if (!c || c.status !== "comparable") {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" data-testid="status-comparison-unavailable">
        <b>{c?.status === "incompatible" ? "Comparação incompatível" : "Comparação indisponível"}</b>
        <p className="mt-1">{c?.reason || "Sem base de comparação selecionada. Ausência de base não significa variação zero."}</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e8eaed]">
      <table className="w-full text-xs" data-testid="table-changes">
        <thead className="bg-gray-50 text-left text-[#8a93a2]">
          <tr><th className="p-2">Métrica</th><th className="p-2">Base</th><th className="p-2">Atual</th><th className="p-2">Variação</th></tr>
        </thead>
        <tbody>
          {c.changes.length === 0 && <tr><td colSpan={4} className="p-3 text-[#8a93a2]">Nenhuma métrica mudou entre os snapshots comparáveis.</td></tr>}
          {c.changes.map(ch => (
            <tr key={ch.metric} className="border-t border-[#e8eaed]">
              <td className="p-2 font-semibold">{metricLabel(ch.metric)}</td>
              <td className="p-2">{fmt(ch.baseline)}</td>
              <td className="p-2">{fmt(ch.current)}</td>
              <td className="p-2 font-bold"><Delta metric={ch.metric} v={ch.delta} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Snapshot({ s, c }: { s: RetailCoverageSnapshot; c?: RetailCoverageComparison }) {
  const gtin = s.packaging;
  return (
    <section className="space-y-4 rounded-xl border border-[#e8eaed] bg-white p-4 shadow-sm" data-testid={`card-snapshot-${s.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-black text-[#0d1b2a]">
          {s.dataset === "consolidated" ? "Consolidado 24 meses" : `Mensal ${s.period ?? ""}`}
        </h2>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${s.complete ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
          {s.complete ? "Fonte completa" : "Fonte incompleta / indisponível"}
        </span>
        <span className="text-[11px] text-[#8a93a2]">Fonte: {s.source} · contrato {s.contractVersion}</span>
      </div>
      <p className="break-all text-[11px] text-[#8a93a2]">Impressão digital: {s.fingerprint ?? "indisponível"}</p>
      {s.notices.map((n, i) => <p key={i} className="rounded-lg bg-gray-50 p-2 text-xs text-gray-700">{n}</p>)}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {COUNT_LABELS.map(([k, l]) => (
          <div key={k} className="rounded-lg border border-[#e8eaed] px-3 py-2">
            <p className="text-[10px] font-bold uppercase text-[#8a93a2]">{l}</p>
            <p className="text-lg font-black text-[#0d1b2a]" data-testid={`text-count-${s.id}-${k}`}>
              {fmt(s.counts[k])}{k === "coveragePct" && s.counts[k] !== undefined ? "%" : ""}
            </p>
          </div>
        ))}
      </div>

      <div>
        <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-[#8a93a2]">Motivos de exclusão</h3>
        {s.reasons.length === 0 ? <p className="text-xs text-[#8a93a2]">Nenhum motivo registrado.</p> : (
          <ul className="divide-y divide-[#e8eaed] rounded-lg border border-[#e8eaed] text-xs">
            {s.reasons.map(r => (
              <li key={r.code} className="flex flex-wrap justify-between gap-2 p-2">
                <span><b>{r.label}</b> <span className="text-[#8a93a2]">({r.code})</span></span>
                <span>{nf.format(r.rows)} linhas · {nf.format(r.groups)} grupos</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-[#8a93a2]">Variações contra a base</h3>
        <Comparison c={c} />
      </div>

      <div>
        <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-[#8a93a2]">Evidência GTIN-14 e embalagem</h3>
        {gtin.length === 0 ? <p className="text-xs text-[#8a93a2]">Sem investigações de embalagem neste snapshot.</p> : (
          <div className="overflow-x-auto rounded-lg border border-[#e8eaed]">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-left text-[#8a93a2]">
                <tr><th className="p-2">Código</th><th className="p-2">Descrição</th><th className="p-2">Classe</th><th className="p-2">ml / pack / un.</th><th className="p-2">Checksum</th><th className="p-2">Identidade</th><th className="p-2">Unidade</th><th className="p-2">Status</th><th className="p-2">Bloqueios</th></tr>
              </thead>
              <tbody>
                {gtin.map(p => (
                  <tr key={p.code} className="border-t border-[#e8eaed] align-top">
                    <td className="p-2 font-mono">{p.code}</td>
                    <td className="p-2">{p.description}</td>
                    <td className="p-2">{{case:"Caixa",bottle:"Garrafa",ambiguous:"Indefinida"}[p.classification]}</td>
                    <td className="p-2">{p.declaredMl ?? "-"} / {p.packUnits ?? "-"} / {p.unitMl ?? "-"}</td>
                    <td className="p-2">{p.checksumValid ? "válido" : "inválido"}</td>
                    <td className="p-2">{p.identityConfirmed ? "confirmada" : "não confirmada"}</td>
                    <td className="p-2">{p.unitConfirmed ? "confirmada" : "não confirmada"}</td>
                    <td className="p-2">
                      <span className={`rounded-full px-2 py-0.5 font-bold ${p.proposedForInclusion ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                        {p.proposedForInclusion ? "Proposto (somente evidência)" : "Não proposto"}
                      </span>
                    </td>
                    <td className="p-2">{p.blockers.length ? p.blockers.join("; ") : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default function AdminRetailCoverage() {
  const { session, user } = useAuth();
  const [dataset, setDataset] = useState<Dataset>("all");
  const [period, setPeriod] = useState("");
  const [baseline, setBaseline] = useState("");

  const params = useMemo<GetRetailCoverageParams>(() => {
    const p: GetRetailCoverageParams = { dataset };
    if (period) p.period = period;
    if (baseline) p.baseline = baseline;
    return p;
  }, [dataset, period, baseline]);

  const token = session?.access_token;
  const q = useGetRetailCoverage(params, {
    query: {
      queryKey: ["admin-retail-coverage", user?.id ?? null, params],
      enabled: !!user?.id && !!token,
      staleTime: 5 * 60 * 1000,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
      placeholderData: undefined,
    },
    request: { headers: { Authorization: `Bearer ${token ?? ""}` }, cache: "no-store" },
  });

  const data = q.data;
  const periods = data?.availablePeriods ?? [];
  const sel = "rounded-lg border border-[#e8eaed] bg-gray-50 px-3 py-2 text-sm font-medium text-[#0d1b2a]";

  return (
    <AdminShell>
      <div className="min-h-screen bg-[#f2f3f5]">
        <header className="space-y-4 border-b border-[#e8eaed] bg-white px-4 py-4 shadow-sm md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-[#0d1b2a] md:text-2xl">Cobertura Retail</h1>
              <p className="mt-1 text-sm text-[#8a93a2]">Diagnóstico somente leitura da qualidade das fontes.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select className={sel} value={dataset} data-testid="select-dataset" onChange={e => setDataset(e.target.value as Dataset)}>
                <option value="all">Todas as bases</option>
                <option value="consolidated">Consolidado 24 meses</option>
                <option value="monthly">Mensal</option>
              </select>
              <select className={sel} value={period} data-testid="select-period" onChange={e => setPeriod(e.target.value)}>
                <option value="">Mês: todos</option>
                {periods.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <select className={sel} value={baseline} data-testid="select-baseline" onChange={e => setBaseline(e.target.value)}>
                <option value="">Sem base de comparação</option>
                {periods.filter(p => p !== period).map(p => <option key={p} value={p}>Base {p}</option>)}
              </select>
              <button
                onClick={() => void q.refetch()}
                disabled={q.isFetching}
                data-testid="button-refresh"
                className="flex items-center gap-2 rounded-lg bg-[#0d1b2a] px-4 py-2 text-sm font-bold text-white disabled:opacity-70"
              >
                <RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
                Atualizar
              </button>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Mudanças de cobertura medem qualidade da fonte, não variação de vendas. A variação de cobertura é em pontos percentuais.
              A base consolidada de 24 meses não pode ser comparada com a mensal. Esta tela só exibe evidências; nenhuma inclusão é habilitada em produção.
            </p>
          </div>
        </header>

        <div className="space-y-4 p-4 md:p-6">
          {!user || !token ? (
            <p className="text-sm text-[#8a93a2]">Aguardando sessão autenticada.</p>
          ) : q.isError ? (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700" data-testid="status-error">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <h3 className="text-sm font-bold">Falha ao carregar a cobertura</h3>
                <p className="mt-1 text-xs">{q.error instanceof Error ? q.error.message : "Erro inesperado."}</p>
                <button onClick={() => void q.refetch()} className="mt-3 text-xs font-bold underline" data-testid="button-retry">Tentar novamente</button>
              </div>
            </div>
          ) : q.isLoading || !data ? (
            <div className="space-y-3" data-testid="status-loading">
              {[0, 1].map(i => <div key={i} className="h-48 animate-pulse rounded-xl bg-white" />)}
            </div>
          ) : (
            <>
              <p className="text-[11px] text-[#8a93a2]">
                Gerado em {new Date(data.generatedAt).toLocaleString("pt-BR")} · {data.readOnly ? "somente leitura" : "modo não somente leitura"}
              </p>
              {data.notices.map((n, i) => <p key={i} className="rounded-lg border border-[#e8eaed] bg-white p-3 text-xs">{n}</p>)}
              {data.snapshots.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#c9ced6] bg-white p-8 text-center text-sm text-[#8a93a2]" data-testid="status-empty">
                  Nenhum snapshot disponível para esta seleção.
                </div>
              )}
              {data.snapshots.map(s => (
                <Snapshot key={s.id} s={s} c={data.comparisons.find(c => c.snapshotId === s.id)} />
              ))}
              <section className="rounded-xl border border-[#e8eaed] bg-white p-4 shadow-sm">
                <h2 className="mb-3 text-base font-black text-[#0d1b2a]">Contratos de unidade por fonte (rascunho)</h2>
                {data.contracts.length === 0 ? <p className="text-xs text-[#8a93a2]">Nenhum contrato declarado.</p> : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {data.contracts.map(c => (
                      <div key={`${c.source}-${c.version}`} className="rounded-lg border border-[#e8eaed] p-3 text-xs" data-testid={`card-contract-${c.source}`}>
                        <div className="flex justify-between gap-2"><b>{c.source}</b><span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">{c.status}</span></div>
                        <p className="mt-1 text-[#8a93a2]">versão {c.version}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-4">{c.requirements.map((r, i) => <li key={i}>{r}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
