import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  currentIaPeriodStart,
  getSaoPauloIaPeriodKey,
  resetIaMonthlyBalance,
  shouldResetFreeIaPeriod,
  buildMarketAiUsageLogRow,
} from "../lib/creditUtils.js";

describe("free Market AI monthly credits", () => {
  it("uses the São Paulo civil month at the renewal boundary", () => {
    expect(getSaoPauloIaPeriodKey(new Date("2026-08-01T02:59:59.000Z"))).toBe("2026-07");
    expect(getSaoPauloIaPeriodKey(new Date("2026-08-01T03:00:00.000Z"))).toBe("2026-08");
    expect(currentIaPeriodStart(new Date("2026-08-01T03:00:00.000Z"))).toBe("2026-08-01T00:00:00-03:00");
  });

  it("detects a previous free cycle without treating a current row as stale", () => {
    const now = new Date("2026-08-15T12:00:00.000Z");
    expect(shouldResetFreeIaPeriod("2026-07-01T00:00:00.000Z", now)).toBe(true);
    expect(shouldResetFreeIaPeriod("2026-08-01T00:00:00.000Z", now)).toBe(false);
  });

  it("replaces only the monthly portion and carries purchased credits", () => {
    expect(resetIaMonthlyBalance({
      currentRemaining: 2,
      oneTimeCredits: 20,
      monthlyCredits: 5,
    })).toEqual({ credits_remaining: 25, credits_total: 5 });
  });
});

describe("Market AI session credit audit", () => {
  it("always records one credit against the exact session", () => {
    expect(buildMarketAiUsageLogRow("user-1", "session-1")).toEqual({
      user_id: "user-1",
      credit_type: "market_ia",
      credits_used: 1,
      session_id: "session-1",
    });
  });

  it("refuses to build an untracked Market AI debit", () => {
    expect(() => buildMarketAiUsageLogRow("user-1", "")).toThrow(
      "Market AI credit consumption requires a session_id",
    );
  });

  it("debits the shared wallet and writes the session log in one restricted transaction", () => {
    const migration = readFileSync(
      new URL("../../../../supabase/migrations/v180_unified_ai_credit_wallet.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn");
    expect(migration).toContain("UPDATE public.ai_search_credits");
    expect(migration).toContain("INSERT INTO public.ai_credit_usage_log");
    expect(migration).toContain("INSERT INTO public.market_ai_messages");
    expect(migration).toContain("'market_ia'");
    expect(migration).toContain("p_session_id");
    expect(migration).toContain("SET ai_search_credits = 40");
    expect(migration).toContain("unified_wallet_migrated_at");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.consume_ai_search_credit");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) FROM PUBLIC");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn(UUID, UUID, TEXT, TEXT) TO service_role");
  });
});