import { and, eq, lt } from 'drizzle-orm';
import { db } from '@/db';
import { scanTasks } from '@/db/schema';
import { deleteArchivedDocuments, keepArchivedDocuments } from './paperless';
import { recognizeScanPages, type ScanPageInput, type PageOutcome } from './scan-ocr';

/**
 * Scanopdrachten leven in PostgreSQL, niet in het geheugen van het proces: de POST
 * maakt een rij en antwoordt meteen met 202, het werk loopt daarna door (via
 * `after()` in de route), en de client pollt tot de rij klaar is. Zo werkt het ook
 * met meerdere replica's achter de proxy, en overleeft een poll een herstart van
 * het proces waarin de taak begon.
 */
// Kort: de rij bevat de herkende tekst en de id's van de tijdelijke Paperless-
// documenten. De client heeft de tekst binnen ~3 minuten op; daarna is er geen
// reden om hem nog te bewaren. De documenten zelf gaan bij het opruimen mee (#81:
// scannen is tijdelijk, bewaren is een expliciete keuze).
export const SCAN_TASK_TTL_MS = 15 * 60 * 1000;

type StoredResult = { pages: PageOutcome[]; failed: number[] };

export type ScanTaskView =
  | { ok: false; reason: 'not-found' }
  | { ok: true; status: 'pending'; pageCount: number }
  | { ok: true; status: 'failed'; reason: string }
  | { ok: true; status: 'done'; pages: PageOutcome[]; failed: number[] };

/** Zet een nieuwe opdracht klaar. Het opruimen van oude opdrachten gebeurt in
 *  `purgeExpiredScans`, na het antwoord — daar hoort ook een Paperless-verwijdering
 *  bij en die mag de klant niet laten wachten. */
export async function createScanTask(userId: string, pageCount: number): Promise<string> {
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

/** De tijdelijke Paperless-documenten die bij deze opdracht horen. */
function documentIdsOf(pages: PageOutcome[]): number[] {
  const ids = pages.map((page) => (page.ok ? page.documentId : null));
  return [...new Set(ids.filter((id): id is number => typeof id === 'number' && Number.isFinite(id)))];
}

async function documentIdsOfTask(userId: string, id: string): Promise<number[] | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select({ result: scanTasks.result })
    .from(scanTasks)
    .where(and(eq(scanTasks.id, id), eq(scanTasks.userId, userId)))
    .limit(1);
  if (!row) return null;
  const stored = (row.result ?? { pages: [] }) as StoredResult;
  return documentIdsOf(stored.pages ?? []);
}

export type ScanTaskDecision =
  | { ok: true; documents: number[]; skipped: number[] }
  | { ok: false; reason: 'not-found' };

/**
 * "Bewaar in archief" (#81): de tijdelijke tag gaat eraf, het document blijft.
 * De rij zelf blijft staan (met `kept`) zodat het opruimen de documenten met rust
 * laat; de tekst verdwijnt na het kwartier alsnog.
 */
export async function keepScanTask(userId: string, id: string): Promise<ScanTaskDecision> {
  const documentIds = await documentIdsOfTask(userId, id);
  if (!documentIds) return { ok: false, reason: 'not-found' };
  const result = await keepArchivedDocuments(userId, documentIds);
  await db
    .update(scanTasks)
    .set({ kept: true, updatedAt: new Date() })
    .where(and(eq(scanTasks.id, id), eq(scanTasks.userId, userId)));
  return { ok: true, documents: result.done, skipped: result.skipped };
}

/**
 * "Verwijder nu": de tijdelijke documenten gaan meteen weg, en de rij ook — met de
 * herkende tekst erin. Wat de gebruiker niet bewaart, bewaren wij niet.
 */
export async function discardScanTask(userId: string, id: string): Promise<ScanTaskDecision> {
  const documentIds = await documentIdsOfTask(userId, id);
  if (!documentIds) return { ok: false, reason: 'not-found' };
  const result = await deleteArchivedDocuments(userId, documentIds);
  await db.delete(scanTasks).where(and(eq(scanTasks.id, id), eq(scanTasks.userId, userId)));
  return { ok: true, documents: result.done, skipped: result.skipped };
}

/**
 * Ruimt verlopen scanopdrachten op: eerst hun tijdelijke Paperless-documenten,
 * dan de rijen. Documenten van een bewaarde opdracht blijven staan.
 *
 * Nooit gooien: dit draait na het antwoord (`after()`) of tijdens het maken van een
 * nieuwe opdracht, en een onbereikbare Paperless mag de scanner niet blokkeren. Wat
 * blijft liggen komt bij de volgende ronde terug, want de rij verdwijnt alleen als
 * het verwijderen lukte of niets meer te verwijderen was.
 */
export async function purgeExpiredScans(
  now = Date.now(),
  limit = 25,
): Promise<{ rows: number; documents: number }> {
  let rows = 0;
  let documents = 0;
  try {
    const expired = await db
      .select({
        id: scanTasks.id,
        userId: scanTasks.userId,
        result: scanTasks.result,
        kept: scanTasks.kept,
        createdAt: scanTasks.createdAt,
      })
      .from(scanTasks)
      .where(lt(scanTasks.createdAt, new Date(now - SCAN_TASK_TTL_MS)))
      .limit(limit);

    // Een document dat Paperless blijft weigeren (bijv. een id dat niet van deze
    // gebruiker is) houdt de rij tegen; na een dag geven we het op, anders groeit
    // de tabel alsnog.
    const giveUpBefore = now - 24 * 60 * 60 * 1000;

    for (const row of expired) {
      try {
        if (!row.kept) {
          const ids = documentIdsOf(((row.result ?? { pages: [] }) as StoredResult).pages ?? []);
          if (ids.length > 0) {
            const outcome = await deleteArchivedDocuments(row.userId, ids);
            documents += outcome.done.length;
            if (outcome.skipped.length > 0 && row.createdAt.getTime() > giveUpBefore) continue;
          }
        }
        await db.delete(scanTasks).where(eq(scanTasks.id, row.id));
        rows += 1;
      } catch {
        // Volgende ronde opnieuw.
      }
    }
  } catch {
    // Opruimen is nooit reden om een scan te laten mislukken.
  }
  return { rows, documents };
}
