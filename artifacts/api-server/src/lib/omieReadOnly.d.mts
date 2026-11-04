export type OmieResource = "companies" | "clients" | "receivables" | "categories" | "accounts";
export interface OmieRecord {
  cobr_sn?: string; bol_sn?: string; pix_sn?: string;
  data_vencimento?: string; data_emissao?: string; id_conta_corrente?: number; codigo_categoria?: string;
  codigo_banco?: string;
  codigo_cliente_omie?: number; codigo_cliente_integracao?: string; cnpj_cpf?: string;
  email?: string; razao_social?: string; cnpj?: string; inativa?: string; inativo?: string;
  nome_fantasia?: string; codigo_lancamento_integracao?: string; codigo_lancamento_omie?: number;
  numero_documento?: string; codigo_cliente_fornecedor?: number; valor_documento?: number;
  status_titulo?: string; codigo?: string; descricao?: string; conta_receita?: string;
  conta_inativa?: string; totalizadora?: string; nao_exibir?: string;
  nCodCC?: number; cCodCCInt?: string; tipo_conta_corrente?: string;
}
export class OmieReadError extends Error { code: string; constructor(code: string); }
export function createOmieReader(options?: {
  key?: string; secret?: string; fetchImpl?: typeof fetch; deadlineMs?: number;
}): (resource: OmieResource) => Promise<OmieRecord[]>;
export function normalizeDocument(value: unknown): string;
export function omiePaymentIntegrationCode(paymentId: string, kind?: "title" | "receipt" | "fee"): string;
export function omieCustomerIntegrationCode(account: string, customerId: string | null | undefined): string | null;
export interface OmieClientMatch {
  status: "matched" | "review" | "unmatched"; reason: string; ids: number[];
}
export function matchOmieClient(customer: {
  account: "new" | "legacy"; customerId: string | null; documents?: string[]; email?: string | null;
}, clients: OmieRecord[]): OmieClientMatch;
export function matchOmiePayment(payment: {
  account: "new" | "legacy"; id: string; paymentIntent?: string | null; invoiceIds?: string[];
  amountCents: number; currency: string; refunded?: boolean; disputed?: boolean;
}, clientMatch: OmieClientMatch, receivables: OmieRecord[]): {
  status: "existing" | "review" | "excluded"; reason: string; candidates?: number; receiptVerified?: false;
};
