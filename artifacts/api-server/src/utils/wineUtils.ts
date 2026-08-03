/**
 * wineUtils.ts
 * Pure utility functions extracted from the Wine Hub route so they can be
 * unit-tested in isolation (no Supabase, no HTTP layer needed).
 */

// ── TSV / CSV parser ──────────────────────────────────────────────────────────

/**
 * Parse a TSV or CSV string into rows of cells.
 * Auto-detects delimiter (tab preferred over comma).
 * Skips fully-empty lines.
 */
export function parseTsvCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const first = lines[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  return lines.map((line) => line.split(delimiter).map((c) => c.trim()));
}

/** Parse Brazilian-format price (e.g. "1.590" or "1590" or "1.590,00") → number */
export function parsePrice(raw: string): number | null {
  if (!raw?.trim()) return null;
  // Remove thousand-separator dots, then replace decimal comma with dot
  const normalized = raw.trim().replace(/\./g, "").replace(",", ".");
  const n = parseFloat(normalized);
  return isNaN(n) ? null : n;
}

/** Parse DD/MM/YYYY → YYYY-MM-DD */
export function parseDateBR(raw: string): string | null {
  if (!raw?.trim()) return null;
  const parts = raw.trim().split("/");
  if (parts.length !== 3) return null;
  const [dd, mm, yyyy] = parts;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

// ── Score builder ─────────────────────────────────────────────────────────────

export type RawReview = {
  wine_id: string;
  source: string;
  is_official: boolean;
  nota: number;
};

export type ScoreEntry =
  | { source: string; is_official: true; nota: number; count: 1 }
  | { source: "Comunidade"; is_official: false; avg: number; count: number };

export function buildScores(reviews: RawReview[], wineId: string): ScoreEntry[] {
  const mine = reviews.filter((r) => r.wine_id === wineId);
  const official = mine.filter((r) => r.is_official);
  const community = mine.filter((r) => !r.is_official);

  const scores: ScoreEntry[] = official.map((r) => ({
    source: r.source,
    is_official: true as const,
    nota: r.nota,
    count: 1 as const,
  }));

  if (community.length > 0) {
    const avg = Math.round(
      community.reduce((s, r) => s + r.nota, 0) / community.length,
    );
    scores.push({
      source: "Comunidade",
      is_official: false,
      avg,
      count: community.length,
    });
  }

  return scores;
}
