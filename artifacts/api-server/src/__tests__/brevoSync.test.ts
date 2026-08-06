/**
 * brevoSync.test.ts
 * Unit tests for the brevoSyncJob — all external I/O is mocked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Hoisted mocks (must be defined before vi.mock factory runs) ───────────────
const { mockListUsers, mockFromSelect, mockFetch } = vi.hoisted(() => ({
  mockListUsers:  vi.fn(),
  mockFromSelect: vi.fn(),
  mockFetch:      vi.fn(),
}));

// ── Module mocks ──────────────────────────────────────────────────────────────
vi.mock("../lib/config.js", () => ({
  config: {
    EXPO_PUBLIC_SUPABASE_URL:  "https://fake.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "fake-service-key",
  },
}));

vi.mock("../lib/logger.js", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      admin: { listUsers: (...args: any[]) => mockListUsers(...args) },
    },
    from: () => ({
      select: () => ({
        not: () => mockFromSelect(),
      }),
    }),
  }),
}));

vi.stubGlobal("fetch", (...args: any[]) => mockFetch(...args));

// ── Import after mocks ────────────────────────────────────────────────────────
import { brevoSyncJob } from "../jobs/brevoSync.js";

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeUser(id: string, email: string, createdAt = "2024-01-01T00:00:00Z") {
  return { id, email, created_at: createdAt };
}

function makeProfile(id: string, overrides: Record<string, any> = {}) {
  return {
    id, full_name: "Test User", username: "testuser", plan: "gratuito",
    stripe_subscription_status: null, stripe_current_period_end: null,
    created_at: "2024-01-01T00:00:00Z", ...overrides,
  };
}

function okBrevoResponse(processId = "proc-1") {
  return { ok: true, status: 200, json: async () => ({ processId }) } as any;
}

// ── Tests ─────────────────────────────────────────────────────────────────────
describe("brevoSyncJob", () => {
  beforeEach(() => {
    process.env.BREVO_API_KEY = "test-brevo-key";
    delete process.env.BREVO_LIST_ID;
    mockFetch.mockResolvedValue(okBrevoResponse());
  });

  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.BREVO_API_KEY;
  });

  // ── Config guard ─────────────────────────────────────────────────────────────
  it("throws when BREVO_API_KEY is missing", async () => {
    delete process.env.BREVO_API_KEY;
    await expect(brevoSyncJob()).rejects.toThrow("BREVO_API_KEY not set");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ── Auth user fetch errors ────────────────────────────────────────────────────
  it("throws when the first auth page returns an error", async () => {
    mockListUsers.mockResolvedValue({ data: null, error: { message: "auth error" } });
    mockFromSelect.mockResolvedValue({ data: [], error: null });

    await expect(brevoSyncJob()).rejects.toThrow("Failed to list auth users (page 1): auth error");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when a subsequent paginated auth page returns an error", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => makeUser(`p1u${i}`, `p1u${i}@test.com`));
    mockListUsers
      .mockResolvedValueOnce({ data: { users: page1 }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "auth timeout" } });
    mockFromSelect.mockResolvedValue({ data: [], error: null });

    await expect(brevoSyncJob()).rejects.toThrow("Failed to list auth users (page 2): auth timeout");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ── Profiles fetch errors ─────────────────────────────────────────────────────
  it("throws when the profiles query returns an error", async () => {
    mockListUsers.mockResolvedValue({ data: { users: [makeUser("u1", "u1@test.com")] }, error: null });
    mockFromSelect.mockResolvedValue({ data: null, error: { message: "profiles error" } });

    await expect(brevoSyncJob()).rejects.toThrow("Failed to fetch profiles: profiles error");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ── Brevo API errors ──────────────────────────────────────────────────────────
  it("throws when Brevo returns a non-OK response", async () => {
    mockListUsers.mockResolvedValue({ data: { users: [makeUser("u1", "u1@test.com")] }, error: null });
    mockFromSelect.mockResolvedValue({ data: [makeProfile("u1")], error: null });
    mockFetch.mockResolvedValue({ ok: false, status: 400, text: async () => "Bad Request" } as any);

    await expect(brevoSyncJob()).rejects.toThrow("Brevo API error (400): Bad Request");
  });

  // ── Successful sync ───────────────────────────────────────────────────────────
  it("returns synced count and processId on success", async () => {
    mockListUsers.mockResolvedValue({
      data: { users: [makeUser("u1", "alice@example.com"), makeUser("u2", "bob@example.com")] },
      error: null,
    });
    mockFromSelect.mockResolvedValue({
      data: [makeProfile("u1", { full_name: "Alice" }), makeProfile("u2", { full_name: "Bob" })],
      error: null,
    });
    mockFetch.mockResolvedValue(okBrevoResponse("proc-42"));

    const result = await brevoSyncJob();
    expect(result.synced).toBe(2);
    expect(result.processId).toBe("proc-42");
    expect(result.listId).toBe(22);
  });

  it("uses BREVO_LIST_ID env var when set", async () => {
    process.env.BREVO_LIST_ID = "99";
    mockListUsers.mockResolvedValue({ data: { users: [makeUser("u1", "u@e.com")] }, error: null });
    mockFromSelect.mockResolvedValue({ data: [], error: null });

    const result = await brevoSyncJob();
    expect(result.listId).toBe(99);

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body);
    expect(body.listIds).toEqual([99]);
    delete process.env.BREVO_LIST_ID;
  });

  // ── Filtering ─────────────────────────────────────────────────────────────────
  it("excludes @ibhub.internal and campanha emails", async () => {
    mockListUsers.mockResolvedValue({
      data: {
        users: [
          makeUser("u1", "real@example.com"),
          makeUser("u2", "admin@ibhub.internal"),
          makeUser("u3", "campanha123@example.com"),
        ],
      },
      error: null,
    });
    mockFromSelect.mockResolvedValue({ data: [], error: null });

    const result = await brevoSyncJob();
    expect(result.synced).toBe(1);

    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body);
    expect(body.jsonBody).toHaveLength(1);
    expect(body.jsonBody[0].email).toBe("real@example.com");
  });

  // ── Pagination ────────────────────────────────────────────────────────────────
  it("fetches all pages and stops when a page has fewer than 1000 users", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => makeUser(`p1u${i}`, `p1u${i}@test.com`));
    const page2 = Array.from({ length: 3 },    (_, i) => makeUser(`p2u${i}`, `p2u${i}@test.com`));
    mockListUsers
      .mockResolvedValueOnce({ data: { users: page1 }, error: null })
      .mockResolvedValueOnce({ data: { users: page2 }, error: null });
    mockFromSelect.mockResolvedValue({ data: [], error: null });

    const result = await brevoSyncJob();
    expect(mockListUsers).toHaveBeenCalledTimes(2);
    expect(result.synced).toBe(1003);
  });

  // ── Attribute mapping ─────────────────────────────────────────────────────────
  it("marks PLANO_ATIVO=Sim for active subscription", async () => {
    mockListUsers.mockResolvedValue({
      data: { users: [makeUser("u1", "u1@test.com")] },
      error: null,
    });
    mockFromSelect.mockResolvedValue({
      data: [makeProfile("u1", {
        plan: "premium",
        stripe_subscription_status: "active",
        stripe_current_period_end: "2025-12-31T00:00:00Z",
      })],
      error: null,
    });

    await brevoSyncJob();
    const body = JSON.parse((mockFetch.mock.calls[0][1] as any).body);
    const attrs = body.jsonBody[0].attributes;
    expect(attrs.PLANO_ATIVO).toBe("Sim");
    expect(attrs.TEVE_PLANO_PAGO).toBe("Sim");
    expect(attrs.PLANO_ATUAL).toBe("premium");
    expect(attrs.DATA_VENCIMENTO).toBe("2025-12-31");
  });
});
