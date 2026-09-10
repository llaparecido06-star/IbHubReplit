import { Router, type IRouter } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { HealthCheckResponse } from "@workspace/api-zod";
import { config } from "../lib/config.js";

type ReadinessCheck = () => Promise<void>;

const defaultReadinessCheck: ReadinessCheck = async () => {
  const supabase = createClient(
    config.EXPO_PUBLIC_SUPABASE_URL,
    config.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
    "fast",
  );
  const { error } = await supabase.from("profiles").select("id").limit(1);
  if (error) throw error;
};

async function runWithTimeout(check: ReadinessCheck, timeoutMs: number): Promise<void> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Readiness check timed out")), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function createHealthRouter(
  readinessCheck: ReadinessCheck = defaultReadinessCheck,
  timeoutMs = 1_500,
): IRouter {
  const router: IRouter = Router();

  router.get("/healthz", (_req, res) => {
    const data = HealthCheckResponse.parse({ status: "ok" });
    res.setHeader("Cache-Control", "no-store");
    res.json(data);
  });

  router.get("/readyz", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await runWithTimeout(readinessCheck, timeoutMs);
      res.status(200).json({
        status: "ready",
        uptimeSeconds: Math.floor(process.uptime()),
      });
    } catch {
      res.status(503).json({ status: "not_ready" });
    }
  });

  return router;
}

const router = createHealthRouter();

export default router;
