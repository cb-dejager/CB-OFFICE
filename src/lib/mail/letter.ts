/** Input rules and HTML of the letter. Free of I/O so every rule is unit testable. */
import { z } from "zod";
import { FORM_B as L } from "./layout";
import { CODE128_MODULE_MM, code128BSvg, dataMatrixSvg, musterPayload } from "./symbols";

export const RECIPIENT_TYPES = ["business", "court", "lawyer"] as const;
export const POSTAGE_MODES = ["MUSTER_ECC200", "LIVE_DV"] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

// One printable line: no control characters or line breaks.
const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\u2028\u2029]*$/u);
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const mailItemSchema = z.object({
  recipient_type: z.enum(RECIPIENT_TYPES),
  recipient_lines: z.array(line(70)).min(2).max(L.address.maxLines),
  reference: line(60).optional(),
  deadline_date: z.string().refine(isDay).nullable().optional(),
  postage_mode: z.enum(POSTAGE_MODES).default("MUSTER_ECC200"),
  sender: z.object({
    name: line(60), street: line(60), postal_code: z.string().trim().regex(/^\d{5}$/), city: line(40),
    phone: line(40).optional(), email: line(60).optional(),
  }),
  vermerke: z.array(line(50)).max(2).default([]),
  subject: line(200),
  salutation: line(100).default("Sehr geehrte Damen und Herren,"),
  paragraphs: z.array(z.string().trim().min(1).max(3000)).min(1).max(40),
  closing: line(80).default("Mit freundlichen Grüßen"),
  signer_name: line(60),
  attachments: z.array(line(100)).max(10).default([]),
});
export type MailItemInput = z.infer<typeof mailItemSchema>;

export class LetterRuleError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "LetterRuleError";
  }
}

export const formatDay = (day: string) => day.split("-").reverse().join(".");

/** Rules that the schema cannot express. */
export function checkLetterRules(input: MailItemInput): void {
  const fail = (code: string) => { throw new LetterRuleError(code); };
  if (input.postage_mode === "LIVE_DV") fail("live_postage_not_supported");
  for (const value of input.recipient_lines) {
    // "e. V." and company suffixes belong to the name; everything else must not end in punctuation.
    if (/[.,;:!?–—-]$/.test(value) && !/(\be\. ?V\.|\bCo\.|\bInc\.|\bLtd\.)$/.test(value)) fail("address_trailing_punctuation");
  }
  if (!/^\d{5} \S/.test(input.recipient_lines.at(-1) ?? "")) fail("address_missing_postal_line");
  if (input.recipient_type === "lawyer") {
    if (input.recipient_lines.some((value) => /(^|\s)RA(in)?\.?(\s|$)/.test(value))) fail("lawyer_title_abbreviated");
    if (!input.recipient_lines.some((value) => /^(Herrn Rechtsanwalt|Frau Rechtsanwältin) \S/.test(value))) fail("lawyer_title_missing");
  }
  if (input.recipient_type === "business" && input.recipient_lines.some((value) => /^Herr /.test(value))) fail("use_herrn");
  if (input.recipient_type === "court" && !input.reference) fail("court_reference_required");
  if (/^(betreff|betr)\b/i.test(input.subject)) fail("subject_has_betreff");
  if (input.subject.endsWith(".")) fail("subject_ends_with_period");
}

