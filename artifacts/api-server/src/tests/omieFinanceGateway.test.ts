import { describe, it, expect, vi } from "vitest";
import { createFinanceGateway, financialDate } from "../lib/omieFinanceGateway.js";
import { omiePaymentIntegrationCode } from "../lib/omieReadOnly.mjs";
import { batchFixture, previewFixture } from "./omieBatchFixtures.js";
const response = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
function setup(handler: (method: string, param: any) => unknown) {
  const calls: { path: string; method: string; param: any }[] = [];
  const fetchImpl = vi.fn(async (url: any, init: any) => {
    const b = JSON.parse(init.body); calls.push({ path: String(url), method: b.call, param: b.param[0] });
    return response(await handler(b.call, b.param[0]));
  }) as unknown as typeof fetch;
  return { gateway: createFinanceGateway(previewFixture(), { fetchImpl, key: "fixtureKey", secret: "fixtureSecret" }), calls };
}
describe("Omie financial API contracts with offline fixtures", () => {
  it("dates use BRT, not UTC, at midnight boundaries", () => {
    expect(financialDate("2026-10-29T01:00:00Z")).toBe("28/10/2026");
  });
  it("title inclusion is gross, single and uncollected, without invoice/transfer", async () => {
    const i = batchFixture().plan.items[0]!;
    const h = setup((_m, p) => ({ codigo_status: "0", codigo_lancamento_omie: 10, codigo_lancamento_integracao: p.codigo_lancamento_integracao }));
    expect(await h.gateway.createTitle(i)).toBe(10);
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]).toMatchObject({ method: "IncluirContaReceber", param: {
      valor_documento: 100, id_conta_corrente: 991, codigo_cliente_fornecedor: 900,
      codigo_categoria: "1.01.02", baixar_documento: "N", conciliar_documento: "N",
    } });
    const body = h.calls[0]!.param;
    for (const forbidden of ["boleto", "recebimento", "repeticao", "chave_nfe", "nCodOS", "transferencia"])
      expect(body).not.toHaveProperty(forbidden);
  });
  it("receipt uses the virtual Stripe wallet and deterministic 20-char reference", async () => {
    const i = batchFixture().plan.items[0]!;
    const h = setup((_m, p) => ({ codigo_status: "0", codigo_lancamento: p.codigo_lancamento, codigo_baixa: 20,
      codigo_baixa_integracao: p.codigo_baixa_integracao, liquidado: "S", valor_baixado: 100 }));
    expect(await h.gateway.createReceipt(10, i)).toBe(20);
    expect(h.calls[0]).toMatchObject({ method: "LancarRecebimento", param: {
      codigo_lancamento: 10, valor: 100, codigo_conta_corrente: 991, conciliar_documento: "N" } });
    expect(h.calls[0]!.param.codigo_baixa_integracao).toMatch(/^[A-Z0-9]{20}$/);
  });
  it("fee is a separate verified expense, not a customer discount or bank payout", async () => {
    const i = batchFixture().plan.items[0]!, ref = omiePaymentIntegrationCode(i.payment.paymentId, "fee");
    const h = setup((m, p) => m === "IncluirLancCC" ? { cCodStatus: "0", nCodLanc: 30, cCodIntLanc: p.cCodIntLanc }
      : { nCodLanc: 30, cCodIntLanc: ref, cabecalho: { nCodCC: 991, dDtLanc: "28/10/2026", nValorLanc: 3 },
        detalhes: { cCodCateg: "2.05.04" }, diversos: { cNatureza: "P" } });
    expect(await h.gateway.createFee(i)).toBe(30);
    expect(h.calls.map(c => c.method)).toEqual(["IncluirLancCC", "ConsultaLancCC"]);
    expect(h.calls[0]!.param).toMatchObject({ cabecalho: { nCodCC: 991, nValorLanc: 3 }, detalhes: { cCodCateg: "2.05.04" } });
    expect(h.calls[0]!.param.detalhes).not.toHaveProperty("nCodCliente"); // Do not invent Stripe as the paying customer's supplier.
    expect(h.calls[0]!.param).not.toHaveProperty("transferencia");
  });
  it("a fee response whose verified nature is revenue remains uncertain, never success", async () => {
    const i = batchFixture().plan.items[0]!, ref = omiePaymentIntegrationCode(i.payment.paymentId, "fee");
    const h = setup(m => m === "IncluirLancCC" ? { cCodStatus: "0", nCodLanc: 30, cCodIntLanc: ref }
      : { nCodLanc: 30, cCodIntLanc: ref, cabecalho: { nCodCC: 991, dDtLanc: "28/10/2026", nValorLanc: 3 },
        detalhes: { cCodCateg: "2.05.04" }, diversos: { cNatureza: "R" } });
    await expect(h.gateway.createFee(i)).rejects.toThrow("fee_outcome_unknown");
  });
  it("paginated receipt reconciliation requires complete, exact evidence", async () => {
    const i = batchFixture().plan.items[0]!;
    const h = setup(() => ({ nPagina: 1, nTotPaginas: 1, nTotRegistros: 1, movimentos: [{
      detalhes: { nCodTitulo: 10, nCodBaixa: 20, nCodCC: 991, cNatureza: "R", nValorMovCC: 100, dDtPagamento: "28/10/2026" },
    }] }));
    expect(await h.gateway.findReceipt({ id: 10, closed: true }, i)).toBe(20);
    expect(h.calls[0]!.param.cTpLancamento).toBe("BXCR");
    expect(h.calls.every(c => c.method === "ListarMovimentos")).toBe(true);
  });
  it.each(["wrong_wallet", "wrong_amount", "wrong_day", "partial_pages", "discount"])("rejects receipt %s", scenario => {
    const i = batchFixture().plan.items[0]!;
    const d = { nCodTitulo: 10, nCodBaixa: 20, nCodCC: 991, cNatureza: "R", nValorMovCC: 100, dDtPagamento: "28/10/2026", nDesconto: 0 };
    if (scenario === "wrong_wallet") d.nCodCC = 999;
    if (scenario === "wrong_amount") d.nValorMovCC = 97;
    if (scenario === "wrong_day") d.dDtPagamento = "29/10/2026";
    if (scenario === "discount") d.nDesconto = 3;
    const h = setup(() => ({ nPagina: 1, nTotPaginas: 1, nTotRegistros: scenario === "partial_pages" ? 2 : 1, movimentos: [{ detalhes: d }] }));
    return expect(h.gateway.findReceipt({ id: 10, closed: true }, i)).rejects.toThrow();
  });
  it("unreferenced matching manual fee blocks automatic expense creation", async () => {
    const i = batchFixture().plan.items[0]!;
    const h = setup(() => ({ nPagina: 1, nTotPaginas: 1, nTotRegistros: 1, listaLancamentos: [{
      nCodLanc: 31, cabecalho: { nCodCC: 991, nValorLanc: 3, dDtLanc: "28/10/2026" }, detalhes: { cCodCateg: "2.05.04" },
    }] }));
    await expect(h.gateway.findFee(i)).rejects.toThrow("manual_fee_entry_requires_review");
    expect(h.calls).toHaveLength(1);
  });
  it("provider errors never leak credentials, raw content or imply absence", async () => {
    const h = setup(() => ({ faultcode: "PRIVATE", faultstring: "fixtureSecret Customer data" }));
    await expect(h.gateway.createTitle(batchFixture().plan.items[0]!)).rejects.toThrow("provider_result_not_confirmed");
    expect(h.calls).toHaveLength(1);
  });
});
