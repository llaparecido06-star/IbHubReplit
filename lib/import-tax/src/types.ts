import type { FieldKey, LinkedCostKey } from "./form.ts";
export interface CalculationWarning { code: string; title: string; message: string }
export interface CostLine {
  key: LinkedCostKey; label: string; currency: "USD" | "BRL"; value: number | null;
  mode: "linked" | "manual"; formula: string;
}
export interface Issue { field?: FieldKey; message: string; scope: "input" | "today" | "reform" | "sale" | "review" }
export interface TaxLine { label: string; base: number; rate: number; amount: number }
export interface Scenario {
  year: number; label: string;
  customsValue: number | null; importDuty: number | null;
  cash: number | null; credits: number | null; netCost: number | null; unitNetCost: number | null;
  salePrice: number | null; unitSalePrice: number | null;
  taxes: TaxLine[]; salesTaxes: TaxLine[];
  trace: { label: string; amount: number }[];
}
export interface ComparisonRow {
  key: string; label: string; today: number | null; reform: number | null;
  difference: number | null; percent: number | null;
}
export interface Comparison {
  today: Scenario; reform: Scenario; rows: ComparisonRow[]; issues: Issue[];
  commercialRows: { label: string; calculated: number | null; difference: number | null; percent: number | null }[];
  currentPrice: number | null;
  overPrice: { difference: number; projectedCost: number; currentPrice: number } | null;
  assumptions: string[]; drivers: string[];
  warnings: CalculationWarning[];
  costs: CostLine[];
  creditEffect: { cashDifference: number; creditDifference: number; netDifference: number } | null;
}
