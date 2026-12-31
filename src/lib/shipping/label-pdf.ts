// Onze eigen label, A6 staand (105 × 148 mm): past op een labelvel, in een
// vensterenvelop en op een thermische 4×6-printer. Alleen nodig als de
// vervoerder geen kant-en-klare PDF levert; anders linken we die.
import { qrPayload } from './barcode';

export type LabelPdfInput = {
  barcode: string;
  orderNumber: string;
  recipientName: string;
  recipientAddress: string;
  recipientCountry: string;
  senderName: string;
  senderAddress: string;
  carrier: string;
  method: string;
  pageCount: number;
  tracking?: string | null;
  trackingUrl?: string | null;
  test?: boolean;
};

export async function labelPdf(input: LabelPdfInput) {
  const { jsPDF } = await import('jspdf');
  const { default: QRCode } = await import('qrcode');
  const pdf = new jsPDF({ format: [105, 148], unit: 'mm' });
  const qr = await QRCode.toDataURL(qrPayload(input.barcode, input.trackingUrl), {
    margin: 0,
    errorCorrectionLevel: 'M',
    width: 400,
  });
  pdf.setProperties({ creator: 'CollaBrains Office', title: `Label ${input.orderNumber}` });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('CollaBrains Office', 8, 11);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(90);
  pdf.text(`${input.carrier} · ${input.method}`, 8, 16);
  if (input.test) {
    pdf.setTextColor(152, 65, 64);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('TEST / PROEF — NIET VERZENDEN', 8, 21);
    pdf.setTextColor(28);
    pdf.setFont('helvetica', 'normal');
  }
  pdf.addImage(qr, 'PNG', 70, 8, 27, 27);
  pdf.setFontSize(6.5);
  pdf.setTextColor(28);
  pdf.text(input.barcode, 97, 39, { align: 'right' });
  if (input.tracking) pdf.text(`T&T ${input.tracking}`, 97, 43, { align: 'right' });

  // Ontvanger: groot en vet, zoals op elk poststuk.
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  const name = pdf.splitTextToSize(input.recipientName, 88) as string[];
  pdf.text(name.slice(0, 2), 8, 55);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  const lines = input.recipientAddress.split('\n').filter(Boolean);
  const country = input.recipientCountry === 'DE' ? 'DUITSLAND' : 'NEDERLAND';
  const address = pdf.splitTextToSize([...lines, country].join('\n'), 88) as string[];
  pdf.text(address.slice(0, 7), 8, 55 + name.slice(0, 2).length * 6 + 3);

  // Afzender: klein onderaan, zodat een retourzending terugkomt.
  pdf.setDrawColor(200);
  pdf.line(8, 118, 97, 118);
  pdf.setFontSize(6.5);
  pdf.setTextColor(90);
  const sender = pdf.splitTextToSize(
    [input.senderName, input.senderAddress.replace(/\n/g, ', ')].join(' · '),
    88,
  ) as string[];
  pdf.text(sender.slice(0, 3), 8, 124);
  pdf.setTextColor(28);
  pdf.setFontSize(7);
  pdf.text(
    `${input.orderNumber} · ${input.pageCount} ${input.pageCount === 1 ? 'pagina' : "pagina's"} · code ${input.barcode}`,
    8,
    140,
  );
  return pdf;
}

export async function labelBuffer(input: LabelPdfInput) {
  return Buffer.from((await labelPdf(input)).output('arraybuffer'));
}
