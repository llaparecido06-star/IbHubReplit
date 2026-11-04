import { describe, expect, it, vi } from "vitest";
import { fiscalPayload, fiscalReference, verifyFiscalOrder, verifyFiscalService, OMIE_FISCAL_SERVICE } from "../lib/omieFiscalModel.js";
import { createOmieFiscalGateway } from "../lib/omieFiscalGateway.js";
import { previewFixture } from "./omieBatchFixtures.js";
import type { BatchItem } from "../lib/omieBatchModel.js";

function item(): BatchItem {
  const payment = previewFixture().rows[0]!;
  Object.assign(payment,{country:"BR",currency:"brl",omieClientId:123,purchaseType:"subscription",billingInterval:"month",amountCents:10000});
  payment.document.status="historical"; payment.clientMatch.status="matched";
  return {payment,action:"create",omieTitleId:null,reviewNote:"",countryReviewed:false,fiscalPendingAccepted:false,checkpoint:{done:true}};
}
function order(payload = fiscalPayload(item(),"IBOSfixture",1234)) {
  return { ...structuredClone(payload), Cabecalho:{...payload.Cabecalho,nCodOS:12345,nValorTotal:100},
    InfoCadastro:{cFaturada:"N",cCancelada:"N"}, Parcelas:[],
    ServicosPrestados:payload.ServicosPrestados.map(s=>({...s,cCodServLC116:"2.01",cCodServMun:"020101",cRetemISS:"N",cTribServ:"01",impostos:{nAliqISS:0}})) };
}
describe("Fiscal preparation payload and readback, synthetic data only",()=>{
  it("uses a stable isolated payment identity, not customer or invoice",()=>{
    expect(fiscalReference("a","b","c")).toBe(fiscalReference("a","b","c"));
    expect(fiscalReference("a","b","c")).not.toBe(fiscalReference("other","b","c"));
    expect(fiscalReference("a","b","c")).toMatch(/^[A-Za-z0-9]{1,60}$/);
  });
  it.each(["month","year"] as const)("prepares full captured amount for %s without billing",interval=>{
    const i=item(); i.payment.billingInterval=interval;
    const p=fiscalPayload(i,"ref",1);
    expect(p.Cabecalho.cEtapa).toBe("10");expect(p.Cabecalho).not.toHaveProperty("nCodCtr");
    expect(p.ServicosPrestados[0]).toMatchObject({nValUnit:100,nQtde:1,cNaoGerarFinanceiro:"S"});
    expect(Object.values(p.Email).every(v=>v==="N")).toBe(true);
    expect(p.ServicosPrestados[0]!.cDescServ).toContain(interval==="year"?"anual integral":"mensal");
  });
  it("keeps a credit pack one-time and uses approved service, not invented taxes",()=>{
    const i=item();i.payment.purchaseType="credit_pack";
    const p=fiscalPayload(i,"ref",1);
    expect(p.ServicosPrestados[0]!.cDescServ).toContain("pacote");
    expect(p.ServicosPrestados[0]!.nCodServico).toBe(OMIE_FISCAL_SERVICE.id);
    expect(p.ServicosPrestados[0]).not.toHaveProperty("impostos");
  });
  it.each(["country","document","identity","currency","unknown"])("holds insufficient %s",reason=>{
    const i=item();
    if(reason==="country")i.payment.country="AR";
    if(reason==="document")i.payment.document.status="missing";
    if(reason==="identity")i.payment.clientMatch.status="review";
    if(reason==="currency")i.payment.currency="usd";
    if(reason==="unknown")i.payment.purchaseType="unknown";
    expect(()=>fiscalPayload(i,"ref",1)).toThrow("fiscal_customer_requires_review");
  });
  it("accepts only a verified non-billing, unissued order",()=>{
    const p=fiscalPayload(item(),"IBOSfixture",1234);expect(verifyFiscalOrder(order(p),p)).toBe(12345);
  });
  it.each(["finance","issued","stage","amount","reference","client","account","email","contract","installments"])("holds incompatible %s readback",field=>{
    const p=fiscalPayload(item(),"IBOSfixture",1234),o:any=order(p);
    if(field==="finance")o.ServicosPrestados[0].cNaoGerarFinanceiro="N";
    if(field==="issued")o.InfoCadastro.cFaturada="S";
    if(field==="stage")o.Cabecalho.cEtapa="50";
    if(field==="amount")o.Cabecalho.nValorTotal=99;
    if(field==="reference")o.Cabecalho.cCodIntOS="other";
    if(field==="client")o.Cabecalho.nCodCli=999;
    if(field==="account")o.InformacoesAdicionais.nCodCC=999;
    if(field==="email")o.Email.cEnvBoleto="S";
    if(field==="contract")o.Cabecalho.nCodCtr=999;
    if(field==="installments")o.Parcelas=[{nValor:100}];
    expect(()=>verifyFiscalOrder(o,p)).toThrow("fiscal_order_requires_review");
  });
  it("never accepts tax changes silently",()=>{
    expect(()=>verifyFiscalService({})).toThrow("fiscal_service_changed");
    const s:any={intListar:{nCodServ:OMIE_FISCAL_SERVICE.id},cabecalho:{cCodLC116:"2.01",cCodServMun:"020101",cIdTrib:"01",nIdNBS:"117039900",cCodCateg:"1.01.02"},impostos:{}};
    expect(()=>verifyFiscalService(s)).toThrow("fiscal_service_changed");
  });
});
describe("Fiscal provider gateway does not treat failure or incomplete reads as absence",()=>{
  it("redacts provider errors and makes no retry",async()=>{
    const fetch=vi.fn(async()=>Response.json({faultstring:"SECRET PERSONAL DATA"},{status:500}));
    await expect(createOmieFiscalGateway(fetch).orders()).rejects.toThrow("fiscal_provider_not_confirmed");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("rejects incomplete and changing pagination",async()=>{
    const fetch=vi.fn(async()=>Response.json({pagina:1,total_de_paginas:1,total_de_registros:2,osCadastro:[{}]}));
    await expect(createOmieFiscalGateway(fetch).orders()).rejects.toThrow("fiscal_pagination_incomplete");
  });
  it("reads all pages, never truncates nor performs mutation",async()=>{
    const fetch=vi.fn(async(_url:any,init:any)=>{
      const req=JSON.parse(init.body);
      expect(req.call).toBe("ListarOS");
      return Response.json({pagina:req.param[0].pagina,total_de_paginas:2,total_de_registros:2,osCadastro:[{Cabecalho:{nCodOS:req.param[0].pagina}}]});
    });
    expect(await createOmieFiscalGateway(fetch).orders()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
