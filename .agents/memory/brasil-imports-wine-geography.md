---
name: Brasil Importação wine geography
description: Maps named wine places to the physical region or subregion columns in Brasil Importação.
---

When a named wine place is used as a Brasil Importação filter, use the physical column that contains that place. Ribera del Duero is stored as `REGIAO = RIBERA DEL DUERO` with Spain as country of origin; it is not a `SUBREGIAO`.

**Why:** Treating a region as a subregion produces an empty result even when matching records exist.

**How to apply:** Validate a newly recognized wine place against the live data before adding a deterministic intent mapping. Preserve existing subregion mappings such as Chablis and Brunello, and keep the ranking dimension limited to what the user requested.

When a place can reasonably refer to either physical axis, ask the user to choose **Região** or **DOC** with structured, session-bound options before querying.

**Why:** automatic precedence and free-text “sim/não” clarifications can silently select the wrong source column or loop without resolving the original ranking.

**How to apply:** do not spend a credit for this clarification; persist the original question plus the two validated options, then rerun that original intent with the selected axis as a filter. If the user already named Região or DOC, honor the explicit wording without asking again.