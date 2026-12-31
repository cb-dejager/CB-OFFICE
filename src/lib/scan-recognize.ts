'use client';

// Tekstherkenning met twee sporen:
//   1. Pagina's met een tekstlaag (originele PDF) → direct hergebruiken, gratis en foutloos.
//   2. Foto/scanpagina's → POST /api/scan/recognize (Paperless-OCR op jullie ICT).
//      Dat antwoordt met 202 + taskId; hieronder wordt gepolld tot de taak klaar is.
//      Faalt dat (geen Paperless, timeout, offline, 401/403) → lokale tesseract.
// Demo-accounts (server 403) vallen automatisch terug op tesseract.

import type { ScanPage } from './scan-pages';
import { recognizePages, type Recognition } from './scan-output';

type ServerPages = {
  text?: string;
  pages?: { text: string }[];
  taskId?: string;
  temporary?: boolean;
};

const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 190_000;

/**
 * POST de pagina's en wacht op de taak door te pollen. Geeft `null` terug als het
 * serverspoor niet lukt (401/403/404/503, netwerk, of te lang bezig) — de aanroeper
 * valt dan terug op lokale herkenning. Een taak die deels slaagde komt hier wél
 * terug: pagina's zonder tekst worden verderop lokaal herkend.
 *
 * De pagina's staan op de server alleen tijdelijk (zie `archive` in het resultaat):
 * de gebruiker kiest daarna of ze in het archief blijven.
 */
async function recognizeOnServer(
  form: FormData,
  signal: AbortSignal,
  report: (page: number, progress: number) => void,
): Promise<ServerPages | null> {
  const res = await fetch('/api/scan/recognize', { method: 'POST', body: form, signal });
  if (!res.ok && res.status !== 202) return null;
  const started = (await res.json()) as { taskId?: string; pages?: number };
  if (!started.taskId) return null;
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  for (;;) {
    if (signal.aborted) throw new DOMException('Afgebroken', 'AbortError');
    if (Date.now() > deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const poll = await fetch(`/api/scan/recognize?taskId=${encodeURIComponent(started.taskId)}`, {
      signal,
      cache: 'no-store',
    });
    if (poll.status === 202) {
      report(1, 40);
      continue;
    }
    if (!poll.ok) return null;
    const data = (await poll.json()) as { status?: string; reason?: string } & ServerPages;
    if (data.status === 'done') return { ...data, taskId: started.taskId };
    if (data.status === 'failed') return null;
    return null;
  }
}

export async function recognizePagesSmart(
  pages: ScanPage[],
  report: (page: number, progress: number) => void,
  signal: AbortSignal,
  /**
   * `server: false` slaat het serverspoor over. Gebruikt de scanner zolang de
   * gebruiker geen Premium heeft: dan herkent tesseract in het tabblad en
   * verlaat de pagina het apparaat niet (de route antwoordt anders met 402).
   */
  options: { server?: boolean } = {},
): Promise<Recognition> {
  const useServer = options.server !== false;
  let archive: Recognition['archive'] | undefined;
  // Split visuele pagina's (foto/bijsneden) en hergebruik paginatekst waar het mag.
  const visual: number[] = [];
  const results: (string | null)[] = pages.map(() => null);
  pages.forEach((page, index) => {
    if (page.crop) visual.push(index);
    else if (page.sourceText) results[index] = page.sourceText;
    else visual.push(index);
  });

  if (visual.length > 0 && useServer) {
    const form = new FormData();
    visual.forEach((pageIndex, position) => {
      const blob = pages[pageIndex].image;
      const type = blob.type || 'image/jpeg';
      const ext = type.includes('png') ? 'png' : type.includes('tiff') ? 'tiff' : 'jpg';
      form.append('files', new File([blob], `scan-${position + 1}.${ext}`, { type }));
    });
    report(1, 10);
    try {
      const data = await recognizeOnServer(form, signal, report);
      if (data) {
        if (data.taskId && data.temporary !== false) archive = { taskId: data.taskId, pages: visual.length };
        if (Array.isArray(data.pages) && data.pages.length === visual.length) {
          visual.forEach((pageIndex, position) => {
            results[pageIndex] = (data.pages![position]?.text ?? '').trim() || null;
          });
        } else if (typeof data.text === 'string' && data.text.trim()) {
          // Gedeelde OCR-tekst zonder pagina-splitsing: wijs alles toe aan het eerste visuele page.
          visual.forEach((pageIndex, position) => {
            results[pageIndex] = position === 0 ? data.text!.trim() : '';
          });
        }
      }
      report(pages.length, 90);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      // Serverspoor faalde — lokale herkenning hieronder.
    }
  }

  // Lokale fallback voor alles wat (nog) geen tekst heeft.
  const missingIndexes = results.map((text, index) => (text === null ? index : -1)).filter((i) => i >= 0);
  if (missingIndexes.length > 0) {
    const subset = missingIndexes.map((i) => pages[i]);
    const base = pages.length - missingIndexes.length;
    const recognized = await recognizePages(subset, (page, percent) => {
      report(base + page, Math.min(99, percent));
    }, signal);
    missingIndexes.forEach((pageIndex, position) => {
      results[pageIndex] = (recognized.perPage[position] ?? '').trim() || null;
    });
    report(pages.length, 100);
  }

  report(pages.length, 100);
  const merged = results.map((text) => (text ?? '').trim()).filter(Boolean).join('\n\n').slice(0, 30000);
  const missing = results.map((text, index) => (text?.trim() ? -1 : index + 1)).filter((n) => n > 0);
  return { text: merged, missing, perPage: results.map((text) => (text ?? '').trim()), archive };
}
