---
name: Brasil 360 citation validation
description: Evidence-validation rules for authenticated documentary answers in the Brasil IdealBI 360 mode.
---

Brasil 360 citations may include authenticated metadata such as document version and page after the source hash. Numeric indicators are valid when the factual line cites a known source whose ID and server-calculated hash match.

**Why:** Requiring the citation to end immediately after the hash rejected legitimate citations containing version/page metadata. A separate blanket ban on numeric claims also rejected documented indicators, causing nearly every useful answer to collapse into the generic validation-failure message.

**How to apply:** Accept optional metadata after a verified hash, require every factual line to carry a known citation, and continue rejecting unknown IDs/hashes or uncited factual lines. Do not reintroduce a blanket numeric-content rejection.