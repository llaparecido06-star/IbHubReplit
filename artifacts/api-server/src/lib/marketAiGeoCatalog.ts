import { createSupabaseClient as createClient } from "./supabase.js";
import type { RawMarketQueryIntent } from "./marketAiIntent.js";
import type { BrasilImportsEntityCatalogTerm } from "./marketAiEntityCatalog.js";
import { brasilImportsGeographicActorPhrase } from "./marketAiCommercialActors.js";
import { requestedCommercialDimension } from "./marketAiRequestedAnswer.js";

export type BrasilImportsGeographyDimension = "regiao" | "doc";

export interface BrasilImportsGeographyCatalogTerm {
  dimension: BrasilImportsGeographyDimension;
  display_value: string;
  normalized_value: string;
}

export interface BrasilImportsGeographyCatalogResolution {
  status: "none" | "ready" | "ambiguous";
  terms: BrasilImportsGeographyCatalogTerm[];
  intent: RawMarketQueryIntent;
}

export interface BrasilImportsGeographyChoice {
  dimension: BrasilImportsGeographyDimension;
  display_value: string;
  normalized_value: string;
}

const GEOGRAPHY_DIMENSIONS = new Set(["regiao", "doc", "subregiao"]);

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  { auth: { autoRefreshToken: false, persistSession: false } },
);

// A database trigger refreshes source terms after every load. Keep this cache
// short so a newly loaded REGIAO/DOC value is recognized promptly.
const CACHE_TTL_MS = 60 * 1000;
let catalogCache: { at: number; terms: BrasilImportsGeographyCatalogTerm[] } | null = null;

/**
 * Mirrors the database catalog normalization: accents, punctuation, casing and
 * repeated whitespace must not change recognition of a stored place name.
 */
