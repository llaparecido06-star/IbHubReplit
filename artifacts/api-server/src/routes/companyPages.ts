import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { createSupabaseClient } from "../lib/supabase.js";
import { requireAdmin, resolveUserId } from "../lib/planCheck.js";
import { logger } from "../lib/logger.js";

const router = Router();
const db = createSupabaseClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
);
const confirmation = z.object({
  confirmation_name: z.string().min(1).max(500),
}).strict();

async function deletePage(req: Request, res: Response, asAdmin: boolean): Promise<void> {
  const userId = await resolveUserId(req, res);
  if (!userId) return;
  // CRM read access must not confer destructive platform-wide permissions.
  if (asAdmin && !await requireAdmin(req, res, userId)) return;
  const id = z.string().uuid().safeParse(req.params.id);
  const body = confirmation.safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({ error: "Informe uma página válida e digite o nome para confirmar a exclusão." });
    return;
  }
  try {
    const { data: page, error: readError } = await db.from("company_pages")
      .select("id,name,owner_id").eq("id", id.data).maybeSingle();
    if (readError) throw readError;
    if (!page) {
      res.status(404).json({ error: "Esta página não existe ou já foi excluída." });
      return;
    }
    if (!asAdmin && page.owner_id !== userId) {
      res.status(403).json({ error: "Somente o proprietário pode excluir esta página." });
      return;
    }
    if (body.data.confirmation_name !== page.name) {
      res.status(409).json({ error: "O nome não corresponde ao nome atual da página. Atualize a página e confirme novamente." });
      return;
    }
    // Check authority and confirmed identity in the DELETE itself: ownership
    // may have been transferred, or the page renamed, after the read above.
    let deletion = db.from("company_pages").delete().eq("id", id.data).eq("name", page.name);
    if (!asAdmin) deletion = deletion.eq("owner_id", userId);
    const { data: deleted, error } = await deletion.select("id").maybeSingle();
    if (error) {
      logger.error({ code: error.code, companyId: id.data, userId, asAdmin }, "Company page deletion failed");
      res.status(error.code === "23503" ? 409 : 500).json({
        error: error.code === "23503"
          ? "A página possui vínculos que impedem a exclusão. Nenhum dado foi excluído."
          : "Não foi possível excluir a página. Tente novamente.",
      });
      return;
    }
    if (!deleted) {
      res.status(409).json({ error: "A página ou seu proprietário mudou. Atualize a página antes de tentar novamente." });
      return;
    }
    // Delete only the page; PostgreSQL owns atomic cascade/SET NULL behavior.
    // Do not delete accounts, cancel subscriptions, or remove shared files.
    logger.info({ companyId: id.data, userId, asAdmin }, "Company page deleted");
    res.status(204).end();
  } catch (error) {
    logger.error({ error, companyId: id.data, userId, asAdmin }, "Company page deletion request failed");
    res.status(500).json({ error: "Não foi possível excluir a página. Tente novamente." });
  }
}

router.delete("/company-pages/:id", async (req, res) => deletePage(req, res, false));
router.delete("/admin/crm/companies/:id", async (req, res) => deletePage(req, res, true));
export default router;