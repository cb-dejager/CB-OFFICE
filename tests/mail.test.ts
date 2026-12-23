import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { BarcodeFormat, BinaryBitmap, DecodeHintType, HybridBinarizer, MultiFormatReader, RGBLuminanceSource } from "@zxing/library";
import { ArchiveError, archiveFromEnv, paperlessArchive } from "../src/lib/mail/archive";
import { validApiKey } from "../src/lib/mail/api-key";
import { findBarcodes, formatBarcode, isValidBarcode, luhnCheckDigit, normalizeScannedBarcode } from "../src/lib/mail/barcode";
import { calibrationHtml } from "../src/lib/mail/calibration";
import { FORM_B } from "../src/lib/mail/layout";
import { checkLetterRules, letterHtml, LetterRuleError, mailItemSchema, subjectLine, type MailItemInput } from "../src/lib/mail/letter";
import { closeRenderer, letterFonts, renderPdf } from "../src/lib/mail/render";
import { canMove, MAIL_STATUSES } from "../src/lib/mail/status";
import { code128BSvg, code128BWidths, musterPayload } from "../src/lib/mail/symbols";

const base = {
  recipient_type: "court", recipient_lines: ["Amtsgericht Musterstadt", "Zivilabteilung", "Gerichtsstraße 1", "12345 Musterstadt"],
  reference: "12 C 345/26", deadline_date: "2027-01-15",
  sender: { name: "Erika Muster", street: "Beispielweg 7", postal_code: "15230", city: "Frankfurt (Oder)" },
  subject: "Klageerwiderung", paragraphs: ["Musterschreiben."], signer_name: "Erika Muster",
};
const input = (change: Record<string, unknown> = {}): MailItemInput => mailItemSchema.parse({ ...base, ...change });
const code = (change: Record<string, unknown>) => {
  try { checkLetterRules(input(change)); return "ok"; } catch (error) { return (error as LetterRuleError).code; }
};

describe("barcode", () => {
  it("has the fixed format and a Luhn digit over year and sequence", () => {
    assert.equal(formatBarcode(2026, 4819), "CB26-0048194");
    assert.equal(formatBarcode(2026, 4819).length, 12);
    assert.equal(luhnCheckDigit("7992739871"), 3); // textbook Luhn example
  });
  it("rejects every single-digit typo, including in the year", () => {
    const good = formatBarcode(2026, 4819);
    for (let i = 2; i < good.length; i++) {
      if (good[i] === "-") continue;
      for (let d = 0; d <= 9; d++) if (String(d) !== good[i]) assert.equal(isValidBarcode(good.slice(0, i) + d + good.slice(i + 1)), false);
    }
    // The example in the request does not satisfy Luhn.
    assert.equal(isValidBarcode("CB26-0048197"), false);
  });
  it("forgives keyboard layout differences of wedge scanners", () => {
    for (const raw of ["cb26-0048194", "CB26/0048194", "CB26ß0048194", "CB260048194 "]) assert.equal(normalizeScannedBarcode(raw), "CB26-0048194");
  });
  it("finds valid codes in OCR text", () => {
    assert.deepEqual(findBarcodes("Zeichen CB26-0048194, CB26-0048197, CB26-00481940, CB26-0048194"), ["CB26-0048194"]);
    assert.throws(() => formatBarcode(2026, 1_000_000), RangeError);
  });
});

describe("status machine", () => {
  it("allows exactly the documented steps", () => {
    const allowed = MAIL_STATUSES.flatMap((from) => MAIL_STATUSES.filter((to) => canMove(from, to)).map((to) => `${from}>${to}`));
    assert.deepEqual(allowed.sort(), [
      "CREATED>CANCELLED", "CREATED>PRINTED", "DISPATCHED>RETURNED", "PRINTED>CANCELLED", "PRINTED>READY_FOR_PICKUP",
      "READY_FOR_PICKUP>CANCELLED", "READY_FOR_PICKUP>DISPATCHED",
    ]);
  });
});

