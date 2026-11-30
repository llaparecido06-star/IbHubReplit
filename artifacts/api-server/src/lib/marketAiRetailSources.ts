/** Physical contract confirmed by the read-only Retail inventory (2026-10-19).
 * Public labels are stable and deliberately do not identify the suppliers.
 */
export const RETAIL_PRODUCT_SOURCE_POLICY = {
  sources: ["SCANTECH", "VAREJO"],
  availability: "use_valid_sets",
  identity: "source_and_ean",
  presentation: "single_ranking_separate_records",
  limit: "global",
  merge_sources: false,
  missing_description_policy: "product_lists_omit_nameless_eans_with_warning",
  unvalidated_gtin14_policy: "consolidated_product_lists_omit_with_coverage",
  identity_conflict_policy: "consolidated_product_lists_omit_entire_identity_with_coverage",
} as const;

/** Brand/category aggregates are deliberately outside the product-source policy. */
export function retailExecutionUsesProductSources(execution: unknown): boolean {
  const calls = (execution as { tool_args?: Array<Record<string, unknown>> } | null)?.tool_args;
  return Array.isArray(calls) && calls.some(call =>
    call.tool === "search_retail_products" || call.tool === "query_retail_product_price_stats"
    || (["get_retail_stats", "query_retail_stats"].includes(String(call.tool))
      && call.result_kind !== "ranking" && typeof call.descricao === "string" && Boolean(call.descricao.trim())),
  );
}

export type RetailSource = typeof RETAIL_PRODUCT_SOURCE_POLICY.sources[number] | "MENSAL" | "YTD";
export type RetailSourceAttempt = {
  source: RetailSource;
  label: string;
  status: "data" | "empty" | "technical_failure" | "quality_refusal";
  result_count: number;
  result_eans: string[];
  excluded_description_eans?: string[];
  excluded_identity_eans?: string[];
  barcode_coverage?: { candidate_rows: number; excluded_gtin14_rows: number; excluded_invalid_identity_rows?: number };
};

type RetailExclusionEvidence = Pick<RetailSourceAttempt, "excluded_description_eans" | "excluded_identity_eans" | "barcode_coverage">;
export type RetailSourceResult = (
  | { status: "data"; rows: Array<Record<string, unknown>> }
  | { status: "empty" | "technical_failure" | "quality_refusal"; reason?: string }
) & RetailExclusionEvidence;

export function retailIdentityKey(row: Record<string, unknown>, identity: string): string {
  // Missing/unknown provenance is never interpreted as either known supplier.
  return JSON.stringify([String(row.FONTE ?? ""), identity]);
}

