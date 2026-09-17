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

  it("requires an approved receipt and atomically writes the full paid turn", () => {
    const migration = readFileSync(
      new URL("../../../../supabase/migrations/v181_market_ai_atomic_validated_paid_turn.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.commit_market_ai_paid_turn_v2");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.market_ai_paid_turns");
    expect(migration).toContain("turn_id UUID PRIMARY KEY");
    expect(migration).toContain("UPDATE public.ai_search_credits");
    expect(migration).toContain("INSERT INTO public.ai_credit_usage_log");
    expect(migration).toContain("INSERT INTO public.market_ai_messages");
    expect(migration).toContain("_marketAiValidationReceipts");
    expect(migration).toContain("_marketAiExecutionPlans");
    expect(migration).toContain("p_receipt ->> 'plan_hash'");
    expect(migration).toContain("p_receipt ->> 'turn_id'");
    expect(migration).toContain("p_execution_plan ->> 'plan_hash'");
    expect(migration).toContain("extensions.digest(");
    expect(migration).toContain("canonical_payload");
    expect(migration).toContain("(p_receipt ->> 'pre_ok')::BOOLEAN");
    expect(migration).toContain("(p_receipt ->> 'post_ok')::BOOLEAN");
    expect(migration).toContain("INSERT INTO public.market_ai_paid_turns");
    expect(migration).toContain("'market_ia'");
    expect(migration).toContain("p_session_id");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn_v2(");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.commit_market_ai_paid_turn(");
    expect(migration).toContain("FROM service_role");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.commit_market_ai_paid_turn_v2(");
    expect(migration).toContain("TO service_role");
  });
});