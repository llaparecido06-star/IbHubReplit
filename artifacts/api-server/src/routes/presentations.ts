import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { requireAdminPermission } from "../lib/planCheck.js";
import { capturePublishedUpdate } from "../lib/customerComms.js";
import { hasMarketModuleFeatureGrant } from "../lib/marketModuleAccess.js";
import { logger } from "../lib/logger.js";
import { enqueueArtifact } from "../lib/artifactQueue.js";
import { ARTIFACT_JOB_TYPES } from "../lib/queueHandlers.js";
import { createHash } from "node:crypto";
import multer from "multer";
import { authorizedMultipart, multipartLimits } from "../lib/multipartSecurity.js";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: multipartLimits(50 * 1024 * 1024) });
const execFileAsync = promisify(execFile);
function isCover(buffer: Buffer, mime: string): boolean {
  return ["image/jpeg", "image/png", "image/webp"].includes(mime) &&
    ((mime === "image/jpeg" && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
      (mime === "image/png" && buffer.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "binary"))) ||
      (mime === "image/webp" && buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP"));
}
function isDocument(buffer: Buffer, ext: string): boolean {
  return ext === "pdf" ? buffer.subarray(0, 5).toString() === "%PDF-" :
    buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) ||
    (ext === "pptx" && buffer.subarray(0, 2).toString() === "PK");
}
export function isHttpUrl(value: string): boolean {
  try { const parsed = new URL(value); return parsed.protocol === "http:" || parsed.protocol === "https:"; }
  catch { return false; }
}
async function adminSlides(id: string) {
  const { data } = await supabaseAdmin.from("slides").select("id,sequence_order,storage_path,created_at").eq("presentation_id", id).order("sequence_order");
  return Promise.all((data ?? []).map(async (slide) => {
    const signed = await supabaseAdmin.storage.from("presentation-slides").createSignedUrl(slide.storage_path, 300);
    return { id: slide.id, slide_id: slide.id, sequence_order: slide.sequence_order, created_at: slide.created_at, url: signed.data?.signedUrl ?? null };
  }));
}
function projectCover(value: string | null): { url: string | null; path: string | null } {
  if (!value) return { url: null, path: null };
  if (/^https?:\/\//i.test(value)) return { url: value, path: null };
  return { url: value, path: value };
}
async function cleanupPresentationStorage(bucket: "presentation-slides" | "presentation-covers", paths: string[], key: string): Promise<void> {
  if (!paths.length) return;
  const result = await supabaseAdmin.storage.from(bucket).remove(paths);
  if (!result.error) return;
  logger.error({ err: result.error, bucket, paths }, "presentation storage immediate cleanup failed");
  try {
    await enqueueArtifact({ type: ARTIFACT_JOB_TYPES.presentationStorageCleanup, payload: { bucket, paths }, idempotencyKey: `presentation-storage:${key}:${createHash("sha256").update(paths.join("\n")).digest("hex").slice(0, 24)}` });
  } catch (enqueueError) {
    logger.error({ err: enqueueError, immediateError: result.error, bucket, paths }, "presentation storage cleanup enqueue failed");
  }
}
async function deletePresentationSlide(presentationId: string, slideId: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  const { data: slide } = await supabaseAdmin.from("slides").select("storage_path").eq("id", slideId).eq("presentation_id", presentationId).maybeSingle();
  if (!slide) return { ok: false, status: 404, error: "Slide not found" };
  const { error } = await supabaseAdmin.rpc("delete_presentation_slide", { p_presentation_id: presentationId, p_slide_id: slideId });
  if (error) return { ok: false, status: error.code === "22023" ? 400 : 500, error: error.message };
  await cleanupPresentationStorage("presentation-slides", [slide.storage_path], `slide-delete:${presentationId}:${slideId}`);
  return { ok: true };
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const supabaseAnon = createClient(supabaseUrl, supabaseAnonKey);

async function requireAuth(req: Request, res: Response): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization header" });
    return null;
  }
  const token = authHeader.slice(7);
  const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);
  if (userError || !userData?.user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return null;
  }
  return userData.user.id;
}

async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await requireAuth(req, res);
  if (!userId) return null;
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || !(profile as { is_admin: boolean }).is_admin) {
    res.status(403).json({ error: "Admin access required" });
    return null;
  }
  return userId;
}

async function requirePresentationsAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await requireAuth(req, res);
  if (!userId || !(await requireAdminPermission(req, res, userId, "admin.presentation_slides"))) return null;
  return userId;
}

const jsonError = (res: Response, status: number, error: unknown) =>
  res.status(status).json({ error: error instanceof Error ? error.message : String(error) });

