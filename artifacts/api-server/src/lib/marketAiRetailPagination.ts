import { retailHistoryCalls } from "./marketAiRetailHistory.js";

const questions: Record<string, string> = {
  pt: "Mostrar os demais SKUs deste mesmo recorte.",
  en: "Show the remaining SKUs in this same scope.",
  es: "Mostrar los demás SKUs de este mismo recorte.",
  fr: "Afficher les autres SKU de ce même périmètre.",
  it: "Mostrare gli altri SKU di questo stesso perimetro.",
};
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
export function isRetailRemainingQuestion(question: string): boolean {
  return Object.values(questions).some(value => norm(value) === norm(question));
}
/** Continue only a single server-owned product ranking, never client-provided scope. */
export function retailRemainingCalls(previous: unknown): Array<Record<string, any>> {
  const calls = retailHistoryCalls(previous);
  if (calls.length !== 1 || calls[0].tool !== "search_retail_products") return [];
  const call = calls[0];
  const offset = Number(call.product_offset ?? 0);
  const limit = Number(call.limit ?? call.top_n ?? 15);
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 50) return [];
  return [{ ...call, product_offset: offset + limit, limit: 50 }];
}
export function appendRetailRemainingOffer(answer: string, language: string): string {
  if (!/Exibindo (?:\d+ a )?\d+ de \d+ registros validados; a lista não é completa\./.test(answer)) return answer;
  const key = language.toLowerCase().split(/[-_]/)[0];
  const label = ({ pt: "também", en: "also", es: "también", fr: "aussi", it: "anche" } as Record<string, string>)[key] ?? "também";
  return `${answer}\n\n💡 Explore ${label}:\n- ${questions[key] ?? questions.pt}`;
}
export function retailRemainingSuggestions(answer: string): string[] {
  return Object.values(questions).filter(value => answer.includes(`- ${value}`));
}
