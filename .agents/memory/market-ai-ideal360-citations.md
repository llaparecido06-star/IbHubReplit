---
name: Brasil 360 citation validation
description: Evidence-validation rules for authenticated documentary answers in the Brasil IdealBI 360 mode.
---

Brasil 360 citations may include authenticated metadata such as document version and page after the source hash. Numeric indicators are valid when the factual line cites a known source whose ID and server-calculated hash match.

The model must cite short server-owned references such as `[Fonte REF=S1]`. The server expands them into the canonical document ID, hash, and page before validation and persistence.

Technical source citations are validation metadata, not reader-facing copy.

**Why:** Requiring the citation to end immediately after the hash rejected legitimate citations containing version/page metadata. Asking the model to reproduce UUIDs and 64-character hashes also caused valid answers to fail because a single altered character invalidated the citation. A separate blanket ban on numeric claims rejected documented indicators.

**How to apply:** Give the model only registered short references, expand them server-side, then validate the canonical citation. Strip canonical citations only after successful validation before displaying or saving the conversational answer; retain the verified answer hash in the paid-turn receipt. Permit only short non-numeric Markdown headings/labels without citations; factual bullets, paragraphs, numeric headings, and conclusions still require a known canonical citation. Reject unknown references, IDs, hashes, pages, or uncited factual lines.