async function convertToPngs(buffer: Buffer, filename: string): Promise<{ files: Buffer[]; ext: string }> {
  const work = await fs.mkdtemp(join(tmpdir(), "ibhub-presentation-"));
  try {
    const input = join(work, filename.replace(/[^a-zA-Z0-9._-]/g, "_"));
    await fs.writeFile(input, buffer);
    let pdf = input;
    const ext = filename.toLowerCase().split(".").pop();
    if (ext !== "pdf") {
      if (!["ppt", "pptx"].includes(ext ?? "")) throw new Error("Formato não suportado. Envie PDF, PPT ou PPTX.");
      pdf = join(work, "converted.pdf");
      try {
        await execFileAsync("libreoffice", ["--headless", "--convert-to", "pdf", "--outdir", work, input], { timeout: 180_000 });
        const converted = join(work, `${input.split("/").pop()!.replace(/\.(pptx?|PPTX?)$/, "")}.pdf`);
        await fs.rename(converted, pdf).catch(async () => { pdf = converted; });
      } catch {
        throw new Error("Não foi possível converter o PowerPoint: LibreOffice não está disponível ou o arquivo é inválido.");
      }
    }
    const prefix = join(work, "slide");
    try {
      await execFileAsync("pdftoppm", ["-png", "-r", "144", pdf, prefix], { timeout: 300_000 });
    } catch {
      throw new Error("Não foi possível converter o PDF: pdftoppm não está disponível ou o arquivo é inválido.");
    }
    const names = (await fs.readdir(work)).filter((n) => /^slide-\d+\.png$/.test(n)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    if (!names.length) throw new Error("O documento não contém slides.");
    return { files: await Promise.all(names.map((n) => fs.readFile(join(work, n)))), ext: "png" };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

// GET /api/presentations/:id/slides
// Returns ALL slides for a presentation, with signed URLs (5 min) for unlocked entries
// and url=null for locked entries. This intentional "full manifest with holes" contract
// lets the mobile client render locked placeholders without exposing private storage paths.
// Only published presentations are accessible to non-admin users.
router.get("/presentations/:id/slides", async (req: Request, res: Response) => {
  const userId = await requireAuth(req, res);
  if (!userId) return;

  const presentationId = req.params.id;

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan, is_admin, courtesy_until, stripe_subscription_status")
    .eq("id", userId)
    .maybeSingle();

  const caller = profile as { plan?: string; is_admin?: boolean; courtesy_until?: string | null; stripe_subscription_status?: string | null } | null;
  const isAdmin = !!caller?.is_admin;
  const isCourtesy = !!caller?.courtesy_until && new Date(caller.courtesy_until) > new Date();
  const manualAccess = await hasMarketModuleFeatureGrant(userId, ["mercado:apresentacoes"]);

  // Server-side entitlement + feature gate for non-admin, non-courtesy users
  if (!isAdmin && !isCourtesy && !manualAccess) {
    // Deny past_due subscriptions — they lost access even if plan row still references paid tier
    const subStatus = caller?.stripe_subscription_status ?? null;
    if (subStatus === "past_due") {
      res.status(403).json({ error: "Assinatura com pagamento pendente. Regularize para acessar." });
      return;
    }
    const callerPlanId = caller?.plan ?? "gratuito";
    const { data: callerPlan } = await supabaseAdmin
      .from("plans")
      .select("features")
      .eq("id", callerPlanId)
      .maybeSingle();
    const callerFeatures = (callerPlan as { features?: string[] } | null)?.features ?? [];
    if (!callerFeatures.includes("mercado:apresentacoes")) {
      res.status(403).json({ error: "Plano atual não inclui acesso às apresentações de mercado." });
      return;
    }
  }

  // For non-admin callers, verify the presentation is published
  if (!isAdmin) {
    const { data: pres } = await supabaseAdmin
      .from("market_presentations")
      .select("id, published")
      .eq("id", presentationId)
      .maybeSingle();
    if (!pres || !(pres as { published: boolean }).published) {
      res.status(404).json({ error: "Presentation not found" });
      return;
    }
  }

  const { data: allSlides, error: slidesErr } = await supabaseAdmin
    .from("slides")
    .select("id, sequence_order, storage_path")
    .eq("presentation_id", presentationId)
    .order("sequence_order", { ascending: true });

  if (slidesErr) {
    res.status(500).json({ error: "Failed to fetch slides" });
    return;
  }

  const slides = (allSlides ?? []) as { id: string; sequence_order: number; storage_path: string }[];
  const totalSlides = slides.length;

  if (totalSlides === 0) {
    res.json({ slides: [], total: 0 });
    return;
  }

  let unlockedSlideIds: Set<string>;

  if (isAdmin || isCourtesy || manualAccess) {
    unlockedSlideIds = new Set(slides.map((s) => s.id));
  } else {
    const planId = caller?.plan ?? "gratuito";
    const { data: planData } = await supabaseAdmin
      .from("plans")
      .select("delivery_strategy")
      .eq("id", planId)
      .maybeSingle();

    const strategy = (planData as { delivery_strategy?: string } | null)?.delivery_strategy ?? "NONE";

    if (strategy === "FULL_ACCESS") {
      unlockedSlideIds = new Set(slides.map((s) => s.id));
    } else {
      const { data: unlocked } = await supabaseAdmin
        .from("user_unlocked_slides")
        .select("slide_id")
        .eq("user_id", userId)
        .in("slide_id", slides.map((s) => s.id));

      unlockedSlideIds = new Set((unlocked ?? []).map((r: { slide_id: string }) => r.slide_id));
    }
  }

  const SIGNED_URL_EXPIRES = 300;

  const results: { slide_id: string; sequence_order: number; url: string | null; locked: boolean }[] = [];

  for (const slide of slides) {
    const locked = !unlockedSlideIds.has(slide.id);
    if (locked) {
      results.push({ slide_id: slide.id, sequence_order: slide.sequence_order, url: null, locked: true });
      continue;
    }
    const { data: signedData, error: signErr } = await supabaseAdmin.storage
      .from("presentation-slides")
      .createSignedUrl(slide.storage_path, SIGNED_URL_EXPIRES);

    results.push({
      slide_id: slide.id,
      sequence_order: slide.sequence_order,
      url: signErr || !signedData ? null : signedData.signedUrl,
      locked: false,
    });
  }

  res.json({ slides: results, total: totalSlides, unlocked: unlockedSlideIds.size });
});

// POST /presentations/:id/access
// Called when a user opens a presentation — triggers the delivery strategy for their plan
// so they receive slides immediately (in addition to the daily cron job).
router.post("/presentations/:id/access", async (req: Request, res: Response) => {
  const userId = await requireAuth(req, res);
  if (!userId) return;

  const presentationId = String(req.params.id);

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("id, plan, is_admin, stripe_subscription_status, courtesy_until, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (!profile) {
    res.status(404).json({ error: "Profile not found" });
    return;
  }

  const accessorProfile = profile as { id: string; plan?: string; is_admin?: boolean; stripe_subscription_status?: string | null; courtesy_until?: string | null; created_at: string };

  if (accessorProfile.is_admin || await hasMarketModuleFeatureGrant(userId, ["mercado:apresentacoes"])) {
    res.json({ ok: true, applied: false, reason: "admin" });
    return;
  }

  const accessorPlanId = accessorProfile.plan ?? "gratuito";
  const accessorIsCourtesy = !!accessorProfile.courtesy_until && new Date(accessorProfile.courtesy_until) > new Date();

  // Server-side entitlement + feature gate: exact mercado:apresentacoes required unless courtesy
  if (!accessorIsCourtesy) {
    // Deny past_due subscriptions
    if (accessorProfile.stripe_subscription_status === "past_due") {
      res.status(403).json({ error: "Assinatura com pagamento pendente. Regularize para acessar." });
      return;
    }
    const { data: accessorPlan } = await supabaseAdmin
      .from("plans")
      .select("features")
      .eq("id", accessorPlanId)
      .maybeSingle();
    const accessorFeatures = (accessorPlan as { features?: string[] } | null)?.features ?? [];
    if (!accessorFeatures.includes("mercado:apresentacoes")) {
      res.status(403).json({ error: "Plano atual não inclui acesso às apresentações de mercado." });
      return;
    }
  }

  const { applyDeliveryStrategy } = await import("../lib/deliveryStrategies.js");
  type DS = "FULL_ACCESS" | "SEQUENTIAL_MONTHLY" | "RANDOM_DAILY" | "NONE";

  let strategy: DS;
  if (accessorIsCourtesy) {
    strategy = "FULL_ACCESS";
  } else {
    const { data: planData } = await supabaseAdmin
      .from("plans")
      .select("delivery_strategy")
      .eq("id", accessorPlanId)
      .maybeSingle();
    strategy = (((planData as { delivery_strategy?: string } | null)?.delivery_strategy) ?? "NONE") as DS;
  }

  // RANDOM_DAILY is managed exclusively by the daily cron job (once-per-day guarantee).
  // Applying it on every access would unlock a new presentation on every open, violating the intent.
  if (strategy === "RANDOM_DAILY") {
    res.json({ ok: true, applied: false, reason: "random_daily_deferred_to_cron" });
    return;
  }

  // Fetch ALL published presentations (sorted by created_at asc = canonical order)
  const { data: allPresentations } = await supabaseAdmin
    .from("market_presentations")
    .select("id, created_at")
    .eq("published", true)
    .order("created_at", { ascending: true });

  if (!allPresentations || allPresentations.length === 0) {
    res.json({ ok: true, applied: false, reason: "no_presentations" });
    return;
  }

  const presIds = (allPresentations as { id: string }[]).map((p) => p.id);
  const { data: allSlidesRaw } = await supabaseAdmin
    .from("slides")
    .select("id, presentation_id, sequence_order")
    .in("presentation_id", presIds)
    .order("sequence_order", { ascending: true });

  const slidesByPres = new Map<string, { id: string; presentation_id: string; sequence_order: number }[]>();
  for (const s of (allSlidesRaw ?? []) as { id: string; presentation_id: string; sequence_order: number }[]) {
    const arr = slidesByPres.get(s.presentation_id) ?? [];
    arr.push(s);
    slidesByPres.set(s.presentation_id, arr);
  }

  const presentationGroups = presIds.map((pid) => ({
    id: pid,
    slides: slidesByPres.get(pid) ?? [],
  }));

  await applyDeliveryStrategy(
    userId,
    { id: accessorProfile.id, plan: accessorProfile.plan ?? "gratuito", created_at: accessorProfile.created_at },
    strategy,
    presentationGroups,
  );

  res.json({ ok: true, applied: true, strategy });
});

// POST /admin/update-plan-strategy
router.post("/admin/update-plan-strategy", async (req: Request, res: Response) => {
  const adminId = await requirePresentationsAdmin(req, res);
  if (!adminId) return;

  const { plan_id, delivery_strategy } = req.body as { plan_id?: string; delivery_strategy?: string };
  if (!plan_id || !delivery_strategy) {
    res.status(400).json({ error: "plan_id and delivery_strategy are required" });
    return;
  }

  const valid = ["RANDOM_DAILY", "SEQUENTIAL_MONTHLY", "FULL_ACCESS", "NONE"];
  if (!valid.includes(delivery_strategy)) {
    res.status(400).json({ error: `delivery_strategy must be one of: ${valid.join(", ")}` });
    return;
  }

  const { error } = await supabaseAdmin
    .from("plans")
    .update({ delivery_strategy })
    .eq("id", plan_id);

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ success: true });
});

// POST /admin/presentations/:id/slides — Upload slide metadata (storage upload happens on client)
router.post("/admin/presentations/:id/slides", authorizedMultipart(requirePresentationsAdmin, upload.single("file")), async (req: Request, res: Response) => {
  const adminId = res.locals.multipartActorId as string;

  const presentationId = req.params.id;
  if (req.file) {
    if (!isCover(req.file.buffer, "image/png") && !isCover(req.file.buffer, "image/jpeg") && !isCover(req.file.buffer, "image/webp")) {
      res.status(415).json({ error: "Slide inválido: envie uma imagem PNG, JPG ou WebP." }); return;
    }
    const extension = req.file.mimetype === "image/jpeg" ? "jpg" : req.file.mimetype === "image/webp" ? "webp" : "png";
    const requestedOrder = req.body.sequence_order ?? req.body.order;
    const { data: lastSlide } = await supabaseAdmin.from("slides").select("sequence_order").eq("presentation_id", presentationId).order("sequence_order", { ascending: false }).limit(1).maybeSingle();
    const order = requestedOrder === undefined ? (lastSlide?.sequence_order ?? -1) + 1 : Number(requestedOrder);
    const path = `${presentationId}/manual-${randomUUID()}.${extension}`;
    const { error: storageError } = await supabaseAdmin.storage.from("presentation-slides").upload(path, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
    if (storageError) { jsonError(res, 500, storageError); return; }
    const { data: slide, error } = await supabaseAdmin.from("slides").insert({ presentation_id: presentationId, storage_path: path, sequence_order: order }).select().single();
    if (error) { await cleanupPresentationStorage("presentation-slides", [path], `manual-slide-failed:${presentationId}`); jsonError(res, 500, error); return; }
    const { count } = await supabaseAdmin.from("slides").select("id", { count: "exact", head: true }).eq("presentation_id", presentationId);
    const { data: versionRow } = await supabaseAdmin.from("market_presentations").select("slides_version").eq("id", presentationId).maybeSingle();
    await supabaseAdmin.from("market_presentations").update({ slide_count: count ?? 0, slides_version: (versionRow?.slides_version ?? 0) + 1, processing_status: "ready", source_type: "upload", updated_at: new Date().toISOString() }).eq("id", presentationId);
    const signed = await supabaseAdmin.storage.from("presentation-slides").createSignedUrl(path, 300);
    res.status(201).json({ slide: { ...slide, url: signed.data?.signedUrl ?? null }, slides: await adminSlides(String(presentationId)) }); return;
  }
  const { slides } = req.body as { slides?: { storage_path: string; sequence_order: number }[] };

  if (!slides || !Array.isArray(slides) || slides.length === 0) {
    res.status(400).json({ error: "slides array is required" });
    return;
  }

  const rows = slides.map((s) => ({
    presentation_id: presentationId,
    storage_path: s.storage_path,
    sequence_order: s.sequence_order,
  }));

  const { data, error } = await supabaseAdmin.from("slides").insert(rows).select();
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ success: true, slides: data });
});

