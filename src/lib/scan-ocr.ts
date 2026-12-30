import { recognizeArchivedPage } from './archive';

/**
 * Tekstherkenning van meerdere scanpagina's via Paperless.
 *
 * Twee dingen die de vorige, sequentiële lus niet deed:
 *
 * 1. **Meerdere pagina's tegelijk.** Elke pagina wacht tot Paperless klaar is met
 *    OCR'en (tot 75 s). Sequentiëel kon één aanvraag met tien pagina's twaalf
 *    minuten bezet zijn. Hier werken er `PAPERLESS_OCR_CONCURRENCY` pagina's
 *    tegelijk (standaard 2 — bewust laag, het is andermans CPU).
 * 2. **Deels slagen is een resultaat.** Faalt pagina 5, dan leveren we de tekst van
 *    de andere pagina's en melden we welke misgingen; de client herkent die zelf
 *    lokaal. Voorheen gooide één mislukte pagina het werk van alle andere weg.
 *
 * De tijdbudget-regel (`PAPERLESS_OCR_BUDGET_MS`) start geen nieuwe pagina's meer
 * zodra het budget op is; pagina's die al lopen maken ze af.
 */

export type ScanPageInput = { name: string; type: string; buffer: Buffer };

export type PageOutcome =
  | { page: number; ok: true; text: string; documentId: number | null; deduped: boolean }
  | { page: number; ok: false; reason: string };

export type ScanOcrResult = {
  pages: PageOutcome[];
  /** 1-based paginanummers die geen tekst opleverden. */
  failed: number[];
};

const DEFAULT_CONCURRENCY = 2;
const MAX_CONCURRENCY = 6;
const DEFAULT_BUDGET_MS = 180_000;

function intFromEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = Number.parseInt((raw ?? '').trim(), 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Aantal pagina's dat tegelijk bij Paperless mag lopen (1–6, standaard 2). */
export function ocrConcurrency(): number {
  return intFromEnv(process.env.PAPERLESS_OCR_CONCURRENCY, DEFAULT_CONCURRENCY, 1, MAX_CONCURRENCY);
}

/** Totale tijd die één aanvraag aan nieuwe pagina's mag besteden (standaard 3 min). */
export function ocrBudgetMs(): number {
  return intFromEnv(process.env.PAPERLESS_OCR_BUDGET_MS, DEFAULT_BUDGET_MS, 5_000, 600_000);
}

export async function recognizeScanPages(
  userId: string,
  pages: ScanPageInput[],
  options: { concurrency?: number; budgetMs?: number; now?: () => number } = {},
): Promise<ScanOcrResult> {
  const concurrency = Math.max(1, options.concurrency ?? ocrConcurrency());
  const budgetMs = options.budgetMs ?? ocrBudgetMs();
  const now = options.now ?? Date.now;
  const startedAt = now();

  const outcomes: PageOutcome[] = new Array(pages.length);
  let next = 0;

  const worker = async () => {
    for (;;) {
      const index = next++;
      if (index >= pages.length) return;
      const page = index + 1;
      if (now() - startedAt > budgetMs) {
        outcomes[index] = { page, ok: false, reason: 'budget' };
        continue;
      }
      try {
        const result = await recognizeArchivedPage(userId, pages[index]);
        outcomes[index] = result.ok
          ? { page, ok: true, text: result.text, documentId: result.documentId, deduped: result.deduped }
          : { page, ok: false, reason: result.reason };
      } catch (error) {
        // Eén kapotte pagina mag de andere niet meeslepen.
        outcomes[index] = {
          page,
          ok: false,
          reason: error instanceof Error ? error.message.slice(0, 120) : 'onbekende fout',
        };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, pages.length) }, worker));

  const failed = outcomes.filter((o) => !o.ok).map((o) => o.page);
  return { pages: outcomes, failed };
}
