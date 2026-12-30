import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { archiveUploads } from '@/db/schema';
import {
  archiveChecksum,
  completeArchiveUpload,
  failArchiveUpload,
  rememberArchiveTask,
  reserveArchiveUpload,
} from './archive-uploads';
import {
  archiveText,
  deleteArchivedDocuments,
  uploadToArchive,
  waitForArchiveDocument,
} from './paperless';

export type ArchiveResult =
  | { ok: true; documentId: number; deduped: boolean }
  | { ok: false; reason: string };

async function taskIdOf(id: string): Promise<string | null> {
  const [row] = await db
    .select({ taskId: archiveUploads.taskId })
    .from(archiveUploads)
    .where(eq(archiveUploads.id, id))
    .limit(1);
  return row?.taskId ?? null;
}

/**
 * Een tweede aanvraag kan onze rij al geclaimd hebben vóór de Paperless-upload
 * terugkwam met een taak-id. Even wachten op dat id is goedkoper dan zelf nog een
 * document uploaden; blijft het uit, dan is die poging kennelijk overleden en
 * nemen we hem over.
 */
async function waitForRecordedTask(id: string, timeoutMs = 10_000): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const taskId = await taskIdOf(id);
    if (taskId) return taskId;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

/**
 * Zet het bestand in het archief van de gebruiker en geef het document-id terug.
 * Idempotent binnen RETRY_WINDOW_MS: dezelfde bytes van dezelfde gebruiker leveren
 * hetzelfde document op in plaats van een tweede exemplaar.
 */
async function archiveDocumentId(
  userId: string,
  file: { name: string; type: string; buffer: Buffer },
  title?: string,
): Promise<ArchiveResult> {
  const checksum = archiveChecksum(file.buffer);
  let reservation = await reserveArchiveUpload(userId, checksum);

  if (reservation.state === 'pending') {
    const taskId = reservation.taskId ?? (await waitForRecordedTask(reservation.id));
    if (!taskId) {
      // De vorige poging stierf voordat Paperless iets vastlegde: overnemen.
      await failArchiveUpload(reservation.id, 'abandoned');
      reservation = await reserveArchiveUpload(userId, checksum);
    } else {
      const completed = await waitForArchiveDocument(userId, taskId);
      if (!completed.ok) {
        // Timeout betekent: Paperless is er misschien nog mee bezig. De rij blijft
        // pending, zodat een retry op dezelfde taak wacht in plaats van dubbel te uploaden.
        if (completed.reason !== 'timeout') await failArchiveUpload(reservation.id, completed.reason);
        return completed;
      }
      await completeArchiveUpload(reservation.id, completed.documentId);
      return { ok: true, documentId: completed.documentId, deduped: true };
    }
  }

  if (reservation.state === 'done') {
    return { ok: true, documentId: reservation.documentId, deduped: true };
  }

  const uploaded = await uploadToArchive(userId, file, title);
  if (!uploaded.ok) {
    await failArchiveUpload(reservation.id, uploaded.reason);
    return uploaded;
  }
  await rememberArchiveTask(reservation.id, uploaded.taskId);
  const completed = await waitForArchiveDocument(userId, uploaded.taskId);
  if (!completed.ok) {
    if (completed.reason !== 'timeout') await failArchiveUpload(reservation.id, completed.reason);
    return completed;
  }
  await completeArchiveUpload(reservation.id, completed.documentId);
  return { ok: true, documentId: completed.documentId, deduped: false };
}

/** Upload naar het persoonlijke archief (archiefpagina en printruimte). */
export async function archiveDocument(
  userId: string,
  file: { name: string; type: string; buffer: Buffer },
  title?: string,
): Promise<ArchiveResult> {
  return archiveDocumentId(userId, file, title);
}

/**
 * Tekstherkenning van één scanpagina via Paperless.
 *
 * Dit gebruikt bewust **niet** `archiveDocumentId`:
 *
 * - Geen `archive_uploads`-reservering. Die bestaat om een retry van een trage
 *   upload geen tweede document te laten maken; de scanroute antwoordt inmiddels
 *   met 202 vóór er iets geüpload is (#82), dus die retry is er niet meer. Zonder
 *   reservering kan een scanrij ook nooit per ongeluk het archiefdocument van een
 *   gewone upload kapen.
 * - Het document is **tijdelijk**: het krijgt de tag `office-scan-tijdelijk` en
 *   verdwijnt weer. Blijft het liggen, dan ruimt `purgeExpiredScans` het op; kiest
 *   de gebruiker "bewaar in archief", dan haalt `keepArchivedDocuments` alleen de
 *   tag eraf (#81).
 *
 * Lukt het lezen van de tekst niet, dan halen we het zojuist gemaakte document
 * meteen weg: er is dan geen rij die het later voor ons terugvindt.
 */
export async function recognizeArchivedPage(
  userId: string,
  file: { name: string; type: string; buffer: Buffer },
): Promise<{ ok: true; text: string; documentId: number } | { ok: false; reason: string }> {
  const uploaded = await uploadToArchive(userId, file, undefined, { temporary: true });
  if (!uploaded.ok) return uploaded;
  const completed = await waitForArchiveDocument(userId, uploaded.taskId);
  if (!completed.ok) return completed;

  const content = await archiveText(userId, completed.documentId);
  if (!content.ok || !content.text) {
    await deleteArchivedDocuments(userId, [completed.documentId]);
    return content.ok ? { ok: false, reason: 'paperless-empty-content' } : content;
  }
  return { ok: true, text: content.text, documentId: completed.documentId };
}