// DELETE /admin/slides/:slideId
router.delete("/admin/slides/:slideId", async (req: Request, res: Response) => {
  const adminId = await requirePresentationsAdmin(req, res);
  if (!adminId) return;

  const slideId = req.params.slideId;

  const { data: ownership } = await supabaseAdmin.from("slides").select("presentation_id").eq("id", slideId).maybeSingle();
  if (!ownership) { res.status(404).json({ error: "Slide not found" }); return; }
  const result = await deletePresentationSlide(String(ownership.presentation_id), String(slideId));
  if (!result.ok) { res.status(result.status ?? 500).json({ error: result.error }); return; }
  res.json({ success: true });
});

// POST /admin/presentations/:id/slides/signed-upload — Get signed upload URL for a slide
router.post("/admin/presentations/:id/slides/signed-upload", async (req: Request, res: Response) => {
  const adminId = await requirePresentationsAdmin(req, res);
  if (!adminId) return;

  const presentationId = req.params.id;
  const { filename, sequence_order } = req.body as { filename?: string; sequence_order?: number };
  if (!filename) {
    res.status(400).json({ error: "filename is required" });
    return;
  }

  const storagePath = `${presentationId}/${sequence_order ?? 0}_${filename}`;
  const { data, error } = await supabaseAdmin.storage
    .from("presentation-slides")
    .createSignedUploadUrl(storagePath);

  if (error || !data) {
    res.status(500).json({ error: error?.message ?? "Failed to create signed upload URL" });
    return;
  }

  res.json({ signedUrl: data.signedUrl, path: storagePath, token: data.token });
});

