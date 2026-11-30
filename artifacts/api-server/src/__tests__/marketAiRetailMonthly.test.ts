import { describe, expect, it } from "vitest";
import { complementMonthlyMetadata, createRetailMonthlyContext, monthlyNumber, normalizeMonthlyRetailRows,
  normalizeRetailYtdRows, retailMonth, selectRetailTemporalSource, isRetailLatestPriceRevision } from "../lib/marketAiRetailMonthly.js";
import { RetailRowQuery } from "../lib/retailRowQuery.js";
import { appendRetailHistoryOffer, appendRetailYtdSourceOffers, isRetailHistoryQuestion, appendRetailLatestOffer, isRetailLatestQuestion, retailHistoryCalls,
  retailHistorySuggestions } from "../lib/marketAiRetailHistory.js";

describe("Monthly Retail read model",()=>{
  it.each(["pt","en","es","fr","it"])("offers the latest month from consolidated results in %s, resetting any old period",lang=>{
    const answer=appendRetailLatestOffer("**Fonte: consolidado de 24 meses — referência histórica.**\nR$ 120,00",lang);
    const suggestions=retailHistorySuggestions(answer);
    expect(suggestions).toHaveLength(1);
    expect(isRetailLatestQuestion(suggestions[0])).toBe(true);
    expect(selectRetailTemporalSource(suggestions[0],{execution:{retail_data_policy:{
      preferred:"monthly",period:{year:2025,month:1}}}})).toMatchObject({
        source:"monthly",year:undefined,month:undefined,comparison:false,
      });
    expect(answer).toContain(`\n- ${suggestions[0]}`);
  });
  it.each(["pt","en","es","fr","it"])("keeps the historical offer executable and source-specific in %s",lang=>{
    const answer=appendRetailHistoryOffer("**Fonte: Retail mensal · 09/2026.**\nR$ 80,00",lang);
    const suggestions=retailHistorySuggestions(answer);
    expect(suggestions).toHaveLength(1);
    expect(isRetailHistoryQuestion(suggestions[0])).toBe(true);
    expect(selectRetailTemporalSource(suggestions[0])).toMatchObject({source:"consolidated",comparison:false});
    expect(selectRetailTemporalSource(suggestions[0],{execution:{retail_data_policy:{
      preferred:"monthly",period:{year:2026,month:9}}}})).toMatchObject({
        source:"consolidated",year:undefined,month:undefined,
      });
    expect(answer).toContain(`\n- ${suggestions[0]}`);
    expect(retailHistorySuggestions("**Fonte: consolidado de 24 meses.**")).toEqual([]);
  });
  it.each(["pt","en","es","fr","it"])("offers the two other Retail sources after YTD results in %s",lang=>{
    const answer=appendRetailYtdSourceOffers("**Fonte: Retail YTD · JAN-NOV/2026.**\nR$ 120,00",lang);
    const suggestions=retailHistorySuggestions(answer);
    expect(suggestions).toHaveLength(2);
    expect(isRetailLatestQuestion(suggestions[0])).toBe(true);
    expect(isRetailHistoryQuestion(suggestions[1])).toBe(true);
    expect(answer).toContain(`\n- ${suggestions[0]}`);
    expect(answer).toContain(`\n- ${suggestions[1]}`);
    expect(answer).toContain("💡 Explore");
  });
  it("copies only supported calls from the owned Retail plan without runtime source overrides",()=>{
    const original={mode:"retail",table_name:"market_brasil_retail",execution:{
      tool_args:[{tool:"search_retail_products",marca:"ALFA",order_by:"volume_desc",_retailMonthlyRows:["not replayable"]}]}};
    expect(retailHistoryCalls(original)).toEqual([{tool:"search_retail_products",marca:"ALFA",order_by:"volume_desc"}]);
    expect(retailHistoryCalls({...original,mode:"global"})).toEqual([]);
    expect(retailHistoryCalls({...original,execution:{tool_args:[{tool:"get_global_rankings"}]}})).toEqual([]);
    expect(original.execution.tool_args[0]._retailMonthlyRows).toHaveLength(1);
  });
  it.each([["SETEMBRO",9],["março",3],["09",9],["DEZEMBRO",12],["13",0]])("parses %s", (s,n)=>{
    expect(retailMonth(s)).toBe(n);
  });
  it("defaults to YTD and distinguishes explicit monthly and consolidated requests",()=>{
    expect(selectRetailTemporalSource("Preço dos SKUs")).toMatchObject({source:"ytd"});
    expect(selectRetailTemporalSource("Quais SKUs da Garzon?")).toMatchObject({source:"ytd"});
    expect(selectRetailTemporalSource("preços atuais")).toMatchObject({source:"monthly"});
    expect(selectRetailTemporalSource("consolidado de 24 meses")).toMatchObject({source:"consolidated",comparison:false});
    expect(selectRetailTemporalSource("principais marcas nos últimos 24 meses")).toMatchObject({source:"consolidated",comparison:false});
    expect(selectRetailTemporalSource("últimos 3 meses").comparison).toBe(true);
    expect(selectRetailTemporalSource("preços de setembro de 2026")).toMatchObject({source:"monthly",year:2026,month:9});
    expect(selectRetailTemporalSource("preços 10/2026")).toMatchObject({year:2026,month:10});
    expect(selectRetailTemporalSource("preços 2026-10")).toMatchObject({year:2026,month:10});
    expect(selectRetailTemporalSource("Compare setembro e outubro")).toMatchObject({comparison:true});
    expect(selectRetailTemporalSource("SKUs de Julio Bouchon safra 2023")).toMatchObject({
      source:"ytd",month:undefined,year:undefined,comparison:false,
    });
    expect(selectRetailTemporalSource("SKUs da marca Marco 2023")).toMatchObject({month:undefined,year:undefined});
  });
  it("selects YTD only when explicitly requested and preserves it for follow-ups", () => {
    expect(selectRetailTemporalSource("Ranking acumulado YTD 2026")).toMatchObject({
      source: "ytd", year: 2026, month: undefined,
    });
    expect(selectRetailTemporalSource("Quais marcas de janeiro a novembro 2026")).toMatchObject({
      source: "ytd", year: 2026,
    });
    expect(selectRetailTemporalSource("E por faturamento?", {
      execution: { retail_data_policy: { preferred: "ytd", ytd_period: { year: 2026, label: "JAN-NOV" } } },
    })).toMatchObject({ source: "ytd", year: 2026 });
    expect(selectRetailTemporalSource("preços atuais")).toMatchObject({ source: "monthly" });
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
  it.each(["Último preço", "Preço mais recente", "Latest price", "Last price", "Último precio",
    "Dernier prix", "Ultimo prezzo"])("selects the latest month for a period-only price edit: %s", question => {
    const old = {execution:{retail_data_policy:{preferred:"monthly",period:{year:2025,month:9}}}};
    expect(isRetailLatestPriceRevision(question)).toBe(true);
    expect(selectRetailTemporalSource(question, old)).toMatchObject({
      source:"monthly",year:undefined,month:undefined,
    });
    expect(isRetailLatestPriceRevision(`${question} do Almaviva`)).toBe(false);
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
  it("normalizes a separate YTD snapshot while retaining the source's unusable barcode row", () => {
    const raw = [
      { ANO: "2026", "MÊS": "JAN-NOV", DATA: "2026-11-01", "Código Barras SKU": "1234567890123",
        "Nome SKU": "VINHO A", "NACIONAL / IMPORTADO": "IMPORTADO", ORIGEM: "PORTUGAL",
        CATEGORIA: "VINHO", TIPO: "TINTO", "TAM. EMBALAGEM (ML)": "750", "PREÇO": "80,50",
        GARRAFAS: "10", LITROS: "7,5", CX9L: "0,83", FATURAMENTO: "805" },
      { ANO: "2026", "MÊS": "JAN-NOV", DATA: "2026-11-01", "Código Barras SKU": "0",
        "Nome SKU": "VINHO SEM CÓDIGO", "NACIONAL / IMPORTADO": "IMPORTADO", ORIGEM: "PORTUGAL",
        CATEGORIA: "VINHO", TIPO: "TINTO", "TAM. EMBALAGEM (ML)": "750", "PREÇO": "10",
        GARRAFAS: "1", LITROS: "0,75", CX9L: "0,08", FATURAMENTO: "10" },
    ];
    const before = structuredClone(raw);
    const mapped = normalizeRetailYtdRows(raw, { year: 2026, label: "JAN-NOV", data: "2026-11-01" });
    expect(mapped).toHaveLength(2);
    expect(mapped[0]).toMatchObject({ FONTE: "YTD", "CODIGO BARRA": "1234567890123", "PRECO RETAIL": 80.5 });
    expect(mapped[1]["CODIGO BARRA"]).toBe("0");
    expect(raw).toEqual(before);
    expect(() => normalizeRetailYtdRows([raw[0], raw[0]], {
      year: 2026, label: "JAN-NOV", data: "2026-11-01",
    })).toThrow("ytd_identity");
    expect(() => normalizeRetailYtdRows(raw, { year: 2025, label: "JAN-NOV", data: "2026-11-01" }))
      .toThrow("ytd_period_mismatch");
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
    const ctx=await createRetailMonthlyContext({from:()=>new RetailRowQuery([])},"Quais SKUs na fonte mensal?");
    try {
      const answer=await ctx.execute({},1,async()=>"**Resultado parcial.** Conjunto A: nenhum registro desse conjunto foi incluído.\n\n**1. ALFA — VINHO ALFA**\nR$ 80,00");
      expect(answer).toContain("R$ 80,00");
      expect(ctx.attempts.at(-1)).toMatchObject({source:"market_brasil_retail",status:"completed"});
    }finally{ctx.close();}
  });
  it("executes YTD from its own table and never falls back to monthly or consolidated data", async () => {
    const row = { ANO: 2026, "MÊS": "JAN-NOV", DATA: "2026-11-01", "Código Barras SKU": "1234567890123",
      "Nome SKU": "VINHO A", "NACIONAL / IMPORTADO": "IMPORTADO", ORIGEM: "PORTUGAL",
      CATEGORIA: "VINHO", TIPO: "TINTO", "TAM. EMBALAGEM (ML)": "750", "PREÇO": "80",
      GARRAFAS: "10", LITROS: "7.5", CX9L: "0.83", FATURAMENTO: "800" };
    const ctx = await createRetailMonthlyContext({ from: (table: string) => new RetailRowQuery(table === "market_ai_brasil_retail_ytd" ? [row] : []) },
      "Marcas no YTD JAN-NOV 2026");
    try {
      expect(ctx.policy).toMatchObject({ preferred: "ytd", primary_table: "market_ai_brasil_retail_ytd", fallback: "none" });
      const sources: string[] = [];
      const result = await ctx.execute({}, 1, async args => {
        sources.push(args._retailYtdRows?.[0]?.FONTE);
        return "**Resultado.** Vinho A";
      });
      expect(sources).toEqual(["YTD"]);
      expect(result).toContain("Fonte: Retail YTD · JAN-NOV/2026");
      expect(ctx.attempts.at(-1)).toMatchObject({ source: "market_ai_brasil_retail_ytd", year: 2026, status: "completed" });
    } finally { ctx.close(); }
  });
  it("reports a missing YTD period without invoking another source", async () => {
    const ctx = await createRetailMonthlyContext({ from: () => new RetailRowQuery([]) }, "Ranking YTD 2027");
    try {
      const run = async () => { throw Error("must_not_fallback"); };
      const answer = await ctx.execute({}, 1, run);
      expect(answer).toContain("Não há uma fonte YTD");
      expect(answer).toContain("não substituí por dados mensais ou pelo consolidado");
      expect(ctx.attempts.at(-1)).toMatchObject({ source: "market_ai_brasil_retail_ytd", year: 2027, status: "empty" });
    } finally { ctx.close(); }
  });
});
