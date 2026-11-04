import { describe, expect, it, vi } from "vitest";
import { OMIE_CONFIGURATION, operatorConfirmedOmieCompany, verifiedOmieFeeCategory, planOmieClearingAccount, omieClearingAccountPayload, createOmieClearingGateway } from "../lib/omieFinanceConfig.js";

const account = { nCodCC: 101, cCodCCInt: OMIE_CONFIGURATION.clearingAccount.integrationCode, descricao: "Stripe - ibhub", tipo_conta_corrente: "CV", codigo_banco: "920", inativo: "N" };
describe("Approved Omie financial configuration, without financial activation", () => {
  it("preserves the approved expense, batch review and disabled financial writes", () => {
    expect(OMIE_CONFIGURATION).toMatchObject({ feeCategory: { code: "2.05.04", name: "Tarifas Bancárias" },
      financialImport: { history: "explicit_batch_approval", newSales: "automatic_after_validation" },
      automaticSyncEnabled: false, issueInvoices: false, generateCollections: false });
  });
  it("proposes a dedicated account, never silently reusing Caixinha", () => {
    expect(planOmieClearingAccount([{ ...account, descricao: "Caixinha", cCodCCInt: "", tipo_conta_corrente: "CX" }])).toEqual({ action: "create" });
    expect(planOmieClearingAccount([account])).toEqual({ action: "reuse", id: 101 });
  });
  it.each([
    [account, { ...account, nCodCC: 102 }],
    [{ ...account, inativo: "S" }],
    [{ ...account, inativo: undefined }],
    [{ ...account, tipo_conta_corrente: "CX" }],
    [{ ...account, codigo_banco: "999" }],
    [{ ...account, cCodCCInt: "other_integration" }],
    [{ ...account, nCodCC: -1 }],
  ])("requires review of duplicates, inactive or unproved existing accounts (%#)", (...accounts) => {
    expect(planOmieClearingAccount(accounts).action).toBe("review");
  });
  it("creates only an empty virtual account with collection channels disabled", () => {
    const payload = omieClearingAccountPayload();
    expect(payload).toMatchObject({ tipo_conta_corrente: "CV", codigo_banco: "920", saldo_inicial: 0, cobr_sn: "N", bol_sn: "N", pix_sn: "N" });
    expect(payload.cCodCCInt).toMatch(/^[A-Z0-9]{1,20}$/);
    expect(payload).not.toHaveProperty("codigo_cliente_fornecedor");
  });
  it("requires the exact approved, active, non-totalizing expense category", () => {
    const category = { codigo: "2.05.04", conta_receita: "N", conta_inativa: "N", totalizadora: "N" };
    expect(verifiedOmieFeeCategory([category])).toBe(true);
    for (const overrides of [{ codigo: "2.05.99" }, { conta_receita: "S" }, { conta_receita: undefined }, { conta_inativa: "S" }, { totalizadora: "S" }, { nao_exibir: "S" }])
      expect(verifiedOmieFeeCategory([{ ...category, ...overrides }])).toBe(false);
    expect(verifiedOmieFeeCategory([category, category])).toBe(false);
  });
  it("does not extend the operator confirmation to an unrelated or absent fiscal identity", () => {
    expect(operatorConfirmedOmieCompany({ cnpj: "11222333000181", inativa: "N" })).toBe(false);
    expect(operatorConfirmedOmieCompany({})).toBe(false);
  });
});

describe("Omie dedicated account setup gateway with mocked providers only", () => {
  const credentials = { key: "fixture_key", secret: "fixture_secret" };
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
  it("creates and verifies the empty account using only documented account methods", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ nCodCC: 101, cCodCCInt: account.cCodCCInt, cCodStatus: "0" }))
      .mockResolvedValueOnce(json({ ...account, saldo_inicial: 0, cobr_sn: "N", bol_sn: "N", pix_sn: "N" }));
    const gateway = createOmieClearingGateway({ ...credentials, fetchImpl });
    expect(await gateway.create()).toEqual({ id: 101 });
    expect(await gateway.verify(101)).toEqual({ verified: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls.map(([url, init]) => [url, JSON.parse(init!.body as string).call])).toEqual([
      ["https://app.omie.com.br/api/v1/geral/contacorrente/", "IncluirContaCorrente"],
      ["https://app.omie.com.br/api/v1/geral/contacorrente/", "ConsultarContaCorrente"],
    ]);
  });
  it.each(["network", "invalid_json", "rejected", "unproved"])("never retries or exposes sensitive provider errors on %s", async mode => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => {
      if (mode === "network") throw Error("fixture_secret and private bank data");
      if (mode === "invalid_json") return new Response("private invalid payload");
      if (mode === "rejected") return json({ faultstring: "fixture_secret and private bank data" }, 500);
      return json({ nCodCC: 101, cCodCCInt: "OTHER", cCodStatus: "0" });
    });
    const gateway = createOmieClearingGateway({ ...credentials, fetchImpl });
    await expect(gateway.create()).rejects.toThrow(/creation_(outcome_unknown|not_confirmed)_reconcile_before_retry/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it.each([{ saldo_inicial: 10 }, { bol_sn: "S" }, { pix_sn: "S" }, { cobr_sn: "S" }, { inativo: "S" }])(
    "does not confirm an account with a nonzero balance or unexpected configuration (%#)", async overrides => {
      const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(json({ ...account, saldo_inicial: 0, cobr_sn: "N", bol_sn: "N", pix_sn: "N", ...overrides }));
      await expect(createOmieClearingGateway({ ...credentials, fetchImpl }).verify(101)).rejects.toThrow("created_account_requires_verification");
    },
  );
  it("does not call the provider with an invalid account identifier", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createOmieClearingGateway({ ...credentials, fetchImpl }).verify(0)).rejects.toThrow("account_identifier_invalid");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