// Management API for the admin editor.  These endpoints deliberately use the
// service-role client: clients never receive storage credentials or private paths.
router.get("/admin/presentations", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const { data, error } = await supabaseAdmin.from("market_presentations").select("*").order("created_at", { ascending: false });
  if (error) { jsonError(res, 500, error); return; }
  const presentations = await Promise.all((data ?? []).map(async (p) => {
    const coverRef = projectCover(p.cover_url);
    const cover = coverRef.path ? await supabaseAdmin.storage.from("presentation-covers").createSignedUrl(coverRef.path, 300) : null;
    return { ...p, cover_url: cover?.data?.signedUrl ?? coverRef.url, cover_path: coverRef.path };
  }));
  res.json({ presentations });
});

router.get("/admin/presentations/:id", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const { data, error } = await supabaseAdmin.from("market_presentations").select("*").eq("id", req.params.id).maybeSingle();
  if (error) { jsonError(res, 500, error); return; }
  if (!data) { res.status(404).json({ error: "Presentation not found" }); return; }
  const slides = await adminSlides(req.params.id);
  const coverRef = projectCover(data.cover_url);
  const cover = coverRef.path ? await supabaseAdmin.storage.from("presentation-covers").createSignedUrl(coverRef.path, 300) : null;
  res.json({ presentation: { ...data, cover_url: cover?.data?.signedUrl ?? coverRef.url, cover_path: coverRef.path }, slides, slide_count: slides.length, slides_version: data.slides_version ?? 0 });
});

