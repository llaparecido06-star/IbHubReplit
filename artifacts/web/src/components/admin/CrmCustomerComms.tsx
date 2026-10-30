import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CommsModule, CommsOverview, CommsPreview, CommsRelease, CustomerCommsError,
  approveCommsRelease, createCommsDraft, enableCommsEnrollment, fetchCommsOverview, previewCommsRelease,
} from "@/services/customerCommsApi";

const NAVY = "#0d1b2a";
const GOLD = "#c9a84c";
const POLL_MS = 8000;
const MODULES: Record<CommsModule, string> = { ai: "IA de Mercado", market: "Mercado", presentations: "Apresentações" };
const EMPTY_DRAFT = { module: "ai" as CommsModule, source_key: "", version: "", title: "", body: "", path: "" };
const btn = "rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed";
const input = "rounded-lg border border-[#dfe3e8] bg-white px-3 py-2 text-sm font-normal outline-none focus:border-[#c9a84c] disabled:opacity-60";
const label = "grid gap-1 text-xs font-semibold text-[#445064]";

function errMsg(e: unknown, fallback: string) {
  if (e instanceof CustomerCommsError && e.setupMissing) return `Indisponível: ${e.message}`;
  return e instanceof Error ? e.message : fallback;
}
function fmt(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function CrmCustomerComms() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const ownerRef = useRef<string | null>(null);
  const [data, setData] = useState<CommsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ text: string; setup: boolean } | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [draftMsg, setDraftMsg] = useState<{ error: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<CommsPreview | null>(null);
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ error: boolean; text: string } | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [enableChecked, setEnableChecked] = useState(false);
  const [busy, setBusy] = useState<"draft" | "preview" | "approve" | "enable" | null>(null);
  const busyRef = useRef(false);
  const reqRef = useRef(0);
  const [now, setNow] = useState(() => Date.now());

  const clearPreview = useCallback(() => {
    setPreview(null); setPreviewFor(null); setConfirmed(false); setUncertain(false);
  }, []);

  const load = useCallback(async (silent = false) => {
    const owner = ownerRef.current;
    if (!owner) return;
    const id = ++reqRef.current;
    if (!silent) { setLoading(true); setLoadError(null); }
    try {
      const d = await fetchCommsOverview();
      if (id !== reqRef.current || ownerRef.current !== owner) return;
      setData(d); setLoadError(null);
    } catch (e) {
      if (id !== reqRef.current || ownerRef.current !== owner) return;
      setLoadError({ text: errMsg(e, "Falha ao carregar comunicações."), setup: e instanceof CustomerCommsError && e.setupMissing });
    } finally {
      if (id === reqRef.current && ownerRef.current === owner) setLoading(false);
    }
  }, []);

  // Auth-scoped: wipe everything when the admin changes, then refresh.
  useEffect(() => {
    if (authLoading) return;
    if (ownerRef.current === userId && data) return;
    ownerRef.current = userId;
    reqRef.current++;
    setData(null); setDraft(EMPTY_DRAFT); setDraftMsg(null); setActionMsg(null);
    setEnableChecked(false); clearPreview(); busyRef.current = false; setBusy(null);
    if (userId) void load(); else setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, userId]);

  const pendingDeliveries = (data?.deliveries.queued ?? 0) > 0;
  useEffect(() => {
    if (!pendingDeliveries || !userId) return;
    const t = window.setInterval(() => void load(true), POLL_MS);
    return () => window.clearInterval(t);
  }, [pendingDeliveries, userId, load]);

  useEffect(() => {
    if (!preview) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(t);
  }, [preview]);

  // A preview is stale if its release is no longer a draft or its version changed.
  useEffect(() => {
    if (!preview || !previewFor || !data || uncertain) return;
    const r = data.releases.find((x) => x.id === previewFor);
    if (!r || r.status !== "draft" || r.version !== preview.version) clearPreview();
  }, [data, preview, previewFor, uncertain, clearPreview]);

  const lock = (k: NonNullable<typeof busy>) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(k); return true;
  };
  const unlock = (owner: string | null) => {
    if (ownerRef.current === owner) { busyRef.current = false; setBusy(null); }
  };

  const setField = (k: keyof typeof EMPTY_DRAFT, v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setDraftMsg(null);
    if (!uncertain) clearPreview();
  };

  const trimmed = {
    module: draft.module, source_key: draft.source_key.trim(), version: draft.version.trim(),
    title: draft.title.trim(), body: draft.body.trim(), path: draft.path.trim(),
  };
  const draftValid = !!(trimmed.source_key && trimmed.version && trimmed.title && trimmed.body && trimmed.path.startsWith("/"));

  const submitDraft = async () => {
    if (!draftValid || !lock("draft")) return;
    const owner = ownerRef.current;
    setDraftMsg(null);
    try {
      const { release } = await createCommsDraft(trimmed);
      if (ownerRef.current !== owner) return;
      setDraft(EMPTY_DRAFT);
      setDraftMsg({ error: false, text: `Rascunho "${release.title}" criado. Gere a prévia para revisar o público.` });
      void load(true);
    } catch (e) {
      if (ownerRef.current === owner) setDraftMsg({ error: true, text: errMsg(e, "Não foi possível criar o rascunho.") });
    } finally { unlock(owner); }
  };

  const loadPreview = async (r: CommsRelease) => {
    if (uncertain || !lock("preview")) return;
    const owner = ownerRef.current;
    clearPreview(); setActionMsg(null); setPreviewFor(r.id);
    try {
      const p = await previewCommsRelease(r.id);
      if (ownerRef.current !== owner) return;
      setPreview(p);
    } catch (e) {
      if (ownerRef.current === owner) { setPreviewFor(null); setActionMsg({ error: true, text: errMsg(e, "Falha ao gerar a prévia.") }); }
    } finally { unlock(owner); }
  };

  const expired = !!preview && new Date(preview.expires_at).getTime() <= now;

  const approve = async () => {
    if (!preview || !previewFor || !confirmed || (expired && !uncertain) || !lock("approve")) return;
    const owner = ownerRef.current;
    setActionMsg(null);
    try {
      const r = await approveCommsRelease(previewFor, preview.preview_id, preview.audience_count);
      if (ownerRef.current !== owner) return;
      clearPreview();
      setActionMsg({ error: false, text: `Aprovado. ${r.queued} mensagem(ns) registrada(s) na fila. Fila não significa entrega.` });
      void load(true);
    } catch (e) {
      if (ownerRef.current !== owner) return;
      if (e instanceof CustomerCommsError && e.outcomeUnknown) {
        setUncertain(true);
        setActionMsg({ error: true, text: `${e.message} Não sabemos se a aprovação foi registrada. Tente novamente com a mesma prévia: o servidor evita duplicidade.` });
      } else {
        clearPreview();
        setActionMsg({ error: true, text: errMsg(e, "Aprovação recusada.") });
        void load(true);
      }
    } finally { unlock(owner); }
  };

  const enable = async () => {
    if (!enableChecked || !lock("enable")) return;
    const owner = ownerRef.current;
    setActionMsg(null);
    try {
      await enableCommsEnrollment();
      if (ownerRef.current !== owner) return;
      setEnableChecked(false);
      setActionMsg({ error: false, text: "Inscrição ativada a partir de agora. Usuários anteriores não foram incluídos." });
      void load(true);
    } catch (e) {
      if (ownerRef.current === owner) setActionMsg({ error: true, text: errMsg(e, "Não foi possível ativar.") });
    } finally { unlock(owner); }
  };

  const releases = data ? [...data.releases].sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];
  const drafts = releases.filter((r) => r.status === "draft");
  const history = releases.filter((r) => r.status === "approved");
  const previewRelease = releases.find((r) => r.id === previewFor) ?? null;

  return (
    <section className="mb-6 rounded-xl border border-[#e1e5ea] bg-white p-4 shadow-sm sm:p-5" data-testid="section-customer-comms">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-lg font-black" style={{ color: NAVY }}>Comunicação de novidades aos clientes</h2>
          <p className="m-0 mt-1 max-w-2xl text-xs leading-relaxed text-[#8a93a2]">
            Avisos de novos recursos para quem tem acesso ao módulo. O acesso é verificado novamente no momento do envio.
            Gatilhos: 2 dias úteis sem primeiro uso ou 7 dias úteis de inatividade. Cada e-mail é enviado com CC individual;
            a notificação aparece na central e por push quando o dispositivo é elegível.
          </p>
        </div>
        <button type="button" className={`${btn} border border-[#e1e5ea] bg-white`} style={{ color: NAVY }}
          disabled={loading || !userId} onClick={() => void load()} data-testid="button-comms-refresh">
          {loading ? "Atualizando..." : "Atualizar"}
        </button>
      </div>

      {loading && !data ? (
        <div className="grid gap-2" data-testid="status-comms-loading">
          {[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-[#f1f3f5]" />)}
        </div>
      ) : loadError && !data ? (
        <div role="alert" className={`rounded-lg border px-4 py-3 text-sm ${loadError.setup ? "border-amber-200 bg-amber-50 text-amber-900" : "border-[#fecaca] text-[#b91c1c]"}`} data-testid="text-comms-load-error">
          <p className="m-0">{loadError.text}</p>
          {loadError.setup && <p className="m-0 mt-1 text-xs">O recurso não está configurado no servidor. Nenhuma comunicação pode ser criada ou enviada até a configuração ser concluída.</p>}
          <button type="button" className={`${btn} mt-3`} style={{ backgroundColor: GOLD, color: NAVY }} onClick={() => void load()} data-testid="button-comms-retry">Tentar novamente</button>
        </div>
      ) : data ? (
        <div className="grid gap-4">
          {loadError && <p role="alert" className="m-0 text-xs text-[#b91c1c]">Última atualização falhou: {loadError.text}</p>}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Inscrição" value={data.enabled ? "Ativa" : "Inativa"} tone={data.enabled ? "#047857" : "#a16207"} id="enabled" />
            <Stat label="Inscritos" value={data.enrolled} tone={NAVY} id="enrolled" />
            <Stat label="Na fila" value={data.deliveries.queued} tone="#a16207" id="queued" />
            <Stat label="Aceitos pelo provedor" value={data.deliveries.accepted} tone="#1e3a5f" id="accepted" />
            <Stat label="Ignorados" value={data.deliveries.skipped} tone="#6b7280" id="skipped" />
            <Stat label="Falhas" value={data.deliveries.failed} tone="#b91c1c" id="failed" />
          </div>
          <p className="m-0 text-[11px] text-[#8a93a2]">
            "Na fila" e "Aceitos pelo provedor" não confirmam entrega ao destinatário.
            {pendingDeliveries && <span className="ml-1 font-semibold text-[#8a6d20]">Atualizando automaticamente enquanto houver fila.</span>}
          </p>

          {!data.enabled && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="panel-comms-enable">
              <p className="m-0 font-semibold">A inscrição automática está desativada.</p>
              <p className="m-0 mt-1 text-xs">Ao ativar, somente novos acessos a partir deste momento são inscritos. Não há varredura retroativa.</p>
              <label className="mt-2 flex items-start gap-2 text-xs">
                <input type="checkbox" checked={enableChecked} disabled={!!busy} onChange={(e) => setEnableChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4" data-testid="checkbox-comms-enable" />
                Confirmo a ativação da inscrição a partir de agora.
              </label>
              <button type="button" className={`${btn} mt-2`} style={{ backgroundColor: NAVY, color: "#fff" }}
                disabled={!enableChecked || !!busy} onClick={() => void enable()} data-testid="button-comms-enable">
                {busy === "enable" ? "Ativando..." : "Ativar inscrição"}
              </button>
            </div>
          )}

          {actionMsg && (
            <p role={actionMsg.error ? "alert" : "status"} className="m-0 rounded-lg border px-3 py-2 text-sm"
              style={{ color: actionMsg.error ? "#b91c1c" : "#047857", borderColor: actionMsg.error ? "#fecaca" : "#a7f3d0" }}
              data-testid="text-comms-action">{actionMsg.text}</p>
          )}

          <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
            <div className="rounded-lg border border-[#e1e5ea] bg-[#fafbfc] p-4" data-testid="form-comms-draft">
              <h3 className="m-0 mb-3 text-sm font-bold" style={{ color: NAVY }}>Novo rascunho</h3>
              <div className="grid gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className={label}>Módulo
                    <select value={draft.module} disabled={busy === "draft"} className={input}
                      onChange={(e) => setField("module", e.target.value)} data-testid="select-comms-module">
                      {(Object.keys(MODULES) as CommsModule[]).map((m) => <option key={m} value={m}>{MODULES[m]}</option>)}
                    </select>
                  </label>
                  <label className={label}>Versão
                    <input value={draft.version} maxLength={40} disabled={busy === "draft"} className={input}
                      onChange={(e) => setField("version", e.target.value)} data-testid="input-comms-version" />
                  </label>
                </div>
                <label className={label}>Chave de origem
                  <input value={draft.source_key} maxLength={120} disabled={busy === "draft"} className={input}
                    onChange={(e) => setField("source_key", e.target.value)} data-testid="input-comms-source-key" />
                </label>
                <label className={label}>Título
                  <input value={draft.title} maxLength={160} disabled={busy === "draft"} className={input}
                    onChange={(e) => setField("title", e.target.value)} data-testid="input-comms-title" />
                </label>
                <label className={label}>Texto
                  <textarea value={draft.body} rows={4} maxLength={4000} disabled={busy === "draft"} className={input}
                    onChange={(e) => setField("body", e.target.value)} data-testid="input-comms-body" />
                </label>
                <label className={label}>Caminho no app (começa com /)
                  <input value={draft.path} maxLength={300} disabled={busy === "draft"} className={input} placeholder="/mercado"
                    onChange={(e) => setField("path", e.target.value)} data-testid="input-comms-path" />
                </label>
                <p className="m-0 text-[11px] text-[#8a93a2]">O texto do administrador é mantido como escrito. Notificações usam texto genérico traduzido pelo servidor. Criar rascunho não envia nada.</p>
                {draftMsg && <p role={draftMsg.error ? "alert" : "status"} className={`m-0 text-xs ${draftMsg.error ? "text-[#b91c1c]" : "text-[#047857]"}`} data-testid="text-comms-draft-msg">{draftMsg.text}</p>}
                <button type="button" className={btn} style={{ backgroundColor: GOLD, color: NAVY }}
                  disabled={!draftValid || !!busy} onClick={() => void submitDraft()} data-testid="button-comms-create-draft">
                  {busy === "draft" ? "Salvando..." : "Criar rascunho"}
                </button>
              </div>
            </div>

            <div className="grid content-start gap-3">
              <h3 className="m-0 text-sm font-bold" style={{ color: NAVY }}>Rascunhos aguardando aprovação</h3>
              {drafts.length === 0 ? (
                <p className="m-0 rounded-lg border border-dashed border-[#dfe3e8] p-4 text-center text-xs text-[#8a93a2]" data-testid="text-comms-no-drafts">Nenhum rascunho pendente.</p>
              ) : drafts.map((r) => (
                <div key={r.id} className={`rounded-lg border p-3 ${previewFor === r.id ? "border-[#c9a84c]" : "border-[#e1e5ea]"}`} data-testid={`card-comms-draft-${r.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold" style={{ color: NAVY }}>{r.title}</div>
                      <div className="text-[11px] text-[#8a93a2]">{MODULES[r.module]} · v{r.version} · {r.source_key} · {fmt(r.created_at)}</div>
                    </div>
                    <button type="button" className={`${btn} border border-[#e1e5ea] bg-white`} style={{ color: NAVY }}
                      disabled={!!busy || uncertain} onClick={() => void loadPreview(r)} data-testid={`button-comms-preview-${r.id}`}>
                      {busy === "preview" && previewFor === r.id ? "Gerando..." : previewFor === r.id && preview ? "Atualizar prévia" : "Gerar prévia"}
                    </button>
                  </div>

                  {previewFor === r.id && preview && previewRelease && (
                    <div className="mt-3 grid gap-2 border-t border-[#eef0f2] pt-3" data-testid="panel-comms-preview">
                      <div className="grid grid-cols-2 gap-2">
                        <Stat label="Público elegível" value={preview.audience_count} tone={preview.audience_count > 0 ? "#047857" : "#b91c1c"} id="audience" />
                        <Stat label="Prévia expira" value={fmt(preview.expires_at)} tone={expired ? "#b91c1c" : NAVY} id="expires" />
                      </div>
                      <div className="rounded-lg bg-[#fafbfc] p-3 text-sm">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">Exemplo de e-mail{preview.cc ? " (com CC)" : ""}</div>
                        <div className="font-semibold" style={{ color: NAVY }} data-testid="text-comms-example-subject">{preview.example.subject}</div>
                        <pre className="m-0 mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs text-[#445064]">{preview.example.body}</pre>
                        <div className="mt-1 text-[11px] text-[#8a93a2]">Link: {preview.example.path}</div>
                      </div>
                      {expired && !uncertain && <p role="alert" className="m-0 text-xs text-[#92400e]">A prévia expirou. Gere uma nova.</p>}
                      {preview.audience_count < 1 && <p role="alert" className="m-0 text-xs text-[#b91c1c]">Nenhum destinatário elegível. Aprovação bloqueada.</p>}
                      <label className="flex items-start gap-2 rounded-lg border border-[#e1e5ea] p-2.5 text-xs" style={{ color: NAVY }}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={confirmed}
                          disabled={!!busy || preview.audience_count < 1 || (expired && !uncertain)}
                          onChange={(e) => setConfirmed(e.target.checked)} data-testid="checkbox-comms-confirm" />
                        <span>Confirmo a aprovação da versão {preview.version} para <strong>{preview.audience_count}</strong> destinatário(s). O acesso de cada um será verificado novamente no envio.</span>
                      </label>
                      <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" className={`${btn} border border-[#e1e5ea] bg-white`} style={{ color: NAVY }}
                          disabled={!!busy || uncertain} onClick={clearPreview} data-testid="button-comms-discard-preview">Descartar prévia</button>
                        <button type="button" className={btn} style={{ backgroundColor: NAVY, color: "#fff" }}
                          disabled={!!busy || !confirmed || preview.audience_count < 1 || (expired && !uncertain)}
                          onClick={() => void approve()} data-testid="button-comms-approve">
                          {busy === "approve" ? "Aprovando..." : uncertain ? "Tentar novamente (mesma prévia)" : "Aprovar e enfileirar"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="m-0 mb-2 text-sm font-bold" style={{ color: NAVY }}>Histórico de aprovações</h3>
            {history.length === 0 ? (
              <p className="m-0 rounded-lg border border-dashed border-[#dfe3e8] p-4 text-center text-xs text-[#8a93a2]" data-testid="text-comms-no-history">Nenhuma comunicação aprovada ainda.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-[#e1e5ea]">
                {history.map((r, i) => (
                  <div key={r.id} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm ${i ? "border-t border-[#eef0f2]" : ""}`} data-testid={`row-comms-history-${r.id}`}>
                    <div className="min-w-0">
                      <div className="truncate font-semibold" style={{ color: NAVY }}>{r.title}</div>
                      <div className="text-[11px] text-[#8a93a2]">{MODULES[r.module]} · v{r.version} · {r.path}</div>
                    </div>
                    <div className="text-right text-[11px] text-[#8a93a2]">
                      <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 font-bold text-[#047857]">Aprovado</span>
                      <div className="mt-0.5">{fmt(r.approved_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="m-0 text-sm text-[#8a93a2]">Entre como administrador para ver as comunicações.</p>
      )}
    </section>
  );
}

function Stat({ label, value, tone, id }: { label: string; value: number | string; tone: string; id: string }) {
  return (
    <div className="rounded-lg border border-[#e1e5ea] bg-white p-3">
      <div className="text-[10px] font-bold uppercase leading-4 tracking-wide text-[#8a93a2]">{label}</div>
      <div className="text-lg font-black" style={{ color: tone }} data-testid={`stat-comms-${id}`}>{value}</div>
    </div>
  );
}

export default CrmCustomerComms;
