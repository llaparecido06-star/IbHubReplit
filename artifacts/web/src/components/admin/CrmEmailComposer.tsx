import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AdminUser, AdminUserFilters, CrmEmailCampaign, CrmEmailPreview,
  CrmEmailRequestError,
  previewCrmEmail, sendCrmEmail, fetchCrmEmailCampaign,
} from "@/services/adminApi";

const NAVY = "#0d1b2a";
const GOLD = "#c9a84c";
const SUBJECT_MAX = 200;
const MESSAGE_MAX = 20000;
const POLL_MS = 5000;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipient?: Pick<AdminUser, "id" | "full_name" | "email"> | null;
  filters: AdminUserFilters;
  filterLabels?: string[];
}

interface Snapshot {
  contextKey: string;
  scope: "individual" | "filtered";
  subject: string;
  message: string;
  audience: string;
  labels: string[];
}

const btn = "rounded-lg px-4 py-2 text-[13px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed";
const statusText: Record<CrmEmailCampaign["status"], string> = {
  queued: "Na fila",
  processing: "Processando envio",
  completed: "Concluído",
  completed_with_errors: "Concluído com falhas",
  failed: "Falhou",
};
const isPending = (c: CrmEmailCampaign) =>
  c.status === "queued" || c.status === "processing";

