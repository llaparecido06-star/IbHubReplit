export const TAX_MODEL_VERSION = "2026-11-06.scenarios-2";
export const COST_REFERENCE_NOTE = "Seguro e despesas pré-preenchidos com o exemplo da aba Custeio Santa Catarina. Valores totais por carga, não por garrafa. Os valores em reais usam a referência de R$ 5,15/US$ da planilha e não acompanham automaticamente o câmbio ou o tamanho da carga. Revise conforme sua operação; zeros são valores do exemplo, não isenções.";
export const TAX_SOURCES = [
  { label: "CBS para 2027 — referência do TCU", url: "https://sites.tcu.gov.br/reforma-tributaria/visao-cbs-2027.html" },
  { label: "LC 214/2025, art. 69 — base da CBS/IBS", url: "https://normas.leg.br/?urn=urn:lex:br:federal:lei.complementar:2025-01-16;214!art69" },
  { label: "LC 214/2025, art. 434 — IS na importação", url: "https://normas.leg.br/?urn=urn:lex:br:federal:lei.complementar:2025-01-16;214!art434" },
] as const;
export const EDUCATION = [
  { title: "A reforma na prática", text: "O IVA Dual muda a composição dos tributos. Compare a mesma carga, câmbio e critério comercial para entender o efeito no caixa, no custo e no preço B2B." },
  { title: "Imposto Seletivo (IS)", text: "Nesta projeção, 11,6% para vinho padrão e 23,2% para Porto são hipóteses editáveis, não alíquotas oficiais confirmadas. Na importação ad valorem, a base inclui valor aduaneiro e II. O IS integra a base da CBS." },
  { title: "CBS e IBS", text: "A CBS substitui PIS/Cofins. Os 11,3% são referência estimada do TCU para 2027, sujeita à definição aplicável. A CBS/IBS é calculada por fora; informe o IBS da projeção, sem presumir alíquota zero." },
  { title: "ICMS e transição", text: "O ICMS é informado por você. A transição do IBS é gradual; o benefício catarinense não se aplica automaticamente a outras operações. Diferimento e créditos afetam caixa e custo de formas diferentes." },
] as const;

