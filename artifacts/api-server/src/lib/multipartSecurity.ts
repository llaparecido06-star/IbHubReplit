import type { ErrorRequestHandler, Request, Response, RequestHandler } from "express";
import multer from "multer";

/** These endpoints accept a single file and flat scalar metadata, not nested forms. */
export function multipartLimits(fileSize: number) {
  return {
    fileSize,
    files: 1,
    fields: 16,
    parts: 17,
    fieldNameSize: 100,
    fieldSize: 64 * 1024,
    fieldNestingDepth: 0,
    fieldArrayIndexLimit: 0,
  };
}

/** Check nominal permissions before Multer allocates memory or processes fields. */
export function authorizedMultipart(
  authorize: (req: Request, res: Response) => Promise<string | null>,
  upload: RequestHandler,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const actorId = await authorize(req, res);
      if (!actorId) return;
      res.locals.multipartActorId = actorId;
      upload(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

/** Return bounded JSON errors, never reflect attacker-controlled field names. */
export const multipartErrorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof multer.MulterError) || res.headersSent) {
    next(error);
    return;
  }
  if (error.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({ error: "Arquivo excede o tamanho máximo permitido." });
    return;
  }
  res.status(400).json({ error: "INVALID_MULTIPART", code: error.code });
};
