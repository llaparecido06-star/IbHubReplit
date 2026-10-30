import { Router, type IRouter, type Request, type Response } from "express";
import { createSupabaseClient as createClient } from "../lib/supabase.js";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";
import { requireAdminPermission, resolveUserId } from "../lib/planCheck.js";
import { logger } from "../lib/logger.js";
import { capturePublishedUpdate } from "../lib/customerComms.js";
import {
  createMarketAiDocumentUpload,
  deleteMarketAiDocumentObject,
  downloadMarketAiDocument,
} from "../lib/marketAiObjectStorage.js";
import {
  chunkMarketAiDocumentText,
  chunkMarketAiPdfPages,
  combineMarketAiDocumentChunks,
  MARKET_AI_DOCUMENT_MAX_FILE_SIZE,
  validateMarketAiDocumentContent,
  validateMarketAiDocumentMetadata,
} from "../lib/marketAiDocumentUtils.js";
import { createMarketAiEmbeddings } from "../lib/marketAiEmbeddings.js";
import { renderMarketAiPdfPages } from "../lib/marketAiPdfRenderer.js";
import {
  addMarketAiPageMarker,
  analyzeMarketAiVisualPage,
  MARKET_AI_VISUAL_RENDER_WIDTH,
  selectMarketAiVisualPages,
} from "../lib/marketAiVisualExtraction.js";

const router: IRouter = Router();
const MAX_TEXT_LENGTH = 600_000;
const MAX_PDF_TEXT_CHUNK_CHARACTERS = 520_000;

const supabaseAdmin = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const requestUploadSchema = z.object({
  name: z.string().trim().min(1).max(220),
  size: z.number().int().positive().max(MARKET_AI_DOCUMENT_MAX_FILE_SIZE),
  contentType: z.string().trim(),
});

const uuidSchema = z.string().uuid();

interface ManagedDocument {
  id: string;
  original_name: string;
  mime_type: string;
  byte_size: number;
  status: "uploading" | "processing" | "ready" | "failed";
  chunk_count: number;
  error_message: string | null;
  created_at: string;
  processed_at: string | null;
  uploaded_by: string;
  object_path: string;
}

function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim().slice(0, 220) || "Documento Ideal 360°";
}

interface ExtractedMarketAiDocument {
  text: string;
  chunks: string[];
  visualPageCount: number;
}

async function extractDocumentContent(
  buffer: Buffer,
  mimeType: string,
  documentId: string,
): Promise<ExtractedMarketAiDocument> {
  if (mimeType === "application/pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText({ pageJoiner: "" });
      // Reserve part of the global corpus budget for chart/table transcriptions
      // so a text-heavy report cannot crowd every visual chunk out.
      const textChunks = chunkMarketAiPdfPages(
        result.pages,
        addMarketAiPageMarker,
        MAX_PDF_TEXT_CHUNK_CHARACTERS,
      );
      const selectedPages = selectMarketAiVisualPages(result.pages);
      const pageText = new Map(result.pages.map(page => [page.num, page.text]));
      const visualChunks: string[] = [];
      const visualDeadlineAt = Date.now() + 60_000;

      if (selectedPages.length > 0) {
        try {
          const screenshots = await renderMarketAiPdfPages(
            buffer,
            selectedPages,
            MARKET_AI_VISUAL_RENDER_WIDTH,
            Math.min(20_000, Math.max(0, visualDeadlineAt - Date.now())),
          );
          const pending = [...screenshots];
          const workers = Array.from({ length: Math.min(3, pending.length) }, async () => {
            while (pending.length > 0) {
              const screenshot = pending.shift();
              if (!screenshot) return;
              if (Date.now() >= visualDeadlineAt) return;
              try {
                const visualText = await analyzeMarketAiVisualPage({
                  pageNumber: screenshot.pageNumber,
                  dataUrl: screenshot.dataUrl,
                  byteLength: screenshot.byteLength,
                  extractedText: pageText.get(screenshot.pageNumber) ?? "",
                }, visualDeadlineAt);
                if (visualText) {
                  visualChunks.push(addMarketAiPageMarker(
                    visualText,
                    screenshot.pageNumber,
                    "visual",
                  ));
                }
              } catch (error) {
                logger.warn(
                  { error, documentId, pageNumber: screenshot.pageNumber },
                  "market-ai visual page analysis skipped",
                );
              }
            }
          });
          await Promise.all(workers);
        } catch (error) {
          logger.warn({ error, documentId }, "market-ai PDF visual rendering skipped");
        }
      }

      visualChunks.sort((a, b) => {
        const pageA = Number(a.match(/IDEAL360_PAGE:(\d+)/)?.[1] ?? 0);
        const pageB = Number(b.match(/IDEAL360_PAGE:(\d+)/)?.[1] ?? 0);
        return pageA - pageB;
      });
      const visualText = visualChunks
        .map(chunk => chunk.replace(/^\[\[IDEAL360_PAGE:(\d+);TYPE:visual\]\]\s*/, "\n\n[Página $1 — conteúdo visual]\n"))
        .join("");
      return {
        text: `${result.text.trim()}${visualText}`.trim(),
        chunks: combineMarketAiDocumentChunks(textChunks, visualChunks),
        visualPageCount: visualChunks.length,
      };
    } finally {
      await parser.destroy();
    }
  }
  const result = await mammoth.extractRawText({ buffer });
  const text = result.value.trim();
  return {
    text,
    chunks: chunkMarketAiDocumentText(text),
    visualPageCount: 0,
  };
}

