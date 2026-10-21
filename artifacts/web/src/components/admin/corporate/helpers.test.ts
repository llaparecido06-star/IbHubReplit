import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calcTotals, parseMoneyToCents, parseBps, validateForm, emptyForm,
  formFromTerms, savePending, loadPending, clearPending,
} from "./helpers";
import { canReadCorporateContracts, canManageCorporateContracts } from "../../../services/corporateAccess";

const form = () => ({
  ...emptyForm(), company_name: "Empresa Sintética", financial_contact_name: "Contato de Teste",
  financial_contact_email: "fixture@example.invalid", plan_id: "empresa" as const,
  seat_count: "6", unit_price: "374,99", discount: "10,25",
  starts_at: "2026-11-01T09:00", ends_at: "2027-11-01T09:00",
});
afterEach(() => vi.unstubAllGlobals());
describe("Corporate CRM form boundary without real data", () => {
  it.each([
    ["374,99", 37499], ["1.234,56", 123456], ["1234.56", 123456],
    ["0", 0], ["1.000", 100000], ["1.000.000,00", 100000000],
    ["-1", null], ["1.2.3,45", null], ["1,234", null], ["1e3", null],
    ["1.000.000,01", null], ["", null],
  ])("parses money %s without silent regrouping", (value, result) => {
    expect(parseMoneyToCents(value as string)).toBe(result);
  });
  it.each([["10,25",1025],["100%",10000],["0",0],["1%2",null],["100.01",null],["1.234",null]])(
    "parses discount %s to exact basis points", (value, result) => expect(parseBps(value as string)).toBe(result),
  );
  it("matches SQL rounding, including a half cent and the largest allowed contract", () => {
    expect(calcTotals(6,37499,1025)).toEqual({ gross:224994n, total:201932n });
    expect(calcTotals(1,1,5000)).toEqual({ gross:1n,total:1n });
    expect(calcTotals(1000,100000000,0).total).toBe(100000000000n);
  });
  it("validates the same field limits as the HTTP contract", () => {
    const result = validateForm(form());
    expect(result.errors).toEqual({});
    expect(result.terms?.seat_count).toBe(6);
    expect(result.terms?.discount_bps).toBe(1025);
    expect(validateForm({ ...form(), company_name: "x" }).errors.company_name).toBeTruthy();
    expect(validateForm({ ...form(), financial_contact_name: "x".repeat(201) }).errors.financial_contact_name).toBeTruthy();
    expect(validateForm({ ...form(), seat_count: "1.5" }).errors.seat_count).toBeTruthy();
    expect(validateForm({ ...form(), ends_at: form().starts_at }).errors.ends_at).toBeTruthy();
    expect(validateForm({ ...form(), unit_price: "0" }).errors).toEqual({});
    expect(validateForm(formFromTerms(result.terms!)).terms).toEqual(result.terms);
  });
  it("keeps an identical recovery payload and key across a same-tab reload", () => {
    const stored = new Map<string,string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key:string) => stored.get(key) ?? null,
      setItem: (key:string,value:string) => stored.set(key,value),
      removeItem: (key:string) => stored.delete(key),
    });
    const pending = {
      kind: "create" as const, terms: validateForm(form()).terms!,
      key: "00000000-0000-4000-8000-000000000901", at: "2026-10-21T16:00:00Z",
    };
    expect(savePending("fixture_admin",pending)).toBe(true);
    expect(loadPending("fixture_admin")).toEqual(pending);
    expect(loadPending("different_admin")).toBeNull();
    clearPending("fixture_admin");
    expect(loadPending("fixture_admin")).toBeNull();
  });
  it("refuses to claim persistence if storage is unavailable", () => {
    vi.stubGlobal("sessionStorage", { setItem: () => { throw new Error("Storage disabled"); } });
    expect(savePending("fixture_admin", {} as never)).toBe(false);
  });
  it("does not grant corporate read access from manage alone", () => {
    const writeOnly = { is_super_admin:false, permissions:["admin.crm_companies","finance.manage"] };
    expect(canReadCorporateContracts(writeOnly)).toBe(false);
    expect(canManageCorporateContracts(writeOnly)).toBe(true);
    expect(canReadCorporateContracts({ ...writeOnly,permissions:["admin.crm_companies","finance.read"] })).toBe(true);
    expect(canManageCorporateContracts({ ...writeOnly,permissions:["admin.crm_companies","finance.read"] })).toBe(false);
    expect(canReadCorporateContracts({ is_super_admin:true,permissions:[] })).toBe(true);
  });
});
