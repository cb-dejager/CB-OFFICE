import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { archiveUploads } from '@/db/schema';

/**
 * Archief-uploads zijn niet idempotent van zichzelf: Paperless kent geen
 * dedupe-sleutel, en de upload-route wacht tot 75 seconden op de OCR-taak. Loopt
 * die aanvraag in een gateway-timeout (60s bij Traefik), dan retryt de client en
 * stond het document er twee keer.
 *
 * Daarom één rij per (gebruiker, sha256 van de bytes). Een tweede poging binnen
 * het venster hieronder hergebruikt de eerste: klaar → hetzelfde document-id,
 * nog bezig → wachten op dezelfde Paperless-taak. Buiten het venster is een
 * upload een bewuste nieuwe kopie en begint het opnieuw.
 */
export const RETRY_WINDOW_MS = 10 * 60 * 1000;

export type ArchiveReservation =
  | { state: 'new'; id: string }
  | { state: 'pending'; id: string; taskId: string | null }
  | { state: 'done'; id: string; documentId: number };

export function archiveChecksum(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Claim het recht om dit bestand te uploaden. De insert met `onConflictDoNothing`
 * doet het zware werk: twee gelijktijdige retries kunnen er maar één laten
 * winnen, en de verliezer leest de rij van de winnaar.
 */
export async function reserveArchiveUpload(
  userId: string,
  checksum: string,
  now = new Date(),
): Promise<ArchiveReservation> {
  return db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(archiveUploads)
      .values({ userId, checksum })
      .onConflictDoNothing({ target: [archiveUploads.userId, archiveUploads.checksum] })
      .returning({ id: archiveUploads.id });
    if (inserted) return { state: 'new', id: inserted.id };

    const [existing] = await tx
      .select()
      .from(archiveUploads)
      .where(and(eq(archiveUploads.userId, userId), eq(archiveUploads.checksum, checksum)))
      .for('update');
    // Rij net verdwenen (gebruiker verwijderd): gewoon opnieuw beginnen.
    if (!existing) return { state: 'new', id: '' };

    const withinWindow = now.getTime() - existing.createdAt.getTime() < RETRY_WINDOW_MS;
    const reusable =
      withinWindow &&
      (existing.status === 'done' ||
        (existing.status === 'pending' && existing.taskId !== null));

    if (reusable && existing.status === 'done' && existing.documentId !== null) {
      return { state: 'done', id: existing.id, documentId: existing.documentId };
    }
    if (reusable) {
      return { state: 'pending', id: existing.id, taskId: existing.taskId };
    }

    // Buiten het venster, of een mislukte poging: dezelfde rij opnieuw gebruiken.
    await tx
      .update(archiveUploads)
      .set({ status: 'pending', taskId: null, documentId: null, error: null, createdAt: now, updatedAt: now })
      .where(eq(archiveUploads.id, existing.id));
    return { state: 'new', id: existing.id };
  });
}

/** Onthoud de Paperless-taak meteen na de upload, zodat een parallelle retry kan aansluiten. */
export async function rememberArchiveTask(id: string, taskId: string): Promise<void> {
  if (!id) return;
  await db
    .update(archiveUploads)
    .set({ taskId, status: 'pending', updatedAt: new Date() })
    .where(eq(archiveUploads.id, id));
}

export async function completeArchiveUpload(id: string, documentId: number): Promise<void> {
  if (!id) return;
  await db
    .update(archiveUploads)
    .set({ status: 'done', documentId, error: null, updatedAt: new Date() })
    .where(eq(archiveUploads.id, id));
}

/** Alleen vastleggen dát het misging; de volgende poging mag het opnieuw proberen. */
export async function failArchiveUpload(id: string, reason: string): Promise<void> {
  if (!id) return;
  await db
    .update(archiveUploads)
    .set({ status: 'failed', error: reason.slice(0, 120), updatedAt: new Date() })
    .where(eq(archiveUploads.id, id));
}
