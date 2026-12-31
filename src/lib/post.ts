import type { Mailing } from '@/lib/office';
import { pageRates, quoteFor, type Carrier } from '@/lib/pricing';

// De basisprijs (t/m twee pagina's). De definitieve prijs per poststuk komt uit
// `quoteFor()`, want elke pagina extra telt mee.
export const priceCents = {
  standard: pageRates.postnl.standard.base,
  registered: pageRates.postnl.registered.base,
} as const;
export type Shipping = keyof typeof priceCents;

/** Prijs voor dit poststuk: land van de ontvanger, verzendwijze en aantal pagina's. */
export function priceFor(country: string | null | undefined, method: Shipping, pages: number) {
  return quoteFor(country, method, pages);
}

export function carrierKey(country: string | null | undefined): Carrier {
  return country === 'DE' ? 'deutschepost' : 'postnl';
}
export type Mode = 'preview' | 'test' | 'live' | 'unavailable';
export type Language = 'nl' | 'de';
export function euros(cents: number, de = false) {
  return new Intl.NumberFormat(de ? 'de-DE' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
}
export function postCarrier(country: string | null) {
  return country === 'DE' ? 'Deutsche Post' : 'PostNL';
}
export function routeName(method: string | null, de: boolean) {
  return method === 'registered'
    ? de
      ? 'Einschreiben'
      : 'Aangetekend'
    : de
      ? 'Standardbrief'
      : 'Standaardpost';
}
export function postcode(address: string | null, country: string | null) {
  const pattern = country === 'NL' ? /\b[1-9]\d{3}\s?[A-Z]{2}\b/i : /\b\d{5}\b/;
  return address?.match(pattern)?.[0].replace(/\s/g, '').toUpperCase() || '';
}

/** Surface potential print errors before any customer is redirected to payment. */
export function printWarnings(doc: Mailing) {
  const issues: ('sender' | 'recipient' | 'placeholder' | 'length')[] = [];
  for (const side of ['sender', 'recipient'] as const) {
    const country = doc[`${side}Country`];
    const lines = doc[`${side}Address`]?.trim().split('\n').filter(Boolean) || [];
    const value = doc[`${side}Address`] || '';
    const code = postcode(value, country);
    if (
      !doc[`${side}Name`]?.trim() ||
      !['NL', 'DE'].includes(country || '') ||
      !code ||
      lines.length < 2 ||
      !/\d/.test(lines[0]) ||
      !/[A-Za-zÀ-ž]/.test(
        lines
          .slice(1)
          .join(' ')
          .replace(/\b(?:[1-9]\d{3}\s?[A-Z]{2}|\d{5})\b/i, ''),
      )
    )
      issues.push(side);
    if (lines.length > 5 || lines.some((s) => s.length > 64) || (doc[`${side}Name`]?.length || 0) > 65) {
      if (!issues.includes('length')) issues.push('length');
    }
  }
  if (
    /\[[^\]\n]{1,75}\]/.test(
      [
        doc.subject,
        doc.body,
        doc.senderName,
        doc.senderAddress,
        doc.recipientName,
        doc.recipientAddress,
      ].join('\n'),
    )
  )
    issues.push('placeholder');
  return issues;
}

export function trackingLink(country: string, code: string | null, address: string) {
  const clean = code?.replace(/\s/g, '').toUpperCase();
  if (!clean || !/^[A-Z0-9-]{5,45}$/.test(clean)) return null;
  if (country === 'DE')
    return `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(clean)}&lang=de`;
  const zip = postcode(address, country);
  return zip
    ? `https://jouw.postnl.nl/track-and-trace/${encodeURIComponent(clean)}-NL-${zip}`
    : 'https://www.postnl.nl/tracktrace/';
}
