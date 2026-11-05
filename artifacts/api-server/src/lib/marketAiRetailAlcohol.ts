const norm = (value: unknown) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const phrase = /\b(?:(?:ZERO|SEM)\s+[AÁ]LCOOL|ALCOHOL[- ]FREE|WITHOUT ALCOHOL|SIN ALCOHOL|SANS ALCOOL|SENZA ALCOL)\b/gi;

/** Classification words are not brand names, unless explicitly named as one. */
export function retailAlcoholQuestion(question: string): { requested: boolean; catalogQuestion: string } {
  let requested = false;
  const catalogQuestion = question.replace(phrase, (match: string, offset: number) => {
    if (/\b(?:marca|fabricante|empresa|regi[aã]o|doc|uva)\s*[:=]\s*$/i.test(question.slice(0, offset))) return match;
    requested = true;
    return "VINHOS";
  });
  return { requested, catalogQuestion };
}
export const isRetailAlcoholFreeRequest = (question: string) => retailAlcoholQuestion(question).requested;

/** Proven source labels only: mixed styles and product names do not establish
 * alcohol content. The monthly and consolidated vocabularies remain separate.
 */
export function retailAlcoholFreeLabel(value: unknown): boolean {
  return /^(?:(?:VINHO|ESPUMANTE) )?(?:(?:BRANCO|TINTO|ROSE) )?(?:SEM|ZERO) ALCOOL$/.test(norm(value));
}
export function isRetailAlcoholEdit(question: string): boolean {
  const q = norm(question);
  return /^(?:(?:ULTIMO MES|MES MAIS RECENTE|APENAS|SOMENTE|SO|E|AGORA) )?(?:ZERO|SEM) ALCOOL(?: (?:NO )?ULTIMO MES)?$/.test(q);
}
