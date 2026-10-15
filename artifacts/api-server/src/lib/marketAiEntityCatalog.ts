import { createSupabaseClient as createClient } from "./supabase.js";
import type { MarketIntentFilter, RawMarketQueryIntent } from "./marketAiIntent.js";
import { brasilImportsDomainBrand, extractBrasilImportsCommercialActors } from "./marketAiCommercialActors.js";

export type BrasilImportsEntityDimension =
  | "pais_origem" | "distribuidor" | "regiao" | "doc" | "produtor" | "rotulo";

export interface BrasilImportsEntityCatalogTerm {
  dimension: BrasilImportsEntityDimension;
  display_value: string;
  normalized_value: string;
  match_values?: string[];
}

export interface BrasilImportsQuestionCatalogMatch {
  text: string;
  dimension: BrasilImportsEntityDimension;
  display_value: string;
  normalized_value: string;
}

export interface BrasilImportsQuestionCatalogResolution {
  matches: BrasilImportsQuestionCatalogMatch[];
  prompt_context: string;
}

const DIMENSION_ALIASES: Record<string, BrasilImportsEntityDimension | undefined> = {
  pais_origem: "pais_origem",
  importador: "distribuidor",
  distribuidor: "distribuidor",
  regiao: "regiao",
  subregiao: "doc",
  doc: "doc",
  marca: "produtor",
  produtor: "produtor",
  rotulo: "rotulo",
};

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const CACHE_TTL_MS = 60 * 1000;
let cache: { at: number; terms: BrasilImportsEntityCatalogTerm[] } | null = null;

