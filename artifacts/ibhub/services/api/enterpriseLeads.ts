import { API_URL, getSessionSafe, guardedFetch } from "./_shared";

export type PreferredEnterpriseContact = "email" | "phone" | "whatsapp";

export interface EnterpriseInterestInput {
  fullName: string;
  company: string;
  cnpj: string;
  email: string;
  phone: string;
  preferredContact: PreferredEnterpriseContact;
  seats: number;
  interestMessage: string;
}

export async function submitEnterpriseInterest(input: EnterpriseInterestInput): Promise<{ alreadySubmitted: boolean }> {
  const { data: { session } } = await getSessionSafe();
  if (!session?.access_token) throw new Error("Sua sessão expirou. Entre novamente para enviar seu interesse.");

  const response = await guardedFetch(`${API_URL}/enterprise-leads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(input),
  });
  const data = await response.json() as { alreadySubmitted?: boolean; error?: string };
  if (!response.ok) throw new Error(data.error ?? "Não foi possível enviar seu interesse.");
  return { alreadySubmitted: !!data.alreadySubmitted };
}