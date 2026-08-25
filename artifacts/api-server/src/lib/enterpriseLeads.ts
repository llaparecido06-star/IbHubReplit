import { z } from "zod";

export const EnterpriseLeadStatus = z.enum(["new", "contacted", "qualified", "converted", "closed"]);

/**
 * The authenticated API route intentionally owns user_id and status. Unknown
 * request fields are stripped, preventing a customer from creating a lead for
 * another account or pre-marking it as converted.
 */
export const CreateEnterpriseLeadBody = z.object({
  fullName: z.string().trim().min(1, "Nome é obrigatório.").max(200),
  company: z.string().trim().min(1, "Empresa é obrigatória.").max(200),
  cnpj: z.string().trim().min(11, "CNPJ inválido.").max(30),
  email: z.string().trim().email("E-mail inválido.").max(254),
  phone: z.string().trim().min(6, "Telefone inválido.").max(40),
  preferredContact: z.enum(["email", "phone", "whatsapp"]),
  seats: z.number().int().min(1, "Informe a quantidade de usuários.").max(100000),
  interestMessage: z.string().trim().min(5, "Conte como deseja usar o ibhub.").max(3000),
});

export const UpdateEnterpriseLeadBody = z.object({
  status: EnterpriseLeadStatus.optional(),
  internalNotes: z.string().trim().max(4000).optional(),
}).refine((body) => body.status !== undefined || body.internalNotes !== undefined, {
  message: "Informe ao menos um campo para atualizar.",
});