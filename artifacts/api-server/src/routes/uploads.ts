import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import { resolveUserId, requirePlanFeature } from "../lib/planCheck.js";
import multer from "multer";
import { multipartLimits } from "../lib/multipartSecurity.js";
import { logger } from "../lib/logger.js";
import { fileTypeFromBuffer } from "file-type";
import {
  createValidatedUploadStream,
  removeSupabaseStorageObject,
  uploadReadableStreamToSupabase,
} from "../lib/storageStream.js";

const router: IRouter = Router();

const supabaseUrl          = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey   = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
}, "upload");

const BUCKET = "chat-attachments";
let bucketReady = false;

const ALLOWED_MIME_TYPES = [
  "image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp", "image/heic", "image/heif",
  "video/mp4", "video/quicktime", "video/webm", "video/avi", "video/mov", "video/mpeg",
  "audio/m4a", "audio/mp4", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/wav", "audio/webm", "audio/aac", "audio/x-m4a",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
];

/**
 * Reject the generic "application/octet-stream" mime type. It used to be on
 * the allowlist as a fallback, but in practice it lets clients sneak any
 * binary (apk, exe, dmg…) past the filter. The chat client now refuses to
 * send octet-stream and infers a real mime type before uploading.
 */
function rejectGenericMime(res: Response, mime: string): boolean {
  if (mime.toLowerCase() === "application/octet-stream") {
    res.status(415).json({
      error: "Tipo de arquivo desconhecido. Selecione um documento, imagem ou mídia válida.",
    });
    return true;
  }
  return false;
}

/**
 * Validates the actual bytes of an uploaded file against the caller-supplied
 * MIME type. This prevents callers from uploading arbitrary content while
 * labelling it as an allowed type (e.g., an EXE disguised as a PDF).
 *
 * Strategy:
 *  1. Detect the real type from the first bytes of the buffer via `file-type`.
 *  2. If `file-type` identifies a type, the detected top-level category must
 *     match the claimed top-level category (image, video, audio, application).
 *  3. Independently, a small denylist of dangerous magic-byte signatures is
 *     checked and always rejected, regardless of claimed MIME.
 *
 * Returns an error string if the file should be rejected, or null if it passes.
 */
async function validateFileContent(
  buf: Buffer,
  claimedMime: string,
): Promise<string | null> {
  // --- Denylist: always-dangerous signatures --------------------------------
  // Windows PE executables (EXE, DLL, SCR …)
  if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) {
    return "Executáveis não são permitidos.";
  }
  // ELF (Linux/Android executables)
  if (
    buf.length >= 4 &&
    buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46
  ) {
    return "Executáveis não são permitidos.";
  }
  // Mach-O executables (macOS/iOS, all endianness variants)
  if (buf.length >= 4) {
    const sig = (buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3];
    if (
      sig === 0xcafebabe || // Java class / Mach-O fat binary
      sig === 0xfeedface || sig === 0xcefaedfe || // Mach-O 32-bit
      sig === 0xfeedfacf || sig === 0xcffaedfe    // Mach-O 64-bit
    ) {
      return "Executáveis não são permitidos.";
    }
  }
  // Unix shebang (#!) — shell scripts
  if (buf.length >= 2 && buf[0] === 0x23 && buf[1] === 0x21) {
    return "Scripts não são permitidos.";
  }

  // --- Category match: detected type must align with claimed type -----------
  // Only checked when file-type can identify the content. Unknown/undetectable
  // types (plain text, CSV, some audio codecs) are passed through to rely on
  // the MIME allowlist + Supabase bucket MIME restrictions.
  const detected = await fileTypeFromBuffer(buf);
  if (detected) {
    const claimedCategory = claimedMime.split("/")[0];
    const detectedCategory = detected.mime.split("/")[0];

    // Office Open XML documents are ZIP-based and detected as "application/zip"
    // by file-type; allow them when the claimed MIME is an office type.
    const isOfficeXml =
      claimedMime.startsWith("application/vnd.openxmlformats") &&
      detected.mime === "application/zip";

    // HEIC/HEIF images are detected by file-type as image but with a different
    // MIME sub-type; allow claimed image/heic or image/heif when detected image.
    const isHeic =
      (claimedMime === "image/heic" || claimedMime === "image/heif") &&
      detectedCategory === "image";

    if (!isOfficeXml && !isHeic && claimedCategory !== detectedCategory) {
      return `Conteúdo do arquivo não corresponde ao tipo declarado (${claimedMime}).`;
    }
  }

  return null;
}

