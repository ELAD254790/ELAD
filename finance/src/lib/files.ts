/* Turning statement files (PDF, Excel, CSV) into what Claude reads: page images and plain text.
 * Libraries load only when such a file is dropped. */

export interface PreparedFile {
  name: string;
  kind: "image" | "pdf" | "sheet";
  images: Blob[]; // page renders for PDFs, the file itself for images
  text?: string; // sheet as CSV, or text found in a PDF
  rows?: number;
  pages?: number;
}

export const ACCEPT = "image/*,application/pdf,.pdf,.xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function fileKind(f: File): PreparedFile["kind"] | null {
  const n = f.name.toLowerCase();
  if (f.type.startsWith("image/")) return "image";
  if (f.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (/\.(xlsx|xls|csv)$/.test(n) || f.type.includes("spreadsheet") || f.type.includes("excel") || f.type === "text/csv") return "sheet";
  return null;
}

// ------------------------------------------------------------------ PDF

let pdfjsReady: Promise<typeof import("pdfjs-dist")> | null = null;
function loadPdfjs() {
  pdfjsReady ??= import("pdfjs-dist").then((pdfjs) => {
    try {
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    } catch {
      /* falls back to the main thread */
    }
    return pdfjs;
  });
  return pdfjsReady;
}

function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/png"));
}

export async function preparePdf(file: File, maxPages = 12, onProgress?: (p: string) => void): Promise<PreparedFile> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages = Math.min(doc.numPages, maxPages);
  const images: Blob[] = [];
  const texts: string[] = [];
  for (let i = 1; i <= pages; i++) {
    onProgress?.(`מעבד עמוד ${i} מתוך ${pages}`);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2.2, 1500 / Math.max(base.width, base.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    images.push(await canvasToBlob(canvas));
    try {
      const tc = await page.getTextContent();
      // group text items into lines by their y position
      const lines = new Map<number, { x: number; s: string }[]>();
      for (const it of tc.items as { str: string; transform: number[] }[]) {
        if (!it.str?.trim()) continue;
        const y = Math.round(it.transform[5] / 3);
        if (!lines.has(y)) lines.set(y, []);
        lines.get(y)!.push({ x: it.transform[4], s: it.str });
      }
      const text = [...lines.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, parts]) => parts.sort((a, b) => b.x - a.x).map((p) => p.s.trim()).join("  "))
        .join("\n");
      if (text.trim()) texts.push(`--- עמוד ${i} ---\n${text}`);
    } catch {
      /* text is only a hint */
    }
  }
  return { name: file.name, kind: "pdf", images, text: texts.join("\n").slice(0, 60000) || undefined, pages: doc.numPages };
}

// ------------------------------------------------------------------ Excel / CSV

function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    // Israeli bank exports are often Windows-1255
    return new TextDecoder("windows-1255").decode(buf);
  }
}

export async function prepareSheet(file: File): Promise<PreparedFile> {
  const buf = await file.arrayBuffer();
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = decodeText(buf).replace(/\r\n?/g, "\n");
    const rows = text.split("\n").filter((l) => l.trim()).length;
    return { name: file.name, kind: "sheet", images: [], text, rows };
  }
  const XLSX = await import("xlsx");
  try {
    const cp = await import("xlsx/dist/cpexcel.full.mjs");
    XLSX.set_cptable(cp);
  } catch {
    /* code pages only matter for old .xls */
  }
  const wb = XLSX.read(new Uint8Array(buf), { type: "array", cellDates: true, dateNF: "dd/mm/yyyy" });
  const parts: string[] = [];
  let rows = 0;
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false, rawNumbers: true, dateNF: "dd/mm/yyyy" });
    const lines = csv.split("\n").filter((l) => l.replace(/,/g, "").trim());
    if (!lines.length) continue;
    rows += lines.length;
    parts.push(`### גיליון: ${name}\n${lines.join("\n")}`);
  }
  return { name: file.name, kind: "sheet", images: [], text: parts.join("\n\n"), rows };
}

/** Split long sheet text into chunks that keep the first lines (headers) with every chunk. */
export function chunkText(text: string, maxLines = 140): string[] {
  const lines = text.split("\n");
  if (lines.length <= maxLines + 10) return [text];
  const head = lines.slice(0, 6);
  const body = lines.slice(6);
  const out: string[] = [];
  for (let i = 0; i < body.length; i += maxLines) {
    out.push([...head, "...", ...body.slice(i, i + maxLines)].join("\n"));
  }
  return out;
}

// ------------------------------------------------------------------ images

const SENDABLE = ["image/png", "image/jpeg", "image/webp", "image/gif"];

/** Claude takes PNG, JPEG, WebP and GIF. Anything else the browser can decode (HEIC on iPhone, BMP, TIFF) becomes a JPEG. */
export async function normalizeImage(file: File): Promise<Blob> {
  if (SENDABLE.includes(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("convert"))), "image/jpeg", 0.92));
  } catch {
    return file; // let the platform say if it cannot take it
  }
}
