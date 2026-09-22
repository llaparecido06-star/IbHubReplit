import { describe, expect, it } from "vitest";
import {
  chunkMarketAiDocumentText,
  chunkMarketAiPdfPages,
  combineMarketAiDocumentChunks,
  limitMarketAiDocumentChunks,
  MARKET_AI_DOCX_MIME,
  MARKET_AI_DOCUMENT_MAX_FILE_SIZE,
  validateMarketAiDocumentContent,
  validateMarketAiDocumentMetadata,
} from "../lib/marketAiDocumentUtils.js";
import {
  addMarketAiPageMarker,
  parseMarketAiChunkMetadata,
  selectMarketAiVisualPages,
} from "../lib/marketAiVisualExtraction.js";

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

  it("preserves PDF page provenance in text chunks", () => {
    const chunks = chunkMarketAiPdfPages([
      { num: 7, text: "Conteúdo documental da página sete com informação suficiente para indexação." },
    ], addMarketAiPageMarker);

    expect(chunks).toHaveLength(1);
    expect(parseMarketAiChunkMetadata(chunks[0])).toEqual({
      content: "Conteúdo documental da página sete com informação suficiente para indexação.",
      pageNumber: 7,
      type: "text",
    });
  });

  it("prioritizes likely chart and table pages within bounded limits", () => {
    const pages = [
      { num: 1, text: "Capa institucional" },
      { num: 2, text: "Gráfico de evolução do volume 2024 35% 2025 42% Fonte: IdealBI" },
      { num: 3, text: "Introdução longa ".repeat(200) },
      { num: 41, text: "Tabela com participação 90%" },
    ];

    expect(selectMarketAiVisualPages(pages, 2)).toEqual([2, 41]);
    expect(selectMarketAiVisualPages(pages, 1)).toEqual([2]);
  });

  it("enforces aggregate character and chunk limits across a PDF", () => {
    const pages = Array.from({ length: 300 }, (_, index) => ({
      num: index + 1,
      text: "Informação extensa de mercado e comportamento do shopper. ".repeat(100),
    }));
    const chunks = chunkMarketAiPdfPages(pages, addMarketAiPageMarker, 10_000);
    const bounded = limitMarketAiDocumentChunks(
      [...chunks, ...Array.from({ length: 300 }, () => "visual ".repeat(1_000))],
      25,
      12_000,
    );

    expect(chunks.reduce((sum, chunk) => sum + parseMarketAiChunkMetadata(chunk).content.length, 0))
      .toBeLessThanOrEqual(10_000);
    expect(bounded.length).toBeLessThanOrEqual(25);
    expect(bounded.reduce((sum, chunk) => sum + chunk.length, 0)).toBeLessThanOrEqual(12_000);
  });

  it("reserves chunk slots for visual evidence", () => {
    const textChunks = Array.from({ length: 240 }, (_, index) => `text-${index}`);
    const visualChunks = ["visual-page-5", "visual-page-9"];
    const combined = combineMarketAiDocumentChunks(textChunks, visualChunks, 240, 600_000);

    expect(combined).toHaveLength(240);
    expect(combined).toContain("visual-page-5");
    expect(combined).toContain("visual-page-9");
  });
});