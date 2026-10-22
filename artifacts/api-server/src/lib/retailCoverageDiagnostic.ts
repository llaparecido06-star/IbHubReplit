import { createHash } from "node:crypto";
import type { RetailCoverageSnapshot, RetailCoverageComparison, RetailPackagingAssessment, RetailUnitContract } from "@workspace/api-zod";
import { inspectRetailCommercialIdentity, inspectRetailEanQuality, retailEanKey, retailDescriptionIsMissing, selectRetailRowsForProductList } from "./marketAiRetailQuality.js";
import { monthlyNumber } from "./marketAiRetailMonthly.js";

type Row = Record<string, any>;
export const RETAIL_DIAGNOSTIC_VERSION = "retail-coverage-1";
const knownSources = ["SCANTECH", "VAREJO"];
const fold = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export const UNIT_CONTRACTS: RetailUnitContract[] = knownSources.map(source => ({
  source, version: `${RETAIL_DIAGNOSTIC_VERSION}:${source}:draft`, status: "Proposta; inclusão não habilitada",
  requirements: [
    "Preservar o código integral e a fonte. Dígito verificador não certifica identidade GS1.",
    "Confirmar identidade comercial com todas as observações do código na mesma fonte.",
    "Vincular o atestado ao fingerprint exato das evidências do código na carga; revisão exige nova validação.",
    "Caixa: quantidade de unidades × ml por unidade deve coincidir com TAM. EMBALAGEM.",
    "Garrafa: comprovar embalagem individual e volume declarado, não inferir pelo prefixo do GTIN.",
    `Obter atestado de unidade da fonte ${source} para GARRAFAS e PRECO RETAIL, vinculado aos códigos e ao contrato.`,
    "Nunca copiar preço ou quantidade de outro código/embalagem, nem misturar períodos.",
  ],
}));

