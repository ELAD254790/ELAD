/* Where pdf.js does its work. On the web: a real background worker, shipped as its own file. */
import type * as Pdfjs from "pdfjs-dist";

export async function setupPdfWorker(pdfjs: typeof Pdfjs): Promise<void> {
  try {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  } catch {
    /* falls back to the main thread */
  }
}
