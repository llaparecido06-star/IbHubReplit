import { createHash } from "node:crypto";
import type { RawMarketQueryIntent } from "./marketAiIntent.js";

export type PilotArm = "control" | "focused";
export const PILOT_VERSION = "focused-v1";

/** A deployment explicitly opts in; a stable user bucket prevents cross-arm contamination. */
export function pilotArm(userId: string, seed: string, percent: number): PilotArm | null {
  if (!seed || !Number.isInteger(percent) || percent < 1 || percent > 10) return null;
  const bucket = createHash("sha256").update(`${seed}:${userId}`).digest().readUInt32BE(0) % 10000;
  if (bucket >= percent * 100) return null;
  return bucket % 2 === 0 ? "control" : "focused";
}

export type EssentialField = "analysis_type" | "dimension" | "period" | "metric" | "geography";
const QUESTIONS: Record<EssentialField, Record<string, string>> = {
  analysis_type: { pt: "Qual análise você quer fazer: ranking, evolução ou comparação?", es: "¿Qué análisis quieres: ranking, evolución o comparación?", en: "Which analysis do you want: ranking, trend, or comparison?" },
  dimension: { pt: "Qual dimensão você quer analisar nesta base?", es: "¿Qué dimensión quieres analizar en esta base?", en: "Which dimension do you want to analyze in this dataset?" },
  period: { pt: "Qual período você quer analisar?", es: "¿Qué período quieres analizar?", en: "Which period do you want to analyze?" },
  metric: { pt: "Você quer medir valor ou volume?", es: "¿Quieres medir valor o volumen?", en: "Do you want to measure value or volume?" },
  geography: { pt: "Qual local você quer analisar?", es: "¿Qué lugar quieres analizar?", en: "Which location do you want to analyze?" },
};

/** Only an explicit missing essential slot, never a speculative question. */
export function focusedPilotQuestion(raw: RawMarketQueryIntent, lang: string): { field: EssentialField; text: string } | null {
  if (raw.action !== "clarify" || raw.unsupported_filters?.length || raw.ambiguities?.length) return null;
  const missing = raw.missing_fields ?? [];
  const field = missing.find((value): value is EssentialField => value in QUESTIONS);
  if (!field) return null;
  if (field === "analysis_type" && (raw.dimension || raw.dimensions?.length)) return null;
  // Never ask for a field already present in the interpreted plan.
  if (field === "dimension" && (raw.dimension || raw.dimensions?.length)) return null;
  if (field === "period" && (raw.ano || raw.ano_inicio || raw.rolling_months)) return null;
  if (field === "metric" && (raw.rank_by || raw.metric || raw.rank_metrics?.length)) return null;
  if (field === "geography" && raw.filters?.some(f => /pais|regiao|doc|continente/.test(f.dim))) return null;
  const locale = lang === "es" || lang === "en" ? lang : "pt";
  return { field, text: `${QUESTIONS[field][locale]} ${locale === "pt" ? "Este esclarecimento não consome crédito." : locale === "es" ? "Esta aclaración no consume créditos." : "This clarification is free."}` };
}

export function pilotComplexity(question: string): "simple" | "multi_filter" | "composite" {
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (question.length > 180 || /\b(?:compare|comparar|versus| vs | e tambem | and also )\b/.test(normalized)) return "composite";
  if (question.length > 60 || /\b(?:entre|somente|apenas|from|between)\b/.test(normalized)) return "multi_filter";
  return "simple";
}

export function pilotIntent(question: string): string {
  const q = question.toLowerCase();
  if (/ranking|top|principais|maiores|share|participa/.test(q)) return "ranking_share";
  if (/evolu|crescimento|trend/.test(q)) return "trend";
  if (/preço|precio|price/.test(q)) return "price";
  if (/compar|versus/.test(q)) return "comparison";
  return "other";
}