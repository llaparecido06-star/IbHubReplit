export const MARKET_AI_DOCUMENT_MAX_FILE_SIZE = 25 * 1024 * 1024;
export const MARKET_AI_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const allowedMimeTypes = new Set([
  "application/pdf",
  MARKET_AI_DOCX_MIME,
]);

export function validateMarketAiDocumentMetadata(name: string, contentType: string): string | null {
  const extension = name.toLowerCase().split(".").pop();
  if (!allowedMimeTypes.has(contentType)) return "Envie apenas arquivos PDF ou Word (.docx).";
  if (contentType === "application/pdf" && extension !== "pdf") return "O arquivo precisa ter extensão .pdf.";
  if (
    contentType === MARKET_AI_DOCX_MIME
    && extension !== "docx"
  ) return "O arquivo precisa ter extensão .docx.";
  return null;
}

/**
 * The signed URL upload only validates request metadata. Before extraction,
 * compare the declared type with the bytes detected by file-type so a renamed
 * ZIP or PDF cannot be passed to a document parser.
 */
export function validateMarketAiDocumentContent(
  declaredMimeType: string,
  detectedMimeType: string | undefined,
): string | null {
  if (declaredMimeType === "application/pdf" && detectedMimeType !== "application/pdf") {
    return "O conteúdo não corresponde a um arquivo PDF.";
  }
  if (declaredMimeType === MARKET_AI_DOCX_MIME && detectedMimeType !== MARKET_AI_DOCX_MIME) {
    return "O conteúdo não corresponde a um arquivo Word (.docx).";
  }
  return null;
}

export function chunkMarketAiDocumentText(
  text: string,
  chunkSize = 2_800,
  overlap = 350,
  maxTextLength = 600_000,
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const limited = normalized.slice(0, maxTextLength);
  const chunks: string[] = [];
  let start = 0;
  while (start < limited.length) {
    let end = Math.min(limited.length, start + chunkSize);
    if (end < limited.length) {
      const breakAt = Math.max(limited.lastIndexOf("\n", end), limited.lastIndexOf(". ", end));
      if (breakAt > start + chunkSize / 2) end = breakAt + 1;
    }
    const chunk = limited.slice(start, end).trim();
    if (chunk.length >= 40) chunks.push(chunk);
    if (end >= limited.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}