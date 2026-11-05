import { extractForeignCommercialActors, hasForeignCommercialLabels, isForeignCommercialActorCorrection } from "./marketAiCommercialActorLanguages.js";
import { BRASIL_IMPORTS_COUNTRY_ALIASES } from "./marketAiBrasilImportsCountries.js";

/** Commercial roles are syntactic facts; names still resolve against the catalog. */
export interface BrasilImportsCommercialActor {
  dim: "produtor" | "distribuidor";
  val: string;
}

export function isBrasilImportsCommercialActorCorrection(question: string): boolean {
  return /^(?:n[aã]o\b|corrij[ao]\b|corrigir\b|altere\b|troque\b|mude\b|(?:o\s+|a\s+)?(?:distribuidor|importador|produtor)\b)/i.test(question.trim())
    || isForeignCommercialActorCorrection(question);
}

export function hasBrasilImportsCommercialLabels(question: string): boolean {
  return /\b(?:r[oó]tulos?|vinhos?|portf[oó]lio)\b/i.test(question) || hasForeignCommercialLabels(question);
}

const PRODUCER = String.raw`(?:produtor(?:a)?|marca|exportador(?:a)?|vin[ií]cola|bodega|fabricante)`;
const DISTRIBUTOR = String.raw`(?:distribuidor(?:a)?|importador(?:a)?)`;
const ROLE = `(?:${PRODUCER}|${DISTRIBUTOR})`;
const IMPORTS = String.raw`(?:importa(?:m|va|vam)?|importou|importaram|distribui|distribuem|comercializa(?:m)?)`;
const PASSIVE = String.raw`(?:importad[oa]s?|distribu[ií]d[oa]s?|comercializad[oa]s?)`;
// A period inside wine.com.br is part of the name, not sentence punctuation.
const END = String.raw`(?=\s+(?:(?:em|entre|durante|nos?|nas?)\s+(?:(?:os\s+)?anos?\s+)?20\d{2}|(?:(?:nos?|nas?)\s+)?(?:[uú]ltimos?|recentes?)\s+(?:\d+\s+)?(?:anos?|meses)|por\s+(?:volume|valor|faturamento|pre[cç]o)|(?:com\s+)?(?:origem|proced[eê]ncia)\b|(?:da|do|de|na|no)\s+(?:regi[aã]o|DOC|denomina[cç][aã]o|pa[ií]s)\b|pa[ií]s\s+(?:de\s+)?origem\b)|[?!;,\n]|\.(?=\s|$)|$)`;
const ACTOR_END = String.raw`(?=\s+(?:(?:(?:e|com|pelo|pela|do|da|de)\s+)?${ROLE}\b|que\s+(?:a|o|${IMPORTS})\b|(?:(?:s[aã]o|foi|foram|[eé])\s+)?${PASSIVE}\b)|${END})`;

export function stripBrasilImportsCommercialGeographySuffix(value: string): string {
  return value.replace(/\s+(?:da|do|de|na|no)\s+(?:regi[aã]o|DOC|denomina[cç][aã]o|pa[ií]s)\b[\s\S]*$/i, "");
}

