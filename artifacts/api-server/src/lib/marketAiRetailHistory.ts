type HistoryLocale = { question: string; note: string };
const locales: Record<string, HistoryLocale> = {
  pt: {
    question: "Consultar este mesmo recorte no consolidado dos últimos 24 meses.",
    note: "Também podemos consultar este mesmo recorte no consolidado dos últimos 24 meses. Essa é uma nova pesquisa: se houver entrega de dados, será consumido outro crédito.",
  },
  en: {
    question: "Query this same scope in the consolidated last 24 months.",
    note: "You can also query this same scope in the consolidated last 24 months. This is a new search: another credit is used only if data is delivered.",
  },
  es: {
    question: "Consultar este mismo recorte en el consolidado de los últimos 24 meses.",
    note: "También podemos consultar este mismo recorte en el consolidado de los últimos 24 meses. Es una nueva consulta: se consume otro crédito solo si se entregan datos.",
  },
  fr: {
    question: "Consulter ce même périmètre dans le consolidé des 24 mois.",
    note: "Vous pouvez aussi consulter ce même périmètre dans le consolidé des 24 mois. Il s’agit d’une nouvelle recherche : un autre crédit est utilisé uniquement si des données sont fournies.",
  },
  it: {
    question: "Consultare questo stesso perimetro nel consolidato degli ultimi 24 mesi.",
    note: "È possibile consultare lo stesso perimetro nel consolidato degli ultimi 24 mesi. È una nuova ricerca: viene utilizzato un altro credito solo se vengono forniti dati.",
  },
};
const norm = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().trim().replace(/\s+/g, " ");
export type RetailDataSource = "monthly" | "ytd" | "consolidated";
const defaultRetailSources = new Set<RetailDataSource>(["ytd"]);
export function isRetailSourceEnabled(source: RetailDataSource, configured = process.env.MARKET_AI_RETAIL_ACTIVE_SOURCES): boolean {
  if (configured == null || !configured.trim()) return defaultRetailSources.has(source);
  return configured.split(",").map(value => value.trim().toLowerCase()).includes(source);
}
export function retailSourceUnavailableMessage(language: string): string {
  const key = language.toLowerCase().split(/[-_]/)[0];
  const messages: Record<string, string> = {
    pt: "Por enquanto, somente a base Retail YTD acumulada de JAN–NOV está ativa em Brasil > Varejo. Não consultei outra base e nenhum crédito foi consumido. Reformule a pergunta para o período acumulado disponível.",
    en: "For now, only the Retail YTD JAN–NOV cumulative dataset is active in Brazil > Retail. I did not query another source, and no credit was used. Please rephrase your question for the available cumulative period.",
    es: "Por ahora, solo está activa la base Retail YTD acumulada de ENE–NOV en Brasil > Varejo. No consulté otra base y no se consumió ningún crédito. Reformula la pregunta para el período acumulado disponible.",
    fr: "Pour le moment, seule la base cumulée Retail YTD de JAN–NOV est active dans Brésil > Varejo. Aucune autre source n’a été consultée et aucun crédit n’a été utilisé. Reformulez la question pour la période cumulée disponible.",
    it: "Per ora, in Brasile > Retail è attiva solo la base cumulativa Retail YTD GEN–NOV. Non ho consultato altre fonti e non è stato utilizzato alcun credito. Riformula la domanda per il periodo cumulativo disponibile.",
  };
  return messages[key] ?? messages.pt;
}
const latestLocales: Record<string, HistoryLocale> = {
  pt: {
    question: "Consultar este mesmo recorte na última base mensal de preços disponível.",
    note: "Também podemos consultar este mesmo recorte na última base mensal de preços disponível. Essa é uma nova pesquisa: se houver entrega de dados, será consumido outro crédito.",
  },
  en: {
    question: "Query this same scope in the latest monthly price dataset.",
    note: "You can also query this same scope in the latest monthly price dataset. This is a new search: another credit is used only if data is delivered.",
  },
  es: {
    question: "Consultar este mismo recorte en la última base mensual de precios disponible.",
    note: "También podemos consultar este mismo recorte en la última base mensual de precios disponible. Es una nueva consulta: se consume otro crédito solo si se entregan datos.",
  },
  fr: {
    question: "Consulter ce même périmètre dans la dernière base mensuelle de prix disponible.",
    note: "Vous pouvez aussi consulter ce même périmètre dans la dernière base mensuelle de prix disponible. Il s’agit d’une nouvelle recherche : un autre crédit est utilisé uniquement si des données sont fournies.",
  },
  it: {
    question: "Consultare questo stesso perimetro nella base mensile dei prezzi più recente disponibile.",
    note: "È possibile consultare lo stesso perimetro nella base mensile dei prezzi più recente disponibile. È una nuova ricerca: viene utilizzato un altro credito solo se vengono forniti dati.",
  },
};
const ytdOfferLocales: Record<string, { monthly: string; consolidated: string }> = {
  pt: {
    monthly: "Também é possível consultar este recorte na base mensal mais recente. É uma nova pesquisa: outro crédito só é consumido se houver entrega de dados.",
    consolidated: "Também é possível consultar este recorte no consolidado histórico de 24 meses. É uma nova pesquisa: outro crédito só é consumido se houver entrega de dados.",
  },
  en: {
    monthly: "You can also query this scope in the latest monthly dataset. This is a new search: another credit is used only if data is delivered.",
    consolidated: "You can also query this scope in the 24-month historical consolidated dataset. This is a new search: another credit is used only if data is delivered.",
  },
  es: {
    monthly: "También puedes consultar este recorte en la base mensual más reciente. Es una nueva consulta: se consume otro crédito solo si se entregan datos.",
    consolidated: "También puedes consultar este recorte en el consolidado histórico de 24 meses. Es una nueva consulta: se consume otro crédito solo si se entregan datos.",
  },
  fr: {
    monthly: "Vous pouvez aussi consulter ce périmètre dans la source mensuelle la plus récente. Cette nouvelle recherche ne consomme un autre crédit que si des données sont fournies.",
    consolidated: "Vous pouvez aussi consulter ce périmètre dans le consolidé historique des 24 mois. Cette nouvelle recherche ne consomme un autre crédit que si des données sont fournies.",
  },
  it: {
    monthly: "Puoi anche consultare questo perimetro nella fonte mensile più recente. È una nuova ricerca: viene utilizzato un altro credito solo se vengono forniti dati.",
    consolidated: "Puoi anche consultare questo perimetro nel consolidato storico di 24 mesi. È una nuova ricerca: viene utilizzato un altro credito solo se vengono forniti dati.",
  },
};
export function isRetailLatestQuestion(question: string): boolean {
  return Object.values(latestLocales).some(value => norm(value.question) === norm(question));
}
export function appendRetailLatestOffer(answer: string, language: string): string {
  return appendOffer(answer, language, latestLocales);
}
export function isRetailHistoryQuestion(question: string): boolean {
  return Object.values(locales).some(value => norm(value.question) === norm(question));
}
export function appendRetailHistoryOffer(answer: string, language: string): string {
  return appendOffer(answer, language, locales);
}
export function appendRetailYtdSourceOffers(answer: string, language: string): string {
  const key = language.toLowerCase().split(/[-_]/)[0];
  const messages = ytdOfferLocales[key] ?? ytdOfferLocales.pt;
  const monthly = latestLocales[key] ?? latestLocales.pt;
  const consolidated = locales[key] ?? locales.pt;
  const label = ({pt:"também",en:"also",es:"también",fr:"aussi",it:"anche"} as Record<string,string>)[key] ?? "também";
  return `${answer}\n\n${messages.monthly}\n\n${messages.consolidated}\n\n💡 Explore ${label}:\n- ${monthly.question}\n- ${consolidated.question}`;
}
function appendOffer(answer: string, language: string, choices: Record<string, HistoryLocale>): string {
  const key = language.toLowerCase().split(/[-_]/)[0];
  const locale = choices[key] ?? choices.pt;
  const label = ({pt:"também",en:"also",es:"también",fr:"aussi",it:"anche"} as Record<string,string>)[key] ?? "também";
  // Existing web/mobile clients parse this block when reopening a saved chat,
  // hide it from the message body and render its questions as clickable chips.
  return `${answer}\n\n${locale.note}\n\n💡 Explore ${label}:\n- ${locale.question}`;
}
/** Reconstruct the same chip from persisted answers without another provider call. */
export function retailHistorySuggestions(answer: string): string[] {
  const ytdLocales = Object.values(ytdOfferLocales);
  if (ytdLocales.some(locale => answer.includes(locale.monthly))
    && ytdLocales.some(locale => answer.includes(locale.consolidated))) {
    const key = Object.keys(ytdOfferLocales).find(locale =>
      answer.includes(ytdOfferLocales[locale].monthly)
      && answer.includes(ytdOfferLocales[locale].consolidated)) ?? "pt";
    return [latestLocales[key].question, locales[key].question];
  }
  if (answer.includes("Fonte: consolidado de 24 meses")) {
    return Object.values(latestLocales).filter(locale => answer.includes(locale.note)).map(locale => locale.question);
  }
  if (!answer.includes("Fonte: Retail mensal")) return [];
  return Object.values(locales).filter(locale => answer.includes(locale.note)).map(locale => locale.question);
}
/** Only replay server-owned Retail calls, never a tool/plan supplied by the client. */
export function retailHistoryCalls(previous: unknown): Array<Record<string, any>> {
  const plan = previous as { mode?: string; table_name?: string; execution?: { tool_args?: unknown } } | undefined;
  if (plan?.mode !== "retail" || plan.table_name !== "market_brasil_retail") return [];
  const calls = plan.execution?.tool_args;
  const allowed = new Set(["search_retail_products", "get_retail_stats", "query_retail_stats",
    "query_retail_brand_price_stats", "query_retail_product_price_stats"]);
  if (!Array.isArray(calls) || !calls.length || calls.length > 20
    || calls.some(call => !call || !allowed.has(call.tool))) return [];
  return structuredClone(calls).map(call => Object.fromEntries(
    Object.entries(call).filter(([key]) => !key.startsWith("_"))));
}
