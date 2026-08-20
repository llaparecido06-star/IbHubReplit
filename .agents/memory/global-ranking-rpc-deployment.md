---
name: Global ranking RPC deployment
description: Live Global rankings need the database-side aggregation; row pagination is not a safe substitute.
---

Global country-base rankings require `market_global_filtered` to be published in the connected Supabase schema. The source table is large enough that a general API-side scan is not a viable fallback. The stored direction values are `IMPORTACAO` and `EXPORTACAO`, rather than abbreviated `IMP`/`EXP`.

**Why:** A missing aggregation RPC otherwise surfaces as a generic chat failure. Attempting to aggregate the whole raw table by pagination is slow and can exceed the safe query limit.

**How to apply:** Apply the existing Global aggregation migration to the connected database before relying on unfiltered country-base, origin, HTS category, or HTS code rankings. Keep app parameters aligned with the full stored direction values.