type Section = "core" | "costs" | "today" | "reform" | "credits" | "sale" | "ttd";
type Field = { key: string; label: string; section: Section; initial: string; kind: "money" | "rate" | "quantity"; hint?: string };
export const FIELDS = [
  { key: "fob", label: "Valor FOB por garrafa (US$)", section: "core", initial: "", kind: "money" },
  { key: "quantity", label: "Quantidade da carga (garrafas)", section: "core", initial: "", kind: "quantity" },
  { key: "freight", label: "Frete internacional total", section: "core", initial: "", kind: "money", hint: "Informe o total da carga na moeda selecionada. Zero precisa ser informado." },
  { key: "ii", label: "Imposto de Importação — II (%)", section: "core", initial: "", kind: "rate", hint: "Informe a alíquota da sua operação. Origem europeia ou sul-americana, sozinha, não comprova preferência ou isenção." },
  { key: "fx", label: "Dólar da negociação (R$/US$)", section: "core", initial: "", kind: "money", hint: "Cotação negociada, sem consulta ou substituição automática." },
  { key: "icms", label: "ICMS de entrada (%)", section: "core", initial: "", kind: "rate" },
  { key: "insurance", label: "Seguro internacional total (US$)", section: "costs", initial: "140,79", kind: "money", hint: "Exemplo: 0,3% de FOB + frete da carga da planilha. Valor fixo editável; ajuste ao seguro contratado." },
  { key: "origin", label: "Despesas de origem totais (US$)", section: "costs", initial: "250", kind: "money", hint: "Custos e taxas de origem do exemplo, por carga." },
  { key: "siscomex", label: "Siscomex total (R$)", section: "costs", initial: "156,71", kind: "money", hint: "Valor do exemplo, não uma tarifa universal. Revise conforme a declaração." },
  { key: "afrmm", label: "AFRMM sobre o frete (%)", section: "costs", initial: "0", kind: "rate", hint: "A planilha usa transporte rodoviário e percentual zero. Para frete marítimo, informe o percentual aplicável." },
  { key: "customsCharges", label: "Outros encargos tributáveis no desembaraço (R$)", section: "costs", initial: "0", kind: "money", hint: "Incluídos nas bases modeladas de CBS/IBS e ICMS. Não repetir despesas operacionais." },
  { key: "clearance", label: "Desembaraço e movimentação (R$)", section: "costs", initial: "702,98", kind: "money", hint: "Exemplo: SDA US$ 110 + ISPS US$ 26,50, convertidos a R$ 5,15. THC e desconsolidação zerados na planilha." },
  { key: "storage", label: "Armazenagem (R$)", section: "costs", initial: "515", kind: "money", hint: "Exemplo: serviços vinculados à armazenagem US$ 100 × R$ 5,15. Armazenagem/DTA e armazém alfandegado zerados." },
  { key: "broker", label: "Despachante (R$)", section: "costs", initial: "7725,00", kind: "money", hint: "Exemplo: US$ 250 × 6 DIs × R$ 5,15. Revise o número de declarações e os honorários." },
  { key: "logistics", label: "Logística nacional total (R$)", section: "costs", initial: "0", kind: "money", hint: "Devolução de contêiner zerada no exemplo. Acrescente os custos nacionais da sua operação." },
  { key: "documents", label: "Documentos e outras despesas não tributáveis (R$)", section: "costs", initial: "2610,96", kind: "money", hint: "Exemplo: LPCO R$ 154,50 + BL R$ 911,55 + documentos/IOF R$ 1.544,91. Não repetir em outros campos; revise o enquadramento tributário." },
  { key: "ipi", label: "IPI na importação hoje (%)", section: "today", initial: "6,5", kind: "rate" },
  { key: "pis", label: "PIS na importação hoje (%)", section: "today", initial: "2,1", kind: "rate" },
  { key: "cofins", label: "Cofins na importação hoje (%)", section: "today", initial: "9,65", kind: "rate" },
  { key: "is", label: "IS hipotético na reforma (%)", section: "reform", initial: "11,6", kind: "rate" },
  { key: "cbs", label: "CBS de referência na reforma (%)", section: "reform", initial: "11,3", kind: "rate" },
  { key: "ibs", label: "IBS da projeção 2027 (%)", section: "reform", initial: "", kind: "rate", hint: "Informe a hipótese de IBS, inclusive zero se justificável; vazio não significa isenção." },
  { key: "futureIpi", label: "IPI residual na importação 2027 (%)", section: "reform", initial: "", kind: "rate", hint: "Informe o enquadramento, inclusive zero quando aplicável. Não presumimos o tratamento do seu produto." },
  { key: "creditIpi", label: "Parcela recuperável do IPI pago (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "creditPis", label: "Parcela recuperável do PIS pago (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "creditCofins", label: "Parcela recuperável da Cofins paga (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "creditIcms", label: "Parcela recuperável do ICMS recolhido (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "creditCbs", label: "Parcela recuperável da CBS paga (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "creditIbs", label: "Parcela recuperável do IBS pago (%)", section: "credits", initial: "0", kind: "rate" },
  { key: "markup", label: "Markup ou margem desejada (%)", section: "sale", initial: "", kind: "rate" },
  { key: "currentPrice", label: "Seu preço atual por garrafa (R$) — opcional", section: "sale", initial: "", kind: "money", hint: "Referência informada, separada do preço calculado. Inclua os tributos cobrados no preço final." },
  { key: "saleIcms", label: "ICMS nominal da saída (%)", section: "sale", initial: "", kind: "rate", hint: "Tributação da venda, distinta do ICMS de entrada informado no início." },
  { key: "salePis", label: "PIS sobre venda hoje (%)", section: "sale", initial: "2,1", kind: "rate" },
  { key: "saleCofins", label: "Cofins sobre venda hoje (%)", section: "sale", initial: "9,65", kind: "rate" },
  { key: "saleIpi", label: "IPI por fora na venda hoje (%)", section: "sale", initial: "6,5", kind: "rate" },
  { key: "futureSaleIpi", label: "IPI residual por fora na venda 2027 (%)", section: "sale", initial: "", kind: "rate" },
  { key: "commission", label: "Comissão sobre a base de venda (%)", section: "sale", initial: "0", kind: "rate" },
  { key: "defer", label: "Parcela do ICMS de entrada diferida (%)", section: "ttd", initial: "", kind: "rate", hint: "Somente com benefício declarado. Diferimento não é crédito recuperável nem isenção." },
  { key: "saleEffectiveIcms", label: "Carga efetiva de ICMS na saída com benefício (%)", section: "ttd", initial: "", kind: "rate", hint: "Não é a alíquota nominal da nota. Informe conforme benefício efetivamente aplicável." },
] as const satisfies readonly Field[];
export type FieldKey = typeof FIELDS[number]["key"];
export interface CalculatorForm {
  fields: Record<FieldKey, string>;
  context: { country: string; ncm: string; iiJustification: string };
  freightCurrency: "USD" | "BRL";
  category: "standard" | "porto";
  icmsMode: "unknown" | "effective" | "nominal";
  regime: "unknown" | "regular" | "ttd";
  reformIcmsBasis: "unknown" | "excludeVat" | "includeVat";
  pricingMode: "markup" | "margin";
  reviewed: boolean;
}
export function createCalculatorForm(): CalculatorForm {
  return {
    fields: Object.fromEntries(FIELDS.map(f => [f.key, f.initial])) as Record<FieldKey, string>,
    context: { country: "", ncm: "", iiJustification: "" },
    freightCurrency: "USD", category: "standard", icmsMode: "unknown", regime: "unknown",
    reformIcmsBasis: "unknown", pricingMode: "markup", reviewed: false,
  };
}
export function icmsHelp(mode: CalculatorForm["icmsMode"]): string {
  if (mode === "effective") return "Informe a carga efetiva aplicável ao desembaraço desta operação, sobre a base sem o próprio ICMS; não a alíquota interestadual da venda.";
  if (mode === "nominal") return "Informe a alíquota nominal da entrada. O ICMS será calculado por dentro; não use aqui a carga efetiva do benefício ou a alíquota da venda.";
  return "Informe o ICMS da entrada no desembaraço da sua operação e escolha nos ajustes se o percentual é nominal ou carga efetiva. A saída é configurada separadamente.";
}
export const CONTEXT_FIELDS = [
  { key: "country", label: "País de origem — contexto opcional" },
  { key: "ncm", label: "NCM do produto — contexto opcional" },
  { key: "iiJustification", label: "Fundamento do II informado — contexto opcional" },
] as const;
export const SECTIONS: Record<Section, string> = {
  core: "Sua operação", costs: "Seguro e despesas", today: "Tributos atuais — exemplos da planilha",
  reform: "Hipóteses da reforma — 2027", credits: "Créditos recuperáveis — sem presunção",
  sale: "Formação do preço B2B", ttd: "Benefício estadual declarado",
};
