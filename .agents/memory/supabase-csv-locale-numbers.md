---
name: Supabase CSV locale numbers
description: Numeric CSV imports into Supabase require dot-decimal values rather than Brazilian thousands and decimal separators.
---

Supabase numeric columns do not accept Brazilian-formatted values such as `1.194,42` during CSV import. The source file must use `1194.42`; empty or dash-only numeric cells should be blank/NULL.

**Why:** the import path casts CSV values directly to PostgreSQL numeric types and does not apply locale-aware parsing.

**How to apply:** normalize every numeric metric before upload, including FOB, bottle size, bottles, total liters, C9L, and derived price fields; keep the original source file unchanged for audit purposes.

For trade bases that intentionally store metrics as text, fix locale handling in the read-side RPC rather than rewriting the historical source rows. A working ranking does not prove its companion aggregate handles the same source formats.

**Why:** summaries and rankings can use different numeric conversion paths; a direct numeric cast rejects legitimate Brazilian values such as `3.100,00` even when the ranking works.

**How to apply:** verify both paths against source totals and weighted prices, including product and period filters. Preserve published RPC signatures, confidentiality and existing permissions when repairing parsing.