export async function queryIndependentRetailSources(
  args: Record<string, any>,
  query: (args: Record<string, any>) => Promise<RetailSourceResult>,
  emptyMessage: string,
  render: (rows: Array<Record<string, unknown>>) => string,
  timeoutMs = 30_000,
): Promise<string> {
  const monthly = Array.isArray(args._retailMonthlyRows);
  const ytd = Array.isArray(args._retailYtdRows);
  const sources: readonly RetailSource[] = monthly ? ["MENSAL"] : ytd ? ["YTD"] : RETAIL_PRODUCT_SOURCE_POLICY.sources;
  const results = await Promise.all(sources.map(async (source, index) => {
    const label = monthly ? "Mensal" : ytd ? "YTD JAN-NOV" : `Conjunto ${index === 0 ? "A" : "B"}`;
    // One deadline for the complete candidate + evidence scan of this source.
    const controller = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref();
    let result: RetailSourceResult;
    try {
      result = await Promise.race([
        query({ ...args, _retailSource: source, _retailSignal: signal }),
        new Promise<never>((_, reject) => signal.addEventListener("abort",
          () => reject(new Error("Retail source deadline")), { once: true })),
      ]);
    } catch {
      result = { status: "technical_failure" };
    } finally {
      clearTimeout(timer);
    }
    const attempt: RetailSourceAttempt = { source, label, status: result.status,
      result_count: result.status === "data" ? result.rows.length : 0,
      result_eans: result.status === "data" ? result.rows.map(row => String(row["CODIGO BARRA"])) : [],
      ...(result.excluded_description_eans?.length
        ? { excluded_description_eans: result.excluded_description_eans } : {}),
      ...(result.excluded_identity_eans?.length ? { excluded_identity_eans: result.excluded_identity_eans } : {}),
      ...(result.barcode_coverage ? { barcode_coverage: result.barcode_coverage } : {}),
    };
    return { ...attempt, result };
  }));
  (args._retailSourceAttempts as RetailSourceAttempt[] | undefined)?.push(
    ...results.map(({ result: _result, ...attempt }) => attempt),
  );
  const hasData = results.some(result => result.status === "data");
  if (!hasData && results.every(result => result.status === "empty")) return emptyMessage;
  const hasExclusions = (result: RetailSourceAttempt) => Boolean(result.excluded_description_eans?.length
    || result.excluded_identity_eans?.length || result.barcode_coverage?.excluded_gtin14_rows
    || result.barcode_coverage?.excluded_invalid_identity_rows);
  const limitedCoverage = results.filter(result => result.status !== "data" || hasExclusions(result)).map(result => {
    const codeCount = result.barcode_coverage?.excluded_gtin14_rows ?? 0;
    const invalidIdentityCount = result.barcode_coverage?.excluded_invalid_identity_rows ?? 0;
    const identityCount = result.excluded_identity_eans?.length ?? 0;
    const details = [
      ...(result.barcode_coverage ? [`${result.barcode_coverage.candidate_rows} ${result.barcode_coverage.candidate_rows === 1 ? "registro candidato avaliado" : "registros candidatos avaliados"}`] : []),
      ...(codeCount ? [`${codeCount} ${codeCount === 1 ? "registro com código de 14 dígitos excluído" : "registros com códigos de 14 dígitos excluídos"} (possíveis GTIN-14; embalagem ainda não validada)`] : []),
      ...(invalidIdentityCount ? [`${invalidIdentityCount} ${invalidIdentityCount === 1 ? "registro sem código de barras utilizável excluído" : "registros sem código de barras utilizável excluídos"}`] : []),
      ...(identityCount ? [`${identityCount} ${identityCount === 1 ? "identidade com cadastro ou descrição conflitante não foi incluída" : "identidades com cadastro ou descrição conflitante não foram incluídas"}`] : []),
    ];
    if (result.status === "data") {
      const count = result.excluded_description_eans?.length ?? 0;
      if (count) details.unshift(`${count} ${count === 1 ? "SKU sem descrição completa não foi incluído" : "SKUs sem descrição completa não foram incluídos"}`);
      details.push(`${result.result_count} ${result.result_count === 1 ? "SKU confirmado apto" : "SKUs confirmados aptos"} ao ranking; os demais registros foram validados`);
      return `${result.label}: ${details.join("; ")}.`;
    }
    const note = result.status === "empty" ? "sem registros correspondentes"
      : result.status === "technical_failure" ? "indisponível por falha técnica"
        : "identificação inconclusiva; nenhum registro desse conjunto foi incluído";
    return `${result.label}: ${note}.${details.length ? ` ${details.join("; ")}.` : ""}`;
  }).join(" ");
  if (!hasData) {
    // Keep detailed quality diagnostics only on a wholly non-delivering answer.
    const quality = results.find(item => item.result.status === "quality_refusal");
    const reason = quality && quality.result.status === "quality_refusal" ? quality.result.reason : undefined;
    return `${reason ?? "⚠️ FALHA NA CONSULTA. Nenhum conjunto pôde responder. Nenhum crédito será descontado."}\n${limitedCoverage}`;
  }
  const rows = results.flatMap(item => item.result.status === "data" ? item.result.rows : []);
  const incomplete = results.some(item => item.status === "technical_failure" || item.status === "quality_refusal"
    || hasExclusions(item));
  const warning = incomplete
    ? `**Resultado parcial. Cobertura limitada: não foi possível listar todos os SKUs/produtos deste recorte.** ${limitedCoverage}\n\n` : "";
  return `${warning}${render(rows)}\n\n${monthly ? "Ranking exclusivo do mês selecionado, sem somar o consolidado histórico."
    : ytd ? "Ranking exclusivo da fonte acumulada JAN-NOV, sem somar outras bases."
      : "Ranking único dos registros disponíveis, sem somar ou unificar registros de conjuntos diferentes."}${
    limitedCoverage && !incomplete ? ` Cobertura limitada. ${limitedCoverage}` : ""
  }`;
}