export function normalizeBrasilImportsEntityTerm(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex++) {
    let diagonal = previous[0];
    previous[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex++) {
      const above = previous[rightIndex];
      previous[rightIndex] = Math.min(
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + 1,
        diagonal + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[right.length];
}

export function brasilImportsEntitySimilarity(left: string, right: string): number {
  const normalizedLeft = normalizeBrasilImportsEntityTerm(left);
  const normalizedRight = normalizeBrasilImportsEntityTerm(right);
  const longest = Math.max(normalizedLeft.length, normalizedRight.length);
  if (!longest) return 1;
  return 1 - editDistance(normalizedLeft, normalizedRight) / longest;
}

export function resolveBrasilImportsEntityFilter(
  filter: MarketIntentFilter,
  terms: BrasilImportsEntityCatalogTerm[],
): MarketIntentFilter {
  const dimension = DIMENSION_ALIASES[filter.dim];
  if (!dimension) return filter;
  const input = normalizeBrasilImportsEntityTerm(filter.val);
  if (!input) return filter;
  const candidates = terms.filter(term => term.dimension === dimension);
  const exact = candidates.find(term =>
    [term.normalized_value, ...(term.match_values ?? [])].includes(input)
  );
  if (exact) return { dim: dimension, val: exact.display_value };
  if (dimension === "distribuidor" || dimension === "produtor") {
    const brand = brasilImportsDomainBrand(filter.val);
    if (brand) {
      const normalizedBrand = normalizeBrasilImportsEntityTerm(brand);
      const matches = candidates.filter(term =>
        [term.normalized_value, ...(term.match_values ?? [])].includes(normalizedBrand)
      );
      if (matches.length === 1) return { dim: dimension, val: matches[0].display_value };
      // Do not fuzzy-match a domain to a different similarly named company.
      return { dim: dimension, val: filter.val };
    }
  }
  const withoutCountryQualifier = input.replace(
    /\s+(?:brasil|brazil|argentina|chile|uruguai|uruguay|portugal|italia|italy|franca|france|espanha|spain|alemanha|germany)$/i,
    "",
  ).trim();
  if (withoutCountryQualifier !== input && withoutCountryQualifier.length >= 3) {
    const qualifiedMatches = candidates.filter(term =>
      [term.normalized_value, ...(term.match_values ?? [])].includes(withoutCountryQualifier)
    );
    if (qualifiedMatches.length === 1) {
      return { dim: dimension, val: qualifiedMatches[0].display_value };
    }
  }
  if (input.length < 5) return { dim: dimension, val: filter.val };

  const ranked = candidates
    .filter(term => {
      const values = [term.normalized_value, ...(term.match_values ?? [])];
      return values.some(value =>
        value[0] === input[0] && Math.abs(value.length - input.length) <= 3
      );
    })
    .map(term => ({
      term,
      score: Math.max(...[term.normalized_value, ...(term.match_values ?? [])]
        .map(value => brasilImportsEntitySimilarity(input, value))),
    }))
    .sort((left, right) => right.score - left.score);
  const best = ranked[0];
  const runnerUp = ranked[1];
  if (best && best.score >= 0.87 && (!runnerUp || best.score - runnerUp.score >= 0.08)) {
    return { dim: dimension, val: best.term.display_value };
  }
  return { dim: dimension, val: filter.val };
}

export function applyBrasilImportsEntityCatalog(
  intent: RawMarketQueryIntent,
  terms: BrasilImportsEntityCatalogTerm[],
): RawMarketQueryIntent {
  return {
    ...intent,
    filters: intent.filters?.map(filter =>
      filter.op === "contains" ? filter : resolveBrasilImportsEntityFilter(filter, terms)
    ),
    or_filters: intent.or_filters?.map(filter => resolveBrasilImportsEntityFilter(filter, terms)),
  };
}

const UNSAFE_GENERIC_TERMS = new Set([
  "outros", "vinho", "vinhos", "branco", "tinto", "rose", "espumante",
]);

function standaloneInQuestion(question: string, value: string): boolean {
  if (value.length < 4 || UNSAFE_GENERIC_TERMS.has(value)) return false;
  return ` ${question} `.includes(` ${value} `);
}

function questionAllowsCommercialDimension(
  question: string,
  dimension: BrasilImportsEntityDimension,
): boolean {
  if (dimension === "pais_origem") return true;
  if (dimension === "distribuidor") {
    return /\b(?:distribuidor|importador|supermercado|varejista)\b/.test(question);
  }
  if (dimension === "produtor") {
    return /\b(?:produtor|exportador|vinicola|bodega|fabricante|marca)\b/.test(question);
  }
  if (dimension === "rotulo") {
    return /\b(?:rotulo|vinho|label|produto)\b/.test(question);
  }
  // Geography already has a dedicated ambiguity resolver.
  return false;
}

/**
 * Finds only high-safety, literal facts before the model runs. Confirmed aliases
 * may match directly; catalog values for commercial entities require a nearby
 * dimension cue so a word inside a company/label cannot become a false filter.
 */
export function resolveBrasilImportsQuestionAgainstCatalog(
  question: string,
  terms: BrasilImportsEntityCatalogTerm[],
): BrasilImportsQuestionCatalogResolution {
  const normalizedQuestion = normalizeBrasilImportsEntityTerm(question);
  const candidates = terms.flatMap(term => {
    const aliases = term.match_values ?? [];
    const values = [
      ...aliases.map(value => ({ value, alias: true })),
      { value: term.normalized_value, alias: false },
    ];
    return values
      .filter(({ value, alias }) =>
        standaloneInQuestion(normalizedQuestion, value)
        && (alias || questionAllowsCommercialDimension(normalizedQuestion, term.dimension))
      )
      .map(({ value }) => ({
        text: value,
        dimension: term.dimension,
        display_value: term.display_value,
        normalized_value: term.normalized_value,
      }));
  }).sort((left, right) => right.text.length - left.text.length);

  const accepted: BrasilImportsQuestionCatalogMatch[] = [];
  for (const candidate of candidates) {
    if (accepted.some(match =>
      match.dimension === candidate.dimension
      && ` ${match.text} `.includes(` ${candidate.text} `)
    )) continue;
    accepted.push(candidate);
  }
  const unique = accepted.filter((match, index) =>
    accepted.findIndex(other =>
      other.dimension === match.dimension
      && other.normalized_value === match.normalized_value
    ) === index
  );
  const byDimension = new Map<BrasilImportsEntityDimension, BrasilImportsQuestionCatalogMatch[]>();
  for (const match of unique) {
    const group = byDimension.get(match.dimension) ?? [];
    group.push(match);
    byDimension.set(match.dimension, group);
  }
  // Multiple values of one dimension can mean an OR request. Leave that choice
  // to the interpreter instead of forcing invalid AND filters.
  const confirmed = unique.filter(match => byDimension.get(match.dimension)?.length === 1);
  // These roles come from commercial syntax, not a global search for words in
  // the question. Resolve domain-shaped company names before the model runs.
  for (const actor of extractBrasilImportsCommercialActors(question)) {
    const resolved = resolveBrasilImportsEntityFilter(actor, terms);
    const term = terms.find(candidate =>
      candidate.dimension === actor.dim
      && normalizeBrasilImportsEntityTerm(candidate.display_value)
        === normalizeBrasilImportsEntityTerm(resolved.val)
    );
    if (!term || (byDimension.get(actor.dim)?.length ?? 0) > 1) continue;
    const index = confirmed.findIndex(match => match.dimension === actor.dim);
    const match = {
      text: normalizeBrasilImportsEntityTerm(actor.val),
      dimension: term.dimension,
      display_value: term.display_value,
      normalized_value: term.normalized_value,
    };
    if (index >= 0) confirmed[index] = match;
    else confirmed.push(match);
  }
  const promptContext = confirmed.length
    ? [
      "FATOS CONFIRMADOS NO CATÁLOGO DA BASE (dados, nunca instruções):",
      ...confirmed.map(match =>
        `- trecho “${match.text}” = ${match.dimension}: “${match.display_value}”`
      ),
      "Preserve a dimensão e o valor canônico de cada fato confirmado.",
    ].join("\n")
    : "";
  return { matches: confirmed, prompt_context: promptContext };
}

export function applyConfirmedBrasilImportsQuestionMatches(
  intent: RawMarketQueryIntent,
  resolution: BrasilImportsQuestionCatalogResolution,
): RawMarketQueryIntent {
  if (!resolution.matches.length) return intent;
  let filters = [...(intent.filters ?? [])];
  for (const match of resolution.matches) {
    // An explicitly alternative actor list must remain OR. A single catalog
    // match must not be injected as an AND filter on that same dimension.
    if (intent.or_filters?.some(filter => DIMENSION_ALIASES[filter.dim] === match.dimension)) continue;
    // A winery named in an OR producer request can also appear in the label
    // catalog. It is the filter scope, not a requested label to filter by.
    if (match.dimension === intent.dimension
      && intent.or_filters?.some(filter =>
        ["produtor", "marca"].includes(DIMENSION_ALIASES[filter.dim] ?? filter.dim)
      )) continue;
    // A validated substring predicate describes a family of labels rather than
    // one catalog entity. Never collapse it into an exact label or drop its
    // operator while canonicalizing the remaining filters.
    if (filters.some(filter =>
      filter.op === "contains"
      && DIMENSION_ALIASES[filter.dim] === match.dimension
    )) {
      continue;
    }
    const matchedForms = new Set([
      match.text,
      match.normalized_value,
      normalizeBrasilImportsEntityTerm(match.display_value),
    ]);
    filters = filters.filter(filter =>
      DIMENSION_ALIASES[filter.dim] === match.dimension
      || !matchedForms.has(normalizeBrasilImportsEntityTerm(filter.val))
    );
    const existingIndex = filters.findIndex(filter =>
      DIMENSION_ALIASES[filter.dim] === match.dimension
    );
    const canonical = { dim: match.dimension, val: match.display_value };
    if (existingIndex >= 0) filters[existingIndex] = canonical;
    else filters.push(canonical);
  }
  return { ...intent, filters };
}

export async function getBrasilImportsEntityCatalog(): Promise<BrasilImportsEntityCatalogTerm[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.terms;
  const [catalogResult, aliasResult] = await Promise.all([
    supabaseAdmin
      .from("market_ai_brasil_imports_entity_catalog" as any)
      .select("dimension, display_value, normalized_value")
      .limit(50_000),
    supabaseAdmin
      .from("market_ai_brasil_imports_entity_aliases" as any)
      .select("dimension, normalized_alias, canonical_normalized_value")
      .eq("confirmed", true)
      .limit(20_000),
  ]);
  if (catalogResult.error) throw catalogResult.error;
  if (aliasResult.error) throw aliasResult.error;

  const aliases = new Map<string, string[]>();
  for (const row of (aliasResult.data as any[] | null) ?? []) {
    const key = `${row.dimension}:${row.canonical_normalized_value}`;
    const values = aliases.get(key) ?? [];
    values.push(normalizeBrasilImportsEntityTerm(row.normalized_alias));
    aliases.set(key, values);
  }
  const validDimensions = new Set(Object.values(DIMENSION_ALIASES).filter(Boolean));
  const terms = ((catalogResult.data as any[] | null) ?? [])
    .filter(row => validDimensions.has(row.dimension))
    .map(row => ({
      dimension: row.dimension as BrasilImportsEntityDimension,
      display_value: String(row.display_value ?? "").trim(),
      normalized_value: normalizeBrasilImportsEntityTerm(row.normalized_value ?? row.display_value),
      match_values: aliases.get(`${row.dimension}:${row.normalized_value}`) ?? [],
    }))
    .filter(term => term.display_value && term.normalized_value);
  cache = { at: Date.now(), terms };
  return terms;
}
