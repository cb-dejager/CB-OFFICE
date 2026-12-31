import type { jsPDF } from 'jspdf';
import type { Mailing } from './office';
import { qrPayload } from './shipping/barcode';
import { Ink, decodeMark, type Mark } from './signature';

export type Line = { x: number; y: number; text: string; size: number; bold: boolean; muted: boolean };
export type SignPlacement = { mark: Mark; x: number; y: number; scale: number };
export type Paper = { lines: Line[]; signature?: SignPlacement; qr?: { x: number; y: number; size: number } };
const clean = (value?: string | null) =>
  (value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x09\x0b-\x1f]/g, ' ')
    .trim();
const countryName = (country?: string | null) =>
  country === 'DE' ? 'DEUTSCHLAND' : country === 'NL' ? 'NEDERLAND' : '';

// Coordinates are millimetres; both the responsive SVG preview and printable PDF use this single layout.
type AddressWindow = { qr: string; code: string };

/**
 * Het adresvenster is 90 × 45 mm op 20 mm van links en 45 mm van boven — de
 * standaardmaat van een vensterenvelop. De QR staat rechtsonder in dat venster
 * en de adresregels worden smaller, zodat er nooit tekst onder de code schuift.
 */
function layout(pdf: jsPDF, letter: Mailing, window?: AddressWindow): Paper[] {
  const sign = decodeMark(letter.signature);
  const pages: Paper[] = [{ lines: [] }];
  let sheet = pages[0];
  function add(text: string, x: number, y: number, size = 11, bold = false, muted = false) {
    if (text) sheet.lines.push({ x, y, text, size, bold, muted });
  }
  function wrap(text: string, width: number, size = 11, bold = false) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    return pdf.splitTextToSize(text, width) as string[];
  }
  const sender = clean(letter.senderName),
    fromAddress = clean(letter.senderAddress);
  const recipient = clean(letter.recipientName),
    toAddress = clean(letter.recipientAddress);
  const country = countryName(letter.recipientCountry);
  const foreign =
    letter.senderCountry && letter.recipientCountry && letter.senderCountry !== letter.recipientCountry;
  wrap(sender.replaceAll('\n', ' '), 165, 14, true)
    .slice(0, 2)
    .forEach((s, i) => add(s, 25, 22 + i * 6, 14, true));
  const returnLine = [sender, fromAddress, foreign ? countryName(letter.senderCountry) : '']
    .filter(Boolean)
    .join(' · ')
    .replaceAll('\n', ' · ');
  const narrow = !!window;
  let pts = 7.4;
  while (pts > 5.5 && wrap(returnLine, narrow ? 60 : 82, pts).length > 3) pts -= 0.2;
  wrap(returnLine, narrow ? 60 : 82, pts)
    .slice(0, 3)
    .forEach((s, i) => add(s, 22, 46 + i * 2.85, pts, false, true));
  const to = [recipient, toAddress, foreign && !toAddress.toUpperCase().includes(country) ? country : '']
    .filter(Boolean)
    .join('\n');
  const addressWidth = narrow ? 62 : 81;
  let pt = 11;
  while (pt > 7 && wrap(to, addressWidth, pt).length * pt * 0.44 > 35) pt -= 0.5;
  wrap(to, addressWidth, pt)
    .slice(0, 11)
    .forEach((s, i) => add(s, 22, 56 + i * pt * 0.44, pt));
  // A previously signed letter keeps the day visible when it was signed.
  // De QR hoort bij het poststuk, niet bij de brieftekst: één keer, op pagina 1.
  if (window) {
    const qrSize = 15;
    const qrX = 103 - qrSize;
    pdf.addImage(window.qr, 'PNG', qrX, 57, qrSize, qrSize);
    // De code zelf loopt mee als gewone regel, zodat het schermvoorbeeld hem
    // ook toont en er maar één plek is die de tekst zet.
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(5.2);
    sheet.qr = { x: qrX, y: 57, size: qrSize };
    add(window.code, 103 - pdf.getTextWidth(window.code), 75, 5.2, false, true);
  }
  const printDate = sign?.date || letter.date;
  const date = new Intl.DateTimeFormat(letter.locale === 'de' ? 'de-DE' : 'nl-NL', {
    timeZone: 'Europe/Amsterdam',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(printDate ? new Date(printDate) : new Date());
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  add(date, 190 - pdf.getTextWidth(date), 93, 10);
  let y = 105;
  function newPage() {
    sheet = { lines: [] };
    pages.push(sheet);
    y = 27;
  }
  const leading = 5.55;
  if (clean(letter.subject)) {
    for (const line of wrap(clean(letter.subject), 165, 12, true)) {
      if (y > 270) newPage();
      add(line, 25, y, 12, true);
      y += 6.4;
    }
    y += 7;
  }
  const body = wrap(clean(letter.body), 165);
  const tail = body.at(-1)?.trim() || '';
  const normalized = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[,.\s]+$/, '');
  const nameLast = !!sender && normalized(tail) === normalized(sender);
  const position = nameLast ? body.length - 1 : body.length;
  // Keep the sign-off, handwriting and typed name together, even at page boundaries.
  let group = Math.max(0, position - 1);
  while (group > 0 && !body[group]?.trim()) group--;
  if (group > 0 && body[group - 1]?.trim()) group--;
  for (let i = 0; i <= body.length; i++) {
    if (sign && i === group && y + leading * (body.length - i) + 19 > 275) newPage();
    if (sign && i === position) {
      if (y + 19 > 275) newPage();
      sheet.signature = { mark: sign, x: 24, y: y - 2, scale: 0.09 };
      y += 19;
    }
    if (i === body.length) break;
    if (y > 270) {
      newPage();
      if (!body[i]) continue;
    }
    add(body[i], 25, y);
    y += leading;
  }
  if (pages.length > 1)
    pages.forEach((p, i) =>
      p.lines.push({
        text: `${i + 1} / ${pages.length}`,
        x: 177,
        y: 283,
        size: 8.5,
        muted: true,
        bold: false,
      }),
    );
  return pages;
}

