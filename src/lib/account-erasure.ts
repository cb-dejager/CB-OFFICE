import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, paperlessTags, users } from '@/db/schema';
import { deleteArchivedDocuments, listArchivedDocumentIds } from './paperless';

/**
 * Wat er bij het wissen van een account gebeurt.
 *
 * De boekhouding moet betalingen zeven jaar kunnen aantonen (art. 52 AWR /
 * § 147 AO), dus een betaalde of verzonden order verdwijnt niet zomaar. Maar de
 * inhoud van die brief — ontvanger, afzender, tekst — hoeft de boekhouding niet
 * te zien. Daarom splitsen we het wissen in twee soorten gegevens:
 *
 * 1. **Boekhoudkundig**: ordernummer, bedrag, datum, status, betaalwijze en de
 *    betaalreferentie blijven staan; alle persoonsgegevens eromheen worden
 *    gewist (pseudonimisering). De rij houdt geen gebruiker meer vast.
 * 2. **Al het andere**: brieven, versies, contacten, profielen, inboxen,
 *    passkeys, Braini-geheugen, deadlines, kennisgevingen en de tijdelijke
 *    scanopdrachten verdwijnen met het account (cascade).
 *
 * Het Paperless-archief van de gebruiker gaat in zijn geheel weg: de documenten
 * daarin zijn eigen uploads en scans, en ze zijn pas bewaard als de klant dat
 * zelf vroeg (#81). Facturen staan bij Stripe/boekhouding, niet in Paperless,
 * dus er blijft voor de bewaarplicht niets in het archief achter.
 */

/** Live orders die de boekhouding nodig heeft: betaald, gedrukt of verzonden. */
export const RETAINED_STATUSES = ['paid', 'printed', 'sent'] as const;
/** Live orders die nog moeten worden uitgevoerd; wissen mag dan niet. */
export const OPEN_STATUSES = ['pending', 'processing'] as const;

export type ErasureResult =
  | {
      ok: true;
      /** Bewaard en gepseudonimiseerd voor de boekhouding. */
      retainedOrders: number;
      /** Verwijderd: proef-, test- en afgebroken bestellingen. */
      deletedOrders: number;
      /** Verwijderde Paperless-documenten. */
      documents: number;
      /** Documenten die niet weg konden: de tag staat in `leftoverTag`. */
      leftovers: number[];
      leftoverTag: string | null;
    }
  | { ok: false; reason: 'pending-fulfilment' };

/**
 * De velden die een bewaarde order mag houden. Alles wat een persoon of een
 * brief aanwijst gaat eruit; het ordernummer en het bedrag blijven.
 */
function pseudonymisedOrder() {
  return {
    recipientName: 'Verwijderd',
    recipientAddress: '',
    senderName: 'Verwijderd',
    senderAddress: '',
    subject: null,
    body: '',
    formFields: null,
    snapshot: null,
    trackingCode: null,
    guestEmail: null,
    letterId: null,
  } satisfies Partial<typeof orders.$inferInsert>;
}

async function hasOpenOrder(userId: string): Promise<boolean> {
  const [open] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.checkoutMode, 'live'),
        inArray(orders.status, [...OPEN_STATUSES]),
      ),
    )
    .limit(1);
  return !!open;
}

/**
 * Wist het account volgens de regels hierboven. Gooit niet: de uitkomst zegt wat
 * er is gebeurd, zodat de route kan antwoorden en de restanten in de log komen.
 */
export async function eraseAccount(userId: string): Promise<ErasureResult> {
  if (await hasOpenOrder(userId)) return { ok: false, reason: 'pending-fulfilment' };

  // De tag-koppeling verdwijnt met de gebruiker mee; onthoud hem vast, zodat we
  // het archief daarna nog kunnen leeghalen.
  const [tagRow] = await db
    .select({ tagId: paperlessTags.tagId, tagName: paperlessTags.tagName })
    .from(paperlessTags)
    .where(eq(paperlessTags.userId, userId))
    .limit(1);

  const counts = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
    // Opnieuw controleren binnen de transactie: tussen de eerste controle en nu
    // kan er een bestelling bijgekomen zijn.
    const [open] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.userId, userId),
          eq(orders.checkoutMode, 'live'),
          inArray(orders.status, [...OPEN_STATUSES]),
        ),
      )
      .limit(1);
    if (open) return null;

    const keep = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.userId, userId),
          eq(orders.checkoutMode, 'live'),
          inArray(orders.status, [...RETAINED_STATUSES]),
        ),
      );

    if (keep.length > 0) {
      await tx
        .update(orders)
        .set(pseudonymisedOrder())
        .where(inArray(orders.id, keep.map((row) => row.id)));
      // De boekhouding houdt de order, niet de klant: geen verwijzing meer naar
      // het account dat op het punt staat te verdwijnen.
      await tx
        .update(orders)
        .set({ userId: null })
        .where(inArray(orders.id, keep.map((row) => row.id)));
    }

    // De bewaarde orders hangen niet meer aan de gebruiker; wat er daarna nog
    // staat (proef, test, mislukt, geannuleerd) gaat weg. Het account neemt met
    // een cascade alles mee wat aan `userId` hangt.
    const [left] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.userId, userId));
    await tx.delete(orders).where(eq(orders.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));

    return { retained: keep.length, deleted: left?.count ?? 0 };
  });

  if (!counts) return { ok: false, reason: 'pending-fulfilment' };

  let documents = 0;
  let leftovers: number[] = [];
  if (tagRow) {
    const listed = await listArchivedDocumentIds(tagRow.tagId);
    const removed = await deleteArchivedDocuments(userId, listed.ids, { tagId: tagRow.tagId });
    documents = removed.done.length;
    leftovers = removed.skipped;
    if (!listed.ok || leftovers.length > 0) {
      // Het account is weg; wat blijft liggen kan alleen een beheerder opruimen.
      // De tag staat in de log zodat dat zonder giswerk kan (zie docs/DEPLOY.md).
      console.error(
        `[privacy] Paperless-restanten voor verwijderd account: tag ${tagRow.tagName}` +
          ` (${leftovers.length} document(en), lijst compleet: ${listed.ok})`,
        leftovers.slice(0, 50),
      );
    }
  }

  return {
    ok: true,
    retainedOrders: counts.retained,
    deletedOrders: counts.deleted,
    documents,
    leftovers,
    leftoverTag: tagRow?.tagName ?? null,
  };
}