async function ensureAdmin(req: Request, res: Response): Promise<string | null> {
  const userId = await resolveUserId(req, res);
  if (!userId) return null;
  return await requireAdminPermission(req, res, userId, "admin.market_ai") ? userId : null;
}

async function loadDocument(id: string): Promise<ManagedDocument | null> {
  const { data, error } = await supabaseAdmin
    .from("market_ai_knowledge_documents" as any)
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as ManagedDocument | null;
}

async function markDocument(
  id: string,
  values: Record<string, unknown>,
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("market_ai_knowledge_documents" as any)
    .update(values)
    .eq("id", id);
  if (error) throw error;
}

/**
 * Atomically reserves a document for a mutating operation. Reusing
 * "processing" as the short-lived lock state keeps this compatible with the
 * current migration and prevents an index/delete race from creating orphaned
 * chunks or deleting a replacement that is still being written.
 */
async function claimDocumentForMutation(id: string): Promise<ManagedDocument | null> {
  const { data, error } = await supabaseAdmin
    .from("market_ai_knowledge_documents" as any)
    .update({ status: "processing", error_message: null })
    .eq("id", id)
    .in("status", ["uploading", "failed", "ready"])
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as ManagedDocument | null;
}

async function reportClaimConflict(id: string, res: Response): Promise<void> {
  const existing = await loadDocument(id);
  if (!existing) {
    res.status(404).json({ error: "Documento não encontrado." });
    return;
  }
  res.status(409).json({ error: "Este documento já está sendo processado ou removido." });
}

async function removeIndexedVersion(sourceDocumentId: string): Promise<void> {
  const { data: priorDocs, error: docsError } = await supabaseAdmin
    .from("knowledge_docs" as any)
    .select("id")
    .eq("source_document_id", sourceDocumentId);
  if (docsError) throw docsError;
  const ids = ((priorDocs ?? []) as Array<{ id: string }>).map((doc) => doc.id);
  if (ids.length > 0) {
    const { error: chunksError } = await supabaseAdmin
      .from("knowledge_chunks" as any)
      .delete()
      .in("doc_id", ids);
    if (chunksError) throw chunksError;
  }
  const { error: deleteDocsError } = await supabaseAdmin
    .from("knowledge_docs" as any)
    .delete()
    .eq("source_document_id", sourceDocumentId);
  if (deleteDocsError) throw deleteDocsError;
}

