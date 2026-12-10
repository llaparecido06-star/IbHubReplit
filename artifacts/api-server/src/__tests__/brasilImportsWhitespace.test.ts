/**
 * brasilImportsWhitespace.test.ts
 *
 * Regression tests for whitespace normalisation in the Brasil Importação RPCs.
 *
 * Two levels of coverage:
 *
 * 1. UNIT — tests the whitespace-dedup detector logic in isolation. These
 *    always run and need no database connection.
 *
 * 2. INTEGRATION — calls the real Supabase RPCs (market_brasil_imports_filtered
 *    and market_brasil_imports_aggregates) and asserts that no two returned
 *    entities differ only by whitespace. These tests are skipped automatically
 *    when EXPO_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are absent so
 *    they can run in CI without a live database.
 *
 * To run the integration tests locally:
 *   EXPO_PUBLIC_SUPABASE_URL=<url> SUPABASE_SERVICE_ROLE_KEY=<key> \
 *     pnpm --filter @workspace/api-server test
 */

import { describe, it, expect } from "vitest";

// ── Helper: the same assertion the SQL script makes ──────────────────────────

/**
 * Returns true if every entity in the array is already whitespace-normalised
 * (i.e. trim + collapse internal runs of whitespace to a single space).
 * Returns false — plus the set of offending values — when duplicates exist.
 */
function hasWhitespaceDuplicates(entities: string[]): {
  hasDuplicates: boolean;
  offenders: string[];
} {
  const normalise = (s: string) =>
    s.trim().replace(/\s+/g, " ");

  const seen = new Map<string, string>(); // normalised → original
  const offenders: string[] = [];

  for (const entity of entities) {
    const norm = normalise(entity);
    if (seen.has(norm) && seen.get(norm) !== entity) {
      offenders.push(entity);
    } else {
      seen.set(norm, entity);
    }
  }

  return { hasDuplicates: offenders.length > 0, offenders };
}

/**
 * Asserts that a list of entities returned by an RPC contains no whitespace
 * duplicates. Used by both the unit and integration test suites.
 */