/** Future verified source manifest, never accepted from HTTP query/body. No live attestations exist. */
export type RetailUnitAttestation = {
  source: string; version: string; verified: boolean; codes: string[];
  evidenceFingerprint: string;
  quantityField: "GARRAFAS"; priceField: "PRECO RETAIL";
  quantityUnit: "case" | "bottle"; priceUnit: "case" | "bottle";
};
export function retailUnitEvidenceFingerprint(rows: Row[]) {
  return createHash("sha256").update(JSON.stringify(rows.map(row=>JSON.stringify(
    Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b))))).sort())).digest("hex");
}
export function gtin14ChecksumValid(code: string) {
  if (!/^\d{14}$/.test(code)) return false;
  const sum = [...code.slice(0, -1)].reduce((n, digit, index) => n + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === Number(code[13]);
}
export function assessRetailPackaging(rows: Row[], attestation?: RetailUnitAttestation): RetailPackagingAssessment {
  const code = retailEanKey(rows[0]?.["CODIGO BARRA"]);
  const source = String(rows[0]?.FONTE ?? "");
  const { metadata, conflicts } = inspectRetailCommercialIdentity(rows);
  const description = String(metadata["DESCRICAO COMPLETA"] ?? "");
  const text = fold(`${description} ${metadata.TIPO ?? ""}`);
  const declared = monthlyNumber(metadata["TAM. EMBALAGEM"]);
  const declaredMl = Number.isFinite(declared) && declared > 0 ? declared : null;
  const pack = text.match(/\b(\d{1,3})\s*[X×]\s*(\d+(?:[.,]\d+)?)\s*(ML|L)\b/);
  const single = text.match(/\b(\d+(?:[.,]\d+)?)\s*(ML|L)\b/);
  const volume = (match: RegExpMatchArray, index: number) => monthlyNumber(match[index]) * (match[index + 1] === "L" ? 1000 : 1);
  const packUnits = pack ? Number(pack[1]) : null;
  const unitMl = pack ? volume(pack, 2) : single ? volume(single, 1) : null;
  const caseMarker = /\b(?:CAIXA|CX|PACK|FARDO)\b/.test(text);
  const explicitBottle = /\bGARRAFA\b/.test(text) && !caseMarker && !pack;
  const classification = caseMarker || pack ? "case" : explicitBottle ? "bottle" : "ambiguous";
  const blockers: string[] = [];
  const checksumValid = gtin14ChecksumValid(code);
  const identityConfirmed = rows.length > 0 && knownSources.includes(source)
    && rows.every(row => row.FONTE === source && retailEanKey(row["CODIGO BARRA"]) === code)
    && !conflicts.length && Boolean(description.trim())
    && ["MARCA", "FABRICANTE", "PAIS DE ORIGEM"].every(key =>
      Boolean(String(metadata[key] ?? "").trim()) && !/^(OUTROS|NAO INFORMADO|-)$/.test(fold(metadata[key]).trim()));
  if (!checksumValid) blockers.push("Dígito verificador GTIN-14 inválido.");
  if (!identityConfirmed) blockers.push("Identidade comercial incompleta, conflitante ou proveniência não confirmada.");
  const volumeConfirmed = declaredMl != null && unitMl != null
    && (classification === "case" ? Boolean(packUnits && packUnits > 1 && Math.abs(packUnits * unitMl - declaredMl) < .01)
      : classification === "bottle" && Math.abs(unitMl - declaredMl) < .01);
  if (!volumeConfirmed) blockers.push("Volume total e unidade comercial não comprovados pela descrição e embalagem.");
  const contract = UNIT_CONTRACTS.find(item => item.source === source);
  const attested = Boolean(attestation?.verified && attestation.source === source
    && attestation.version === contract?.version && attestation.codes.includes(code)
    && attestation.evidenceFingerprint === retailUnitEvidenceFingerprint(rows)
    && attestation.quantityField === "GARRAFAS" && attestation.priceField === "PRECO RETAIL"
    && attestation.quantityUnit === classification && attestation.priceUnit === classification);
  if (!attested) blockers.push("Falta atestado verificável da unidade de quantidade e preço por fonte e código.");
  const unitConfirmed = volumeConfirmed && attested;
  return { code, description, classification, declaredMl, packUnits, unitMl, checksumValid,
    identityConfirmed, unitConfirmed, proposedForInclusion: checksumValid && identityConfirmed && unitConfirmed, blockers };
}

export function monthlyDiagnosticRows(raw: Row[]): Row[] {
  return raw.map(row => ({
    FONTE: "MENSAL", "CODIGO BARRA": row["Código Barras SKU"],
    "DESCRICAO COMPLETA": row["Nome SKU"], MARCA: row["Marca SKU"], FABRICANTE: row.EMPRESA,
    "PAIS DE ORIGEM": row.ORIGEM, "TAM. EMBALAGEM": row["TAM. EMBALAGEM (ML)"],
    CATEGORIA: row.CATEGORIA, TIPO: row.TIPO, "FINO / MESA": row["FINO / MESA / SIDRA"],
    "NAC / IMP": row["NACIONAL / IMPORTADO"],
  }));
}
export function diagnoseRetailCoverage(rows: Row[], options: {
  dataset: "consolidated" | "monthly"; source: string; period: string | null;
}): RetailCoverageSnapshot {
  const { dataset, source, period } = options;
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const code = retailEanKey(row["CODIGO BARRA"]);
    const group = groups.get(code) ?? [];
    group.push(row);groups.set(code,group);
  }
  const gtinRows = rows.filter(row => /^\d{14}$/.test(retailEanKey(row["CODIGO BARRA"])));
  const supported = dataset === "monthly" ? source === "MENSAL" : knownSources.includes(source);
  const candidates = dataset === "consolidated"
    ? rows.filter(row => !/^\d{14}$/.test(retailEanKey(row["CODIGO BARRA"]))) : rows;
  const quality = inspectRetailEanQuality(rows);
  const remainingQuality = inspectRetailEanQuality(candidates);
  const selected = selectRetailRowsForProductList(candidates, { allowIdentityExclusions: dataset === "consolidated" });
  const monthlyDuplicates = dataset === "monthly" ? [...groups].filter(([, values]) => values.length > 1).map(([key]) => key) : [];
  const duplicateKeys = new Set(monthlyDuplicates);
  // The monthly read path refuses a whole period with any duplicate/invalid row.
  const monthlyRefused = dataset === "monthly" && (remainingQuality.issues.length > 0 || duplicateKeys.size > 0);
  const eligible = supported && !monthlyRefused ? selected.rows : [];
  // Diagnose commercial fields independently from barcode admission, including
  // GTIN-14. Never merge unrelated rows just because both have an invalid code.
  const commercial = [...groups].filter(([code])=>/^\d{8,14}$/.test(code)).map(([,values])=>({
    rows:values, evidence:inspectRetailCommercialIdentity(values),
  }));
  const conflicts=commercial.filter(item=>item.evidence.conflicts.some(field=>field!=="DESCRICAO COMPLETA"));
  const ambiguous=commercial.filter(item=>item.evidence.conflicts.includes("DESCRICAO COMPLETA"));
  const missingGroups=commercial.filter(item=>!item.evidence.conflicts.includes("DESCRICAO COMPLETA")
    && retailDescriptionIsMissing(item.evidence.metadata["DESCRICAO COMPLETA"]));
  const missingRows=rows.filter(row=>retailDescriptionIsMissing(row["DESCRICAO COMPLETA"])).length;
  const invalidRows=rows.filter(row=>!(dataset==="monthly"?/^\d{8,14}$/:/^\d{8,13}$/).test(retailEanKey(row["CODIGO BARRA"])));
  const reasons=[
    {code:"invalid_ean",label:"Código fora do contrato de leitura (GTIN-14 excluído no consolidado)",
      rows:invalidRows.length,groups:new Set(invalidRows.map(row=>retailEanKey(row["CODIGO BARRA"]))).size},
    {code:"identity_conflict",label:"Cadastro comercial conflitante",rows:conflicts.reduce((n,item)=>n+item.rows.length,0),groups:conflicts.length},
    {code:"description_ambiguity",label:"Descrições divergentes",rows:ambiguous.reduce((n,item)=>n+item.rows.length,0),groups:ambiguous.length},
    {code:"missing_description",label:"Linhas com descrição ausente / grupos sem nenhuma descrição",
      rows:missingRows,groups:missingGroups.length},
  ];
  const counts = {
    rows: rows.length, distinctCodes: groups.size,
    unvalidatedCodeRows: quality.summary.invalidEanRows,
    invalidCodeRows: rows.filter(row => !/^\d{8,14}$/.test(retailEanKey(row["CODIGO BARRA"]))).length,
    gtin14Rows: gtinRows.length,
    identityConflictGroups: conflicts.length,
    ambiguousDescriptionGroups: ambiguous.length,
    missingDescriptionGroups: missingGroups.length,
    missingDescriptionRows: missingRows,
    eligibleProductRows: eligible.length, eligibleProductGroups: new Set(eligible.map(row => retailEanKey(row["CODIGO BARRA"]))).size,
    excludedRows: rows.length - eligible.length,
    coveragePct: rows.length ? Number((100 * eligible.length / rows.length).toFixed(2)) : 0,
    monthlyDuplicateGroups: duplicateKeys.size,
  };
  const allPackaging = dataset === "consolidated" ? [...groups].filter(([code]) => /^\d{14}$/.test(code))
    .sort(([a],[b]) => a.localeCompare(b)).map(([, values]) => assessRetailPackaging(values)) : [];
  const packaging=allPackaging.slice(0,100);
  Object.assign(counts,{
    gtin14Groups:allPackaging.length,gtin14CaseCandidates:allPackaging.filter(p=>p.classification==="case").length,
    gtin14BottleCandidates:allPackaging.filter(p=>p.classification==="bottle").length,
    gtin14Ambiguous:allPackaging.filter(p=>p.classification==="ambiguous").length,
    gtin14ChecksumInvalidGroups:allPackaging.filter(p=>!p.checksumValid).length,
    gtin14IdentityUnconfirmedGroups:allPackaging.filter(p=>!p.identityConfirmed).length,
    gtin14UnitUnconfirmedGroups:allPackaging.filter(p=>!p.unitConfirmed).length,
    gtin14ProposedGroups:allPackaging.filter(p=>p.proposedForInclusion).length,
    packagingSampleGroups:packaging.length,
  });
  const fingerprint=retailUnitEvidenceFingerprint(rows);
  return {
    id: `${dataset}:${source}:${period ?? "24m"}`, dataset, source, period,
    contractVersion: `${RETAIL_DIAGNOSTIC_VERSION}:${dataset}:${source}`, complete: true, fingerprint, counts, reasons, packaging,
    notices: [
      "Qualidade de cadastro, não vendas. Motivos podem se sobrepor; não some suas contagens.",
      "Cobertura estrutural antes dos filtros de preço e da consulta; não é previsão exata de resultados de uma pesquisa.",
      ...(dataset === "consolidated" ? ["Consolidado sem detalhe mensal e sem histórico de versões/cargas verificável.",
        "Todos os grupos GTIN-14 foram avaliados. Detalhamento limitado a 100 códigos por fonte; contagens são integrais. Nenhuma inclusão habilitada."] : ["Período mensal separado do consolidado; duplicatas ou falhas de identidade impedem a leitura normal do período."]),
      ...(!supported ? ["Proveniência não suportada; não há produtos liberados pelo contrato atual."] : []),
    ],
  };
}

