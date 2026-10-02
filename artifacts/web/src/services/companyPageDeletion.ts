import { supabase } from "@/lib/supabase";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)
  ?.replace(/\/$/, "") ?? "/api";

export type CompanyPageDeletionAccess = "owner" | "admin";

export async function deleteCompanyPage(
  id: string,
  confirmationName: string,
  access: CompanyPageDeletionAccess,
): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Your session has expired. Sign in again and retry.");
  }

  const endpoint = access === "admin"
    ? `/admin/crm/companies/${encodeURIComponent(id)}`
    : `/company-pages/${encodeURIComponent(id)}`;
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ confirmation_name: confirmationName }),
  });

  if (response.status === 204) return;

  let message = `Unable to delete the company page (${response.status}).`;
  try {
    const payload = await response.json() as { error?: unknown };
    if (typeof payload.error === "string" && payload.error.trim()) message = payload.error;
  } catch {
    // Preserve an explicit status message when the server response isn't JSON.
  }
  throw new Error(message);
}