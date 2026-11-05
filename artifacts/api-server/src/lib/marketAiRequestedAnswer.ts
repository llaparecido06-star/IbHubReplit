import type { RawMarketQueryIntent } from "./marketAiIntent.js";

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** A label listing ordered by volume is not a request for absolute volumes. */
export function requestedLabelDimension(question: string): "rotulo" | null {
  const text = fold(question);
  const head = text.match(/^(?:(?:e\s+)?(?:quais?\s+(?:sao\s+)?|(?:mostre|liste|listar|mostrar|ranking)\s+(?:de\s+)?))?(?:(?:os|as)\s+)?(?:(?:principais|maiores|top\s+\d+)\s+)?(?:rotulos?|labels?|vinhos?)\b/);
  if (!head || /^\s*(?:e|ou|\/|,)\s*(?:os?\s+|as?\s+)?(?:produtor|exportador|importador|distribuidor)/.test(text.slice(head[0].length))) return null;
  return "rotulo";
}

/**
 * Identify the requested output, not every actor mentioned in the sentence.
 * "Rótulos do produtor X importados pelo distribuidor Y" is not an actor ranking.
 * Deliberately narrow: ambiguous/composite requests stay with the main planner.
 */
export function requestedCommercialDimension(question: string): "produtor" | "distribuidor" | null {
  const text = fold(question);
  const subject = text.match(
    /^(?:(?:e\s+)?(?:quais?\s+(?:sao\s+)?|(?:mostre|liste|listar|mostrar|ranking)\s+(?:de\s+)?|e\s+de\s+))?(?:(?:os|as)\s+)?(?:(?:principais|maiores|top\s+\d+|\d+\s+maiores)\s+)?(importador(?:es|as)?|importadoras?|distribuidor(?:es|as)?|distribuidoras?|exportador(?:es|as)?|exportadoras?|produtor(?:es|as)?|produtoras?)\b/,
  );
  if (!subject) return null;
  const tail = text.slice(subject[0].length);
  if (/^\s*(?:e|ou|\/|,)\s*(?:os?\s+|as?\s+)?(?:produtor|exportador|importador|distribuidor)/.test(tail)) return null;
  return /^(?:import|distrib)/.test(subject[1]) ? "distribuidor" : "produtor";
}

/** Public source limitations must be checked against the question, not model output. */
export function requestedAnswerLimitation(question: string, table: string, lang = "pt"): string | null {
  const role = requestedCommercialDimension(question);
  const isExport = table === "EXP_BRASIL" || table === "EXP_ARGENTINA";
  const missingActor = isExport && (role === "distribuidor" || (role === "produtor" && table === "EXP_BRASIL"));
  const sellOut = table === "market_brasil_imports" && /\bsell[\s-]?out\b/.test(fold(question));
  if (!missingActor && !sellOut) return null;
  const key = lang.toLowerCase().split(/[-_]/)[0];
  const trade: Record<string, string> = {
    pt: "Esta base de exportação não possui dados dos distribuidores ou importadores solicitados, nem exportadores individuais no caso do Brasil. Não vou substituir esse pedido por um ranking de países. Posso analisar países de destino ou tipos de vinho, se você desejar. Este esclarecimento não consome crédito.",
    en: "This export database does not contain the requested company data. I will not replace your request with a country ranking. I can analyze destination countries or wine types if you wish. This clarification does not use a credit.",
    es: "Esta base de exportación no contiene los datos de las empresas solicitadas. No sustituiré la solicitud por un ranking de países. Puedo analizar países de destino o tipos de vino si lo desea. Esta aclaración no consume crédito.",
    fr: "Cette base d’exportation ne contient pas les données des entreprises demandées. Je ne remplacerai pas la demande par un classement de pays. Je peux analyser les pays de destination ou les types de vin. Cette clarification ne consomme pas de crédit.",
    it: "Questa banca dati di esportazione non contiene i dati delle aziende richieste. Non sostituirò la richiesta con una classifica di paesi. Posso analizzare paesi di destinazione o tipi di vino. Questo chiarimento non consuma credito.",
  };
  const retail: Record<string, string> = {
    pt: "A base Brasil Importação contém dados de importação, não vendas ao consumidor (sell-out). Não é possível calcular quotas de sell-out com esta base. Posso analisar participação nas importações por segmento FOB, se você desejar. Este esclarecimento não consome crédito.",
    en: "The Brazil Imports database contains import data, not consumer sales (sell-out). Sell-out shares cannot be calculated from this source. I can analyze import shares by FOB segment if you wish. This clarification does not use a credit.",
    es: "La base de importaciones de Brasil contiene importaciones, no ventas al consumidor (sell-out). No permite calcular cuotas de sell-out. Puedo analizar la participación de importaciones por segmento FOB. Esta aclaración no consume crédito.",
    fr: "La base des importations du Brésil ne contient pas de ventes aux consommateurs (sell-out). Elle ne permet pas de calculer des parts de sell-out. Je peux analyser les parts des importations par segment FOB. Cette clarification ne consomme pas de crédit.",
    it: "La banca dati delle importazioni del Brasile non contiene vendite al consumatore (sell-out). Non permette di calcolare quote di sell-out. Posso analizzare quote di importazione per segmento FOB. Questo chiarimento non consuma credito.",
  };
  return (sellOut ? retail : trade)[key] ?? (sellOut ? retail : trade).pt;
}

/** Preserve filters, metric, period and limits; correct only the explicit output. */
export function enforceRequestedCommercialDimension(
  raw: RawMarketQueryIntent,
  question: string,
  table: string,
): RawMarketQueryIntent {
  if (table !== "market_brasil_imports" || raw.action !== "ranking") return raw;
  const dimension = requestedCommercialDimension(question);
  if (!dimension) return raw;
  return { ...raw, dimension, dimensions: [dimension] };
}