router.post("/admin/presentations", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const { title, description, content_url, cover_url } = req.body as { title?: string; description?: string; content_url?: string | null; cover_url?: string | null };
  if (!title?.trim()) { res.status(400).json({ error: "title is required" }); return; }
  for (const [field, value] of [["content_url", content_url], ["cover_url", cover_url] ] as const) {
    if (value !== undefined && value !== null) {
      try { const parsed = new URL(value); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(); }
      catch { res.status(400).json({ error: `${field} must be a valid http(s) URL or null` }); return; }
    }
  }
  const legacy = typeof content_url === "string" && content_url.trim().length > 0;
  const { data, error } = await supabaseAdmin.from("market_presentations")
    .insert({ title: title.trim(), description: description ?? null, content_url: content_url?.trim() || "", cover_url: cover_url ?? null, published: false, processing_status: legacy ? "ready" : "draft", source_type: "legacy" })
    .select().single();
  if (error) { jsonError(res, 500, error); return; }
  // Never honor published on creation: a document must be processed first.
  res.status(201).json({ presentation: data });
});

router.patch("/admin/presentations/:id", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const body = req.body as { title?: string; description?: string | null; content_url?: string | null; cover_url?: string | null };
  if (body.content_url !== undefined && body.content_url !== null) {
    try { const parsed = new URL(body.content_url); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(); }
    catch { res.status(400).json({ error: "content_url must be a valid http(s) URL or null" }); return; }
  }
  if (body.cover_url !== undefined && body.cover_url !== null) {
    try {
      const parsed = new URL(body.cover_url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("invalid protocol");
    } catch {
      res.status(400).json({ error: "cover_url must be a valid http(s) URL or null" }); return;
    }
  }
  let preserveUploadedSource = false;
  if (body.content_url !== undefined) {
    const { data: current } = await supabaseAdmin.from("market_presentations").select("source_type,content_url").eq("id", req.params.id).maybeSingle();
    if (current?.source_type === "upload" && body.content_url !== current.content_url) { res.status(409).json({ error: "Uma apresentação processada por upload não pode ser substituída por URL legada." }); return; }
    preserveUploadedSource = current?.source_type === "upload";
  }
  const allowed = (({ title, description, content_url, cover_url }) => ({ ...(title !== undefined ? { title: String(title).trim() } : {}), ...(description !== undefined ? { description } : {}), ...(content_url !== undefined ? { content_url: content_url?.trim() || null, source_type: content_url?.trim() ? "legacy" : "legacy", processing_status: "ready" } : {}), ...(cover_url !== undefined ? { cover_url } : {}), updated_at: new Date().toISOString() }))(body);
  if (preserveUploadedSource) { delete (allowed as Record<string, unknown>).source_type; delete (allowed as Record<string, unknown>).processing_status; }
  if ("title" in allowed && !(allowed.title as string)) { res.status(400).json({ error: "title is required" }); return; }
  const { data: previous } = body.cover_url !== undefined ? await supabaseAdmin.from("market_presentations").select("cover_url").eq("id", req.params.id).maybeSingle() : { data: null };
  const { data, error } = await supabaseAdmin.from("market_presentations").update(allowed).eq("id", req.params.id).select().maybeSingle();
  if (error) { jsonError(res, 500, error); return; }
  if (!data) { res.status(404).json({ error: "Presentation not found" }); return; }
  const oldCover = projectCover(previous?.cover_url ?? null);
  if (oldCover.path && oldCover.path !== body.cover_url) await cleanupPresentationStorage("presentation-covers", [oldCover.path], `cover-patch:${req.params.id}`);
  res.json({ presentation: data });
});