async function indexDocument(document: ManagedDocument): Promise<number> {
  const buffer = await downloadMarketAiDocument(document.object_path);
  if (!buffer.length || buffer.length > MARKET_AI_DOCUMENT_MAX_FILE_SIZE) throw new Error("O arquivo armazenado é inválido ou excede 25 MB.");

  const actualType = await fileTypeFromBuffer(buffer);
  const contentError = validateMarketAiDocumentContent(document.mime_type, actualType?.mime);
  if (contentError) throw new Error(contentError);

  const extracted = await extractDocumentContent(buffer, document.mime_type, document.id);
  const text = extracted.text.trim();
  const chunks = extracted.chunks;
  if (!text || chunks.length === 0) {
    throw new Error("Não foi possível encontrar texto, tabelas ou gráficos suficientes no arquivo.");
  }

  const vectors: number[][] = [];
  for (let start = 0; start < chunks.length; start += 50) {
    const batch = chunks.slice(start, start + 50);
    vectors.push(...await createMarketAiEmbeddings(batch));
  }

  // Keep the prior indexed version serving until all extraction and embeddings
  // are ready. The replacement itself is then limited to short database writes.
  const { data: knowledgeDoc, error: docError } = await supabaseAdmin
    .from("knowledge_docs" as any)
    .insert({
      name: titleFromFileName(document.original_name),
      content_text: text.slice(0, MAX_TEXT_LENGTH),
      source_document_id: document.id,
    })
    .select("id")
    .single();
  if (docError || !knowledgeDoc?.id) throw new Error(docError?.message ?? "Não foi possível registrar o documento indexado.");

  const { error: chunksError } = await supabaseAdmin
    .from("knowledge_chunks" as any)
    .insert(chunks.map((content, index) => ({
      doc_id: knowledgeDoc.id,
      content,
      embedding: vectors[index],
      chunk_index: index,
    })));
  if (chunksError) {
    await supabaseAdmin.from("knowledge_docs" as any).delete().eq("id", knowledgeDoc.id);
    throw new Error(chunksError.message);
  }

  logger.info({
    documentId: document.id,
    chunkCount: chunks.length,
    visualPageCount: extracted.visualPageCount,
  }, "market-ai document indexed");

  try {
    // This removes the earlier version after the replacement is completely
    // present, avoiding an empty knowledge base on an extraction failure.
    const { data: priorDocs, error: priorDocsError } = await supabaseAdmin
      .from("knowledge_docs" as any)
      .select("id")
      .eq("source_document_id", document.id)
      .neq("id", knowledgeDoc.id);
    if (priorDocsError) throw priorDocsError;
    const ids = ((priorDocs ?? []) as Array<{ id: string }>).map((doc) => doc.id);
    if (ids.length > 0) {
      const { error: oldChunksError } = await supabaseAdmin
        .from("knowledge_chunks" as any)
        .delete()
        .in("doc_id", ids);
      if (oldChunksError) throw oldChunksError;
      const { error: oldDocsError } = await supabaseAdmin
        .from("knowledge_docs" as any)
        .delete()
        .in("id", ids);
      if (oldDocsError) throw oldDocsError;
    }
  } catch (cleanupError) {
    logger.warn({ cleanupError, documentId: document.id }, "market-ai document previous version cleanup failed");
  }

  return chunks.length;
}

router.get("/admin/market-ai/documents", async (req: Request, res: Response): Promise<void> => {
  const adminId = await ensureAdmin(req, res);
  if (!adminId) return;
  try {
    const { data, error } = await supabaseAdmin
      .from("market_ai_knowledge_documents" as any)
      .select("id, original_name, mime_type, byte_size, status, chunk_count, error_message, created_at, processed_at, uploaded_by")
      .order("created_at", { ascending: false });
    if (error) throw error;
    res.json({ documents: data ?? [] });
  } catch (error) {
    logger.error({ error, adminId }, "market-ai documents list failed");
    res.status(503).json({ error: "A base de documentos ainda não está pronta. Aplique a migration v157." });
  }
});

