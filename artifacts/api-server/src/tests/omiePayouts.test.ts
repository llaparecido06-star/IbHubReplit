import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { assessPayout, matchPayoutTransfer, payoutFingerprint } from "../lib/omiePayoutModel.js";
import { makePayoutBuilder } from "../lib/omiePayouts.js";
import { createPayoutCashReader } from "../lib/omiePayoutGateway.js";
import { createPayoutReadCache } from "../lib/omiePayoutReadCache.js";
import { NEW_STRIPE_ACCOUNT_ID } from "../lib/stripeAccounts.js";
import { batchFixture } from "./omieBatchFixtures.js";
import { payoutFixture, cashFixture, readyPayout } from "./omiePayoutFixtures.js";

describe("Payout evidence — synthetic fixtures only", () => {
  it("groups multiple sales without treating either sale net as a bank deposit", () => {
    const s = readyPayout();
    expect(s.reasons).toEqual([]);
    expect([s.grossCents,s.feeCents,s.virtualNetCents,s.amountCents,s.bankCreditCents]).toEqual([20000,600,19400,19400,19400]);
    expect(s.transfer).toMatchObject({debitId:71,creditId:72,groupId:70});
  });
  it("sale net, date and amount alone never prove a deposit", () => {
    const s = payoutFixture();
    s.transfer = matchPayoutTransfer(s,[]); assessPayout(s);
    expect(s.virtualNetCents).toBe(19400); expect(s.bankCreditCents).toBeNull();
    expect(s.reasons).toContain("bank_credit_not_proven");
  });
  it.each(["failed","canceled","pending","in_transit"])("retains %s payouts for review", status => {
    const s = readyPayout(); s.payoutStatus=status; assessPayout(s);
    expect(s.reasons).toContain("payout_not_paid");
  });
  it.each(["refund","adjustment","payout_failure","reserve_transaction","stripe_fee"])("separates %s without another revenue write", type => {
    const s = payoutFixture(); s.components.push({id:"txn_adjust",sourceId:"re_fixture",type,currency:"brl",grossCents:-100,feeCents:0,netCents:-100,linked:false});
    assessPayout(s);
    expect(s.adjustmentCents).toBe(-100); expect(s.grossCents).toBe(20000);
    expect(s.reasons).toContain("adjustment_requires_review"); expect(s.reasons).toContain("payout_composition_mismatch");
  });
  it("rejects repeated transactions and repeated charges", () => {
    const s = readyPayout(); s.components.push(s.components[0]!); assessPayout(s);
    expect(s.reasons).toContain("duplicate_balance_transaction"); expect(s.reasons).toContain("duplicate_charge");
  });
  it("missing financial links or foreign currencies cannot be approved", () => {
    const s=readyPayout(); s.components[0]!.linked=false; s.components[1]!.currency="usd";
    expect(assessPayout(s).reasons).toContain("financial_link_not_proven");
    expect(s.reasons).toContain("component_amount_or_currency_invalid");
  });
  it("rejects partial, wrong bank, un-reconciled, duplicated and lone OFX credits", () => {
    const variants = [cashFixture().slice(0,1),cashFixture(),cashFixture(),cashFixture(),cashFixture(),cashFixture()];
    variants[1]![1]!.cabecalho!.nValorLanc=193;
    variants[2]![1]!.cabecalho!.nCodCC=993;
    delete variants[3]![1]!.diversos!.dDtConc;
    variants[4]!.push({...variants[4]![1]!,nCodLanc:73});
    variants[5]![1]!.diversos!.cOrigem="OFXR";
    for (const cash of variants) expect(matchPayoutTransfer(payoutFixture(),cash)).toBeNull();
  });
  it("requires a reference and unique group, not substring/amount guesses", () => {
    const a=cashFixture(); delete a[0]!.cCodIntLanc; a[0]!.detalhes!.cObs="Repasse po_fixtureOther";
    expect(matchPayoutTransfer(payoutFixture(),a)).toBeNull();
    const b=cashFixture(); b.push({...b[0]!,nCodLanc:80,nCodAgrup:81});
    expect(matchPayoutTransfer(payoutFixture(),b)).toBeNull();
  });
  it("fingerprints are JSONB-order-independent", () => {
    const a=readyPayout(),b=Object.fromEntries(Object.entries(a).reverse()) as unknown as typeof a;
    expect(payoutFingerprint(a)).toBe(payoutFingerprint(b));
  });
});

