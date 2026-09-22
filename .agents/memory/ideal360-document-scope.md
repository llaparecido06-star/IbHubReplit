---
name: Escopo documental do Ideal 360
description: Rule separating the managed IdealBI 360 document corpus from legacy general knowledge documents.
---

Ideal 360 must only retrieve chunks whose source document is an active, ready record in the managed Ideal 360 document collection.

**Why:** Global semantic search can retrieve legacy, unlinked reports with similar language, making an answer to “latest report” silently mix an older report with the selected 360 material.

**How to apply:** Filter semantic and fallback evidence by the managed source-document link and ready status. Treat lookup failures as unavailable evidence, not permission to fall back to unlinked legacy documents.