---
name: Brasil Importação wine geography
description: Maps named wine places to the physical region or subregion columns in Brasil Importação.
---

When a named wine place is used as a Brasil Importação filter, use the physical column that contains that place. Ribera del Duero is stored as `REGIAO = RIBERA DEL DUERO` with Spain as country of origin; it is not a `SUBREGIAO`.

**Why:** Treating a region as a subregion produces an empty result even when matching records exist.

**How to apply:** Validate a newly recognized wine place against the live data before adding a deterministic intent mapping. Preserve existing subregion mappings such as Chablis and Brunello, and keep the ranking dimension limited to what the user requested.