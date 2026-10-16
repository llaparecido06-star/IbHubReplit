import type { StoredMarketValidationReceipt } from "./marketAiIntent.js";

export interface MarketAuditMessage {
  id?: string;
  role: string;
  content: string;
  created_at?: string;
  paid_turn_id?: string | null;
}

export interface MarketAuditPlan {
  plan_hash: string;
  mode?: string;
  question?: string;
  table_name?: string;
  intent?: unknown;
  execution?: { tool_args?: Array<Record<string, any>> };
}

/** Pair by identity, then by an unambiguous legacy timestamp; never order by UUID. */
export function pairMarketAuditExchanges(
  messages: MarketAuditMessage[],
  receipts: StoredMarketValidationReceipt[] = [],
) {
  const claimed = new Set<number>();
  const exchanges: Array<{
    question: string; answer: string; messageIndex: number;
    user: MarketAuditMessage; assistant: MarketAuditMessage;
    receipt?: StoredMarketValidationReceipt;
  }> = [];
  for (const [index, user] of messages.entries()) {
    if (user.role !== "user") continue;
    const explicitReceipt = receipts.find(receipt => user.id && receipt.user_message_id === user.id);
    const candidates = messages.map((message, i) => ({ message, i }))
      .filter(({ message, i }) => message.role === "assistant" && !claimed.has(i) && (
        user.paid_turn_id ? message.paid_turn_id === user.paid_turn_id
          : explicitReceipt?.assistant_message_id ? message.id === explicitReceipt.assistant_message_id : false
      ));
    let answerIndex = candidates.length === 1 ? candidates[0].i : -1;
    if (answerIndex < 0 && !user.paid_turn_id && !explicitReceipt) {
      if (user.created_at) {
        const peers = messages.filter(message => message.created_at === user.created_at);
        const answers = messages.map((message, i) => ({ message, i })).filter(({ message, i }) =>
          message.created_at === user.created_at && message.role === "assistant" && !message.paid_turn_id && !claimed.has(i));
        if (peers.filter(message => message.role === "user").length === 1 && answers.length === 1) answerIndex = answers[0].i;
      } else if (messages[index + 1]?.role === "assistant"
        && !messages[index + 1].paid_turn_id && !claimed.has(index + 1)) {
        answerIndex = index + 1;
      }
    }
    if (answerIndex < 0) continue;
    claimed.add(answerIndex);
    const assistant = messages[answerIndex];
    const receipt = receipts.find(item =>
      item.user_message_id === user.id && Boolean(user.id)
      && item.assistant_message_id === assistant.id && Boolean(assistant.id))
      ?? receipts.find(item => Boolean(user.paid_turn_id) && item.turn_id === user.paid_turn_id);
    exchanges.push({ question: user.content, answer: assistant.content, messageIndex: index, user, assistant, receipt });
  }
  return exchanges;
}

export function isMarketAuditControlAnswer(answer: string): boolean {
  // A confirmation phrase mixed with actual result rows is not a free control
  // message and must still be inspected.
  if (/(?:^|\n)\s*(?:\d+\.|##\s)|\d+(?:[,.]\d+)?\s*%/m.test(answer)) return false;
  return /(?:Ainda não consultei os dados nem descontei créditos|Pesquisa cancelada\. Nenhum dado foi consultado)/i.test(answer)
    || /^(?:\*\*)?(?:Review your (?:search|query)|Revisa tu (?:búsqueda|consulta)|Vérifiez votre recherche|Controlla la tua ricerca)/i.test(answer.trim());
}

const normalize = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

/** Read the exact turn's executed arguments, not the session's final intent. */
export function marketAuditPlanHasFilter(plan: MarketAuditPlan, dim: string, value: string): boolean {
  const args = plan.execution?.tool_args;
  const filters: Array<{ dim?: string; val?: unknown }> = args?.length
    ? args.flatMap(call => [
      ...(Array.isArray(call.filters) ? call.filters : []),
      ...(call[dim] != null ? [{ dim, val: call[dim] }] : []),
    ])
    : (plan.intent as { filters?: Array<{ dim?: string; val?: unknown }> } | undefined)?.filters ?? [];
  return filters.some(filter => filter.dim === dim && normalize(filter.val) === normalize(value));
}
