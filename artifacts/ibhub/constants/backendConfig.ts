// Central backend configuration for the mobile app.
//
// WHY THIS FILE EXISTS: on the iOS EAS production build (v1.2.5 build 27) the
// EXPO_PUBLIC_* env vars from eas.json were NOT inlined into the JS bundle,
// so `process.env.EXPO_PUBLIC_SUPABASE_URL` evaluated to undefined at runtime
// and the app crashed at boot with "supabaseUrl is required". These values are
// PUBLIC client-side configuration (the Supabase anon key is designed to ship
// inside the app binary and is protected by RLS; both values are already
// committed in plaintext in eas.json), so hardcoded production fallbacks are
// safe and guarantee a release build can never boot-crash because of a build
// environment failure.
//
// Resolution order:
//   1. EXPO_PUBLIC_* env var inlined at bundle time (dev + healthy EAS builds)
//   2. app.config.js `extra` (API URL only — derived from REPLIT_DEV_DOMAIN in
//      dev, canonical production domain otherwise)
//   3. Hardcoded production fallback (last resort — keeps release builds alive)

import Constants from "expo-constants";

const FALLBACK_SUPABASE_URL = "https://jbvzjjdecwzomucnmzsn.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpidnpqamRlY3d6b211Y25tenNuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU1MDAxODgsImV4cCI6MjA5MTA3NjE4OH0.aT4yUVcJQ-U2GB5ohLBWCqyJBEhV7FYbyM-sCUvrYrQ";

export const PROD_API_URL = "https://www.ibhub.com.br/api";

export const SUPABASE_URL: string =
  process.env.EXPO_PUBLIC_SUPABASE_URL || FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY: string =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || FALLBACK_SUPABASE_ANON_KEY;

export const API_URL: string =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string | undefined) ||
  PROD_API_URL;
