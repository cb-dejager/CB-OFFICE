import { and, avg, count, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/db';
import { orders, users } from '@/db/schema';

// Same eligibility rule for both the private write and the anonymous statistic.
export const shippedLetter = and(
  eq(orders.checkoutMode, 'live'),
  eq(orders.status, 'sent'),
  isNotNull(orders.paidAt),
  isNotNull(orders.sentAt),
);

export type ShippingProof = {
  sent: number;
  reviews: { total: number; average: number } | null;
};

export async function shippingProof(): Promise<ShippingProof> {
  try {
    const [result] = await db
      .select({
        sent: count(),
        total: count(orders.serviceRating),
        average: avg(orders.serviceRating),
      })
      .from(orders)
      .innerJoin(users, eq(orders.userId, users.id))
      .where(and(shippedLetter, eq(users.isDemo, false)));
    // Don't send single scores (even indirectly) to the browser.
    return {
      sent: result.sent,
      reviews:
        result.total >= 3 && result.average !== null
          ? { total: result.total, average: Number(Number(result.average).toFixed(1)) }
          : null,
    };
  } catch {
    // The public studio should still open when the order store is unavailable.
    console.warn('Office: shipment statistics unavailable');
    return { sent: 0, reviews: null };
  }
}
