---
name: Brasil 360 response policy
description: Grounding policy for documentary answers in the Brasil IdealBI 360 mode.
---

Brasil 360 answers must use only the active, ready document corpus, but they must not require or display citations, hashes, source IDs, or page metadata.

**Why:** Citation-format requirements repeatedly rejected otherwise usable answers because of model formatting, and technical provenance made the user-facing response unreadable. The user explicitly chose to remove these requirements.

**How to apply:** Enforce grounding by scoping retrieval to active managed Ideal 360 documents and telling the model to use only that context. Do not add post-generation citation gates or citation instructions without explicit user approval.