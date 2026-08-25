const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)
  ?? `${window.location.origin.replace(/:\d+$/, "")}/api`;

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

export async function submitEnterpriseInterest(
  token: string,
  input: EnterpriseInterestInput,
): Promise<{ alreadySubmitted: boolean }> {
  const response = await fetch(`${API_BASE}/enterprise-leads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const data = await response.json() as { alreadySubmitted?: boolean; error?: string };
  if (!response.ok) throw new Error(data.error ?? "Não foi possível enviar seu interesse.");
  return { alreadySubmitted: !!data.alreadySubmitted };
}