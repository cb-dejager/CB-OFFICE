import type { letters, profiles, contacts, orders, deadlines, notifications } from '@/db/schema';

type JsonField<T> = T extends Date ? string : T;
type Wire<T> = { [Key in keyof T]: JsonField<T[Key]> };
export type Letter = Wire<typeof letters.$inferSelect>;
export type Profile = Wire<typeof profiles.$inferSelect>;
export type Contact = Wire<typeof contacts.$inferSelect>;
export type Order = Omit<Wire<typeof orders.$inferSelect>, 'requestKey' | 'stripeSessionId'>;
export type Deadline = Wire<typeof deadlines.$inferSelect>;
export type Notice = Omit<Wire<typeof notifications.$inferSelect>, 'payload'> & {
  payload?: { orderNumber?: string; orderId?: string; trackingCode?: string; test?: boolean };
};
export type RecordList = {
  letters: Letter[];
  profiles: Profile[];
  contacts: Contact[];
  orders: Order[];
  deadlines: Deadline[];
};
export type Mailing = Pick<
  Letter,
  | 'subject'
  | 'body'
  | 'senderAddress'
  | 'senderName'
  | 'senderCountry'
  | 'recipientName'
  | 'recipientAddress'
  | 'recipientCountry'
> & {
  locale?: string | null;
  date?: string;
  proof?: boolean;
  signature?: string | null;
  /** Code van dit poststuk; hij verschijnt als QR in het adresvenster. */
  barcode?: string | null;
  trackingUrl?: string | null;
};

export function formatDay(date: string | Date, de: boolean, includeYear = true) {
  return new Intl.DateTimeFormat(de ? 'de-DE' : 'nl-NL', {
    timeZone: 'Europe/Amsterdam',
    day: 'numeric',
    month: 'short',
    year: includeYear ? 'numeric' : undefined,
  }).format(new Date(date));
}
export function localDay(add = 0) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + add * 86400000));
}
export function isDay(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date);
  return !Number.isNaN(value.getTime()) && value.toISOString().slice(0, 10) === date;
}
export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}
export function addressOf(item: Profile | Contact) {
  return [item.address, [item.postalCode, item.city].filter(Boolean).join(' ')].filter(Boolean).join('\n');
}
export function statusName(value: string | null, de: boolean) {
  const names: Record<string, string[]> = {
    draft: ['Concept', 'Entwurf'],
    test: ['Testorder', 'Testauftrag'],
    pending: ['Wacht op betaling', 'Zahlung offen'],
    processing: ['Betaling in verwerking', 'Zahlung in Bearbeitung'],
    failed: ['Betaling mislukt', 'Zahlung fehlgeschlagen'],
    expired: ['Betaallink verlopen', 'Zahlungslink abgelaufen'],
    paid: ['Betaald', 'Bezahlt'],
    printed: ['Geprint', 'Gedruckt'],
    sent: ['Verstuurd', 'Versendet'],
    cancelled: ['Geannuleerd', 'Storniert'],
  };
  return names[value || 'draft']?.[de ? 1 : 0] || value;
}
export function isTest(order: Order) {
  return order.checkoutMode !== 'live';
}
export function orderMail(order: Order): Mailing {
  return {
    ...order,
    date: order.createdAt,
    signature: (order.snapshot as { signature?: string } | null)?.signature || null,
    trackingUrl: order.label?.trackingUrl ?? null,
    locale:
      (order.snapshot as { locale?: string } | null)?.locale ||
      (order.recipientCountry === 'DE' ? 'de' : 'nl'),
  };
}
