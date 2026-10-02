import { BASE_PROFILE } from "./marketAiBaseInfo.js";

/** Metadata questions never need a ranking, a period lookup or a paid turn. */
export function isMarketBaseCapabilitiesQuestion(question: string): boolean {
  const text = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\b(?:dimensoes|dimensiones|dimensions?|dimensioni|filtros?|filters?|filtres?|filtri)\b/.test(text)
    && /\b(?:disponiveis|disponivel|disponibles?|available|disponibles?|disponibili|base|dataset)\b/.test(text);
}

// Labels are keyed by the executable contract rather than an invented schema.
const COPY = {
  pt: {
    title: "Argentina — Exportação: dimensões e filtros disponíveis",
    period: "Período: ano. A atualização da fonte informa o mês, mas este ranking não aceita filtros mensais.",
    dimensions: { exportador: "exportador", pais_destino: "país de destino", tipo: "tipo", segmento: "segmentação de preço" },
    types: "Tipos: WINE (vinho), SPARKLING (espumante) e BULK (granel).",
    metrics: "Métricas: participação do valor FOB ou do volume (C9L) e preço médio ponderado US$/C9L.",
    limits: "Esta base não possui distribuidores/importadores nem marcas ou rótulos individuais confiáveis. Totais absolutos por empresa são confidenciais.",
    scope: "Uma pergunta completa sobre outro produto inicia um novo recorte; um acompanhamento como “E espumantes?” mantém os demais filtros.",
    free: "Esta explicação não consome créditos.",
  },
  en: {
    title: "Argentina — Exports: available dimensions and filters",
    period: "Period: year. Source updates include a month, but this ranking does not support monthly filters.",
    dimensions: { exportador: "exporter", pais_destino: "destination country", tipo: "type", segmento: "price segment" },
    types: "Types: WINE, SPARKLING and BULK.",
    metrics: "Metrics: share of FOB value or volume (C9L) and weighted average price US$/C9L.",
    limits: "This dataset has no distributors/importers or reliable individual brands or labels. Absolute company totals are confidential.",
    scope: "A complete question about another product starts a new scope; a follow-up such as “And sparkling wine?” keeps the other filters.",
    free: "This explanation uses no credits.",
  },
  es: {
    title: "Argentina — Exportación: dimensiones y filtros disponibles",
    period: "Período: año. La actualización de la fuente indica el mes, pero este ranking no admite filtros mensuales.",
    dimensions: { exportador: "exportador", pais_destino: "país de destino", tipo: "tipo", segmento: "segmentación de precio" },
    types: "Tipos: WINE (vino), SPARKLING (espumoso) y BULK (granel).",
    metrics: "Métricas: participación del valor FOB o del volumen (C9L) y precio medio ponderado US$/C9L.",
    limits: "Esta base no tiene distribuidores/importadores ni marcas o etiquetas individuales fiables. Los totales absolutos por empresa son confidenciales.",
    scope: "Una pregunta completa sobre otro producto inicia un nuevo recorte; un seguimiento como “¿Y espumosos?” mantiene los demás filtros.",
    free: "Esta explicación no consume créditos.",
  },
  fr: {
    title: "Argentine — Exportations : dimensions et filtres disponibles",
    period: "Période : année. La mise à jour de la source indique le mois, mais ce classement ne prend pas en charge les filtres mensuels.",
    dimensions: { exportador: "exportateur", pais_destino: "pays de destination", tipo: "type", segmento: "segment de prix" },
    types: "Types : WINE (vin), SPARKLING (vin mousseux) et BULK (vrac).",
    metrics: "Indicateurs : part de la valeur FOB ou du volume (C9L) et prix moyen pondéré US$/C9L.",
    limits: "Cette base ne contient pas de distributeurs/importateurs ni de marques ou d’étiquettes individuelles fiables. Les totaux absolus par entreprise sont confidentiels.",
    scope: "Une question complète sur un autre produit ouvre un nouveau périmètre ; un suivi comme « Et les vins mousseux ? » conserve les autres filtres.",
    free: "Cette explication ne consomme aucun crédit.",
  },
  it: {
    title: "Argentina — Esportazioni: dimensioni e filtri disponibili",
    period: "Periodo: anno. L’aggiornamento della fonte indica il mese, ma questa classifica non supporta filtri mensili.",
    dimensions: { exportador: "esportatore", pais_destino: "paese di destinazione", tipo: "tipo", segmento: "segmentazione di prezzo" },
    types: "Tipi: WINE (vino), SPARKLING (spumante) e BULK (sfuso).",
    metrics: "Metriche: quota del valore FOB o del volume (C9L) e prezzo medio ponderato US$/C9L.",
    limits: "Questa base non contiene distributori/importatori né marchi o etichette individuali affidabili. I totali assoluti per azienda sono riservati.",
    scope: "Una domanda completa su un altro prodotto apre un nuovo ambito; un seguito come « E gli spumanti? » mantiene gli altri filtri.",
    free: "Questa spiegazione non consuma crediti.",
  },
};

export function buildArgentinaExportCapabilitiesReply(lang: string): string {
  const locale = lang.split(/[-_]/)[0] as keyof typeof COPY;
  const copy = COPY[locale] ?? COPY.pt;
  const dimensions = BASE_PROFILE.EXP_ARGENTINA.queryDimensions ?? [];
  const labels = copy.dimensions as Record<string, string>;
  return [
    `**${copy.title}**`, "", copy.period,
    ...dimensions.map(dimension => `• ${labels[dimension] ?? dimension}`),
    "", copy.types, copy.metrics, "", copy.limits, copy.scope, "", copy.free,
  ].join("\n");
}