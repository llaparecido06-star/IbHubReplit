/**
 * wineUtils.test.ts
 * Pure unit tests for the Wine Hub utility functions.
 * No Supabase, no HTTP, no mocking required.
 */
import { describe, it, expect } from "vitest";
import {
  parseTsvCsv,
  parsePrice,
  parseDateBR,
  buildScores,
  type RawReview,
} from "../utils/wineUtils.js";

// ── parseTsvCsv ───────────────────────────────────────────────────────────────
describe("parseTsvCsv", () => {
  it("parses tab-separated content into rows of cells", () => {
    const tsv = "Nome\tProdutor\tNota\nChâteau A\tDomaine X\t92";
    expect(parseTsvCsv(tsv)).toEqual([
      ["Nome", "Produtor", "Nota"],
      ["Château A", "Domaine X", "92"],
    ]);
  });

  it("falls back to comma when no tabs are present", () => {
    const csv = "Nome,Produtor,Nota\nWine B,Prod Y,88";
    expect(parseTsvCsv(csv)).toEqual([
      ["Nome", "Produtor", "Nota"],
      ["Wine B", "Prod Y", "88"],
    ]);
  });

  it("trims leading/trailing whitespace from each cell", () => {
    const tsv = " Name \t Produtor \t 90 ";
    expect(parseTsvCsv(tsv)).toEqual([["Name", "Produtor", "90"]]);
  });

  it("skips fully-empty lines", () => {
    const tsv = "A\tB\n\n\nC\tD";
    expect(parseTsvCsv(tsv)).toHaveLength(2);
  });

  it("returns an empty array for an empty string", () => {
    expect(parseTsvCsv("")).toEqual([]);
  });
});

// ── parsePrice ────────────────────────────────────────────────────────────────
describe("parsePrice", () => {
  it("parses a plain integer price string", () => {
    expect(parsePrice("1590")).toBe(1590);
  });

  it("removes Brazilian thousand-separator dots", () => {
    expect(parsePrice("1.590")).toBe(1590);
  });

  it("converts Brazilian decimal comma to dot", () => {
    expect(parsePrice("1.590,50")).toBeCloseTo(1590.5);
  });

  it("returns null for an empty string", () => {
    expect(parsePrice("")).toBeNull();
  });

  it("returns null for a whitespace-only string", () => {
    expect(parsePrice("   ")).toBeNull();
  });

  it("returns null for non-numeric input", () => {
    expect(parsePrice("N/A")).toBeNull();
  });
});

// ── parseDateBR ───────────────────────────────────────────────────────────────
describe("parseDateBR", () => {
  it("converts DD/MM/YYYY to YYYY-MM-DD", () => {
    expect(parseDateBR("15/03/2021")).toBe("2021-03-15");
  });

  it("zero-pads single-digit day and month", () => {
    expect(parseDateBR("5/6/2020")).toBe("2020-06-05");
  });

  it("returns null for an empty string", () => {
    expect(parseDateBR("")).toBeNull();
  });

  it("returns null for a non-date string", () => {
    expect(parseDateBR("not-a-date")).toBeNull();
  });

  it("returns null when the string has fewer than 3 parts", () => {
    expect(parseDateBR("15/03")).toBeNull();
  });
});

// ── buildScores ───────────────────────────────────────────────────────────────
describe("buildScores", () => {
  const WINE_ID = "wine-1";

  it("returns an empty array when there are no reviews for the wine", () => {
    const reviews: RawReview[] = [
      { wine_id: "other-wine", source: "Adega", is_official: true, nota: 90 },
    ];
    expect(buildScores(reviews, WINE_ID)).toEqual([]);
  });

  it("maps official reviews to individual score entries", () => {
    const reviews: RawReview[] = [
      { wine_id: WINE_ID, source: "Revista Adega", is_official: true, nota: 92 },
    ];
    const scores = buildScores(reviews, WINE_ID);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({
      source: "Revista Adega",
      is_official: true,
      nota: 92,
      count: 1,
    });
  });

  it("aggregates community reviews into a single avg entry", () => {
    const reviews: RawReview[] = [
      { wine_id: WINE_ID, source: "User A", is_official: false, nota: 80 },
      { wine_id: WINE_ID, source: "User B", is_official: false, nota: 90 },
    ];
    const scores = buildScores(reviews, WINE_ID);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({
      source: "Comunidade",
      is_official: false,
      avg: 85,
      count: 2,
    });
  });

  it("combines official and community entries when both exist", () => {
    const reviews: RawReview[] = [
      { wine_id: WINE_ID, source: "Revista Adega", is_official: true, nota: 95 },
      { wine_id: WINE_ID, source: "User A", is_official: false, nota: 88 },
    ];
    const scores = buildScores(reviews, WINE_ID);
    expect(scores).toHaveLength(2);
    expect(scores.find((s) => s.is_official)).toBeDefined();
    const community = scores.find((s) => !s.is_official);
    expect(community).toBeDefined();
    if (community && !community.is_official) {
      expect(community.count).toBe(1);
      expect(community.avg).toBe(88);
    }
  });

  it("rounds the community average to the nearest integer", () => {
    const reviews: RawReview[] = [
      { wine_id: WINE_ID, source: "U1", is_official: false, nota: 90 },
      { wine_id: WINE_ID, source: "U2", is_official: false, nota: 91 },
      { wine_id: WINE_ID, source: "U3", is_official: false, nota: 91 },
    ];
    const scores = buildScores(reviews, WINE_ID);
    const comm = scores.find((s) => !s.is_official);
    if (comm && !comm.is_official) {
      expect(comm.avg).toBe(91); // round(272/3) = round(90.67) = 91
    }
  });

  it("ignores reviews for other wines", () => {
    const reviews: RawReview[] = [
      { wine_id: "other", source: "Adega", is_official: true, nota: 99 },
      { wine_id: WINE_ID, source: "Adega", is_official: true, nota: 80 },
    ];
    const scores = buildScores(reviews, WINE_ID);
    expect(scores).toHaveLength(1);
    expect(scores[0]).toMatchObject({ nota: 80 });
  });
});
