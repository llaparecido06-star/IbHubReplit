// Pure helpers for the Omie automation control. No network, no DOM.
export type AutomationMode = "off" | "active" | "paused";
export type AutomationAction = "activate" | "pause" | "resume";
export type CaseStatus = "queued" | "held" | "processing" | "retry" | "review" | "completed" | "dead" | "historical";

export const PHRASES: Record<AutomationAction, string> = {
  activate: "ATIVAR NOVAS VENDAS", pause: "PAUSAR AUTOMACAO", resume: "RETOMAR AUTOMACAO",
};
export const RECOVER_PHRASE = "RECUPERAR AUTOMACAO";
export const PREVIEW_MAX_AGE_MS = 30 * 60 * 1000;

export interface AccessLike { is_super_admin: boolean; permissions: string[] }
/** Raw check: super admin, or BOTH finance.read AND finance.manage explicitly. */
export const canManageAutomation = (a: AccessLike) =>
  a.is_super_admin === true || (a.permissions.includes("finance.read") && a.permissions.includes("finance.manage"));
export const canReadAutomation = (a: AccessLike) => a.is_super_admin === true || a.permissions.includes("finance.read");

export interface PreviewLike { id: string; status: string; result: { complete: boolean; asOf: string } | null }

export type GateProblem = "preview_missing" | "preview_not_ready" | "preview_incomplete" | "preview_stale" | "flow_not_reviewed" | "phrase_mismatch" | "mode_invalid" | "not_authorized";
export const GATE_TEXT: Record<GateProblem, string> = {
  preview_missing: "Gere uma prévia antes de ativar ou retomar.",
  preview_not_ready: "A prévia atual ainda não está concluída.",
  preview_incomplete: "A prévia atual é parcial; é necessária uma leitura completa.",
  preview_stale: "A prévia tem mais de 30 minutos; gere uma nova leitura.",
  flow_not_reviewed: "Confirme que revisou o fluxo final.",
  phrase_mismatch: "Digite a frase de confirmação exatamente como indicado.",
  mode_invalid: "Esta ação não é permitida no estado atual da automação.",
  not_authorized: "Sua permissão não permite alterar a automação.",
};

export function previewFreshness(p: PreviewLike | null, now: number): GateProblem | null {
  if (!p) return "preview_missing";
  if (p.status !== "ready" || !p.result) return "preview_not_ready";
  if (!p.result.complete) return "preview_incomplete";
  const t = Date.parse(p.result.asOf);
  if (!Number.isFinite(t) || now - t > PREVIEW_MAX_AGE_MS || t - now > 60_000) return "preview_stale";
  return null;
}

export function allowedActions(mode: AutomationMode): AutomationAction[] {
  return mode === "off" ? ["activate"] : mode === "active" ? ["pause"] : ["resume"];
}

export function gateProblems(i: {
  action: AutomationAction; mode: AutomationMode; access: AccessLike; preview: PreviewLike | null;
  flowReviewed: boolean; phrase: string; now: number;
}): GateProblem[] {
  const out: GateProblem[] = [];
  if (!canManageAutomation(i.access)) out.push("not_authorized");
  if (!allowedActions(i.mode).includes(i.action)) out.push("mode_invalid");
  if (i.action !== "pause") {
    const f = previewFreshness(i.preview, i.now);
    if (f) out.push(f);
    if (!i.flowReviewed) out.push("flow_not_reviewed");
  }
  if (i.phrase !== PHRASES[i.action]) out.push("phrase_mismatch");
  return out;
}

export function buildConfigureBody(requestId: string, action: AutomationAction, previewId: string | null) {
  return action === "pause"
    ? { request_id: requestId, action, confirm: PHRASES.pause }
    : { request_id: requestId, action, preview_id: previewId as string, flow_reviewed: true as const, confirm: PHRASES[action] };
}

export const RECOVERABLE: CaseStatus[] = ["held", "retry", "review", "dead"];
export const NON_RECOVERABLE_CODES = ["historical_payment", "reserved_by_historical_batch"];
export const ATTENTION: CaseStatus[] = ["held", "review", "dead"];
export const recoverEligible = (mode: AutomationMode, status: CaseStatus, code: string | null = null) =>
  mode === "active" && RECOVERABLE.includes(status) && !(code && NON_RECOVERABLE_CODES.includes(code));
