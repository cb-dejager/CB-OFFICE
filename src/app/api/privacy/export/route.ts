import { NextResponse } from 'next/server';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import {
  archiveUploads,
  brainiMemory,
  contacts,
  deadlines,
  inboxes,
  letterVersions,
  letters,
  notifications,
  orderEmails,
  orders,
  paperlessTags,
  passkeys,
  profiles,
  users,
} from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { customerOrder } from '@/lib/order-store';

/**
 * Alles wat wij van deze gebruiker hebben, in één bestand (art. 15 AVG).
 *
 * De lijst volgt de tabellen die een `userId` dragen; komt er een tabel bij, dan
 * hoort hij hier ook bij. Wat bewust **niet** meegaat: afgeleide gegevens die de
 * gebruiker al kent (sessies, WebAuthn-challenges, inlogpogingen) en de lopende
 * scanopdrachten met hun tekst — die leven een kwartier en zijn geen dossier.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 });

  const [account] = await db.select().from(users).where(eq(users.id, user.id));
  const ownOrders = await db.select().from(orders).where(eq(orders.userId, user.id));
  const orderIds = ownOrders.map((order) => order.id);
  // Per order de gekoppelde berichten (één rij per ontvangst/verzending).
  const ownOrderEmails = orderIds.length
    ? await db.select().from(orderEmails).where(inArray(orderEmails.orderId, orderIds))
    : [];

  const data = {
    account: {
      id: account.id,
      email: account.email,
      name: account.name,
      locale: account.locale,
      createdAt: account.createdAt,
    },
    letters: await db.select().from(letters).where(eq(letters.userId, user.id)),
    versions: await db.select().from(letterVersions).where(eq(letterVersions.userId, user.id)),
    contacts: await db.select().from(contacts).where(eq(contacts.userId, user.id)),
    profiles: await db.select().from(profiles).where(eq(profiles.userId, user.id)),
    deadlines: await db.select().from(deadlines).where(eq(deadlines.userId, user.id)),
    orders: ownOrders.map(customerOrder),
    orderEmails: ownOrderEmails,
    passkeys: (await db.select().from(passkeys).where(eq(passkeys.userId, user.id))).map((key) => ({
      // De publieke sleutel is geen geheim, maar zegt de gebruiker niets; de
      // metadata (naam, toestel, laatste gebruik) is wat hij zelf zag.
      name: key.name,
      deviceType: key.deviceType,
      backedUp: key.backedUp,
      createdAt: key.createdAt,
      lastUsedAt: key.lastUsedAt,
    })),
    inbox: (await db.select().from(inboxes).where(eq(inboxes.userId, user.id)))[0] ?? null,
    brainiMemory: (await db.select().from(brainiMemory).where(eq(brainiMemory.userId, user.id)))[0] ?? null,
    notifications: await db.select().from(notifications).where(eq(notifications.userId, user.id)),
    archiveDocuments: (
      await db.select().from(archiveUploads).where(eq(archiveUploads.userId, user.id))
    ).map((row) => ({
      documentId: row.documentId,
      status: row.status,
      uploadedAt: row.createdAt,
    })),
    archiveTag: (await db.select().from(paperlessTags).where(eq(paperlessTags.userId, user.id)))[0] ?? null,
    exportedAt: new Date().toISOString(),
  };

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename=collabrains-office-export.json',
    },
  });
}