// Signed URL TTL for chat attachments. Long enough to cover typical chat
// history viewing windows without granting permanent public access.
const SIGNED_URL_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

async function ensureBucket() {
  if (bucketReady) return;
  const { data: buckets } = await supabaseAdmin.storage.listBuckets();
  const exists = (buckets ?? []).some((b: any) => b.id === BUCKET);

  const bucketConfig = {
    // Private bucket — files are served only via signed URLs so the platform
    // cannot be used as a permanent public CDN for arbitrary content.
    public: false,
    // 75 MB — must match the multer limit on /uploads/chat-form and the
    // MAX_CHAT_FILE_SIZE constant the mobile client checks against. If the
    // bucket cap is lower than multer, files between the two values pass the
    // client + multer checks and then fail at storage upload.
    fileSizeLimit: 75 * 1024 * 1024,
    allowedMimeTypes: ALLOWED_MIME_TYPES,
  };

  if (!exists) {
    await supabaseAdmin.storage.createBucket(BUCKET, bucketConfig);
  } else {
    // Always update to ensure public=false and MIME restrictions are applied.
    await supabaseAdmin.storage.updateBucket(BUCKET, bucketConfig);
  }
  bucketReady = true;
}

/**
 * Generate a signed URL for a private bucket object. Falls back to an error
 * if signing fails so the upload response accurately reflects the state.
 */
async function createSignedUrlOrThrow(bucket: string, path: string, expiresIn: number): Promise<string> {
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) {
    throw new Error(`Failed to create signed URL: ${error?.message ?? "unknown"}`);
  }
  return data.signedUrl;
}

// Ensure bucket exists and is configured at startup
ensureBucket().catch(err => logger.warn({ err }, "ensureBucket failed"));

/**
 * POST /api/uploads/chat
 * Body: { fileBase64: string, fileName: string, mimeType: string, userId: string }
 * Returns: { url: string }
 *
 * Note: requireBearerToken is mounted at the app level for /api/uploads/* so
 * authentication has already been verified before this handler runs.
 */
