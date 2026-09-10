import type { Request, Response, NextFunction } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { logger } from "../lib/logger.js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/**
 * Lightweight auth gate that reads ONLY the Authorization header and rejects
 * invalid requests before any request body is consumed. Use this as the first
 * middleware on routes that accept large bodies (uploads) so that unauthenticated
 * requests are rejected before Node allocates memory for the payload.
 *
 * Does NOT parse the body or forward user identity — callers should still invoke
 * resolveUserId() in the route handler to obtain the verified user ID.
 */
export async function requireBearerToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return;
  }
  const token = authHeader.slice(7);
  try {
    const { data, error } = await supabaseAnon.auth.getUser(token);
    if (error || !data?.user) {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }
    res.locals.authUserId = data.user.id;
    next();
  } catch (err) {
    logger.warn({ err }, "requireBearerToken: token verification failed");
    res.status(401).json({ error: "Token verification failed" });
  }
}
