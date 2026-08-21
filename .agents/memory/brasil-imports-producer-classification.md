---
name: Brasil Importação producer classification
description: Defines the user-facing category for the MARCA RELATORIO source column.
---

In Brasil Importação, “marca” is an accepted user phrase but normalizes to the logical `produtor` category. Consumer labels remain a separate `rotulo` category. The query layer continues to use the physical `MARCA RELATORIO` source through its `marca` RPC mapping.

**Why:** The data column represents the producer grouping expected by users; presenting it as a distinct brand category confuses it with consumer labels.

**How to apply:** Normalize requests and confirmations for `marca` to `produtor` only for Brasil Importação. Do not change the database/RPC column mapping, and do not apply this alias to the other market bases.