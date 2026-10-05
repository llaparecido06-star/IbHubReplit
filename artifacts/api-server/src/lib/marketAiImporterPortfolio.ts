import type { RawMarketQueryIntent, ValidatedRankingIntent } from "./marketAiIntent.js";

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const key = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** Country qualifies the suppliers, not the market-wide importer ranking. */
export function inferImporterPortuguesePortfolio(question: string): RawMarketQueryIntent | null {
  const q = normalize(question);
  if (!/\b(?:maiores|principais|ranking|top)\b/.test(q)
    || !/\b(?:importador(?:a|es|as)?|distribuidor(?:a|es|as)?)\b/.test(q)
    || !/\b(?:vinicolas|produtores|fornecedores|empresas)\b/.test(q)
    || !/\b(?:portugues(?:a|as|es)?|portugal)\b/.test(q)
    || !/\b(?:cada|quantas|quantos|por importador|por distribuidor)\b/.test(q)) return null;
  // This adapter has two unambiguous annual scopes. Do not silently swallow
  // a further price, region, color, named-company or temporal qualification.
  if (/\b(?:franca|frances(?:a|as|es)?|italia|italian[oa]s?|espanha|chile|argentina|douro|alentejo|regiao|regioes|tintos?|brancos?|roses?|preco|usd|us\$|entre|ultimos|evolucao)\b/.test(q)) return null;
  const top = q.match(/\b(\d{1,2})\s+(?:maiores|principais)\b|\btop\s+(\d{1,2})\b/);
  const years = [...q.matchAll(/\b20\d{2}\b/g)].map(match => Number(match[0]));
  // Do not reinterpret a multi-year or monthly request as one annual ranking.
  if (new Set(years).size > 1 || /\b(?:meses|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/.test(q)) return null;
  return {
    action: "ranking", dimension: "distribuidor", dimensions: ["distribuidor"],
    filters: /\bvinhos?\b/.test(q) ? [{ dim: "descricao_ncm", val: "VINHOS" }] : [],
    producer_portfolio_country: "PORTUGAL",
    ano: years[0], top_n: top ? Number(top[1] ?? top[2]) : 15,
    rank_by: /\b(?:volume|c9l|caixas)\b/.test(q) ? "volume" : "value",
    rank_metrics: [/\b(?:volume|c9l|caixas)\b/.test(q) ? "volume" : "value"],
    confidence: 1, ambiguities: [], unsupported_filters: [],
    follow_up: false, clear_filters: true, clear_period: years.length > 0,
  };
}

export function isSimilarOptionsRequest(question: string): boolean {
  return /\b(?:opcoes semelhantes|opciones similares|similar options|options similaires|opzioni simili)\b/.test(normalize(question));
}

/** Recover meaning from user messages, never from an erroneous assistant receipt. */
export function recoverImporterPortfolioQuestion(
  question: string,
  history: Array<{ role: string; content?: unknown }>,
): string | null {
  if (!isSimilarOptionsRequest(question)) return null;
  for (const message of [...history].reverse()) {
    if (message.role !== "user" || typeof message.content !== "string") continue;
    if (inferImporterPortuguesePortfolio(message.content)) return message.content;
    const control = normalize(message.content).trim();
    if (isSimilarOptionsRequest(control)
      || /^(?:confirmar|alterar pesquisa|cancelar|confirm|modify research|cancel)\b/.test(control)) continue;
    // Never reach past an unrelated analytical request to an older portfolio.
    return null;
  }
  return null;
}

export function portfolioConfirmation(country: string, lang: string): string {
  const texts: Record<string, string> = {
    pt: `- Detalhamento: nomes e quantidade de produtores identificados de ${country} por importador. A origem restringe apenas o detalhamento; o ranking dos importadores considera todas as origens.`,
    en: `- Details: names and count of identified producers from ${country} per importer. Origin applies only to these details; importers are ranked across all origins.`,
    es: `- Detalle: nombres y cantidad de productores identificados de ${country} por importador. El origen limita solo el detalle; el ranking incluye todos los orígenes.`,
    fr: `- Détail : noms et nombre de producteurs identifiés de ${country} par importateur. L’origine limite uniquement le détail ; le classement inclut toutes les origines.`,
    it: `- Dettaglio: nomi e numero di produttori identificati di ${country} per importatore. L’origine limita solo il dettaglio; la classifica include tutte le origini.`,
  };
  return texts[lang.split("-")[0]] ?? texts.pt;
}

export function groupImporterProducers(
  rows: Array<Record<string, unknown>>,
  importerColumn: string,
  producerColumn: string,
): Map<string, string[]> {
  const groups = new Map<string, Set<string>>();
  for (const row of rows) {
    const importer = key(row[importerColumn]);
    const producer = key(row[producerColumn]);
    if (!importer || !producer || /^(?:OUTROS(?: \(SEM ESPECIFICAÇÃO\))?|N[ÃA]O INFORMADO|SEM ESPECIFICA[ÇC][ÃA]O|N\/A|-)$/.test(producer)) continue;
    const producers = groups.get(importer) ?? new Set<string>();
    producers.add(producer);
    groups.set(importer, producers);
  }
  return new Map([...groups].map(([importer, producers]) => [importer, [...producers].sort()]));
}

/**
 * One bounded, paginated source read supplies COMPLETE distinct producer lists.
 * It does not count only the first 15 producer-ranking rows. Any incomplete
 * read fails the whole analysis, rather than delivering/charging a partial list.
 */
export async function queryImporterPortfolio(input: {
  db: any;
  intent: ValidatedRankingIntent;
  rankingParams: Record<string, unknown>;
  columnFor: (dimension: string) => string | null | undefined;
  lang: string;
}): Promise<{ answer: string; complete: boolean; blocks: string[] }> {
  const { db, intent, rankingParams, columnFor } = input;
  const country = intent.producer_portfolio_country;
  if (!country) return { answer: "⚠️ O detalhamento de produtores não foi validado.", complete: false, blocks: [] };
  const { data: ranking, error: rankingError } = await db.rpc("market_brasil_imports_filtered", rankingParams);
  if (rankingError) throw rankingError;
  if (!Array.isArray(ranking) || !ranking.length) return {
    answer: "NÃO ENCONTRADO NA BASE. Não há importadores no período e recorte solicitados.",
    complete: false,
    blocks: [],
  };
  const importerColumn = columnFor("distribuidor");
  const producerColumn = columnFor("produtor");
  const countryColumn = columnFor("pais_origem");
  if (!importerColumn || !producerColumn || !countryColumn) throw new Error("Portfolio source columns unavailable");
  const sourceRows: Array<Record<string, unknown>> = [];
  const pageSize = 1000;
  const deadline = Date.now() + 60_000;
  let expectedRows: number | null = null;
  for (let offset = 0; ;) {
    if (offset >= 100_000 || Date.now() >= deadline) throw new Error("Portfolio source read incomplete");
    let query = db.from("market_brasil_imports")
      .select([importerColumn, producerColumn, countryColumn].map(column => JSON.stringify(column)).join(","),
        offset === 0 ? { count: "exact" } : undefined)
      .ilike(countryColumn, `%${country}%`)
      // This source has no synthetic id. Ordering by every selected value
      // keeps pagination stable; tied rows are identical for distinct counts.
      .order(JSON.stringify(importerColumn), { ascending: true })
      .order(JSON.stringify(producerColumn), { ascending: true })
      .order(JSON.stringify(countryColumn), { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (rankingParams.p_ano_corte != null) query = query.gte("ANO", rankingParams.p_ano_corte);
    if (rankingParams.p_ano_fim != null) query = query.lte("ANO", rankingParams.p_ano_fim);
    // Monthly and complex price scopes need their own exact source adapter.
    // Never claim completeness when the detail scope cannot be reproduced.
    if (rankingParams.p_mes_min != null || rankingParams.p_mes_max != null
      || intent.preco_min_usd != null || intent.preco_max_usd != null
      || intent.rolling_months != null || intent.or_filters?.length) throw new Error("Unsupported portfolio detail scope");
    for (const filter of intent.filters) {
      const column = columnFor(filter.dim);
      if (!column) throw new Error("Unsupported portfolio filter");
      query = query.ilike(column, `%${filter.val.replace(/[\\%_]/g, "\\$&")}%`);
    }
    if (Array.isArray(rankingParams.p_produtos) && rankingParams.p_produtos.length) {
      query = query.in("DESCRICAO_NCM", rankingParams.p_produtos);
    }
    const { data, error, count } = await query;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Portfolio source read unavailable");
    if (offset === 0) {
      if (!Number.isInteger(count) || count < 0 || count > 100_000) throw new Error("Portfolio source completeness unavailable");
      expectedRows = count;
    }
    sourceRows.push(...data);
    offset += data.length;
    if (offset === expectedRows) break;
    if (!data.length || offset > expectedRows!) throw new Error("Portfolio source read incomplete");
  }
  const groups = groupImporterProducers(
    sourceRows.filter(row => key(row[countryColumn]) === country), importerColumn, producerColumn,
  );
  const lang = input.lang.split("-")[0];
  const words: Record<string, { title: string; producers: string; none: string; note: string }> = {
    pt: { title: "Importadores — ranking geral", producers: "produtores portugueses identificados", none: "Nenhum produtor português identificado neste recorte.", note: "Contagem de nomes distintos de produtores/empresas registrados na base, não de rótulos. Os produtores se referem somente ao período consultado." },
    en: { title: "Importers — overall ranking", producers: "identified Portuguese producers", none: "No Portuguese producer identified in this scope.", note: "Counts distinct producer/company names in the database, not wine labels. Producers refer only to the queried period." },
    es: { title: "Importadores — ranking general", producers: "productores portugueses identificados", none: "Ningún productor portugués identificado en este recorte.", note: "Cuenta nombres distintos de productores/empresas registrados, no etiquetas. Los productores corresponden solo al período consultado." },
    fr: { title: "Importateurs — classement général", producers: "producteurs portugais identifiés", none: "Aucun producteur portugais identifié dans ce périmètre.", note: "Compte les noms distincts de producteurs/entreprises enregistrés, pas les étiquettes. Les producteurs correspondent uniquement à la période consultée." },
    it: { title: "Importatori — classifica generale", producers: "produttori portoghesi identificati", none: "Nessun produttore portoghese identificato in questo ambito.", note: "Conta i nomi distinti di produttori/aziende registrati, non le etichette. I produttori si riferiscono solo al periodo consultato." },
  };
  const text = words[lang] ?? words.pt;
  const metric = intent.rank_by === "volume" ? "C9L" : "FOB";
  const entries = ranking.map((row: any, index: number) => {
    const name = key(row.entity ?? row.nome ?? row.ent);
    if (!name) throw new Error("Importer ranking entity missing");
    const producers = groups.get(name) ?? [];
    const share = Number(row.share_pct);
    if (!Number.isFinite(share)) throw new Error("Importer ranking share missing");
    return {
      rank: `${index + 1}. ${name} — ${share.toFixed(1)}% (${metric})`,
      detail: `### ${index + 1}. ${name}\n${text.producers}: **${producers.length}**\n${producers.length ? producers.map(name => `- ${name}`).join("\n") : text.none}`,
    };
  });
  const blocks = [
    `## ${text.title} — ${rankingParams.p_ano_corte === rankingParams.p_ano_fim
      ? rankingParams.p_ano_corte ?? "" : `${rankingParams.p_ano_corte ?? ""}–${rankingParams.p_ano_fim ?? ""}`}\n${entries.map(entry => entry.rank).join("\n")}`,
    `${portfolioConfirmation(country, input.lang)}\n\n${entries.map(entry => entry.detail).join("\n\n")}\n\n${text.note}`,
  ];
  return { answer: blocks.join("\n\n"), complete: true, blocks };
}
