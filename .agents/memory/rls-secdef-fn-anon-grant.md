---
name: RLS SECURITY DEFINER helper functions need an anon grant
description: Why an RLS policy that calls a SECURITY DEFINER helper can silently drop rows for unauthenticated/stale-session requests, and how that surfaces as "owner sees it, admin doesn't".
---

# RLS SECURITY DEFINER helper functions must be granted EXECUTE to `anon` too

When an RLS policy's `USING`/`WITH CHECK` expression calls a `SECURITY DEFINER`
helper function (e.g. `public.is_company_page_admin(uuid)` used by the
`cpa_select` policy on `company_page_admins`), that function must have
`GRANT EXECUTE ... TO anon, authenticated`. If only `authenticated` is granted
(the common mistake), any request that reaches the policy branch **without a
valid user JWT** runs as the `anon` role and the query fails with:

```
42501  permission denied for function <name>
```

**Why this is a silent, hard-to-find bug:**
- Postgres evaluates the function branch of the policy for rows where the earlier
  OR branches are false — so it fires even for "list my own rows" queries.
- `supabase-js` returns the error in `{ data, error }`; client code that
  destructures only `{ data }` **swallows** it and treats the result as empty.
- Companion tables often stay readable: e.g. `company_pages.cp_select = USING(true)`
  means the "owned pages" query still succeeds for anon. So the user sees an
  **asymmetry** — owned/owner content loads, but admin/member content vanishes.
  That exact pattern showed up as "the company page shows for the owner but not
  for the admin, and only on mobile" (mobile is where stale/expired sessions and
  cached-token fallbacks are most common in this app).

**How to apply:**
- Any new `SECURITY DEFINER` function referenced by an RLS policy → grant EXECUTE
  to both `anon` and `authenticated` (auth.uid() is NULL for anon, so admin-check
  functions return false and leak nothing).
- In client fetchers, do **not** swallow the query `error` — at minimum log it,
  so a 42501/permission error is visible instead of masquerading as "no rows".
- Ground-truth check without a real user session: create a throwaway confirmed
  auth user via the GoTrue admin API, sign in, run the query as that
  `authenticated` role, then delete the user (all read-only against real data).
  Probe the `anon` path with the anon key directly.
