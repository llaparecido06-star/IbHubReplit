import { useCallback, useEffect, useRef, useState } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { useAuth } from "@/context/AuthContext";
import { canManageCorporateContracts, canReadCorporateContracts } from "@/services/corporateAccess";
import { useAdminAccess } from "@/context/AdminAccessContext";
import {
  CorporateApiError, corporateRequestId, createCorporateContract, fetchCorporateContract,
  fetchCorporateContracts, fetchCorporateCatalog, activateCorporateContract, reviseCorporateContract, type CorporateCatalog,
  type CorporateDetail, type CorporateSummary, type CorporateTerms,
} from "@/services/corporateContracts";
import { CorporateContractForm } from "@/components/admin/corporate/CorporateContractForm";
import { ContractDetailPanel } from "@/components/admin/corporate/ContractDetailPanel";
import { TermsSummary } from "@/components/admin/corporate/CorporateContractForm";
import {
  DEFINITIVE_STATUSES, registerPlanNames, clearPending, emptyForm, fmtCents, fmtDateTime, formFromTerms, intervalLabel,
  loadPending, planLabel, savePending, type FormState, type PendingAttempt,
} from "@/components/admin/corporate/helpers";
import { Banner, CORPORATE_CSS, Chip, GOLD, MUTED, NAVY, BORDER, btn, card } from "@/components/admin/corporate/ui";

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const STALE_MS = 15_000;

