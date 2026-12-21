import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, PDFName, degrees } from "pdf-lib";
import { createExperimentalWindowSheet, WindowSheetError } from "../src/lib/postal/experimental-window-sheet";
import { extractPdfText } from "../src/lib/postal/pdf-text";

const pt = 72 / 25.4;
const window = { x: 20, y: 45, width: 90, height: 45 };
const errorCode = (code: string) => (error: unknown) => error instanceof WindowSheetError && error.code === code;
async function sample() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([60 * pt, 30 * pt]);
  page.drawText("SAMPLE NOT VALID POSTAGE", { x: 4, y: 20, size: 8 });
  page.node.delete(PDFName.of("Annots"));
  return doc.save();
}

test("places a whole synthetic label at native size on an experimental A4 sheet", async () => {
  const result = await createExperimentalWindowSheet({ labelPdf: await sample(), window, labelX: 25, labelY: 50 });
  const doc = await PDFDocument.load(result);
  assert.equal(doc.getPageCount(), 1);
  assert.ok(Math.abs(doc.getPage(0).getWidth() - 210 * pt) < 0.01);
  assert.ok(Math.abs(doc.getPage(0).getHeight() - 297 * pt) < 0.01);
  assert.match((await extractPdfText(result)).text, /SAMPLE NOT VALID POSTAGE/);
});

test("rejects clipping, broken geometry and invalid or oversized labels", async () => {
  const labelPdf = await sample();
  await assert.rejects(createExperimentalWindowSheet({ labelPdf, window, labelX: 20, labelY: 50 }), errorCode("label_does_not_fit"));
  await assert.rejects(createExperimentalWindowSheet({ labelPdf, window, labelX: 90, labelY: 50 }), errorCode("label_does_not_fit"));
  await assert.rejects(createExperimentalWindowSheet({ labelPdf, window: { ...window, x: NaN }, labelX: 25, labelY: 50 }), errorCode("invalid_geometry"));
  await assert.rejects(createExperimentalWindowSheet({ labelPdf: new Uint8Array([1, 2, 3]), window, labelX: 25, labelY: 50 }), errorCode("invalid_pdf"));
  await assert.rejects(createExperimentalWindowSheet({ labelPdf: new Uint8Array(5 * 1024 * 1024 + 1), window, labelX: 25, labelY: 50 }), errorCode("too_large"));
});

test("refuses multi-page, rotated, cropped and interactive label files", async () => {
  for (const kind of ["multi", "rotated", "cropped", "annotation", "form"] as const) {
    const doc = await PDFDocument.load(await sample());
    if (kind === "multi") doc.addPage();
    if (kind === "rotated") doc.getPage(0).setRotation(degrees(90));
    if (kind === "cropped") doc.getPage(0).setCropBox(0, 0, 10, 10);
    if (kind === "annotation") doc.getPage(0).node.set(PDFName.of("Annots"), doc.context.obj([]));
    if (kind === "form") doc.catalog.set(PDFName.of("AcroForm"), doc.context.obj({}));
    await assert.rejects(createExperimentalWindowSheet({ labelPdf: await doc.save(), window, labelX: 25, labelY: 50 }), errorCode("unsupported_label"));
  }
});

test("representative synthetic label renders identically at its native position", async () => {
  const { createCanvas } = await import("@napi-rs/canvas");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createRequire } = await import("node:module");
  const { pathToFileURL } = await import("node:url");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(createRequire(`${process.cwd()}/package.json`).resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;
  const labelPdf = await sample();
  const sheetPdf = await createExperimentalWindowSheet({ labelPdf, window, labelX: 25.4, labelY: 50.8 });
  async function render(bytes: Uint8Array) {
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, stopAtErrors: true });
    try {
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: 1 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise;
      return canvas;
    } finally { await task.destroy(); }
  }
  const src = await render(labelPdf);
  const dst = await render(sheetPdf);
  const width = Math.floor(60 * pt), height = Math.floor(30 * pt);
  assert.deepEqual(dst.getContext("2d").getImageData(72, 144, width, height).data, src.getContext("2d").getImageData(0, 0, width, height).data);
});
