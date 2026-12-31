import type { CornerPoints, ScanicImageSource } from 'scanic';

export const PAGE_LIMIT = 10;
/**
 * Wat een scanner zonder Premium mag: één pagina. Genoeg om te voelen wat de
 * scanner doet (en om één pagina naar pdf te zetten), te weinig om het
 * betaalde werk — tien pagina's, server-OCR en het archief — weg te geven.
 */
export const DEMO_PAGE_LIMIT = 1;
export const FILE_LIMIT = 12 * 1024 * 1024;
export const SCAN_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf';
export type ScanFilter = 'color' | 'gray' | 'mono';
export type PageEdits = { crop: CornerPoints | null; turns: number; filter: ScanFilter };
export type ScanPage = PageEdits & {
  id: string;
  // Keep compressed, downsampled originals for non-destructive edits. Never keep a stack of canvases.
  original: Blob;
  sourceText: string;
  width: number;
  height: number;
  image: Blob;
  thumbnail: string;
};

const LONG_EDGE = 2200;
export const cornerKeys = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}
function release(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 1;
}

export async function blobCanvas(blob: Blob, heic = false) {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(blob);
  } catch {
    // Safari can render HEIC natively even on releases that lack createImageBitmap for this format.
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
    } catch {
      if (!heic) throw new Error('image');
      const { heicTo } = await import('heic-to/csp');
      source = await heicTo({ blob, type: 'bitmap' });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const { width, height } = source;
    if (Math.min(width, height) < 20 || width * height > 65_000_000) throw new Error('dimension');
    const scale = Math.min(1, LONG_EDGE / Math.max(width, height));
    const { ctx, canvas } = surface(width * scale, height * scale);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    if ('close' in source) source.close();
  }
}

function jpeg(canvas: HTMLCanvasElement, quality = 0.92) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('canvas'));
      },
      'image/jpeg',
      quality,
    ),
  );
}

/** Classical detector only: no remote model or document uploads, including during camera preview. */
export async function detectPage(image: ScanicImageSource, width: number, height: number, live = false) {
  try {
    const { scanDocument } = await import('scanic');
    const result = await scanDocument(image, {
      mode: 'detect',
      detector: 'classical',
      maxProcessingDimension: live ? 460 : 860,
      minDetectionConfidence: live ? 0.65 : 0.55,
      enableDetectionCascade: !live,
    });
    const quad = result.corners;
    if (!result.success || !quad) return null;
    const points = cornerKeys.map((key) => quad[key]);
    const twiceArea = points.reduce((sum, p, i) => {
      const next = points[(i + 1) % 4];
      return sum + p.x * next.y - next.x * p.y;
    }, 0);
    // A logo, photo or a block of text in a page is not the sheet of paper.
    const coverage = Math.abs(twiceArea) / (2 * width * height);
    if (!Number.isFinite(coverage) || coverage < (live ? 0.25 : 0.36) || coverage > 0.975) return null;
    return quad;
  } catch {
    return null;
  }
}

function applyTone(canvas: HTMLCanvasElement, filter: ScanFilter) {
  if (filter === 'color') return;
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const { data } = pixels;
  const stride = width + 1;
  // Integral-image adaptive threshold: keep the writing legible even under a phone shadow.
  const integral = filter === 'mono' ? new Uint32Array(stride * (height + 1)) : null;
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      data[i] = data[i + 1] = data[i + 2] = lum;
      if (integral) {
        row += lum;
        integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
      }
    }
  }
  if (integral) {
    const radius = Math.max(12, Math.floor(width / 55));
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius),
        y1 = Math.min(height, y + radius + 1);
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius),
          x1 = Math.min(width, x + radius + 1);
        const sum =
          integral[y1 * stride + x1] -
          integral[y0 * stride + x1] -
          integral[y1 * stride + x0] +
          integral[y0 * stride + x0];
        const i = (y * width + x) * 4;
        const ink = data[i] < 44 || (data[i] + 12) * (x1 - x0) * (y1 - y0) < sum * 0.94;
        data[i] = data[i + 1] = data[i + 2] = ink ? 0 : 255;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

