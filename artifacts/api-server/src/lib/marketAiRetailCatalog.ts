import { retailDimensionText as norm } from "./marketAiRetailDimensions.js";
import { RETAIL_MONTHLY_TABLE, RETAIL_YTD_TABLE, type RetailPeriod, type RetailYtdPeriod } from "./marketAiRetailMonthly.js";
import { isRetailWineClassEdit, retailWineClassification } from "./marketAiRetailScope.js";
import { retailAlcoholQuestion } from "./marketAiRetailAlcohol.js";

export const RETAIL_CATALOG_FIELDS = {
  marca: { column: "MARCA", monthly: "Marca SKU", label: "Marca" },
  fabricante: { column: "FABRICANTE", monthly: "EMPRESA", label: "Fabricante" },
  regiao: { column: "REGIAO", monthly: "REGIAO", label: "Região" },
  doc: { column: "DOC", monthly: "DOC", label: "DOC" },
  uva: { column: "UVA", monthly: "UVA", label: "Uva" },
} as const;
export type RetailCatalogField = keyof typeof RETAIL_CATALOG_FIELDS;
export type RetailCatalogEntry = { field: RetailCatalogField; value: string; source: string; period: string };
export type RetailCatalogChoice = { field: RetailCatalogField; value: string };
export type RetailVerifiedAlias = { alias: string; field: RetailCatalogField; value: string };
// Existing commercial shorthand used by Retail clients. A mapping is usable
// only when its exact target is physically present in the selected catalog.
const verifiedAliases: RetailVerifiedAlias[] = [
  { alias: "CYT", field: "marca", value: "Concha y Toro" },
  { alias: "CYT Reservado", field: "marca", value: "Concha y Toro Reservado" },
  { alias: "Reservado CYT", field: "marca", value: "Concha y Toro Reservado" },
];
export type RetailCatalogResolution = {
  filters: Partial<Record<RetailCatalogField, string>>;
  choices: RetailCatalogChoice[];
  clarification?: string;
  unmatched?: boolean;
};
const missing = (value: string) => ["", "0", "OUTROS", "OUTRA MARCA", "OUTRAS MARCAS",
  "NAO INFORMADO", "NAO APLICADO", "SEM INFORMACAO"].includes(norm(value));
const fields = Object.keys(RETAIL_CATALOG_FIELDS) as RetailCatalogField[];
const contains = (text: string, value: string) => ` ${text} `.includes(` ${value} `);

/** Discover only untyped named clauses. Generic rankings and already typed
 * physical filters keep their existing execution and partial-source policy. */
export function retailQuestionNeedsCatalog(question: string): boolean {
  const q = norm(retailAlcoholQuestion(retailWineClassification(question).catalogQuestion).catalogQuestion);
  const clauses = [...q.matchAll(/\b(?:SKUS?|ROTULOS?|PRODUTOS?|VINHOS?|MARCAS?|FABRICANTES?|PRECO MEDIO)\s+(?:DE|DA|DO)\s+(.+?)(?=\s+(?:EM|NO|NA|COM|ENTRE|ATE|ACIMA|ABAIXO|POR)\b|$)/g)]
    .map(match => match[1]);
  if (/^(?:E|AGORA|APENAS|SOMENTE)\s+/.test(q)) clauses.push(q.replace(/^\S+\s+/, ""));
  return clauses.some(clause => !/^(?:REGIAO|DOC|DENOMINACAO|APELACAO|UVA|CASTA|VARIEDADE|MARCA|FABRICANTE|PRODUTO|SKU|ROTULO|ESTILO|FORMATO|VINHOS?|ESPUMANTES?|TINTOS?|BRANCOS?|ROSES?|TOD[OA]S?|PRECO|ATE|RANKING|VOLUME|FATURAMENTO|VALOR|BASE|MES|ANO|ORIGEM|EMBALAGEM|GARRAFAS?|UNIDADES?|QUANTIDADE|PREMIUM|MAIS|MENOS|SO|APENAS|SOMENTE|POR|EM|OS|AS|IMPORTADOS?|NACIONA(?:L|IS))\b/.test(clause)
    && !/^\d/.test(clause));
}

/** A request-owned, complete projection of physical classifications. A truncated
 * or failed read must never be treated as an empty/unique catalog. No prices,
 * descriptions, model calls, cross-period enrichment or source writes. */
