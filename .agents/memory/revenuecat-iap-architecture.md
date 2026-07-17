---
name: RevenueCat IAP architecture
description: How RevenueCat IAP is wired into ibhub (mobile + API server) — entitlements, sync flow, keys.
---

## RC Project
- Project: "IbHub - A Rede do Vinho" (proj68916daa) — name must match exactly in seed script.
- 3 entitlements / packages: `premium` / `exclusivo` / `business` — lookup_keys match Supabase `profiles.plan` values.
- Package identifiers: `ibhub_premium`, `ibhub_exclusivo`, `ibhub_business`.

## Env vars (set)
- `EXPO_PUBLIC_REVENUECAT_TEST_API_KEY` — for Expo Go / storeClient
- `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` — for production iOS builds
- `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` — for production Android builds
- `REVENUECAT_SECRET_KEY` — v2 secret key, used server-side for GET /v1/subscribers

## Client-side flow (`lib/revenuecat.tsx`)
1. `initializeRevenueCat()` called at module level in `_layout.tsx` (Platform.OS !== "web" guard).
2. `SubscriptionProvider` wraps app inside `QueryClientProvider + AuthProvider + PermissionsProvider`.
3. `RevenueCatUserSyncer` calls `Purchases.logIn(userId)` when Supabase user changes, then invalidates RC queries.
4. `useSubscription()` hook exposes: `packages`, `currentIosPlan`, `purchase(pkg)`, `restore()`, `isPurchasing`, `isRestoring`.
5. After purchase/restore: client calls `syncRevenueCatPlan()` → `POST /api/revenuecat/sync`.

## Server-side sync (`/api/revenuecat/sync`)
- Auth: `requireBearerToken` + `sensitiveLimiter`.
- Calls `GET https://api.revenuecat.com/v1/subscribers/:userId` with `Authorization: Bearer REVENUECAT_SECRET_KEY`.
- Maps active entitlements → highest plan (business > exclusivo > premium > gratuito).
- Updates `profiles.plan` via supabaseAdmin.

## Plan mapping priority
```
business: 3, exclusivo: 2, premium: 1, (none) → gratuito
```

**Why:** Server must independently verify entitlements — cannot trust client-supplied plan ID.
**How to apply:** Any new plan tier must be added to both `PLAN_PRIORITY` in the route AND `PACKAGE_TO_PLAN` in the lib, and a new RC package+entitlement must be created via the seed script.
