export interface MarketAiBaseInfoFilters {
  pais: string;
  direcao: string;
  source?: "brasil" | "global";
}

export interface MarketAiBaseIntroPayload {
  base: string;
  label: string;
  intro: string;
  suggestions: string[];
}

export interface MarketAiIntroSuggestionItem {
  key: string;
  label: string;
}

function simpleSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-");
}

export function buildMarketAiBaseInfoRequest(
  filters: MarketAiBaseInfoFilters,
  language: string,
): { query: string; requestKey: string } {
  const pais = filters.pais.trim();
  const direcao = filters.direcao.trim();
  const isGlobal = filters.source === "global" || simpleSlug(pais) === "global";
  if (!isGlobal && (!pais || !direcao)) {
    throw new Error("País e direção são obrigatórios para carregar a apresentação da base.");
  }

  const params = isGlobal
    ? ["source=global"]
    : [
        `pais=${encodeURIComponent(pais)}`,
        `direcao=${encodeURIComponent(direcao)}`,
      ];
  params.push(`lang=${encodeURIComponent(language || "pt-BR")}`);

  return {
    query: params.join("&"),
    requestKey: isGlobal ? "global:importacao" : `${simpleSlug(pais)}:${simpleSlug(direcao)}`,
  };
}

export function parseMarketAiBaseIntroPayload(value: unknown): MarketAiBaseIntroPayload {
  if (!value || typeof value !== "object") {
    throw new Error("Resposta inválida ao carregar a apresentação da base.");
  }

  const data = value as Record<string, unknown>;
  const intro = typeof data.intro === "string" ? data.intro.trim() : "";
  const base = typeof data.base === "string" ? data.base.trim() : "";
  const label = typeof data.label === "string" ? data.label.trim() : "";
  const rawSuggestions = Array.isArray(data.suggestions)
    ? data.suggestions
    : Array.isArray(data.sugestoes) ? data.sugestoes : [];
  const suggestions = rawSuggestions
    .filter((item): item is string => typeof item === "string")
    .map(item => item.trim())
    .filter(Boolean);

  if (!intro || !base) {
    throw new Error("A API não retornou uma apresentação válida para esta base.");
  }

  return { base, label, intro, suggestions };
}

export function buildMarketAiIntroSuggestionItems(
  suggestions: string[],
): MarketAiIntroSuggestionItem[] {
  return suggestions.map((label, index) => ({
    key: `${index}:${label}`,
    label,
  }));
}

export function shouldApplyMarketAiIntroResult(
  requestSequence: number,
  currentSequence: number,
  requestKey: string,
  activeRequestKey: string,
): boolean {
  return requestSequence === currentSequence && requestKey === activeRequestKey;
}