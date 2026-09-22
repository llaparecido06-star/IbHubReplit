---
name: Ideal 360 summaries and chart integrity
description: Retrieval and integrity rules for broad summaries and visually extracted percentage charts.
---

Questions asking for the main highlights, summary, or overview of an Ideal 360 report must consider the document broadly rather than relying only on semantically nearest chunks.

**Why:** Semantic retrieval for a generic “main highlights” question over-selected one macroeconomic page and presented it as a summary of the entire report.

**How to apply:** Detect report-overview intent and retrieve representative content across the active managed document before synthesis.

Visually extracted demographic or share distributions must be internally coherent before they can be used as evidence.

**Why:** Two visual interpretations labeled the same shopper chart differently; the incorrect one had yearly percentages totaling only 79%–88%, while the coherent reading totaled approximately 100%.

**How to apply:** Reject incomplete or conflicting percentage series outside a reasonable rounding tolerance. If no coherent reading remains, state uncertainty instead of selecting arbitrary values.