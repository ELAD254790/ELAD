/* The single-file (offline) build has nowhere to put a worker file, so pdf.js runs on the main thread:
   it picks up the handler from globalThis.pdfjsWorker. Slower on huge PDFs, identical results. */
import type * as Pdfjs from "pdfjs-dist";

export async function setupPdfWorker(_pdfjs: typeof Pdfjs): Promise<void> {
  void _pdfjs;
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs");
  (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker;
}
