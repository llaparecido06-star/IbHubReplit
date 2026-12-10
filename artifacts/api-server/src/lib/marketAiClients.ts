// Clientes Supabase e OpenAI usados pela IA de Mercado.
import { createSupabaseClient as createClient } from "./supabase.js";
import OpenAI from "openai";
import { PROVIDER_TIMEOUTS_MS } from "./providerTimeouts.js";

export const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
  "background",
);

// OpenAI client — prefer Replit AI Integrations proxy, fallback to direct key
export const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ?? undefined,
  timeout: PROVIDER_TIMEOUTS_MS.openAi,
});