// Published catalogue: only signed browser URLs are returned, never storage paths.
router.get("/presentations", async (req, res): Promise<void> => {
  const userId = await requireAuth(req, res);
  if (!userId) return;
  const { data: profile } = await supabaseAdmin.from("profiles").select("plan,is_admin,courtesy_until,stripe_subscription_status").eq("id", userId).maybeSingle();
  const caller = profile as { plan?: string; is_admin?: boolean; courtesy_until?: string | null; stripe_subscription_status?: string | null } | null;
  const courtesy = !!caller?.courtesy_until && new Date(caller.courtesy_until) > new Date();
  const manualAccess = await hasMarketModuleFeatureGrant(userId, ["mercado:apresentacoes"]);
  if (!caller?.is_admin && !courtesy && !manualAccess) {
    if (caller?.stripe_subscription_status === "past_due") { res.status(403).json({ error: "Assinatura com pagamento pendente. Regularize para acessar." }); return; }
    const { data: plan } = await supabaseAdmin.from("plans").select("features").eq("id", caller?.plan ?? "gratuito").maybeSingle();
    if (!((plan as { features?: string[] } | null)?.features ?? []).includes("mercado:apresentacoes")) {
      res.status(403).json({ error: "Plano atual não inclui acesso às apresentações de mercado." }); return;
    }
  }
  const { data, error } = await supabaseAdmin.from("market_presentations").select("id,title,description,cover_url,content_url,published,created_at,updated_at,slide_count,slides_version").eq("published", true).order("created_at", { ascending: false });
  if (error) { jsonError(res, 500, error); return; }
  const presentations = await Promise.all((data ?? []).map(async (p) => {
    const coverRef = projectCover(p.cover_url);
    const cover = coverRef.path ? await supabaseAdmin.storage.from("presentation-covers").createSignedUrl(coverRef.path, 300) : null;
    const { count } = await supabaseAdmin.from("user_unlocked_slides").select("slide_id", { count: "exact", head: true }).eq("user_id", userId).in("slide_id", (await supabaseAdmin.from("slides").select("id").eq("presentation_id", p.id)).data?.map((s) => s.id) ?? [""]);
    const unlocked = manualAccess ? p.slide_count ?? 0 : count ?? 0;
    return { ...p, cover_url: cover?.data?.signedUrl ?? coverRef.url, cover_path: coverRef.path, unlocked_slide_count: unlocked, unlocked_count: unlocked };
  }));
  res.json({ presentations });
});