function cleanActor(value: string): string | null {
  const name = stripBrasilImportsCommercialGeographySuffix(value)
    .trim()
    .replace(/^["“']|["”']$/g, "")
    .replace(/[?.!,;:]+$/g, "")
    .replace(/\s+(?:representa|distribui|importa|comercializa)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  // Alternative producers/importers remain the responsibility of the OR parser.
  if (name.length < 2 || /\s+(?:ou|e)\s+/i.test(name)) return null;
  if (/^(?:r[oó]tulos?|labels?|vinhos?|marcas?|produtor(?:a)?|distribuidor(?:a)?|importador(?:a)?)\b/i.test(name)) return null;
  if (/^(?:brasil|no brasil|mesmo|anterior|esse|este|essa|esta)$/i.test(name)) return null;
  return name;
}

export function extractBrasilImportsCommercialActors(
  question: string,
): BrasilImportsCommercialActor[] {
  const actors = new Map<BrasilImportsCommercialActor["dim"], string>();
  const add = (dim: BrasilImportsCommercialActor["dim"], value: string | undefined, implicit = false) => {
    if (!value) return;
    const name = cleanActor(value);
    if (name && implicit && dim === "produtor" && BRASIL_IMPORTS_COUNTRY_ALIASES[
      name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    ]) return;
    if (name) actors.set(dim, name);
  };

  for (const [dim, role] of [
    ["produtor", PRODUCER], ["distribuidor", DISTRIBUTOR],
  ] as const) {
    const pattern = new RegExp(
      String.raw`\b${role}(?:\s*[:=]\s*|\s+(?:(?:[eé]|de|do|da|para)\s+)?)(.+?)${ACTOR_END}`,
      "i",
    );
    add(dim, question.match(pattern)?.[1]);
  }

  const labels = String.raw`\b(?:r[oó]tulos?|vinhos?|portf[oó]lio)`;
  const pairPatterns: Array<{ pattern: RegExp; first: BrasilImportsCommercialActor["dim"] }> = [
    {
      // "rótulos da Undurraga que a wine.com.br importa"
      pattern: new RegExp(
        String.raw`${labels}\s+(?:de|do|da)\s+(.+?)\s+(?:que\s+(?:(?:a|o)\s+)?|(?:a|o)\s+)(.+?)\s+${IMPORTS}\b`,
        "i",
      ),
      first: "produtor",
    },
    {
      // "rótulos que a Casa Flora importa de Santa Carolina"
      pattern: new RegExp(
        String.raw`${labels}\s+(?:que\s+)?(?:(?:a|o)\s+)?(.+?)\s+${IMPORTS}\s+(?:de|do|da)\s+(.+?)${END}`,
        "i",
      ),
      first: "distribuidor",
    },
    {
      // "rótulos do produtor X importados pelo distribuidor Y"
      pattern: new RegExp(
        String.raw`${labels}\s+(?:de|do|da)\s+(.+?)\s+(?:(?:s[aã]o|foram)\s+)?${PASSIVE}\s+(?:pelo|pela|por)\s+(?:(?:a|o)\s+)?(.+?)${END}`,
        "i",
      ),
      first: "produtor",
    },
  ];
  const removeRole = (value: string) => value.replace(
    new RegExp(String.raw`^${ROLE}\s+`, "i"), "",
  );
  for (const { pattern, first } of pairPatterns) {
    const match = question.match(pattern);
    if (!match) continue;
    add(first, removeRole(match[1]), !new RegExp(`^${ROLE}\\s+`, "i").test(match[1]));
    add(first === "produtor" ? "distribuidor" : "produtor", removeRole(match[2]), !new RegExp(`^${ROLE}\\s+`, "i").test(match[2]));
    break;
  }
  for (const actor of extractForeignCommercialActors(question)) {
    // An explicit Portuguese role owns its name. A French role word inside
    // that proper name must not overwrite the already bounded producer.
    if (actor.dim === "produtor" && actors.has("produtor") && /\bprodutor(?:a)?\b/i.test(question)) continue;
    actors.set(actor.dim, actor.val);
  }
  return [...actors].map(([dim, val]) => ({ dim, val }));
}

/** A domain may identify an exact catalog brand, but never by fuzzy truncation. */
export function brasilImportsDomainBrand(value: string): string | null {
  const match = value.trim().match(/^(?:https?:\/\/)?(?:www\.)?([\p{L}\p{N}-]{4,})\.(?:com(?:\.br)?|net(?:\.br)?|com\.ar|pt|br)\/?$/iu);
  return match?.[1] ?? null;
}

/** This is a syntactic cue, not proof that the named place exists in the source. */
export function brasilImportsGeographicActorPhrase(value: string): string | null {
  return value.trim().match(
    /^(?:(?:vinhos?|produtos?)\s+(?:[\p{L}]+\s+){0,2}(?:da|do|de)\s+)?(?:regi[aã]o|DOC|denomina[cç][aã]o)(?:\s+(?:de|do|da))?\s+(.+)$/iu,
  )?.[1]?.trim() ?? null;
}
