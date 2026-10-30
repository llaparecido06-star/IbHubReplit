import type { RequestHandler } from "express";
import { resolveUserIdOptional } from "./planCheck.js";
import { recordCustomerUsage } from "./customerComms.js";
import { logger } from "./logger.js";
import type { CustomerModule } from "./customerCommsPolicy.js";

/** Successful module responses only; neither login nor page navigation counts.
 * Both native and web use these APIs. Record no query, content, e-mail or token.
 */
export const customerCommsActivity: RequestHandler = (req, res, next) => {
  const module: CustomerModule | undefined =
    req.method === "POST" && req.path === "/market-ai/chat" ? "ai" :
    req.method === "GET" && /^\/presentations(?:\/[^/]+\/slides)?$/.test(req.path) ? "presentations" :
    req.method === "GET" && /^\/market\/(?:posts|search\/(?:importadores|exportadores|produtores))$/.test(req.path) ? "market" : undefined;
  if (module) {
    const original = res.json.bind(res);
    res.json = body => {
      const populated = module === "ai" ? typeof body?.answer === "string" && body.answer.length > 0
        : (Array.isArray(body) ? body.length : body?.items?.length ?? body?.posts?.length ?? body?.slides?.length ?? body?.presentations?.length ?? 0) > 0;
      if (res.statusCode < 300 && populated) {
        void resolveUserIdOptional(req).then(async userId => { if (userId) await recordCustomerUsage(userId, module); })
          .catch(() => logger.warn({ module }, "Customer module activity unavailable"));
      }
      return original(body);
    };
  }
  next();
};
