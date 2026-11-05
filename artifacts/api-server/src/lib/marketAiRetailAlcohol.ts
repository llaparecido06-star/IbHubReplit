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
export function normalizeRetailAlcoholEdit(question: string): string | null {
  // Correct only a wholly recognized edit, never a spelling inside a name.
  const q = norm(question).replace(/\bULLTIMO\b/g, "ULTIMO");
  const period = /\b(?:(?:NO|DO) )?(?:ULTIMO MES|MES MAIS RECENTE)\b/g;
  const latest = new RegExp(period.source).test(q);
  const remaining = q.replace(period, " ").replace(/\b(?:E|AGORA|APENAS|SOMENTE|SO)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  if (!/^(?:ZERO|SEM) ALCOOL$/.test(remaining)) return null;
  return latest ? "Ultimo mes sem alcool" : "Sem alcool";
}
export function isRetailAlcoholEdit(question: string): boolean {
  return normalizeRetailAlcoholEdit(question) !== null;
}

/** Closed grammar for an unqualified alcohol-free brand ranking. Unknown
 * qualifiers must go through normal interpretation, never be silently dropped.
 * This canonical call is independent of any model proposal or previous topic.
 */
export function retailAlcoholBrandQuery(question: string): Record<string, any> | null {
  const q = norm(question);
  const match = q.match(/^(?:(?:QUAIS(?: SAO)?|MOSTRE|LISTE)(?: AS)? )?(?:(?:PRINCIPAIS|MAIORES) |TOP (\d{1,2}) )?MARCAS (?:DE |DOS |DAS )?(.+)$/);
  if (!match || !/\b(?:ZERO|SEM) ALCOOL\b/.test(match[2])) return null;
  const remainder = match[2]
    .replace(/\b(?:ZERO|SEM) ALCOOL\b/g, " ")
    .replace(/\bPOR (?:VALOR|FATURAMENTO|VOLUME)\b/g, " ")
    .replace(/\b(?:(?:NO|DO|DA|NA) )?(?:ULTIMO MES|MES MAIS RECENTE|ULTIMA BASE DE PRECOS?|BASE MENSAL)\b/g, " ")
    .replace(/\b(?:(?:NOS|DOS) )?(?:ULTIMOS )?24 MESES\b|\bCONSOLIDADO(?: DE 24 MESES)?\b/g, " ")
    .replace(/\b(?:(?:NO MES|EM|MES) )?(?:0?[1-9]|1[0-2]) 20\d{2}\b/g, " ").trim();
  if (remainder) return null;
  return { tool: "get_retail_stats", group_by: "marca",
    top_n: match[1] ? Math.min(50, Math.max(1, Number(match[1]))) : 15,
    rank_by: /\bPOR VOLUME\b/.test(q) ? "volume" : "value", sem_alcool: true };
}
