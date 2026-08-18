/**
 * wineHub.test.ts
 * HTTP integration tests for the Wine Hub API routes.
 * Supabase is fully mocked — no live DB or auth service required.
 *
 * Covered scenarios
 * -----------------
 * 1. GET /wines?q=   — search returns matching wines with correct shape
 * 2. POST /wines/:id/reviews  — authenticated create returns hydrated review
 * 3. DELETE /wines/:id/reviews/me — authenticated delete succeeds
 * 4. POST /wines/import (no file)       — 400 Bad Request
 * 5. POST /wines/import (header-only file) — 422 Unprocessable Entity
 * 6. POST /wines/import (all rows malformed) — 200 with skipped > 0, inserted = 0
 */

import { vi, describe, it, expect, beforeEach } from "vitest";
import supertest from "supertest";
import express from "express";

// ── Shared mock state — must be hoisted so vi.mock factory can access it ──────
const { dbQueue, mockGetUser, callLog } = vi.hoisted(() => {
  const dbQueue: Array<{ data: unknown; error: unknown; count?: number }> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockGetUser = vi.fn<() => Promise<any>>();
  /** Records every builder method call: { method, args } */
  const callLog: Array<{ method: string; args: unknown[] }> = [];
  return { dbQueue, mockGetUser, callLog };
});

