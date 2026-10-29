import { describe, expect, it } from "vitest";
import { readBuscadorCatalog } from "../lib/buscadorCatalogPages.js";

describe("Buscador complete catalogue reading", () => {
  it("finds names beyond the provider's first 1000 rows, before entity pagination", async () => {
    const source = Array.from({ length: 2288 }, (_, i) => ({ id: String(i), name: i === 2287 ? "ÚLTIMO EXPORTADOR" : "EXPORTADOR" }));
    const result = await readBuscadorCatalog(async (from, to) => ({
      data: source.slice(from, to + 1), error: null, count: source.length,
    }));
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(2288);
    expect(result.data?.at(-1)?.name).toBe("ÚLTIMO EXPORTADOR");
  });
  it("handles a provider cap smaller than the requested page", async () => {
    const source = Array.from({ length: 550 }, (_, i) => ({ id: String(i) }));
    const result = await readBuscadorCatalog(async from => ({ data: source.slice(from, from + 100), error: null, count: source.length }));
    expect(result.data).toHaveLength(550);
  });
  it("accepts an empty result", async () => {
    expect((await readBuscadorCatalog(async () => ({ data: [], error: null, count: 0 }))).data).toEqual([]);
  });
  it.each(["count-change", "duplicate", "truncated", "provider-error", "no-count", "oversized"])("fails explicitly on %s instead of reporting partial coverage", async mode => {
    const result = await readBuscadorCatalog(async from => {
      if (!from) return { data: [{ id: "one" }], count: 2, error: null };
      if (mode === "provider-error") return { data: null, count: null, error: { message: "unavailable" } };
      return { data: mode === "truncated" ? [] : [{ id: mode === "duplicate" ? "one" : "two" }],
        error: null, count: mode === "count-change" ? 3 : mode === "no-count" ? null : mode === "oversized" ? 100001 : 2 };
    });
    expect(result.data).toBeNull();
    expect(result.error).not.toBeNull();
  });
});
