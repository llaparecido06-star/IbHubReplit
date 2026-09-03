---
name: ibhub security hardening
description: Security rules for session storage, authenticated social writes, media uploads, and the global API auth gate.
---

## Session tokens — expo-secure-store
- `lib/secureStorage.ts` implements a chunked LargeSecureStore (chunks of 1900 bytes < 2048 limit).
- `AuthContext.tsx` uses `largeSecureStore` as the Supabase `auth.storage` adapter instead of AsyncStorage.
- On first read it migrates any existing AsyncStorage session to SecureStore and removes the insecure copy.
- SDK 54 requires `expo-secure-store@~15.0.8` — latest (57.x) gives a version-mismatch warning and won't install.

**Why:** Access/refresh tokens in plain AsyncStorage are extractable on rooted/jailbroken devices.

## Social graph writes → API server (`routes/social.ts`)
Four functions in `services/api/profiles.ts` (toggleFollow, sendConnectionRequest, removeConnection, respondToConnection) now call the API server instead of writing directly to Supabase with the anon key:
- `POST /api/social/follow/:targetId`
- `POST /api/social/connect/:targetId`
- `DELETE /api/social/connect/:targetId`
- `POST /api/social/connect/:connectionId/respond`

The `respond` endpoint uses `supabaseAdmin` for the `conversation_participants` UPDATE (anon RLS blocks this — see `conversation-participants-rls.md`). It returns `{ ok, requesterId }` so the mobile can dispatch the push notification.

**Why:** Direct anon-key writes bypass server-side audit, rate limiting, and the supabaseAdmin requirement for certain RLS-protected tables.

## Social media uploads and publishing → authenticated API
Post and Story/Momento media selected on mobile must be uploaded through authenticated API endpoints, not directly from the Supabase client. Their parent records must also be created by the authenticated API. If any selected media fails to upload, publishing must fail closed instead of silently creating incomplete content.

**Why:** Native file URIs, delayed mobile sessions, token refreshes, and Storage/table RLS timing can make direct client uploads or inserts fail intermittently. Server-owned writes derive identity from the bearer token and expose actionable failures.

**How to apply:** For social-media publishing flows, resolve ownership from the bearer token on the server, validate file bytes and size there, authorize company-page publishing server-side, and require every attachment to return a durable URL before creating the parent record.

## Global auth gate in app.ts
Added `app.use("/api", requireBearerToken)` before the main router, with an explicit skip-list:
- `/auth/*` — auth flows (login, reset-password)
- `/healthz` — monitoring probes
- `/stripe/webhook` — signature-verified by Stripe
- `/email/unsubscribe` — signed token in query
- `/crash` — intentionally unauthenticated crash reporter
- `GET /wines/*` — public wine catalogue reads

**Why:** Routes mounted in the sub-router can accidentally be public if the developer forgets to add per-handler auth. The global gate makes public exceptions explicit rather than implicit.
