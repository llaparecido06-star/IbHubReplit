# Threat Model

## Project Overview

IBHub is a public-facing social and business platform for the wine industry built as a pnpm monorepo with an Express API (`artifacts/api-server`), a React/Vite web app (`artifacts/web`), and an Expo React Native mobile app (`artifacts/ibhub`). Authentication is handled by Supabase Auth, many client features talk directly to Supabase under PostgreSQL RLS, and the API server performs privileged operations with the Supabase service role plus integrations such as Stripe, Brevo, and web push.

This deployment is publicly reachable at `https://www.ibhub.com.br`. Per platform assumptions, TLS is handled by the platform. The `artifacts/mockup-sandbox` area is development-only and should be ignored unless future scans prove production reachability.

## Assets

- **User accounts and sessions** — Supabase JWTs, refresh tokens, password reset flows, and admin status. Compromise enables account takeover and access to private social/business data.
- **Personal and business data** — profiles, messages, applications/CVs, company pages, event registrations, portfolio uploads, analytics, and social graph data. Exposure would reveal sensitive user and business information.
- **Privileged backend capabilities** — the Supabase service-role key, Stripe secret/webhook secrets, email provider keys, and any service-role-backed API routes. Abuse would bypass RLS and allow broad data access or destructive actions.
- **Paid entitlements and billing state** — Stripe customer/subscription identifiers, plan state, annual plans, credits, and gated feature access. Tampering could unlock paid functionality or corrupt billing state.
- **User-generated media and documents** — chat attachments, post media, portfolio items, and CVs in Supabase Storage. These can expose private documents or become a malware/phishing distribution channel if incorrectly published.

## Trust Boundaries

- **Web/mobile client → API server** — Express endpoints must treat all client input as untrusted and enforce authentication, authorization, rate limits, and validation server-side.
- **Web/mobile client → Supabase directly** — many reads/writes bypass the API and rely on RLS, so database policies become part of the application security boundary.
- **API server → Supabase service-role client** — service-role access bypasses RLS and must only be used after explicit server-side authorization.
- **API server → third parties** — Stripe, Brevo, push, and any other outbound integrations must validate inbound webhooks/callbacks and avoid exposing secrets or enabling redirect/SSRF style abuse.
- **Public → authenticated → admin surfaces** — public share/profile/post pages, normal authenticated app routes, and admin functions are all present and must remain strictly separated.
- **Production → dev-only artifacts** — mockups, local-only tooling, and migration helpers should not be treated as production attack surface unless they are actually wired into the deployed runtime.

## Scan Anchors

- **Production entry points:** `artifacts/api-server/src/index.ts`, `artifacts/api-server/src/app.ts`, `artifacts/api-server/src/routes/*`, `artifacts/web/src/App.tsx`, `artifacts/web/src/lib/supabase.ts`, `artifacts/ibhub/app/_layout.tsx`, `artifacts/ibhub/context/AuthContext.tsx`.
- **Highest-risk areas:** API routes using service role or mutating privileged state (`admin.ts`, `users.ts`, `messages.ts`, `community.ts`, `uploads.ts`, `stripe.ts`, `eventRegistrations.ts`, `push.ts`), public share/profile/post handlers (`postShare.ts`, `/u/:id`, `/p/:id`, `/post/:id`), direct-Supabase web/mobile services and auth contexts, and Supabase migrations/RLS files governing `company_page_admins`, `group_members`, `conversation_participants`, storage buckets (`cvs`, `chat-attachments`), and other policies under `artifacts/ibhub/supabase`.
- **Public surfaces:** `/u/:id`, `/p/:id`, `/post/:id`, landing/auth pages, webhook endpoints, and any unauthenticated API route.
- **Authenticated/admin surfaces:** `/app/**`, `/admin/**`, API endpoints requiring bearer tokens, and any service-role action derived from a verified user token.
- **Usually ignore as dev-only:** `artifacts/mockup-sandbox/**`; inspect only if later code proves production reachability.

## Threat Categories

### Spoofing

The system trusts Supabase-issued bearer tokens across the API, web, and mobile clients. Every protected API route must validate the token server-side before deriving identity, and admin actions must verify `profiles.is_admin` on the server rather than trusting client state. Password reset, social login callbacks, and public deep-link flows must not allow attackers to impersonate another user through token confusion or callback abuse.

### Tampering

Clients are untrusted for plan entitlements, company/admin context, uploads, and billing-related state. Paid feature access, admin actions, company ownership checks, and subscription changes must be enforced by server logic or RLS rather than UI guards. Storage paths, record IDs, and any cross-user mutations must be bound to the authenticated caller instead of caller-supplied identifiers.

### Information Disclosure

This project handles private profiles, conversations, CVs, applications, and business analytics while mixing direct client database access with service-role API access. API responses, signed URL generation, public share pages, and Storage bucket configuration must not leak private content to unauthenticated users or other tenants. Logs and error responses must not expose tokens, secrets, or internal record contents.

### Denial of Service

The public deployment exposes authentication, uploads, chat, search, public share pages, and webhook endpoints. High-cost or high-volume surfaces must enforce practical limits on request rate, body size, and expensive backend fan-out so a remote attacker cannot exhaust API, database, or storage resources. Routes that accept large uploads or trigger batch work need especially careful bounds.

### Elevation of Privilege

The largest privilege-escalation risk is any path that combines a user-controlled identifier with API service-role access or a weak RLS policy. Admin routes, recruiter/company-page actions, signed CV access, cross-user message/group operations, and plan-gated features must all be checked server-side against the authenticated user. Any route that reads or writes with service-role credentials must prove the caller is entitled to act on the target resource first.
