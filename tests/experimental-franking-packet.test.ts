import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, PDFName } from "pdf-lib";
import { jsPDF } from "jspdf";
import { CandidatePacketError, createExperimentalFrankingPacket } from "../src/lib/postal/candidate-packet";
import { WindowSheetError } from "../src/lib/postal/experimental-window-sheet";
import { extractPdfText } from "../src/lib/postal/pdf-text";

const pt = 72 / 25.4;
const inspection = { nonA4PortraitPages: [], pagesWithAnnotations: [], hasDocumentActions: false };
const windowRect = { x: 20, y: 45, width: 90, height: 45 };
function sourcePdf() {
  const doc = new jsPDF();
  doc.text("First original page", 20, 20);
  doc.setFillColor(10, 90, 190); doc.rect(30, 60, 25, 30, "F");
  doc.addPage(); doc.text("Second original page", 20, 20);
  return new Uint8Array(doc.output("arraybuffer"));
}
async function labelPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([60 * pt, 30 * pt]);
  page.drawText("SYNTHETIC LABEL - NOT POSTAGE", { x: 3, y: 60, size: 7 });
  page.drawText("EXAMPLE RECIPIENT", { x: 3, y: 30, size: 7 });
  page.node.delete(PDFName.of("Annots"));
  return doc.save();
}
const options = { window: windowRect, labelX: 25.4, labelY: 50.8, inspection, expectedPages: 2 };
async function render(bytes: Uint8Array, pageNumber: number) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(createRequire(`${process.cwd()}/package.json`).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, stopAtErrors: true });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
    return canvas;
  } finally { await task.destroy(); }
}

test("synthetic label and original pages are combined in order in one experimental PDF", async () => {
  const source = sourcePdf(), label = await labelPdf();
  const packet = await createExperimentalFrankingPacket({ ...options, source, labelPdf: label });
  const document = await PDFDocument.load(packet);
  assert.equal(document.getPageCount(), 3);
  const text = (await extractPdfText(packet)).text;
  assert.ok(text.indexOf("SYNTHETIC LABEL") < text.indexOf("First original page"));
  assert.ok(text.indexOf("First original page") < text.indexOf("Second original page"));
  for (let page = 1; page <= 2; page++) {
    assert.deepEqual((await render(source, page)).toBuffer("image/png"), (await render(packet, page + 1)).toBuffer("image/png"));
  }
  const input = await render(label, 1), output = await render(packet, 1);
  const width = Math.floor(60 * pt), height = Math.floor(30 * pt);
  assert.deepEqual(output.getContext("2d").getImageData(72, 144, width, height).data, input.getContext("2d").getImageData(0, 0, width, height).data);
});

test("combined packet refuses unsafe source and label or clipping rather than changing page contents", async () => {
  const source = sourcePdf(), label = await labelPdf();
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source, labelPdf: label, expectedPages: 1 }), (error) => error instanceof CandidatePacketError && error.code === "unsupported_pdf");
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source, labelPdf: label, inspection: { ...inspection, pagesWithAnnotations: [1] } }), (error) => error instanceof CandidatePacketError && error.code === "unsupported_pdf");
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source, labelPdf: label, labelX: 20 }), (error) => error instanceof WindowSheetError && error.code === "label_does_not_fit");
  const unsafeSource = await PDFDocument.load(source);
  unsafeSource.catalog.set(PDFName.of("AcroForm"), unsafeSource.context.obj({}));
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source: await unsafeSource.save(), labelPdf: label }), (error) => error instanceof CandidatePacketError && error.code === "unsupported_pdf");
  const unsafeLabel = await PDFDocument.load(label);
  unsafeLabel.addPage();
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source, labelPdf: await unsafeLabel.save() }), (error) => error instanceof WindowSheetError && error.code === "unsupported_label");
  await assert.rejects(createExperimentalFrankingPacket({ ...options, source: new Uint8Array(10 * 1024 * 1024 + 1), labelPdf: label }), (error) => error instanceof CandidatePacketError && error.code === "too_large");
});
