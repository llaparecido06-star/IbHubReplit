import type { BrasilImportsCommercialActor } from "./marketAiCommercialActors.js";

/** Grammar only: no company names, catalog guesses, or response-language policy. */
const LANGUAGES = [
  {
    producer: "producer|exporter|winery|winemaker",
    distributor: "distributor|importer",
    labels: "labels?|wines?|portfolio",
    from: "from|of", by: "by", relative: "that|which|does|do", article: "(?:(?:the|a)\\s+)?",
    imports: "imports?|distributes?|markets?", passive: "imported|distributed|marketed",
    copula: "are|is|were|was", link: "and|with|of|from|by",
    assignment: "is|to",
    signal: "producer|exporter|winery|winemaker|distributor|importer",
  },
  {
    producer: "productor(?:a)?|exportador(?:a)?|bodega",
    distributor: "distribuidor(?:a)?|importador(?:a)?",
    labels: "etiquetas?|vinos?|portafolio",
    from: "de|del|de\\s+la", by: "por", relative: "que", article: "(?:(?:el|la|los|las)\\s+)?",
    imports: "importa(?:n)?|distribuye(?:n)?|comercializa(?:n)?",
    passive: "importad[oa]s?|distribuid[oa]s?|comercializad[oa]s?",
    copula: "son|es|fueron", link: "y|con|del|de|por",
    assignment: "es|a",
    signal: "productor(?:a)?|(?:el|los|las)\\s+(?:distribuidor|importador|exportador)(?:a)?|(?:distribuidor|importador|exportador)(?:a)?\\s+es",
  },
  {
    producer: "producteur|exportateur|domaine",
    distributor: "distributeur|importateur",
    labels: "[eé]tiquettes?|vins?|portefeuille",
    from: "de|du|des|de\\s+la|de\\s+l['’]", by: "par", relative: "que", article: "(?:(?:le|la|les)\\s+|l['’])?",
    imports: "importe(?:nt)?|distribue(?:nt)?|commercialise(?:nt)?",
    passive: "import[eé]e?s?|distribu[eé]e?s?|commercialis[eé]e?s?",
    copula: "sont|est|[eé]taient", link: "et|avec|du|de|par",
    assignment: "est|par",
    signal: "producteur|exportateur|domaine|distributeur|importateur",
  },
  {
    producer: "produttore|esportatore|cantina",
    distributor: "distributore|importatore",
    labels: "etichette?|vini|vino|portafoglio",
    from: "di|del|della|da|dal|dalla|dell['’]", by: "da|dal|dalla|dall['’]", relative: "che", article: "(?:(?:il|lo|la|gli|le)\\s+|l['’])?",
    imports: "importa(?:no)?|distribuisce|distribuiscono|commercializza(?:no)?",
    passive: "importat[oeia]|distribuit[oeia]|commercializzat[oeia]",
    copula: "sono|[eè]|erano", link: "e|con|del|di|dal|da",
    assignment: "[eè]|con",
    signal: "produttore|esportatore|cantina|distributore|importatore",
  },
] as const;

const LABELS = LANGUAGES.map(language => language.labels).join("|");
const ROLES = LANGUAGES.flatMap(language => [language.producer, language.distributor]).join("|");
const END = String.raw`(?=\s+(?:(?:in|en|nel|durante|between|entre|tra)\s+(?:(?:the\s+)?year\s+)?20\d{2}|(?:by|por|par|per)\s+(?:volume|volumen|value|valor|valeur|valore|revenue|fatturato)|(?:last|[uú]ltimos|derniers|ultimi)\s+\d+\s+(?:months?|meses|mois|mesi))\b|[?!;,\n]|\.(?=\s|$)|$)`;

export function hasForeignCommercialLabels(question: string): boolean {
  return new RegExp(String.raw`(?:^|\s)(?:${LABELS})\b`, "i").test(question);
}