export async function readRetailCatalog(db: any, selection: {
  source: "monthly" | "ytd" | "consolidated"; period: RetailPeriod | null; ytdPeriod?: RetailYtdPeriod | null;
}, timeoutMs = 15_000): Promise<RetailCatalogEntry[]> {
  if (selection.source === "monthly" && !selection.period) return [];
  if (selection.source === "ytd" && !selection.ytdPeriod) return [];
  const monthly = selection.source === "monthly";
  const ytd = selection.source === "ytd";
  const period = monthly ? `${selection.period!.year}-${selection.period!.month}`
    : ytd ? `JAN-NOV/${selection.ytdPeriod!.year}` : "consolidated";
  const sources = monthly ? ["MENSAL"] : ytd ? ["YTD"] : ["SCANTECH", "VAREJO"];
  const entries = new Map<string, RetailCatalogEntry>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs); timer.unref();
  try {
    for (const source of sources) {
      for (let offset = 0; ; offset += 1000) {
        controller.signal.throwIfAborted();
        if (offset >= 100_000) throw new Error("retail_catalog_incomplete");
        const projection = fields.map(field => `"${RETAIL_CATALOG_FIELDS[field][monthly || ytd ? "monthly" : "column"]}"`);
        let query = db.from(monthly ? RETAIL_MONTHLY_TABLE : ytd ? RETAIL_YTD_TABLE : "market_brasil_retail")
          .select([...projection, monthly || ytd ? '"Código Barras SKU"' : '"id","FONTE"'].join(","));
        query = monthly ? query.eq("ANO", selection.period!.year).in("MÊS", selection.period!.labels)
          .order("Código Barras SKU", { ascending: true })
          : ytd ? query.eq("ANO", selection.ytdPeriod!.year).eq("MÊS", selection.ytdPeriod!.label)
            .eq("DATA", selection.ytdPeriod!.data).order("Código Barras SKU", { ascending: true })
            : query.eq('"FONTE"', source).order("id", { ascending: true });
        const { data, error } = await query.range(offset, offset + 999).abortSignal(controller.signal);
        controller.signal.throwIfAborted();
        if (error || !Array.isArray(data)) throw new Error("retail_catalog_unavailable");
        for (const row of data) for (const field of fields) {
          const value = String(row[RETAIL_CATALOG_FIELDS[field][monthly || ytd ? "monthly" : "column"]] ?? "").trim();
          if (missing(value)) continue;
          const entry = { field, value, source, period };
          entries.set(JSON.stringify(entry), entry);
        }
        if (data.length < 1000) break;
      }
    }
    return [...entries.values()];
  } finally { clearTimeout(timer); }
}

/** Orthographic aliases (case, accents, punctuation) are automatic. Reviewed
 * semantic aliases require a physical target in this snapshot; other synonyms
 * or translations are never guessed from wine knowledge. */
