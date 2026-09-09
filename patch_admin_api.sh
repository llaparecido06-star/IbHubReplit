cat artifacts/web/src/services/adminApi.ts | grep -v "FinanceOverview" > temp.ts
cat << 'INNER_EOF' >> temp.ts

// ─── Finance ──────────────────────────────────────────────────────────────────

export interface FinanceOverview {
  mrr_cents: number;
  received_month_cents: number;
  pending_cents: number;
  active_subscribers: number;
  active_courtesies: number;
  canceling_subscribers: number;
  failed_payments_month: number;
  currency: string;
}

export interface FinanceSubscriber {
  user_id: string;
  full_name: string | null;
  username: string | null;
  email_masked: string | null;
  plan: string;
  source: string | null;
  subscription_status: string | null;
  amount_cents: number;
  interval: string | null;
  next_invoice_at: string | null;
  cancel_at_period_end: boolean;
  courtesy_until: string | null;
  last_payment_at: string | null;
}

export interface FinanceDetail {
  subscriber: FinanceSubscriber;
  subscription: {
    id_masked: string;
    status: string;
    cancel_at_period_end: boolean;
    current_period_end: string;
    created_at: string;
  } | null;
  balances: {
    search_remaining: number;
    search_total: number;
    ia_remaining: number;
    ia_total: number;
  } | null;
  invoices: Array<{
    id: string;
    status: string;
    amount_paid_cents: number;
    amount_due_cents: number;
    currency: string;
    created_at: string;
    due_at: string | null;
    hosted_invoice_url: string | null;
    invoice_pdf: string | null;
  }>;
}

export async function fetchFinanceOverview(): Promise<{ overview: FinanceOverview; subscribers: FinanceSubscriber[] }> {
  const res = await adminFetch("/admin/finance/overview");
  if (!res.ok) throw new Error("Erro ao carregar visão geral financeira");
  return res.json();
}

export async function fetchFinanceSubscriber(userId: string): Promise<FinanceDetail> {
  const res = await adminFetch(\`/admin/finance/subscribers/\${userId}\`);
  if (!res.ok) throw new Error("Erro ao carregar detalhes do assinante");
  return res.json();
}

export async function mutateFinanceSubscription(userId: string, action: "cancel_at_period_end" | "cancel_immediately" | "reactivate" | "resync"): Promise<void> {
  const res = await adminFetch(\`/admin/finance/subscribers/\${userId}/action\`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
  if (!res.ok) {
    const errorBody = await res.text().catch(() => "");
    throw new Error(\`Erro ao executar ação na assinatura. \${errorBody}\`);
  }
}
INNER_EOF
mv temp.ts artifacts/web/src/services/adminApi.ts
