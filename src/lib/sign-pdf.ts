// Client-only hulpjes voor "pdf ondertekenen". De pdf verlaat de browser niet:
// pdf.js tekent de pagina op een canvas, wij zetten de handtekening erop en
// pdf-lib schrijft hem terug in het originele bestand — de tekst in de pdf
// blijft dus scherp en selecteerbaar, in plaats van dat we pagina's als plaatje
// platdrukken.
import { Ink, svgPath, type Mark } from './signature';
import { MARK_RATIO, pdfRectForMark } from './sign';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

let pdfjs: PdfJs | null = null;
export async function pdfjsLib(): Promise<PdfJs> {
  if (!pdfjs) {
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/api/resources/pdf.worker.min.mjs';
  }
  return pdfjs;
}

export type OpenedPdf = {
  doc: import('pdfjs-dist/legacy/build/pdf.mjs').PDFDocumentProxy;
  pages: { width: number; height: number }[];
};

/** Opent de pdf en onthoudt de weergavemaat per pagina (schaal 1 = punten). */
export async function openPdf(bytes: Uint8Array): Promise<OpenedPdf> {
  const lib = await pdfjsLib();
  const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: true })
    .promise;
  const pages: { width: number; height: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const viewport = (await doc.getPage(n)).getViewport({ scale: 1 });
    pages.push({ width: viewport.width, height: viewport.height });
  }
  return { doc, pages };
}

/** Tekent één pagina op een canvas, groot genoeg voor een scherp beeld. */
export async function renderPage(
  doc: OpenedPdf['doc'],
  pageNumber: number,
  cssWidth: number,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const unit = page.getViewport({ scale: 1 });
  const scale = Math.min(2.5, Math.max(0.6, (cssWidth * (window.devicePixelRatio || 1)) / unit.width));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  return { canvas, width: viewport.width, height: viewport.height };
}

/**
 * De handtekening als png. We bouwen dezelfde paden als `InkMark` in de
 * Briefstudio, maar rasteren ze: pdf-lib kan geen svg tekenen, en een png met
 * transparante achtergrond plakt netjes op papier.
 */
export async function markPng(mark: Mark): Promise<Uint8Array> {
  const scale = 3;
  const width = 600 * scale;
  const height = Math.round(180 * scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 180" width="${width}" height="${height}"><path d="${svgPath(
    mark.commands,
  )}" fill="none" stroke="${Ink[mark.ink]}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const image = new Image();
  image.width = width;
  image.height = height;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('mark'));
    image.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('png');
  return new Uint8Array(await blob.arrayBuffer());
}

export type PlacedMark = {
  page: number;
  /** Verhoudingen binnen de weergave van die pagina. */
  x: number;
  y: number;
  width: number;
};

export type ExportOptions = {
  marks: PlacedMark[];
  mark: Mark;
  /** Gratis exemplaren dragen een voetregel; betaald is schoon. */
  watermark: string | null;
  /** Weergavemaat (schaal 1) per pagina, voor de draaiing. */
  pages: { width: number; height: number }[];
  /** De rotatiematrices van pdf.js per pagina, zodat /Rotate 90 ook klopt. */
  transforms: number[][];
  title?: string;
};

/** Schrijft de handtekeningen in het originele pdf en geeft het bestand terug. */
export async function signedPdf(bytes: Uint8Array, options: ExportOptions): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, degrees, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const png = await markPng(options.mark);
  const image = await pdf.embedPng(png);
  const pages = pdf.getPages();

  for (const placed of options.marks) {
    const page = pages[placed.page];
    const view = options.pages[placed.page];
    if (!page || !view) continue;
    const rect = pdfRectForMark(options.transforms[placed.page], view.width, view.height, {
      x: placed.x,
      y: placed.y,
      width: placed.width,
    });
    page.drawImage(image, {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      rotate: degrees(rect.rotate),
      opacity: 1,
    });
  }
  if (options.title) pdf.setTitle(options.title);

  if (options.watermark) {
    const last = pages.length - 1;
    const page = pages[last];
    const view = options.pages[last];
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const size = 8;
    const text = options.watermark;
    const width = font.widthOfTextAtSize(text, size);
    const rect = pdfRectForMark(options.transforms[last], view.width, view.height, {
      x: 0.5 - width / (2 * view.width),
      y: 1 - 18 / view.height,
      width: width / view.width,
    });
    page.drawText(text, {
      x: rect.x,
      y: rect.y,
      size,
      font,
      color: rgb(0.45, 0.45, 0.5),
      rotate: degrees(rect.rotate),
    });
  }

  return pdf.save();
}

/** Downloadt de bytes als bestand, zonder tussenstap op onze server. */
export function download(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** `contract.pdf` → `contract-ondertekend.pdf`. */
export function signedName(name: string, de: boolean) {
  const base = name.replace(/\.pdf$/i, '') || 'document';
  return `${base}-${de ? 'unterschrieben' : 'ondertekend'}.pdf`;
}

export { MARK_RATIO };