export interface PinnedContext { merchantId: string | null; companyFingerprint: string | null; clearingAccountId: string | null }
const pinVal = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 120) : null);
export const pinnedContext = (ctx: Record<string, unknown> | null): PinnedContext | null => ctx
  ? { merchantId: pinVal(ctx.merchantId), companyFingerprint: pinVal(ctx.companyFingerprint), clearingAccountId: pinVal(ctx.clearingAccountId) } : null;

export const ACTIVE_STATUSES: CaseStatus[] = ["queued", "processing", "retry"];
export const shouldPoll = (cases: { status: CaseStatus }[]) => cases.some((c) => ACTIVE_STATUSES.includes(c.status));
export const MAX_POLLS = 30;

export function cutoffMessage(mode: AutomationMode, cutoff: string | null): string {
  if (!cutoff) return mode === "off"
    ? "Sem corte definido. O corte será fixado pelo servidor na primeira ativação."
    : "Corte não informado pelo servidor; trate a automação como indisponível até atualizar.";
  const d = new Date(cutoff);
  const s = Number.isNaN(d.getTime()) ? cutoff : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "medium" });
  return mode === "paused"
    ? `Corte preservado em ${s}. Retomar mantém este corte e não reprocessa casos retidos, mortos ou históricos.`
    : `Corte fixado pelo servidor na primeira ativação. Somente vendas capturadas no Stripe ibhub após ${s} entram na automação.`;
}

export const MODE_LABEL: Record<AutomationMode, string> = { off: "Desligada", active: "Ativa", paused: "Pausada" };
export const CASE_LABEL: Record<CaseStatus, string> = {
  queued: "Na fila", held: "Retido", processing: "Processando", retry: "Nova tentativa", review: "Em revisão",
  completed: "Concluído", dead: "Interrompido", historical: "Histórico (excluído)",
};

const CODES: Record<string, string> = {
  fresh_preview_required: "É necessária uma prévia completa, concluída e com menos de 30 minutos.",
  final_review_required: GATE_TEXT.flow_not_reviewed,
  invalid_confirmation: GATE_TEXT.phrase_mismatch,
  automation_inactive: "A automação precisa estar ativa para recuperar casos.",
  automation_state_changed: "O estado da automação mudou. Atualize antes de tentar de novo.",
  configuration_changed: "A configuração financeira mudou desde a ativação. Revise antes de continuar.",
  original_approver_required: "Somente quem aprovou o lote original pode recuperar este caso.",
  batch_busy: "O lote vinculado está em processamento. Aguarde e atualize.",
  access_revoked: "Seu acesso foi revogado durante a operação.",
  event_not_found: "Evento do caso não encontrado.",
  payment_requires_review: "O pagamento exige revisão manual antes de seguir.",
  fees_unavailable: "Taxa do Stripe indisponível; o caso não pode seguir ainda.",
  refund_or_dispute_requires_review: "Reembolso ou contestação; exige revisão manual.",
  historical_payment: "Pagamento histórico: excluído da automação, siga pelos lotes.",
  reserved_by_historical_batch: "Pagamento reservado por um lote histórico.",
  provider_read_unavailable: "Leitura do provedor indisponível. Tente mais tarde.",
  webhook_configuration_requires_review: "Revise o destino HTTPS do webhook Stripe e seus eventos antes de ativar. Além de pagamentos, ele precisa receber charge.refunded, charge.dispute.created e charge.dispute.updated. Nenhuma ativação foi confirmada.",
  title_outcome_unknown: "Resultado do título no Omie desconhecido; confira no Omie antes de recuperar.",
  receipt_outcome_unknown: "Resultado da baixa no Omie desconhecido; confira no Omie antes de recuperar.",
  fee_outcome_unknown: "Resultado da taxa no Omie desconhecido; confira no Omie antes de recuperar.",
};
export const codeText = (code: string | null | undefined) => (code && CODES[code]) || null;
export const sanitizeCode = (code: string | null | undefined) => (code && /^[a-z0-9_]{1,64}$/.test(code) ? code : null);
