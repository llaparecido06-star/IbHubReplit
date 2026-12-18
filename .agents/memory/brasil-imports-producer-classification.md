---
name: Brasil Importação producer classification
description: Defines the user-facing category for the MARCA RELATORIO source column.
---

In Brasil Importação, “marca” is an accepted user phrase but normalizes to the logical `produtor` category. Consumer labels remain a separate `rotulo` category. The query layer continues to use the physical `MARCA RELATORIO` source through its `marca` RPC mapping.

**Why:** The data column represents the producer grouping expected by users; presenting it as a distinct brand category confuses it with consumer labels.

**How to apply:** Normalize requests and confirmations for `marca` to `produtor` only for Brasil Importação. Do not change the database/RPC column mapping, and do not apply this alias to the other market bases.

Keep the logical `produtor` dimension intact until the query helper maps it to
the RPC's physical `marca` key. Do not pass that physical key back through the
logical normalizer: in that context, `marca` resolves to `rotulo` and queries
`MARCA COMPLETA` instead of `MARCA RELATORIO`.

**Why:** A second normalization changed a producer price ranking into a label
ranking while the confirmation still said “produtor”.

**How to apply:** Preserve the original validated dimension at dispatch
boundaries; convert to the physical key exactly once and display the logical
dimension in the result.