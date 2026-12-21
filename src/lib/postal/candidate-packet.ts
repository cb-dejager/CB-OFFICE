import { PDFArray, PDFDocument, PDFName, PDFNumber } from "pdf-lib";
import { createAddressSheet } from "@/lib/postal/address-sheet";

export type PacketInspection = { nonA4PortraitPages: number[]; pagesWithAnnotations: number[]; hasDocumentActions: boolean };
export class CandidatePacketError extends Error {
  constructor(public readonly code: "unsupported_pdf" | "too_large" | "invalid_pdf") { super(code); }
}
const MAX_SOURCE = 10 * 1024 * 1024;
const MAX_OUTPUT = 30 * 1024 * 1024;
const A4_WIDTH = 210 * 72 / 25.4;
const A4_HEIGHT = 297 * 72 / 25.4;
const EPSILON = 72 / 25.4;

/**
 * Experimental browser-only assembly. A new cover page precedes copied pages.
 * PDF metadata and interactive features are not preserved; never use this as a
 * final proof, production PDF or order artifact. The preview does not prove
 * fonts, images, crop, margins, page content or printer output are faithful.
 */
export async function createCandidatePacket(input: {
  source: Uint8Array; senderAddress: string; recipientAddress: string; inspection: PacketInspection; expectedPages: number;
}): Promise<Uint8Array> {
  const { source, inspection, expectedPages } = input;
  if (!source.byteLength || source.byteLength > MAX_SOURCE) throw new CandidatePacketError("too_large");
  if (!Number.isInteger(expectedPages) || expectedPages < 1 || expectedPages > 20 || inspection.nonA4PortraitPages.length || inspection.pagesWithAnnotations.length || inspection.hasDocumentActions) {
    throw new CandidatePacketError("unsupported_pdf");
  }
  const address = createAddressSheet(input);
  try {
    const sourcePdf = await PDFDocument.load(source, { updateMetadata: false, throwOnInvalidObject: true });
    if (sourcePdf.getPageCount() !== expectedPages) throw new CandidatePacketError("unsupported_pdf");
    // pdf-lib cannot preserve forms, actions, annotations, signed PDFs or their
    // semantics when copying pages. Refuse them rather than silently dropping.
    if (["AcroForm", "AA", "Names", "Collection"].some((key) => sourcePdf.catalog.has(PDFName.of(key)))) throw new CandidatePacketError("unsupported_pdf");
    // A plain destination array sets an initial view, not an action. Dictionary
    // actions (including JavaScript) must not be silently discarded.
    const openAction = sourcePdf.catalog.lookup(PDFName.of("OpenAction"));
    if (openAction && !(openAction instanceof PDFArray)) throw new CandidatePacketError("unsupported_pdf");
    for (const page of sourcePdf.getPages()) {
      if (["Annots", "AA"].some((key) => page.node.has(PDFName.of(key)))) throw new CandidatePacketError("unsupported_pdf");
      const unit = page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber);
      if (unit && unit.asNumber() !== 1) throw new CandidatePacketError("unsupported_pdf");
      const media = page.getMediaBox();
      const crop = page.getCropBox();
      const boxesEqual = ["x", "y", "width", "height"].every((key) => {
        const k = key as keyof typeof media;
        return Math.abs(media[k] - crop[k]) < 0.01;
      });
      if (!boxesEqual || Math.abs(media.x) > 0.01 || Math.abs(media.y) > 0.01 || page.getRotation().angle !== 0 || Math.abs(media.width - A4_WIDTH) > EPSILON || Math.abs(media.height - A4_HEIGHT) > EPSILON) {
        throw new CandidatePacketError("unsupported_pdf");
      }
    }
    const cover = await PDFDocument.load(address, { updateMetadata: false, throwOnInvalidObject: true });
    const packet = await PDFDocument.create();
    packet.setTitle("PostAI candidate preview");
    const [addressPage] = await packet.copyPages(cover, [0]);
    packet.addPage(addressPage);
    const copied = await packet.copyPages(sourcePdf, sourcePdf.getPageIndices());
    for (const page of copied) packet.addPage(page);
    const bytes = await packet.save();
    if (bytes.byteLength > MAX_OUTPUT) throw new CandidatePacketError("too_large");
    return bytes;
  } catch (error) {
    if (error instanceof CandidatePacketError) throw error;
    throw new CandidatePacketError("invalid_pdf");
  }
}
