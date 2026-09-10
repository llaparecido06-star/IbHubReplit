import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { Router, type IRouter, type Request, type Response } from "express";
import { resolveUserId } from "../lib/planCheck.js";

const router: IRouter = Router();
const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLISH_ROLES = new Set(["owner", "editor", "moderador", "admin"]);

async function canPublishForCompany(userId: string, companyId: string): Promise<boolean> {
  const { data: page } = await supabaseAdmin
    .from("company_pages")
    .select("owner_id")
    .eq("id", companyId)
    .maybeSingle();
  if (!page) return false;
  if (page.owner_id === userId) return true;

  const { data: member } = await supabaseAdmin
    .from("company_page_admins")
    .select("role")
    .eq("company_id", companyId)
    .eq("user_id", userId)
    .maybeSingle();
  return PUBLISH_ROLES.has(String(member?.role ?? "").toLowerCase());
}

function isOwnedStoryUrl(value: unknown, userId: string): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const decoded = decodeURIComponent(new URL(value).pathname);
    return decoded.includes(`/storage/v1/object/public/stories/${userId}/`);
  } catch {
    return false;
  }
}

router.post("/stories", async (req: Request, res: Response): Promise<void> => {
  const userId = await resolveUserId(req, res);
  if (!userId) return;

  const {
    text,
    imageUrl,
    videoUrl,
    taggedUsers,
    companyPageId,
    videoDurationMs,
  } = req.body as {
    text?: unknown;
    imageUrl?: unknown;
    videoUrl?: unknown;
    taggedUsers?: unknown;
    companyPageId?: unknown;
    videoDurationMs?: unknown;
  };

  const safeText = typeof text === "string" ? text.trim().slice(0, 2000) : null;
  const safeImageUrl = imageUrl == null ? null : isOwnedStoryUrl(imageUrl, userId) ? imageUrl : undefined;
  const safeVideoUrl = videoUrl == null ? null : isOwnedStoryUrl(videoUrl, userId) ? videoUrl : undefined;
  if (safeImageUrl === undefined || safeVideoUrl === undefined || (!safeImageUrl && !safeVideoUrl)) {
    res.status(400).json({ error: "A valid uploaded Story image or video is required" });
    return;
  }

  const safeTaggedUsers = Array.isArray(taggedUsers)
    ? [...new Set(taggedUsers.filter((id): id is string => typeof id === "string" && UUID_RE.test(id)))]
    : [];
  const safeCompanyId = typeof companyPageId === "string" && UUID_RE.test(companyPageId)
    ? companyPageId
    : null;
  if (safeCompanyId && !(await canPublishForCompany(userId, safeCompanyId))) {
    res.status(403).json({ error: "You cannot publish for this company" });
    return;
  }

  const durationMs = typeof videoDurationMs === "number" && Number.isFinite(videoDurationMs)
    ? Math.max(0, Math.round(videoDurationMs))
    : 0;
  const totalParts = safeVideoUrl && durationMs > 60_000
    ? Math.ceil(durationMs / 60_000)
    : 1;
  if (totalParts > 60) {
    res.status(400).json({ error: "Video is too long" });
    return;
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const rows = Array.from({ length: totalParts }, (_, index) => {
    const start = index * 60;
    const end = Math.min((index + 1) * 60, Math.ceil(durationMs / 1000));
    return {
      user_id: userId,
      company_page_id: safeCompanyId,
      text: safeText || null,
      image_url: safeImageUrl,
      video_url: safeVideoUrl && totalParts > 1
        ? `${safeVideoUrl}#s=${start}&e=${end}&p=${index + 1}&t=${totalParts}`
        : safeVideoUrl,
      tagged_users: safeTaggedUsers,
      expires_at: expiresAt,
    };
  });

  const { data, error } = await supabaseAdmin
    .from("stories")
    .insert(rows)
    .select("id, user_id, company_page_id, image_url, video_url, text, tagged_users, created_at, expires_at");
  if (error) {
    req.log.error({ supabaseError: error.message }, "stories: insert failed");
    res.status(500).json({ error: error.message });
    return;
  }

  res.status(201).json({ stories: data ?? [] });
});

export default router;