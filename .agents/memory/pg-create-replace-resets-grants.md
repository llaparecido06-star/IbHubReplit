---
name: CREATE OR REPLACE resets fn permissions
description: PostgreSQL resets EXECUTE permissions to PUBLIC on every CREATE OR REPLACE FUNCTION, silently undoing previous REVOKEs.
---

## Rule
Every `CREATE OR REPLACE FUNCTION` in a migration resets EXECUTE permissions to PUBLIC (inherited by anon + authenticated). Always add `REVOKE EXECUTE … FROM PUBLIC` — and re-add `GRANT … TO authenticated` if needed — immediately after any new or recreated SECURITY DEFINER function.

## Why
v52 + v54 did the correct REVOKE FROM PUBLIC for all existing functions. But later migrations that used `CREATE OR REPLACE` on those same functions silently re-opened them to anon. The Supabase Security Advisor surfaced this as "Public Can Execute SECURITY DEFINER Function" warnings.

## How to apply
- **Trigger functions** (no user args): `REVOKE FROM PUBLIC`, no re-grant.
- **RPC functions** (called by the app via `supabase.rpc()`): `REVOKE FROM PUBLIC` + `GRANT TO authenticated`.
- **Service-role-only functions** (e.g. `get_welcome_pending`): `REVOKE FROM PUBLIC` + `GRANT TO service_role`.
- Put the migration `v88_security_permissions_reapply.sql` pattern (bulk REVOKE + selective GRANT) at the end of any migration session that recreates functions, or run it periodically as a housekeeping step.
