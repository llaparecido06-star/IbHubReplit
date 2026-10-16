/** Direct monthly questions about one named Brasil-imports label. */
export type RecentLabelQuestion =
  | { kind: "latest_price"; label: string; year?: number }
  | { kind: "latest_value"; label: string; year?: number }
  | { kind: "latest_month"; label: string; year?: number }
  | { kind: "year_months"; label: string; year: number };

export const BRASIL_IMPORTS_MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function parseRecentLabelQuestion(question: string, currentYear: number): RecentLabelQuestion | null {
  const text = question.trim().replace(/[?.!]+\s*$/, "").trim().normalize("NFC");
  // Portuguese accents fold to one character each, preserving the captured
  // label's offsets in the original question (and thus its original spelling).
  const folded = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const period = folded.match(/\s+(?:(?:em|no ano de)\s+((?:19|20)\d{2})|(?:nesse|neste|este|no corrente|no atual)\s+ano)$/u);
  const stem = period ? folded.slice(0, -period[0].length) : folded;
  const pricePatterns = [
    /^(?:(?:quando\s+e\s+)?qual\s+(?:(?:e|foi)\s+)?o\s+)?preco medio da ultima importacao (?:do rotulo (?:de |do |da )?|de )(.+)$/u,
    /^(?:(?:quando\s+e\s+)?qual\s+(?:(?:e|foi)\s+)?o\s+)?preco(?: medio)? (?:no|do) mes mais recente (?:do rotulo (?:de |do |da )?|de )(.+)$/u,
    /^(?:(?:quando\s+e\s+)?qual\s+(?:(?:e|foi)\s+)?o\s+)?preco medio da importacao mais recente (?:do rotulo (?:de |do |da )?|de )(.+)$/u,
  ];
  const valuePatterns = [
    /^(?:(?:quando\s+e\s+)?qual\s+(?:(?:e|foi)\s+)?o\s+)?valor(?: fob)? da (?:ultima importacao|importacao mais recente) (?:do rotulo (?:de |do |da )?|de |do |da )(.+)$/u,
  ];
  const latestMonthPatterns = [
    /^(?:(?:qual\s+(?:foi\s+)?a|a)\s+)?(?:ultima importacao|importacao mais recente) (?:do rotulo (?:de |do |da )?|de |do |da )(.+)$/u,
    /^quando (?:foi|ocorreu) a (?:ultima importacao|importacao mais recente) (?:do rotulo (?:de |do |da )?|de |do |da )(.+)$/u,
    /^qual (?:foi )?o (?:ultimo mes|mes mais recente) com importacoes (?:do rotulo (?:de |do |da )?|de |do |da )(.+)$/u,
  ];
  const monthPatterns = [
    /^quando (?:foram|ocorreram) as importacoes (?:do rotulo (?:de |do |da )?|de )(.+)$/u,
    /^(?:em )?quais meses (?:o rotulo )?(.+?) (?:entrou|foi importado|teve importacoes)$/u,
    /^(?:em )?quais meses (?:houve )?importacoes (?:do rotulo (?:de |do |da )?|de )(.+)$/u,
  ];
  const price = pricePatterns.map(pattern => stem.match(pattern)).find(Boolean);
  const value = !price && valuePatterns.map(pattern => stem.match(pattern)).find(Boolean);
  const latestMonth = !price && !value && latestMonthPatterns.map(pattern => stem.match(pattern)).find(Boolean);
  const months = !price && !value && !latestMonth && period ? monthPatterns.map(pattern => stem.match(pattern)).find(Boolean) : null;
  const matched = price || value || latestMonth || months;
  if (!matched) return null;
  const start = matched.index! + matched[0].lastIndexOf(matched[1]);
  const label = text.slice(start, start + matched[1].length).trim();
  if (!label || label.length > 120 || /[?,;:]|\b(?:ranking|top\s+\d+)\b/i.test(label)) return null;
  const year = period?.[1] ? Number(period[1]) : currentYear;
  if (price) return { kind: "latest_price", label, ...(period ? { year } : {}) };
  if (value) return { kind: "latest_value", label, ...(period ? { year } : {}) };
  if (latestMonth) return { kind: "latest_month", label, ...(period ? { year } : {}) };
  return { kind: "year_months", label, year };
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
  if (!last) return request.year
    ? `Não encontrei importações do rótulo ${label} em ${request.year}. A base informa mês e ano, não a data de cada operação.`
    : `Não encontrei importações do rótulo ${label} na base. A base informa mês e ano, não a data de cada operação.`;
  const period = `${BRASIL_IMPORTS_MONTHS[last - 1]} de ${periodYear}`;
  if (price == null || !Number.isFinite(price) || price <= 0) {
    return `O último mês com registros do rótulo ${label} é ${period}; não foi possível calcular o preço médio de forma confiável nesse mês. A base não informa a data de uma operação individual.`;
  }
  return `No último mês com registros do rótulo ${label}, ${period}, o preço médio ponderado foi US$ ${price.toFixed(2)}/C9L (soma do FOB dividida pela soma do C9L no mês). A base não informa a data de uma operação individual.`;
}