export function normalizeBrasilImportsGeographyTerm(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function isStandaloneTermInQuestion(question: string, normalizedTerm: string): boolean {
  if (normalizedTerm.length < 3) return false;
  const paddedQuestion = ` ${normalizeBrasilImportsGeographyTerm(question)} `;
  return paddedQuestion.includes(` ${normalizedTerm} `);
}

/**
 * A named place is a scope, not the thing the user wants ranked. The
 * interpreter can incorrectly return `regiao` or `doc` as both a ranking
 * dimension and a filter for phrases such as "rótulos da região de
 * Languedoc". Resolve the requested commercial entity deterministically once
 * the real geography catalog recognizes the place.
 */
function requestedBrasilImportsEntityDimension(question: string): string | null {
  const requestedRole = requestedCommercialDimension(question);
  if (requestedRole) return requestedRole;
  const normalized = normalizeBrasilImportsGeographyTerm(question);
  if (/\b(?:rotulo|rotulos|label|labels)\b/.test(normalized)) return "rotulo";
  if (/\b(?:distribuidor|distribuidores|importador|importadores)\b/.test(normalized)) return "distribuidor";
  if (/\b(?:produtor|produtores|fabricante|fabricantes|marca|marcas)\b/.test(normalized)) return "produtor";
  if (
    /\b(?:em\s+)?quais\s+(?:as\s+)?(?:principais\s+)?regioes\b/.test(normalized)
    || /\branquear\s+(?:as\s+)?(?:principais\s+)?regioes\b/.test(normalized)
  ) return "regiao";
  if (/\b(?:doc|docs|denominacao|denominacoes)\b/.test(normalized)) return "doc";
  if (/\btipos?\s+de\s+vinho\b/.test(normalized)) return "doc";
  return null;
}

function explicitlyNamesGeographyDimension(question: string): boolean {
  return /\b(?:regiao|regioes|doc|docs|denominacao|denominacoes)\b/.test(
    normalizeBrasilImportsGeographyTerm(question),
  );
}

/**
 * When the catalog table is temporarily unavailable, preserve accuracy by
 * asking the user which physical column they mean instead of trusting the
 * model's initial guess. This is only used for a bare place name; explicit
 * "Região" and "DOC" wording already tells us the intended column.
 */
export function inferBrasilImportsGeographyChoice(
  intent: RawMarketQueryIntent,
  question: string,
): BrasilImportsGeographyChoice[] {
  if (explicitlyNamesGeographyDimension(question)) return [];
  const candidates = (intent.filters ?? [])
    .filter(filter => GEOGRAPHY_DIMENSIONS.has(String(filter.dim ?? "")))
    .map(filter => String(filter.val ?? "").trim())
    .filter(Boolean);
  const distinctCandidates = [...new Set(candidates.map(normalizeBrasilImportsGeographyTerm))];
  if (distinctCandidates.length !== 1) return [];

  const displayValue = candidates.find(value =>
    normalizeBrasilImportsGeographyTerm(value) === distinctCandidates[0],
  )!;
  return (["regiao", "doc"] as const).map(dimension => ({
    dimension,
    display_value: displayValue,
    normalized_value: distinctCandidates[0],
  }));
}

/**
 * Rebuilds the original ranking with a geography dimension explicitly chosen
 * by the user. The named place is always a filter; rótulos, marcas and
 * importadores remain the dimensions being ranked.
 */
export function applyBrasilImportsGeographyChoice(
  intent: RawMarketQueryIntent,
  question: string,
  choice: BrasilImportsGeographyChoice,
): RawMarketQueryIntent {
  intent = applyBrasilImportsGeographyCatalog(intent, question, [choice]).intent;
  const filters = (intent.filters ?? []).filter(filter =>
    !GEOGRAPHY_DIMENSIONS.has(String(filter.dim ?? "")),
  );
  filters.push({ dim: choice.dimension, val: choice.display_value });

  const entityDimension = requestedBrasilImportsEntityDimension(question);
  const removeFilterDimensions = [
    ...new Set([
      ...(intent.remove_filter_dimensions ?? []),
      "tipo",
      choice.dimension === "regiao" ? "doc" : "regiao",
    ]),
  ];
  return {
    ...intent,
    action: entityDimension ? "ranking" : intent.action,
    ...(entityDimension ? { dimension: entityDimension, dimensions: [entityDimension] } : {}),
    filters,
    remove_filter_dimensions: removeFilterDimensions,
    confidence: Math.max(intent.confidence ?? 0, 1),
    ambiguities: [],
    clarification: null,
  };
}

/**
 * Finds the most specific known catalog entries written in a question. When a
 * name exists in both source columns, the caller must ask for clarification;
 * silently choosing a column would produce an incorrect scope.
 */
export function resolveBrasilImportsGeographyTerms(
  question: string,
  terms: BrasilImportsGeographyCatalogTerm[],
): BrasilImportsGeographyCatalogTerm[] {
  const candidates = terms
    .filter(term => isStandaloneTermInQuestion(question, term.normalized_value))
    .sort((a, b) => b.normalized_value.length - a.normalized_value.length);
  const accepted: BrasilImportsGeographyCatalogTerm[] = [];

  for (const candidate of candidates) {
    const alreadyCovered = accepted.some(term =>
      term.normalized_value !== candidate.normalized_value
      && term.normalized_value.includes(candidate.normalized_value),
    );
    if (!alreadyCovered) accepted.push(candidate);
  }

  return accepted.filter((term, index) =>
    accepted.findIndex(other =>
      other.dimension === term.dimension && other.normalized_value === term.normalized_value,
    ) === index,
  );
}

/**
 * Adds a real geography constraint to an interpreted ranking. Catalog matches
 * override only a model-provided geography filter for the same named place; all
 * other validated user filters are kept untouched.
 */
export function applyBrasilImportsGeographyCatalog(
  intent: RawMarketQueryIntent,
  question: string,
  terms: BrasilImportsGeographyCatalogTerm[],
  commercialTerms?: BrasilImportsEntityCatalogTerm[],
): BrasilImportsGeographyCatalogResolution {
  const entityDimension = requestedBrasilImportsEntityDimension(question);
  if (intent.action !== "ranking" && !entityDimension) return { status: "none", terms: [], intent };
  const entityFilters = (intent.filters ?? [])
    .filter(filter => ["rotulo", "marca", "produtor", "distribuidor", "importador"]
      .includes(String(filter.dim ?? "")));
  const normalizedQuestion = normalizeBrasilImportsGeographyTerm(question);
  const explicitAxis = (term: BrasilImportsGeographyCatalogTerm) =>
    new RegExp(`\\b${term.dimension === "regiao" ? "(?:regiao|regioes)" : "(?:doc|denominacao|denominacoes)"} (?:de |do |da )?${term.normalized_value}(?: |$)`)
      .test(normalizedQuestion);
  const explicitScope = (term: BrasilImportsGeographyCatalogTerm) =>
    new RegExp(`\\b(?:regiao|regioes|doc|denominacao|denominacoes) (?:de |do |da )?${term.normalized_value}(?: |$)`)
      .test(normalizedQuestion);
  const geographicActor = (filter: NonNullable<RawMarketQueryIntent["filters"]>[number], term: BrasilImportsGeographyCatalogTerm) => {
    const value = normalizeBrasilImportsGeographyTerm(filter.val);
    const phrase = brasilImportsGeographicActorPhrase(filter.val);
    if (value !== term.normalized_value
      && normalizeBrasilImportsGeographyTerm(phrase) !== term.normalized_value) return false;
    const role = ["produtor", "marca"].includes(filter.dim)
      ? "(?:produtor|produtora|marca|exportador|vinicola|bodega|fabricante)"
      : ["distribuidor", "importador"].includes(filter.dim)
        ? "(?:distribuidor|distribuidora|importador|importadora)" : "(?:rotulo|label|vinho)";
    // Explicitly named companies/labels remain commercial even when their
    // entire name happens to equal a place or a geography-shaped phrase.
    if (new RegExp(`\\b${role} (?:e |de |do |da )?${value}(?: |$)`).test(normalizedQuestion)) return false;
    const dimension = filter.dim === "marca" ? "produtor" : filter.dim === "importador" ? "distribuidor" : filter.dim;
    const knownCompany = commercialTerms?.some(candidate => candidate.dimension === dimension
      && [candidate.normalized_value, ...(candidate.match_values ?? [])].includes(value));
    return Boolean(phrase || explicitScope(term) || (commercialTerms && !knownCompany));
  };
  let matches = resolveBrasilImportsGeographyTerms(question, terms).filter(term =>
    // A catalog term can also be part of a commercial entity name. For
    // example, TORO is a real region but "Concha y Toro" is a producer. Once
    // the validated intent has captured that full entity, its words must not
    // be added again as geography filters.
    explicitScope(term) || !entityFilters.some(filter =>
      ` ${normalizeBrasilImportsGeographyTerm(filter.val)} `.includes(` ${term.normalized_value} `)
      && !geographicActor(filter, term))
  );
  if (!matches.length) return { status: "none", terms: [], intent };
  // An explicit Região/DOC cue resolves a name present on both physical axes.
  matches = matches.filter(term => explicitAxis(term) || !matches.some(other =>
    other.normalized_value === term.normalized_value && other.dimension !== term.dimension
    && explicitAxis(other)));
  const cleanedIntent = {
    ...intent,
    filters: (intent.filters ?? []).filter(filter => !matches.some(term => geographicActor(filter, term))),
  };

  const dimensionsByName = new Map<string, Set<BrasilImportsGeographyDimension>>();
  for (const term of matches) {
    const dimensions = dimensionsByName.get(term.normalized_value) ?? new Set<BrasilImportsGeographyDimension>();
    dimensions.add(term.dimension);
    dimensionsByName.set(term.normalized_value, dimensions);
  }
  if ([...dimensionsByName].some(([name, dimensions]) => dimensions.size > 1
    && !matches.filter(term => term.normalized_value === name).every(explicitAxis))) {
    return { status: "ambiguous", terms: matches, intent: cleanedIntent };
  }

  const uniqueDimensions = new Set(matches.map(term => term.dimension));
  if (uniqueDimensions.size > 1) {
    // A single Brasil Imports ranking has one value per dimension. Two distinct
    // recognized dimensions can be combined safely, but multiple values of one
    // dimension must be clarified rather than silently choosing one.
    const byDimension = new Map<BrasilImportsGeographyDimension, Set<string>>();
    for (const term of matches) {
      const values = byDimension.get(term.dimension) ?? new Set<string>();
      values.add(term.normalized_value);
      byDimension.set(term.dimension, values);
    }
    if ([...byDimension.values()].some(values => values.size > 1)) {
      return { status: "ambiguous", terms: matches, intent: cleanedIntent };
    }
  }

  let filters = [...cleanedIntent.filters];
  const isGeographyFollowUp = /^(?:e|tambem|agora|entao|apenas|somente|nao|corrij[ao]|corrigir|altere|troque|mude)\b/.test(normalizedQuestion);
  const namesBothAxes = /\b(?:regiao|regioes)\b/.test(normalizedQuestion)
    && /\b(?:doc|denominacao|denominacoes)\b/.test(normalizedQuestion);
  // "E do Alentejo?" changes the geographic scope. Do not retain a DOC from
  // the preceding question unless the follow-up explicitly names both axes.
  if (isGeographyFollowUp && matches.length === 1 && !namesBothAxes) {
    filters = filters.filter(filter => !["regiao", "doc", "subregiao"].includes(String(filter.dim ?? "")));
  }
  for (const term of matches) {
    // Models sometimes place a recognized wine geography in `tipo`, notably
    // for "tipos de vinho da Toscana". Once the catalog proves that value is
    // a Região or DOC, discard the stale classification before adding the
    // physical geography filter.
    filters = filters.filter(filter =>
      !(String(filter.dim ?? "") === "tipo"
        && normalizeBrasilImportsGeographyTerm(filter.val) === term.normalized_value)
    );
    const existingIndex = filters.findIndex(filter => filter.dim === term.dimension
      || (GEOGRAPHY_DIMENSIONS.has(filter.dim)
        && normalizeBrasilImportsGeographyTerm(filter.val) === term.normalized_value));
    if (existingIndex >= 0) {
      filters[existingIndex] = { dim: term.dimension, val: term.display_value };
      continue;
    }
    if (!filters.some(filter => filter.dim === term.dimension)) {
      filters.push({ dim: term.dimension, val: term.display_value });
    }
  }
  const resolvedIntent = entityDimension
    ? {
      ...intent,
      action: "ranking" as const,
      dimension: entityDimension,
      dimensions: [entityDimension],
      filters,
    }
    : { ...intent, filters };

  return {
    status: "ready",
    terms: matches,
    intent: resolvedIntent,
  };
}

/**
 * Protects the follow-up flow even while v165 is still waiting to be applied
 * in Supabase. The intent interpreter already identifies the newly mentioned
 * geography; on a short "E do X?" continuation, that new axis replaces the
 * previous geography rather than inheriting the other axis.
 */
export function replaceStaleBrasilImportsGeographyOnFollowUp(
  mergedIntent: RawMarketQueryIntent,
  incomingIntent: RawMarketQueryIntent,
  question: string,
): RawMarketQueryIntent {
  if (mergedIntent.action !== "ranking" || incomingIntent.action !== "ranking") return mergedIntent;
  const normalizedQuestion = normalizeBrasilImportsGeographyTerm(question);
  if (!/^(?:e|tambem|agora|entao|então)\b/.test(normalizedQuestion)) return mergedIntent;
  if (/\b(?:regiao|regioes|doc|docs|denominacao|denominacoes)\b/.test(normalizedQuestion)) return mergedIntent;

  const incomingGeoFilters = (incomingIntent.filters ?? []).filter(filter =>
    GEOGRAPHY_DIMENSIONS.has(String(filter.dim ?? "")),
  );
  const incomingDimensions = new Set(incomingGeoFilters.map(filter =>
    String(filter.dim ?? "") === "subregiao" ? "doc" : String(filter.dim ?? ""),
  ));
  if (incomingDimensions.size !== 1) return mergedIntent;
  const [newDimension] = [...incomingDimensions];
  return {
    ...mergedIntent,
    filters: (mergedIntent.filters ?? []).filter(filter => {
      const dimension = String(filter.dim ?? "") === "subregiao" ? "doc" : String(filter.dim ?? "");
      return !GEOGRAPHY_DIMENSIONS.has(dimension) || dimension === newDimension;
    }),
  };
}

export async function getBrasilImportsGeographyCatalog(): Promise<BrasilImportsGeographyCatalogTerm[]> {
  if (catalogCache && Date.now() - catalogCache.at < CACHE_TTL_MS) {
    return catalogCache.terms;
  }
  const { data, error } = await supabaseAdmin
    .from("market_ai_brasil_imports_geography_catalog" as any)
    .select("dimension, display_value, normalized_value")
    .in("dimension", ["regiao", "doc"])
    .limit(10_000);
  if (error) throw error;

  const terms = ((data as Array<Record<string, unknown>> | null) ?? [])
    .map(row => ({
      dimension: row.dimension === "doc" ? "doc" : row.dimension === "regiao" ? "regiao" : null,
      display_value: String(row.display_value ?? "").trim(),
      normalized_value: normalizeBrasilImportsGeographyTerm(row.normalized_value ?? row.display_value),
    }))
    .filter((term): term is BrasilImportsGeographyCatalogTerm =>
      term.dimension !== null && term.display_value.length > 0 && term.normalized_value.length > 0,
    );
  catalogCache = { at: Date.now(), terms };
  return terms;
}