export function CrmEmailComposer({ open, onOpenChange, recipient, filters, filterLabels }: Props) {
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<CrmEmailPreview | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState<"preview" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [sent, setSent] = useState<{ campaignId: string; queuedCount: number } | null>(null);
  const [pendingSend, setPendingSend] = useState<{ previewId: string; confirmationCount: number } | null>(null);
  const [campaign, setCampaign] = useState<CrmEmailCampaign | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const busyRef = useRef(false);
  const ownerRef = useRef<string | null>(null);

  const contextKey = useMemo(
    () => JSON.stringify({ r: recipient?.id ?? null, f: recipient ? null : filters }),
    [recipient, filters],
  );
  const scope: "individual" | "filtered" = recipient ? "individual" : "filtered";
  const labels = useMemo(() => (filterLabels ?? []).filter(Boolean), [filterLabels]);
  const audience = recipient
    ? `${recipient.full_name ?? recipient.email ?? "Contato"}${recipient.email ? ` <${recipient.email}>` : ""}`
    : labels.length === 0
      ? "Todos os usuários (sem filtros aplicados)"
      : "Todos os usuários que correspondem aos filtros atuais";

  const resetAll = useCallback(() => {
    setSubject(""); setMessage(""); setPreview(null); setSnap(null); setBusy(null);
    setError(null); setUncertain(false); setConfirmed(false); setSent(null);
    setPendingSend(null);
    setCampaign(null); setPollError(null); busyRef.current = false;
  }, []);

  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const storageKey = (id: string) => `ibhub:crm-email-campaign:${id}`;
  const pendingKey = (id: string) => `ibhub:crm-email-pending:${id}`;
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  // Scope state to the signed-in admin; never touch storage while auth is loading.
  useEffect(() => {
    if (authLoading) return;
    if (ownerRef.current !== userId) {
      if (ownerRef.current !== null || userId === null) resetAll();
      ownerRef.current = userId;
      setOwnerId(userId);
      if (userId) {
        try {
          const stored = window.localStorage.getItem(storageKey(userId));
          if (stored) setSent({ campaignId: stored, queuedCount: 0 });
          const pending = JSON.parse(window.localStorage.getItem(pendingKey(userId)) ?? "null");
          if (!stored && pending && typeof pending.previewId === "string" &&
              Number.isSafeInteger(pending.confirmationCount) && pending.confirmationCount > 0) {
            setPendingSend(pending); setUncertain(true);
          }
        } catch { /* storage unavailable */ }
      }
    }
  }, [authLoading, userId, resetAll]);

  const startNew = () => {
    if (ownerRef.current) {
      try { window.localStorage.removeItem(storageKey(ownerRef.current)); } catch { /* ignore */ }
      try { window.localStorage.removeItem(pendingKey(ownerRef.current)); } catch { /* ignore */ }
    }
    resetAll();
  };

  // Audience changed: a not-yet-sent preview is no longer valid.
  useEffect(() => {
    if (snap && snap.contextKey !== contextKey && !uncertain && !sent && !busyRef.current) {
      setPreview(null); setSnap(null); setConfirmed(false);
    }
  }, [contextKey, snap, uncertain, sent]);

  // Clock for preview expiry.
  const inReview = !!preview && !sent;
  useEffect(() => {
    if (!open || !inReview) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(id);
  }, [open, inReview]);

  // Poll campaign every 5s while pending and dialog is open.
  const campaignId = sent?.campaignId ?? null;
  const pending = campaign ? isPending(campaign) : !!campaignId;
  useEffect(() => {
    if (!open || !campaignId || !ownerId || !pending) return;
    let cancelled = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const c = await fetchCrmEmailCampaign(campaignId);
        if (cancelled) return;
        setCampaign(c); setPollError(null);
        if (!isPending(c)) return;
      } catch (e) {
        if (cancelled) return;
        setPollError(e instanceof Error ? e.message : "Falha ao atualizar o status.");
      }
      timer = window.setTimeout(() => void tick(), POLL_MS);
    };
    void tick();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [open, campaignId, ownerId, pending]);

  const expired = !!preview && new Date(preview.expiresAt).getTime() <= now;
  const locked = uncertain; // preview tied to a possibly dispatched send
  const trimmedSubject = subject.trim();
  const trimmedMessage = message.trim();
  const canPreview =
    !busy && !locked && !!ownerId && trimmedSubject.length > 0 && trimmedMessage.length > 0 &&
    subject.length <= SUBJECT_MAX && message.length <= MESSAGE_MAX;

  const generatePreview = async () => {
    if (!canPreview || busyRef.current) return;
    busyRef.current = true; setBusy("preview"); setError(null);
    const draftSnap: Snapshot = {
      contextKey, scope, subject: trimmedSubject, message: trimmedMessage, audience, labels,
    };
    try {
      const p = await previewCrmEmail({
        scope,
        ...(recipient ? { userId: recipient.id } : { filters }),
        subject: trimmedSubject,
        message: trimmedMessage,
      });
      if (!mountedRef.current || ownerRef.current !== ownerId) return;
      setPreview(p); setSnap(draftSnap); setConfirmed(false); setNow(Date.now());
    } catch (e) {
      if (mountedRef.current && ownerRef.current === ownerId) setError(e instanceof Error ? e.message : "Não foi possível gerar a prévia.");
    } finally {
      if (mountedRef.current && ownerRef.current === ownerId) { busyRef.current = false; setBusy(null); }
    }
  };

  const discardPreview = () => {
    if (busy || locked) return;
    setPreview(null); setSnap(null); setConfirmed(false); setError(null);
  };

  const dispatch = async (payload: { previewId: string; confirmationCount: number }) => {
    if (!ownerId || busyRef.current) return;
    busyRef.current = true; setBusy("send"); setError(null);
    const sender = ownerId;
    setPendingSend(payload);
    try { window.localStorage.setItem(pendingKey(sender), JSON.stringify(payload)); } catch { /* memory recovery remains available */ }
    try {
      const r = await sendCrmEmail(payload.previewId, payload.confirmationCount);
      try {
        window.localStorage.setItem(storageKey(sender), r.campaignId);
        window.localStorage.removeItem(pendingKey(sender));
      } catch { /* ignore */ }
      if (!mountedRef.current || ownerRef.current !== sender) return;
      setSent({ campaignId: r.campaignId, queuedCount: r.queuedCount });
      setUncertain(false); setPendingSend(null);
    } catch (e) {
      if (!mountedRef.current || ownerRef.current !== sender) return;
      if (e instanceof CrmEmailRequestError && e.safeToRestart) {
        // Only the server's atomic check can prove no campaign was enqueued.
        try { window.localStorage.removeItem(pendingKey(sender)); } catch { /* ignore */ }
        setPendingSend(null); setUncertain(false); setPreview(null); setSnap(null); setConfirmed(false);
        setError(e.message);
        return;
      }
      // Outcome unknown: keep the same previewId so retry is idempotent.
      setUncertain(true);
      setError(
        `${e instanceof Error ? e.message : "Falha de comunicação."} Não sabemos se o envio foi registrado. ` +
        "Tente novamente com a mesma prévia: o servidor evita duplicidade.",
      );
    } finally {
      if (mountedRef.current && ownerRef.current === sender) { busyRef.current = false; setBusy(null); }
    }
  };

  const send = async () => {
    if (!preview || !snap || preview.recipientCount < 1 || !confirmed || (expired && !uncertain)) return;
    await dispatch({ previewId: preview.previewId, confirmationCount: preview.recipientCount });
  };

  const view = sent ? "sent" : preview && snap ? "review" : pendingSend ? "recover" : "compose";
  const shown = snap;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92dvh] max-w-2xl overflow-y-auto"
        data-testid="dialog-crm-email"
      >
        <DialogHeader>
          <DialogTitle style={{ color: NAVY }}>
            {view === "compose" ? "Novo e-mail" : view === "review" ? "Revisar antes de enviar" : view === "recover" ? "Recuperar confirmação de envio" : "Acompanhar envio"}
          </DialogTitle>
          <DialogDescription>
            {view === "compose" && "Escreva a mensagem. Nada é enviado até você revisar os destinatários e confirmar."}
            {view === "review" && "Confira destinatários e conteúdo. O envio só ocorre ao confirmar abaixo."}
            {view === "sent" && "Enfileirado não significa entregue. Os números abaixo vêm do servidor."}
            {view === "recover" && "Uma solicitação confirmada ficou sem resposta. Consulte novamente a mesma solicitação, sem criar outro disparo."}
          </DialogDescription>
        </DialogHeader>

        {(view === "compose" || view === "review") && (
          <section className="rounded-lg border border-[#e1e5ea] bg-[#fafbfc] p-3 text-sm" data-testid="crm-email-audience">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">
              {scope === "individual" ? "Destinatário" : "Público"}
            </div>
            <div className="font-semibold" style={{ color: NAVY }}>{shown?.audience ?? audience}</div>
            {scope === "filtered" && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(shown?.labels ?? labels).length === 0 ? (
                  <span className="rounded-full border border-[#fca5a5] bg-[#fef2f2] px-2.5 py-0.5 text-xs font-semibold text-[#b91c1c]">
                    Nenhum filtro: todos os usuários elegíveis
                  </span>
                ) : (shown?.labels ?? labels).map((l) => (
                  <span key={l} className="rounded-full border border-[#e1e5ea] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#445064]">{l}</span>
                ))}
              </div>
            )}
            {scope === "filtered" && (
              <p className="mt-2 text-xs text-[#8a93a2]">
                O envio considera todo o público filtrado, inclusive além dos 200 usuários exibidos na lista.
              </p>
            )}
          </section>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-[#fecaca] px-3 py-2 text-sm text-[#b91c1c]" data-testid="text-crm-email-error">{error}</p>
        )}

        {view === "recover" && pendingSend && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="crm-email-recovery">
            Você confirmou o envio para {pendingSend.confirmationCount} destinatário(s).
            Não sabemos se ele já entrou na fila. A recuperação usa a mesma prévia para evitar duplicidade.
          </p>
        )}
        {view === "compose" && (
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm font-semibold" style={{ color: NAVY }}>
              Assunto
              <input
                value={subject} maxLength={SUBJECT_MAX} disabled={!!busy}
                onChange={(e) => setSubject(e.target.value)}
                data-testid="input-crm-email-subject"
                className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#c9a84c]"
              />
              <span className="text-right text-[11px] font-normal text-[#8a93a2]">{subject.length}/{SUBJECT_MAX}</span>
            </label>
            <label className="grid gap-1 text-sm font-semibold" style={{ color: NAVY }}>
              Mensagem (texto simples)
              <textarea
                value={message} maxLength={MESSAGE_MAX} disabled={!!busy} rows={10}
                onChange={(e) => setMessage(e.target.value)}
                data-testid="input-crm-email-message"
                className="rounded-lg border border-[#dfe3e8] bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-[#c9a84c]"
              />
              <span className="text-right text-[11px] font-normal text-[#8a93a2]">{message.length}/{MESSAGE_MAX}</span>
            </label>
            {preview === null && snap === null && (
              <p className="text-xs text-[#8a93a2]">Gerar a prévia consulta o servidor e não envia nada.</p>
            )}
          </div>
        )}

        {view === "review" && preview && shown && (
          <div className="grid gap-3" data-testid="crm-email-review">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Stat label="Elegíveis" value={preview.recipientCount} tone={preview.recipientCount > 0 ? "#047857" : "#b91c1c"} />
              <Stat label="Excluídos" value={preview.excludedCount} tone="#a16207" />
              <div className="rounded-lg border border-[#e1e5ea] bg-white p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">Remetente</div>
                <div className="text-sm font-semibold" style={{ color: NAVY }} data-testid="text-crm-email-sender">{preview.sender.name}</div>
                <div className="break-all text-xs text-[#8a93a2]">{preview.sender.email}</div>
              </div>
            </div>
            {preview.excludedCount > 0 && (
              <p className="text-xs text-[#8a93a2]">Excluídos não recebem a mensagem (por exemplo, sem e-mail válido ou com restrição).</p>
            )}
            <div className="rounded-lg border border-[#e1e5ea] bg-white p-3">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">
                Amostra ({preview.sample.length} de {preview.recipientCount})
              </div>
              <ul className="grid gap-0.5 text-sm">
                {preview.sample.map((s) => (
                  <li key={s.email} className="truncate">{s.name ? `${s.name} · ` : ""}<span className="text-[#8a93a2]">{s.email}</span></li>
                ))}
                {preview.sample.length === 0 && <li className="text-[#8a93a2]">Nenhum destinatário elegível.</li>}
              </ul>
            </div>
            <div className="rounded-lg border border-[#e1e5ea] bg-white p-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">Assunto</div>
              <div className="mb-2 break-words text-sm font-semibold" style={{ color: NAVY }} data-testid="text-crm-email-final-subject">{shown.subject}</div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">Mensagem</div>
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm" data-testid="text-crm-email-final-message">{shown.message}</pre>
            </div>
            {expired && !uncertain && (
              <p role="alert" className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-sm text-[#92400e]">
                A prévia expirou. Volte para editar e gere uma nova para atualizar os destinatários.
              </p>
            )}
            {preview.recipientCount === 0 && (
              <p role="alert" className="rounded-lg border border-[#fecaca] px-3 py-2 text-sm text-[#b91c1c]">
                Nenhum destinatário elegível. O envio está bloqueado.
              </p>
            )}
            <label className="flex items-start gap-2 rounded-lg border border-[#e1e5ea] p-3 text-sm" style={{ color: NAVY }}>
              <input
                type="checkbox" checked={confirmed} disabled={!!busy || preview.recipientCount < 1 || (expired && !uncertain)}
                onChange={(e) => setConfirmed(e.target.checked)}
                data-testid="checkbox-crm-email-confirm" className="mt-0.5 h-4 w-4"
              />
              <span>
                Confirmo o envio deste e-mail para <strong>{preview.recipientCount}</strong> destinatário{preview.recipientCount === 1 ? "" : "s"}, como {preview.sender.name} &lt;{preview.sender.email}&gt;.
              </span>
            </label>
            {uncertain && (
              <p className="text-xs text-[#8a93a2]">A edição está bloqueada porque o envio anterior pode ter sido registrado. Reenvie a mesma prévia ou acompanhe depois.</p>
            )}
          </div>
        )}

        {view === "sent" && sent && (
          <div className="grid gap-3" data-testid="crm-email-status">
            <div className="flex items-center justify-between rounded-lg border border-[#e1e5ea] bg-[#fafbfc] p-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">Situação</div>
                <div className="text-base font-extrabold" style={{ color: NAVY }} data-testid="text-crm-email-status">
                  {campaign ? statusText[campaign.status] : "Na fila"}
                </div>
              </div>
              {pending && <span className="text-xs font-semibold text-[#8a6d20]">Atualizando a cada 5 s</span>}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Stat label="Destinatários" value={campaign?.recipientCount ?? sent.queuedCount} tone={NAVY} />
              <Stat label="Enviados" value={campaign?.sentCount} tone="#047857" />
              <Stat label="Pendentes" value={campaign?.pendingCount} tone="#a16207" />
              <Stat label="Falhas" value={campaign?.failedCount} tone="#b91c1c" />
              <Stat label="Ignorados" value={campaign?.skippedCount} tone="#6b7280" />
            </div>
            <p className="text-xs text-[#8a93a2]">Enviado ao provedor não garante entrega na caixa de entrada do destinatário.</p>
            {campaign?.error && <p role="alert" className="text-sm text-[#b91c1c]">{campaign.error}</p>}
            {pollError && (
              <p role="alert" className="text-sm text-[#b91c1c]">
                Não foi possível atualizar o status: {pollError} Nova tentativa automática em instantes.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <button type="button" className={`${btn} border border-[#e1e5ea] bg-white`} style={{ color: NAVY }}
            onClick={() => onOpenChange(false)} data-testid="button-crm-email-close">
            Fechar
          </button>
          {view === "compose" && (
            <button type="button" className={btn} style={{ backgroundColor: GOLD, color: NAVY }}
              disabled={!canPreview} onClick={() => void generatePreview()} data-testid="button-crm-email-preview">
              {busy === "preview" ? "Gerando prévia..." : "Revisar destinatários"}
            </button>
          )}
          {view === "review" && (
            <>
              <button type="button" className={`${btn} border border-[#e1e5ea] bg-white`} style={{ color: NAVY }}
                disabled={!!busy || locked} onClick={discardPreview} data-testid="button-crm-email-edit">
                Voltar e editar
              </button>
              <button type="button" className={btn} style={{ backgroundColor: NAVY, color: "#fff" }}
                disabled={!!busy || !confirmed || !preview || preview.recipientCount < 1 || (expired && !uncertain)}
                onClick={() => void send()} data-testid="button-crm-email-send">
                {busy === "send" ? "Enviando..." : uncertain ? "Tentar novamente (mesma prévia)" : "Enviar e-mail"}
              </button>
            </>
          )}
          {view === "sent" && (
            <button type="button" className={btn} style={{ backgroundColor: GOLD, color: NAVY }}
              onClick={startNew} data-testid="button-crm-email-new">
              Novo e-mail
            </button>
          )}
          {view === "recover" && pendingSend && (
            <button type="button" className={btn} style={{ backgroundColor: NAVY, color: "#fff" }}
              disabled={!!busy} onClick={() => void dispatch(pendingSend)} data-testid="button-crm-email-recover">
              {busy === "send" ? "Recuperando..." : "Recuperar solicitação"}
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, tone }: { label: string; value?: number; tone: string }) {
  return (
    <div className="rounded-lg border border-[#e1e5ea] bg-white p-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-[#8a93a2]">{label}</div>
      <div className="text-xl font-black" style={{ color: tone }}>{value ?? "—"}</div>
    </div>
  );
}

export default CrmEmailComposer;
