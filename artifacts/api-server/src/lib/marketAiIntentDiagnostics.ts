type MarketAiIntentTraceInput = {
  stage: string;
  source: string;
  intent: unknown;
  validationStatus?: string;
  previousIntentPresent: boolean;
  previousIntentMergeAttempted: boolean;
  pendingRevisionPresent: boolean;
  pendingClarificationPresent: boolean;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function stringValues(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Summarize the interpreter path without logging query text or filter values. */
export function summarizeMarketAiIntentTrace(input: MarketAiIntentTraceInput) {
  const intent = asRecord(input.intent);
  const dimensions = [
    ...(typeof intent.dimension === "string" ? [intent.dimension] : []),
    ...stringValues(intent.dimensions),
  ];
  const filterDimensions = Array.isArray(intent.filters)
    ? intent.filters
      .map(filter => asRecord(filter).dim)
      .filter((dimension): dimension is string => typeof dimension === "string")
    : [];

  return {
    stage: input.stage,
    source: input.source,
    action: typeof intent.action === "string" ? intent.action : "unknown",
    dimensions: [...new Set(dimensions)],
    filterDimensions: [...new Set(filterDimensions)],
    filterCount: Array.isArray(intent.filters) ? intent.filters.length : 0,
    hasPriceRange: intent.preco_min_usd != null || intent.preco_max_usd != null,
    hasPeriod: ["ano", "ano_inicio", "ano_fim", "mes", "mes_fim"]
      .some(field => intent[field] != null),
    hasMetric: intent.rank_by != null || intent.metric != null
      || stringValues(intent.metrics).length > 0,
    missingFieldCount: stringValues(intent.missing_fields).length,
    unsupportedFilterCount: stringValues(intent.unsupported_filters).length,
    validationStatus: input.validationStatus ?? null,
    previousIntentPresent: input.previousIntentPresent,
    previousIntentMergeAttempted: input.previousIntentMergeAttempted,
    pendingRevisionPresent: input.pendingRevisionPresent,
    pendingClarificationPresent: input.pendingClarificationPresent,
  };
}