async function renderPage(original: HTMLCanvasElement, edits: PageEdits, full: Blob) {
  let page = original;
  try {
    if (edits.crop) {
      const { extractDocument } = await import('scanic');
      const result = await extractDocument(original, edits.crop, { output: 'canvas' });
      if (
        !result.success ||
        !(result.output instanceof HTMLCanvasElement) ||
        Math.min(result.output.width, result.output.height) < 20
      )
        throw new Error('crop');
      page = result.output;
    }
    if (edits.turns) {
      const sideways = edits.turns % 2;
      const { canvas, ctx } = surface(
        sideways ? page.height : page.width,
        sideways ? page.width : page.height,
      );
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((edits.turns * Math.PI) / 2);
      ctx.drawImage(page, -page.width / 2, -page.height / 2);
      if (page !== original) release(page);
      page = canvas;
    }
    applyTone(page, edits.filter);
    const scale = 170 / Math.max(page.width, page.height);
    const thumb = surface(page.width * scale, page.height * scale);
    thumb.ctx.drawImage(page, 0, 0, thumb.canvas.width, thumb.canvas.height);
    const thumbnail = thumb.canvas.toDataURL('image/jpeg', 0.8);
    release(thumb.canvas);
    const image = page === original && edits.filter === 'color' ? full : await jpeg(page);
    return { thumbnail, image };
  } finally {
    if (page !== original) release(page);
    release(original);
  }
}

export async function editScan(page: ScanPage, patch: Partial<PageEdits>): Promise<ScanPage> {
  const next = { ...page, ...patch };
  return { ...next, ...(await renderPage(await blobCanvas(page.original), next, page.original)) };
}

async function newPage(
  input: HTMLCanvasElement,
  detect: boolean,
  text = '',
  known?: CornerPoints | null,
): Promise<ScanPage> {
  const { width, height } = input;
  const original = await jpeg(input, 0.95);
  const source = { original, sourceText: text, width, height, id: crypto.randomUUID() };
  const edits: PageEdits = {
    filter: 'color',
    turns: 0,
    crop: known || (detect ? await detectPage(input, width, height) : null),
  };
  try {
    return { ...source, ...edits, ...(await renderPage(input, edits, original)) };
  } catch {
    // A perspective correction must never cost the user their original shot.
    edits.crop = null;
    return { ...source, ...edits, ...(await renderPage(await blobCanvas(original), edits, original)) };
  }
}

export async function photograph(video: HTMLVideoElement, quad: CornerPoints | null) {
  const w = video.videoWidth,
    h = video.videoHeight;
  if (!w || !h) throw new Error('camera');
  const s = Math.min(1, LONG_EDGE / Math.max(w, h));
  const { ctx, canvas } = surface(w * s, h * s);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const crop = quad && s === 1 ? quad : null;
  return newPage(canvas, true, '', crop);
}

export async function importPages(
  files: File[],
  remaining: number,
  signal: AbortSignal,
  /**
   * Meldt hoeveel pagina's van een pdf niet meekwamen omdat de limiet vol was.
   * De scanner vertelt dat aan de gebruiker: zonder abonnement is dat de grens
   * van de demo, met abonnement de grens van tien pagina's.
   */
  onTrim?: (skipped: number) => void,
) {
  if (!files.length || files.length > remaining) throw new Error('page_count');
  const pages: ScanPage[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    if (file.size > FILE_LIMIT) throw new Error('file_size');
    if (pages.length >= remaining) throw new Error('page_count');
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdf.GlobalWorkerOptions.workerSrc = '/api/resources/pdf.worker.min.mjs';
      const task = pdf.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false,
        useSystemFonts: true,
      });
      try {
        const doc = await task.promise;
        const take = Math.min(doc.numPages, remaining - pages.length);
        if (take < doc.numPages) onTrim?.(doc.numPages - take);
        for (let p = 1; p <= take; p++) {
          signal.throwIfAborted();
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          const text = content.items
            .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
            .join('')
            .trim();
          const size = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: LONG_EDGE / Math.max(size.width, size.height) });
          const { canvas, ctx } = surface(viewport.width, viewport.height);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
          pages.push(await newPage(canvas, false, text));
          page.cleanup();
        }
      } finally {
        await task.destroy();
      }
    } else {
      const heic = /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]$/i.test(file.type);
      if (
        !heic &&
        !/^image\/(jpeg|png|webp)$/i.test(file.type) &&
        !(file.type === '' && /\.(jpe?g|png|webp)$/i.test(file.name))
      )
        throw new Error('file_type');
      pages.push(await newPage(await blobCanvas(file, heic), true));
    }
  }
  return pages;
}
