import { createClient } from "@supabase/supabase-js";
import type { RawMarketQueryIntent } from "./marketAiIntent.js";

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
): BrasilImportsGeographyCatalogResolution {
  if (intent.action !== "ranking") return { status: "none", terms: [], intent };
  const matches = resolveBrasilImportsGeographyTerms(question, terms);
  if (!matches.length) return { status: "none", terms: [], intent };

  const dimensionsByName = new Map<string, Set<BrasilImportsGeographyDimension>>();
  for (const term of matches) {
    const dimensions = dimensionsByName.get(term.normalized_value) ?? new Set<BrasilImportsGeographyDimension>();
    dimensions.add(term.dimension);
    dimensionsByName.set(term.normalized_value, dimensions);
  }
  if ([...dimensionsByName.values()].some(dimensions => dimensions.size > 1)) {
    return { status: "ambiguous", terms: matches, intent };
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
      return { status: "ambiguous", terms: matches, intent };
    }
  }

  const filters = [...(intent.filters ?? [])];
  for (const term of matches) {
    const existingIndex = filters.findIndex(filter =>
      ["regiao", "doc", "subregiao"].includes(String(filter.dim ?? ""))
      && normalizeBrasilImportsGeographyTerm(filter.val) === term.normalized_value,
    );
    if (existingIndex >= 0) {
      filters[existingIndex] = { dim: term.dimension, val: term.display_value };
      continue;
    }
    if (!filters.some(filter => filter.dim === term.dimension)) {
      filters.push({ dim: term.dimension, val: term.display_value });
    }
  }

  return {
    status: "ready",
    terms: matches,
    intent: { ...intent, filters },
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