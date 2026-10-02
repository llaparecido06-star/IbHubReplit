import { z } from "zod";

export const crmExportFiltersSchema = z.object({
  search: z.string().trim().max(200).default(""),
  plan: z.string().trim().max(100).default(""),
  account: z.enum(["", "admin", "regular"]).default(""),
  status: z.enum(["", "active", "banned", "shadowbanned"]).default(""),
  period: z.enum(["", "7", "30", "90"]).default(""),
}).strict();

type Filters = z.infer<typeof crmExportFiltersSchema>;
export interface CrmExportContact {
  id: string;
  full_name: string | null;
  username: string | null;
  email: string | null;
  created_at: string | null;
  phone: string | null;
  areas_of_expertise: string[] | null;
  plan: string | null;
  plan_id: string | null;
  company: string | null;
  position: string | null;
  country: string | null;
  lang: string | null;
  is_admin: boolean;
  is_banned: boolean;
  is_shadowbanned: boolean;
  courtesy_until: string | null;
}

type ExportRpc = (args: Record<string, unknown>) => Promise<{
  data: CrmExportContact[] | null;
  error: unknown;
}>;

/** Keyset pagination exports the whole matching set, not the CRM display cap. */
export async function loadCrmExportContacts(rpc: ExportRpc, filters: Filters): Promise<CrmExportContact[]> {
  const rows: CrmExportContact[] = [];
  const seen = new Set<string>();
  let cursor: CrmExportContact | undefined;
  for (;;) {
    const { data, error } = await rpc({
      p_search: filters.search || null,
      p_plan: filters.plan || null,
      p_account: filters.account || null,
      p_status: filters.status || null,
      p_period_days: filters.period ? Number(filters.period) : null,
      p_cursor_created_at: cursor?.created_at ?? null,
      p_cursor_id: cursor?.id ?? null,
      p_limit: 500,
    });
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Resposta inválida da exportação de contatos.");
    for (const contact of data) {
      if (!contact.id || seen.has(contact.id)) throw new Error("Paginação inválida da exportação de contatos.");
      seen.add(contact.id);
      rows.push(contact);
    }
    if (data.length < 500) return rows;
    cursor = data.at(-1);
  }
}

/** Quoting alone does not stop spreadsheet formula injection. */
export function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[\s]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
function dateCell(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Data inválida no cadastro.");
  return dateFormat.format(date);
}

export function contactsCsv(contacts: CrmExportContact[]): string {
  const header = [
    "Nome", "E-mail", "Data de cadastro (Brasília)", "Preferências / áreas de atuação",
    "Telefone", "Plano", "Empresa", "Cargo", "País", "Idioma",
    "Nome de usuário", "Tipo de conta", "Situação", "Cortesia até (Brasília)", "ID do usuário",
  ];
  const lines = [header.map(csvCell).join(";")];
  for (const contact of contacts) {
    lines.push([
      contact.full_name, contact.email, dateCell(contact.created_at),
      contact.areas_of_expertise?.join(" | "), contact.phone, contact.plan,
      contact.company, contact.position, contact.country, contact.lang, contact.username,
      contact.is_admin ? "Administrador" : "Usuário",
      contact.is_banned ? "Banido" : contact.is_shadowbanned ? "Shadowban" : "Ativo",
      dateCell(contact.courtesy_until), contact.id,
    ].map(csvCell).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}