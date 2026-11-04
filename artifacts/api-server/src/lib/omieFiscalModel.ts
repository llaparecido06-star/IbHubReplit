import { createHash } from "node:crypto";
import { BatchError, type BatchItem } from "./omieBatchModel.js";
import { financialDate } from "./omieFinanceGateway.js";

export const OMIE_FISCAL_JOB = "omieFiscalPreparation";
// Responsible operator confirmed this existing accountant-approved registration.
// Never infer a fiscal rate or mutate the service registration.
export const OMIE_FISCAL_SERVICE = { id: 11933757599, lc116: "2.01", municipal: "020101",
  taxation: "01", nbs: "117039900" } as const;
export const fiscalReference = (merchant: string, company: string, payment: string) =>
  `IBOS${createHash("sha256").update(`${merchant}:${company}:${payment}`).digest("hex").slice(0,48)}`;
export interface FiscalRecord {
  id: string; batch_id: string; merchant_id: string; company_fingerprint: string; payment_id: string;
  status: "queued" | "processing" | "review" | "prepared"; attempted: boolean; order_id: number | null;
  code: string | null; created_at: string; updated_at: string;
}
export function verifyFiscalService(service: any) {
  const h = service?.cabecalho, t = service?.impostos;
  if (service?.intListar?.nCodServ !== OMIE_FISCAL_SERVICE.id || service.info?.inativo === "S"
    || h?.cCodLC116 !== OMIE_FISCAL_SERVICE.lc116 || h?.cCodServMun !== OMIE_FISCAL_SERVICE.municipal
    || h?.cIdTrib !== OMIE_FISCAL_SERVICE.taxation || h?.nIdNBS !== OMIE_FISCAL_SERVICE.nbs
    || h?.cCodCateg !== "1.01.02" || !t)
    throw new BatchError("fiscal_service_changed");
  // Pin all configured rates and withholdings from the approved registration.
  const rates = ["nAliqISS","nAliqCOFINS","nAliqCSLL","nAliqINSS","nAliqIR","nAliqPIS",
    "nAliqCbs","nAliqIbsMun","nAliqIbsUf","nAliqApuCOFINS","nAliqApuPIS",
    "nPercReducaoCbs","nPercReducaoIbsMun","nPercReducaoIbsUf","nRedBaseCOFINS","nRedBaseINSS","nRedBasePIS"];
  const flags = ["cRetCOFINS","cRetCSLL","cRetINSS","cRetIR","cRetISS","cRetPIS"];
  if (rates.some(k => t[k] !== 0) || flags.some(k => t[k] !== "N") || t.lDeduzISS !== false
    || ["cClassTrib","cCstCOFINS","cCstIbsCbs","cCstPIS","cIndOper"].some(k => t[k] !== ""))
    throw new BatchError("fiscal_service_changed");
}
export function fiscalPayload(item: BatchItem, reference: string, clearingAccount: number) {
  const p = item.payment;
  if (p.country !== "BR" || p.document.status !== "historical" || p.clientMatch.status !== "matched"
    || !Number.isSafeInteger(p.omieClientId) || !p.omieClientId || p.purchaseType === "unknown"
    || !Number.isSafeInteger(p.amountCents) || p.amountCents <= 0 || p.currency !== "brl")
    throw new BatchError("fiscal_customer_requires_review");
  const period = p.purchaseType === "credit_pack" ? "pacote de créditos"
    : p.billingInterval === "year" || p.purchaseType === "annual_onetime" ? "anual integral" : "mensal";
  return {
    Cabecalho: { cCodIntOS: reference, cCodParc: "000", cEtapa: "10",
      dDtPrevisao: financialDate(p.paidAt), nCodCli: p.omieClientId },
    Email: { cEnvBoleto: "N", cEnvPix: "N", cEnvLink: "N", cEnvRecibo: "N", cEnvViaUnica: "N" },
    InformacoesAdicionais: { cCodCateg: "1.01.02", nCodCC: clearingAccount },
    Observacoes: { cObsOS: `${reference}. Pagamento confirmado no Stripe. Financeiro registrado separadamente. Aguardando revisão e emissão manual no Omie.` },
    ServicosPrestados: [{ nCodServico: OMIE_FISCAL_SERVICE.id, nQtde: 1, nValUnit: p.amountCents / 100,
      cDescServ: `ibhub ${p.planCode ?? ""} - ${period}`, cNaoGerarFinanceiro: "S" }],
  };
}
export function verifyFiscalOrder(order: any, payload: ReturnType<typeof fiscalPayload>): number {
  const h = order?.Cabecalho, s = order?.ServicosPrestados;
  if (!Number.isSafeInteger(h?.nCodOS) || h.nCodOS <= 0 || h.cCodIntOS !== payload.Cabecalho.cCodIntOS
    || h.nCodCli !== payload.Cabecalho.nCodCli || h.nCodCtr
    || Math.round(h.nValorTotal * 100) !== Math.round(payload.ServicosPrestados[0]!.nValUnit * 100)
    || h.cEtapa !== "10" || order.InfoCadastro?.cFaturada !== "N" || order.InfoCadastro?.cCancelada !== "N"
    || !Array.isArray(s) || s.length !== 1 || s[0].nCodServico !== OMIE_FISCAL_SERVICE.id
    || s[0].cNaoGerarFinanceiro !== "S" || s[0].nQtde !== 1
    || Math.round(s[0].nValUnit * 100) !== Math.round(payload.ServicosPrestados[0]!.nValUnit * 100)
    || s[0].cCodServLC116 !== OMIE_FISCAL_SERVICE.lc116 || s[0].cCodServMun !== OMIE_FISCAL_SERVICE.municipal
    || s[0].cRetemISS !== "N" || s[0].cTribServ !== OMIE_FISCAL_SERVICE.taxation || s[0].impostos?.nAliqISS !== 0
    || order.InformacoesAdicionais?.nCodCC !== payload.InformacoesAdicionais.nCodCC
    || (order.Parcelas ?? []).length !== 0)
    throw new BatchError("fiscal_order_requires_review");
  for (const k of Object.keys(payload.Email)) if (order.Email?.[k] !== "N")
    throw new BatchError("fiscal_order_requires_review");
  return h.nCodOS;
}