describe("letter rules", () => {
  it("limits the address and demands a clean last line", () => {
    assert.equal(mailItemSchema.safeParse({ ...base, recipient_lines: ["a", "b", "c", "d", "12345 e"] }).success, false);
    assert.equal(mailItemSchema.safeParse({ ...base, recipient_lines: ["A", "", "12345 B"] }).success, false);
    assert.equal(mailItemSchema.safeParse({ ...base, recipient_lines: ["A\nB", "12345 B"] }).success, false);
    assert.equal(code({ recipient_lines: ["Amtsgericht,", "12345 Musterstadt"] }), "address_trailing_punctuation");
    assert.equal(code({ recipient_lines: ["Verein e. V.", "12345 Musterstadt"] }), "ok");
    assert.equal(code({ recipient_lines: ["Amtsgericht", "Musterstadt"] }), "address_missing_postal_line");
  });
  it("checks the rules per recipient type", () => {
    const lawyer = (name: string) => code({ recipient_type: "lawyer", recipient_lines: [name, "Weg 1", "12345 Ort"] });
    assert.equal(lawyer("RA Max Beispiel"), "lawyer_title_abbreviated");
    assert.equal(lawyer("Max Beispiel"), "lawyer_title_missing");
    assert.equal(lawyer("Frau Rechtsanwältin Dr. Eva Beispiel"), "ok");
    assert.equal(code({ recipient_type: "business", recipient_lines: ["Firma", "Herr Meyer", "12345 Ort"] }), "use_herrn");
    assert.equal(code({ reference: undefined }), "court_reference_required");
  });
  it("enforces the subject line", () => {
    assert.equal(code({ subject: "Betreff: Klage" }), "subject_has_betreff");
    assert.equal(code({ subject: "Klage." }), "subject_ends_with_period");
    assert.equal(subjectLine(input()), "Az. 12 C 345/26 – Klageerwiderung – Frist 15.01.2027");
    assert.equal(subjectLine(input({ subject: "Zum Az. 12 C 345/26", deadline_date: null })), "Zum Az. 12 C 345/26");
  });
  it("never produces live postage", () => {
    assert.equal(code({ postage_mode: "LIVE_DV" }), "live_postage_not_supported");
    assert.equal(mailItemSchema.safeParse({ ...base, deadline_date: "2027-02-30" }).success, false);
  });
  it("escapes input and uses neither raster images nor the word Betreff", async () => {
    const html = letterHtml(input({ paragraphs: ["<img src=x onerror=alert(1)>"] }), "CB26-0048194", "2026-12-23", { regular: "", bold: "" });
    assert.doesNotMatch(html, /<img|Betreff/);
    assert.match(html, /&#60;img/);
    assert.match(html, /<p class="signature"><br><br><br><\/p>/);
  });
});

describe("symbols", () => {
  it("keeps Code 128B and its quiet zones inside the window strip", () => {
    const widths = code128BWidths("CB26-0048194");
    assert.equal(widths.reduce((a, b) => a + b, 0), 11 * 14 + 13); // start, 12 characters, check, stop
    const { widthMm } = code128BSvg("CB26-0048194", 6);
    const left = FORM_B.code128.centerX - widthMm / 2;
    assert.ok(left - 3.3 >= FORM_B.code128.zoneX);
    assert.ok(left + widthMm + 3.3 <= 100);
    assert.ok(FORM_B.code128.textBaseline <= 88.5);
    assert.ok(FORM_B.dataMatrix.y + FORM_B.dataMatrix.size <= 88.5);
    assert.ok(FORM_B.address.y + 4 * FORM_B.address.lineHeight <= FORM_B.dataMatrix.y);
  });
});

/** Renders one PDF page to pixels with PDF.js. */
async function rasterise(pdf: Buffer, dpi: number) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  const context = canvas.getContext("2d");
  await page.render({ canvas: canvas as never, canvasContext: context as never, viewport }).promise;
  const ops = (await page.getOperatorList()).fnArray;
  const rasterOps = ops.filter((op) => [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject].includes(op)).length;
  return { context, rasterOps, pages: doc.numPages, view: page.view };
}

/** Decodes a region given in millimetres, the way a scanner would see it. */
function decode(context: ReturnType<ReturnType<typeof createCanvas>["getContext"]>, dpi: number, format: BarcodeFormat, x: number, y: number, w: number, h: number) {
  const px = (value: number) => Math.round((value / 25.4) * dpi);
  const { data, width, height } = context.getImageData(px(x), px(y), px(w), px(h));
  const grey = new Uint8ClampedArray(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4];
  const reader = new MultiFormatReader();
  reader.setHints(new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [format]], [DecodeHintType.TRY_HARDER, true]]));
  return reader.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(grey, width, height)))).getText();
}

