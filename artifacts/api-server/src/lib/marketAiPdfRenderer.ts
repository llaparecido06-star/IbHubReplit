import { Worker } from "node:worker_threads";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export interface MarketAiRenderedPdfPage {
  dataUrl: string;
  pageNumber: number;
  byteLength: number;
}

const PDF_RENDER_WORKER_SOURCE = `
(async () => {
  const { parentPort, workerData } = await import("node:worker_threads");
  try {
    const { PDFParse } = await import(workerData.pdfParseModuleUrl);
    const parser = new PDFParse({ data: Buffer.from(workerData.buffer) });
    try {
      const result = await parser.getScreenshot({
        partial: workerData.pages,
        desiredWidth: workerData.desiredWidth,
        imageDataUrl: true,
        imageBuffer: false,
      });
      parentPort.postMessage({
        pages: result.pages.map(page => ({
          dataUrl: page.dataUrl,
          pageNumber: page.pageNumber,
          byteLength: Buffer.byteLength(page.dataUrl, "utf8"),
        })),
      });
    } finally {
      await parser.destroy();
    }
  } catch (error) {
    parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
})();
`;

function resolvePdfParseModuleUrl(): string {
  const bases = [
    import.meta.url,
    pathToFileURL(join(process.cwd(), "package.json")).href,
    pathToFileURL(join(process.cwd(), "artifacts/api-server/package.json")).href,
  ];
  for (const base of bases) {
    try {
      return pathToFileURL(createRequire(base).resolve("pdf-parse")).href;
    } catch {
      // Try the next package root.
    }
  }
  throw new Error("O renderizador visual não encontrou a dependência pdf-parse.");
}

export async function renderMarketAiPdfPages(
  buffer: Buffer,
  pages: number[],
  desiredWidth: number,
  timeoutMs: number,
): Promise<MarketAiRenderedPdfPage[]> {
  if (pages.length === 0 || timeoutMs <= 0) return [];

  return await new Promise<MarketAiRenderedPdfPage[]>((resolve, reject) => {
    const worker = new Worker(PDF_RENDER_WORKER_SOURCE, {
      eval: true,
      workerData: {
        buffer,
        pages,
        desiredWidth,
        pdfParseModuleUrl: resolvePdfParseModuleUrl(),
      },
    });
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(() => {
      finish(() => {
        void worker.terminate();
        reject(new Error("A renderização visual do PDF excedeu o prazo permitido."));
      });
    }, timeoutMs);

    worker.once("message", (message: { pages?: MarketAiRenderedPdfPage[]; error?: string }) => {
      finish(() => {
        void worker.terminate();
        if (message.error) reject(new Error(message.error));
        else resolve(message.pages ?? []);
      });
    });
    worker.once("error", error => finish(() => reject(error)));
    worker.once("exit", code => {
      if (code !== 0) {
        finish(() => reject(new Error(`Renderizador visual do PDF encerrou com código ${code}.`)));
      }
    });
  });
}
