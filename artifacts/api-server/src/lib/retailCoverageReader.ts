import type { RetailCoverageReport, RetailCoverageSnapshot } from "@workspace/api-zod";
import { retailMonth } from "./marketAiRetailMonthly.js";
import { compareRetailCoverage, diagnoseRetailCoverage, monthlyDiagnosticRows, RETAIL_DIAGNOSTIC_VERSION, UNIT_CONTRACTS } from "./retailCoverageDiagnostic.js";

export type RetailDiagnosticSelection = { dataset: "all" | "consolidated" | "monthly"; period?: string; baseline?: string };
const consolidatedColumns = 'id,FONTE,"CODIGO BARRA","DESCRICAO COMPLETA",MARCA,FABRICANTE,"PAIS DE ORIGEM","TAM. EMBALAGEM",CATEGORIA,TIPO,"FINO / MESA","NAC / IMP"';
const monthlyColumns = 'ANO,"MÊS","Código Barras SKU","Nome SKU","Marca SKU",EMPRESA,ORIGEM,"TAM. EMBALAGEM (ML)",CATEGORIA,TIPO,"FINO / MESA / SIDRA","NACIONAL / IMPORTADO"';
const PAGE = 1000, MAX = 100_000;
type Row = Record<string, any>;
function unavailable(dataset: "consolidated" | "monthly", source: string, period: string | null): RetailCoverageSnapshot {
  return { id:`${dataset}:${source}:${period ?? "24m"}`,dataset,source,period,complete:false,fingerprint:null,
    contractVersion:`${RETAIL_DIAGNOSTIC_VERSION}:${dataset}:${source}`, counts:{},reasons:[],packaging:[],
    notices:["Leitura indisponível, limite excedido ou período inválido. Contagens e comparação não foram estimadas."] };
}
export async function readRetailCoverage(db: any, selection: RetailDiagnosticSelection, signal: AbortSignal): Promise<RetailCoverageReport> {
  const scan = async (table: string, columns: string, filter?: { year: number; labels: string[] }) => {
    const rows: Row[] = [];
    for (let offset=0;offset<MAX;offset+=PAGE) {
      signal.throwIfAborted();
      let query = db.from(table).select(columns);
      if (table === "market_brasil_retail") query=query.order("id",{ascending:true});
      else query=query.order("ANO",{ascending:true}).order("MÊS",{ascending:true}).order("Código Barras SKU",{ascending:true});
      if (filter) query=query.eq("ANO",filter.year).in("MÊS",filter.labels);
      const result=await query.range(offset,offset+PAGE-1).abortSignal(signal);
      if(result.error || !Array.isArray(result.data)) throw new Error("retail_diagnostic_read_unavailable");
      rows.push(...result.data);
      if(result.data.length<PAGE)return rows;
    }
    throw new Error("retail_diagnostic_limit");
  };
  const report: RetailCoverageReport = {
    generatedAt:new Date(), readOnly:true, availablePeriods:[],snapshots:[],comparisons:[],contracts:UNIT_CONTRACTS,
    notices:[
      "Somente leitura: nenhuma alteração, inclusão em ranking, crédito, bloqueio de carga ou correção da fonte.",
      "Contagens estruturais, não volumes ou vendas. Motivos podem se sobrepor.",
      "Sem manifesto de carga, não se atesta snapshot transacional ou mesmo painel de lojas. Comparações são estruturais por período/fonte.",
      "Não existe histórico persistido de versões do consolidado; nenhuma baseline foi fabricada ou gravada.",
    ],
  };
  if(selection.dataset!=="monthly"){
    try {
      const rows=await scan("market_brasil_retail",consolidatedColumns);
      const sources=["SCANTECH","VAREJO",...(rows.some(row=>!["SCANTECH","VAREJO"].includes(row.FONTE))?["UNSUPPORTED"]:[])];
      for(const source of sources){
        const subset=rows.filter(row=>source==="UNSUPPORTED"?!["SCANTECH","VAREJO"].includes(row.FONTE):row.FONTE===source);
        const snapshot=diagnoseRetailCoverage(subset,{dataset:"consolidated",source,period:null});
        report.snapshots.push(snapshot);report.comparisons.push(compareRetailCoverage(snapshot));
      }
    } catch {
      for(const source of ["SCANTECH","VAREJO"]){
        const snapshot=unavailable("consolidated",source,null);
        report.snapshots.push(snapshot);report.comparisons.push(compareRetailCoverage(snapshot));
      }
    }
  }
  if(selection.dataset!=="consolidated"){
    try {
      const index=await scan("market_ai_brasil_retail_mensal",'ANO,"MÊS","Código Barras SKU"');
      const periods=new Map<string,{year:number;labels:string[]}>();
      for(const row of index){
        const year=Number(row.ANO), month=retailMonth(row["MÊS"]);
        if(!Number.isInteger(year)||year<2000||year>2100||!month)throw new Error("retail_period_invalid");
        const key=`${year}-${String(month).padStart(2,"0")}`, existing=periods.get(key)??{year,labels:[]};
        if(!existing.labels.includes(String(row["MÊS"])))existing.labels.push(String(row["MÊS"]));
        periods.set(key,existing);
      }
      report.availablePeriods=[...periods.keys()].sort().reverse();
      const currentKey=selection.period??report.availablePeriods[0];
      const baselineKey=selection.baseline??report.availablePeriods.find(key=>currentKey&&key<currentKey);
      const readPeriod=async(key:string)=>{
        if(!periods.has(key))return unavailable("monthly","MENSAL",key);
        try{
          const raw=await scan("market_ai_brasil_retail_mensal",monthlyColumns,periods.get(key)!);
          // Metadata index and detail must agree, or the scan may span a concurrent reload.
          const expected=index.filter(row=>`${Number(row.ANO)}-${String(retailMonth(row["MÊS"])).padStart(2,"0")}`===key).length;
          if(raw.length!==expected)throw new Error("retail_reload_in_progress");
          return diagnoseRetailCoverage(monthlyDiagnosticRows(raw),{dataset:"monthly",source:"MENSAL",period:key});
        }catch{return unavailable("monthly","MENSAL",key);}
      };
      if(currentKey){
        const current=await readPeriod(currentKey), baseline=baselineKey?await readPeriod(baselineKey):undefined;
        report.snapshots.push(current);
        if(baseline && baseline.id!==current.id)report.snapshots.push(baseline);
        report.comparisons.push(compareRetailCoverage(current,baseline));
      }else{
        report.notices.push("Não há períodos mensais disponíveis; isso não é uma baseline de zero registros.");
      }
    }catch{
      const snapshot=unavailable("monthly","MENSAL",selection.period??null);
      report.snapshots.push(snapshot);report.comparisons.push(compareRetailCoverage(snapshot));
    }
  }
  return report;
}
