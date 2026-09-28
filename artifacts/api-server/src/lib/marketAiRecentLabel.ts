/** Direct monthly questions about one named Brasil-imports label. */
export type RecentLabelQuestion =
  | { kind: "latest_price"; label: string }
  | { kind: "year_months"; label: string; year: number };

export const BRASIL_IMPORTS_MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function parseRecentLabelQuestion(question: string, currentYear: number): RecentLabelQuestion | null {
  const text = question.trim().replace(/[?.!]+\s*$/, "").trim();
  const price = text.match(
    /^(?:qual\s+(?:(?:é|e|foi)\s+)?o\s+)?preço\s+médio\s+da\s+última\s+importação\s+do\s+rótulo\s+(.+)$/iu,
  );
  const months = text.match(
    /^quando\s+foram\s+as\s+importações\s+(?:do\s+rótulo\s+|de\s+)(.+?)\s+(?:nesse|neste|no\s+corrente)\s+ano$/iu,
  );
  const label = (price?.[1] ?? months?.[1])?.trim();
  if (!label || label.length > 120 || /[?,;:]/.test(label)) return null;
  return price
    ? { kind: "latest_price", label }
    : months ? { kind: "year_months", label, year: currentYear } : null;
}

export function formatRecentLabelResult(
  request: RecentLabelQuestion,
  label: string,
  months: number[],
  price?: number | null,
  periodYear?: number,
): string {
  const ordered = [...new Set(months)].filter(month => Number.isInteger(month) && month >= 1 && month <= 12)
    .sort((a, b) => a - b);
  if (request.kind === "year_months") {
    return ordered.length
      ? `Em ${request.year}, há registros de importação do rótulo ${label} em ${ordered.map(month => BRASIL_IMPORTS_MONTHS[month - 1]).join(", ")}. A base informa mês e ano, não a data de cada operação.`
      : `Não encontrei registros de importação do rótulo ${label} em ${request.year}. A base informa mês e ano, não a data de cada operação.`;
  }
  const last = ordered.at(-1);
  if (!last) return `Não encontrei importações do rótulo ${label} na base.`;
  const period = `${BRASIL_IMPORTS_MONTHS[last - 1]} de ${periodYear}`;
  if (price == null || !Number.isFinite(price) || price <= 0) {
    return `O último mês com registros do rótulo ${label} é ${period}; não foi possível calcular o preço médio de forma confiável nesse mês. A base não informa a data de uma operação individual.`;
  }
  return `No último mês com registros do rótulo ${label}, ${period}, o preço médio ponderado foi US$ ${price.toFixed(2)}/C9L (soma do FOB dividida pela soma do C9L no mês). A base não informa a data de uma operação individual.`;
}