function drawSignature(pdf: jsPDF, { mark, x, y, scale }: SignPlacement) {
  const X = (n: number) => x + n * scale;
  const Y = (n: number) => y + n * scale;
  let lastX = 0,
    lastY = 0;
  pdf.saveGraphicsState();
  pdf.setLineCap('round');
  pdf.setLineJoin('round');
  pdf.setLineWidth(3.5 * scale);
  pdf.setDrawColor(Ink[mark.ink]);
  pdf.setFillColor(Ink[mark.ink]);
  for (const cmd of mark.commands) {
    switch (cmd[0]) {
      case 'M':
        pdf.moveTo(X(cmd[1]), Y(cmd[2]));
        break;
      case 'L':
        pdf.lineTo(X(cmd[1]), Y(cmd[2]));
        break;
      case 'C':
        pdf.curveTo(X(cmd[1]), Y(cmd[2]), X(cmd[3]), Y(cmd[4]), X(cmd[5]), Y(cmd[6]));
        break;
      case 'Q': {
        const [, cx, cy, endX, endY] = cmd;
        pdf.curveTo(
          X((lastX + 2 * cx) / 3),
          Y((lastY + 2 * cy) / 3),
          X((endX + 2 * cx) / 3),
          Y((endY + 2 * cy) / 3),
          X(endX),
          Y(endY),
        );
        break;
      }
      case 'Z':
        pdf.close();
        continue;
    }
    lastX = Number(cmd.at(-2));
    lastY = Number(cmd.at(-1));
  }
  if (mark.kind === 'type') pdf.fill();
  else pdf.stroke();
  pdf.restoreGraphicsState();
}

async function qrImage(letter: Mailing) {
  if (!letter.barcode) return null;
  const { default: QRCode } = await import('qrcode');
  const qr = await QRCode.toDataURL(qrPayload(letter.barcode, letter.trackingUrl), {
    margin: 0,
    errorCorrectionLevel: 'M',
    width: 320,
  });
  return { qr, code: letter.barcode };
}

export async function previewPages(letter: Mailing) {
  const { jsPDF } = await import('jspdf');
  const window = await qrImage(letter).catch(() => null);
  return layout(new jsPDF({ format: 'a4', unit: 'mm' }), letter, window || undefined);
}
export async function createPdf(documents: Mailing[]) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ creator: 'CollaBrains Office', title: 'CollaBrains Office' });
  let first = true;
  for (const letter of documents) {
    // Eén QR per poststuk; mislukt de QR-generator, dan drukt de brief gewoon
    // zonder code af in plaats van helemaal niet.
    const window = await qrImage(letter).catch(() => null);
    for (const sheet of layout(pdf, letter, window || undefined)) {
      if (!first) pdf.addPage('a4');
      first = false;
      if (letter.proof) {
        pdf.setTextColor(152, 65, 64);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.text('PROEFDRUK / TESTDRUCK   -   NIET VERZENDEN / NICHT VERSENDEN', 105, 10, {
          align: 'center',
        });
      }
      pdf.setDrawColor(170);
      pdf.setLineWidth(0.12);
      pdf.line(4, 105, 8, 105);
      pdf.line(4, 210, 8, 210);
      for (const line of sheet.lines) {
        pdf.setFont('helvetica', line.bold ? 'bold' : 'normal');
        pdf.setFontSize(line.size);
        pdf.setTextColor(line.muted ? 95 : 28);
        pdf.text(line.text, line.x, line.y);
      }
      if (sheet.signature) drawSignature(pdf, sheet.signature);
    }
  }
  return pdf;
}
export async function downloadPdf(documents: Mailing[], name = 'CollaBrains Office') {
  const doc = await createPdf(documents);
  doc.save(`${name.replace(/[^\p{L}\p{N}. -]/gu, '').slice(0, 80) || 'Office'}.pdf`);
}
