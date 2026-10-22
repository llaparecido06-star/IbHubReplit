import { describe, expect, it } from "vitest";
import { complementMonthlyMetadata, createRetailMonthlyContext, monthlyNumber, normalizeMonthlyRetailRows,
  retailMonth, selectRetailTemporalSource } from "../lib/marketAiRetailMonthly.js";
import { RetailRowQuery } from "../lib/retailRowQuery.js";

describe("Monthly Retail read model",()=>{
  it.each([["SETEMBRO",9],["março",3],["09",9],["DEZEMBRO",12],["13",0]])("parses %s", (s,n)=>{
    expect(retailMonth(s)).toBe(n);
  });
  it("defaults to monthly and distinguishes consolidated and explicit periods",()=>{
    expect(selectRetailTemporalSource("Preço dos SKUs")).toMatchObject({source:"monthly"});
    expect(selectRetailTemporalSource("consolidado de 24 meses")).toMatchObject({source:"consolidated",comparison:false});
    expect(selectRetailTemporalSource("principais marcas nos últimos 24 meses")).toMatchObject({source:"consolidated",comparison:false});
    expect(selectRetailTemporalSource("últimos 3 meses").comparison).toBe(true);
    expect(selectRetailTemporalSource("preços de setembro de 2026")).toMatchObject({source:"monthly",year:2026,month:9});
    expect(selectRetailTemporalSource("preços 10/2026")).toMatchObject({year:2026,month:10});
    expect(selectRetailTemporalSource("preços 2026-10")).toMatchObject({year:2026,month:10});
    expect(selectRetailTemporalSource("Compare setembro e outubro")).toMatchObject({comparison:true});
    expect(selectRetailTemporalSource("SKUs de Julio Bouchon safra 2023")).toMatchObject({
      source:"monthly",month:undefined,year:undefined,comparison:false,
    });
    expect(selectRetailTemporalSource("SKUs da marca Marco 2023")).toMatchObject({month:undefined,year:undefined});
  });
  it("inherits source/period only on continuations, and lets latest reset it",()=>{
    const previous={execution:{retail_data_policy:{preferred:"monthly",period:{year:2025,month:9}}}};
    expect(selectRetailTemporalSource("E por volume?",previous)).toMatchObject({year:2025,month:9});
    expect(selectRetailTemporalSource("Quais SKUs da nova marca?",previous).year).toBeUndefined();
    expect(selectRetailTemporalSource("E os preços atuais?",previous).year).toBeUndefined();
    expect(selectRetailTemporalSource("E na mensal?",{execution:{retail_data_policy:{preferred:"consolidated"}}}))
      .toMatchObject({source:"monthly"});
    for(const question of ["in September 2026","en septiembre de 2026","en septembre 2026","a settembre 2026"])
      expect(selectRetailTemporalSource(question)).toMatchObject({year:2026,month:9});
  });
  it("parses comma or dot decimals without guessing malformed numbers",()=>{
    expect(monthlyNumber("0,375")).toBe(.375);expect(monthlyNumber(80.55)).toBe(80.55);
    expect(monthlyNumber("1.234,56")).toBeNaN();expect(monthlyNumber("")).toBeNaN();
  });
  it("uses exact millilitres, preserves observations and rejects cross-period/duplicate identities",()=>{
    const row={ANO:2026,"MÊS":"SETEMBRO","Código Barras SKU":"12345678901231","Nome SKU":"VINHO 375ML",
      "TAM. EMBALAGEM (ML)":"375","TAM. GARRAFA (L)":"0,38","PREÇO":"19,99",
      GARRAFAS:"100",LITROS:"37,5",CX9L:"4,17",FATURAMENTO:"1999"};
    const before=structuredClone(row),period={year:2026,month:9,labels:["SETEMBRO"]};
    const mapped=normalizeMonthlyRetailRows([row],period)[0];
    expect(mapped["TAM. GARRAFA"]).toBe(.375);
    expect(mapped["LITROS TOTAIS"]).toBe(37.5);expect(mapped["FATURAMENTO TOTAL"]).toBe(1999);
    expect(row).toEqual(before);
    expect(()=>normalizeMonthlyRetailRows([row,row],period)).toThrow("monthly_identity");
    expect(()=>normalizeMonthlyRetailRows([row],{...period,month:10})).toThrow("period_mismatch");
    expect(()=>normalizeMonthlyRetailRows([{...row,"PREÇO":"1.234,56"}],period)).toThrow("monthly_numeric");
  });
  it("never enriches from an EAN-only match with a different size or origin",()=>{
    const monthly=[{"CODIGO BARRA":"12345678",MARCA:"OUTROS",FABRICANTE:"FAB",
      "DESCRICAO COMPLETA":"VINHO ALFA","PAIS DE ORIGEM":"BRASIL","TAM. EMBALAGEM":750,"PRECO RETAIL":80}];
    const old=[{...monthly[0],MARCA:"ALFA","TAM. EMBALAGEM":1500,"PRECO RETAIL":999}];
    expect(complementMonthlyMetadata(monthly,old)).toBe(0);
    expect(monthly[0].MARCA).toBe("OUTROS");expect(monthly[0]["PRECO RETAIL"]).toBe(80);
  });
  it("applies the same exact filters, stable ordering and pages on a period snapshot",async()=>{
    const rows=[{id:2,MARCA:"ALFA","CODIGO BARRA":"12345678901231"},{id:1,MARCA:"BETA","CODIGO BARRA":"12345678"}];
    const result=await new RetailRowQuery(rows).select("*").ilike('"MARCA"',"%ALF%")
      .in('"CODIGO BARRA"',["12345678901231"]).order("id").range(0,999);
    expect(result.data).toEqual([rows[0]]);
    const controller=new AbortController();controller.abort();
    await expect(Promise.resolve(new RetailRowQuery(rows).abortSignal(controller.signal))).rejects.toThrow();
    expect(rows[0].id).toBe(2);
  });
  it("does not mark delivered fallback data as empty because another historical set was omitted",async()=>{
    const ctx=await createRetailMonthlyContext({from:()=>new RetailRowQuery([])},"Quais SKUs?");
    try {
      const answer=await ctx.execute({},1,async()=>"**Resultado parcial.** Conjunto A: nenhum registro desse conjunto foi incluído.\n\n**1. ALFA — VINHO ALFA**\nR$ 80,00");
      expect(answer).toContain("R$ 80,00");
      expect(ctx.attempts.at(-1)).toMatchObject({source:"market_brasil_retail",status:"completed"});
    }finally{ctx.close();}
  });
});
