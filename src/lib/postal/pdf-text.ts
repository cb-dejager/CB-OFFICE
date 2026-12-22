import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_PAGES = 20;
export const MAX_IMPORT_TEXT = 20_000;
export type ImportFailure = "invalid_pdf" | "too_many_pages" | "too_much_text" | "no_text";

export class PdfImportError extends Error {
  constructor(public readonly code: ImportFailure) { super(code); }
}

/**
 * Best-effort text extraction only, never a faithful document conversion.
 * The caller must not use this output as an approved printable document.
 * No OCR, external model, file storage or inference is performed.
 */
export type PdfInspection = {
  nonA4PortraitPages: number[];
  pagesWithAnnotations: number[];
  hasDocumentActions: boolean;
};

export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pages: number; inspection: PdfInspection }> {
  if (bytes.byteLength < 5 || bytes.byteLength > MAX_IMPORT_BYTES ||
      Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-") {
    throw new PdfImportError("invalid_pdf");
  }
  let task: ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs").getDocument> | undefined;
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const worker = join(
      process.cwd(),
      "node_modules",
      "pdfjs-dist",
      "legacy",
      "build",
      "pdf.worker.mjs",
    );
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(worker).href;
    task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, stopAtErrors: true });
    const pdf = await task.promise;
    if (!pdf.numPages || pdf.numPages > MAX_IMPORT_PAGES) throw new PdfImportError("too_many_pages");
    const inspection: PdfInspection = { nonA4PortraitPages: [], pagesWithAnnotations: [], hasDocumentActions: false };
    const actions = await pdf.getJSActions();
    inspection.hasDocumentActions = Boolean(actions && Object.keys(actions).length);
    const pages: string[] = [];
    let length = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      // PDF points are 1/72 inch. Check the displayed page dimensions, including
      // rotation and user unit. This cannot certify printable margins or fidelity.
      const viewport = page.getViewport({ scale: 1 });
      const pointsPerMm = 72 / 25.4;
      if (Math.abs(viewport.width / pointsPerMm - 210) > 1 || Math.abs(viewport.height / pointsPerMm - 297) > 1) {
        inspection.nonA4PortraitPages.push(i);
      }
      // Annotations may be interactive or print differently. Even a harmless link
      // is reported; never infer that an unreported feature proves print safety.
      const [displayAnnotations, printAnnotations] = await Promise.all([
        page.getAnnotations({ intent: "display" }), page.getAnnotations({ intent: "print" }),
      ]);
      if (displayAnnotations.length || printAnnotations.length) inspection.pagesWithAnnotations.push(i);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str + (item.hasEOL ? "\n" : " ");
        if (length + text.length > MAX_IMPORT_TEXT) throw new PdfImportError("too_much_text");
      }
      pages.push(text.trim());
      length += text.length + 2;
      if (length > MAX_IMPORT_TEXT) throw new PdfImportError("too_much_text");
      page.cleanup();
    }
    const text = pages.join("\n\n").trim();
    if (!text) throw new PdfImportError("no_text");
    return { text, pages: pdf.numPages, inspection };
  } catch (error) {
    if (error instanceof PdfImportError) throw error;
    throw new PdfImportError("invalid_pdf");
  } finally {
    await task?.destroy();
  }
}
