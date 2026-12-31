import { describe, expect, it } from 'vitest';
import { euros, postcode, printWarnings, routeName, trackingLink } from '@/lib/post';
import { customerOrder, type StoredOrder } from '@/lib/order-store';
import { isDay, isId, isTest, orderMail, statusName, type Order } from '@/lib/office';
import type { Mailing } from '@/lib/office';

// A letter that satisfies every print rule: name, country code, a postcode and
// a street line containing a house number.
const valid: Mailing = {
  subject: 'Bezwaar tegen het besluit',
  body: 'Geachte heer, mevrouw,\n\nIk maak bezwaar tegen het besluit van 1 maart.\n\nMet vriendelijke groet,\nJ. Jansen',
  senderName: 'J. Jansen',
  senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
  senderCountry: 'NL',
  recipientName: 'Gemeente Voorbeeld',
  recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
  recipientCountry: 'NL',
};

const orderFixture: StoredOrder = {
  id: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf6',
  userId: 'f81d4fae-7dec-11d0-a765-00a0c91e6b00',
  letterId: null,
  orderNumber: 'CBO-ABC123',
  recipientName: 'Gemeente Voorbeeld',
  recipientAddress: 'Postbus 100\n5678 CD Voorbeeld',
  recipientCountry: 'NL',
  senderName: 'J. Jansen',
  senderAddress: 'Dorpsstraat 1\n1234 AB Amsterdam',
  senderCountry: 'NL',
  subject: 'Bezwaar',
  body: 'Ik maak bezwaar.',
  kind: 'letter',
  formFields: null,
  status: 'paid',
  shippingMethod: 'standard',
  priceCents: 149,
  trackingCode: null,
  barcode: null,
  labelStatus: null,
  label: null,
  archivedAt: null,
  guestEmail: null,
  snapshot: null,
  checkoutMode: 'live',
  checkoutLocale: 'nl',
  requestKey: 'f81d4fae-7dec-11d0-a765-00a0c91e6bf7',
  stripeSessionId: 'cs_test_123',
  letterRevision: null,
  pageCount: 1,
  termsAcceptedAt: new Date('2026-03-01T10:00:00Z'),
  paidAt: new Date('2026-03-01T10:05:00Z'),
  printedAt: null,
  sentAt: null,
  serviceRating: null,
  createdAt: new Date('2026-03-01T10:00:00Z'),
  updatedAt: new Date('2026-03-01T10:05:00Z'),
};

/** The same order as it reaches the client: dates serialised to strings. */
const wireOrder = (patch: Partial<Order> = {}): Order =>
  ({ ...JSON.parse(JSON.stringify(orderFixture)), ...patch }) as Order;

describe('printWarnings', () => {
  it('accepts a complete Dutch letter', () => {
    expect(printWarnings(valid)).toEqual([]);
  });

  it('accepts a German recipient with a five digit postal code', () => {
    expect(
      printWarnings({
        ...valid,
        recipientName: 'Finanzamt Berlin',
        recipientAddress: 'Friedrichstraße 12\n10115 Berlin',
        recipientCountry: 'DE',
      }),
    ).toEqual([]);
  });

  it('flags a missing or unusable name, country, postcode or street number', () => {
    expect(printWarnings({ ...valid, recipientName: '   ' })).toContain('recipient');
    expect(printWarnings({ ...valid, recipientCountry: 'FR' })).toContain('recipient');
    expect(printWarnings({ ...valid, recipientAddress: 'Amsterdam\nNoord' })).toContain('recipient');
    expect(printWarnings({ ...valid, senderAddress: 'Dorpsstraat\n1234 AB Amsterdam' })).toContain(
      'sender',
    );
  });

  it('flags envelopes that cannot be printed', () => {
    expect(
      printWarnings({
        ...valid,
        recipientAddress: 'Straat 1\n1234 AB Stad\nextra\nextra\nextra\nextra',
      }),
    ).toContain('length');
    expect(printWarnings({ ...valid, recipientName: 'x'.repeat(66) })).toContain('length');
  });

  it('stays quiet exactly at the print boundaries', () => {
    // Five address lines, 64-character lines, 65-character name: still printable.
    const fiveLines = 'Straat 1\n1234 AB Stad\nregel drie\nregel vier\nregel vijf';
    expect(printWarnings({ ...valid, recipientAddress: fiveLines })).not.toContain('length');
    expect(printWarnings({ ...valid, recipientAddress: 'Straat 1\n1234 AB Stad\n' + 'y'.repeat(64) }))
      .not.toContain('length');
    expect(printWarnings({ ...valid, recipientName: 'x'.repeat(65) })).not.toContain('length');
  });

  it('flags leftover placeholders anywhere in the document', () => {
    expect(printWarnings({ ...valid, body: 'Beste [Naam ontvanger],' })).toEqual(['placeholder']);
    expect(printWarnings({ ...valid, subject: 'Kenmerk [dossiernummer]' })).toEqual(['placeholder']);
  });

  it('only treats short brackets as placeholders', () => {
    // Up to 75 characters; longer brackets are prose such as a citation.
    expect(printWarnings({ ...valid, body: `Zie [${'x'.repeat(75)}].` })).toEqual(['placeholder']);
    expect(printWarnings({ ...valid, body: `Zie [${'x'.repeat(76)}].` })).toEqual([]);
  });
});