function builderFixture() {
  const payout = { id:"po_fixture",livemode:true,status:"paid",arrival_date:1793836800,currency:"brl",amount:19400,
    destination:"ba_fixture",automatic:true,reconciliation_status:"completed",type:"bank_account",balance_transaction:"txn_payout" };
  const balances = payoutFixture().components.map(c=>({id:c.id,source:c.sourceId,type:c.type,currency:c.currency,amount:c.grossCents,fee:c.feeCents,net:c.netCents}));
  const identity = {id:NEW_STRIPE_ACCOUNT_ID,charges_enabled:true,company:{tax_id:"00000000000000"}};
  const stripe = {accounts:{retrieve:vi.fn(async()=>identity)},payouts:{retrieve:vi.fn(async()=>payout)},
    balanceTransactions:{list:vi.fn(async()=>({data:balances,has_more:false})),retrieve:vi.fn(async()=>({
      id:"txn_payout",type:"payout",source:"po_fixture",currency:"brl",amount:-19400,fee:0,net:-19400}))}};
  const b=batchFixture(); b.status="completed";
  b.plan.context.companyFingerprint=createHash("sha256").update("00000000000000").digest("hex");
  b.plan.items[0]!.checkpoint={titleId:20,receiptId:21,feeId:22,done:true};
  b.plan.items.push(structuredClone(b.plan.items[0]!)); b.plan.items[1]!.payment.paymentId="ch_fixtureB";
  b.plan.items[1]!.checkpoint={titleId:30,receiptId:31,feeId:32,done:true};
  const db={from:vi.fn((table:string)=>{
    const chain:any={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data:{batch_id:b.id},error:null}),single:async()=>({data:b,error:null})};
    return chain;
  })};
  const read=vi.fn(async(resource:string)=>resource==="companies" ? [{cnpj:"00000000000000",inativa:"N"}]
    : resource==="categories" ? [{codigo:"1.01.02",conta_receita:"S"},{codigo:"2.05.04",conta_receita:"N"}]
    : [{nCodCC:991,cCodCCInt:"IBHUBSTRIPENEW",tipo_conta_corrente:"CV",codigo_banco:"920",inativo:"N",cobr_sn:"N",bol_sn:"N",pix_sn:"N"},
      {nCodCC:992,tipo_conta_corrente:"CC",inativo:"N",descricao:"Banco fictício"}]);
  const finance={findTitle:vi.fn(async(i:any)=>({id:i.checkpoint.titleId,closed:true})),
    findReceipt:vi.fn(async(_t:any,i:any)=>i.checkpoint.receiptId),findFee:vi.fn(async(i:any)=>i.checkpoint.feeId)};
  const build=makePayoutBuilder({db:db as any,stripe:stripe as any,read,finance:finance as any,cash:async()=>cashFixture()});
  return {payout,balances,stripe,b,db,read,finance,build,identity};
}
describe("Provider adapters and existing payment reservations, no network",()=>{
  it("checks all grouped titles/receipts/fees and only the new account",async()=>{
    const h=builderFixture(),s=await h.build("po_fixture",992);
    expect(s.reasons).toEqual([]); expect(h.finance.findTitle).toHaveBeenCalledTimes(2);
    expect(h.finance.findReceipt).toHaveBeenCalledTimes(2); expect(h.finance.findFee).toHaveBeenCalledTimes(2);
    expect(h.read.mock.calls.map(c=>c[0])).toEqual(["companies","categories","accounts"]);
    expect(h.stripe.balanceTransactions.list).toHaveBeenCalledWith({payout:"po_fixture",limit:100});
    expect(h.finance.findTitle.mock.calls[1]![0]).toMatchObject({action:"link",omieTitleId:30});
  });
  it("missing fee receipt or incomplete financial batch cannot prove the virtual side",async()=>{
    const h=builderFixture(); h.b.plan.items[1]!.checkpoint.feeId=undefined;
    expect((await h.build("po_fixture",992)).reasons).toContain("financial_link_not_proven");
    h.b.status="review"; expect((await h.build("po_fixture",992)).components.every(c=>!c.linked)).toBe(true);
  });
  it("checks the independent Stripe balance debit",async()=>{
    const h=builderFixture(); h.stripe.balanceTransactions.retrieve.mockResolvedValue({id:"txn_payout",type:"payout",source:"po_fixture",currency:"brl",amount:-9700,fee:0,net:-9700});
    expect((await h.build("po_fixture",992)).reasons).toContain("stripe_debit_not_proven");
  });
  it("refuses legacy identity, inactive/wrong bank and changed fiscal identity",async()=>{
    const h=builderFixture(); h.identity.id="acct_legacy";
    await expect(h.build("po_fixture",992)).rejects.toThrow();
    h.identity.id=NEW_STRIPE_ACCOUNT_ID; await expect(h.build("po_fixture",991)).rejects.toThrow("bank_account_requires_review");
    h.identity.company.tax_id="11111111111111"; await expect(h.build("po_fixture",992)).rejects.toThrow("financial_configuration_requires_review");
  });
  it("lost reads propagate uncertainty rather than assuming empty results",async()=>{
    const h=builderFixture(); h.finance.findReceipt.mockRejectedValue(Error("fixture transport"));
    await expect(h.build("po_fixture",992)).rejects.toThrow("fixture transport");
  });
  it("fully paginates grouped balance transactions",async()=>{
    const h=builderFixture();
    h.stripe.balanceTransactions.list.mockResolvedValueOnce({data:h.balances.slice(0,1),has_more:true})
      .mockResolvedValueOnce({data:h.balances.slice(1),has_more:false});
    expect((await h.build("po_fixture",992)).reasons).toEqual([]);
    expect(h.stripe.balanceTransactions.list.mock.calls[1]).toEqual([{payout:"po_fixture",limit:100,starting_after:"txn_fixtureA"}]);
  });
});
describe("Read-only Omie adapter and redundant-read protection",()=>{
  const url="https://app.omie.com.br/api/v1/financas/contacorrentelancamentos/";
  const req=(call:string,key="fixture")=>({method:"POST",body:JSON.stringify({call,app_key:key,param:[{}]})});
  it("uses only ListarLancCC and fails on incomplete pagination",async()=>{
    const fetchImpl=vi.fn(async(_url: unknown,_init?: RequestInit)=>Response.json({nPagina:1,nTotPaginas:1,nTotRegistros:2,listaLancamentos:cashFixture()}));
    expect(await createPayoutCashReader({fetchImpl:fetchImpl as any,key:"fixture",secret:"fixture"})()).toHaveLength(2);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string).call).toBe("ListarLancCC");
    fetchImpl.mockResolvedValue(Response.json({nPagina:1,nTotPaginas:1,nTotRegistros:3,listaLancamentos:cashFixture()}));
    await expect(createPayoutCashReader({fetchImpl:fetchImpl as any,key:"fixture",secret:"fixture"})()).rejects.toThrow("payout_read_incomplete");
  });
  it("shares only allowlisted reads, invalidates after 65s and isolates credentials",async()=>{
    let now=0;const f=vi.fn(async()=>Response.json({ok:true}));
    const read=createPayoutReadCache(f,()=>now);
    await Promise.all([read(url,req("ListarLancCC")),read(url,req("ListarLancCC"))]);
    expect(f).toHaveBeenCalledTimes(1);
    await read(url,req("ListarLancCC","anotherFixture")); expect(f).toHaveBeenCalledTimes(2);
    now=65001; await read(url,req("ListarLancCC")); expect(f).toHaveBeenCalledTimes(3);
    await expect(read(url,req("IncluirLancCC"))).rejects.toThrow("payout_read_method_not_allowed");
  });
});
