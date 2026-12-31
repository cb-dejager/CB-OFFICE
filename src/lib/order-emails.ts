import { randomUUID } from 'node:crypto';
import { after } from 'next/server';
import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orderEmails, orders, users } from '@/db/schema';
import { mailConfigured, officeOrigin } from './configuration';
import { mailEnvelope, transport } from './mailer';
import { customerMail } from './customer-mail';

async function takeJob() {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [job] = await tx
      .select({
        id: orderEmails.id,
        kind: orderEmails.kind,
        orderId: orderEmails.orderId,
        attempts: orderEmails.attempts,
      })
      .from(orderEmails)
      .where(and(isNull(orderEmails.deliveredAt), lte(orderEmails.nextAt, now)))
      .orderBy(asc(orderEmails.nextAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!job) return null;
    const lease = randomUUID();
    await tx
      .update(orderEmails)
      .set({ lease, attempts: sql`${orderEmails.attempts}+1`, nextAt: new Date(now.getTime() + 300_000) })
      .where(eq(orderEmails.id, job.id));
    return { ...job, lease };
  });
}

/** Durable jobs survive a process restart. SMTP itself does not guarantee exactly-once delivery. */
export async function flushOrderEmails(max = 8) {
  const origin = officeOrigin();
  const result = { delivered: 0, deferred: 0 };
  if (!mailConfigured() || !origin || process.env.OFFICE_CHECKOUT !== 'live') return result;
  const mail = transport();
  try {
    for (let i = 0; i < max; i++) {
      const job = await takeJob();
      if (!job) break;
      const own = and(eq(orderEmails.id, job.id), eq(orderEmails.lease, job.lease));
      try {
        const [row] = await db
          .select({
            email: users.email,
            name: users.name,
            number: orders.orderNumber,
            amount: orders.priceCents,
            country: orders.recipientCountry,
            locale: orders.checkoutLocale,
            paidAt: orders.paidAt,
            sentAt: orders.sentAt,
            tracking: orders.trackingCode,
          })
          .from(orders)
          .innerJoin(users, eq(users.id, orders.userId))
          .where(and(eq(orders.id, job.orderId), eq(orders.checkoutMode, 'live'), eq(users.isDemo, false)))
          .limit(1);
        if (
          !row?.paidAt ||
          (job.kind === 'sent' && !row.sentAt) ||
          !/^[\w.%+\-]+@[\w.\-]+\.[a-z]{2,}$/i.test(row.email)
        )
          throw new Error('Not deliverable');
        // Van Braini, met een antwoordadres waar een mens meeleest.
        const message = await mail.sendMail({
          ...mailEnvelope(),
          to: { name: '', address: row.email },
          ...(await customerMail(job.kind, { ...row, id: job.orderId }, origin)),
          messageId: `<office-${job.id}@${new URL(origin).hostname}>`,
        });
        if (!message.accepted.length) throw new Error('Mail rejected');
        await db.update(orderEmails).set({ deliveredAt: new Date(), lease: null }).where(own);
        result.delivered++;
      } catch {
        const delay = 60_000 * Math.min(360, 2 ** Math.min(job.attempts, 10));
        await db
          .update(orderEmails)
          .set({ nextAt: new Date(Date.now() + delay), lease: null })
          .where(own);
        result.deferred++;
      }
    }
  } finally {
    mail.close();
  }
  return result;
}

export function scheduleEmails() {
  if (mailConfigured() && process.env.OFFICE_CHECKOUT === 'live') {
    after(async () => {
      try {
        await flushOrderEmails(2);
      } catch {
        console.warn('Order email delivery postponed');
      }
    });
  }
}