export function isForeignCommercialActorCorrection(question: string): boolean {
  return new RegExp(
    String.raw`^(?:(?:please|por\s+favor|per\s+favore)\s+)?(?:no\b|non\b|correct\b|change\b|replace\b|corrige\b|corrija\b|cambia\b|cambie\b|corrigez\b|changez\b|remplacez\b|correggi\b|cambia(?:re)?\b|sostituisci\b|(?:(?:the|el|la|le|il|lo)\s+|l['’])(?:${ROLES})\b)`,
    "i",
  ).test(question.trim());
}

export function extractForeignCommercialActors(question: string): BrasilImportsCommercialActor[] {
  const actors = new Map<BrasilImportsCommercialActor["dim"], string>();
  const clean = (value: string) => value.trim().replace(/^["“']|["”']$/g, "").replace(/[?.!,;:]+$/g, "").trim();
  const add = (dim: BrasilImportsCommercialActor["dim"], value?: string) => {
    if (!value) return;
    const name = clean(value);
    if (name.length < 2 || /\s+(?:or|ou|o|and|et)\s+/i.test(name)) return;
    if (new RegExp(String.raw`^(?:${LABELS}|${ROLES})\s+`, "i").test(name)) return;
    actors.set(dim, name);
  };
  for (const language of LANGUAGES) {
    // Shared words such as "importador" do not identify Spanish on their own.
    // Do not let another grammar reinterpret a correctly bounded PT name.
    if (!new RegExp(String.raw`(?:^|\s)(?:${language.labels}|${language.signal})\b`, "i").test(question)) continue;
    const role = `(?:${language.producer}|${language.distributor})`;
    const actorEnd = String.raw`(?=\s+(?:(?:(?:${language.link})\s+)?${language.article}${role}\b|(?:(?:${language.copula})\s+)?(?:${language.passive})\b|(?:${language.relative})\b)|${END})`;
    for (const [dim, words] of [
      ["produtor", language.producer], ["distribuidor", language.distributor],
    ] as const) {
      const match = question.match(new RegExp(
        String.raw`\b(?:${words})(?:\s*[:=]\s*|\s+(?:(?:${language.assignment})\s+)?)(.+?)${actorEnd}`, "i",
      ));
      add(dim, match?.[1]);
    }
    const labels = String.raw`(?:^|\s)(?:${language.labels})`;
    const patterns = [
      {
        first: "produtor" as const,
        pattern: String.raw`${labels}\s+(?:${language.from})\s+${language.article}(.+?)\s+(?:${language.relative})\s+${language.article}(.+?)\s+(?:${language.imports})\b`,
      },
      {
        first: "distribuidor" as const,
        pattern: String.raw`${labels}\s+(?:(?:${language.relative})\s+)?(?:(?:does|do)\s+)?${language.article}(.+?)\s+(?:${language.imports})\s+(?:${language.from})\s+${language.article}(.+?)${END}`,
      },
      {
        first: "produtor" as const,
        pattern: String.raw`${labels}\s+(?:${language.from})\s+${language.article}(.+?)\s+(?:(?:${language.copula})\s+)?(?:${language.passive})\s+(?:${language.by})\s+${language.article}(.+?)${END}`,
      },
      {
        first: "distribuidor" as const,
        pattern: String.raw`${labels}\s+(?:${language.passive})\s+(?:${language.by})\s+${language.article}(.+?)\s+(?:${language.from})\s+${language.article}(.+?)${END}`,
      },
    ];
    for (const { first, pattern } of patterns) {
      const match = question.match(new RegExp(pattern, "i"));
      if (!match) continue;
      const stripRole = (value: string) => value.replace(new RegExp(String.raw`^${role}\s+`, "i"), "");
      add(first, stripRole(match[1]));
      add(first === "produtor" ? "distribuidor" : "produtor", stripRole(match[2]));
      break;
    }
  }
  return [...actors].map(([dim, val]) => ({ dim, val }));
}
