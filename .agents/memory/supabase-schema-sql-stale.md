---
name: schema.sql is stale past v80
description: supabase/schema.sql no longer reflects the live database; don't trust it or try to keep it in sync when adding migrations.
---

`artifacts/ibhub/supabase/schema.sql` stopped being updated around migration v80 — it does not include v81/v82/v83+ changes (e.g. columns/functions added by later migration files).

**Why:** there is no migration runner in this repo; every migration is a standalone `.sql` file applied by hand in the Supabase SQL Editor (see `artifacts/ibhub/supabase/migrations/`), and nobody has been mirroring later files back into `schema.sql`.

**How to apply:**
- Don't read `schema.sql` as ground truth for the current table/function shape — grep the actual `migrations*/*.sql` files (highest version numbers) or query the live database instead.
- When adding a new migration, don't bother mirroring it into `schema.sql` either — that would create a false impression that `schema.sql` is being kept current when it isn't. Just add the new numbered migration file.
- Since there's no DB migration runner, the agent generally cannot apply new SQL itself (no `exec_sql` RPC, no direct `SUPABASE_DB_URL`) — hand the new migration file's contents to the user to run manually in the Supabase SQL Editor.
- The user's Supabase account has MORE THAN ONE project named "IBHub"; the app really uses ref `jbvzjjdecwzomucnmzsn` (derive from EXPO_PUBLIC_SUPABASE_URL). Migrations run in another project — or in Replit's own Database editor — have no effect. Have the user confirm with `SELECT COUNT(*) FROM profiles;` first, and give the direct dashboard link `https://supabase.com/dashboard/project/<ref>/sql/new`.

For any feature that depends on a newly added lookup table, RPC, or trigger, verify its presence in the live app database before treating the feature as deployed.

**Why:** a committed migration can be absent from the connected project for an indefinite period, leaving application code on a fallback path without a build error.

**How to apply:** check the live schema or the API's structured errors after deployment; retain a safe, explicitly scoped fallback where an unavailable lookup should not block established queries.
