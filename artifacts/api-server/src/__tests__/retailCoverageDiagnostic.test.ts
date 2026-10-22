import { describe, expect, it } from "vitest";
import { assessRetailPackaging, compareRetailCoverage, diagnoseRetailCoverage, gtin14ChecksumValid, monthlyDiagnosticRows,
  UNIT_CONTRACTS, retailUnitEvidenceFingerprint, type RetailUnitAttestation } from "../lib/retailCoverageDiagnostic.js";
import { inspectRetailEanQuality } from "../lib/marketAiRetailQuality.js";

const gtin=Array.from({length:10},(_,i)=>`1789000000000${i}`).find(gtin14ChecksumValid)!;
const row=(code="7890000000001",extra:Record<string,unknown>={})=>({
  FONTE:"SCANTECH","CODIGO BARRA":code,"DESCRICAO COMPLETA":"VINHO GARRAFA 750ML",MARCA:"MARCA A",
  FABRICANTE:"PRODUTOR A","PAIS DE ORIGEM":"PAIS A","TAM. EMBALAGEM":750,CATEGORIA:"VINHO",
  TIPO:"TINTO","FINO / MESA":"FINO","NAC / IMP":"Importado",...extra,
});
const snapshot=(rows:ReturnType<typeof row>[],period="2026-10")=>diagnoseRetailCoverage(
  rows.map(r=>({...r,FONTE:"MENSAL"})),{dataset:"monthly",source:"MENSAL",period});
