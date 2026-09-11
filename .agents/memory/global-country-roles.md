---
name: Global country roles
description: Semantic distinction between the two country dimensions in Global market analysis.
---

In the Global market base, `pais_base` is the importing market and
`pais_origem` is the exporting/origin country. A ranking of who imports the
most must rank `pais_base`; a ranking of who exports or supplies the most must
rank `pais_origem`.

**Why:** Treating the dimensions as interchangeable makes an importer question
return exporting countries, which is a plausible-looking but semantically wrong
answer.

**How to apply:** Make the requested ranking dimension explicit in prompts and
tool arguments. When a model omits it, infer `pais_base` from importer wording
and `pais_origem` from exporter/origin wording. A country-base can filter an
origin ranking for one market; it is not itself an origin.

Country availability must be checked separately in both roles and answered
directly, without falling back to an unfiltered country ranking.

**Why:** Haiti had no rows as an importing market but did exist as an origin.
“Haiti está na base?” returned a broad world ranking, while an importer query
said only “sem dados” and hid the valid alternate role.

**How to apply:** Probe `pais_base` and `pais_origem` independently across the
base. State which roles exist. If the requested role is empty but the alternate
role exists, offer that analysis without silently changing or charging the
original query.

After the server validates a Global ranking, execute that validated payload
directly and allow the model to synthesize only from the returned rows, without
tools. Never let a second autonomous tool call reselect the dimension or omit
the filters.

**Why:** A query for countries importing French wine was validated as
`pais_base` filtered by French `pais_origem`, but a later tool call dropped the
origin filter and returned the plausible-looking unfiltered worldwide ranking.

**How to apply:** For filtered rankings, calculate share after every validated
filter is applied and explicitly label it as relative to that filtered
denominator. Country matching must use the Global canonical country-name
normalization because source rows mix languages.

Regional requests over importing markets must be represented as one closed
country union and aggregated together before ranking. They must not be modeled
as independent OR ranking branches, because that creates one denominator per
country instead of one denominator for the requested region.

**Why:** Global has no physical continent column. A follow-up asking for Central
and South America once inherited the prior Spanish-origin ranking but silently
dropped the new region and repeated the worldwide result.

**How to apply:** Resolve supported region wording deterministically to
`pais_base` countries, preserve the previous origin/product/period filters, and
force a scoped row aggregation. If a region cannot be resolved, clarify before
querying and never charge for a repeated broader result.

`IMP/EXP` is a scope selector, never a share dimension. In the app-facing
Global context, importação maps to `IMP` and exportação maps to `EXP`.

**Why:** Mixing both physical flows produces plausible-looking shares that do
not describe either imports or exports, and grouping by the flow obscures the
requested market dimension.

**How to apply:** Carry the selected scope through rankings, time series,
prefetched context, and row-level price filtering. Year and month are also
scopes, rather than dimensions to present as an entity share.

In a dedicated import base, the country selected in the UI is the fixed importing
market, not a `pais_origem` filter. Phrases such as “no México”, “no Brasil” and
“importações mexicanas” describe that market; only explicit source wording
should set the same country as origin.

**Why:** Type-ranking follow-ups in dedicated import bases once interpreted the
market named in “no México” or “no Brasil” as the wine origin, producing empty
or plausible-but-wrong results.

**How to apply:** Strip a model-generated origin equal to the dedicated market
unless the question explicitly says “origem mexicana”, “vinhos mexicanos”,
“provenientes do México”, or equivalent source wording.