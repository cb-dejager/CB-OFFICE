import { and, eq, lt } from 'drizzle-orm';
import { db } from '@/db';
import { scanTasks } from '@/db/schema';
import { recognizeScanPages, type ScanPageInput, type PageOutcome } from './scan-ocr';

/**
 * Scanopdrachten leven in PostgreSQL, niet in het geheugen van het proces: de POST
 * maakt een rij en antwoordt meteen met 202, het werk loopt daarna door (via
 * `after()` in de route), en de client pollt tot de rij klaar is. Zo werkt het ook
 * met meerdere replica's achter de proxy, en overleeft een poll een herstart van
 * het proces waarin de taak begon.
 */
// Kort: de rij bevat de herkende tekst. De client heeft hem binnen ~3 minuten op,
// daarna is er geen reden om de tekst nog te bewaren (zie #81: OCR is tijdelijk).
export const SCAN_TASK_TTL_MS = 15 * 60 * 1000;

type StoredResult = { pages: PageOutcome[]; failed: number[] };

export type ScanTaskView =
  | { ok: false; reason: 'not-found' }
  | { ok: true; status: 'pending'; pageCount: number }
  | { ok: true; status: 'failed'; reason: string }
  | { ok: true; status: 'done'; pages: PageOutcome[]; failed: number[] };

export async function createScanTask(userId: string, pageCount: number): Promise<string> {
  // Oude rijen opruimen kost één query en houdt de tabel klein.
  await db.delete(scanTasks).where(lt(scanTasks.createdAt, new Date(Date.now() - SCAN_TASK_TTL_MS)));
  const [row] = await db
    .insert(scanTasks)
    .values({ userId, pageCount })
    .returning({ id: scanTasks.id });
  return row.id;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Status van een taak — alleen voor de gebruiker die hem startte. */
export async function readScanTask(userId: string, id: string): Promise<ScanTaskView> {
  // Zonder deze controle belandt een niet-UUID in de query en antwoordt Postgres met
  // een fout (22P02) — dat werd een 500 in plaats van een nette 404.
  if (!UUID.test(id)) return { ok: false, reason: 'not-found' };
  const [row] = await db
    .select()
    .from(scanTasks)
    .where(and(eq(scanTasks.id, id), eq(scanTasks.userId, userId)))
    .limit(1);
  if (!row) return { ok: false, reason: 'not-found' };
  if (row.status === 'pending') return { ok: true, status: 'pending', pageCount: row.pageCount };
  if (row.status === 'failed') return { ok: true, status: 'failed', reason: row.error ?? 'unknown' };
  const stored = (row.result ?? { pages: [], failed: [] }) as StoredResult;
  return { ok: true, status: 'done', pages: stored.pages ?? [], failed: stored.failed ?? [] };
}

async function finishTask(id: string, values: Partial<typeof scanTasks.$inferInsert>) {
  await db
    .update(scanTasks)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(scanTasks.id, id));
}

/**
 * Voert de taak uit. Wordt na het antwoord aangeroepen (`after()`), dus de client
 * heeft zijn 202 al. Fouten worden in de rij vastgelegd, niet gegooid: er is geen
 * request meer om ze aan te melden.
 */
export async function runScanTask(id: string, userId: string, pages: ScanPageInput[]): Promise<void> {
  try {
    const result = await recognizeScanPages(userId, pages);
    const succeeded = result.pages.some((page) => page.ok);
    if (!succeeded) {
      const first = result.pages.find((page) => !page.ok);
      await finishTask(id, { status: 'failed', error: first && !first.ok ? first.reason : 'empty' });
      return;
    }
    await finishTask(id, { status: 'done', result: { pages: result.pages, failed: result.failed } });
  } catch (error) {
    await finishTask(id, {
      status: 'failed',
      error: error instanceof Error ? error.message.slice(0, 120) : 'onbekende fout',
    });
  }
}

/** De tekst zoals de client hem gebruikt: alleen de pagina's die iets opleverden. */
export function joinedText(pages: PageOutcome[]): string {
  return pages
    .map((page) => (page.ok ? page.text.trim() : ''))
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 30000);
}
