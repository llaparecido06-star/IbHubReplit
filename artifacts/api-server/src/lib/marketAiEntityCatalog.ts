import { createClient } from "@supabase/supabase-js";
import type { MarketIntentFilter, RawMarketQueryIntent } from "./marketAiIntent.js";

export type BrasilImportsEntityDimension =
  | "pais_origem" | "distribuidor" | "regiao" | "doc" | "produtor" | "rotulo";

export interface BrasilImportsEntityCatalogTerm {
  dimension: BrasilImportsEntityDimension;
  display_value: string;
  normalized_value: string;
  match_values?: string[];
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
    filters: intent.filters?.map(filter => resolveBrasilImportsEntityFilter(filter, terms)),
    or_filters: intent.or_filters?.map(filter => resolveBrasilImportsEntityFilter(filter, terms)),
  };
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
