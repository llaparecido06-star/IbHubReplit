import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { config } from "../lib/config.js";
import { logger } from "../lib/logger.js";
import { providerTimeoutSignal } from "../lib/providerTimeouts.js";

function getSupabaseAdmin() {
  return createClient(config.EXPO_PUBLIC_SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  }, "background");
}

export interface BrevoSyncResult {
  synced:    number;
  listId:    number;
  processId: string | null;
}

/**
 * Syncs all real users to Brevo list (default: list 22).
 * Throws on any source-read or API failure so the caller (cron or HTTP route)
 * can log/alert properly — never returns after a partial read.
 */
export async function brevoSyncJob(): Promise<BrevoSyncResult> {
  const brevoApiKey = process.env.BREVO_API_KEY;
  const listId = parseInt(process.env.BREVO_LIST_ID ?? "22", 10);

  if (!brevoApiKey) {
    throw new Error("BREVO_API_KEY not set");
  }

  const supabaseAdmin = getSupabaseAdmin();

  // 1. Fetch all auth users (paginated) — throw on any page error
  const allAuthUsers: any[] = [];
  let page = 1;
  while (true) {
    const { data: authPage, error: authErr } = await supabaseAdmin.auth.admin.listUsers({
      perPage: 1000,
      page,
    });
    if (authErr) {
      throw new Error(`Failed to list auth users (page ${page}): ${authErr.message}`);
    }
    if (!authPage?.users?.length) break;
    allAuthUsers.push(...authPage.users);
    if (authPage.users.length < 1000) break;
    page++;
  }

  // 2. Fetch all profiles — throw on query error
  const { data: profiles, error: profilesErr } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, username, plan, stripe_subscription_status, stripe_current_period_end, created_at")
    .not("full_name", "like", "[Campanha]%");

  if (profilesErr) {
    throw new Error(`Failed to fetch profiles: ${profilesErr.message}`);
  }

  const profileMap = new Map(((profiles ?? []) as any[]).map((p: any) => [p.id, p]));

  // 3. Build contact list — exclude internal / campaign emails
  const jsonBody = allAuthUsers
    .filter(u =>
      u.email &&
      !u.email.endsWith("@ibhub.internal") &&
      !u.email.includes("campanha")
    )
    .map(u => {
      const p: any = profileMap.get(u.id);
      const isPlanActive = ["active", "trialing"].includes(p?.stripe_subscription_status ?? "");
      const hadPaidPlan  = p?.stripe_subscription_status != null;
      return {
        email: u.email as string,
        attributes: {
          FIRSTNAME:         p?.full_name ?? (u.email as string).split("@")[0] ?? "",
          USERNAME:          p?.username ?? "",
          PLANO_ATUAL:       p?.plan ?? "gratuito",
          PLANO_ATIVO:       isPlanActive ? "Sim" : "Não",
          TEVE_PLANO_PAGO:   hadPaidPlan  ? "Sim" : "Não",
          STATUS_ASSINATURA: p?.stripe_subscription_status ?? "sem_assinatura",
          DATA_VENCIMENTO:   p?.stripe_current_period_end
            ? new Date(p.stripe_current_period_end as string).toISOString().split("T")[0]
            : "",
          DATA_CADASTRO:     p?.created_at
            ? new Date(p.created_at as string).toISOString().split("T")[0]
            : new Date((u.created_at as string) ?? Date.now()).toISOString().split("T")[0],
        },
      };
    });

  // 4. Call Brevo bulk import
  const brevoRes = await fetch("https://api.brevo.com/v3/contacts/import", {
    method: "POST",
    headers: {
      "api-key":      brevoApiKey,
      "Content-Type": "application/json",
      "Accept":       "application/json",
    },
    body: JSON.stringify({
      listIds:       [listId],
      updateEnabled: true,
      jsonBody,
    }),
    signal: providerTimeoutSignal("brevoBulk"),
  });

  if (!brevoRes.ok) {
    const errText = await brevoRes.text();
    throw new Error(`Brevo API error (${brevoRes.status}): ${errText}`);
  }

  const brevoData = await brevoRes.json() as any;
  const result: BrevoSyncResult = {
    synced:    jsonBody.length,
    listId,
    processId: brevoData?.processId ?? null,
  };

  logger.info(result, "brevoSyncJob completed");
  return result;
}