router.post("/admin/presentations/:id/cover", authorizedMultipart(requirePresentationsAdmin, upload.single("cover")), async (req, res): Promise<void> => {
  if (!req.file) { res.status(400).json({ error: "cover file is required" }); return; }
  if (!isCover(req.file.buffer, req.file.mimetype)) { res.status(415).json({ error: "Capa inválida: envie JPG, PNG ou WebP." }); return; }
  const path = `${req.params.id}/cover-${randomUUID()}.${(req.file.originalname.split(".").pop() || "jpg").toLowerCase()}`;
  const { error: uploadError } = await supabaseAdmin.storage.from("presentation-covers").upload(path, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
  if (uploadError) { jsonError(res, 500, uploadError); return; }
  const { data: old } = await supabaseAdmin.from("market_presentations").select("cover_url").eq("id", req.params.id).maybeSingle();
  const { data, error } = await supabaseAdmin.from("market_presentations").update({ cover_url: path, updated_at: new Date().toISOString() }).eq("id", req.params.id).select().maybeSingle();
  if (error) { await cleanupPresentationStorage("presentation-covers", [path], `cover-update-failed:${req.params.id}`); jsonError(res, 500, error); return; }
  const oldCover = projectCover(old?.cover_url ?? null);
  if (oldCover.path) {
    await cleanupPresentationStorage("presentation-covers", [oldCover.path], `cover-replace:${req.params.id}`);
  }
  const signed = await supabaseAdmin.storage.from("presentation-covers").createSignedUrl(path, 300);
  res.json({ presentation: { ...data, cover_url: signed.data?.signedUrl ?? null, cover_path: path } });
});

router.delete("/admin/presentations/:id/cover", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const { data: current } = await supabaseAdmin.from("market_presentations").select("cover_url").eq("id", req.params.id).maybeSingle();
  const { error } = await supabaseAdmin.from("market_presentations").update({ cover_url: null, updated_at: new Date().toISOString() }).eq("id", req.params.id);
  if (error) { jsonError(res, 500, error); return; }
  const currentCover = projectCover(current?.cover_url ?? null);
  if (currentCover.path) {
    await cleanupPresentationStorage("presentation-covers", [currentCover.path], `cover-remove:${req.params.id}`);
  }
  res.json({ success: true });
});

