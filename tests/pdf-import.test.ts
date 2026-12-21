import test from "node:test";
import assert from "node:assert/strict";
import { jsPDF } from "jspdf";
import { extractPdfText, PdfImportError, MAX_IMPORT_BYTES } from "../src/lib/postal/pdf-text";

function pdfWith(text: string[]) {
  const doc = new jsPDF();
  text.forEach((entry, index) => { if (index) doc.addPage(); if (entry) doc.text(entry, 20, 20); });
  return new Uint8Array(doc.output("arraybuffer"));
}

test("extracts text from all pages without generating a reply", async () => {
  const result = await extractPdfText(pdfWith(["Original text first", "Original text second"]));
  assert.equal(result.pages, 2);
  assert.match(result.text, /Original text first/);
  assert.match(result.text, /Original text second/);
});

test("rejects blank, invalid, oversized and excessively long PDFs", async () => {
  await assert.rejects(extractPdfText(pdfWith([""])), (error: unknown) => error instanceof PdfImportError && error.code === "no_text");
  await assert.rejects(extractPdfText(new Uint8Array([1, 2, 3])), (error: unknown) => error instanceof PdfImportError && error.code === "invalid_pdf");
  await assert.rejects(extractPdfText(new Uint8Array(MAX_IMPORT_BYTES + 1)), (error: unknown) => error instanceof PdfImportError && error.code === "invalid_pdf");
  await assert.rejects(extractPdfText(pdfWith(Array(21).fill("Text"))), (error: unknown) => error instanceof PdfImportError && error.code === "too_many_pages");
});


test("reports page format and annotations without treating inspection as print approval", async () => {
  const pdf = new jsPDF({ format: "a4", orientation: "portrait" });
  pdf.text("First", 20, 20);
  pdf.link(20, 20, 20, 10, { url: "https://example.invalid/" });
  pdf.addPage("a4", "landscape");
  pdf.text("Second", 20, 20);
  const inspected = await extractPdfText(new Uint8Array(pdf.output("arraybuffer")));
  assert.deepEqual(inspected.inspection.nonA4PortraitPages, [2]);
  assert.deepEqual(inspected.inspection.pagesWithAnnotations, [1]);
  assert.equal(inspected.inspection.hasDocumentActions, false);
});
