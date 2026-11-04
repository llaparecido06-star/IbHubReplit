import type { ValidatedRankingIntent } from "./marketAiIntent.js";

export interface RankingPageCursor {
  offset: number;
  seen_entities: string[];
}

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export function isRankingMoreQuestion(question: string): boolean {
  const text = normalize(question).replace(/[?!.]+$/g, "").replace(/\s+/g, " ");
  return /^(?:continue|continuar|continue a lista|continuar a lista|continue please|continuer|continua|continuar por favor)$/.test(text)
    || /^(?:(?:sim|ok|por favor|pode|quero|gostaria de|agora|me)\s*[, :]?\s*)?(?:(?:ver|mostrar?|mostre|traga|trazer|listar?|liste|exibir|exiba|carregar|continuar?|continue|veja)\s+)?(?:mais(?:\s+\d+)?(?:\s+(?:opcoes|resultados|itens|rotulos|produtores|importadores|exportadores|paises|regioes))?|(?:os?\s+)?(?:proximos?|demais|restantes)(?:\s+\d+)?(?:\s+(?:opcoes|resultados|itens|rotulos|produtores|importadores|exportadores|paises|regioes))?)(?:\s+(?:da lista|do ranking|deste (?:mesmo )?recorte|no mesmo recorte|por favor))?$/.test(text)
    || /^(?:(?:show|load|see|list)\s+)?(?:more|next|remaining)(?:\s+\d+)?(?:\s+(?:options|results|items|labels|producers|importers|exporters|countries|regions))?(?:\s+please)?$/.test(text)
    || /^(?:(?:ver|mostrar|muestra|cargar)\s+)?(?:mas|siguientes|restantes)(?:\s+(?:opciones|resultados))?$/.test(text)
    || /^(?:(?:voir|afficher|charger)\s+)?(?:plus|les suivants|les autres)(?:\s+de)?(?:\s+(?:resultats|options))?$/.test(text)
    || /^(?:(?:mostra|mostrare|vedere|carica)\s+)?(?:altri|altre|piu|i prossimi)(?:\s+(?:risultati|opzioni))?$/.test(text);
}

export function rankingEntityKey(value: unknown): string {
  const name = value == null || !String(value).trim() || String(value).trim() === "-"
    ? "Outros (sem especificação na base)" : String(value).trim();
  return name.normalize("NFKC").replace(/\s+/g, " ").toUpperCase();
}

/** Read only the server-formatted numbered ranking, not arbitrary prose or suggestions. */
export function rankingEntitiesFromAnswer(answer: string): string[] {
  return answer.split("\n").flatMap(line => {
    const match = line.match(/^\s*\d+\.\s+(.+?)\s+—\s+(?=(?:-?\d+(?:[.,]\d+)?%|US\$))/);
    return match ? [rankingEntityKey(match[1])] : [];
  });
}

export function validRankingCursor(value: unknown): value is RankingPageCursor {
  if (!value || typeof value !== "object") return false;
  const cursor = value as RankingPageCursor;
  return Number.isInteger(cursor.offset) && cursor.offset > 0 && cursor.offset <= 2000
    && Array.isArray(cursor.seen_entities) && cursor.seen_entities.length === cursor.offset
    && cursor.seen_entities.every(entity => typeof entity === "string" && entity.length > 0 && entity.length <= 2000)
    && new Set(cursor.seen_entities).size === cursor.seen_entities.length;
}

export function nextRankingPage(
  previous: ValidatedRankingIntent | null,
  answer: string,
  question: string,
): ValidatedRankingIntent | null {
  if (!previous || !isRankingMoreQuestion(question)) return null;
  // These are separate analyses, not one list. Never replace them with a broader ranking.
  if ((previous.dimensions?.length ?? 1) !== 1 || (previous.rank_metrics?.length ?? 1) > 1
    || previous.comparison_years?.length || previous.single_value || previous.producer_portfolio_country
    || previous.rolling_months || previous.ytd || previous.country_scope?.length
    || previous.filters.some(filter => filter.op === "contains") || previous.or_filters?.length) return null;
  if (previous.ranking_page && !validRankingCursor(previous.ranking_page)) return null;
  const delivered = rankingEntitiesFromAnswer(answer);
  if (!delivered.length) return null;
  const seen = [...new Set([...(previous.ranking_page?.seen_entities ?? []), ...delivered])];
  if (seen.length >= 2000 || (previous.ranking_page && seen.length <= previous.ranking_page.offset)) return null;
  const explicitSize = normalize(question).match(/\b(?:mais|proximos?|next|more)\s+(\d+)\b/);
  const size = explicitSize ? Math.max(1, Math.min(50, Number(explicitSize[1]))) : 50;
  return {
    ...structuredClone(previous),
    top_n: Math.min(size, 2000 - seen.length),
    ranking_page: { offset: seen.length, seen_entities: seen },
  };
}

/** Shares must be computed by the RPC over the original scope, before this page is selected. */
export function selectRankingPage<T extends { entity?: unknown }>(
  rows: T[], cursor: RankingPageCursor, limit: number,
): { rows: T[]; hasMore: boolean } {
  if (!validRankingCursor(cursor)) throw new Error("invalid_ranking_cursor");
  const seen = new Set(cursor.seen_entities);
  const unique = rows.filter(row => {
    const key = rankingEntityKey(row.entity);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { rows: unique.slice(0, limit), hasMore: unique.length > limit };
}