// ── Mock @supabase/supabase-js ────────────────────────────────────────────────
// All chainable query-builder methods return `this` AND log their invocation.
// Terminal resolution (await, .maybeSingle(), .single()) pops from dbQueue.
vi.mock("@supabase/supabase-js", () => {
  function makeChain(result: { data: unknown; error: unknown; count?: number }): object {
    const chain: Record<string, unknown> = {};

    // Read builder methods — chainable, each call is recorded in callLog
    const passThrough = [
      "select", "eq", "neq", "not", "or", "ilike", "in", "is",
      "order", "range", "gte", "lte", "limit",
    ];
    passThrough.forEach((m) => {
      chain[m] = (...args: unknown[]) => { callLog.push({ method: m, args }); return chain; };
    });

    // Write builder methods — return a new chain with the same resolved value
    // (supports .insert({}).select().single() without popping an extra result)
    ["insert", "update", "upsert"].forEach((m) => {
      chain[m] = (...args: unknown[]) => { callLog.push({ method: m, args }); return makeChain(result); };
    });

    // .delete() chains like a read (no new pop)
    chain["delete"] = (...args: unknown[]) => { callLog.push({ method: "delete", args }); return makeChain(result); };

    // Terminal: make the chain itself awaitable (Supabase QueryBuilder is a thenable)
    chain["then"] = (onFulfill: (v: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfill);
    chain["catch"] = (onReject: (e: unknown) => unknown) =>
      Promise.resolve(result).catch(onReject);

    // Named terminals
    chain["maybeSingle"] = () => Promise.resolve(result);
    chain["single"] = () => Promise.resolve(result);

    return chain;
  }

  return {
    createClient: () => ({
      auth: { getUser: mockGetUser },
      from: () => {
        const result = dbQueue.shift() ?? { data: null, error: null };
        return makeChain(result);
      },
    }),
  };
});

// ── Import routes AFTER mocks are registered ──────────────────────────────────
import winesRouter from "../routes/wines.js";

// ── Test app ──────────────────────────────────────────────────────────────────
const app = express();
app.use(express.json());
app.use(winesRouter);
const req = supertest(app);

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Push the next expected DB result onto the queue. */
function db(data: unknown, error: unknown = null, count?: number) {
  dbQueue.push({ data, error, ...(count !== undefined ? { count } : {}) });
}

/** Simulate a valid authenticated user. */
function authAs(userId = "user-123") {
  mockGetUser.mockResolvedValueOnce({ data: { user: { id: userId } }, error: null });
}

/** Simulate a valid admin user: auth + is_admin profile lookup. */
function authAsAdmin(userId = "admin-456") {
  mockGetUser.mockResolvedValueOnce({ data: { user: { id: userId } }, error: null });
  db({ is_admin: true }); // from("profiles").select("is_admin").eq().maybeSingle()
}

const AUTH_HEADER = "Bearer test-token";
const WINE_ID = "wine-aabb-1234";
const USER_ID = "user-123";

// Clear the queue and call log between tests so state doesn't leak
beforeEach(() => {
  dbQueue.length = 0;
  callLog.length = 0;
  mockGetUser.mockReset();
});

// ── Call-log assertion helpers ────────────────────────────────────────────────

/**
 * Assert that a builder method was called at least once with the given leading
 * arguments (additional trailing args are allowed).
 */
function assertCalledWith(method: string, ...expectedArgs: unknown[]): void {
  const found = callLog.some(
    (c) =>
      c.method === method &&
      expectedArgs.every((a, i) => JSON.stringify(c.args[i]) === JSON.stringify(a)),
  );
  expect(
    found,
    `Expected .${method}(${expectedArgs.map((a) => JSON.stringify(a)).join(", ")}) to have been called.\n` +
      `Actual calls: ${JSON.stringify(callLog.filter((c) => c.method === method))}`,
  ).toBe(true);
}

/**
 * Assert that a builder method was NEVER called with the given leading args.
 * Useful for verifying a filter path was skipped.
 */
function assertNotCalledWith(method: string, ...expectedArgs: unknown[]): void {
  const found = callLog.some(
    (c) =>
      c.method === method &&
      expectedArgs.every((a, i) => JSON.stringify(c.args[i]) === JSON.stringify(a)),
  );
  expect(
    found,
    `Expected .${method}(${expectedArgs.map((a) => JSON.stringify(a)).join(", ")}) NOT to have been called.`,
  ).toBe(false);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Wine search
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /wines (search)", () => {
  it("returns wines matching the search query with correct shape", async () => {
    const mockWine = {
      id: WINE_ID,
      nome: "Château Margaux",
      produtor: "Château Margaux",
      safra: 2015,
      regiao: "Bordeaux",
      pais: "França",
      tipo: "Tinto",
      teor_alcoolico: "13%",
      importador: "Importadora A",
      preco_real: 1590,
      created_at: "2024-01-01T00:00:00.000Z",
    };

    // DB calls 1-5: facets via Promise.all (paises, tipos, cores, importadores, sources)
    // These always run FIRST before the main wines query.
    db([{ pais: "França" }], null);
    db([{ tipo: "Tinto" }], null);
    db([], null); // cores
    db([], null); // importadores
    db([{ source: "Revista Adega" }], null);
    // DB call 6: main wines query
    db([mockWine], null, 1);
    // DB call 7: scores (wine_reviews for page wines)
    db([], null);

    const res = await req.get("/wines?q=Château").expect(200);

    expect(res.body.wines).toHaveLength(1);
    expect(res.body.wines[0].nome).toBe("Château Margaux");
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(1);
    expect(res.body.facets).toMatchObject({
      paises: ["França"],
      tipos: ["Tinto"],
      importadores: [],
      sources: ["Revista Adega"],
    });
  });

  it("returns empty results with full facets shape when no wines match", async () => {
    // DB calls 1-5: facets via Promise.all (always run first)
    db([], null); // paises
    db([], null); // tipos
    db([], null); // cores
    db([], null); // importadores
    db([], null); // sources
    // DB call 6: main wines query — empty (no scores query since wineIds is empty)
    db([], null, 0);

    const res = await req.get("/wines?q=NonExistentWineXYZ").expect(200);

    expect(res.body.wines).toEqual([]);
    expect(res.body.total).toBe(0);
    expect(res.body.facets).toMatchObject({
      paises: [],
      tipos: [],
      importadores: [],
      sources: [],
    });
  });

  it("returns full facets shape with empty arrays when nota filter yields no matching reviews", async () => {
    // DB calls 1-5: facets via Promise.all (always run first, before nota filter)
    db([], null); // paises
    db([], null); // tipos
    db([], null); // cores
    db([], null); // importadores
    db([], null); // sources
    // DB call 6: wine_reviews subquery for nota filter — empty → early return
    db([], null);

    const res = await req.get("/wines?nota_min=99").expect(200);

    expect(res.body.wines).toEqual([]);
    expect(res.body.facets).toMatchObject({
      paises: [],
      tipos: [],
      importadores: [],
      sources: [],
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1b. Price-sort paths
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /wines?sort=price_asc|price_desc", () => {
  const mockWines = [
    { id: "wine-cheap", nome: "Cheap Red", preco_real: 50 },
    { id: "wine-pricey", nome: "Pricey Red", preco_real: 300 },
  ];

  it("sort=price_asc passes ascending:true and excludes null prices", async () => {
    // Facets (5 calls)
    db([{ pais: "Brasil" }], null);
    db([{ tipo: "Vinho" }], null);
    db([], null); // cores
    db([], null); // importadores
    db([], null); // sources
    // Main price-sorted query
    db(mockWines, null, 2);
    // Scores for page wines
    db([{ wine_id: "wine-cheap", source: "Adega", is_official: true, nota: 85 }], null);

    const res = await req.get("/wines?sort=price_asc").expect(200);

    // Response shape
    expect(res.body.wines).toHaveLength(2);
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(2);

    // Verify the query builder received the correct sort direction
    assertCalledWith("order", "preco_real", { ascending: true });
    // Verify null-price rows are excluded
    assertCalledWith("not", "preco_real", "is", null);
    // Descending direction must NOT have been used
    assertNotCalledWith("order", "preco_real", { ascending: false });
  });

  it("sort=price_desc passes ascending:false and excludes null prices", async () => {
    // Facets (5 calls)
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // Main price-sorted query (desc)
    db([mockWines[1], mockWines[0]], null, 2);
    // Scores
    db([], null);

    const res = await req.get("/wines?sort=price_desc").expect(200);

    expect(res.body.wines).toHaveLength(2);
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(2);

    // Descending direction must be used
    assertCalledWith("order", "preco_real", { ascending: false });
    // Null-price rows must be excluded
    assertCalledWith("not", "preco_real", "is", null);
    // Ascending direction must NOT have been used
    assertNotCalledWith("order", "preco_real", { ascending: true });
  });

  it("sort=price_asc returns empty wines array when no priced wines exist", async () => {
    // Facets
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // Empty price query — no scores call because wineIds is empty
    db([], null, 0);

    const res = await req.get("/wines?sort=price_asc").expect(200);

    expect(res.body.wines).toEqual([]);
    expect(res.body.total).toBe(0);
    expect(res.body.facets).toMatchObject({ paises: [], tipos: [] });
    // Correct sort direction still applied even when result is empty
    assertCalledWith("order", "preco_real", { ascending: true });
    assertCalledWith("not", "preco_real", "is", null);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1c. Score / reviews sort paths (multi-step: IDs → scores → paginate)
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /wines?sort=score|reviews", () => {
  const wineA = { id: "wine-aaa", nome: "Highly Scored" };
  const wineB = { id: "wine-bbb", nome: "Many Reviewed" };

  it("sort=score returns wines sorted by highest official nota with scores attached", async () => {
    // Facets (5 calls)
    db([{ pais: "Chile" }], null);
    db([{ tipo: "Vinho" }], null);
    db([], null);
    db([], null);
    db([], null);
    // Step 1: all matching wine IDs
    db([{ id: "wine-aaa" }, { id: "wine-bbb" }], null);
    // Step 2: scores for all IDs (one chunk ≤200)
    db(
      [
        { wine_id: "wine-aaa", is_official: true, nota: 95, source: "Adega" },
        { wine_id: "wine-bbb", is_official: true, nota: 88, source: "Adega" },
      ],
      null,
    );
    // Step 4 (step 3 is in-memory sorting): page wine rows
    db([wineA, wineB], null);

    const res = await req.get("/wines?sort=score").expect(200);

    expect(res.body.wines).toHaveLength(2);
    // wine-aaa has higher score — must appear first
    expect(res.body.wines[0].id).toBe("wine-aaa");
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(2);
  });

  it("sort=reviews returns wines sorted by review count with scores attached", async () => {
    // Facets
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // Step 1: all wine IDs
    db([{ id: "wine-aaa" }, { id: "wine-bbb" }], null);
    // Step 2: scores — bbb has 2 reviews, aaa has 1
    db(
      [
        { wine_id: "wine-aaa", is_official: true, nota: 90, source: "Adega" },
        { wine_id: "wine-bbb", is_official: false, nota: 80, source: "User" },
        { wine_id: "wine-bbb", is_official: true, nota: 88, source: "Adega" },
      ],
      null,
    );
    // Step 4: page wine rows (bbb first after sort)
    db([wineB, wineA], null);

    const res = await req.get("/wines?sort=reviews").expect(200);

    expect(res.body.wines).toHaveLength(2);
    // wine-bbb has more reviews — must be first
    expect(res.body.wines[0].id).toBe("wine-bbb");
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(2);
  });

  it("sort=score returns empty array when no wines match filters", async () => {
    // Facets
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // Step 1: empty IDs → early return, no further DB calls
    db([], null);

    const res = await req.get("/wines?sort=score").expect(200);

    expect(res.body.wines).toEqual([]);
    expect(res.body.total).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1d. Combined filters: nota_min + q
// ─────────────────────────────────────────────────────────────────────────────
describe("GET /wines combined filters (nota_min + q)", () => {
  it("applies nota score threshold AND text predicate to the main query", async () => {
    // The nota_min filter resolves to a set of wine IDs (sourceFilterIds) from
    // wine_reviews.  The main wines query must then receive BOTH:
    //   .in("id", ["wine-combo-1"])   ← ID allowlist from nota filter
    //   .or("nome.ilike.%...%,...")    ← text search predicate from ?q=
    // If either predicate is missing, results would silently widen/drop.

    const mockWine = {
      id: "wine-combo-1",
      nome: "Château Combo",
      produtor: "Domaine Combo",
      preco_real: 199,
    };

    // Facets (5 calls — always first)
    db([{ pais: "França" }], null);
    db([{ tipo: "Vinho" }], null);
    db([], null);
    db([], null);
    db([{ source: "Revista Adega" }], null);
    // nota filter → sourceFilterIds = ["wine-combo-1"]
    db([{ wine_id: "wine-combo-1" }], null);
    // Main wines query restricted to sourceFilterIds + text search
    db([mockWine], null, 1);
    // Scores for page wines
    db(
      [{ wine_id: "wine-combo-1", source: "Revista Adega", is_official: true, nota: 92 }],
      null,
    );

    const res = await req.get("/wines?nota_min=90&q=Château").expect(200);

    expect(res.body.wines).toHaveLength(1);
    expect(res.body.wines[0].id).toBe("wine-combo-1");
    expect(res.body.wines[0].scores).toBeDefined();
    expect(res.body.total).toBe(1);
    expect(res.body.facets.paises).toContain("França");
    expect(res.body.facets.sources).toContain("Revista Adega");

    // ── Critical: verify BOTH filter predicates reached the query builder ──

    // 1. The nota-resolved ID allowlist must be passed to .in("id", [...])
    assertCalledWith("in", "id", ["wine-combo-1"]);

    // 2. The text-search predicate must be applied via .or("nome.ilike.%..%,...")
    const orCalls = callLog.filter((c) => c.method === "or");
    const textSearchApplied = orCalls.some(
      (c) => typeof c.args[0] === "string" && (c.args[0] as string).includes("ilike"),
    );
    expect(textSearchApplied, "Expected .or(...ilike...) to be called for text search").toBe(true);

    // 3. The nota_min threshold must have been applied to the reviews subquery
    assertCalledWith("gte", "nota", 90);
  });

  it("nota filter alone (no q) still passes ID allowlist to the main query", async () => {
    // Regression guard: when q is empty, the text .or() predicate is skipped,
    // but the sourceFilterIds .in() must still restrict the main query.

    const mockWine = { id: "wine-score-1", nome: "Scored Wine", preco_real: 120 };

    // Facets
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // nota filter → sourceFilterIds = ["wine-score-1"]
    db([{ wine_id: "wine-score-1" }], null);
    // Main query (recent sort) — restricted by ID allowlist
    db([mockWine], null, 1);
    // Scores
    db([], null);

    const res = await req.get("/wines?nota_min=85").expect(200);

    expect(res.body.wines).toHaveLength(1);
    // ID allowlist must be passed even without a text query
    assertCalledWith("in", "id", ["wine-score-1"]);
    // Nota threshold applied to reviews subquery
    assertCalledWith("gte", "nota", 85);
  });

  it("returns empty wines when nota filter eliminates all results even though q would match", async () => {
    // Facets
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    db([], null);
    // nota filter returns no wine IDs → early return, no main query
    db([], null);

    const res = await req.get("/wines?nota_min=99&q=Château").expect(200);

    expect(res.body.wines).toEqual([]);
    expect(res.body.total).toBe(0);
    // Facets are still present (populated before the early-return)
    expect(res.body.facets).toMatchObject({
      paises: [],
      tipos: [],
      importadores: [],
      sources: [],
    });
    // Nota threshold must have been applied to the reviews subquery
    assertCalledWith("gte", "nota", 99);
    // The main wines table must NOT have been queried (early return after empty sourceFilterIds)
    // Verify by checking that .in("id", []) was never called (empty allowlist short-circuits)
    const inCalls = callLog.filter((c) => c.method === "in" && c.args[0] === "id");
    expect(inCalls).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Review submit (POST) — creates a review and returns a hydrated shape
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /wines/:id/reviews (submit review)", () => {
  it("creates a review and returns a hydrated response including reviewer object", async () => {
    authAs(USER_ID);

    // DB call 1: profile lookup for display name
    db({ full_name: "Maria Silva", username: "mariasilva", avatar_url: null });
    // DB call 2: delete existing review (DELETE.eq.eq — result is ignored)
    db(null, null);
    // DB call 3: insert new review → returned row
    const insertedRow = {
      id: "review-abc",
      wine_id: WINE_ID,
      reviewer_id: USER_ID,
      source: "Maria Silva",
      is_official: false,
      nota: 88,
      resenha: "Excelente vinho.",
      tasting_date: null,
      created_at: "2024-06-01T10:00:00.000Z",
    };
    db(insertedRow, null);

    const res = await req
      .post(`/wines/${WINE_ID}/reviews`)
      .set("Authorization", AUTH_HEADER)
      .send({ nota: 88, resenha: "Excelente vinho." })
      .expect(200);

    expect(res.body.review).toBeDefined();
    expect(res.body.review.nota).toBe(88);
    expect(res.body.review.reviewer_id).toBe(USER_ID);
    expect(res.body.review.reviewer).toMatchObject({
      id: USER_ID,
      full_name: "Maria Silva",
      username: "mariasilva",
    });
  });

  it("returns 401 when no Authorization header is provided", async () => {
    // auth.getUser is NOT called — the token is missing so middleware short-circuits
    await req.post(`/wines/${WINE_ID}/reviews`).send({ nota: 85 }).expect(401);
  });

  it("returns 400 when nota is out of range", async () => {
    authAs(USER_ID);

    await req
      .post(`/wines/${WINE_ID}/reviews`)
      .set("Authorization", AUTH_HEADER)
      .send({ nota: 150 })
      .expect(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Review delete
// ─────────────────────────────────────────────────────────────────────────────
describe("DELETE /wines/:id/reviews/me (delete review)", () => {
  it("deletes the caller's review and returns success", async () => {
    authAs(USER_ID);

    // DB call: delete existing review
    db(null, null);

    const res = await req
      .delete(`/wines/${WINE_ID}/reviews/me`)
      .set("Authorization", AUTH_HEADER)
      .expect(200);

    expect(res.body.success).toBe(true);
  });

  it("returns 401 when no Authorization header is provided", async () => {
    await req.delete(`/wines/${WINE_ID}/reviews/me`).expect(401);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4-6. TSV import validation
// ─────────────────────────────────────────────────────────────────────────────
describe("POST /wines/import (TSV import)", () => {
  it("returns 401 when no auth is provided", async () => {
    await req.post("/wines/import").expect(401);
  });

  it("returns 403 when the caller is not an admin", async () => {
    // auth.getUser succeeds but profile is_admin is false
    authAs(USER_ID);
    db({ is_admin: false }); // from("profiles").select("is_admin") check

    await req
      .post("/wines/import")
      .set("Authorization", AUTH_HEADER)
      .expect(403);
  });

  it("returns 400 when no file is attached", async () => {
    authAsAdmin();

    const res = await req
      .post("/wines/import")
      .set("Authorization", AUTH_HEADER)
      .expect(400);

    expect(res.body.error).toMatch(/arquivo/i);
  });

  it("returns 422 when the file contains only a header row (no data)", async () => {
    authAsAdmin();

    const headerOnly = Buffer.from("Nome\tProdutor\tSafra\tRegião\tPaís\tDegustação\tLink\tNota\tResenha\tTeor\tTipo\tImportador\tPreço\n");

    const res = await req
      .post("/wines/import")
      .set("Authorization", AUTH_HEADER)
      .attach("file", headerOnly, { filename: "wines.tsv", contentType: "text/tab-separated-values" })
      .expect(422);

    expect(res.body.error).toBeDefined();
  });

  it("skips all rows when none have the required nome, produtor, and nota fields", async () => {
    authAsAdmin();

    // TSV: header + 2 malformed rows (missing nota / missing nome)
    const badTsv = [
      "Nome\tProdutor\tSafra\tRegião\tPaís\tDegustação\tLink\tNota\tResenha\tTeor\tTipo\tImportador\tPreço",
      "\tProdutor A\t2020\t\t\t\t\tnão-é-numero\t\t\t\t\t",
      "Wine B\t\t2019\t\t\t\t\t\t\t\t\t\t",
    ].join("\n");

    const res = await req
      .post("/wines/import")
      .set("Authorization", AUTH_HEADER)
      .attach("file", Buffer.from(badTsv), { filename: "bad.tsv", contentType: "text/tab-separated-values" })
      .expect(200);

    expect(res.body.wines_inserted).toBe(0);
    expect(res.body.wines_updated).toBe(0);
    expect(res.body.skipped).toBeGreaterThan(0);
  });

  it("reports counts when valid rows are imported", async () => {
    authAsAdmin();

    const goodTsv = [
      "Nome\tProdutor\tSafra\tRegião\tPaís\tDegustação\tLink\tNota\tResenha\tTeor\tTipo\tImportador\tPreço",
      "Château Test\tDomaine Test\t2018\tBordeaux\tFrança\t\t\t92\tBom.\t13%\tTinto\tImportadora A\t290",
    ].join("\n");

    // wine lookup (no existing) → null
    db(null, null);
    // wine insert → new wine id
    db({ id: "new-wine-id" }, null);
    // delete existing official review → ok
    db(null, null);
    // insert official review → ok
    db({ id: "new-review-id" }, null);

    const res = await req
      .post("/wines/import")
      .set("Authorization", AUTH_HEADER)
      .attach("file", Buffer.from(goodTsv), { filename: "good.tsv", contentType: "text/tab-separated-values" })
      .expect(200);

    expect(res.body.wines_inserted).toBe(1);
    expect(res.body.wines_updated).toBe(0);
    expect(res.body.reviews_inserted).toBe(1);
    expect(res.body.skipped).toBe(0);
  });
});
