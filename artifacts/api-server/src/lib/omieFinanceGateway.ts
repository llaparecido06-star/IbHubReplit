import { OMIE_CONFIGURATION } from "./omieFinanceConfig.js";
import { omiePaymentIntegrationCode } from "./omieReadOnly.mjs";
import { BatchError, type BatchItem } from "./omieBatchModel.js";
import type { OmiePreviewResult } from "./omiePreviewTypes.js";

type Obj = Record<string, any>;
const object = (v: unknown): v is Obj => Boolean(v && typeof v === "object" && !Array.isArray(v));
const positiveId = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const cents = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : NaN;
export const financialDate = (iso: string) => new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
}).format(new Date(iso));
export interface FinancialTitle { id: number; closed: boolean }
export interface FinanceGateway {
  findTitle(item: BatchItem): Promise<FinancialTitle | null>;
  createTitle(item: BatchItem): Promise<number>;
  findReceipt(title: FinancialTitle, item: BatchItem): Promise<number | null>;
  createReceipt(titleId: number, item: BatchItem): Promise<number>;
  findFee(item: BatchItem): Promise<number | null>;
  createFee(item: BatchItem): Promise<number>;
}
// No arbitrary method/URL, upsert, deletion, collection, invoice, transfer or payout.
export function createFinanceGateway(current: Pick<OmiePreviewResult, "financialContext" | "rows">, options: {
  fetchImpl?: typeof fetch; key?: string; secret?: string; cashEntries?: Obj[];
} = {}): FinanceGateway {
  const ctx = current.financialContext!;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const key = options.key ?? process.env.OMIE_APP_KEY, secret = options.secret ?? process.env.OMIE_APP_SECRET;
  async function call(path: "contareceber" | "mf" | "contacorrentelancamentos", method: string, param: Obj): Promise<Obj> {
    if (!key || !secret) throw new BatchError("credentials_missing");
    try {
      const r = await fetchImpl(`https://app.omie.com.br/api/v1/financas/${path}/`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ call: method, app_key: key, app_secret: secret, param: [param] }),
      });
      const body: unknown = await r.json();
      if (!r.ok || !object(body) || body.faultcode || body.faultstring) throw Error("provider_not_confirmed");
      return body;
    } catch { throw new BatchError("provider_result_not_confirmed"); }
  }
  async function list(path: "mf" | "contacorrentelancamentos", method: string, rowsKey: string, filters: Obj = {}) {
    const rows: Obj[] = []; let total: number | undefined, pages: number | undefined;
    for (let nPagina = 1; nPagina <= 200; nPagina++) {
      const b = await call(path, method, { nPagina, nRegPorPagina: 50, ...filters });
      if (!Number.isSafeInteger(b.nTotRegistros) || b.nTotRegistros < 0
        || !Number.isSafeInteger(b.nTotPaginas) || b.nTotPaginas < 0 || b.nPagina !== nPagina
        || b.nTotRegistros > 0 && b.nTotPaginas < 1
        || !Array.isArray(b[rowsKey]) || !b[rowsKey].every(object)) throw new BatchError("pagination_invalid");
      total ??= b.nTotRegistros; pages ??= b.nTotPaginas;
      if (total !== b.nTotRegistros || pages !== b.nTotPaginas) throw new BatchError("source_changed_during_read");
      rows.push(...b[rowsKey]);
      if (rows.length > total! || rows.length > 10000) throw new BatchError("pagination_invalid");
      if (nPagina >= Math.max(1, pages!)) {
        if (rows.length !== total) throw new BatchError("pagination_incomplete");
        return rows;
      }
      if (!b[rowsKey].length) throw new BatchError("pagination_incomplete");
    }
    throw new BatchError("pagination_limit");
  }
  let cash: Obj[] | undefined = options.cashEntries;
  const expectedFee = (b: Obj, item: BatchItem) => positiveId(b.nCodLanc)
    && b.cCodIntLanc === omiePaymentIntegrationCode(item.payment.paymentId, "fee")
    && b.cabecalho?.nCodCC === ctx.clearingAccountId
    && Math.abs(cents(b.cabecalho?.nValorLanc)) === item.payment.feeCents
    && b.cabecalho?.dDtLanc === financialDate(item.payment.paidAt)
    && b.detalhes?.cCodCateg === OMIE_CONFIGURATION.feeCategory.code
    && b.diversos?.cNatureza === "P" && !b.transferencia?.nCodCCDestino;
  return {
    async findTitle(item) {
      const row = current.rows.find(r => r.paymentId === item.payment.paymentId)!;
      const id = item.action === "link" ? item.omieTitleId : row.existingOmieTitleId ?? item.checkpoint.titleId;
      if (!id) return null; // Absence established by the complete preflight, never by a swallowed query error.
      const b = await call("contareceber", "ConsultarContaReceber", { codigo_lancamento_omie: id });
      const ref = b.codigo_lancamento_integracao;
      if (b.codigo_lancamento_omie !== id || b.codigo_cliente_fornecedor !== item.payment.omieClientId
        || cents(b.valor_documento) !== item.payment.amountCents || b.id_conta_corrente !== ctx.clearingAccountId
        || b.codigo_categoria !== OMIE_CONFIGURATION.revenueCategory.code
        || b.boleto?.cGerado === "S"
        || !["EMABERTO", "VENCEHOJE", "AVENCER", "ATRASADO", "RECEBIDO", "LIQUIDADO"].includes(b.status_titulo)
        || item.action === "create" && ref !== omiePaymentIntegrationCode(item.payment.paymentId))
        throw new BatchError("title_reconciliation_conflict");
      return { id, closed: ["RECEBIDO", "LIQUIDADO"].includes(b.status_titulo) };
    },
    async createTitle(item) {
      const p = item.payment, ref = omiePaymentIntegrationCode(p.paymentId);
      const date = financialDate(p.paidAt);
      const b = await call("contareceber", "IncluirContaReceber", {
        codigo_lancamento_integracao: ref, codigo_cliente_fornecedor: p.omieClientId,
        data_vencimento: date, data_emissao: date, data_previsao: date,
        valor_documento: p.amountCents / 100, codigo_categoria: OMIE_CONFIGURATION.revenueCategory.code,
        id_conta_corrente: ctx.clearingAccountId, baixar_documento: "N", conciliar_documento: "N",
        observacao: `ibhub Stripe novo ${p.paymentId}; receita histórica. Sem emissão fiscal ou cobrança.`,
      });
      if (String(b.codigo_status) !== "0" || !positiveId(b.codigo_lancamento_omie)
        || b.codigo_lancamento_integracao !== ref) throw new BatchError("title_outcome_unknown");
      return b.codigo_lancamento_omie;
    },
    async findReceipt(title, item) {
      const rows = await list("mf", "ListarMovimentos", "movimentos", { nCodTitulo: title.id, cTpLancamento: "BXCR" });
      if (!rows.length) return null;
      if (rows.length !== 1) throw new BatchError("receipt_reconciliation_conflict");
      const d = rows[0]!.detalhes;
      if (!d || d.nCodTitulo !== title.id || !positiveId(d.nCodBaixa) || d.nCodCC !== ctx.clearingAccountId
        || d.cNatureza !== "R" || cents(d.nValorMovCC) !== item.payment.amountCents
        || d.dDtPagamento !== financialDate(item.payment.paidAt)
        || Number(d.nDesconto ?? 0) !== 0 || Number(d.nJuros ?? 0) !== 0 || Number(d.nMulta ?? 0) !== 0)
        throw new BatchError("receipt_reconciliation_conflict");
      return d.nCodBaixa;
    },
    async createReceipt(titleId, item) {
      const p = item.payment, ref = omiePaymentIntegrationCode(p.paymentId, "receipt");
      const b = await call("contareceber", "LancarRecebimento", {
        codigo_lancamento: titleId, codigo_baixa_integracao: ref, codigo_conta_corrente: ctx.clearingAccountId,
        valor: p.amountCents / 100, data: financialDate(p.paidAt), conciliar_documento: "N",
        observacao: "Recebimento histórico no saldo virtual Stripe; não representa repasse bancário.",
      });
      if (String(b.codigo_status) !== "0" || b.codigo_lancamento !== titleId || !positiveId(b.codigo_baixa)
        || b.codigo_baixa_integracao !== ref || b.liquidado !== "S" || cents(b.valor_baixado) !== p.amountCents)
        throw new BatchError("receipt_outcome_unknown");
      return b.codigo_baixa;
    },
    async findFee(item) {
      cash ??= await list("contacorrentelancamentos", "ListarLancCC", "listaLancamentos");
      const ref = omiePaymentIntegrationCode(item.payment.paymentId, "fee");
      const exact = cash.filter(r => r.cCodIntLanc === ref);
      if (exact.length > 1) throw new BatchError("duplicate_fee_reference");
      if (exact.length) {
        const b = await call("contacorrentelancamentos", "ConsultaLancCC", { cCodIntLanc: ref });
        if (!expectedFee(b, item)) throw new BatchError("fee_reconciliation_conflict");
        return b.nCodLanc;
      }
      if (cash.some(b => b.cabecalho?.nCodCC === ctx.clearingAccountId
        && Math.abs(cents(b.cabecalho?.nValorLanc)) === item.payment.feeCents
        && b.cabecalho?.dDtLanc === financialDate(item.payment.paidAt)
        && b.detalhes?.cCodCateg === OMIE_CONFIGURATION.feeCategory.code
        && !b.cCodIntLanc))
        throw new BatchError("manual_fee_entry_requires_review");
      return null;
    },
    async createFee(item) {
      const p = item.payment, ref = omiePaymentIntegrationCode(p.paymentId, "fee");
      const b = await call("contacorrentelancamentos", "IncluirLancCC", {
        cCodIntLanc: ref,
        cabecalho: { nCodCC: ctx.clearingAccountId, dDtLanc: financialDate(p.paidAt), nValorLanc: p.feeCents! / 100 },
        detalhes: { cCodCateg: OMIE_CONFIGURATION.feeCategory.code, cTipo: "99999", cObs: `Taxa Stripe ${p.paymentId}` },
      });
      if (String(b.cCodStatus) !== "0" || !positiveId(b.nCodLanc) || b.cCodIntLanc !== ref)
        throw new BatchError("fee_outcome_unknown");
      const verified = await call("contacorrentelancamentos", "ConsultaLancCC", { cCodIntLanc: ref });
      if (!expectedFee(verified, item) || verified.nCodLanc !== b.nCodLanc) throw new BatchError("fee_outcome_unknown");
      cash?.push(verified);
      return b.nCodLanc;
    },
  };
}