function Inner({ uid, canWrite }: { uid: string; canWrite: boolean }) {
  const [items, setItems] = useState<CorporateSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CorporateDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "create" | "edit">("view");
  const [initialForm, setInitialForm] = useState<FormState>(emptyForm());
  const [editBase, setEditBase] = useState<number | undefined>();
  const [dirty, setDirty] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [pending, setPending] = useState<PendingAttempt | null>(() => loadPending(uid));
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<CorporateCatalog | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const catCtl = useRef<AbortController | null>(null);
  const loadCatalog = useCallback(() => {
    catCtl.current?.abort();
    const ctl = new AbortController(); catCtl.current = ctl;
    setCatalogError(false);
    fetchCorporateCatalog(ctl.signal).then((c: CorporateCatalog) => { if (!ctl.signal.aborted) { registerPlanNames(c); setCatalog(c); } })
      .catch(() => { if (!ctl.signal.aborted) setCatalogError(true); });
  }, []);
  useEffect(() => { loadCatalog(); return () => catCtl.current?.abort(); }, [loadCatalog]);
  const listCtl = useRef<AbortController | null>(null);
  const listSeq = useRef(0);
  const detCtl = useRef<AbortController | null>(null);
  const detSeq = useRef(0);
  const lastFetch = useRef(Date.now());
  const selRef = useRef<string | null>(null);
  selRef.current = selectedId;
  const sendingRef = useRef(false);
  const pendingRef = useRef<PendingAttempt | null>(pending);
  pendingRef.current = pending;
  const [refused, setRefused] = useState(false);
  const [invBusy, setInvBusy] = useState(false);
  const live = useRef({ dirty, mode, sending });
  live.current = { dirty, mode, sending };

  const loadList = useCallback(async (): Promise<boolean> => {
    listCtl.current?.abort();
    const ctl = new AbortController(); listCtl.current = ctl;
    const seq = ++listSeq.current;
    setListLoading(true); setListError(null);
    try {
      const r = await fetchCorporateContracts(undefined, ctl.signal);
      if (seq !== listSeq.current) return false;
      setItems(r.contracts); setCursor(r.next_cursor); lastFetch.current = Date.now();
      return true;
    } catch (e) {
      if (seq !== listSeq.current || isAbort(e) && ctl.signal.aborted) return false;
      setListError(e instanceof CorporateApiError && e.status === 403 ? "Sem permissão para listar contratos." : "Não foi possível carregar a lista de contratos.");
      return false;
    } finally { if (seq === listSeq.current) setListLoading(false); }
  }, []);

  const loadMore = async () => {
    if (!cursor || moreLoading) return;
    const seq = listSeq.current;
    setMoreLoading(true);
    try {
      const r = await fetchCorporateContracts(cursor);
      if (seq !== listSeq.current) return;
      setItems(p => [...p, ...r.contracts.filter(c => !p.some(x => x.id === c.id))]);
      setCursor(r.next_cursor);
    } catch { setListError("Não foi possível carregar mais contratos."); }
    finally { setMoreLoading(false); }
  };

  const loadDetail = useCallback(async (id: string): Promise<boolean> => {
    detCtl.current?.abort();
    const ctl = new AbortController(); detCtl.current = ctl;
    const seq = ++detSeq.current;
    setDetailLoading(true); setDetailError(null);
    try {
      const d = await fetchCorporateContract(id, ctl.signal);
      if (seq !== detSeq.current) return false;
      setDetail(d); lastFetch.current = Date.now();
      return true;
    } catch (e) {
      if (seq !== detSeq.current || ctl.signal.aborted) return false;
      setDetailError(e instanceof CorporateApiError && e.status === 404 ? "Contrato não encontrado." : "Não foi possível carregar o contrato.");
      return false;
    } finally { if (seq === detSeq.current) setDetailLoading(false); }
  }, []);

  useEffect(() => { void loadList(); return () => { listCtl.current?.abort(); detCtl.current?.abort(); }; }, [loadList]);

  // freshness on focus / visibility when not dirty
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      const l = live.current;
      if (l.dirty || l.sending || l.mode !== "view") return;
      if (Date.now() - lastFetch.current < STALE_MS) return;
      void loadList();
      if (selRef.current) void loadDetail(selRef.current);
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [loadList, loadDetail]);

  const confirmDiscard = () => !live.current.dirty || window.confirm("Descartar as alterações não enviadas do formulário?");

  const select = (id: string) => {
    if (id === selectedId && mode === "view") return;
    if (!confirmDiscard()) return;
    setMode("view"); setDirty(false); setSendError(null); setConflict(false); setNotice(null);
    setSelectedId(id); setDetail(null); void loadDetail(id);
  };
  const startCreate = () => {
    if (!confirmDiscard()) return;
    setDirty(false); live.current.dirty = false;
    setInitialForm(emptyForm()); setEditBase(undefined); setSendError(null); setConflict(false); setNotice(null); setMode("create");
  };
  const startEdit = () => {
    if (!detail) return;
    setInitialForm(formFromTerms(detail.revision.terms)); setEditBase(detail.contract.current_version);
    setSendError(null); setConflict(false); setNotice(null); setMode("edit");
  };
  const cancelForm = () => { if (!confirmDiscard()) return; setMode("view"); setDirty(false); setSendError(null); setConflict(false); };
  const reloadCurrent = () => {
    if (!selectedId) return;
    setConflict(false); setSendError(null);
    void loadDetail(selectedId).then(ok => { if (ok) { setMode("view"); setDirty(false); } });
  };

  const run = async (att: PendingAttempt, retry: boolean) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true); setSendError(null); setConflict(false); setRefreshError(null); setRefused(false);
    try {
      const res = att.kind === "activate"
        ? await activateCorporateContract(att.contractId as string, att.expectedVersion as number, att.key)
        : att.kind === "create"
        ? await createCorporateContract(att.terms, att.key)
        : await reviseCorporateContract(att.contractId as string, att.expectedVersion as number, att.terms, att.key);
      clearPending(uid); pendingRef.current = null; setPending(null);
      setMode("view"); setDirty(false);
      setSelectedId(res.id); selRef.current = res.id;
      setDetail(d => (d && d.contract.id === res.id ? d : null)); setDetailError(null);
      setNotice(res.state !== "draft" ? `Contrato ativado (versão ${res.version})${res.replayed ? ", resultado recuperado" : ""}.` : `Rascunho salvo (versão ${res.version})${res.replayed ? ", resultado da solicitação anterior recuperado" : ""}. Sem cobrança e sem liberação.`);
      const [a, b] = await Promise.all([loadList(), loadDetail(res.id)]);
      if (!b) setDetail(null);
      if (!a || !b) setRefreshError("A alteração foi salva, mas a atualização da tela falhou. Use Atualizar ou Tentar novamente para recarregar.");
    } catch (e) {
      const status = e instanceof CorporateApiError ? e.status : 0;
      const definitive = DEFINITIVE_STATUSES.includes(status);
      if (!retry && definitive) {
        clearPending(uid); pendingRef.current = null; setPending(null);
        if (status === 409) {
          setConflict(true);
          setSendError("Conflito: o contrato mudou ou a chave foi reutilizada com outro conteúdo. Atualize o contrato atual e faça uma nova edição deliberada.");
        } else if (status === 403) setSendError("Sem permissão para gravar contratos.");
        else if (status === 401) setSendError("Sessão indisponível. Entre novamente e tente de novo; nada foi enviado.");
        else setSendError(`Solicitação recusada (${status}). Revise os dados.`);
      } else {
        // ambiguous (or retry of an already-ambiguous attempt): keep payload + key frozen
        const frozen = { ...att, ambiguous: true };
        savePending(uid, frozen);
        pendingRef.current = frozen; setPending(frozen);
        setMode("view"); setDirty(false);
        if (retry && status === 401) setSendError("Sessão indisponível. Entre novamente e reenvie a mesma solicitação: a tentativa anterior pode ter sido gravada.");
        else if (retry && definitive) { setRefused(true); setSendError(`O servidor respondeu ${status} ao reenvio. Atualize o contrato para verificar se a tentativa anterior foi gravada antes de decidir.`); }
        else setSendError("Resultado incerto: a solicitação pode ter sido gravada. Reenvie exatamente a mesma solicitação abaixo para recuperar o resultado.");
      }
    } finally { sendingRef.current = false; setSending(false); }
  };

  const submit = (terms: CorporateTerms) => {
    if (pendingRef.current || sendingRef.current) return;
    const att: PendingAttempt = mode === "create"
      ? { kind: "create", terms, key: corporateRequestId(), at: new Date().toISOString() }
      : { kind: "revise", contractId: selectedId as string, expectedVersion: editBase, terms, key: corporateRequestId(), at: new Date().toISOString() };
    if (!savePending(uid, att)) {
      setSendError("Não foi possível guardar a solicitação neste navegador (armazenamento da sessão indisponível). Nada foi enviado; libere espaço ou habilite o armazenamento e tente novamente.");
      return;
    }
    void run(att, false);
  };

  const activate = () => {
    if (!detail || pendingRef.current || sendingRef.current) return;
    const att: PendingAttempt = { kind: "activate", contractId: detail.contract.id, expectedVersion: detail.contract.current_version, terms: detail.revision.terms, key: corporateRequestId(), at: new Date().toISOString() };
    if (!savePending(uid, att)) { setSendError("Armazenamento da sessão indisponível. Nada foi enviado."); return; }
    void run(att, false);
  };
  const discardPending = () => {
    if (!window.confirm("Descartar a solicitação congelada? Faça isso somente após verificar que ela não foi gravada.")) return;
    clearPending(uid); pendingRef.current = null; setPending(null); setRefused(false); setSendError(null);
  };

  const saveBlocked = !!pending || sending;
  const locked = saveBlocked || invBusy;
  const showForm = mode !== "view" && canWrite;

  return (
    <div style={{ padding: "24px 20px 48px", maxWidth: 1240, margin: "0 auto" }}>
      <style>{CORPORATE_CSS}</style>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 900, color: NAVY, margin: "0 0 4px" }}>Contratos Corporativos</h1>
          <p style={{ fontSize: 13, color: MUTED, margin: 0, maxWidth: 640 }}>Contratos corporativos em rascunho, ativos, suspensos ou encerrados. Rascunhos não liberam benefícios nem créditos. Empresas legadas não são alteradas.</p>
        </div>
        {canWrite
          ? <button type="button" className="cc-btn" style={btn("primary")} onClick={startCreate} disabled={locked}>Novo rascunho</button>
          : <Chip>Somente leitura</Chip>}
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
        {pending && (
          <section style={{ ...card, borderColor: "#e8d08a", background: "#fffdf5" }} aria-label="Solicitação pendente">
            <h2 style={{ fontSize: 15, margin: "0 0 4px", color: "#7a5b0b" }}>Solicitação com resultado incerto</h2>
            <p style={{ fontSize: 13, margin: "0 0 10px" }}>
              {pending.kind === "create" ? "Criação de rascunho" : pending.kind === "activate" ? `Ativação do contrato ${pending.contractId} (base v${pending.expectedVersion})` : `Revisão do contrato ${pending.contractId} (base v${pending.expectedVersion})`} enviada em {fmtDateTime(pending.at)}.
              Conteúdo e chave de idempotência estão congelados; novas edições ficam bloqueadas até concluir.
            </p>
            <TermsSummary terms={pending.terms} />
            {sendError && <div style={{ marginTop: 10 }}><Banner tone="error">{sendError}</Banner></div>}
            {canWrite && <div style={{ marginTop: 10 }}><button type="button" className="cc-btn" style={btn("primary")} disabled={sending} onClick={() => void run(pending, true)}>{sending ? "Reenviando..." : "Reenviar a mesma solicitação"}</button>{refused && <button type="button" className="cc-btn" style={{ ...btn(), marginLeft: 8 }} disabled={sending} onClick={discardPending}>Descartar solicitação</button>}</div>}
          </section>
        )}
        {notice && <Banner tone="ok">{notice}</Banner>}
        {refreshError && <Banner tone="warn">{refreshError}</Banner>}
      </div>

      <div className="cc-grid">
        <aside aria-label="Lista de rascunhos" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {listError && (
            <Banner tone="error">{listError} <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void loadList()}>Tentar novamente</button></Banner>
          )}
          {listLoading && items.length === 0 ? (
            [0, 1, 2, 3].map(i => <div key={i} className="cc-skel" style={{ height: 78 }} aria-hidden />)
          ) : items.length === 0 && !listError ? (
            <div style={{ ...card, textAlign: "center", color: MUTED, fontSize: 13 }}>
              <div style={{ fontWeight: 800, color: NAVY, marginBottom: 4 }}>Nenhum rascunho ainda</div>
              Crie o primeiro rascunho para registrar condições comerciais corporativas.
            </div>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }} aria-busy={listLoading}>
              {items.map(c => {
                const sel = c.id === selectedId;
                return (
                  <li key={c.id}>
                    <button type="button" className="cc-row" onClick={() => select(c.id)} aria-current={sel} style={{
                      width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit", background: sel ? "#faf6e8" : "#fff",
                      border: `1px solid ${sel ? GOLD : BORDER}`, borderRadius: 10, padding: "10px 12px",
                    }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontWeight: 800, fontSize: 14, color: NAVY, overflowWrap: "anywhere" }}>{c.company_name}</span>
                        <span style={{ display: "flex", gap: 4 }}><Chip>{c.state === "active" ? "Ativo" : c.state === "suspended" ? "Suspenso" : c.state === "ended" ? "Encerrado" : "Rascunho"}</Chip><Chip color={GOLD}>v{c.current_version}</Chip></span>
                      </div>
                      <div style={{ fontSize: 12, color: MUTED, marginTop: 3 }}>{c.plan_name || planLabel(c.plan_id)} · {c.seat_count} licenças</div>
                      <div style={{ fontSize: 12, marginTop: 2, color: NAVY }}>{fmtCents(c.total_cents)} / {intervalLabel(c.billing_interval)}</div>
                      <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>Atualizado {fmtDateTime(c.updated_at)}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {cursor && <button type="button" className="cc-btn" style={btn()} onClick={() => void loadMore()} disabled={moreLoading}>{moreLoading ? "Carregando..." : "Carregar mais"}</button>}
          {!listLoading && !listError && items.length > 0 && <button type="button" className="cc-btn" style={btn()} onClick={() => void loadList()}>Atualizar lista</button>}
        </aside>

        <main aria-label="Detalhe do contrato">
          {showForm ? (
            <CorporateContractForm
              key={`${mode}-${selectedId ?? "new"}-${editBase ?? 0}`}
              initial={initialForm} mode={mode === "create" ? "create" : "edit"}
              baseVersion={editBase} currentVersion={detail?.contract.current_version}
              busy={sending} sendError={pending ? null : sendError} conflict={conflict}
              onSubmit={submit} onCancel={cancelForm} onDirty={setDirty}
              onReloadCurrent={mode === "edit" ? reloadCurrent : undefined}
              catalog={catalog} catalogError={catalogError} onRetryCatalog={loadCatalog}
              savedPlan={mode === "edit" ? detail?.revision.plan_snapshot : undefined}
            />
          ) : detailLoading && !detail ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-busy>{[160, 120, 80].map(h => <div key={h} className="cc-skel" style={{ height: h }} />)}</div>
          ) : detailError ? (
            <Banner tone="error">{detailError} {selectedId && <button type="button" className="cc-btn" style={{ ...btn(), padding: "4px 10px", marginLeft: 6 }} onClick={() => void loadDetail(selectedId)}>Tentar novamente</button>}</Banner>
          ) : detail ? (
            <ContractDetailPanel catalog={catalog} detail={detail} canWrite={canWrite} locked={locked} saveBlocked={saveBlocked} refreshing={detailLoading}
              onInviteBusy={setInvBusy}
              onBeneficiariesChanged={async () => { const r = await Promise.all([loadDetail(detail.contract.id), loadList()]); return r.every(Boolean); }}
              onRevise={startEdit} onActivate={activate} canActivate={canWrite} onRefresh={() => { void loadDetail(detail.contract.id); void loadList(); }} />
          ) : (
            <div style={{ ...card, textAlign: "center", color: MUTED, padding: 40, fontSize: 13 }}>
              <div style={{ fontWeight: 800, color: NAVY, marginBottom: 4 }}>Selecione um rascunho</div>
              Veja condições, snapshot do catálogo, saldos zerados e auditoria.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function AdminCorporateContracts() {
  const { user } = useAuth();
  const access = useAdminAccess();
  const { isLoading } = access;
  const canRead = canReadCorporateContracts(access);
  const canWrite = canManageCorporateContracts(access);
  return (
    <AdminShell>
      {isLoading || !user?.id ? (
        <div style={{ padding: 40, color: MUTED, fontSize: 13 }} role="status">Verificando permissões...</div>
      ) : !canRead ? (
        <div style={{ padding: 40, maxWidth: 520, margin: "0 auto" }}>
          <Banner tone="error">Acesso negado. Esta área exige permissão de empresas no CRM e de leitura financeira.</Banner>
        </div>
      ) : (
        <Inner key={`${user.id}:${canWrite ? "w" : "r"}`} uid={user.id} canWrite={canWrite} />
      )}
    </AdminShell>
  );
}