function assertNoWhitespaceDuplicates(
  entities: string[],
  context: string,
): void {
  const { hasDuplicates, offenders } = hasWhitespaceDuplicates(entities);
  expect(
    hasDuplicates,
    `${context}: found ${offenders.length} entity/entities that differ only by whitespace: ${offenders.slice(0, 5).join(" | ")}`,
  ).toBe(false);

  // Also verify that every returned entity is already normalised (no leading/
  // trailing spaces, no double-spaces) — this catches the fix in v149/v150
  // where the DB was grouping differently-spaced strings as separate rows.
  const unnormalised = entities.filter(
    (e) => e !== e.trim().replace(/\s+/g, " "),
  );
  expect(
    unnormalised.length,
    `${context}: ${unnormalised.length} entity/entities still have extra whitespace: ${unnormalised.slice(0, 5).join(" | ")}`,
  ).toBe(0);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. UNIT TESTS — pure logic, no DB
// ─────────────────────────────────────────────────────────────────────────────

describe("hasWhitespaceDuplicates (unit)", () => {
  it("returns false for an empty list", () => {
    expect(hasWhitespaceDuplicates([]).hasDuplicates).toBe(false);
  });

  it("returns false when all entities are distinct after normalisation", () => {
    const entities = [
      "FAMILIA DEICAS PRELUDIO BARREL SELECT",
      "CATENA ZAPATA ADRIANNA",
      "CONCHA Y TORO CASILLERO DEL DIABLO",
    ];
    expect(hasWhitespaceDuplicates(entities).hasDuplicates).toBe(false);
  });

  it("detects a duplicate caused by a double internal space", () => {
    const entities = [
      "FAMILIA DEICAS PRELUDIO BARREL SELECT",   // single space
      "FAMILIA DEICAS PRELUDIO  BARREL SELECT",  // double space — duplicate
    ];
    const result = hasWhitespaceDuplicates(entities);
    expect(result.hasDuplicates).toBe(true);
    expect(result.offenders).toHaveLength(1);
  });

  it("detects a duplicate caused by leading/trailing spaces", () => {
    const entities = [
      "MALBEC RESERVA",
      " MALBEC RESERVA",
    ];
    const result = hasWhitespaceDuplicates(entities);
    expect(result.hasDuplicates).toBe(true);
  });

  it("does NOT flag distinct entities that happen to look similar", () => {
    const entities = [
      "MALBEC RESERVA",
      "MALBEC GRAN RESERVA",
    ];
    expect(hasWhitespaceDuplicates(entities).hasDuplicates).toBe(false);
  });
});

describe("assertNoWhitespaceDuplicates (unit)", () => {
  it("passes silently for a clean list", () => {
    expect(() =>
      assertNoWhitespaceDuplicates(
        ["TINTO", "BRANCO", "ROSÉ"],
        "test context",
      ),
    ).not.toThrow();
  });

  it("throws when a double-space duplicate is present", () => {
    expect(() =>
      assertNoWhitespaceDuplicates(
        [
          "FAMILIA DEICAS PRELUDIO BARREL SELECT",
          "FAMILIA DEICAS PRELUDIO  BARREL SELECT",
        ],
        "rotulo dimension",
      ),
    ).toThrow(/differ only by whitespace/);
  });

  it("throws when an entity has leading whitespace", () => {
    expect(() =>
      assertNoWhitespaceDuplicates([" TINTO"], "tipo dimension"),
    ).toThrow(/extra whitespace/);
  });

  it("throws when an entity has a trailing space", () => {
    expect(() =>
      assertNoWhitespaceDuplicates(["BRANCO "], "tipo dimension"),
    ).toThrow(/extra whitespace/);
  });

  it("throws when an entity has multiple consecutive internal spaces", () => {
    expect(() =>
      assertNoWhitespaceDuplicates(
        ["FAMILIA DEICAS  BARREL"],
        "marca dimension",
      ),
    ).toThrow(/extra whitespace/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. INTEGRATION TESTS — require a live Supabase connection
// ─────────────────────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;
// CI sets a fake ".invalid" URL so modules can load; there is no database behind it.
const SKIP_INTEGRATION = !SUPABASE_URL || !SERVICE_KEY || SUPABASE_URL.endsWith(".invalid");

/**
 * Calls a Supabase RPC via the REST API using the service role key.
 * Returns the parsed JSON body or throws on HTTP error.
 */
async function callRpc(rpcName: string, params: Record<string, unknown> = {}): Promise<unknown[]> {
  const url = `${SUPABASE_URL}/rest/v1/rpc/${rpcName}`;
  const res = await fetch(url, {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "apikey":        SERVICE_KEY!,
      "Authorization": `Bearer ${SERVICE_KEY!}`,
    },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`RPC ${rpcName} failed (${res.status}): ${text}`);
  }

  return res.json() as Promise<unknown[]>;
}

describe.skipIf(SKIP_INTEGRATION)(
  "market_brasil_imports_filtered — whitespace normalisation (integration)",
  () => {
    it(
      "rotulo dimension: no entity differs from another only by whitespace",
      { timeout: 60_000 },
      async () => {
        const rows = await callRpc("market_brasil_imports_filtered", {
          p_dimension: "rotulo",
          p_top_n:     50,
        }) as Array<{ entity: string }>;

        expect(rows.length).toBeGreaterThan(0);
        assertNoWhitespaceDuplicates(
          rows.map((r) => r.entity),
          "market_brasil_imports_filtered(rotulo)",
        );
      },
    );

    it(
      "marca dimension: no entity differs from another only by whitespace",
      { timeout: 60_000 },
      async () => {
        const rows = await callRpc("market_brasil_imports_filtered", {
          p_dimension: "marca",
          p_top_n:     50,
        }) as Array<{ entity: string }>;

        expect(rows.length).toBeGreaterThan(0);
        assertNoWhitespaceDuplicates(
          rows.map((r) => r.entity),
          "market_brasil_imports_filtered(marca)",
        );
      },
    );

    it(
      "distribuidor dimension: no entity differs from another only by whitespace",
      { timeout: 60_000 },
      async () => {
        const rows = await callRpc("market_brasil_imports_filtered", {
          p_dimension: "distribuidor",
          p_top_n:     50,
        }) as Array<{ entity: string }>;

        expect(rows.length).toBeGreaterThan(0);
        assertNoWhitespaceDuplicates(
          rows.map((r) => r.entity),
          "market_brasil_imports_filtered(distribuidor)",
        );
      },
    );
  },
);

describe.skipIf(SKIP_INTEGRATION)(
  "market_brasil_imports_aggregates — whitespace normalisation (integration)",
  () => {
    it(
      "tipo column: no tipo differs from another only by whitespace",
      { timeout: 60_000 },
      async () => {
        const rows = await callRpc("market_brasil_imports_aggregates", {}) as Array<{ tipo: string }>;

        expect(rows.length).toBeGreaterThan(0);
        assertNoWhitespaceDuplicates(
          rows.map((r) => r.tipo),
          "market_brasil_imports_aggregates(tipo)",
        );
      },
    );
  },
);
