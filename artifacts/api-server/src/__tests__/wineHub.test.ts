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
const { dbQueue, mockGetUser } = vi.hoisted(() => {
  const dbQueue: Array<{ data: unknown; error: unknown; count?: number }> = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockGetUser = vi.fn<() => Promise<any>>();
  return { dbQueue, mockGetUser };
});

// ── Mock @supabase/supabase-js ────────────────────────────────────────────────
// All chainable query-builder methods return `this`.
// Terminal resolution (await, .maybeSingle(), .single()) pops from dbQueue.
vi.mock("@supabase/supabase-js", () => {
  function makeChain(result: { data: unknown; error: unknown; count?: number }): object {
    const chain: Record<string, unknown> = {};

    // Read builder methods — chainable
    const passThrough = [
      "select", "eq", "neq", "or", "ilike", "in", "is",
      "order", "range", "gte", "lte", "limit",
    ];
    passThrough.forEach((m) => {
      chain[m] = () => chain;
    });

    // Write builder methods — return a new chain with the same resolved value
    // (supports .insert({}).select().single() without popping an extra result)
    ["insert", "update", "upsert"].forEach((m) => {
      chain[m] = () => makeChain(result);
    });

    // .delete() chains like a read (no new pop)
    chain["delete"] = () => makeChain(result);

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

// Clear the queue between tests so state doesn't leak
beforeEach(() => {
  dbQueue.length = 0;
  mockGetUser.mockReset();
});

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
