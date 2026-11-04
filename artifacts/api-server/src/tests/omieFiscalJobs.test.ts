import { describe, expect, it, vi } from "vitest";
import { makeOmieFiscalHandler } from "../lib/omieFiscalJobs.js";
import { fiscalPayload, fiscalReference } from "../lib/omieFiscalModel.js";
import { previewFixture } from "./omieBatchFixtures.js";
import { BatchError } from "../lib/omieBatchModel.js";

function fixture() {
  const p=previewFixture(), payment=p.rows[0]!;
  Object.assign(payment,{currency:"brl",country:"BR",purchaseType:"subscription",billingInterval:"month",omieClientId:123,amountCents:10000});
  payment.document.status="historical";payment.clientMatch.status="matched";
  const record:any={id:"11111111-1111-4111-8111-111111111111",batch_id:"batch",payment_id:payment.paymentId,
    merchant_id:p.financialContext!.merchantId,company_fingerprint:p.financialContext!.companyFingerprint,
    status:"queued",attempted:false};
  const item:any={payment,checkpoint:{done:true}};
  const batch:any={id:"batch",origin:"automatic",status:"completed",automation_epoch:"epoch",plan:{context:p.financialContext,items:[item]}};
  const control:any={mode:"active",epoch:"epoch",cutoff:"2020-01-01T00:00:00Z",webhook:{endpointId:"we_fixture"}};
  const payload=fiscalPayload(item,fiscalReference(record.merchant_id,record.company_fingerprint,record.payment_id),p.financialContext!.clearingAccountId);
  const order:any={...structuredClone(payload),Cabecalho:{...payload.Cabecalho,nCodOS:12345,nValorTotal:100},InfoCadastro:{cFaturada:"N",cCancelada:"N"},Parcelas:[],
    ServicosPrestados:payload.ServicosPrestados.map(s=>({...s,cCodServLC116:"2.01",cCodServMun:"020101",cRetemISS:"N",cTribServ:"01",impostos:{nAliqISS:0}}))};
  const db:any={from:vi.fn((table:string)=>{
    const chain:any={select:()=>chain,eq:()=>chain,single:async()=>({data:table==="omie_fiscal_orders"?record:control,error:null}),
      maybeSingle:async()=>({data:batch,error:null})};return chain;
  }),rpc:vi.fn(async(_name:string,args:any)=>{
    if(args.p_action==="claim")record.status="processing";
    if(args.p_action==="attempt")record.attempted=true;
    if(args.p_action==="prepared"){record.status="prepared";record.order_id=args.p_order;}
    if(args.p_action==="review"){record.status="review";record.code=args.p_code;}
    return {data:structuredClone(record),error:null};
  })};
  const gateway={service:vi.fn(async()=>({})),orders:vi.fn(async()=>[] as any[]),contracts:vi.fn(async()=>[] as any[]),
    create:vi.fn(async(_payload:object)=>({cCodStatus:"0",cCodIntOS:payload.Cabecalho.cCodIntOS,nCodOS:12345})),
    consult:vi.fn(async()=>order)};
  const verifyPayment=vi.fn(async()=>{}),build=vi.fn(async()=>p),verifyDestination=vi.fn(async()=>control.webhook);
  const run=()=>makeOmieFiscalHandler({db,gateway,verifyPayment,build,verifyDestination})({
    type:"omieFiscalPreparation",payload:{fiscalId:record.id},lease_owner:"queue-fixture",
  } as any);
  return {record,batch,control,p,gateway,run,db,order,verifyPayment};
}
describe("Fiscal worker, fixtures only and no live financial calls",()=>{
  it("creates once then repetition performs no provider work",async()=>{
    const f=fixture();await f.run();await f.run();
    expect(f.record.status).toBe("prepared");expect(f.gateway.create).toHaveBeenCalledTimes(1);
    const actions=f.db.rpc.mock.calls.map((c:any)=>c[1].p_action);
    expect(actions).toEqual(["claim","attempt","prepared"]);
  });
  it("reconciles a lost response without ever recreating",async()=>{
    const f=fixture();f.record.attempted=true;f.gateway.orders.mockResolvedValue([f.order]);
    await f.run();expect(f.record.status).toBe("prepared");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("keeps an attempted but unproven write in review",async()=>{
    const f=fixture();f.record.attempted=true;
    await expect(f.run()).rejects.toThrow("fiscal_outcome_unknown");
    expect(f.record.code).toBe("fiscal_outcome_unknown");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("a lost creation response retains attempted and cannot be replayed blindly",async()=>{
    const f=fixture();f.gateway.create.mockRejectedValue(new BatchError("fiscal_provider_not_confirmed"));
    await expect(f.run()).rejects.toThrow("fiscal_retry_reconcile");
    expect(f.record.attempted).toBe(true);
    await expect(f.run()).rejects.toThrow("fiscal_outcome_unknown");
    expect(f.gateway.create).toHaveBeenCalledTimes(1);
  });
  it("does not call providers while paused",async()=>{
    const f=fixture();f.control.mode="paused";await f.run();
    expect(f.verifyPayment).not.toHaveBeenCalled();expect(f.db.rpc).not.toHaveBeenCalled();
  });
  it("does not turn a historical batch into a fiscal order",async()=>{
    const f=fixture();f.batch.origin="historical";
    await expect(f.run()).rejects.toThrow("fiscal_batch_requires_review");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("holds refunded/disputed charges before creating OS",async()=>{
    const f=fixture();f.verifyPayment.mockRejectedValue(new BatchError("refund_or_dispute_requires_review"));
    await expect(f.run()).rejects.toThrow("refund_or_dispute_requires_review");
    expect(f.record.status).toBe("review");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("holds existing manually configured contracts",async()=>{
    const f=fixture();f.gateway.contracts.mockResolvedValue([{cabecalho:{nCodCli:123,cCodSit:"10"}}]);
    await expect(f.run()).rejects.toThrow("fiscal_manual_contract_requires_review");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("holds a manual OS instead of silently creating a second one",async()=>{
    const f=fixture(),manual=structuredClone(f.order);manual.Cabecalho.cCodIntOS="";
    f.gateway.orders.mockResolvedValue([manual]);
    await expect(f.run()).rejects.toThrow("fiscal_manual_order_requires_review");expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("rejects a mismatched company and changed fiscal service",async()=>{
    const f=fixture();f.p.financialContext!.companyFingerprint="d".repeat(64);
    await expect(f.run()).rejects.toThrow("fiscal_company_changed");expect(f.gateway.create).not.toHaveBeenCalled();
    const g=fixture();g.gateway.service.mockRejectedValue(new BatchError("fiscal_service_changed"));
    await expect(g.run()).rejects.toThrow("fiscal_service_changed");expect(g.gateway.create).not.toHaveBeenCalled();
  });
  it("does not create when another invocation owns the fiscal lease",async()=>{
    const f=fixture();f.db.rpc.mockResolvedValue({data:null,error:null});await f.run();
    expect(f.gateway.create).not.toHaveBeenCalled();
  });
  it("rejects readback that could generate a second receivable",async()=>{
    const f=fixture();f.order.ServicosPrestados[0].cNaoGerarFinanceiro="N";
    await expect(f.run()).rejects.toThrow("fiscal_order_requires_review");expect(f.record.status).toBe("review");
  });
});
