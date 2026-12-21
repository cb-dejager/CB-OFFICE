import { PDFArray, PDFDocument, PDFName, PDFNumber } from "pdf-lib";

/**
 * Offline geometry experiment only; NOT a postage purchase or print artefact.
 * The input must be a complete single-page label containing the address and
 * frankering together. No assumptions are made about its content or validity.
 */
export type MmRect = { x: number; y: number; width: number; height: number };
export class WindowSheetError extends Error {
  constructor(public readonly code: "invalid_geometry" | "label_does_not_fit" | "unsupported_label" | "invalid_pdf" | "too_large") { super(code); }
}
const MM_TO_PT = 72 / 25.4;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const MAX_INPUT = 5 * 1024 * 1024;
const MAX_OUTPUT = 10 * 1024 * 1024;
const CLEARANCE_MM = 3;
const tolerance = 0.001;
const finite = (n: number) => typeof n === "number" && Number.isFinite(n);
function validRect(rect: MmRect): boolean {
  return !!rect && [rect.x, rect.y, rect.width, rect.height].every(finite) && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= PAGE_WIDTH_MM && rect.y + rect.height <= PAGE_HEIGHT_MM;
}

/**
 * Places the *whole* supplied label page at native size (no crop, distortion or
 * scale) into a hypothetical A4 window. Coordinates are millimetres from top
 * left. Rectangles and clearance are geometric checks only; they cannot establish
 * carrier acceptance, printability, machine readability, fold or envelope fit.
 * No live provider data or customer PDF is used by this isolated function.
 */
export async function createExperimentalWindowSheet(input: { labelPdf: Uint8Array; window: MmRect; labelX: number; labelY: number }): Promise<Uint8Array> {
  const { labelPdf, window, labelX, labelY } = input;
  if (!(labelPdf instanceof Uint8Array) || !labelPdf.byteLength || labelPdf.byteLength > MAX_INPUT) throw new WindowSheetError("too_large");
  if (!validRect(window) || !finite(labelX) || !finite(labelY) || labelX < 0 || labelY < 0 || window.width <= CLEARANCE_MM * 2 || window.height <= CLEARANCE_MM * 2) throw new WindowSheetError("invalid_geometry");
  try {
    const label = await PDFDocument.load(labelPdf, { updateMetadata: false, throwOnInvalidObject: true });
    if (label.getPageCount() !== 1 || ["AcroForm", "AA", "Names", "Collection"].some((key) => label.catalog.has(PDFName.of(key)))) throw new WindowSheetError("unsupported_label");
    const openAction = label.catalog.lookup(PDFName.of("OpenAction"));
    if (openAction && !(openAction instanceof PDFArray)) throw new WindowSheetError("unsupported_label");
    const page = label.getPage(0);
    if (["Annots", "AA"].some((key) => page.node.has(PDFName.of(key)))) throw new WindowSheetError("unsupported_label");
    const unit = page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber);
    if (unit && unit.asNumber() !== 1) throw new WindowSheetError("unsupported_label");
    const media = page.getMediaBox();
    const crop = page.getCropBox();
    if (page.getRotation().angle !== 0 || Math.abs(media.x) > tolerance || Math.abs(media.y) > tolerance || ["x", "y", "width", "height"].some((key) => Math.abs(media[key as keyof typeof media] - crop[key as keyof typeof crop]) > tolerance)) throw new WindowSheetError("unsupported_label");
    const width = media.width / MM_TO_PT;
    const height = media.height / MM_TO_PT;
    if (!finite(width) || !finite(height) || width <= 0 || height <= 0) throw new WindowSheetError("unsupported_label");
    if (labelX < window.x + CLEARANCE_MM - tolerance || labelY < window.y + CLEARANCE_MM - tolerance || labelX + width > window.x + window.width - CLEARANCE_MM + tolerance || labelY + height > window.y + window.height - CLEARANCE_MM + tolerance) throw new WindowSheetError("label_does_not_fit");
    const out = await PDFDocument.create();
    out.setTitle("Experimental window sheet - not for mailing");
    const sheet = out.addPage([PAGE_WIDTH_MM * MM_TO_PT, PAGE_HEIGHT_MM * MM_TO_PT]);
    const embedded = await out.embedPage(page);
    sheet.drawPage(embedded, { x: labelX * MM_TO_PT, y: (PAGE_HEIGHT_MM - labelY - height) * MM_TO_PT, width: media.width, height: media.height });
    const bytes = await out.save();
    if (bytes.byteLength > MAX_OUTPUT) throw new WindowSheetError("too_large");
    return bytes;
  } catch (error) {
    if (error instanceof WindowSheetError) throw error;
    throw new WindowSheetError("invalid_pdf");
  }
}
