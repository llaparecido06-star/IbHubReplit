---
name: Market AI ranking metric labels
description: Share rankings must state whether the denominator is FOB value or C9L volume, including fallback formatters and metric-only follow-ups.
---

Every percentual in a Market AI ranking must identify its metric: **faturamento (valor FOB)** for value rankings or **volume (C9L)** for volume rankings. A percentage with no metric is not sufficient.

**Why:** An unlabeled ranking lets the synthesis model describe a value/FOB share as volume, producing a materially incorrect market interpretation.

**How to apply:** Keep the metric label in every formatter, including fallbacks. Treat short continuations such as “E em volume?” as a metric switch that preserves the last validated dimension and filters. If a model response ranks the same dimension it filters during an established conversation, recover the validated scope rather than expose a technical circular-query clarification. For confidential business dimensions, “ranking em valor e volume” always means separate share rankings by FOB and C9L, plus allowed average price; confirmation and output must never promise or reveal absolute totals.

Rankings without a quantity explicitly requested by the user default to Top 15. Enforce this on the server before saving the confirmation, display the limit in that confirmation, and keep confidential temporal comparisons concise: do not repeat full YTD rankings or detailed rows already shown above.