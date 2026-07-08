---
name: EXPO_PUBLIC env inlining can silently fail on iOS EAS builds
description: Why release builds must never depend solely on EXPO_PUBLIC_* inlining for critical client config, and the central-fallback pattern that guards against it.
---

# EXPO_PUBLIC_* inlining silently failed on an iOS EAS production build

Symptom: iOS TestFlight build boot-crashed with "supabaseUrl is required"
(green sentinel screen = JS alive, module-eval throw in AuthContext). The
env vars WERE correctly defined in every `eas.json` profile, and Android
EAS builds inlined them fine — the iOS production bundle simply evaluated
`process.env.EXPO_PUBLIC_SUPABASE_URL` as `undefined`. Root cause on the
EAS side was never determined (build logs not inspectable from Replit).

**Rule:** never let bundled mobile code depend solely on `EXPO_PUBLIC_*`
inlining for boot-critical or API-critical values. All reads go through
`constants/backendConfig.ts`, which resolves:
1. inlined `process.env.EXPO_PUBLIC_*` (dev + healthy builds — must stay a
   literal member expression so Babel can still inline it),
2. `Constants.expoConfig.extra` (API URL only; app.config.js derives the
   Replit dev domain in dev, canonical prod domain otherwise),
3. hardcoded production fallback.

**Why safe:** Supabase URL + anon key and the API URL are public
client-side values (anon key is RLS-guarded and designed to ship in the
binary; all already committed in plaintext in eas.json).

**How to apply:** any NEW `process.env.EXPO_PUBLIC_*` read in the mobile
app must be added to `constants/backendConfig.ts` with a fallback instead
of being read inline at the call site. `utils/canonicalUrl.ts` is the one
allowed exception (has its own canonical-domain fallback).