/** Courts always see the file number first, followed by the deadline when there is one. */
export function subjectLine(input: MailItemInput): string {
  if (input.recipient_type !== "court") return input.subject;
  let subject = input.subject;
  if (input.reference && !subject.includes(input.reference)) subject = `Az. ${input.reference} – ${subject}`;
  if (input.deadline_date && !subject.includes(formatDay(input.deadline_date))) subject += ` – Frist ${formatDay(input.deadline_date)}`;
  return subject;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const at = (x: number, y: number, extra = "") => `position:absolute;left:${x}mm;top:${y}mm;${extra}`;

export function fontFaces(fonts: { regular: string; bold: string }): string {
  return `@font-face{font-family:Letter;font-weight:400;src:url(data:font/ttf;base64,${fonts.regular})}@font-face{font-family:Letter;font-weight:700;src:url(data:font/ttf;base64,${fonts.bold})}`;
}

export const BASE_CSS = `@page{size:A4;margin:0}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:210mm;font-family:Letter;font-size:11pt;line-height:1.35;color:#000;background:#fff}
.page{position:relative;width:210mm;height:296.9mm;overflow:hidden;break-after:page}
.page:last-child{break-after:auto}
svg{display:block}
.fit{white-space:nowrap}
.mark{position:absolute;left:4mm;width:4mm;border-top:0.2mm solid #000}`;

export const foldMarks = () => [L.marks.fold1, L.marks.punch, L.marks.fold2].map((y) => `<div class="mark" style="top:${y}mm"></div>`).join("");

/** DataMatrix, Code 128B and readable number at their fixed positions in the window. */
export function scanStrip(barcode: string): string {
  const bars = code128BSvg(barcode, L.code128.height);
  const x = L.code128.centerX - bars.widthMm / 2;
  const quiet = 10 * CODE128_MODULE_MM;
  if (x - quiet < L.code128.zoneX || x + bars.widthMm + quiet > L.code128.zoneX + L.code128.zoneWidth) throw new LetterRuleError("barcode_too_wide");
  // Digits of the embedded font are about 0.72 em high.
  const fontSize = L.code128.textDigitHeight / 0.72;
  const textTop = L.code128.textBaseline - fontSize;
  return `<div style="${at(L.dataMatrix.x, L.dataMatrix.y)}">${dataMatrixSvg(musterPayload(barcode), L.dataMatrix.size)}</div>
<div style="${at(Number(x.toFixed(4)), L.code128.y)}">${bars.svg}</div>
<svg style="${at(L.code128.centerX - 20, textTop)}" width="40mm" height="${(fontSize + 0.5).toFixed(3)}mm" viewBox="0 0 40 ${(fontSize + 0.5).toFixed(3)}"><text x="20" y="${fontSize.toFixed(3)}" text-anchor="middle" font-family="Letter" font-size="${fontSize.toFixed(3)}">${escapeHtml(barcode)}</text></svg>`;
}

export function letterHtml(input: MailItemInput, barcode: string, today: string, fonts: { regular: string; bold: string }): string {
  const { sender } = input;
  const city = `${sender.postal_code} ${sender.city}`;
  const info = [
    `Datum: ${formatDay(today)}`,
    ...(input.reference ? [`${input.recipient_type === "court" ? "Aktenzeichen" : "Ihr Zeichen"}: ${input.reference}`] : []),
    `Unser Zeichen: ${barcode}`,
    ...(sender.phone ? [`Telefon: ${sender.phone}`] : []),
    ...(sender.email ? [`E-Mail: ${sender.email}`] : []),
  ];
  const p = (value: string) => `<p>${escapeHtml(value)}</p>`;
  const blocks = [
    `<p class="subject">${escapeHtml(subjectLine(input))}</p>`,
    p(input.salutation),
    ...input.paragraphs.map((value) => `<p class="split">${escapeHtml(value)}</p>`),
    // Closing, three blank lines for the signature and the name stay together.
    `<div>${p(input.closing)}<p class="signature"><br><br><br></p>${p(input.signer_name)}</div>`,
    ...(input.attachments.length ? [`<div>${p(input.attachments.length === 1 ? "Anlage" : "Anlagen")}${input.attachments.map((a) => `<p class="tight">${escapeHtml(a)}</p>`).join("")}</div>`] : []),
  ];

  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(barcode)}</title><style>${fontFaces(fonts)}${BASE_CSS}
.flow>*{margin-bottom:4.8mm}
.flow p{overflow-wrap:break-word;white-space:pre-wrap}
.flow .subject{font-weight:700;margin-bottom:9.6mm}
.flow .signature,.flow .tight,.flow div>p{margin:0}
</style></head><body>
<section class="page">
${foldMarks()}
<div style="${at(L.margin.left, 14, "width:165mm")}"><p style="font-weight:700;font-size:14pt">${escapeHtml(sender.name)}</p><p style="font-size:9pt">${escapeHtml(`${sender.street} · ${city}`)}</p></div>
<div style="${at(L.address.x, L.noteZone.top, `height:${L.noteZone.bottom - L.noteZone.top}mm;width:${L.address.width}mm;display:flex;flex-direction:column;justify-content:flex-end;font-size:8pt;line-height:4mm;padding-bottom:0.6mm`)}">
<p class="fit" data-fit>${escapeHtml(`${sender.name} · ${sender.street} · ${city}`)}</p>${input.vermerke.map((v) => `<p class="fit" data-fit style="font-weight:700">${escapeHtml(v)}</p>`).join("")}</div>
<div style="${at(L.address.x, L.address.y, `width:${L.address.width}mm;font-size:${L.address.fontPt}pt;line-height:${L.address.lineHeight}mm`)}">${input.recipient_lines.map((v) => `<p class="fit" data-fit>${escapeHtml(v)}</p>`).join("")}</div>
${scanStrip(barcode)}
<div style="${at(L.info.x, L.info.y, `width:${L.info.width}mm;font-size:9pt;line-height:4.5mm;overflow-wrap:anywhere`)}">${info.map(p).join("")}</div>
<div class="flow" style="${at(L.margin.left, L.subjectY, `width:165mm;height:${L.page.height - L.margin.bottom - L.subjectY}mm`)}">${blocks.join("")}</div>
</section></body></html>`;
}