describe('postcode', () => {
  it('normalises Dutch and German postal codes', () => {
    expect(postcode('Dorpsstraat 1\n1234 ab Amsterdam', 'NL')).toBe('1234AB');
    expect(postcode('Friedrichstraße 12\n10115 Berlin', 'DE')).toBe('10115');
    expect(postcode('Nergens 1', 'NL')).toBe('');
    expect(postcode(null, 'NL')).toBe('');
  });
});

describe('trackingLink', () => {
  it('builds a DHL link for Germany', () => {
    expect(trackingLink('DE', 'rr123456785de', 'x')).toContain('piececode=RR123456785DE');
  });

  it('builds a PostNL link that includes the postal code', () => {
    expect(trackingLink('NL', '3SABCD1234567', 'Dorpsstraat 1\n1234 AB Amsterdam')).toBe(
      'https://jouw.postnl.nl/track-and-trace/3SABCD1234567-NL-1234AB',
    );
  });

  it('falls back to the generic page without a postal code and ignores junk codes', () => {
    expect(trackingLink('NL', '3SABCD1234567', 'Dorpsstraat 1')).toBe(
      'https://www.postnl.nl/tracktrace/',
    );
    expect(trackingLink('NL', 'abc', 'Dorpsstraat 1\n1234 AB Amsterdam')).toBeNull();
    expect(trackingLink('NL', null, 'Dorpsstraat 1\n1234 AB Amsterdam')).toBeNull();
  });
});

describe('presentation helpers', () => {
  it('formats euro amounts in the requested locale', () => {
    expect(euros(149)).toContain('1,49');
    expect(euros(399, true)).toContain('3,99');
  });

  it('names the route in both languages', () => {
    expect(routeName('registered', false)).toBe('Aangetekend');
    expect(routeName('registered', true)).toBe('Einschreiben');
    expect(routeName(null, false)).toBe('Standaardpost');
  });

  it('translates order states and falls back to the raw value', () => {
    expect(statusName('paid', false)).toBe('Betaald');
    expect(statusName('paid', true)).toBe('Bezahlt');
    expect(statusName(null, false)).toBe('Concept');
    expect(statusName('something-else', false)).toBe('something-else');
  });

  it('treats every non-live checkout mode as a test order', () => {
    expect(isTest(wireOrder({ checkoutMode: 'preview' }))).toBe(true);
    expect(isTest(wireOrder({ checkoutMode: 'test' }))).toBe(true);
    expect(isTest(wireOrder({ checkoutMode: 'live' }))).toBe(false);
  });
});

describe('customerOrder', () => {
  it('never exposes the hosted session or the request key', () => {
    const visible = customerOrder(orderFixture);
    expect(visible).not.toHaveProperty('stripeSessionId');
    expect(visible).not.toHaveProperty('requestKey');
    expect(visible).toHaveProperty('orderNumber', 'CBO-ABC123');
    expect(visible).toHaveProperty('status', 'paid');
    // Everything an operator or customer may legitimately see is still there.
    expect(visible).toHaveProperty('paidAt');
    expect(visible).toHaveProperty('snapshot');
    expect(Object.keys(visible)).toHaveLength(Object.keys(orderFixture).length - 2);
  });
});

describe('validators', () => {
  it('accepts only real UUIDs as ids', () => {
    expect(isId('f81d4fae-7dec-11d0-a765-00a0c91e6bf6')).toBe(true);
    expect(isId('F81D4FAE-7DEC-11D0-A765-00A0C91E6BF6')).toBe(true);
    expect(isId('f81d4fae7dec11d0a76500a0c91e6bf6')).toBe(false);
    expect(isId('not-an-id')).toBe(false);
    expect(isId(null)).toBe(false);
  });

  it('rejects impossible calendar days', () => {
    expect(isDay('2026-03-01')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('2026-2-1')).toBe(false);
    expect(isDay('01-03-2026')).toBe(false);
  });
});

describe('orderMail', () => {
  it('uses the snapshot signature and falls back to the recipient country for language', () => {
    expect(orderMail(wireOrder({ recipientCountry: 'DE' })).locale).toBe('de');

    const signed = orderMail(wireOrder({ snapshot: { signature: 'data:mark', locale: 'nl' } }));
    expect(signed.signature).toBe('data:mark');
    expect(signed.locale).toBe('nl');
  });
});
