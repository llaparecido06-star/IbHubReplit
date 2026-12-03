---
name: Country trade dataset update policy
description: User-approved rules for refreshing country-level import and export data.
---

For the IA de Mercado country import/export datasets, preserve 2024–2025 as-is and append only 2026 months later than the latest month already stored. Do not modify `EXP_BRASIL` when the supplied source has no 2026 data. Keep pre-2024 rows in storage but make them unavailable to IA queries; do not delete them. Repeated declaration/shipment identifiers can represent distinct source lines, so preserve every line with an internal row identity. Panama's `CXS - 9L` may contain fractional quantities and must use a decimal-capable numeric type.

**Why:** The user approved additive 2026 updates, historical data retention with a 2024 query cutoff, and row preservation rather than deduplication. Fractional Panama volumes are present in the source.

**How to apply:** Before a future import, compare source months to the table's current coverage and append only missing later 2026 months. Validate all field mappings and row counts; never treat repeated business identifiers as duplicate rows. Enforce the historical cutoff in the IA query layer rather than deleting source records.
