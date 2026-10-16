import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { enqueueArtifact } from "../lib/artifactQueue.js";
import { REVENUECAT_SYNC_JOB } from "../lib/revenuecatDelivery.js";

export const revenuecatWebhookRouter = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function authorized(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

revenuecatWebhookRouter.post("/webhook", async (req, res) => {
  const secret = process.env.REVENUECAT_WEBHOOK_AUTHORIZATION;
  if (!secret || secret.length < 32) {
    res.status(503).json({ error: "RevenueCat webhook is not configured" });
    return;
  }
  if (!authorized(req.get("authorization"), secret)) {
    res.status(401).json({ error: "Invalid webhook authorization" });
    return;
  }
  const event = req.body?.event;
  if (!event || typeof event.id !== "string" || !event.id || event.id.length > 200
    || typeof event.type !== "string") {
    res.status(400).json({ error: "Invalid RevenueCat event" });
    return;
  }
  if (event.type === "TEST") {
    res.json({ ok: true, test: true });
    return;
  }
  if (event.environment !== "PRODUCTION" || (event.store && event.store !== "APP_STORE")) {
    res.json({ ok: true, ignored: true });
    return;
  }
  // Transfers must reconcile both the former and the new account. Anonymous
  // identifiers are never coerced into arbitrary profile IDs.
  const identifiers = [event.app_user_id, event.original_app_user_id,
    ...(Array.isArray(event.aliases) ? event.aliases : []),
    ...(Array.isArray(event.transferred_from) ? event.transferred_from : []),
    ...(Array.isArray(event.transferred_to) ? event.transferred_to : [])];
  if (identifiers.length > 100) {
    res.status(400).json({ error: "Too many customer aliases" });
    return;
  }
  const users = [...new Set(identifiers.filter((v): v is string => typeof v === "string" && UUID.test(v)))];
  if (!users.length) {
    res.json({ ok: true, ignored: true, reason: "No linked account" });
    return;
  }
  try {
    await enqueueArtifact({
      type: REVENUECAT_SYNC_JOB,
      payload: { eventId: event.id, userIds: users },
      idempotencyKey: `revenuecat:event:${event.id}`,
      priority: 20,
      maxAttempts: 24,
    });
    // ACK only after durable storage. The existing worker owns leases,
    // retries and dead-lettering; no untracked background promises.
    res.status(202).json({ ok: true, queued: true });
  } catch (error) {
    req.log?.error({ err: error, eventId: event.id }, "RevenueCat webhook synchronization failed");
    res.status(503).json({ error: "Subscription synchronization unavailable; retry delivery" });
  }
});
