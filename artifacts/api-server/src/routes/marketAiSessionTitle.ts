import { Router } from "express";
import { RenameMarketAiSessionBody, RenameMarketAiSessionParams } from "@workspace/api-zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { resolveUserIdOptional } from "../lib/planCheck.js";
import { logger } from "../lib/logger.js";

const router = Router();
const db = createSupabaseClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

router.patch("/market-ai/sessions/:id", async (req, res): Promise<void> => {
  try {
    const userId = await resolveUserIdOptional(req);
    if (!userId) { res.status(401).json({ error: "Não autorizado" }); return; }
    const params = RenameMarketAiSessionParams.safeParse(req.params);
    const input = RenameMarketAiSessionBody.safeParse({
      ...req.body,
      title: typeof req.body?.title === "string" ? req.body.title.trim() : req.body?.title,
    });
    if (!params.success || !input.success || /[\u0000-\u001f\u007f]/.test(input.data.title)) {
      res.status(400).json({ error: "Informe um nome de 1 a 120 caracteres, sem quebras de linha." }); return;
    }
    // Scope the write itself, not just a preceding lookup. No admin bypass.
    // Preserve activity order, messages, filters and all financial state.
    const { data, error } = await db.from("market_ai_sessions")
      .update({ title: input.data.title })
      .eq("id", params.data.id).eq("user_id", userId)
      .select("id, title").maybeSingle();
    if (error) {
      logger.warn({ code: error.code }, "market-ai session rename failed");
      res.status(503).json({ error: "Não foi possível salvar o nome. Tente novamente." }); return;
    }
    if (!data) { res.status(404).json({ error: "Conversa não encontrada" }); return; }
    res.json(data);
  } catch {
    logger.error("market-ai session rename unavailable");
    res.status(503).json({ error: "Não foi possível salvar o nome. Tente novamente." });
  }
});

export default router;