router.post("/admin/market-ai/documents/upload-request", async (req: Request, res: Response): Promise<void> => {
  const adminId = await ensureAdmin(req, res);
  if (!adminId) return;
  const parsed = requestUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados do arquivo inválidos." });
    return;
  }
  const metadataError = validateMarketAiDocumentMetadata(parsed.data.name, parsed.data.contentType);
  if (metadataError) {
    res.status(415).json({ error: metadataError });
    return;
  }
  try {
    const { objectPath, uploadUrl } = await createMarketAiDocumentUpload();
    const { data, error } = await supabaseAdmin
      .from("market_ai_knowledge_documents" as any)
      .insert({
        original_name: parsed.data.name,
        mime_type: parsed.data.contentType,
        byte_size: parsed.data.size,
        object_path: objectPath,
        uploaded_by: adminId,
        status: "uploading",
      })
      .select("id, original_name, mime_type, byte_size, status, chunk_count, error_message, created_at, processed_at, uploaded_by")
      .single();
    if (error) throw error;
    res.status(201).json({ document: data, upload_url: uploadUrl });
  } catch (error) {
    logger.error({ error, adminId }, "market-ai document upload request failed");
    res.status(503).json({ error: "Não foi possível preparar o upload. Confirme a migration v157 e tente novamente." });
  }
});

router.post("/admin/market-ai/documents/:id/process", async (req: Request, res: Response): Promise<void> => {
  const adminId = await ensureAdmin(req, res);
  if (!adminId) return;
  const documentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!uuidSchema.safeParse(documentId).success) {
    res.status(400).json({ error: "Documento inválido." });
    return;
  }
  try {
    const document = await claimDocumentForMutation(documentId);
    if (!document) {
      await reportClaimConflict(documentId, res);
      return;
    }
    const chunkCount = await indexDocument(document);
    await markDocument(document.id, {
      status: "ready",
      chunk_count: chunkCount,
      processed_at: new Date().toISOString(),
      error_message: null,
    });
    await capturePublishedUpdate({
      module: "ai", source_key: `ai-document:${document.id}`, version: "1",
      title: "Nova atualização na IA de Mercado", body: "Um novo documento está disponível na base de conhecimento da IA de Mercado.",
      path: "/app/mercado-ia",
    });
    res.json({ ok: true, chunk_count: chunkCount });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro desconhecido";
    logger.error({ error, documentId: req.params.id, adminId }, "market-ai document process failed");
    try {
      await markDocument(documentId, { status: "failed", error_message: message.slice(0, 500) });
    } catch (markError) {
      logger.error({ markError, documentId: req.params.id }, "market-ai document failure status update failed");
    }
    res.status(422).json({ error: "Não foi possível processar o documento.", detail: message });
  }
});

router.delete("/admin/market-ai/documents/:id", async (req: Request, res: Response): Promise<void> => {
  const adminId = await ensureAdmin(req, res);
  if (!adminId) return;
  const documentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!uuidSchema.safeParse(documentId).success) {
    res.status(400).json({ error: "Documento inválido." });
    return;
  }
  try {
    const document = await claimDocumentForMutation(documentId);
    if (!document) {
      await reportClaimConflict(documentId, res);
      return;
    }
    await removeIndexedVersion(document.id);
    await deleteMarketAiDocumentObject(document.object_path);
    const { data: deletedRows, error: deleteRowError } = await supabaseAdmin
      .from("market_ai_knowledge_documents" as any)
      .delete()
      .eq("id", document.id)
      .select("id");
    if (deleteRowError || !deletedRows?.some((row: { id: string }) => row.id === document.id)) {
      throw new Error(deleteRowError?.message ?? "O registro do documento não foi removido.");
    }
    res.json({ ok: true });
  } catch (error) {
    logger.error({ error, documentId: req.params.id, adminId }, "market-ai document delete failed");
    try {
      await markDocument(documentId, {
        status: "failed",
        error_message: "A remoção não foi concluída. Tente novamente.",
      });
    } catch (markError) {
      logger.error({ markError, documentId }, "market-ai document delete failure status update failed");
    }
    res.status(500).json({ error: "Não foi possível remover o documento." });
  }
});

export default router;