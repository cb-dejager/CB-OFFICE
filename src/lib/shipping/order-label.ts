// De brug tussen een order en de twee documenten die erbij horen: de brief die
// de printer ziet (met QR in het adresvenster) en het verzendlabel.
import type { Mailing } from '@/lib/office';
import { routeName, postCarrier } from '@/lib/post';
import type { StoredOrder } from '@/lib/order-store';
import type { LabelPdfInput } from './label-pdf';

type Snapshot = { locale?: string | null; signature?: string | null };

export function snapshotOf(order: StoredOrder): Snapshot {
  const raw = (order.snapshot || {}) as Snapshot;
  return { locale: raw.locale ?? null, signature: raw.signature ?? null };
}

/** De brief zoals hij gedrukt wordt: met de code van dit poststuk erin. */
export function printableLetter(order: StoredOrder): Mailing {
  const snapshot = snapshotOf(order);
  return {
    subject: order.subject,
    body: order.body,
    senderName: order.senderName,
    senderAddress: order.senderAddress,
    senderCountry: order.senderCountry,
    recipientName: order.recipientName,
    recipientAddress: order.recipientAddress,
    recipientCountry: order.recipientCountry,
    locale: snapshot.locale || order.checkoutLocale,
    signature: snapshot.signature ?? null,
    proof: order.checkoutMode !== 'live',
    barcode: order.barcode ?? null,
    trackingUrl: order.label?.trackingUrl ?? null,
  };
}

export function labelInput(order: StoredOrder): LabelPdfInput | null {
  if (!order.barcode) return null;
  const de = order.recipientCountry === 'DE';
  return {
    barcode: order.barcode,
    orderNumber: order.orderNumber,
    recipientName: order.recipientName,
    recipientAddress: order.recipientAddress,
    recipientCountry: order.recipientCountry,
    senderName: order.senderName,
    senderAddress: order.senderAddress,
    carrier: postCarrier(order.recipientCountry),
    method: routeName(order.shippingMethod, de),
    pageCount: order.pageCount,
    tracking: order.label?.tracking ?? order.trackingCode ?? null,
    trackingUrl: order.label?.trackingUrl ?? null,
    test: order.checkoutMode !== 'live',
  };
}
