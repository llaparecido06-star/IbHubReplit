import { describe, expect, it } from "vitest";
import {
  applyCountryTradePeriodToIntent,
  constrainCountryTradePeriod,
  countryTradePeriodUnavailable,
  findUnavailableCountryTradeYears,
  isCountryTradePeriodRestricted,
  unavailableCountryTradePeriodMessage,
} from "../lib/marketAiPeriodAvailability.js";

describe("market AI country trade period access", () => {
  it("restricts only the dedicated country trade datasets", () => {
    expect(isCountryTradePeriodRestricted("IMP_PERU")).toBe(true);
    expect(isCountryTradePeriodRestricted("EXP_BRASIL")).toBe(true);
    expect(isCountryTradePeriodRestricted("market_brasil_imports")).toBe(false);
    expect(isCountryTradePeriodRestricted("market_global")).toBe(false);
  });

  it("finds unavailable years in the request and validated intent", () => {
    expect(findUnavailableCountryTradeYears("IMP_PERU", "Compare 2019 com 2024", {
      comparison_years: [2022, 2024],
    })).toEqual([2019, 2022]);
    expect(findUnavailableCountryTradeYears("market_brasil_imports", "Dados de 2019")).toEqual([]);
  });

  it("clamps broad country periods to 2024 without changing other filters", () => {
    expect(constrainCountryTradePeriod("IMP_MEXICO", {
      anoMin: 2018,
      anoMax: 2026,
      mesMin: 2,
      mesMax: 8,
    })).toEqual({ anoMin: 2024, anoMax: 2026, mesMin: 2, mesMax: 8 });
    expect(constrainCountryTradePeriod("market_global", { anoMin: 2018, anoMax: 2026 }))
      .toEqual({ anoMin: 2018, anoMax: 2026 });
  });

  it("applies the available period to an otherwise unbounded country query", () => {
    expect(applyCountryTradePeriodToIntent("IMP_PERU", {}, {
      anoMin: 2024,
      anoMax: 2026,
    })).toMatchObject({
      ano_inicio: 2024,
      ano_fim: 2026,
    });
    expect(applyCountryTradePeriodToIntent("IMP_PERU", { ano: 2025 }, {
      anoMin: 2024,
      anoMax: 2026,
    })).toMatchObject({ ano: 2025 });
    expect(applyCountryTradePeriodToIntent("market_brasil_imports", {}, {
      anoMin: 2024,
      anoMax: 2026,
    })).not.toHaveProperty("ano_inicio");
  });

  it("rejects old-only and old comparison windows", () => {
    expect(countryTradePeriodUnavailable("EXP_CHILE", { anoMax: 2023 })).toBe(true);
    expect(countryTradePeriodUnavailable("EXP_CHILE", { anoMax: 2025 }, [2019, 2025])).toBe(true);
    expect(countryTradePeriodUnavailable("EXP_CHILE", { anoMax: 2025 }, [2024, 2025])).toBe(false);
  });

  it("returns localized no-credit notices", () => {
    expect(unavailableCountryTradePeriodMessage("pt")).toContain("nenhum crédito foi descontado");
    expect(unavailableCountryTradePeriodMessage("en")).toContain("no credit was used");
  });
});
