---
name: Brasil Importação exact FOB ranges
description: Rules for interpreting and filtering explicit US dollar price intervals in the Brasil Importação market dataset.
---

For **Brasil → Importação**, an explicit price interval in dollars means the
row-level **FOB US$ divided by C9L** unit price. It must be applied as numeric
minimum and maximum bounds, never approximated by the broad stored A–I price
segment.

Open bounds are valid price requests too: “até US$18,99” uses a zero lower
bound and the requested ceiling; “acima de US$50” uses the requested floor and
the safe upper bound. They remain row-level price filters, not segment filters.
Project semantics treat “acima de US$ X” as an inclusive floor (≥ X), retaining
rows priced at exactly the stated threshold.

**Why:** A request such as US$50–65 falls inside part of segment E
(US$50–69.99); filtering only by E returns rows above the requested ceiling
and silently changes the user's analysis. The project owner also confirmed that
“acima de US$40” should retain the exact US$40 boundary.

**How to apply:** Preserve the interval through intent and tool dispatch,
combine it with all other filters (such as `pais_origem=CHILE`), and use an
exact database calculation or a complete server-side compatibility aggregation.
When the optimized database function is unavailable, first narrow the read to
the stored price segments that overlap the interval, then still calculate and
apply the exact row-level bounds. The segments are only a performance prefilter,
never the result filter.

If the intent model duplicates an explicit numeric range as a natural-language
price-segment filter (for example, `segmento = "acima de 100"`), discard that
textual segment before validation and query execution. Stored segments contain
canonical A–I values; applying the prose as a literal filter falsely returns no
rows even when the exact numeric range has data.

`C9L` / `CX9L` is the standard volume unit for all trade and Global market
bases: a **case equivalent to 9 liters**. On first mention in a user-facing
answer, expand the abbreviation; a request for a ranking “por C9L” is a volume
ranking, not a filter. Retail is the explicit exception: its volume unit is
bottles. The catalog-only base has no volume or price metric.