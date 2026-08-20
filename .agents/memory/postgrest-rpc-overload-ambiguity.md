---
name: PostgREST RPC overload ambiguity
description: How default-capable PostgreSQL function overloads break named RPC calls.
---

Do not expose two PostgreSQL RPC functions with the same name where one
signature is a default-parameter extension of the other. PostgREST cannot
choose a candidate when callers omit the extension parameters and returns
`PGRST203`.

**Why:** Adding optional parameters looks backward-compatible at the SQL level,
but named REST calls match both default-capable signatures. A normal query then
fails before the function body can run.

**How to apply:** When an RPC signature needs to evolve, remove all old
same-name signatures before creating one canonical function. The canonical
signature may retain optional extension parameters; callers that name them must
continue to match that one signature.