export function compareRetailCoverage(current: RetailCoverageSnapshot, baseline?: RetailCoverageSnapshot): RetailCoverageComparison {
  const base = { snapshotId: current.id, baselineId: baseline?.id ?? null, changes: [] };
  if(!current.complete)return {...base,status:"incompatible",reason:"Fonte indisponível ou leitura incompleta; não há contagens confiáveis para comparar."};
  if (!baseline) return { ...base, status: "no_baseline",
    reason: current.dataset === "consolidated" ? "Não há versão histórica verificável desta carga consolidada. Não compare com a base mensal."
      : "Não existe um período anterior comparável disponível; ausência de baseline não significa variação zero." };
  const metrics = ["rows","unvalidatedCodeRows","identityConflictGroups","ambiguousDescriptionGroups",
    "missingDescriptionGroups","missingDescriptionRows","excludedRows","coveragePct"];
  if (!current.complete || !baseline.complete || current.dataset !== "monthly" || baseline.dataset !== "monthly"
    || current.source !== baseline.source || current.contractVersion !== baseline.contractVersion
    || !current.period || !baseline.period || baseline.period >= current.period
    || current.counts.rows<=0 || baseline.counts.rows<=0
    || metrics.some(metric=>!Number.isFinite(current.counts[metric])||!Number.isFinite(baseline.counts[metric]))) {
    return { ...base, status:"incompatible", reason:"Fonte, contrato, completude ou ordem dos períodos incompatível; comparação não realizada." };
  }
  return { ...base, status:"comparable",
    reason:"Qualidade estrutural entre períodos da mesma tabela/fonte e contrato. Não mede vendas nem garante o mesmo painel de lojas. Cobertura varia em pontos percentuais.",
    changes: metrics.map(metric => ({ metric, current: current.counts[metric] ?? 0, baseline: baseline.counts[metric] ?? 0,
      delta: Number(((current.counts[metric] ?? 0) - (baseline.counts[metric] ?? 0)).toFixed(2)) })),
  };
}
