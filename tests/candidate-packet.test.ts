import test from "node:test";
import assert from "node:assert/strict";
import { jsPDF } from "jspdf";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, PDFName } from "pdf-lib";
import { createCandidatePacket, CandidatePacketError } from "../src/lib/postal/candidate-packet";
import { extractPdfText } from "../src/lib/postal/pdf-text";

const emptyInspection = { nonA4PortraitPages: [], pagesWithAnnotations: [], hasDocumentActions: false };
const inputs = { senderAddress: "Anna Müller\nStraße 2\n10115 Berlin", recipientAddress: "Beispiel GmbH\nWeg 5\n50667 Köln" };
function original() {
  const doc = new jsPDF(); doc.text("First original page", 20, 20);
  doc.setFillColor(15, 80, 155); doc.rect(20, 40, 50, 30, "F");
  const image = createCanvas(16, 16); const ctx = image.getContext("2d");
  ctx.fillStyle = "#ff3a22"; ctx.fillRect(0, 0, 16, 16); ctx.fillStyle = "#16255a"; ctx.fillRect(3, 3, 8, 8);
  doc.addImage(image.toDataURL("image/png"), "PNG", 25, 80, 16, 16);
  doc.addPage(); doc.text("Second original page", 20, 20);
  return new Uint8Array(doc.output("arraybuffer"));
}
const isError = (code: string) => (e: unknown) => e instanceof CandidatePacketError && e.code === code;

test("experimental packet places cover before the two source pages", async () => {
  const result = await createCandidatePacket({ ...inputs, source: original(), expectedPages: 2, inspection: emptyInspection });
  const pdf = await PDFDocument.load(result);
  assert.equal(pdf.getPageCount(), 3);
  const text = await extractPdfText(result);
  assert.ok(text.text.indexOf("Beispiel GmbH") < text.text.indexOf("First original page"));
  assert.ok(text.text.indexOf("First original page") < text.text.indexOf("Second original page"));
});

test("packet rejects preflight warnings, broken input, wrong counts and forms", async () => {
  const base = { ...inputs, source: original(), expectedPages: 2, inspection: emptyInspection };
  await assert.rejects(createCandidatePacket({ ...base, inspection: { ...emptyInspection, pagesWithAnnotations: [1] } }), isError("unsupported_pdf"));
  await assert.rejects(createCandidatePacket({ ...base, inspection: { ...emptyInspection, hasDocumentActions: true } }), isError("unsupported_pdf"));
  await assert.rejects(createCandidatePacket({ ...base, inspection: { ...emptyInspection, nonA4PortraitPages: [1] } }), isError("unsupported_pdf"));
  await assert.rejects(createCandidatePacket({ ...base, expectedPages: 1 }), isError("unsupported_pdf"));
  await assert.rejects(createCandidatePacket({ ...base, source: new Uint8Array([1, 2, 3]) }), isError("invalid_pdf"));
  const formPdf = await PDFDocument.load(base.source);
  formPdf.catalog.set(PDFName.of("AcroForm"), formPdf.context.obj({}));
  await assert.rejects(createCandidatePacket({ ...base, source: await formPdf.save() }), isError("unsupported_pdf"));
});

test("packet refuses landscape and annotations even if preflight flags are missing", async () => {
  const landscape = new jsPDF({ orientation: "landscape" }); landscape.text("test", 20, 20);
  const annotated = new jsPDF(); annotated.text("test", 20, 20); annotated.link(20, 20, 10, 10, { url: "https://example.invalid" });
  for (const doc of [landscape, annotated]) await assert.rejects(createCandidatePacket({ ...inputs, source: new Uint8Array(doc.output("arraybuffer")), expectedPages: 1, inspection: emptyInspection }), isError("unsupported_pdf"));
});

test("copied pages render pixel-identically for a representative two-page sample", async () => {
  const { createCanvas } = await import("@napi-rs/canvas");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createRequire } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(createRequire(`${process.cwd()}/package.json`).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
  const source = original();
  const packet = await createCandidatePacket({ ...inputs, source, expectedPages: 2, inspection: emptyInspection });
  async function render(bytes: Uint8Array, pageNumber: number): Promise<Buffer> {
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, stopAtErrors: true });
    try {
      const doc = await task.promise;
      const page = await doc.getPage(pageNumber);
      const view = page.getViewport({ scale: 1 });
      const canvas = createCanvas(Math.ceil(view.width), Math.ceil(view.height));
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport: view }).promise;
      return canvas.toBuffer("image/png");
    } finally { await task.destroy(); }
  }
  for (let page = 1; page <= 2; page++) assert.deepEqual(await render(source, page), await render(packet, page + 1));
});
