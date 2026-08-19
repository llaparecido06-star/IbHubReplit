export const MARKET_AI_DOCUMENT_MAX_FILE_SIZE = 25 * 1024 * 1024;

const allowedMimeTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export function validateMarketAiDocumentMetadata(name: string, contentType: string): string | null {
  const extension = name.toLowerCase().split(".").pop();
  if (!allowedMimeTypes.has(contentType)) return "Envie apenas arquivos PDF ou Word (.docx).";
  if (contentType === "application/pdf" && extension !== "pdf") return "O arquivo precisa ter extensão .pdf.";
  if (
    contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    && extension !== "docx"
  ) return "O arquivo precisa ter extensão .docx.";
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