router.post("/uploads/chat", async (req: Request, res: Response): Promise<void> => {
  try {
    // Authenticate uploader via Bearer token; never trust a userId from the body.
    const userId = await resolveUserId(req, res);
    if (!userId) return;

    const { fileBase64, fileName, mimeType } = req.body as {
      fileBase64: string;
      fileName: string;
      mimeType: string;
    };

    if (!fileBase64 || !fileName) {
      res.status(400).json({ error: "fileBase64 and fileName are required" });
      return;
    }

    if (mimeType && rejectGenericMime(res, mimeType)) return;
    if (mimeType && !ALLOWED_MIME_TYPES.includes(mimeType.toLowerCase() as any)) {
      res.status(415).json({ error: `Tipo de arquivo não suportado: ${mimeType}` });
      return;
    }

    // Decode base64 to Buffer
    const buffer = Buffer.from(fileBase64, "base64");

    // Validate actual file content against claimed MIME type
    const contentError = await validateFileContent(buffer, mimeType || "application/pdf");
    if (contentError) {
      res.status(415).json({ error: contentError });
      return;
    }

    await ensureBucket();

    const ext    = fileName.split(".").pop() ?? "bin";
    const path   = `chat/${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, buffer, { contentType: mimeType || "application/pdf", upsert: false });

    if (error) {
      req.log.error({ supabaseError: error.message }, "uploads/chat: storage upload failed");
      res.status(500).json({ error: error.message });
      return;
    }

    const signedUrl = await createSignedUrlOrThrow(BUCKET, path, SIGNED_URL_TTL_SECONDS);
    res.json({ url: signedUrl });
  } catch (err) {
    req.log.error({ err }, "uploads/chat: unexpected error");
    res.status(500).json({ error: "Upload failed" });
  }
});

/**
 * POST /api/uploads/chat-form  (multipart/form-data)
 * FormData fields: file (binary), userId (string), mimeType (string)
 * Returns: { url: string }
 * Used by mobile clients — avoids base64 encoding of large audio/video files.
 *
 * Note: requireBearerToken is mounted at the app level for /api/uploads/* so
 * authentication has already been verified before multer buffers the body.
 */
type StreamingFile = Express.Multer.File & {
  bucket: string;
  objectPath: string;
};

function uploadTarget(kind: "chat" | "post-video" | "story-video", userId: string, mime: string) {
  if (rejectMimeWithoutResponse(mime, kind)) {
    const error = new Error(`Tipo de arquivo não suportado: ${mime || "desconhecido"}`);
    Object.assign(error, { statusCode: 415 });
    throw error;
  }
  const ext = (mime.split("/")[1] ?? (kind === "chat" ? "bin" : "mp4"))
    .replace("jpeg", "jpg")
    .replace("quicktime", "mov")
    .replace("x-m4a", "m4a");
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
  if (kind === "chat") return { bucket: BUCKET, objectPath: `chat/${userId}/${suffix}` };
  if (kind === "post-video") return { bucket: "post-videos", objectPath: `${userId}/${suffix}` };
  return { bucket: "stories", objectPath: `${userId}/video_${suffix}` };
}

function rejectMimeWithoutResponse(mime: string, kind: "chat" | "post-video" | "story-video") {
  if (!mime || mime === "application/octet-stream") return true;
  return kind === "chat" ? !ALLOWED_MIME_TYPES.includes(mime as any) : !mime.startsWith("video/");
}

function streamingStorage(kind: "chat" | "post-video" | "story-video"): multer.StorageEngine {
  return {
    _handleFile(req, file, callback) {
      const userId = req.res?.locals.authUserId as string | undefined;
      if (!userId) return callback(Object.assign(new Error("Verified upload user is missing"), { statusCode: 401 }));
      const mime = file.mimetype.toLowerCase();
      let target: { bucket: string; objectPath: string };
      try {
        target = uploadTarget(kind, userId, mime);
      } catch (error) {
        return callback(error as Error);
      }
      let size = 0;
      const disconnect = new AbortController();
      const abort = () => disconnect.abort(new Error("Upload client disconnected"));
      req.once("aborted", abort);
      req.res?.once("close", abort);
      void Promise.all([
        kind === "chat" ? ensureBucket() : Promise.resolve(),
        createValidatedUploadStream(
          file.stream,
          (signature) => validateFileContent(signature, mime),
          (count) => { size += count; },
        ),
      ]).then(([, body]) => uploadReadableStreamToSupabase(
          target.bucket,
          target.objectPath,
          body,
          mime,
          AbortSignal.any([disconnect.signal, AbortSignal.timeout(90 * 60 * 1000)]),
        )).then(async () => {
        if (size === 0) {
          await removeSupabaseStorageObject(target.bucket, target.objectPath).catch(() => undefined);
          callback(Object.assign(new Error("Empty upload"), { statusCode: 400 }));
          return;
        }
        callback(null, { ...target, size });
      }).catch(async (error) => {
        await removeSupabaseStorageObject(target.bucket, target.objectPath).catch(() => undefined);
        callback(error as Error);
      }).finally(() => {
        req.off("aborted", abort);
        req.res?.off("close", abort);
      });
    },
    _removeFile(_req, file: StreamingFile, callback) {
      void removeSupabaseStorageObject(file.bucket, file.objectPath)
        .then(() => callback(null))
        .catch(callback);
    },
  };
}

const chatUpload = multer({
  storage: streamingStorage("chat"),
  limits: multipartLimits(75 * 1024 * 1024),
});

router.post(
  "/uploads/chat-form",
  chatUpload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    let file: StreamingFile | undefined;
    let keepObject = false;
    try {
      file = req.file as StreamingFile | undefined;
      if (!file) {
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      await ensureBucket();
      const signedUrl = await createSignedUrlOrThrow(file.bucket, file.objectPath, SIGNED_URL_TTL_SECONDS);
      keepObject = true;
      res.json({ url: signedUrl });
    } catch (err) {
      req.log.error({ err }, "uploads/chat-form: unexpected error");
      res.status(500).json({ error: "Upload failed" });
    } finally {
      if (file && !keepObject) {
        await removeSupabaseStorageObject(file.bucket, file.objectPath).catch((err) => {
          req.log.warn({ err }, "uploads/chat-form: failed to compensate storage object");
        });
      }
    }
  }
);

/**
 * POST /api/uploads/post-image
 * Body: { fileBase64: string, fileName?: string, mimeType?: string }
 * Returns: { url: string }
 *
 * The authenticated API owns the Storage write so mobile uploads do not depend
 * on a client-side Storage session or RLS policy being ready at publish time.
 */
router.post("/uploads/post-image", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = await resolveUserId(req, res);
    if (!userId) return;

    const { fileBase64, fileName, mimeType } = req.body as {
      fileBase64?: string;
      fileName?: string;
      mimeType?: string;
    };
    if (!fileBase64) {
      res.status(400).json({ error: "fileBase64 is required" });
      return;
    }

    const candidateMime = (mimeType || "image/jpeg").toLowerCase();
    if (!candidateMime.startsWith("image/")) {
      res.status(415).json({ error: "Apenas imagens são permitidas." });
      return;
    }

    const buffer = Buffer.from(fileBase64, "base64");
    if (buffer.length === 0) {
      res.status(400).json({ error: "Imagem vazia." });
      return;
    }
    if (buffer.length > 5 * 1024 * 1024) {
      res.status(413).json({ error: "A imagem deve ter no máximo 5 MB." });
      return;
    }

    const contentError = await validateFileContent(buffer, candidateMime);
    if (contentError) {
      res.status(415).json({ error: contentError });
      return;
    }

    const sourceExt = fileName?.split(".").pop()?.toLowerCase();
    const ext = sourceExt && ["jpg", "jpeg", "png", "webp", "gif"].includes(sourceExt)
      ? sourceExt
      : "jpg";
    const path = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabaseAdmin.storage
      .from("post-images")
      .upload(path, buffer, { contentType: candidateMime, upsert: false });

    if (error) {
      req.log.error({ supabaseError: error.message }, "uploads/post-image: storage upload failed");
      res.status(500).json({ error: error.message });
      return;
    }

    const { data } = supabaseAdmin.storage.from("post-images").getPublicUrl(path);
    res.json({ url: data.publicUrl });
  } catch (err) {
    req.log.error({ err }, "uploads/post-image: unexpected error");
    res.status(500).json({ error: "Upload failed" });
  }
});

/**
 * POST /api/uploads/story-image
 * Authenticated upload for Story/Momento images.
 */
router.post("/uploads/story-image", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = await resolveUserId(req, res);
    if (!userId) return;

    const { fileBase64, fileName, mimeType } = req.body as {
      fileBase64?: string;
      fileName?: string;
      mimeType?: string;
    };
    if (!fileBase64) {
      res.status(400).json({ error: "fileBase64 is required" });
      return;
    }

    const candidateMime = (mimeType || "image/jpeg").toLowerCase();
    if (!candidateMime.startsWith("image/")) {
      res.status(415).json({ error: "Apenas imagens são permitidas." });
      return;
    }

    const buffer = Buffer.from(fileBase64, "base64");
    if (buffer.length === 0) {
      res.status(400).json({ error: "Imagem vazia." });
      return;
    }
    if (buffer.length > 10 * 1024 * 1024) {
      res.status(413).json({ error: "A imagem deve ter no máximo 10 MB." });
      return;
    }

    const contentError = await validateFileContent(buffer, candidateMime);
    if (contentError) {
      res.status(415).json({ error: contentError });
      return;
    }

    const sourceExt = fileName?.split(".").pop()?.toLowerCase();
    const ext = sourceExt && ["jpg", "jpeg", "png", "webp", "gif"].includes(sourceExt)
      ? sourceExt
      : "jpg";
    const path = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabaseAdmin.storage
      .from("stories")
      .upload(path, buffer, { contentType: candidateMime, upsert: false });

    if (error) {
      req.log.error({ supabaseError: error.message }, "uploads/story-image: storage upload failed");
      res.status(500).json({ error: error.message });
      return;
    }

    const { data } = supabaseAdmin.storage.from("stories").getPublicUrl(path);
    res.json({ url: data.publicUrl });
  } catch (err) {
    req.log.error({ err }, "uploads/story-image: unexpected error");
    res.status(500).json({ error: "Upload failed" });
  }
});

/**
 * POST /api/uploads/post-video  (multipart/form-data)
 * FormData fields: file (binary), userId (string), mimeType (string)
 * Returns: { url: string }
 * Used by mobile clients — React Native streams the file natively via FormData,
 * avoiding loading the full video into the JS heap (prevents OOM on Android).
 *
 * Note: requireBearerToken is mounted at the app level for /api/uploads/* so
 * authentication has already been verified before multer buffers the body.
 */
const postVideoUpload = multer({
  storage: streamingStorage("post-video"),
  limits: multipartLimits(2 * 1024 * 1024 * 1024), // 2 GB (suporta vídeos de até 1h)
});

router.post(
  "/uploads/post-video",
  // Extend socket timeout to 90 min before multer starts reading the body.
  // Without this, Node's default socket timeout can abort large video uploads.
  (req: Request, _res: Response, next: NextFunction) => {
    req.socket.setTimeout(90 * 60 * 1000);
    next();
  },
  postVideoUpload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    let file: StreamingFile | undefined;
    let keepObject = false;
    try {
      file = req.file as StreamingFile | undefined;
      if (!file) {
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      const { data } = supabaseAdmin.storage.from(file.bucket).getPublicUrl(file.objectPath);
      keepObject = true;
      res.json({ url: data.publicUrl });
    } catch (err) {
      req.log.error({ err }, "uploads/post-video: unexpected error");
      res.status(500).json({ error: "Upload failed" });
    } finally {
      if (file && !keepObject) {
        await removeSupabaseStorageObject(file.bucket, file.objectPath).catch((err) => {
          req.log.warn({ err }, "uploads/post-video: failed to compensate storage object");
        });
      }
    }
  }
);

router.post(
  "/uploads/story-video",
  (req: Request, _res: Response, next: NextFunction) => {
    req.socket.setTimeout(90 * 60 * 1000);
    next();
  },
  postVideoUpload.single("file"),
  async (req: Request, res: Response): Promise<void> => {
    let file: StreamingFile | undefined;
    let keepObject = false;
    try {
      file = req.file as StreamingFile | undefined;
      if (!file) {
        res.status(400).json({ error: "No file uploaded" });
        return;
      }

      const { data } = supabaseAdmin.storage.from(file.bucket).getPublicUrl(file.objectPath);
      keepObject = true;
      res.json({ url: data.publicUrl });
    } catch (err) {
      req.log.error({ err }, "uploads/story-video: unexpected error");
      res.status(500).json({ error: "Upload failed" });
    } finally {
      if (file && !keepObject) {
        await removeSupabaseStorageObject(file.bucket, file.objectPath).catch((err) => {
          req.log.warn({ err }, "uploads/story-video: failed to compensate storage object");
        });
      }
    }
  },
);

/**
 * POST /api/uploads/portfolio
 * Body: { fileBase64: string, fileName: string, mimeType: string, userId: string }
 * Returns: { url: string }
 *
 * Note: requireBearerToken is mounted at the app level for /api/uploads/* so
 * authentication has already been verified before this handler runs.
 */
router.post("/uploads/portfolio", async (req: Request, res: Response): Promise<void> => {
  try {
    const authUserId = await resolveUserId(req, res);
    if (!authUserId) return;

    const { fileBase64, fileName, mimeType } = req.body as {
      fileBase64: string;
      fileName: string;
      mimeType: string;
      userId?: string;
    };

    if (!fileBase64 || !fileName) {
      res.status(400).json({ error: "fileBase64 and fileName are required" });
      return;
    }

    const userId = authUserId;

    // Gate portfolio/certification uploads behind the plan feature
    const allowed = await requirePlanFeature(req, res, userId, "Upload Certificados");
    if (!allowed) return;

    const PORTFOLIO_BUCKET = "chat-attachments";
    const buffer = Buffer.from(fileBase64, "base64");

    // Validate actual file content against claimed MIME type
    const contentError = await validateFileContent(buffer, mimeType || "image/jpeg");
    if (contentError) {
      res.status(415).json({ error: contentError });
      return;
    }

    const ext    = fileName.split(".").pop() ?? "jpg";
    const path   = `portfolio/${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

    const { error } = await supabaseAdmin.storage
      .from(PORTFOLIO_BUCKET)
      .upload(path, buffer, { contentType: mimeType || "image/jpeg", upsert: false });

    if (error) {
      req.log.error({ supabaseError: error.message }, "uploads/portfolio: storage upload failed");
      res.status(500).json({ error: error.message });
      return;
    }

    const signedUrl = await createSignedUrlOrThrow(PORTFOLIO_BUCKET, path, SIGNED_URL_TTL_SECONDS);
    res.json({ url: signedUrl });
  } catch (err) {
    req.log.error({ err }, "uploads/portfolio: unexpected error");
    res.status(500).json({ error: "Upload failed" });
  }
});

/**
 * POST /api/uploads/article-cover
 * Body: { fileBase64: string, fileName: string, mimeType: string }
 * Returns: { url: string } — public URL in the article-covers bucket.
 * Auth is enforced by the app-level /api gate + resolveUserId.
 */
router.post("/uploads/article-cover", async (req: Request, res: Response): Promise<void> => {
  try {
    const authUserId = await resolveUserId(req, res);
    if (!authUserId) return;

    const { fileBase64, fileName, mimeType } = req.body as {
      fileBase64: string;
      fileName: string;
      mimeType: string;
    };

    if (!fileBase64 || !fileName) {
      res.status(400).json({ error: "fileBase64 and fileName are required" });
      return;
    }

    const mime = mimeType || "image/jpeg";
    if (!mime.startsWith("image/")) {
      res.status(415).json({ error: "Apenas imagens são permitidas para a capa." });
      return;
    }

    // Strip the data-URL prefix ("data:image/jpeg;base64,") if present — FileReader.readAsDataURL
    // returns the full data URL; passing it raw to Buffer.from corrupts the binary header.
    const rawBase64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
    const buffer = Buffer.from(rawBase64, "base64");
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(413).json({ error: "A imagem de capa deve ter no máximo 8 MB." });
      return;
    }

    const contentError = await validateFileContent(buffer, mime);
    if (contentError) {
      res.status(415).json({ error: contentError });
      return;
    }

    const COVER_BUCKET = "article-covers";
    const ext  = fileName.split(".").pop() ?? "jpg";
    const path = `${authUserId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

    const { error } = await supabaseAdmin.storage
      .from(COVER_BUCKET)
      .upload(path, buffer, { contentType: mime, upsert: false });

    if (error) {
      req.log.error({ supabaseError: error.message }, "uploads/article-cover: storage upload failed");
      res.status(500).json({ error: error.message });
      return;
    }

    const { data } = supabaseAdmin.storage.from(COVER_BUCKET).getPublicUrl(path);
    res.json({ url: data.publicUrl });
  } catch (err) {
    req.log.error({ err }, "uploads/article-cover: unexpected error");
    res.status(500).json({ error: "Upload failed" });
  }
});

export default router;
