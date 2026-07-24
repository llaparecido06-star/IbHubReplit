---
name: profiles.role vs is_admin
description: The profiles table has no `role text` column; admin status uses `is_admin boolean`.
---

## Rule
Never query `profiles.select("role")` — the column does not exist. Always use `profiles.select("is_admin")` and check `is_admin === true`.

## Why
Legacy code in `wineImports.ts` used `.select("role").eq(…).single()` and checked `role === "admin"`. This produced "column profiles.role does not exist" errors in production (3 occurrences over 7 days). The profiles table uses `is_admin boolean` (set by admin routes) as the canonical privilege column.

## How to apply
- In API server code: `supabaseAdmin.from("profiles").select("is_admin").eq("id", userId).single()` → `profile?.is_admin === true`.
- In mobile/web client code: same pattern; never check a `role` field on profiles.
