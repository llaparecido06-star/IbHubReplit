import { describe, expect, it } from "vitest";
import {
  chunkMarketAiDocumentText,
  MARKET_AI_DOCX_MIME,
  MARKET_AI_DOCUMENT_MAX_FILE_SIZE,
  validateMarketAiDocumentContent,
  validateMarketAiDocumentMetadata,
} from "../lib/marketAiDocumentUtils.js";

describe("Ideal 360° document intake", () => {
  it("accepts only matching PDF and DOCX metadata", () => {
    expect(validateMarketAiDocumentMetadata("relatorio.pdf", "application/pdf")).toBeNull();
    expect(
      validateMarketAiDocumentMetadata(
        "relatorio.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBeNull();
    expect(validateMarketAiDocumentMetadata("relatorio.docx", "application/pdf")).toContain(".pdf");
    expect(validateMarketAiDocumentMetadata("relatorio.exe", "application/octet-stream")).toContain("PDF");
    expect(MARKET_AI_DOCUMENT_MAX_FILE_SIZE).toBe(25 * 1024 * 1024);
  });

  it("creates overlapping, non-empty chunks for semantic indexing", () => {
    const text = `${"A análise do mercado de vinhos apresenta tendências relevantes. ".repeat(80)}\nConclusão final.`;
    const chunks = chunkMarketAiDocumentText(text, 350, 50);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length >= 40)).toBe(true);
    expect(chunks[0]).toContain("análise do mercado");
    expect(chunks.at(-1)).toContain("Conclusão final");
  });

  it("accepts the DOCX MIME reported by file-type and rejects generic ZIP archives", () => {
    expect(validateMarketAiDocumentContent(MARKET_AI_DOCX_MIME, MARKET_AI_DOCX_MIME)).toBeNull();
    expect(validateMarketAiDocumentContent(MARKET_AI_DOCX_MIME, "application/zip"))
      .toContain("Word (.docx)");
  });
});