function attestation(source="SCANTECH",unit:"case"|"bottle"="case"):RetailUnitAttestation{
  return {source,version:UNIT_CONTRACTS.find(contract=>contract.source===source)!.version,verified:true,codes:[gtin],
    evidenceFingerprint:retailUnitEvidenceFingerprint([row(gtin,{FONTE:source,
      "DESCRICAO COMPLETA":unit==="case"?"VINHO CAIXA 6 X 750ML":"VINHO GARRAFA 750ML",
      "TAM. EMBALAGEM":unit==="case"?4500:750})]),
    quantityField:"GARRAFAS",priceField:"PRECO RETAIL",quantityUnit:unit,priceUnit:unit};
}
describe("Read-only Retail structural coverage",()=>{
  it("counts raw absent descriptions separately from wholly unnamed groups and includes GTIN-14 conflicts",()=>{
    const rows=[row(),row("7890000000002",{"DESCRICAO COMPLETA":null}),
      row("7890000000003",{"DESCRICAO COMPLETA":null}),row("7890000000003"),
      row(gtin),row(gtin,{MARCA:"OUTRA MARCA"})];
    const original=structuredClone(rows);
    const result=diagnoseRetailCoverage(rows,{dataset:"consolidated",source:"SCANTECH",period:null});
    expect(result.counts).toMatchObject({rows:6,gtin14Rows:2,unvalidatedCodeRows:2,invalidCodeRows:0,
      identityConflictGroups:1,missingDescriptionRows:2,missingDescriptionGroups:1,eligibleProductRows:3,excludedRows:3});
    expect(rows).toEqual(original);
    expect(result.packaging[0]).toMatchObject({code:gtin,identityConfirmed:false,proposedForInclusion:false});
    expect(JSON.stringify(result)).not.toMatch(/FATURAMENTO|PRECO RETAIL":|GARRAFAS":/);
  });
  it("preserves every digit and never promotes a GTIN-14 into a matching 13-digit identity",()=>{
    const code="07890000000001";
    const result=diagnoseRetailCoverage([row(code),row(code.slice(1))],{dataset:"consolidated",source:"SCANTECH",period:null});
    expect(result.counts.distinctCodes).toBe(2);expect(result.counts.eligibleProductRows).toBe(1);
    expect(result.packaging[0].code).toBe(code);
    expect(inspectRetailEanQuality([row(code)]).issues.some(issue=>issue.code==="invalid_ean")).toBe(true);
  });
  it("compares only complete monthly periods of the same contract, with signed structural deltas",()=>{
    const base=snapshot([row()],"2026-09"),current=snapshot([row(),row("BAD"),row("7890000000002",{"DESCRICAO COMPLETA":null})]);
    const result=compareRetailCoverage(current,base);
    expect(result.status).toBe("comparable");
    expect(result.changes.find(c=>c.metric==="unvalidatedCodeRows")).toMatchObject({current:1,baseline:0,delta:1});
    expect(result.changes.find(c=>c.metric==="coveragePct")?.delta).toBe(-100);
    expect(result.reason).toContain("Não mede vendas");
  });
  it("does not manufacture a zero baseline",()=>{
    expect(compareRetailCoverage(snapshot([row()]))).toMatchObject({status:"no_baseline",baselineId:null,changes:[]});
  });
  it.each(["dataset","source","version","order","incomplete","empty","missing_metric"])("rejects a non-comparable baseline: %s",variant=>{
    const current=snapshot([row()]),base=snapshot([row()],"2026-09");
    if(variant==="dataset")base.dataset="consolidated";
    if(variant==="source")base.source="SCANTECH";
    if(variant==="version")base.contractVersion="different";
    if(variant==="order")base.period="2026-11";
    if(variant==="incomplete")base.complete=false;
    if(variant==="empty")base.counts.rows=0;
    if(variant==="missing_metric")delete base.counts.coveragePct;
    expect(compareRetailCoverage(current,base)).toMatchObject({status:"incompatible",changes:[]});
  });
  it("rejects comparison of consolidated versions or consolidated against monthly",()=>{
    const old=diagnoseRetailCoverage([row()],{dataset:"consolidated",source:"SCANTECH",period:null});
    expect(compareRetailCoverage(old)).toMatchObject({status:"no_baseline",changes:[]});
    expect(compareRetailCoverage(old,snapshot([row()]))).toMatchObject({status:"incompatible",changes:[]});
    expect(compareRetailCoverage(old,{...old})).toMatchObject({status:"incompatible",changes:[]});
  });
  it("separates failure from missing historical baseline",()=>{
    const current={...snapshot([row()]),complete:false,counts:{}};
    expect(compareRetailCoverage(current)).toMatchObject({status:"incompatible",changes:[]});
  });
  it("treats even compatible monthly duplicate codes as a period-level read refusal",()=>{
    const current=snapshot([row(),row()]);
    expect(current.counts).toMatchObject({monthlyDuplicateGroups:1,eligibleProductRows:0,excludedRows:2});
    expect(monthlyDiagnosticRows([{"Código Barras SKU":gtin,"Nome SKU":"CAIXA",ANO:2026,"MÊS":"SETEMBRO"}])[0])
      .toMatchObject({"CODIGO BARRA":gtin,FONTE:"MENSAL"});
  });
  it("does not apply legacy GTIN-14 exclusions to the monthly contract",()=>{
    expect(snapshot([row(gtin)]).counts).toMatchObject({gtin14Rows:1,unvalidatedCodeRows:0,eligibleProductRows:1});
  });
  it("keeps provenance separate and does not silently approve unknown sources",()=>{
    const result=diagnoseRetailCoverage([row("7890000000001",{FONTE:"OTHER"})],{dataset:"consolidated",source:"UNSUPPORTED",period:null});
    expect(result.counts.eligibleProductRows).toBe(0);
  });
  it("investigates every GTIN-14 group even when detailed evidence is capped",()=>{
    const rows=Array.from({length:101},(_,index)=>row(String(10000000000000+index)));
    const result=diagnoseRetailCoverage(rows,{dataset:"consolidated",source:"SCANTECH",period:null});
    expect(result.counts).toMatchObject({
      gtin14Rows:101,gtin14Groups:101,gtin14BottleCandidates:101,gtin14UnitUnconfirmedGroups:101,
      gtin14ProposedGroups:0,packagingSampleGroups:100,
    });
    expect(result.packaging).toHaveLength(100);
  });
});
describe("Source-verifiable packaging proposals, never ranking activation",()=>{
  it.each(["SCANTECH","VAREJO"])("proposes an explicit, attested case in %s without converting any metric",source=>{
    const input=Object.freeze(row(gtin,{FONTE:source,"DESCRICAO COMPLETA":"VINHO CAIXA 6 X 750ML","TAM. EMBALAGEM":4500}));
    const candidate=assessRetailPackaging([input],attestation(source));
    expect(candidate).toMatchObject({code:gtin,classification:"case",packUnits:6,unitMl:750,
      declaredMl:4500,checksumValid:true,identityConfirmed:true,unitConfirmed:true,proposedForInclusion:true});
    expect(inspectRetailEanQuality([input]).issues.some(issue=>issue.code==="invalid_ean")).toBe(true);
    expect(input["TAM. EMBALAGEM"]).toBe(4500);
  });
  it("proposes a bottle only with explicit bottle evidence and attested price and quantity units",()=>{
    expect(assessRetailPackaging([row(gtin)],attestation("SCANTECH","bottle")))
      .toMatchObject({classification:"bottle",unitConfirmed:true,proposedForInclusion:true});
  });
  it.each(["missing","unverified","wrong_source","wrong_code","wrong_version","wrong_price_unit","wrong_volume","conflict","bad_checksum","ambiguous","stale_evidence"])(
    "withholds a proposal when evidence is %s",variant=>{
      const r=row(gtin,{"DESCRICAO COMPLETA":"VINHO CAIXA 6 X 750ML","TAM. EMBALAGEM":4500});
      let proof:RetailUnitAttestation|undefined=attestation();
      const group=[r];
      if(variant==="missing")proof=undefined;
      if(variant==="unverified")proof!.verified=false;
      if(variant==="wrong_source")proof!.source="VAREJO";
      if(variant==="wrong_code")proof!.codes=[];
      if(variant==="wrong_version")proof!.version="unpublished";
      if(variant==="stale_evidence")proof!.evidenceFingerprint="earlier-load";
      if(variant==="wrong_price_unit")proof!.priceUnit="bottle";
      if(variant==="wrong_volume")r["TAM. EMBALAGEM"]=750;
      if(variant==="conflict")group.push({...r,MARCA:"OUTRA MARCA"});
      if(variant==="bad_checksum")r["CODIGO BARRA"]=gtin.slice(0,13)+(Number(gtin[13])+1)%10;
      if(variant==="ambiguous")r["DESCRICAO COMPLETA"]="VINHO 750ML";
      const result=assessRetailPackaging(group,proof);
      expect(result.proposedForInclusion).toBe(false);expect(result.blockers.length).toBeGreaterThan(0);
    });
  it("does not supply a live attestation simply because a pack volume is internally consistent",()=>{
    const result=diagnoseRetailCoverage([row(gtin,{"DESCRICAO COMPLETA":"VINHO CAIXA 24 X 187ML","TAM. EMBALAGEM":4488})],
      {dataset:"consolidated",source:"SCANTECH",period:null});
    expect(result.packaging[0]).toMatchObject({classification:"case",packUnits:24,unitMl:187,
      identityConfirmed:true,unitConfirmed:false,proposedForInclusion:false});
  });
});