describe("rendered PDF", () => {
  after(closeRenderer);

  for (const dpi of [300, 600]) {
    it(`is A4, pure vector and both symbols decode from the window at ${dpi} dpi`, async () => {
      const pdf = await renderPdf(letterHtml(input(), "CB26-0048194", "2026-12-23", await letterFonts()));
      const page = await rasterise(pdf, dpi);
      assert.equal(page.pages, 1);
      assert.equal(page.rasterOps, 0);
      assert.ok(Math.abs(page.view[2] - 595.28) < 1 && Math.abs(page.view[3] - 841.89) < 1);
      assert.equal(decode(page.context, dpi, BarcodeFormat.CODE_128, 34, 79.5, 69, 6.5), "CB26-0048194");
      // Quiet zone of one module around the matrix.
      assert.equal(decode(page.context, dpi, BarcodeFormat.DATA_MATRIX, 19.4, 77, 12.2, 12), musterPayload("CB26-0048194"));
      // Nothing is printed between the matrix and the bars.
      const gap = page.context.getImageData(Math.ceil((31.2 / 25.4) * dpi), Math.round((78.5 / 25.4) * dpi), Math.floor((2.6 / 25.4) * dpi), Math.round((10 / 25.4) * dpi)).data;
      assert.ok(gap.every((value) => value === 255));
    });
  }

  it("moves long text to follow-up pages and limits the length", async () => {
    const fonts = await letterFonts();
    const paragraph = "Dies ist ein langer Absatz mit erfundenem Inhalt zur Prüfung des Seitenumbruchs. ".repeat(30);
    const long = await rasterise(await renderPdf(letterHtml(input({ paragraphs: Array(4).fill(paragraph) }), "CB26-0048194", "2026-12-23", fonts)), 72);
    assert.ok(long.pages >= 2 && long.pages <= 4);
    await assert.rejects(renderPdf(letterHtml(input({ paragraphs: Array(30).fill(paragraph) }), "CB26-0048194", "2026-12-23", fonts)), { code: "letter_too_long" });
    await assert.rejects(renderPdf(letterHtml(input({ recipient_lines: ["W".repeat(60), "12345 Ort"] }), "CB26-0048194", "2026-12-23", fonts)), { code: "address_line_too_long" });
    assert.equal((await rasterise(await renderPdf(calibrationHtml("CB26-0048194", fonts)), 72)).pages, 1);
  });
});

describe("access and archive", () => {
  it("accepts only a long, exact bearer key", () => {
    const key = "k".repeat(32);
    assert.equal(validApiKey(`Bearer ${key}`, key), true);
    assert.equal(validApiKey(`Bearer ${key}x`, key), false);
    assert.equal(validApiKey("Bearer short", "short"), false);
    assert.equal(validApiKey("Bearer ", undefined), false);
  });
  it("uses the mock only when Paperless is not configured at all", () => {
    assert.equal(archiveFromEnv({}).name, "mock");
    assert.throws(() => archiveFromEnv({ PAPERLESS_URL: "https://p.test" }), ArchiveError);
  });
  it("writes post_id and keeps other custom fields", async () => {
    const sent: { method: string; body?: string }[] = [];
    const fetcher = (async (_url: string, init: RequestInit = {}) => {
      sent.push({ method: init.method ?? "GET", body: init.body as string });
      return Response.json({ custom_fields: [{ field: 1, value: "keep" }, { field: 7, value: "old" }] });
    }) as typeof fetch;
    await paperlessArchive({ url: "https://p.test/", token: "t", fieldId: 7 }, fetcher).setPostId(5, "CB26-0048194");
    assert.deepEqual(JSON.parse(sent[1].body!), { custom_fields: [{ field: 1, value: "keep" }, { field: 7, value: "CB26-0048194" }] });
    await assert.rejects(paperlessArchive({ url: "https://p.test", token: "t", fieldId: 7 }, (async () => new Response("", { status: 403 })) as typeof fetch).setPostId(5, "x"), /http_403/);
  });
});
