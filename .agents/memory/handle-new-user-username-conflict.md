---
name: handle_new_user username conflict → signup 500
description: The auth trigger that creates profiles crashes on duplicate usernames, aborting the signup transaction and returning HTTP 500.
---

## Rule
The `handle_new_user` trigger generates a username from `full_name` or email. When two users produce the same base username (e.g. "João Silva" + "João Silveira" → both "joaosilva"), the INSERT fails on `profiles_username_key`. Because this runs inside the Supabase Auth transaction, the whole transaction aborts → `/auth/v1/signup` returns 500.

## Why
The original trigger used a plain INSERT with `ON CONFLICT (id) DO NOTHING` — it handled only PK conflicts, not username uniqueness conflicts.

## How to apply
Migration `v87_fix_handle_new_user.sql` replaces the trigger with a LOOP that appends a numeric suffix (joaosilva → joaosilva1 → joaosilva2 …) until an available username is found. Also:
- Limits base username to 30 chars.
- Pads short usernames (< 4 chars) with "user" prefix to avoid trivial collisions.
- The "4x profiles_username_key duplicate" + "4x iPhone signup 500" errors in Supabase logs were the same root cause.
