import { and, asc, count, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { contacts, orders, letters, deadlines } from '@/db/schema';
import { getCurrentUser } from '@/lib/auth';
import { Overview } from '@/components/Overview';

export default async function Dashboard() {
  const user = await getCurrentUser();
  if (!user) return null;
  const mine = eq(letters.userId, user.id);
  const active = and(eq(deadlines.userId, user.id), eq(deadlines.done, false));
  const [documents, actions, docsCount, taskCount, orderCount, contactCount, latest] = await Promise.all([
    db
      .select({
        id: letters.id,
        title: letters.title,
        recipient: letters.recipientName,
        updated: letters.updatedAt,
        locale: letters.locale,
      })
      .from(letters)
      .where(mine)
      .orderBy(desc(letters.updatedAt))
      .limit(5),
    db
      .select({ id: deadlines.id, title: deadlines.title, date: deadlines.actionDate })
      .from(deadlines)
      .where(active)
      .orderBy(asc(deadlines.actionDate))
      .limit(5),
    db.select({ n: count() }).from(letters).where(mine),
    db.select({ n: count() }).from(deadlines).where(active),
    db.select({ n: count() }).from(orders).where(eq(orders.userId, user.id)),
    db.select({ n: count() }).from(contacts).where(eq(contacts.userId, user.id)),
    db
      .select({
        id: orders.id,
        number: orders.orderNumber,
        name: orders.recipientName,
        country: orders.recipientCountry,
        status: orders.status,
        mode: orders.checkoutMode,
      })
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.updatedAt))
      .limit(1),
  ]);
  return (
    <Overview
      latest={latest[0]}
      documents={documents}
      actions={actions}
      counts={[docsCount[0].n, taskCount[0].n, orderCount[0].n, contactCount[0].n]}
    />
  );
}