export function resolveRetailCatalog(question: string, entries: RetailCatalogEntry[],
  explicit: Record<string, any> = {}, knownTerms: string[] = [],
  aliases: RetailVerifiedAlias[] = verifiedAliases): RetailCatalogResolution {
  const q = norm(retailAlcoholQuestion(retailWineClassification(question).catalogQuestion).catalogQuestion);
  const explicitFields = fields.filter(field => Boolean(explicit[field]));
  const filters: RetailCatalogResolution["filters"] = Object.fromEntries(
    explicitFields.map(field => [field, String(explicit[field])]));
  const explicitNames = explicitFields.map(field => norm(explicit[field]));
  const index = new Map<string, RetailCatalogEntry[]>();
  for (const entry of entries) {
    const key = norm(entry.value);
    index.set(key, [...(index.get(key) ?? []), entry]);
  }
  for (const alias of aliases) {
    const targets = (index.get(norm(alias.value)) ?? []).filter(entry => entry.field === alias.field);
    if (targets.length) index.set(norm(alias.alias), [...(index.get(norm(alias.alias)) ?? []), ...targets]);
  }
  const mentioned = [...index.keys()]
    .filter(value => value.length >= 3 && contains(q, value))
    .filter(value => !missing(value));
  const terms = mentioned
    // A shorter substring is not a second entity ("SAINT EMILION" vs "EMILION").
    .filter(value => !mentioned.some(other => other !== value && contains(other, value)));
  for (const term of terms) {
    const matches = index.get(term)!;
    // Explicit syntax is authoritative even if that value is absent in its
    // requested column; never silently move it to a different dimension.
    if (explicitNames.some(name => contains(name, term))
      || explicitFields.some(field => matches.some(entry => entry.field === field
        && norm(entry.value) === norm(explicit[field])))) {
      continue;
    }
    const dimensions = [...new Set(matches.map(entry => entry.field))];
    const choices = dimensions.map(field => ({ field, value: matches.find(entry => entry.field === field)!.value }));
    if (dimensions.length !== 1) return { filters: {}, choices,
      clarification: `“${matches[0].value}” está cadastrado em mais de um campo. Você quer ${
        choices.map(choice => `${RETAIL_CATALOG_FIELDS[choice.field].label}: ${choice.value}`).join(" ou ")
      }? Este esclarecimento não consome crédito.` };
    const field = dimensions[0];
    if (filters[field] && norm(filters[field]) !== norm(choices[0].value)) return { filters: {}, choices: [],
      clarification: "Há mais de um valor para o mesmo campo. Informe qual deseja consultar. Este esclarecimento não consome crédito." };
    filters[field] = choices[0].value;
  }
  // A named but uncatalogued SKU scope is not evidence for a brand filter.
  const bare = q.match(/\b(?:SKUS?|ROTULOS?|PRODUTOS?|VINHOS?)\s+(?:DE|DA|DO)\s+(.+?)(?=\s+(?:EM|NO|NA|COM|ENTRE|ATE|ACIMA|ABAIXO|POR|DA BASE|DO CONSOLIDADO)\b|$)/)?.[1];
  if (bare && !terms.length && !explicitFields.length && !knownTerms.some(term => contains(bare, norm(term)))
    && !/^(?:VINHOS?|ESPUMANTES?|TINTOS?|BRANCOS?|ROSES?|TOD[OA]S?|PRECO|ATE|RANKING)\b/.test(bare)
    && !/^\d/.test(bare)) return { filters: {}, unmatched: true, choices: (["marca", "regiao", "doc", "uva"] as const)
      .map(field => ({ field, value: bare })),
    clarification: `Não identifiquei “${bare}” no catálogo cadastral da fonte e do período selecionados. Informe se deseja marca, região, DOC ou uva. A falta de classificação não prova ausência do produto no mercado. Este esclarecimento não consome crédito.` };
  return { filters, choices: [] };
}

/** Apply before plan creation, not just before executing a model's tool call. */
export function applyRetailCatalogResolution(args: Record<string, any>, resolution: RetailCatalogResolution): void {
  for (const [field, value] of Object.entries(resolution.filters)) {
    // A legacy brand heuristic may already have expanded a surface name (CYT)
    // into its commercial alias target. That expansion is still only a guess,
    // not an independent user constraint when the catalog chose another field.
    const names = new Set([norm(value), ...verifiedAliases
      .filter(alias => norm(alias.alias) === norm(value)).map(alias => norm(alias.value))]);
    for (const wrong of [...fields, "descricao", "segmento"]) {
      if (wrong !== field && !(wrong in resolution.filters)
        && names.has(norm(args[wrong]))) delete args[wrong];
    }
    args[field] = value;
  }
}

export function retailCatalogChoiceQuestion(pending: {
  question: string; choices: RetailCatalogChoice[];
} | undefined, answer: string): string | undefined {
  if (!pending?.question || !Array.isArray(pending.choices)) return;
  const q = norm(answer);
  const selected = pending.choices.filter(choice => {
    const label = norm(RETAIL_CATALOG_FIELDS[choice.field]?.label);
    return q === label || q === `${label} ${norm(choice.value)}`;
  });
  if (selected.length !== 1) return;
  const choice = selected[0];
  return `${pending.question}; ${RETAIL_CATALOG_FIELDS[choice.field].label}: ${choice.value}`;
}

/** Repair an old classification-as-name clarification without losing the
 * original time request. Only a short explicit class correction can do this.
 */
export function retailCatalogWineClassQuestion(pending: { question: string } | undefined,
  answer: string, history: ReadonlyArray<{ role: string; content?: unknown }>): string | undefined {
  if (!pending?.question || !isRetailWineClassEdit(answer)) return;
  const kind = retailWineClassification(answer).kind;
  if (!kind) return;
  const candidates = [...history].reverse().flatMap(message =>
    message.role === "user" && typeof message.content === "string" ? [message.content] : []).slice(0, 4);
  const base = [pending.question, ...candidates].find(question =>
    retailWineClassification(question).kind === kind
      && /\b(?:quais|principais|ranking|pre[cç]o|top)\b/i.test(question)) ?? pending.question;
  return `${base}; classificação: ${kind}`;
}
