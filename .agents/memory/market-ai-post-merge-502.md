---
name: Market AI post-merge 502 triage
description: Distinguishes a broken Market AI API build from a database incident after route changes are merged.
---

When a Market AI screen suddenly becomes empty or its web client reports 502 errors after a merge, treat API compilation as the first suspect rather than assuming its Supabase data changed.

**Why:** A syntax error or invalid route-level reference prevents the API workflow from starting. The reverse proxy then reports 502 for otherwise healthy frontend requests, which presents like a missing or broken database.

**How to apply:** After any merge that changes Market AI routes, run typecheck and the API build, restart the API, and verify an authenticated API route reaches its expected authorization response before investigating database contents or migrations.