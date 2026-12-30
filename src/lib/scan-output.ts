import type { Worker } from 'tesseract.js';
import type { ScanPage } from './scan-pages';

export type Recognition = {
  text: string;
  missing: number[];
  perPage: string[];
  /**
   * Aanwezig als de tekst (deels) op de server herkend is: de pagina's staan daar
   * dan tijdelijk en de gebruiker beslist of ze in het archief blijven (#81).
   */
  archive?: { taskId: string; pages: number };
};

/** One same-origin OCR worker for a complete batch. Original PDF text is safe to reuse only on uncropped pages. */
export async function recognizePages(
  pages: ScanPage[],
  report: (page: number, progress: number) => void,
  signal: AbortSignal,
): Promise<Recognition> {
  let worker: Worker | undefined;
  let index = 0;
  const lines: string[] = [];
  const missing: number[] = [];
  const progress = (fraction: number) =>
    report(index + 1, Math.round((100 * (index + fraction)) / pages.length));
  try {
    for (const page of pages) {
      signal.throwIfAborted();
      progress(0);
      let text = page.crop ? '' : page.sourceText;
      if (!text) {
        if (!worker) {
          const { createWorker } = await import('tesseract.js');
          signal.throwIfAborted();
          worker = await createWorker(['nld', 'deu'], 1, {
            workerPath: `${location.origin}/api/resources/worker.min.js`,
            corePath: `${location.origin}/api/resources`,
            langPath: `${location.origin}/languages`,
            workerBlobURL: false,
            logger: (message) => {
              if (message.status === 'recognizing text' && !signal.aborted)
                progress(0.2 + message.progress * 0.8);
            },
          });
        }
        signal.throwIfAborted();
        const current = worker;
        // Abort a running recognition without leaving an unhandled promise during worker startup.
        text = await new Promise<string>((resolve, reject) => {
          const abort = () => reject(new DOMException('Cancelled', 'AbortError'));
          signal.addEventListener('abort', abort, { once: true });
          current
            .recognize(page.image)
            .then((result) => resolve(result.data.text.trim()), reject)
            .finally(() => signal.removeEventListener('abort', abort));
        });
      }
      if (!text) missing.push(index + 1);
      lines.push(text);
      progress(1);
      index++;
    }
    return { text: lines.map((l) => l.trim()).join('\n\n').trim(), missing, perPage: lines.map((l) => l.trim()) };
  } finally {
    if (worker) await worker.terminate();
  }
}

export async function buildScanPdf(pages: ScanPage[], signal: AbortSignal) {
  const { jsPDF } = await import('jspdf');
  let pdf: InstanceType<typeof jsPDF> | undefined;
  for (const page of pages) {
    signal.throwIfAborted();
    const data = new Uint8Array(await page.image.arrayBuffer());
    // Read the already encoded JPEG dimensions without allocating a second full-size canvas.
    const size = new Image();
    const url = URL.createObjectURL(page.image);
    try {
      size.src = url;
      await size.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    const { naturalWidth: width, naturalHeight: height } = size;
    const orientation = width > height ? 'landscape' : 'portrait';
    if (!pdf) pdf = new jsPDF({ format: 'a4', unit: 'mm', orientation, compress: true });
    else pdf.addPage('a4', orientation);
    const sheet = pdf.internal.pageSize;
    const scale = Math.min(sheet.getWidth() / width, sheet.getHeight() / height);
    pdf.addImage(
      data,
      'JPEG',
      (sheet.getWidth() - width * scale) / 2,
      (sheet.getHeight() - height * scale) / 2,
      width * scale,
      height * scale,
      page.id,
    );
  }
  signal.throwIfAborted();
  if (!pdf) throw new Error('empty');
  return new File([pdf.output('blob')], 'CollaBrains-scan.pdf', { type: 'application/pdf' });
}