router.post("/admin/presentations/:id/document", authorizedMultipart(requirePresentationsAdmin, upload.single("document")), async (req, res): Promise<void> => {
  if (!req.file) { res.status(400).json({ error: "document file is required" }); return; }
  const id = req.params.id;
  const name = req.file.originalname.toLowerCase();
  const ext = name.split(".").pop() ?? "";
  if (!["pdf", "ppt", "pptx"].includes(ext) || !isDocument(req.file.buffer, ext)) { res.status(415).json({ error: "Documento inválido: envie um PDF, PPT ou PPTX válido." }); return; }
  const { data: priorPresentation } = await supabaseAdmin.from("market_presentations").select("published,processing_status,processing_error").eq("id", id).maybeSingle();
  await supabaseAdmin.from("market_presentations").update({ processing_status: "processing", processing_error: null, published: false, updated_at: new Date().toISOString() }).eq("id", id);
  let paths: string[] = [];
  let documentPath: string | null = null;
  try {
    const converted = await convertToPngs(req.file.buffer, req.file.originalname);
    const prefix = `${id}/${randomUUID()}`;
    documentPath = `${prefix}/source.${name.split(".").pop()}`;
    const { error: sourceError } = await supabaseAdmin.storage.from("presentation-slides").upload(documentPath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
    if (sourceError) throw new Error(`Falha ao armazenar documento: ${sourceError.message}`);
    for (let i = 0; i < converted.files.length; i++) {
      const path = `${prefix}/${String(i + 1).padStart(4, "0")}.png`;
      const { error } = await supabaseAdmin.storage.from("presentation-slides").upload(path, converted.files[i], { contentType: "image/png", upsert: false });
      if (error) throw new Error(`Falha ao armazenar slide ${i + 1}: ${error.message}`);
      paths.push(path);
    }
    const { data: oldSlides } = await supabaseAdmin.from("slides").select("storage_path").eq("presentation_id", id);
    const { data: oldPresentation } = await supabaseAdmin.from("market_presentations").select("document_path").eq("id", id).maybeSingle();
    const { data: replacement, error } = await supabaseAdmin.rpc("replace_presentation_slides", {
      p_presentation_id: id,
      p_storage_paths: paths,
      p_document_path: documentPath,
      p_document_type: ext,
    });
    if (error) throw new Error(`Falha ao substituir slides atomicamente: ${error.message}`);
    const data = replacement;
    // Database is now committed; old objects are safe to remove. Cleanup is
    // best-effort but explicitly logged so an operator can retry it.
    const oldPaths = [...(oldSlides ?? []).map((s) => s.storage_path), ...(oldPresentation?.document_path ? [oldPresentation.document_path] : [])].filter((p) => !paths.includes(p));
    if (oldPaths.length) {
      await cleanupPresentationStorage("presentation-slides", oldPaths, `document-replace:${id}`);
    }
    res.json({ presentation: data, slide_count: paths.length });
  } catch (error) {
    if (paths.length) {
      await cleanupPresentationStorage("presentation-slides", paths, `document-failed-slides:${id}`);
    }
    if (documentPath) {
      await cleanupPresentationStorage("presentation-slides", [documentPath], `document-failed-source:${id}`);
    }
    // Restore the prior presentation state: the RPC is the only DB mutation
    // that may replace the manifest, so failed conversion cannot unpublish or
    // alter an otherwise valid legacy/upload presentation.
    if (priorPresentation) await supabaseAdmin.from("market_presentations").update({ published: priorPresentation.published, processing_status: priorPresentation.processing_status, processing_error: priorPresentation.processing_error, updated_at: new Date().toISOString() }).eq("id", id);
    jsonError(res, 422, error); return;
  }
});

async function publishPresentation(req: Request, res: Response): Promise<void> {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const published = Boolean((req.body as { published?: boolean }).published);
  const { data: p } = await supabaseAdmin.from("market_presentations").select("processing_status,source_type,content_url").eq("id", req.params.id).maybeSingle();
  if (!p) { res.status(404).json({ error: "Presentation not found" }); return; }
  const { count } = await supabaseAdmin.from("slides").select("id", { count: "exact", head: true }).eq("presentation_id", req.params.id);
  const validLegacy = p.source_type === "legacy" && !!p.content_url && p.processing_status === "ready";
  if (published && (["processing", "error"].includes(p.processing_status) || (!validLegacy && (p.processing_status !== "ready" || (count ?? 0) < 1)))) { res.status(409).json({ error: "A apresentação precisa concluir o processamento e possuir slides antes de ser publicada." }); return; }
  const { data, error } = await supabaseAdmin.from("market_presentations").update({ published, updated_at: new Date().toISOString() }).eq("id", req.params.id).select().maybeSingle();
  if (!error && data && published) await capturePublishedUpdate({
    module: "presentations", source_key: `presentation:${data.id}`, version: String(data.slides_version ?? "1"),
    title: data.title, body: data.description || "Uma apresentação foi publicada e está disponível para consulta.",
    path: "/app/mercado",
  });
  if (error) { jsonError(res, 500, error); return; }
  res.json({ presentation: data });
}
router.put("/admin/presentations/:id/publish", publishPresentation);
router.post("/admin/presentations/:id/publish", publishPresentation);

async function reorderSlides(req: Request, res: Response): Promise<void> {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const slideIds = (req.body as { slide_ids?: string[] }).slide_ids;
  if (!Array.isArray(slideIds) || !slideIds.length) { res.status(400).json({ error: "slide_ids is required" }); return; }
  const { data, error } = await supabaseAdmin.rpc("reorder_presentation_slides", {
    p_presentation_id: req.params.id,
    p_slide_ids: slideIds,
  });
  if (error) {
    const invalid = error.code === "22023" || error.message.includes("slide_ids must contain");
    res.status(invalid ? 400 : 500).json({ error: invalid ? "slide_ids must contain every slide exactly once" : "Failed to reorder slides" });
    return;
  }
  res.json({ success: true, presentation: data });
}
router.put("/admin/presentations/:id/slides/reorder", reorderSlides);
router.patch("/admin/presentations/:id/slides/reorder", reorderSlides);

router.delete("/admin/presentations/:id", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const id = req.params.id;
  const { data: slides } = await supabaseAdmin.from("slides").select("storage_path").eq("presentation_id", id);
  const { data: presentation } = await supabaseAdmin.from("market_presentations").select("cover_url,document_path").eq("id", id).maybeSingle();
  const { error } = await supabaseAdmin.from("market_presentations").delete().eq("id", id);
  if (error) { jsonError(res, 500, error); return; }
  const slidePaths = (slides ?? []).map((s) => s.storage_path);
  if (slidePaths.length || presentation?.document_path) {
    await cleanupPresentationStorage("presentation-slides", [...slidePaths, ...(presentation?.document_path ? [presentation.document_path] : [])], `presentation-delete:${id}`);
  }
  const coverRef = projectCover(presentation?.cover_url ?? null);
  if (coverRef.path) {
    await cleanupPresentationStorage("presentation-covers", [coverRef.path], `presentation-cover-delete:${id}`);
  }
  res.json({ success: true });
});

router.get("/admin/presentations/:id/slides", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  res.json({ slides: await adminSlides(req.params.id) });
});

router.delete("/admin/presentations/:presentationId/slides/:slideId", async (req, res): Promise<void> => {
  if (!(await requirePresentationsAdmin(req, res))) return;
  const result = await deletePresentationSlide(req.params.presentationId, req.params.slideId);
  if (!result.ok) { res.status(result.status ?? 500).json({ error: result.error }); return; }
  res.json({ success: true, slides: await adminSlides(req.params.presentationId) });
});

export default router;
